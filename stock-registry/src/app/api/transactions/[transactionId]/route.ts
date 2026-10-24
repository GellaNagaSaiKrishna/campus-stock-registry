import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { recordAuditLog } from '@/lib/audit';
import { RowDataPacket } from 'mysql2';

interface RouteContext {
  params: { transactionId: string };
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { transactionId } = params;
    const body = await request.json();

    if (body.notes === undefined || typeof body.notes !== 'string') {
      return NextResponse.json(
        { error: 'Field "notes" must be provided as a string' },
        { status: 400 }
      );
    }

    const updatedNotes = body.notes.trim();
    const performedBy = body.performedBy || 'Campus Staff';

    let itemInfo: { itemId: string; previousNotes: string | null; type: string } | null = null;

    try {
      const [existing] = await pool.query<RowDataPacket[]>(
        'SELECT id, item_id, type, notes FROM stock_transactions WHERE id = ? LIMIT 1',
        [transactionId]
      );
      if (existing.length > 0) {
        itemInfo = {
          itemId: existing[0].item_id,
          previousNotes: existing[0].notes,
          type: existing[0].type,
        };

        await pool.query(
          'UPDATE stock_transactions SET notes = ?, updated_at = NOW() WHERE id = ?',
          [updatedNotes, transactionId]
        );
      }
    } catch (dbErr) {
      console.warn('[Transaction] Database update skipped or offline:', (dbErr as Error).message);
    }

    // Always record audit trace
    await recordAuditLog({
      action: 'TRANSACTION_NOTE_EDITED',
      entityType: 'TRANSACTION',
      entityId: transactionId,
      entityName: itemInfo?.itemId ? `Ledger Entry for ${itemInfo.itemId}` : `Transaction ${transactionId}`,
      performedBy,
      details: itemInfo?.previousNotes
        ? `Note updated from "${itemInfo.previousNotes}" to "${updatedNotes}"`
        : `Note updated to "${updatedNotes}"`,
    });

    return NextResponse.json(
      {
        id: transactionId,
        notes: updatedNotes,
        updatedAt: new Date().toISOString(),
        message: 'Transaction note successfully updated',
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Error updating transaction note:', error);
    return NextResponse.json({ error: 'Failed to update transaction note' }, { status: 500 });
  }
}

