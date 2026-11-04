import pool from './db';
import { recordAuditLog } from './audit';
import {
  calendarEvents,
  getCalendarEventById,
  softDeleteCalendarEvent,
  restoreCalendarEventRecord,
  permanentlyDeleteCalendarEventRecord,
  emptyRecycledCalendarEventsRecords,
  purgeExpiredCalendarEvents,
} from './calendar-store';
import type { CalendarEventRecord } from './calendar-store';
import { publishCalendarEvent, withdrawCalendarEvent } from './calendar-sync';
import { RowDataPacket } from 'mysql2';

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

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function toDateStr(value: unknown): string {
  if (value instanceof Date) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  if (typeof value === 'string') {
    return value.slice(0, 10);
  }
  return String(value);
}

/** Move an event to the Recycle Bin. Returns false when not found or already binned. */
export async function recycleCalendarEvent(eventId: string, performedBy: string): Promise<boolean> {
  const event = await getCalendarEventById(eventId);
  if (!event || event.deletedAt) return false;
  if (event.centralEventId) {
    await withdrawCalendarEvent(event);
  }
  await softDeleteCalendarEvent(eventId);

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

export async function getRecycledCalendarEvents(): Promise<RecycledCalendarEvent[]> {
  await purgeExpiredCalendarEvents();

  try {
    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT id, title, target_date, recurrence, module_id, assigned_to,
             status, central_event_id, created_by, created_at,
             completed_at, completed_by, deleted_at,
             GREATEST(0, 30 - DATEDIFF(NOW(), deleted_at)) AS daysRemaining
      FROM calendar_events
      WHERE deleted_at IS NOT NULL
      ORDER BY deleted_at DESC
    `);
    if (rows && rows.length >= 0) {
      return rows.map((r: any) => ({
        id: r.id,
        title: r.title,
        targetDate: toDateStr(r.target_date),
        recurrence: r.recurrence || 'NONE',
        moduleId: r.module_id ?? null,
        assignedTo: r.assigned_to ?? null,
        status: r.status,
        centralEventId: r.central_event_id ?? null,
        createdBy: r.created_by,
        createdAt: toIso(r.created_at),
        completedAt: r.completed_at ? toIso(r.completed_at) : null,
        completedBy: r.completed_by ?? null,
        deletedAt: toIso(r.deleted_at) || new Date().toISOString(),
        daysRemaining: Number(r.daysRemaining ?? 30),
      }));
    }
  } catch (err) {
    console.warn('[CalendarStore] Recycle bin database read fallback to session memory:', (err as Error).message);
  }

  return calendarEvents()
    .filter((e): e is CalendarEventRecord & { deletedAt: string } => Boolean(e.deletedAt))
    .map((e) => ({ ...e, daysRemaining: daysRemaining(e.deletedAt) }))
    .sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

export async function restoreCalendarEvent(eventId: string, performedBy: string): Promise<boolean> {
  const event = await getCalendarEventById(eventId);
  if (!event || !event.deletedAt) return false;
  let centralEventId: string | null = null;
  if (!event.centralEventId) {
    centralEventId = await publishCalendarEvent(event);
  }
  await restoreCalendarEventRecord(eventId, centralEventId);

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
  const event = await getCalendarEventById(eventId);
  if (!event) return false;
  await permanentlyDeleteCalendarEventRecord(eventId);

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
  const count = await emptyRecycledCalendarEventsRecords();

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
