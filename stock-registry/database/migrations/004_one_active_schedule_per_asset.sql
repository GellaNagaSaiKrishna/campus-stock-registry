-- Migration 004: Enforce "at most one SCHEDULED service per asset" correctly.
-- Campus Infrastructure Management System (Stock Registry Subsystem)
-- Safe to execute repeatedly on MySQL 8.0+
--
-- The original UNIQUE KEY uq_active_asset_schedule (asset_id, status) also allowed
-- only ONE cancelled row per asset, so cancelling or completing a second schedule
-- for the same asset failed with a duplicate-key error. MySQL has no partial
-- unique indexes, so a stored generated column holds asset_id only while the row
-- is SCHEDULED (NULL otherwise, and NULLs never collide).

USE stock_registry;

-- 1. Make sure asset_id keeps its own index for the foreign key before dropping the old key
SET @idx_exists = (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'asset_maintenance_schedules' AND index_name = 'idx_schedule_asset'
);
SET @stmt = IF(@idx_exists = 0,
  'ALTER TABLE asset_maintenance_schedules ADD INDEX idx_schedule_asset (asset_id)',
  'SELECT "idx_schedule_asset already exists"');
PREPARE s1 FROM @stmt; EXECUTE s1; DEALLOCATE PREPARE s1;

-- 2. Drop the old (asset_id, status) unique key if present
SET @old_exists = (
  SELECT COUNT(*) FROM information_schema.statistics
  WHERE table_schema = DATABASE() AND table_name = 'asset_maintenance_schedules' AND index_name = 'uq_active_asset_schedule'
);
SET @stmt = IF(@old_exists > 0,
  'ALTER TABLE asset_maintenance_schedules DROP INDEX uq_active_asset_schedule',
  'SELECT "uq_active_asset_schedule already removed"');
PREPARE s2 FROM @stmt; EXECUTE s2; DEALLOCATE PREPARE s2;

-- 3. Add the generated column and its unique key if missing
SET @col_exists = (
  SELECT COUNT(*) FROM information_schema.columns
  WHERE table_schema = DATABASE() AND table_name = 'asset_maintenance_schedules' AND column_name = 'active_asset_id'
);
SET @stmt = IF(@col_exists = 0,
  'ALTER TABLE asset_maintenance_schedules ADD COLUMN active_asset_id VARCHAR(36) GENERATED ALWAYS AS (CASE WHEN status = ''SCHEDULED'' THEN asset_id ELSE NULL END) STORED, ADD UNIQUE KEY uq_one_scheduled_per_asset (active_asset_id)',
  'SELECT "active_asset_id already exists"');
PREPARE s3 FROM @stmt; EXECUTE s3; DEALLOCATE PREPARE s3;
