USE stock_registry;

-- ============================================================================
-- Seed Data: modules
-- 5 root modules (Civil, Electrical, Plumbing, Carpentry, Landscaping)
-- and hierarchical sub-modules under Civil and Electrical.
-- ============================================================================
INSERT INTO modules (id, name, parent_id, area_code, description) VALUES
  -- 5 Root Modules
  ('mod-civil', 'Civil Engineering', NULL, 'CIVIL', 'Civil infrastructure, building structures, and physical campus maintenance'),
  ('mod-electrical', 'Electrical', NULL, 'ELEC', 'Campus electrical systems, power distribution, backup generators, and lighting'),
  ('mod-plumbing', 'Plumbing', NULL, 'PLUMB', 'Water supply, drainage networks, sanitation systems, and pump infrastructure'),
  ('mod-carpentry', 'Carpentry', NULL, 'CARP', 'Woodwork fabrication, classroom furniture, door/window frame repairs, and cabinetry'),
  ('mod-landscaping', 'Landscaping', NULL, 'LAND', 'Campus groundskeeping, gardens, botanical upkeep, and irrigation systems'),

  -- Sub-modules under Civil Engineering ('mod-civil')
  ('mod-masonry', 'Masonry', 'mod-civil', 'CIVIL-MASONRY', 'Brickwork, concrete casting, plastering, and structural masonry repairs'),
  ('mod-painting', 'Painting', 'mod-civil', 'CIVIL-PAINTING', 'Interior/exterior wall painting, waterproofing coats, and surface finishing'),
  ('mod-flooring', 'Flooring', 'mod-civil', 'CIVIL-FLOORING', 'Floor tile installation, terrazzo polishing, grouting, and marble restoration'),

  -- Sub-modules under Electrical ('mod-electrical')
  ('mod-wiring', 'Wiring', 'mod-electrical', 'ELEC-WIRING', 'Cables, conduits, cable trays, junction boxes, and distribution panels'),
  ('mod-fixtures', 'Fixtures', 'mod-electrical', 'ELEC-FIXTURES', 'Indoor/outdoor luminaires, ceiling fans, LED panels, and power sockets')
ON DUPLICATE KEY UPDATE name = VALUES(name), description = VALUES(description);

-- ============================================================================
-- Seed Data: stock_items
-- 8 inventory items across modules with realistic campus materials,
-- SKUs, stock balances, safety thresholds, and reorder levels.
-- ============================================================================
INSERT INTO stock_items (id, module_id, sku, name, current_stock, min_threshold, reorder_qty, unit, unit_cost) VALUES
  ('item-cement', 'mod-masonry', 'CIV-MAS-001', 'Portland Pozzolana Cement 50kg Bag', 120, 40, 50, 'Bags', 385.00),
  ('item-bricks', 'mod-masonry', 'CIV-MAS-002', 'Standard Red Clay Bricks (1000 pcs pallet)', 15, 5, 10, 'Pallets', 8500.00),
  ('item-paint-white', 'mod-painting', 'CIV-PNT-001', 'Exterior Weathercoat Paint White 20L', 8, 15, 25, 'Buckets', 3450.00),
  ('item-tiles', 'mod-flooring', 'CIV-FLR-001', 'Vitrified Ceramic Floor Tiles 600x600mm', 60, 20, 40, 'Boxes', 920.00),
  ('item-wire-copper', 'mod-wiring', 'ELE-WIR-001', 'FR PVC Insulated Copper Wire 2.5 sq mm (90m)', 45, 20, 30, 'Rolls', 1850.00),
  ('item-led-tube', 'mod-fixtures', 'ELE-FIX-001', '4ft LED Batten Tube Light 20W 6500K', 12, 25, 50, 'Units', 420.00),
  ('item-cpvc-pipe', 'mod-plumbing', 'PLM-PIP-001', 'CPVC Schedule 40 Pipe 1-inch (3m)', 35, 15, 40, 'Pipes', 460.00),
  ('item-teak-plywood', 'mod-carpentry', 'CRP-PLY-001', 'Commercial Teak Plywood Board 8x4 ft 18mm', 4, 10, 20, 'Sheets', 2150.00)
ON DUPLICATE KEY UPDATE name = VALUES(name), current_stock = VALUES(current_stock);


