import { NextRequest, NextResponse } from 'next/server';
import { updateHandoverNote, deleteHandoverNote } from '@/lib/handover-notes';

interface RouteContext {
  params: { noteId: string };
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { noteId } = params;
    const body = await request.json();

    const updated = await updateHandoverNote(noteId, {
      title: body.title,
      content: body.content,
      category: body.category,
      isPinned: body.isPinned !== undefined ? Boolean(body.isPinned) : undefined,
      performedBy: body.performedBy || 'Campus Staff',
    });

    if (!updated) {
      return NextResponse.json({ error: 'Handover note not found' }, { status: 404 });
    }

    return NextResponse.json(updated, { status: 200 });
  } catch (error) {
    console.error('Handover Note PATCH Error:', error);
    return NextResponse.json({ error: 'Failed to update handover note' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const { noteId } = params;
    const { searchParams } = new URL(request.url);
    const performedBy = searchParams.get('performedBy') || 'Campus Staff';

    await deleteHandoverNote(noteId, performedBy);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('Handover Note DELETE Error:', error);
    return NextResponse.json({ error: 'Failed to delete handover note' }, { status: 500 });
  }
}

