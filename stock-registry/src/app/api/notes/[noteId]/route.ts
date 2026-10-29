import { NextRequest, NextResponse } from 'next/server';
import { getActorId } from '@/lib/identity';
import { userDisplayName } from '@/lib/users';
import { getEntityNote, recycleEntityNote, updateEntityNote } from '@/lib/entity-notes';

interface RouteContext {
  params: { noteId: string };
}

/**
 * PATCH /api/notes/[noteId]
 * Body: { content?: string, isPinned?: boolean }
 * Anyone may pin or unpin; only the author may edit the text.
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  try {
    const { noteId } = params;
    const { content, isPinned } = body;

    if (content === undefined && isPinned === undefined) {
      return NextResponse.json({ error: 'Provide content and/or isPinned' }, { status: 400 });
    }
    if (content !== undefined && (typeof content !== 'string' || !content.trim())) {
      return NextResponse.json({ error: 'Note content cannot be empty' }, { status: 400 });
    }
    if (isPinned !== undefined && typeof isPinned !== 'boolean') {
      return NextResponse.json({ error: 'isPinned must be a boolean' }, { status: 400 });
    }

    const existing = await getEntityNote(noteId);
    if (!existing || existing.deletedAt) {
      return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    }

    const actorId = getActorId(request);
    if (content !== undefined && content.trim() !== existing.content && existing.authorId !== actorId) {
      return NextResponse.json({ error: 'Only the author can edit this note' }, { status: 403 });
    }

    const updated = await updateEntityNote(
      noteId,
      { content: content as string | undefined, isPinned: isPinned as boolean | undefined },
      userDisplayName(actorId)
    );
    if (!updated) {
      return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    }
    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error('Item Note PATCH Error:', error);
    return NextResponse.json({ error: 'Failed to update note' }, { status: 500 });
  }
}

/**
 * DELETE /api/notes/[noteId]
 * Moves the note to the 30-day Recycle Bin.
 */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const recycled = await recycleEntityNote(params.noteId, userDisplayName(getActorId(request)));
    if (!recycled) {
      return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    }
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Item Note DELETE Error:', error);
    return NextResponse.json({ error: 'Failed to delete note' }, { status: 500 });
  }
}
