import { NextRequest, NextResponse } from 'next/server';
import { MOCK_STOCK_ITEMS, StockItem } from '@/lib/mock-data';

interface RouteContext {
  params: {
    itemId: string;
  };
}

/**
 * GET /api/stock/[itemId]
 * Returns a single mock stock item based on params.itemId.
 */
export async function GET(
  _request: NextRequest,
  { params }: RouteContext
) {
  const { itemId } = params;

  // TODO: Real DB Integration (MySQL 8.0 + InnoDB):
  // 1. Verify caller session & RBAC privilege on target item's module.
  // 2. Query single stock item by primary key:
  //    SELECT s.id, s.name, s.sku, s.current_stock AS currentStock,
  //           s.min_threshold AS minThreshold, s.unit, s.unit_cost AS unitCost,
  //           s.module_id AS moduleId
  //    FROM stock_items s
  //    WHERE s.id = ?
  //    LIMIT 1;
  // 3. Return 404 if item not found:
  //    if (!rows.length) return NextResponse.json({ error: 'Stock item not found' }, { status: 404 });

  const existing = MOCK_STOCK_ITEMS.find((item: StockItem) => item.id === itemId);

  if (existing) {
    return NextResponse.json(existing, { status: 200 });
  }

  // Fallback mock item dynamically populated with the requested itemId
  const mockItem: StockItem = {
    id: itemId,
    name: `Campus Infrastructure Item (${itemId})`,
    sku: `SKU-${itemId.toUpperCase()}`,
    currentStock: 80,
    minThreshold: 20,
    unit: 'units',
    unitCost: 150.0,
    moduleId: 'mod-masonry',
  };

  return NextResponse.json(mockItem, { status: 200 });
}

/**
 * PATCH /api/stock/[itemId]
 * Reads body, returns mock updated item.
 */
export async function PATCH(
  request: NextRequest,
  { params }: RouteContext
) {
  const { itemId } = params;

  try {
    const body = await request.json();

    // TODO: Real DB Integration (MySQL 8.0 + InnoDB):
    // 1. Validate caller holds 'EDIT' privilege for this item's module.
    // 2. Execute parameterized UPDATE with row-level locking:
    //    UPDATE stock_items
    //    SET name = COALESCE(?, name),
    //        sku = COALESCE(?, sku),
    //        min_threshold = COALESCE(?, min_threshold),
    //        unit = COALESCE(?, unit),
    //        unit_cost = COALESCE(?, unit_cost),
    //        module_id = COALESCE(?, module_id)
    //    WHERE id = ?;
    // 3. If current_stock was explicitly modified via audit adjustment, write a
    //    corresponding entry to stock_transactions to preserve immutable ledger history.

    const baseItem = MOCK_STOCK_ITEMS.find((item: StockItem) => item.id === itemId) || {
      id: itemId,
      name: 'Campus Infrastructure Item',
      sku: `SKU-${itemId.toUpperCase()}`,
      currentStock: 100,
      minThreshold: 25,
      unit: 'units',
      unitCost: 200.0,
      moduleId: 'mod-masonry',
    };

    const updatedItem: StockItem = {
      ...baseItem,
      ...body,
      id: itemId, // Identifier cannot be mutated
    };

    return NextResponse.json(updatedItem, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }
}

/**
 * DELETE /api/stock/[itemId]
 * Returns 204 with no content.
 */
export async function DELETE(
  _request: NextRequest,
  { params }: RouteContext
) {
  const { itemId } = params;

  // TODO: Real DB Integration (MySQL 8.0 + InnoDB):
  // 1. Verify caller holds 'ASSIGN' or admin privilege on the module.
  // 2. Check foreign key constraints before deletion:
  //    SELECT COUNT(*) AS tx_count FROM stock_transactions WHERE item_id = ?;
  // 3. If transactions exist, either perform soft-delete (e.g. UPDATE stock_items SET is_archived = 1)
  //    or reject with 409 Conflict to preserve immutable ledger integrity.
  // 4. Otherwise execute hard delete:
  //    DELETE FROM stock_items WHERE id = ?;

  void itemId; // Suppress unused parameter warning

  return new NextResponse(null, { status: 204 });
}
