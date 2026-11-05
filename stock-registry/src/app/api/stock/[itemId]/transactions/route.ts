import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from 'mysql2';
import pool from '@/lib/db';
import { getActorId } from '@/lib/identity';
import { isPlainObject } from '@/lib/validation';
import { recordAuditLog } from '@/lib/audit';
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
 * Returns the active ledger history for a specific stock item (entries in the
 * Recycle Bin are excluded).
 */
export async function GET(
  _request: NextRequest,
  { params }: RouteContext
) {
  const { itemId } = params;

  try {
    const [history] = await pool.query<RowDataPacket[]>(
      `SELECT id, item_id AS itemId, type, quantity,
              balance_before AS balanceBefore, balance_after AS balanceAfter,
              performed_by AS performedBy, reference_id AS referenceId,
              notes, created_at AS createdAt
       FROM stock_transactions
       WHERE item_id = ? AND deleted_at IS NULL
       ORDER BY created_at DESC, id DESC`,
      [itemId]
    );

    return NextResponse.json(history, { status: 200 });
  } catch (error) {
    console.error('Transaction history error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}

/**
 * POST /api/stock/[itemId]/transactions
 * Records an ISSUE, RESTOCK, ADJUST, or SCRAP transaction against the given stock item.
 *
 * Body: { type: 'ISSUE'|'RESTOCK'|'ADJUST'|'SCRAP', quantity: number, performedBy?: string, referenceId?: string, notes?: string }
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

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }

  if (!isPlainObject(body)) {
    return NextResponse.json(
      { error: 'Request body must be a JSON object' },
      { status: 400 }
    );
  }

  const rawPerformedBy = typeof body.performedBy === 'string' ? body.performedBy : getActorId(request);
  const req: TransactionRequest = {
    itemId,
    type: body.type as TransactionRequest['type'],
    quantity: body.quantity as number,
    performedBy: rawPerformedBy.trim(),
    referenceId: typeof body.referenceId === 'string' ? body.referenceId.trim() : undefined,
    notes: typeof body.notes === 'string' ? body.notes.trim() : undefined,
  };

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    const [rows] = await connection.query<RowDataPacket[]>(
      'SELECT name, current_stock AS currentStock FROM stock_items WHERE id = ? AND deleted_at IS NULL FOR UPDATE',
      [itemId]
    );

    if (!rows.length) {
      await connection.rollback();
      return NextResponse.json(
        { error: `Stock item '${itemId}' not found.` },
        { status: 404 }
      );
    }

    const balanceBefore = Number(rows[0].currentStock);
    const validationError = validateTransaction(req, balanceBefore);
    if (validationError) {
      await connection.rollback();
      const status = validationError.startsWith('Insufficient') ? 422 : 400;
      return NextResponse.json({ error: validationError }, { status });
    }

    const balanceAfter = applyTransaction(req.type, balanceBefore, req.quantity);
    const txn = buildTransactionRecord(req, balanceBefore, balanceAfter);

    await connection.query(
      'UPDATE stock_items SET current_stock = ? WHERE id = ?',
      [balanceAfter, itemId]
    );

    await connection.query(
      `INSERT INTO stock_transactions
        (id, item_id, type, quantity, balance_before, balance_after,
         performed_by, reference_id, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        txn.id,
        txn.itemId,
        txn.type,
        txn.quantity,
        txn.balanceBefore,
        txn.balanceAfter,
        txn.performedBy,
        txn.referenceId ?? null,
        txn.notes ?? null,
      ]
    );

    await connection.commit();

    // Record in tamper-evident Audit Log
    const actionMap: Record<string, string> = {
      RESTOCK: 'STOCK_RESTOCK',
      ISSUE: 'STOCK_ISSUE',
      ADJUST: 'STOCK_ADJUST',
      SCRAP: 'STOCK_SCRAP',
    };
    await recordAuditLog({
      action: actionMap[txn.type] || 'STOCK_ADJUST',
      entityType: 'STOCK_ITEM',
      entityId: itemId,
      entityName: rows[0].name || itemId,
      performedBy: txn.performedBy,
      details: `${txn.type} of ${txn.quantity} units (balance: ${txn.balanceBefore} -> ${txn.balanceAfter})${txn.notes ? `. Note: ${txn.notes}` : ''}${txn.referenceId ? `. Ref: ${txn.referenceId}` : ''}`,
    });

    return NextResponse.json(txn, { status: 201 });
  } catch (error) {
    await connection.rollback();
    console.error('Transaction mutation error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  } finally {
    connection.release();
  }
}