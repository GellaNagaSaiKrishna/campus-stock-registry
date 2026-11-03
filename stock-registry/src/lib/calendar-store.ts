/**
 * Local store for custom calendar events created from the Stock Registry.
 *
 * Each event is mirrored to the SuperApp Global Calendar (see calendar-sync.ts)
 * when SUPERAPP_* credentials are configured; centralEventId links the two.
 * This store keeps module-only data (recurrence, completion, recycle bin) and
 * lives for the lifetime of the server process.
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
  /** SuperApp Global Calendar event id; null when not (or no longer) published */
  centralEventId?: string | null;
  createdBy: string;
  createdAt: string;
  completedAt?: string | null;
  completedBy?: string | null;
  /** Set while the event is in the Recycle Bin */
  deletedAt?: string | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __memoryCalendarEvents: CalendarEventRecord[] | undefined;
}

/** Every stored event, including ones in the Recycle Bin. */
export function calendarEvents(): CalendarEventRecord[] {
  if (!global.__memoryCalendarEvents) global.__memoryCalendarEvents = [];
  return global.__memoryCalendarEvents;
}

/** Events that are not in the Recycle Bin. */
export function activeCalendarEvents(): CalendarEventRecord[] {
  return calendarEvents().filter((e) => !e.deletedAt);
}
