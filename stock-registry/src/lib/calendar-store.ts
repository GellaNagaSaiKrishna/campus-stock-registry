/**
 * Local store for custom calendar events created from the Stock Registry.
 *
 * TODO: Central Calendar API Integration — the campus-wide calendar service is
 * being built by a separate team. Once it is available, replace this
 * in-process store with calls to CENTRAL_CALENDAR_API_URL (see
 * src/app/api/calendar/route.ts) and/or a calendar_tasks table. Until then,
 * events live for the lifetime of the server process.
 */

export type CalendarEventStatus = 'SCHEDULED' | 'COMPLETED';

export interface CalendarEventRecord {
  id: string;
  title: string;
  targetDate: string;
  recurrence: string;
  moduleId: string | null;
  assignedTo: string | null;
  status: CalendarEventStatus;
  centralEventId?: string;
  createdBy: string;
  createdAt: string;
  completedAt?: string | null;
  completedBy?: string | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __memoryCalendarEvents: CalendarEventRecord[] | undefined;
}

export function calendarEvents(): CalendarEventRecord[] {
  if (!global.__memoryCalendarEvents) global.__memoryCalendarEvents = [];
  return global.__memoryCalendarEvents;
}
