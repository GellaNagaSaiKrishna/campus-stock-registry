import { NextRequest, NextResponse } from 'next/server';

export interface CalendarEventInput {
  title: string;
  targetDate: string;
  recurrence?: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | string;
  moduleId?: string;
  assignedTo?: string;
}

export interface CalendarEventRecord {
  id: string;
  title: string;
  targetDate: string;
  recurrence: string;
  moduleId: string | null;
  assignedTo: string | null;
  status: 'SCHEDULED' | 'PENDING' | 'COMPLETED';
  centralEventId?: string;
  createdAt: string;
}

/**
 * POST /api/calendar
 * Reads body: { title, targetDate, recurrence, moduleId, assignedTo }
 * Validates title and targetDate are present (return 400 if missing).
 * Returns 201 with mock event.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { title, targetDate, recurrence, moduleId, assignedTo } =
      body as Partial<CalendarEventInput>;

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

    const mockEvent: CalendarEventRecord = {
      id: `cal-evt-${Date.now()}`,
      title: title.trim(),
      targetDate: targetDate.trim(),
      recurrence: recurrence || 'NONE',
      moduleId: moduleId || null,
      assignedTo: assignedTo || null,
      status: 'SCHEDULED',
      centralEventId: `central-${Date.now()}`,
      createdAt: new Date().toISOString(),
    };

    return NextResponse.json(mockEvent, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }
}
