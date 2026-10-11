-- Add durable asset and recurring maintenance models to an existing stock_registry database.
-- Safe to run more than once because each table is created only when absent.

USE stock_registry;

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

CREATE TABLE IF NOT EXISTS asset_maintenance_schedules (
  id VARCHAR(36) PRIMARY KEY,
  asset_id VARCHAR(36) NOT NULL,
  interval_days INT UNSIGNED NOT NULL,
  last_serviced_at DATE DEFAULT NULL,
  next_service_at DATE NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_maintenance_asset FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
  INDEX idx_maintenance_due (active, next_service_at),
  INDEX idx_maintenance_asset (asset_id),
  CONSTRAINT chk_maintenance_interval CHECK (interval_days > 0)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
