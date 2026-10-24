import { NextRequest, NextResponse } from 'next/server';
import {
  restoreStockItem,
  permanentlyDeleteItem,
  restoreHandoverNote,
  permanentlyDeleteHandoverNote,
} from '@/lib/recycle-bin';

interface RouteContext {
  params: { itemId: string };
}

// POST: Restore an item or note from the recycle bin back to active use
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { itemId } = params;
    const body = await request.json().catch(() => ({}));
    const { searchParams } = new URL(request.url);
    const performedBy = body.performedBy || searchParams.get('performedBy') || 'Campus Staff';
    const isNote = searchParams.get('type') === 'note' || body.type === 'note' || itemId.startsWith('note-');

    if (isNote) {
      await restoreHandoverNote(itemId, performedBy);
      return NextResponse.json({ message: 'Handover note successfully restored to active board' }, { status: 200 });
    }

    await restoreStockItem(itemId, performedBy);
    return NextResponse.json({ message: 'Item successfully restored to inventory' }, { status: 200 });
  } catch (error) {
    console.error('Recycle Bin Restore Error:', error);
    return NextResponse.json({ error: 'Failed to restore item' }, { status: 500 });
  }
}

// DELETE: Permanently delete an item or note from the recycle bin immediately
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const { itemId } = params;
    const { searchParams } = new URL(request.url);
    const performedBy = searchParams.get('performedBy') || 'Campus Staff';
    const isNote = searchParams.get('type') === 'note' || itemId.startsWith('note-');

    if (isNote) {
      await permanentlyDeleteHandoverNote(itemId, performedBy);
      return new NextResponse(null, { status: 204 });
    }

    await permanentlyDeleteItem(itemId, performedBy);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Recycle Bin Permanent Delete Error:', error);
    return NextResponse.json({ error: 'Failed to permanently delete item' }, { status: 500 });
  }
}
