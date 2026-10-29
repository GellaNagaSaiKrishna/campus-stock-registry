import { NextRequest, NextResponse } from 'next/server';
import { recordAuditLog } from '@/lib/audit';
import { getActorId } from '@/lib/identity';
import { userDisplayName } from '@/lib/users';
import { activeCalendarEvents, calendarEvents } from '@/lib/calendar-store';
import type { CalendarEventRecord } from '@/lib/calendar-store';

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
 * TODO: Central Calendar API Integration: fetch events tagged
 * X-Origin-Module: stock-registry from the central campus calendar instead.
 */
export async function GET() {
  const events = [...activeCalendarEvents()].sort((a, b) => a.targetDate.localeCompare(b.targetDate));
  return NextResponse.json(events, { status: 200 });
}

/**
 * POST /api/calendar
 * Reads body: { title, targetDate, recurrence, moduleId, assignedTo }
 * Validates title and targetDate are present (return 400 if missing).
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

  const { title, targetDate, recurrence, moduleId, assignedTo } = body;

  // Validate title and targetDate presence
  if (!title || typeof title !== 'string' || !title.trim()) {
    return NextResponse.json(
      { error: 'Missing required field: title is required.' },
      { status: 400 }
    );
  }

  if (!targetDate || typeof targetDate !== 'string' || !targetDate.trim()) {
    return NextResponse.json(
      { error: 'Missing required field: targetDate is required.' },
      { status: 400 }
    );
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate.trim())) {
    return NextResponse.json(
      { error: 'targetDate must be an ISO date (YYYY-MM-DD).' },
      { status: 400 }
    );
  }

  // TODO: Central Calendar API Integration:
  // 1. Prepare outbound REST payload for Central Campus Calendar service:
  //    const centralCalendarUrl = process.env.CENTRAL_CALENDAR_API_URL;
  //    const apiKey = process.env.CENTRAL_CALENDAR_API_KEY;
  //
  // 2. Dispatch outbound POST request to Central Calendar:
  //    const response = await fetch(`${centralCalendarUrl}/events`, {
  //      method: 'POST',
  //      headers: {
  //        'Content-Type': 'application/json',
  //        'Authorization': `Bearer ${apiKey}`,
  //        'X-Origin-Module': 'stock-registry',
  //      },
  //      body: JSON.stringify({
  //        title: title.trim(),
  //        date: targetDate,
  //        recurrenceRule: recurrence || 'NONE',
  //        category: 'MAINTENANCE_REORDER',
  //        metadata: {
  //          moduleId,
  //          assignedTo,
  //          source: 'stock-registry-alert',
  //        },
  //      }),
  //    });
  //    const { eventId: centralEventId } = await response.json();
  //
  // 3. Real DB Integration (MySQL 8.0 + InnoDB):
  //    Persist local task schedule record in MySQL:
  //    INSERT INTO calendar_tasks
  //      (id, title, target_date, recurrence, module_id, assigned_to, central_event_id, status, created_at)
  //    VALUES (UUID(), ?, ?, ?, ?, ?, ?, 'SCHEDULED', NOW());

  const performedBy = body.performedBy || userDisplayName(getActorId(request));
  const event: CalendarEventRecord = {
    id: `cal-evt-${Date.now()}`,
    title: title.trim(),
    targetDate: targetDate.trim(),
    recurrence: recurrence || 'NONE',
    moduleId: moduleId || null,
    assignedTo: assignedTo || null,
    status: 'SCHEDULED',
    centralEventId: `central-${Date.now()}`,
    createdBy: performedBy,
    createdAt: new Date().toISOString(),
    completedAt: null,
    completedBy: null,
  };
  calendarEvents().push(event);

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
