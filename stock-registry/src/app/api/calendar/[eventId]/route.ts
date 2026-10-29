import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { getActorId } from '@/lib/identity';
import { userDisplayName } from '@/lib/users';
import { activeCalendarEvents } from '@/lib/calendar-store';
import { recycleCalendarEvent } from '@/lib/calendar-bin';

interface RouteContext {
  params: { eventId: string };
}

const RECURRENCES = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY'];

/**
 * PATCH /api/calendar/[eventId]
 * Body (at least one): { title?, targetDate?, recurrence?, status?: 'COMPLETED' | 'SCHEDULED', performedBy? }
 * Edits a custom calendar event and/or marks it completed or reopens it.
 *
 * TODO: Central Calendar API Integration: forward the change to
 * PATCH ${CENTRAL_CALENDAR_API_URL}/events/{centralEventId}.
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  const { title, targetDate, recurrence, status } = body;

  if (title === undefined && targetDate === undefined && recurrence === undefined && status === undefined) {
    return NextResponse.json(
      { error: 'Provide at least one of title, targetDate, recurrence, or status' },
      { status: 400 }
    );
  }
  if (title !== undefined && (typeof title !== 'string' || !title.trim())) {
    return NextResponse.json({ error: 'title cannot be empty' }, { status: 400 });
  }
  if (targetDate !== undefined && (typeof targetDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(targetDate))) {
    return NextResponse.json({ error: 'targetDate must be an ISO date (YYYY-MM-DD)' }, { status: 400 });
  }
  if (recurrence !== undefined && (typeof recurrence !== 'string' || !RECURRENCES.includes(recurrence))) {
    return NextResponse.json({ error: `recurrence must be one of ${RECURRENCES.join(', ')}` }, { status: 400 });
  }
  if (status !== undefined && status !== 'COMPLETED' && status !== 'SCHEDULED') {
    return NextResponse.json({ error: 'status must be COMPLETED or SCHEDULED' }, { status: 400 });
  }

  const event = activeCalendarEvents().find((e) => e.id === params.eventId);
  if (!event) {
    return NextResponse.json({ error: 'Calendar event not found' }, { status: 404 });
  }

  const performedBy = (body.performedBy as string) || userDisplayName(getActorId(request));

  // Field edits
  const changes: string[] = [];
  if (typeof title === 'string' && title.trim() !== event.title) {
    changes.push(`title "${event.title}" -> "${title.trim()}"`);
    event.title = title.trim();
  }
  if (typeof targetDate === 'string' && targetDate !== event.targetDate) {
    changes.push(`date ${event.targetDate} -> ${targetDate}`);
    event.targetDate = targetDate;
  }
  if (typeof recurrence === 'string' && recurrence !== event.recurrence) {
    changes.push(`recurrence ${event.recurrence} -> ${recurrence}`);
    event.recurrence = recurrence;
  }
  if (changes.length > 0) {
    await recordAuditLog({
      action: 'CALENDAR_EVENT_UPDATED',
      entityType: 'CALENDAR_EVENT',
      entityId: event.id,
      entityName: event.title,
      performedBy,
      details: `Edited event: ${changes.join('; ')}`,
    });
  }

  // Completion state
  if (status !== undefined && status !== event.status) {
    const completing = status === 'COMPLETED';
    event.status = status;
    event.completedAt = completing ? new Date().toISOString() : null;
    event.completedBy = completing ? performedBy : null;

    await recordAuditLog({
      action: completing ? 'CALENDAR_EVENT_COMPLETED' : 'CALENDAR_EVENT_REOPENED',
      entityType: 'CALENDAR_EVENT',
      entityId: event.id,
      entityName: event.title,
      performedBy,
      details: completing
        ? `Marked "${event.title}" (due ${event.targetDate}) as completed`
        : `Reopened "${event.title}" (due ${event.targetDate})`,
    });
  }

  return NextResponse.json(event, { status: 200 });
}

/**
 * DELETE /api/calendar/[eventId]?performedBy=...
 * Moves a custom calendar event to the 30-day Recycle Bin.
 */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const { searchParams } = new URL(request.url);
  const performedBy = searchParams.get('performedBy') || userDisplayName(getActorId(request));

  const recycled = await recycleCalendarEvent(params.eventId, performedBy);
  if (!recycled) {
    return NextResponse.json({ error: 'Calendar event not found' }, { status: 404 });
  }
  return NextResponse.json({ message: 'Event moved to Recycle Bin', id: params.eventId }, { status: 200 });
}
