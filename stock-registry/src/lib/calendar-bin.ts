import { recordAuditLog } from './audit';
import { calendarEvents } from './calendar-store';
import type { CalendarEventRecord } from './calendar-store';
import { publishCalendarEvent, withdrawCalendarEvent } from './calendar-sync';

/**
 * Recycle Bin operations for custom calendar events.
 *
 * SuperApp Global Calendar sync: recycling cancels the central copy (SuperApp
 * soft delete) and restoring publishes a fresh one, since cancelled SuperApp
 * events cannot be reactivated. These calls throw CentralCalendarError on
 * failure, before any local change is made.
 */

const RETENTION_DAYS = 30;

export interface RecycledCalendarEvent extends CalendarEventRecord {
  deletedAt: string;
  daysRemaining: number;
}

function daysRemaining(deletedAt: string): number {
  const elapsed = Math.floor((Date.now() - new Date(deletedAt).getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, RETENTION_DAYS - elapsed);
}

function purgeExpired() {
  global.__memoryCalendarEvents = calendarEvents().filter(
    (e) => !e.deletedAt || daysRemaining(e.deletedAt) > 0
  );
}

/** Move an event to the Recycle Bin. Returns false when not found or already binned. */
export async function recycleCalendarEvent(eventId: string, performedBy: string): Promise<boolean> {
  const event = calendarEvents().find((e) => e.id === eventId && !e.deletedAt);
  if (!event) return false;
  if (event.centralEventId) {
    await withdrawCalendarEvent(event);
    event.centralEventId = null;
  }
  event.deletedAt = new Date().toISOString();

  await recordAuditLog({
    action: 'CALENDAR_EVENT_RECYCLED',
    entityType: 'CALENDAR_EVENT',
    entityId: event.id,
    entityName: event.title,
    performedBy,
    details: `Moved "${event.title}" (due ${event.targetDate}) to Recycle Bin (retained for ${RETENTION_DAYS} days)`,
  });
  return true;
}

export function getRecycledCalendarEvents(): RecycledCalendarEvent[] {
  purgeExpired();
  return calendarEvents()
    .filter((e): e is CalendarEventRecord & { deletedAt: string } => Boolean(e.deletedAt))
    .map((e) => ({ ...e, daysRemaining: daysRemaining(e.deletedAt) }))
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

export async function restoreCalendarEvent(eventId: string, performedBy: string): Promise<boolean> {
  const event = calendarEvents().find((e) => e.id === eventId && e.deletedAt);
  if (!event) return false;
  if (!event.centralEventId) {
    event.centralEventId = await publishCalendarEvent(event);
  }
  event.deletedAt = null;

  await recordAuditLog({
    action: 'CALENDAR_EVENT_RESTORED',
    entityType: 'CALENDAR_EVENT',
    entityId: event.id,
    entityName: event.title,
    performedBy,
    details: `Restored "${event.title}" (due ${event.targetDate}) from Recycle Bin to the calendar`,
  });
  return true;
}

export async function permanentlyDeleteCalendarEvent(eventId: string, performedBy: string): Promise<boolean> {
  const event = calendarEvents().find((e) => e.id === eventId);
  if (!event) return false;
  global.__memoryCalendarEvents = calendarEvents().filter((e) => e.id !== eventId);

  await recordAuditLog({
    action: 'CALENDAR_EVENT_PERMANENTLY_DELETED',
    entityType: 'CALENDAR_EVENT',
    entityId: event.id,
    entityName: event.title,
    performedBy,
    details: `Permanently deleted "${event.title}"`,
  });
  return true;
}

export async function emptyRecycledCalendarEvents(performedBy: string): Promise<number> {
  const before = calendarEvents().length;
  global.__memoryCalendarEvents = calendarEvents().filter((e) => !e.deletedAt);
  const count = before - global.__memoryCalendarEvents.length;

  await recordAuditLog({
    action: 'RECYCLE_BIN_EMPTIED',
    entityType: 'SYSTEM',
    entityId: 'recycle-bin-calendar',
    entityName: 'Recycled Calendar Events',
    performedBy,
    details: `Permanently deleted all ${count} recycled calendar events`,
  });
  return count;
}
