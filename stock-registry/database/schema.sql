-- Stock Registry & Low-Stock Alert System
-- MySQL 8.0+ Schema (InnoDB engine)
-- Campus Infrastructure Management System

CREATE DATABASE IF NOT EXISTS stock_registry
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE stock_registry;

-- ============================================================================
-- Table: modules
-- Purpose: Represents the hierarchical organizational breakdown (Civil,
-- Electrical, Plumbing, etc.) mapped directly to the SuperApp domain/area
-- model. Supports nested sub-modules via recursive self-referential parent_id.
-- ============================================================================
CREATE TABLE IF NOT EXISTS modules (
  id VARCHAR(36) PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  parent_id VARCHAR(36) DEFAULT NULL,
  area_code VARCHAR(50) DEFAULT NULL,
  description TEXT,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_modules_parent FOREIGN KEY (parent_id) REFERENCES modules(id) ON DELETE RESTRICT,
  INDEX idx_parent_id (parent_id),
  INDEX idx_area_code (area_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;


-- ============================================================================
-- Table: stock_items
-- Purpose: Master catalog of consumable inventory items bound to specific
-- modules. Tracks bulk quantities, low-stock thresholds, reorder quantities,
-- and unit cost. Durable serialised assets are stored separately in assets.
-- ============================================================================
CREATE TABLE IF NOT EXISTS stock_items (
  id VARCHAR(36) PRIMARY KEY,
  module_id VARCHAR(36) NOT NULL,
  sku VARCHAR(50) NOT NULL UNIQUE,
  name VARCHAR(150) NOT NULL,
  current_stock INT UNSIGNED NOT NULL DEFAULT 0,
  min_threshold INT UNSIGNED NOT NULL DEFAULT 0,
  reorder_qty INT UNSIGNED NOT NULL DEFAULT 1,
  unit VARCHAR(20) NOT NULL,
  unit_cost DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_stock_items_module FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE RESTRICT,
  INDEX idx_module_stock (module_id, current_stock),
  INDEX idx_stock_deleted_at (deleted_at),
  CONSTRAINT chk_reorder_qty CHECK (reorder_qty > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- Table: assets
-- Purpose: Registry of durable, individually identifiable campus assets such
-- as lawn mowers and water pumps. Assets do not use consumable stock balances.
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

-- ============================================================================
-- Table: asset_maintenance_records
-- Purpose: Append-only history of completed maintenance work on durable assets.
-- ============================================================================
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

-- ============================================================================
-- Table: asset_maintenance_schedules
-- Purpose: Mutable future maintenance schedule. Completed history remains in
-- asset_maintenance_records and is never rewritten by schedule updates.
-- ============================================================================
CREATE TABLE IF NOT EXISTS asset_maintenance_schedules (
  id VARCHAR(36) PRIMARY KEY,
  asset_id VARCHAR(36) NOT NULL,
  next_maintenance_date DATE NOT NULL,
  status ENUM('SCHEDULED', 'CANCELLED') NOT NULL DEFAULT 'SCHEDULED',
  updated_by VARCHAR(64) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  -- asset_id while SCHEDULED, NULL otherwise: enforces one active schedule per asset
  -- while allowing any number of CANCELLED rows (MySQL has no partial unique index)
  active_asset_id VARCHAR(36) GENERATED ALWAYS AS (CASE WHEN status = 'SCHEDULED' THEN asset_id ELSE NULL END) STORED,
  CONSTRAINT fk_maintenance_schedule_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE RESTRICT,
  UNIQUE KEY uq_one_scheduled_per_asset (active_asset_id),
  INDEX idx_schedule_asset (asset_id),
  INDEX idx_maintenance_schedule_due (status, next_maintenance_date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- Table: stock_transactions
-- Purpose: Audit ledger recording every stock movement (restocks, issues,
-- cycle-count adjustments, scrap). Enforces snapshotting of balance_before and
-- balance_after alongside operator identity and work order/PO. Entries can be
-- edited or soft-deleted to the 30-day Recycle Bin (deleted_at); the balance
-- chain is replayed on every such change and each change is audit-logged.
-- ============================================================================
CREATE TABLE IF NOT EXISTS stock_transactions (
  id VARCHAR(36) PRIMARY KEY,
  item_id VARCHAR(36) NOT NULL,
  type ENUM('RESTOCK', 'ISSUE', 'ADJUST', 'SCRAP') NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  balance_before INT UNSIGNED NOT NULL,
  balance_after INT UNSIGNED NOT NULL,
  performed_by VARCHAR(64) NOT NULL,
  reference_id VARCHAR(100) DEFAULT NULL,
  notes TEXT,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_stock_transactions_item FOREIGN KEY (item_id) REFERENCES stock_items(id) ON DELETE RESTRICT,
  INDEX idx_item_created (item_id, created_at),
  INDEX idx_tx_deleted_at (deleted_at),
  CONSTRAINT chk_quantity CHECK (type = 'ADJUST' OR quantity > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================================================
-- Table: audit_logs
-- Purpose: Tamper-evident ledger recording every system action, stock movement,
-- ledger edit/deletion, item note activity, deletion/restoration, and
-- calendar event creation/completion.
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
-- Table: entity_notes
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

-- ============================================================================
-- Table: calendar_events
-- Purpose: Persistent storage for custom calendar events created within the
-- Stock Registry subsystem. Stores both the internal subsystem event id (`id`)
-- and the external SuperApp Global Calendar identifier (`central_event_id`).
-- Supports module association, recurrence, completion tracking, and 30-day
-- Recycle Bin soft-deletion (`deleted_at`).
-- ============================================================================
CREATE TABLE IF NOT EXISTS calendar_events (
  id VARCHAR(36) PRIMARY KEY,
  title VARCHAR(200) NOT NULL,
  target_date DATE NOT NULL,
  recurrence VARCHAR(32) NOT NULL DEFAULT 'NONE',
  module_id VARCHAR(36) DEFAULT NULL,
  assigned_to VARCHAR(64) DEFAULT NULL,
  status ENUM('SCHEDULED', 'COMPLETED') NOT NULL DEFAULT 'SCHEDULED',
  central_event_id VARCHAR(64) DEFAULT NULL,
  created_by VARCHAR(64) NOT NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  completed_at TIMESTAMP NULL DEFAULT NULL,
  completed_by VARCHAR(64) DEFAULT NULL,
  deleted_at TIMESTAMP NULL DEFAULT NULL,
  CONSTRAINT fk_calendar_events_module FOREIGN KEY (module_id) REFERENCES modules(id) ON DELETE SET NULL,
  INDEX idx_calendar_target_date (target_date),
  INDEX idx_calendar_central_id (central_event_id),
  INDEX idx_calendar_deleted_at (deleted_at),
  INDEX idx_calendar_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
