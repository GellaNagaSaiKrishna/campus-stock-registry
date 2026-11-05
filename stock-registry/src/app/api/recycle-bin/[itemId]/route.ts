import { NextRequest, NextResponse } from 'next/server';
import {
  restoreStockItem,
  permanentlyDeleteItem,
  restoreEntityNote,
  permanentlyDeleteEntityNote,
  restoreTransaction,
  permanentlyDeleteTransaction,
  restoreCalendarEvent,
  permanentlyDeleteCalendarEvent,
} from '@/lib/recycle-bin';
import { CentralCalendarError } from '@/lib/superapp-calendar';
import { centralFailure } from '@/lib/central-errors';

interface RouteContext {
  params: { itemId: string };
}

type BinEntryType = 'item' | 'note' | 'transaction' | 'event';

/** Explicit ?type= (or body.type) wins; otherwise infer from the id prefix. */
function resolveType(itemId: string, explicit: unknown): BinEntryType {
  if (explicit === 'note' || explicit === 'transaction' || explicit === 'item' || explicit === 'event') return explicit;
  if (itemId.startsWith('note-')) return 'note';
  if (itemId.startsWith('cal-evt-')) return 'event';
  if (itemId.startsWith('txn-')) return 'transaction';
  return 'item';
}

// POST: Restore an item, note, ledger entry, or calendar event from the recycle bin back to active use
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { itemId } = params;
    const body = await request.json().catch(() => ({}));
    const { searchParams } = new URL(request.url);
    const performedBy = body.performedBy || searchParams.get('performedBy') || 'Campus Staff';
    const type = resolveType(itemId, searchParams.get('type') || body.type);

    if (type === 'note') {
      const restored = await restoreEntityNote(itemId, performedBy);
      if (!restored) {
        return NextResponse.json({ error: 'Note is not in the Recycle Bin' }, { status: 404 });
      }
      return NextResponse.json({ message: 'Note restored to its item' }, { status: 200 });
    }

    if (type === 'event') {
      let restored: boolean;
      try {
        restored = await restoreCalendarEvent(itemId, performedBy);
      } catch (err) {
        if (err instanceof CentralCalendarError) return centralFailure(err);
        throw err;
      }
      if (!restored) {
        return NextResponse.json({ error: 'Calendar event is not in the Recycle Bin' }, { status: 404 });
      }
      return NextResponse.json({ message: 'Calendar event restored' }, { status: 200 });
    }

    if (type === 'transaction') {
      const result = await restoreTransaction(itemId, performedBy);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      return NextResponse.json(
        { message: 'Ledger entry restored', currentStock: result.data.stockAfter },
        { status: 200 }
      );
    }

    const restored = await restoreStockItem(itemId, performedBy);
    if (!restored) {
      return NextResponse.json({ error: 'Item is not in the Recycle Bin' }, { status: 404 });
    }
    return NextResponse.json({ message: 'Item successfully restored to inventory' }, { status: 200 });
  } catch (error) {
    console.error('Recycle Bin Restore Error:', error);
    return NextResponse.json({ error: 'Failed to restore item' }, { status: 500 });
  }
}

// DELETE: Permanently delete an item, note, ledger entry, or calendar event from the recycle bin immediately
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const { itemId } = params;
    const { searchParams } = new URL(request.url);
    const performedBy = searchParams.get('performedBy') || 'Campus Staff';
    const type = resolveType(itemId, searchParams.get('type'));

    if (type === 'note') {
      const deleted = await permanentlyDeleteEntityNote(itemId, performedBy);
      if (!deleted) {
        return NextResponse.json({ error: 'Note not found' }, { status: 404 });
      }
      return new NextResponse(null, { status: 204 });
    }

    if (type === 'event') {
      const deleted = await permanentlyDeleteCalendarEvent(itemId, performedBy);
      if (!deleted) {
        return NextResponse.json({ error: 'Calendar event not found' }, { status: 404 });
      }
      return new NextResponse(null, { status: 204 });
    }

    if (type === 'transaction') {
      const result = await permanentlyDeleteTransaction(itemId, performedBy);
      if (!result.ok) {
        return NextResponse.json({ error: result.error }, { status: result.status });
      }
      return new NextResponse(null, { status: 204 });
    }

    await permanentlyDeleteItem(itemId, performedBy);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Recycle Bin Permanent Delete Error:', error);
    return NextResponse.json({ error: 'Failed to permanently delete item' }, { status: 500 });
  }
}
