-- Migration 002: Add Audit Log, Soft-Delete (Recycle Bin), and Handover Notes Log
-- Campus Infrastructure Management System (Stock Registry Subsystem)

USE stock_registry;

-- 1. Safely add deleted_at to stock_items if not already present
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

-- 2. Safely add updated_at to stock_transactions if not already present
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

-- 3. Table: audit_logs
-- Purpose: Tamper-evident ledger recording every system action, stock movement,
-- note modification, item deletion/restoration, and handover post.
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

-- 4. Table: handover_notes
-- Purpose: Chat-like institutional handover and notice log where departing staff,
-- store managers, and team members leave practical tips and transfer notes.
CREATE TABLE IF NOT EXISTS handover_notes (
  id VARCHAR(36) PRIMARY KEY,
  author_name VARCHAR(100) NOT NULL,
  author_id VARCHAR(64) NOT NULL,
  title VARCHAR(200) DEFAULT NULL,
  content TEXT NOT NULL,
  category VARCHAR(50) NOT NULL DEFAULT 'GENERAL',
  is_pinned TINYINT(1) NOT NULL DEFAULT 0,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_notes_pinned (is_pinned, created_at DESC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
