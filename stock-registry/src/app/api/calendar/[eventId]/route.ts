import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { getActorId } from '@/lib/identity';
import { userDisplayName } from '@/lib/users';
import { calendarEvents } from '@/lib/calendar-store';

interface RouteContext {
  params: { eventId: string };
}

/**
 * PATCH /api/calendar/[eventId]
 * Body: { status: 'COMPLETED' | 'SCHEDULED', performedBy?: string }
 * Marks a custom calendar event as completed, or reopens it.
 *
 * TODO: Central Calendar API Integration: forward the status change to
 * PATCH ${CENTRAL_CALENDAR_API_URL}/events/{centralEventId}.
 */
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  if (body.status !== 'COMPLETED' && body.status !== 'SCHEDULED') {
    return NextResponse.json({ error: 'status must be COMPLETED or SCHEDULED' }, { status: 400 });
  }

  const event = calendarEvents().find((e) => e.id === params.eventId);
  if (!event) {
    return NextResponse.json({ error: 'Calendar event not found' }, { status: 404 });
  }

  if (event.status === body.status) {
    return NextResponse.json(event, { status: 200 });
  }

  const performedBy = (body.performedBy as string) || userDisplayName(getActorId(request));
  const completing = body.status === 'COMPLETED';
  event.status = body.status;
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

  return NextResponse.json(event, { status: 200 });
}
