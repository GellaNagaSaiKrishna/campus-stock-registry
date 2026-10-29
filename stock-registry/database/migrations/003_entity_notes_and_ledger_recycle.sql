-- Migration 003: Per-item Notes (replaces the global Handover Notes board) and
-- Recycle Bin support for individual stock ledger entries.
-- Campus Infrastructure Management System (Stock Registry Subsystem)
-- Safe to execute repeatedly on MySQL 8.0+

USE stock_registry;

-- ============================================================================
-- 1. Table: entity_notes
-- Purpose: Discussion notes attached to a single consumable (STOCK_ITEM) or
-- durable asset (ASSET), e.g. "Why was this restocked?" followed by the answer.
-- Supports pinning and 30-day Recycle Bin retention via deleted_at.
-- ============================================================================
CREATE TABLE IF NOT EXISTS entity_notes (
  id VARCHAR(64) PRIMARY KEY,
  entity_type ENUM('STOCK_ITEM', 'ASSET') NOT NULL,
  entity_id VARCHAR(36) NOT NULL,
  author_id VARCHAR(64) NOT NULL,
  author_name VARCHAR(100) NOT NULL,
  content TEXT NOT NULL,
  is_pinned TINYINT(1) NOT NULL DEFAULT 0,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_entity_notes_entity (entity_type, entity_id, deleted_at),
  INDEX idx_entity_notes_deleted (deleted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The legacy handover_notes table is intentionally left in place (not dropped)
-- so no historical data is lost. The application no longer reads from it.

-- ============================================================================
-- 2. Safely add deleted_at to stock_transactions (ledger entry Recycle Bin)
-- ============================================================================
SET @txd_col_exists = (
  SELECT COUNT(*)
  FROM information_schema.columns
  WHERE table_schema = DATABASE()
    AND table_name = 'stock_transactions'
    AND column_name = 'deleted_at'
);

SET @txd_stmt = IF(
  @txd_col_exists = 0,
  'ALTER TABLE stock_transactions ADD COLUMN deleted_at TIMESTAMP NULL DEFAULT NULL, ADD INDEX idx_tx_deleted_at (deleted_at)',
  'SELECT "Column deleted_at already exists in stock_transactions"'
);

PREPARE txd_stmt FROM @txd_stmt;
EXECUTE txd_stmt;
DEALLOCATE PREPARE txd_stmt;
