import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { getActorId } from '@/lib/identity';
import { userDisplayName } from '@/lib/users';
import { getCalendarEventById, updateCalendarEvent } from '@/lib/calendar-store';
import type { CalendarEventRecord } from '@/lib/calendar-store';
import { recycleCalendarEvent } from '@/lib/calendar-bin';
import { syncCalendarEventUpdate } from '@/lib/calendar-sync';
import { centralFailure } from '@/lib/central-errors';
import { isPlainObject, isValidDateKey } from '@/lib/validation';

interface RouteContext {
  params: { eventId: string };
}

const RECURRENCES = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY'];

/**
 * PATCH /api/calendar/[eventId]
 * Body (at least one): { title?, targetDate?, recurrence?, status?: 'COMPLETED' | 'SCHEDULED', performedBy? }
 * Edits a custom calendar event and/or marks it completed or reopens it.
 *
 * Changes are forwarded to the SuperApp Global Calendar first (when configured);
 * if SuperApp rejects them the local event is left unchanged.
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  if (!isPlainObject(body)) {
    return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
  }

  const { title, targetDate, recurrence, status } = body;

  if (title === undefined && targetDate === undefined && recurrence === undefined && status === undefined) {
    return NextResponse.json(
      { error: 'Provide at least one of title, targetDate, recurrence, or status' },
      { status: 400 }
    );
  }
  if (title !== undefined && (typeof title !== 'string' || !title.trim() || title.trim().length > 200)) {
    return NextResponse.json({ error: 'title cannot be empty or exceed 200 characters' }, { status: 400 });
  }
  if (targetDate !== undefined && (typeof targetDate !== 'string' || !isValidDateKey(targetDate))) {
    return NextResponse.json({ error: 'targetDate must be an ISO date (YYYY-MM-DD)' }, { status: 400 });
  }
  if (recurrence !== undefined && (typeof recurrence !== 'string' || !RECURRENCES.includes(recurrence))) {
    return NextResponse.json({ error: `recurrence must be one of ${RECURRENCES.join(', ')}` }, { status: 400 });
  }
  if (status !== undefined && status !== 'COMPLETED' && status !== 'SCHEDULED') {
    return NextResponse.json({ error: 'status must be COMPLETED or SCHEDULED' }, { status: 400 });
  }

  const event = await getCalendarEventById(params.eventId);
  if (!event || event.deletedAt) {
    return NextResponse.json({ error: 'Calendar event not found' }, { status: 404 });
  }

  const performedBy =
    typeof body.performedBy === 'string' && body.performedBy.trim()
      ? body.performedBy.trim()
      : userDisplayName(getActorId(request));

  // Mirror to the SuperApp Global Calendar before touching local state
  try {
    event.centralEventId = await syncCalendarEventUpdate(event, {
      id: event.id,
      title: typeof title === 'string' ? title.trim() : event.title,
      targetDate: typeof targetDate === 'string' ? targetDate : event.targetDate,
      recurrence: typeof recurrence === 'string' ? recurrence : event.recurrence,
      status: (status as CalendarEventRecord['status'] | undefined) ?? event.status,
    });
  } catch (err) {
    return centralFailure(err);
  }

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

  try {
    await updateCalendarEvent(event);
  } catch (err) {
    console.error('Failed to update calendar event:', err);
    return NextResponse.json({ error: 'Database error updating calendar event' }, { status: 400 });
  }

  return NextResponse.json(event, { status: 200 });
}

/**
 * DELETE /api/calendar/[eventId]?performedBy=...
 * Moves a custom calendar event to the 30-day Recycle Bin and cancels its
 * SuperApp Global Calendar copy.
 */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const { searchParams } = new URL(request.url);
  const performedBy = searchParams.get('performedBy') || userDisplayName(getActorId(request));

  let recycled: boolean;
  try {
    recycled = await recycleCalendarEvent(params.eventId, performedBy);
  } catch (err) {
    return centralFailure(err);
  }
  if (!recycled) {
    return NextResponse.json({ error: 'Calendar event not found' }, { status: 404 });
  }
  return NextResponse.json({ message: 'Event moved to Recycle Bin', id: params.eventId }, { status: 200 });
}