-- ============================================================================
-- Seed Data: stock_transactions
-- 5 immutable audit ledger entries recording operations (RESTOCK, ISSUE, SCRAP)
-- with mathematical balance integrity matching stock_items.current_stock.
-- ============================================================================
INSERT INTO stock_transactions (id, item_id, type, quantity, balance_before, balance_after, performed_by, reference_id, notes, created_at) VALUES
  ('txn-001', 'item-cement', 'RESTOCK', 50, 70, 120, 'usr-civil-lead', 'PO-2026-0891', 'Bulk supplier delivery received from UltraTech depot for Academic Complex renovations', '2026-09-10 09:30:00'),
  ('txn-002', 'item-bricks', 'ISSUE', 5, 20, 15, 'usr-civil-lead', 'WO-CAMPUS-412', 'Dispatched to Student Activity Center boundary wall restoration site', '2026-09-11 14:15:00'),
  ('txn-003', 'item-paint-white', 'ISSUE', 7, 15, 8, 'usr-civil-lead', 'WO-CAMPUS-430', 'Dispatched for Hostel Block 4 exterior monsoon recoating', '2026-09-12 11:00:00'),
  ('txn-004', 'item-wire-copper', 'RESTOCK', 25, 20, 45, 'usr-elec-tech', 'PO-2026-0904', 'Standard monthly replenishment batch received from Havells authorized distributor', '2026-09-13 16:45:00'),
  ('txn-005', 'item-led-tube', 'SCRAP', 3, 15, 12, 'usr-elec-tech', 'SCRAP-REP-102', 'Glass crack damage detected during transit inspection; discarded per safety protocol', '2026-09-14 10:20:00')
ON DUPLICATE KEY UPDATE notes = VALUES(notes);

-- ============================================================================
-- Seed Data: audit_logs
-- Initial activity trace for compliance, security tracking, and verification.
-- ============================================================================
INSERT INTO audit_logs (id, action, entity_type, entity_id, entity_name, performed_by, details, created_at) VALUES
  ('aud-001', 'STOCK_RESTOCK', 'STOCK_ITEM', 'item-cement', 'Portland Pozzolana Cement 50kg Bag', 'Divyansh Sharma', 'Restocked 50 Bags (balance: 70 -> 120). PO: PO-2026-0891', '2026-09-10 09:30:00'),
  ('aud-002', 'STOCK_ISSUE', 'STOCK_ITEM', 'item-bricks', 'Standard Red Clay Bricks (1000 pcs pallet)', 'Divyansh Sharma', 'Issued 5 Pallets (balance: 20 -> 15). Work Order: WO-CAMPUS-412', '2026-09-11 14:15:00'),
  ('aud-003', 'STOCK_ISSUE', 'STOCK_ITEM', 'item-paint-white', 'Exterior Weathercoat Paint White 20L', 'Anvit Agarwal', 'Issued 7 Buckets (balance: 15 -> 8). Work Order: WO-CAMPUS-430', '2026-09-12 11:00:00'),
  ('aud-004', 'NOTE_EDITED', 'TRANSACTION', 'txn-003', 'Transaction txn-003 Note', 'Anvit Agarwal', 'Updated note for transaction txn-003 to include contractor reference', '2026-09-12 14:20:00'),
  ('aud-005', 'STOCK_RESTOCK', 'STOCK_ITEM', 'item-wire-copper', 'FR PVC Insulated Copper Wire 2.5 sq mm', 'GN Sai Krishna', 'Replenished 25 Rolls (balance: 20 -> 45). PO: PO-2026-0904', '2026-09-13 16:45:00'),
  ('aud-006', 'STOCK_SCRAP', 'STOCK_ITEM', 'item-led-tube', '4ft LED Batten Tube Light 20W 6500K', 'Eshaan Jaiswal', 'Scrapped 3 Units due to transit crack damage (balance: 15 -> 12)', '2026-09-14 10:20:00')
ON DUPLICATE KEY UPDATE details = VALUES(details);

