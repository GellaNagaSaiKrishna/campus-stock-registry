import { NextRequest, NextResponse } from 'next/server';
import { getHandoverNotes, createHandoverNote } from '@/lib/handover-notes';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const category = searchParams.get('category') || undefined;
    const search = searchParams.get('search') || undefined;

    const notes = await getHandoverNotes(category, search);
    return NextResponse.json(notes, { status: 200 });
  } catch (error) {
    console.error('Handover Notes GET Error:', error);
    return NextResponse.json({ error: 'Failed to retrieve handover notes' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    if (!body.content || typeof body.content !== 'string' || !body.content.trim()) {
      return NextResponse.json({ error: 'Note content is required' }, { status: 400 });
    }

    const note = await createHandoverNote({
      authorName: (body.authorName || 'Campus Staff').trim(),
      authorId: (body.authorId || 'usr-staff').trim(),
      title: body.title,
      content: body.content,
      category: body.category || undefined,
      isPinned: Boolean(body.isPinned),
    });

    return NextResponse.json(note, { status: 201 });
  } catch (error) {
    console.error('Handover Notes POST Error:', error);
    return NextResponse.json({ error: 'Failed to create handover note' }, { status: 500 });
  }
}

