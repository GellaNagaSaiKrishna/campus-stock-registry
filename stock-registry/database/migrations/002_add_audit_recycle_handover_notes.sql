-- Migration 002: Add Assets Tables, Audit Log, Soft-Delete (Recycle Bin), and Handover Notes Log
-- Campus Infrastructure Management System (Stock Registry Subsystem)
-- Safe to execute repeatedly on MySQL 8.0+

USE stock_registry;

-- ============================================================================
-- 1. Ensure Durable Assets Tables Exist
-- ============================================================================
CREATE TABLE IF NOT EXISTS assets (
  id VARCHAR(36) PRIMARY KEY,
  module_id VARCHAR(36) NOT NULL,
  name VARCHAR(150) NOT NULL,
  asset_tag VARCHAR(64) NOT NULL UNIQUE,
  serial_number VARCHAR(100) NOT NULL UNIQUE,
  status ENUM('ACTIVE', 'IN_REPAIR', 'RETIRED', 'LOST') NOT NULL DEFAULT 'ACTIVE',
  purchase_date DATE DEFAULT NULL,
  purchase_cost DECIMAL(10, 2) DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_assets_module FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE RESTRICT,
  INDEX idx_assets_module (module_id),
  INDEX idx_assets_status (status),
  CONSTRAINT chk_asset_purchase_cost CHECK (purchase_cost IS NULL OR purchase_cost >= 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS asset_maintenance_records (
  id VARCHAR(36) PRIMARY KEY,
  asset_id VARCHAR(36) NOT NULL,
  completed_at DATE NOT NULL,
  notes TEXT,
  created_by VARCHAR(64) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_maintenance_record_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE RESTRICT,
  INDEX idx_maintenance_record_asset (asset_id, completed_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS asset_maintenance_schedules (
  id VARCHAR(36) PRIMARY KEY,
  asset_id VARCHAR(36) NOT NULL,
  next_maintenance_date DATE NOT NULL,
  status ENUM('SCHEDULED', 'CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
  updated_by VARCHAR(64) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_maintenance_schedule_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE RESTRICT,
  UNIQUE KEY uq_active_asset_schedule (asset_id, status),
  INDEX idx_maintenance_schedule_due (status, next_maintenance_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 2. Safely add deleted_at to stock_items if not already present
-- ============================================================================
SET @col_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'stock_items'
    AND column_name = 'deleted_at'
);

SET @stmt = IF(
  @col_exists = 0,
  'ALTER TABLE stock_items ADD COLUMN deleted_at TIMESTAMP NULL DEFAULT NULL, ADD INDEX idx_stock_deleted_at (deleted_at)',
  'SELECT "Column deleted_at already exists in stock_items"'
);

PREPARE stmt FROM @stmt;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

-- ============================================================================
-- 3. Safely add updated_at to stock_transactions if not already present
-- ============================================================================
SET @tx_col_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'stock_transactions'
    AND column_name = 'updated_at'
);

SET @tx_stmt = IF(
  @tx_col_exists = 0,
  'ALTER TABLE stock_transactions ADD COLUMN updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP',
  'SELECT "Column updated_at already exists in stock_transactions"'
);

PREPARE tx_stmt FROM @tx_stmt;
EXECUTE tx_stmt;
DEALLOCATE PREPARE tx_stmt;

-- ============================================================================
-- 4. Table: audit_logs
-- Purpose: Tamper-evident ledger recording every system action, stock movement,
-- note modification, item deletion/restoration, and handover post.
-- ============================================================================
CREATE TABLE IF NOT EXISTS audit_logs (
  id VARCHAR(36) PRIMARY KEY,
  action VARCHAR(64) NOT NULL,
  entity_type VARCHAR(32) NOT NULL,
  entity_id VARCHAR(64) NOT NULL,
  entity_name VARCHAR(255) DEFAULT NULL,
  performed_by VARCHAR(64) NOT NULL,
  details TEXT DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_audit_created (created_at DESC),
  INDEX idx_audit_action (action),
  INDEX idx_audit_entity (entity_type, entity_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- 5. Table: handover_notes
-- Purpose: Chat-like institutional handover and notice log where departing staff,
-- store managers, and team members leave practical tips and transfer notes.
-- Supports soft-delete with 30-day Recycle Bin lifecycle.
-- ============================================================================
CREATE TABLE IF NOT EXISTS handover_notes (
  id VARCHAR(36) PRIMARY KEY,
  author_name VARCHAR(100) NOT NULL,
  author_id VARCHAR(64) NOT NULL,
  title VARCHAR(200) DEFAULT NULL,
  content TEXT NOT NULL,
  category VARCHAR(50) NOT NULL DEFAULT 'GENERAL',
  is_pinned TINYINT(1) NOT NULL DEFAULT 0,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_notes_pinned (is_pinned, created_at DESC),
  INDEX idx_notes_deleted (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Safely add deleted_at to handover_notes in case table existed previously without it
SET @hn_col_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'handover_notes'
    AND column_name = 'deleted_at'
);

SET @hn_stmt = IF(
  @hn_col_exists = 0,
  'ALTER TABLE handover_notes ADD COLUMN deleted_at TIMESTAMP NULL DEFAULT NULL, ADD INDEX idx_notes_deleted (deleted_at)',
  'SELECT "Column deleted_at already exists in handover_notes"'
);

PREPARE hn_stmt FROM @hn_stmt;
EXECUTE hn_stmt;
DEALLOCATE PREPARE hn_stmt;
