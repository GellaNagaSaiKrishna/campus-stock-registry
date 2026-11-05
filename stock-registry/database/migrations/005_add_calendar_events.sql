-- Migration 005: Persistent Calendar Events with SuperApp Global Calendar mapping.
-- Campus Infrastructure Management System (Stock Registry Subsystem)
-- Safe to execute repeatedly on MySQL 8.0+

USE stock_registry;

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

