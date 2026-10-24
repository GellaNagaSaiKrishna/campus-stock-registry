import { NextRequest, NextResponse } from 'next/server';
import {
  getRecycledItems,
  emptyRecycleBin,
  getRecycledNotes,
  emptyRecycledNotes,
} from '@/lib/recycle-bin';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type');

    if (type === 'notes') {
      const notes = await getRecycledNotes();
      return NextResponse.json(notes, { status: 200 });
    }

    if (type === 'all') {
      const [items, notes] = await Promise.all([getRecycledItems(), getRecycledNotes()]);
      return NextResponse.json({ items, notes }, { status: 200 });
    }

    // Default: return stock items for backward compatibility
    const items = await getRecycledItems();
    return NextResponse.json(items, { status: 200 });
  } catch (error) {
    console.error('Recycle Bin GET Error:', error);
    return NextResponse.json({ error: 'Failed to retrieve recycled items' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const performedBy = searchParams.get('performedBy') || 'Campus Staff';
    const type = searchParams.get('type');

    if (type === 'notes') {
      const count = await emptyRecycledNotes(performedBy);
      return NextResponse.json({ message: 'Recycled notes emptied', count }, { status: 200 });
    }

    if (type === 'all') {
      const [itemCount, noteCount] = await Promise.all([
        emptyRecycleBin(performedBy),
        emptyRecycledNotes(performedBy),
      ]);
      return NextResponse.json(
        { message: 'Recycle bin completely emptied', count: itemCount + noteCount },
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
