import { NextRequest, NextResponse } from 'next/server';
import {
  getRecycledItems,
  emptyRecycleBin,
  getRecycledEntityNotes,
  emptyRecycledEntityNotes,
  getRecycledTransactions,
  emptyRecycledTransactions,
  getRecycledCalendarEvents,
  emptyRecycledCalendarEvents,
} from '@/lib/recycle-bin';

export const dynamic = 'force-dynamic';

/**
 * GET /api/recycle-bin?type=items|notes|transactions|events|all
 * Defaults to stock items for backward compatibility.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type');

    if (type === 'notes') {
      return NextResponse.json(await getRecycledEntityNotes(), { status: 200 });
    }

    if (type === 'transactions') {
      return NextResponse.json(await getRecycledTransactions(), { status: 200 });
    }

    if (type === 'events') {
      return NextResponse.json(await getRecycledCalendarEvents(), { status: 200 });
    }

    if (type === 'all') {
      const [items, notes, transactions, events] = await Promise.all([
        getRecycledItems(),
        getRecycledEntityNotes(),
        getRecycledTransactions(),
        getRecycledCalendarEvents(),
      ]);
      return NextResponse.json({ items, notes, transactions, events }, { status: 200 });
    }

    return NextResponse.json(await getRecycledItems(), { status: 200 });
  } catch (error) {
    console.error('Recycle Bin GET Error:', error);
    return NextResponse.json({ error: 'Failed to retrieve recycled items' }, { status: 500 });
  }
}

/**
 * DELETE /api/recycle-bin?type=items|notes|transactions|events|all&performedBy=...
 * Permanently empties the selected section of the Recycle Bin.
 */
export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const performedBy = searchParams.get('performedBy') || 'Campus Staff';
    const type = searchParams.get('type');

    if (type === 'notes') {
      const count = await emptyRecycledEntityNotes(performedBy);
      return NextResponse.json({ message: 'Recycled notes emptied', count }, { status: 200 });
    }

    if (type === 'transactions') {
      const count = await emptyRecycledTransactions(performedBy);
      return NextResponse.json({ message: 'Recycled ledger entries emptied', count }, { status: 200 });
    }

    if (type === 'events') {
      const count = await emptyRecycledCalendarEvents(performedBy);
      return NextResponse.json({ message: 'Recycled calendar events emptied', count }, { status: 200 });
    }

    if (type === 'all') {
      const eventCount = await emptyRecycledCalendarEvents(performedBy);
      // Ledger entries first: emptying items also removes their (recycled) entries.
      const transactionCount = await emptyRecycledTransactions(performedBy);
      const [itemCount, noteCount] = await Promise.all([
        emptyRecycleBin(performedBy),
        emptyRecycledEntityNotes(performedBy),
      ]);
      return NextResponse.json(
        { message: 'Recycle bin completely emptied', count: itemCount + noteCount + transactionCount + eventCount },
        { status: 200 }
      );
    }

    const deletedCount = await emptyRecycleBin(performedBy);
    return NextResponse.json({ message: 'Recycle bin emptied', count: deletedCount }, { status: 200 });
  } catch (error) {
    console.error('Recycle Bin DELETE Error:', error);
    return NextResponse.json({ error: 'Failed to empty recycle bin' }, { status: 500 });
  }
}
