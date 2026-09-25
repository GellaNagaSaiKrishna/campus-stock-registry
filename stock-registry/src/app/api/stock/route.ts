import { NextRequest, NextResponse } from 'next/server';
import { MOCK_STOCK_ITEMS, StockItem } from '@/lib/mock-data';

/**
 * GET /api/stock
 * Returns a JSON array of 5 mock stock items.
 * Supports optional query parameter filtering by moduleId or low-stock status.
 */
export async function GET(request: NextRequest) {
  // TODO: Real DB Integration (MySQL 8.0 + InnoDB):
  // 1. Authenticate request and extract SuperApp identity via getCurrentUser() / JWT claims.
  // 2. Resolve caller's authorized module scope using MySQL 8.0 Recursive Common Table Expression (CTE):
  //    WITH RECURSIVE authorized_modules AS (
  //      SELECT module_id FROM user_permissions WHERE user_id = ? AND privilege IN ('VIEW', 'EDIT', 'ASSIGN')
  //      UNION ALL
  //      SELECT m.id FROM modules m INNER JOIN authorized_modules am ON m.parent_id = am.module_id
  //    )
  //    SELECT s.id, s.name, s.sku, s.current_stock AS currentStock,
  //           s.min_threshold AS minThreshold, s.unit, s.unit_cost AS unitCost,
  //           s.module_id AS moduleId
  //    FROM stock_items s
  //    WHERE s.module_id IN (SELECT module_id FROM authorized_modules)
  //    ORDER BY s.name ASC;
  // 3. Execute parameterized query using pool.query() from @/lib/db.

  const { searchParams } = new URL(request.url);
  const moduleId = searchParams.get('moduleId');
  const lowStockOnly = searchParams.get('lowStockOnly') === 'true';

  let items = [...MOCK_STOCK_ITEMS];

  if (moduleId) {
    items = items.filter((item) => item.moduleId === moduleId);
  }

  if (lowStockOnly) {
    items = items.filter((item) => item.currentStock <= item.minThreshold);
  }

  return NextResponse.json(items, { status: 200 });
}

/**
 * POST /api/stock
 * Creates a new stock item.
 * Reads request body with await request.json() and returns 201 with mock created item.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    // TODO: Real DB Integration (MySQL 8.0 + InnoDB):
    // 1. Validate caller holds 'EDIT' privilege on body.moduleId via RBAC CTE.
    // 2. Validate input constraints (e.g., unique SKU, positive unit cost, min threshold >= 0).
    // 3. Insert into MySQL stock_items table:
    //    INSERT INTO stock_items (id, module_id, sku, name, current_stock, min_threshold, unit, unit_cost)
    //    VALUES (UUID(), ?, ?, ?, ?, ?, ?, ?);
    // 4. Handle MySQL error codes:
    //    - ER_DUP_ENTRY (1062) for duplicate SKU -> return 409 Conflict.
    //    - ER_NO_REFERENCED_ROW_2 (1452) for invalid moduleId -> return 400 Bad Request.

    const newItem: StockItem = {
      id: `item-${Date.now()}`,
      name: body.name || 'New Infrastructure Stock Item',
      sku: body.sku || `SKU-${Date.now().toString().slice(-6)}`,
      currentStock: typeof body.currentStock === 'number' ? body.currentStock : 0,
      minThreshold: typeof body.minThreshold === 'number' ? body.minThreshold : 10,
      unit: body.unit || 'units',
      unitCost: typeof body.unitCost === 'number' ? body.unitCost : 0.0,
      moduleId: body.moduleId || 'mod-masonry',
    };

    return NextResponse.json(newItem, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }
}
