import { NextRequest, NextResponse } from 'next/server';
import { MOCK_STOCK_ITEMS, MOCK_LEDGER } from '@/lib/mock-data';
import {
  validateTransaction,
  applyTransaction,
  buildTransactionRecord,
} from '@/lib/transactions';
import type { TransactionRequest } from '@/lib/transactions';

interface RouteContext {
  params: {
    itemId: string;
  };
}

/**
 * GET /api/stock/[itemId]/transactions
 * Returns the ledger history for a specific stock item.
 */
export async function GET(
  _request: NextRequest,
  { params }: RouteContext
) {
  const { itemId } = params;

  // TODO: Real DB Integration (MySQL 8.0 + InnoDB):
  // SELECT t.id, t.item_id AS itemId, t.type, t.quantity,
  //        t.balance_after AS balanceAfter, t.performed_by AS performedBy,
  //        t.note, t.created_at AS createdAt
  // FROM stock_transactions t
  // WHERE t.item_id = ?
  // ORDER BY t.created_at DESC
  // LIMIT 100;

  const history = MOCK_LEDGER.filter((entry) => entry.itemId === itemId);
  return NextResponse.json(history, { status: 200 });
}

/**
 * POST /api/stock/[itemId]/transactions
 * Records an ISSUE, RESTOCK, ADJUST, or SCRAP transaction against the given stock item.
 *
 * Body: { type: 'ISSUE'|'RESTOCK'|'ADJUST'|'SCRAP', quantity: number, performedBy?: string, note?: string }
 *
 * Negative-inventory guard: ISSUE and SCRAP requests are rejected with HTTP 422 when
 * quantity exceeds the item's current stock.
 *
 * MySQL 8.0 InnoDB row-level locking strategy (for production reference):
 *   START TRANSACTION;
 *   SELECT current_stock FROM stock_items WHERE id = ? FOR UPDATE;
 *   -- Validate: current_stock - quantity >= 0 for ISSUE/SCRAP type
 *   UPDATE stock_items SET current_stock = current_stock [+|-] ? WHERE id = ?;
 *   INSERT INTO stock_transactions (id, item_id, type, quantity, balance_before, balance_after, performed_by, notes, created_at)
 *   VALUES (UUID(), ?, ?, ?, ?, ?, ?, ?, NOW());
 *   COMMIT;
 */
export async function POST(
  request: NextRequest,
  { params }: RouteContext
) {
  const { itemId } = params;

  try {
    const body = await request.json();

    const req: TransactionRequest = {
      itemId,
      type: body.type,
      quantity: body.quantity,
      performedBy: body.performedBy ?? 'usr-supervisor-01',
      note: body.note || body.notes,
    };

    // Find the item (in dev, search mock data)
    const item = MOCK_STOCK_ITEMS.find((i) => i.id === itemId);
    if (!item) {
      return NextResponse.json(
        { error: `Stock item '${itemId}' not found.` },
        { status: 404 }
      );
    }

    // Validate business rules (type, quantity > 0, sufficient stock for ISSUE/SCRAP)
    const validationError = validateTransaction(req, item.currentStock);
    if (validationError) {
      const status = validationError.startsWith('Insufficient') ? 422 : 400;
      return NextResponse.json({ error: validationError }, { status });
    }

    // Compute new balance and mutate mock stock (mirrors the DB UPDATE)
    const balanceAfter = applyTransaction(req.type, item.currentStock, req.quantity);
    item.currentStock = balanceAfter; // mutate in-memory mock (dev only)

    // Write immutable ledger entry
    const txn = buildTransactionRecord(req, balanceAfter);
    MOCK_LEDGER.push({
      id: txn.id,
      itemId: txn.itemId,
      type: txn.type,
      quantity: txn.quantity,
      balanceAfter: txn.balanceAfter,
      performedBy: txn.performedBy,
      note: txn.note,
      createdAt: txn.createdAt,
    });

    return NextResponse.json(txn, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }
}