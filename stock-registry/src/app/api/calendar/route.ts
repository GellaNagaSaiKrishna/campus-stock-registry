import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { getActorId } from '@/lib/identity';
import { userDisplayName } from '@/lib/users';
import { getActiveCalendarEvents, saveCalendarEvent } from '@/lib/calendar-store';
import type { CalendarEventRecord } from '@/lib/calendar-store';
import { publishCalendarEvent } from '@/lib/calendar-sync';
import { centralFailure } from '@/lib/central-errors';
import { isPlainObject, isValidDateKey } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export type { CalendarEventRecord };

export interface CalendarEventInput {
  title: string;
  targetDate: string;
  recurrence?: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | string;
  moduleId?: string;
  assignedTo?: string;
  performedBy?: string;
}

/**
 * GET /api/calendar
 * Returns custom events created from this module (excluding the Recycle Bin),
 * ordered by target date.
 *
 * Events from other modules on the SuperApp Global Calendar are served by
 * GET /api/calendar/campus.
 */
export async function GET() {
  const events = await getActiveCalendarEvents();
  return NextResponse.json(events, { status: 200 });
}

/**
 * POST /api/calendar
 * Reads body: { title, targetDate, recurrence, moduleId, assignedTo }
 * Validates title and targetDate are present (return 400 if missing).
 * Publishes the event to the SuperApp Global Calendar when configured
 * (502/504 if SuperApp rejects it or is unreachable).
 * Returns 201 with the created event.
 */
export async function POST(request: NextRequest) {
  let body: Partial<CalendarEventInput>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }

  if (!isPlainObject(body)) {
    return NextResponse.json(
      { error: 'Request body must be a JSON object' },
      { status: 400 }
    );
  }

  const { title, targetDate, recurrence, moduleId, assignedTo } = body;

  // Validate title and targetDate presence
  if (!title || typeof title !== 'string' || !title.trim()) {
    return NextResponse.json(
      { error: 'Missing required field: title is required.' },
      { status: 400 }
    );
  }

  if (title.trim().length > 200) {
    return NextResponse.json(
      { error: 'title cannot exceed 200 characters.' },
      { status: 400 }
    );
  }

  if (!targetDate || typeof targetDate !== 'string' || !isValidDateKey(targetDate.trim())) {
    return NextResponse.json(
      { error: 'targetDate must be a valid ISO date (YYYY-MM-DD).' },
      { status: 400 }
    );
  }

  const RECURRENCES = ['NONE', 'DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY'];
  if (recurrence !== undefined && (typeof recurrence !== 'string' || !RECURRENCES.includes(recurrence))) {
    return NextResponse.json(
      { error: `recurrence must be one of ${RECURRENCES.join(', ')}` },
      { status: 400 }
    );
  }

  const performedBy = typeof body.performedBy === 'string' && body.performedBy.trim()
    ? body.performedBy.trim()
    : userDisplayName(getActorId(request));
  const id = `cal-evt-${randomUUID().replace(/-/g, '').slice(0, 28)}`;
  const normalisedRecurrence = typeof recurrence === 'string' ? recurrence : 'NONE';

  // Publish to the SuperApp Global Calendar first; if that fails, nothing is
  // created locally so the two never drift apart.
  let centralEventId: string | null;
  try {
    centralEventId = await publishCalendarEvent({
      id,
      title: title.trim(),
      targetDate: targetDate.trim(),
      recurrence: normalisedRecurrence,
      status: 'SCHEDULED',
    });
  } catch (err) {
    return centralFailure(err);
  }

  const event: CalendarEventRecord = {
    id,
    title: title.trim(),
    targetDate: targetDate.trim(),
    recurrence: normalisedRecurrence,
    moduleId: typeof moduleId === 'string' && moduleId.trim() ? moduleId.trim() : null,
    assignedTo: typeof assignedTo === 'string' && assignedTo.trim() ? assignedTo.trim() : null,
    status: 'SCHEDULED',
    centralEventId,
    createdBy: performedBy,
    createdAt: new Date().toISOString(),
    completedAt: null,
    completedBy: null,
  };

  try {
    await saveCalendarEvent(event);
  } catch (err) {
    console.error('Failed to store calendar event:', err);
    return NextResponse.json({ error: 'Database error storing calendar event' }, { status: 400 });
  }

  await recordAuditLog({
    action: 'CALENDAR_EVENT_CREATED',
    entityType: 'CALENDAR_EVENT',
    entityId: event.id,
    entityName: event.title,
    performedBy,
    details: `Scheduled "${event.title}" for ${event.targetDate}${
      event.recurrence !== 'NONE' ? ` (repeats ${event.recurrence.toLowerCase()})` : ''
    }`,
  });

  return NextResponse.json(event, { status: 201 });
}
