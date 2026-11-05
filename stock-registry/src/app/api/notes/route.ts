import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from 'mysql2';
import pool from '@/lib/db';
import { getActorId } from '@/lib/identity';
import { userDisplayName } from '@/lib/users';
import { isPlainObject } from '@/lib/validation';
import { createEntityNote, getEntityNotes, isNoteEntityType } from '@/lib/entity-notes';

export const dynamic = 'force-dynamic';

/**
 * GET /api/notes?entityType=STOCK_ITEM|ASSET&entityId=...
 * Returns the notes thread for one consumable or asset, oldest first.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const entityType = searchParams.get('entityType');
    const entityId = searchParams.get('entityId');

    if (!isNoteEntityType(entityType) || !entityId) {
      return NextResponse.json(
        { error: 'entityType (STOCK_ITEM or ASSET) and entityId are required' },
        { status: 400 }
      );
    }

    const notes = await getEntityNotes(entityType, entityId);
    return NextResponse.json(notes, { status: 200 });
  } catch (error) {
    console.error('Item Notes GET Error:', error);
    return NextResponse.json({ error: 'Failed to retrieve notes' }, { status: 500 });
  }
}

/**
 * POST /api/notes
 * Body: { entityType: 'STOCK_ITEM'|'ASSET', entityId: string, content: string }
 * The author is the acting user (x-user-id header or sr-acting-user cookie).
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  if (!isPlainObject(body)) {
    return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
  }

  try {
    const { entityType, entityId, content } = body;

    if (!isNoteEntityType(entityType) || typeof entityId !== 'string' || !entityId.trim()) {
      return NextResponse.json(
        { error: 'entityType (STOCK_ITEM or ASSET) and entityId are required' },
        { status: 400 }
      );
    }
    if (typeof content !== 'string' || !content.trim()) {
      return NextResponse.json({ error: 'Note content is required' }, { status: 400 });
    }

    try {
      const table = entityType === 'ASSET' ? 'assets' : 'stock_items';
      const [rows] = await pool.query<RowDataPacket[]>(`SELECT id FROM ${table} WHERE id = ? LIMIT 1`, [entityId]);
      if (!rows.length) {
        return NextResponse.json({ error: 'The consumable or asset does not exist' }, { status: 404 });
      }
    } catch (err) {
      console.warn('[ItemNotes] Entity existence check skipped:', (err as Error).message);
    }

    const actorId = getActorId(request);
    const note = await createEntityNote({
      entityType,
      entityId: entityId.trim(),
      authorId: actorId,
      authorName: userDisplayName(actorId),
      content,
    });

    return NextResponse.json(note, { status: 201 });
  } catch (error) {
    console.error('Item Notes POST Error:', error);
    return NextResponse.json({ error: 'Failed to post note' }, { status: 500 });
  }
}