-- ============================================================================
-- Seed Data: entity_notes
-- Discussion notes attached to individual consumables and assets.
-- ============================================================================
INSERT INTO entity_notes (id, entity_type, entity_id, author_id, author_name, content, is_pinned, created_at) VALUES
  ('note-001', 'STOCK_ITEM', 'item-cement', 'usr-divyansh', 'Divyansh Sharma', 'Primary supplier is Rajkot Building Depot (Hemantbhai +91 98250 11223). Deliveries take ~48 hours to reach the Gate 1 unloading dock. Inspect bags for moisture before signing the challan.', 1, '2026-10-17 11:30:00'),
  ('note-002', 'STOCK_ITEM', 'item-cement', 'usr-anvit', 'Anvit Agarwal', 'Why was this restocked by 50 bags in September? We were already above threshold.', 0, '2026-10-18 10:05:00'),
  ('note-003', 'STOCK_ITEM', 'item-cement', 'usr-divyansh', 'Divyansh Sharma', 'The Academic Complex renovation needed ~45 bags the following week, so we ordered ahead to avoid a mid-project shortage (PO-2026-0891).', 0, '2026-10-18 10:40:00'),
  ('note-004', 'STOCK_ITEM', 'item-paint-white', 'usr-anvit', 'Anvit Agarwal', 'Stock up by June before the monsoon. In an emergency, the Asian Paints distributor in Gandhinagar Sector 11 supplies same-day at our campus rate.', 1, '2026-10-18 15:45:00'),
  ('note-005', 'STOCK_ITEM', 'item-wire-copper', 'usr-sai', 'GN Sai Krishna', 'Substation 3 takes only fire-retardant (FR) 2.5 and 4.0 sq mm rolls. Never issue non-FR cabling for the high-voltage utility trenches.', 1, '2026-10-19 09:15:00'),
  ('note-006', 'ASSET', 'ast-004', 'usr-eshaan', 'Eshaan Jaiswal', 'Run the generator under load for 15 minutes every Friday and log the fuel level before the monthly service.', 0, '2026-10-20 16:00:00')
ON DUPLICATE KEY UPDATE content = VALUES(content);

-- ============================================================================
-- Seed Data: assets
-- Durable equipment and infrastructure machinery tracked across modules.
-- ============================================================================
INSERT INTO assets (id, module_id, name, asset_tag, serial_number, status, purchase_date, purchase_cost) VALUES
  ('ast-001', 'mod-landscaping', 'Honda Commercial Lawn Mower HRU196', 'AST-LAND-001', 'HRU-882910', 'ACTIVE', '2025-03-15', 42000.00),
  ('ast-002', 'mod-plumbing', 'Kirloskar 5HP Submersible Borewell Pump', 'AST-PLM-002', 'KIR-773194', 'ACTIVE', '2024-11-20', 36500.00),
  ('ast-003', 'mod-civil', 'Bosch Heavy-Duty Demolition Rotary Hammer 1500W', 'AST-CIV-003', 'BSH-441829', 'IN_REPAIR', '2025-06-10', 28900.00),
  ('ast-004', 'mod-electrical', 'Cummins 125kVA Standby Diesel Generator Set', 'AST-ELE-004', 'CUM-991204', 'ACTIVE', '2023-08-01', 580000.00)
ON DUPLICATE KEY UPDATE name = VALUES(name), status = VALUES(status);

-- ============================================================================
-- Seed Data: asset_maintenance_records
-- Historical maintenance logs for durable assets.
-- ============================================================================
INSERT INTO asset_maintenance_records (id, asset_id, completed_at, notes, created_by) VALUES
  ('mr-001', 'ast-001', '2026-09-01', 'Quarterly blade sharpening, engine oil flush, and air filter replacement.', 'usr-anvit'),
  ('mr-002', 'ast-002', '2026-08-15', 'Capacitor bank inspection and impeller clearance check; operating at nominal pressure.', 'usr-sai')
ON DUPLICATE KEY UPDATE notes = VALUES(notes);

-- ============================================================================
-- Seed Data: calendar_events
-- Custom events created within the Stock Registry subsystem.
-- ============================================================================
INSERT INTO calendar_events (id, title, target_date, recurrence, module_id, assigned_to, status, central_event_id, created_by, created_at) VALUES
  ('cal-evt-001', 'Monthly Inventory Count — Electrical Stores', '2026-11-20', 'MONTHLY', 'mod-electrical', 'usr-sai', 'SCHEDULED', NULL, 'Divyansh Sharma', '2026-10-15 10:00:00'),
  ('cal-evt-002', 'Annual DG Set Fuel Line Inspection', '2026-12-05', 'NONE', 'mod-electrical', 'usr-anvit', 'SCHEDULED', NULL, 'Anvit Agarwal', '2026-10-20 14:30:00')
ON DUPLICATE KEY UPDATE title = VALUES(title), target_date = VALUES(target_date);


