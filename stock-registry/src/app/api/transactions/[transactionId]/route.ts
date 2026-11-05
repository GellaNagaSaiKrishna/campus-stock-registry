import { NextRequest, NextResponse } from 'next/server';
import { getActorId } from '@/lib/identity';
import { userDisplayName } from '@/lib/users';
import { recycleTransaction, updateTransaction } from '@/lib/ledger';
import type { TransactionUpdate } from '@/lib/ledger';
import { isPlainObject, MAX_MYSQL_INT } from '@/lib/validation';

interface RouteContext {
  params: { transactionId: string };
}

/**
 * PATCH /api/transactions/[transactionId]
 * Body: { quantity?: number, referenceId?: string | null, notes?: string | null, performedBy?: string }
 *
 * Quantity changes replay every later entry for the item and update its stock
 * on hand; they are rejected with 422 if any later ISSUE/SCRAP would go negative.
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  if (!isPlainObject(body)) {
    return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
  }

  const changes: TransactionUpdate = {};

  if (body.quantity !== undefined) {
    if (typeof body.quantity !== 'number' || !Number.isInteger(body.quantity) || body.quantity < 0 || body.quantity > MAX_MYSQL_INT) {
      return NextResponse.json({ error: 'quantity must be a non-negative integer within valid range' }, { status: 400 });
    }
    changes.quantity = body.quantity;
  }
  for (const field of ['referenceId', 'notes'] as const) {
    const value = body[field];
    if (value !== undefined) {
      if (value !== null && typeof value !== 'string') {
        return NextResponse.json({ error: `Field "${field}" must be a string` }, { status: 400 });
      }
      changes[field] = value === null ? null : value.trim();
    }
  }

  if (Object.keys(changes).length === 0) {
    return NextResponse.json(
      { error: 'Provide at least one of quantity, referenceId, or notes' },
      { status: 400 }
    );
  }

  try {
    const performedBy =
      typeof body.performedBy === 'string' && body.performedBy.trim()
        ? body.performedBy.trim()
        : userDisplayName(getActorId(request));
    const result = await updateTransaction(params.transactionId, changes, performedBy);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(
      { ...result.data, message: 'Ledger entry updated' },
      { status: 200 }
    );
  } catch (error) {
    console.error('Error updating ledger entry:', error);
    return NextResponse.json({ error: 'Failed to update ledger entry' }, { status: 500 });
  }
}

/**
 * DELETE /api/transactions/[transactionId]?performedBy=...
 * Moves the ledger entry to the 30-day Recycle Bin and reverses its effect on
 * the item's stock on hand (later entries are replayed).
 */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const { searchParams } = new URL(request.url);
    const performedBy = searchParams.get('performedBy') || userDisplayName(getActorId(request));
    const result = await recycleTransaction(params.transactionId, performedBy);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    return NextResponse.json(
      {
        message: 'Ledger entry moved to Recycle Bin. It will be permanently removed after 30 days.',
        id: params.transactionId,
        currentStock: result.data.stockAfter,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Error deleting ledger entry:', error);
    return NextResponse.json({ error: 'Failed to delete ledger entry' }, { status: 500 });
  }
}
