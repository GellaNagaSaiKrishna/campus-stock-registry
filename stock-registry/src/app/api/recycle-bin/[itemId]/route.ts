import { NextRequest, NextResponse } from 'next/server';
import { restoreStockItem, permanentlyDeleteItem } from '@/lib/recycle-bin';

interface RouteContext {
  params: { itemId: string };
}

// POST: Restore an item from the recycle bin back to active stock
export async function POST(request: NextRequest, { params }: RouteContext) {
  try {
    const { itemId } = params;
    const body = await request.json().catch(() => ({}));
    const performedBy = body.performedBy || 'Campus Staff';

    await restoreStockItem(itemId, performedBy);
    return NextResponse.json({ message: 'Item successfully restored to inventory' }, { status: 200 });
  } catch (error) {
    console.error('Recycle Bin Restore Error:', error);
    return NextResponse.json({ error: 'Failed to restore item' }, { status: 500 });
  }
}

// DELETE: Permanently delete an item from the recycle bin immediately
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const { itemId } = params;
    const { searchParams } = new URL(request.url);
    const performedBy = searchParams.get('performedBy') || 'Campus Staff';

    await permanentlyDeleteItem(itemId, performedBy);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Recycle Bin Permanent Delete Error:', error);
    return NextResponse.json({ error: 'Failed to permanently delete item' }, { status: 500 });
  }
}

