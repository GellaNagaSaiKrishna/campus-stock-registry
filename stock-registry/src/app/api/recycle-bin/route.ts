import { NextRequest, NextResponse } from 'next/server';
import { getRecycledItems, emptyRecycleBin } from '@/lib/recycle-bin';

export async function GET() {
  try {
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
    const deletedCount = await emptyRecycleBin(performedBy);
    return NextResponse.json({ message: 'Recycle bin emptied', count: deletedCount }, { status: 200 });
  } catch (error) {
    console.error('Recycle Bin DELETE Error:', error);
    return NextResponse.json({ error: 'Failed to empty recycle bin' }, { status: 500 });
  }
}

