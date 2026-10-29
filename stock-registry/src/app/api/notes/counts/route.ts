import { NextRequest, NextResponse } from 'next/server';
import { getEntityNoteCounts, isNoteEntityType } from '@/lib/entity-notes';

export const dynamic = 'force-dynamic';

/**
 * GET /api/notes/counts?entityType=STOCK_ITEM|ASSET
 * Returns { [entityId]: number } of active notes, for inventory table indicators.
 */
export async function GET(request: NextRequest) {
  try {
    const entityType = new URL(request.url).searchParams.get('entityType');
    if (!isNoteEntityType(entityType)) {
      return NextResponse.json({ error: 'entityType must be STOCK_ITEM or ASSET' }, { status: 400 });
    }
    const counts = await getEntityNoteCounts(entityType);
    return NextResponse.json(counts, { status: 200 });
  } catch (error) {
    console.error('Item Notes Counts Error:', error);
    return NextResponse.json({ error: 'Failed to retrieve note counts' }, { status: 500 });
  }
}
