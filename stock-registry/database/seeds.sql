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
-- Seed Data: user_permissions
-- 4 RBAC privilege records demonstrating role assignments across modules.
-- ============================================================================
INSERT INTO user_permissions (user_id, module_id, privilege, granted_by) VALUES
  ('usr-admin-01', 'mod-civil', 'ASSIGN', 'usr-superadmin'),
  ('usr-civil-lead', 'mod-civil', 'EDIT', 'usr-admin-01'),
  ('usr-elec-tech', 'mod-electrical', 'EDIT', 'usr-superadmin'),
  ('usr-audit-staff', 'mod-plumbing', 'VIEW', 'usr-superadmin')
ON DUPLICATE KEY UPDATE privilege = VALUES(privilege), granted_by = VALUES(granted_by);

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
