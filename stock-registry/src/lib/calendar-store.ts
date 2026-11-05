/**
 * Persistent and local store for custom calendar events created from the Stock Registry.
 *
 * Each event is mirrored to the SuperApp Global Calendar (see calendar-sync.ts)
 * when SUPERAPP_* credentials are configured; centralEventId links the internal
 * event id to the external SuperApp Global Calendar id.
 *
 * MySQL (`calendar_events` table) is the persistent source of truth; when MySQL
 * is unreachable (offline development or unit test stub), the store gracefully
 * falls back to an in-memory session array.
 */

import pool from './db';
import { RowDataPacket, ResultSetHeader } from 'mysql2';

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

/** In-memory array for offline development / test fallback */
export function calendarEvents(): CalendarEventRecord[] {
  if (!global.__memoryCalendarEvents) global.__memoryCalendarEvents = [];
  return global.__memoryCalendarEvents;
}

/** In-memory active events (synchronous helper) */
export function activeCalendarEvents(): CalendarEventRecord[] {
  return calendarEvents().filter((e) => !e.deletedAt);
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

function toIso(value: unknown): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapRow(r: any): CalendarEventRecord {
  return {
    id: r.id,
    title: r.title,
    targetDate: toDateStr(r.targetDate ?? r.target_date),
    recurrence: r.recurrence || 'NONE',
    moduleId: r.moduleId ?? r.module_id ?? null,
    assignedTo: r.assignedTo ?? r.assigned_to ?? null,
    status: r.status,
    centralEventId: r.centralEventId ?? r.central_event_id ?? null,
    createdBy: r.createdBy ?? r.created_by,
    createdAt: toIso(r.createdAt ?? r.created_at) || new Date().toISOString(),
    completedAt: toIso(r.completedAt ?? r.completed_at),
    completedBy: r.completedBy ?? r.completed_by ?? null,
    deletedAt: toIso(r.deletedAt ?? r.deleted_at),
  };
}

function isConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  if (
    e.code &&
    [
      'ECONNREFUSED',
      'PROTOCOL_CONNECTION_LOST',
      'ETIMEDOUT',
      'ENOTFOUND',
      'EAI_AGAIN',
      'ER_ACCESS_DENIED_ERROR',
      'ER_BAD_DB_ERROR',
    ].includes(e.code)
  ) {
    return true;
  }
  if (
    e.message &&
    (e.message.includes('ECONNREFUSED') ||
      e.message.includes('connect ECONNREFUSED') ||
      e.message.includes('ETIMEDOUT'))
  ) {
    return true;
  }
  return false;
}

async function withFallback<T>(label: string, dbFn: () => Promise<T>, memoryFn: () => T): Promise<T> {
  try {
    return await dbFn();
  } catch (err) {
    if (isConnectionError(err)) {
      console.warn(`[CalendarStore] ${label}: database unavailable, using session memory:`, (err as Error).message);
      return memoryFn();
    }
    throw err;
  }
}

/** Read all events including recycled ones from MySQL, falling back to memory. */
export async function getStoredCalendarEvents(): Promise<CalendarEventRecord[]> {
  return withFallback(
    'read all',
    async () => {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT id, title, target_date, recurrence, module_id, assigned_to,
                status, central_event_id, created_by, created_at,
                completed_at, completed_by, deleted_at
         FROM calendar_events
         ORDER BY target_date ASC, id ASC`
      );
      const list = rows.map(mapRow);
      global.__memoryCalendarEvents = list;
      return list;
    },
    () => calendarEvents()
  );
}

/** Read active (non-deleted) events ordered by target date. */
export async function getActiveCalendarEvents(): Promise<CalendarEventRecord[]> {
  return withFallback(
    'read active',
    async () => {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT id, title, target_date, recurrence, module_id, assigned_to,
                status, central_event_id, created_by, created_at,
                completed_at, completed_by, deleted_at
         FROM calendar_events
         WHERE deleted_at IS NULL
         ORDER BY target_date ASC, id ASC`
      );
      return rows.map(mapRow);
    },
    () => activeCalendarEvents().sort((a, b) => a.targetDate.localeCompare(b.targetDate))
  );
}

/** Read a single event by id. */
export async function getCalendarEventById(id: string): Promise<CalendarEventRecord | null> {
  return withFallback(
    'read by id',
    async () => {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT id, title, target_date, recurrence, module_id, assigned_to,
                status, central_event_id, created_by, created_at,
                completed_at, completed_by, deleted_at
         FROM calendar_events
         WHERE id = ?
         LIMIT 1`,
        [id]
      );
      if (rows.length === 0) return null;
      return mapRow(rows[0]);
    },
    () => calendarEvents().find((e) => e.id === id) || null
  );
}

/** Insert a newly created event into MySQL and session memory. */
export async function insertCalendarEvent(event: CalendarEventRecord): Promise<void> {
  await withFallback(
    'insert',
    async () => {
      await pool.query(
        `INSERT INTO calendar_events
         (id, title, target_date, recurrence, module_id, assigned_to, status, central_event_id, created_by, created_at, completed_at, completed_by, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          event.id,
          event.title,
          event.targetDate,
          event.recurrence,
          event.moduleId,
          event.assignedTo,
          event.status,
          event.centralEventId ?? null,
          event.createdBy,
          event.createdAt ? new Date(event.createdAt) : new Date(),
          event.completedAt ? new Date(event.completedAt) : null,
          event.completedBy ?? null,
          event.deletedAt ? new Date(event.deletedAt) : null,
        ]
      );
    },
    () => {}
  );

  const mem = calendarEvents();
  const idx = mem.findIndex((e) => e.id === event.id);
  if (idx >= 0) {
    mem[idx] = { ...event };
  } else {
    mem.push({ ...event });
  }
}

/** Save an event in MySQL and session memory (alias to insertCalendarEvent). */
export async function saveCalendarEvent(event: CalendarEventRecord): Promise<void> {
  await insertCalendarEvent(event);
}

/** Update an existing event in MySQL and session memory. */
export async function updateCalendarEvent(event: CalendarEventRecord): Promise<void> {
  await withFallback(
    'update',
    async () => {
      await pool.query(
        `UPDATE calendar_events SET
           title = ?,
           target_date = ?,
           recurrence = ?,
           module_id = ?,
           assigned_to = ?,
           status = ?,
           central_event_id = ?,
           completed_at = ?,
           completed_by = ?,
           deleted_at = ?
         WHERE id = ?`,
        [
          event.title,
          event.targetDate,
          event.recurrence,
          event.moduleId,
          event.assignedTo,
          event.status,
          event.centralEventId ?? null,
          event.completedAt ? new Date(event.completedAt) : null,
          event.completedBy ?? null,
          event.deletedAt ? new Date(event.deletedAt) : null,
          event.id,
        ]
      );
    },
    () => {}
  );

  const mem = calendarEvents();
  const idx = mem.findIndex((e) => e.id === event.id);
  if (idx >= 0) {
    mem[idx] = { ...event };
  } else {
    mem.push({ ...event });
  }
}

/** Soft delete an event (move to Recycle Bin) in MySQL and session memory. */
export async function softDeleteCalendarEvent(id: string): Promise<boolean> {
  const now = new Date().toISOString();
  const mem = calendarEvents().find((e) => e.id === id);
  if (mem) {
    mem.deletedAt = now;
    mem.centralEventId = null;
  }

  return withFallback(
    'soft delete',
    async () => {
      const [res] = await pool.query<ResultSetHeader>(
        'UPDATE calendar_events SET deleted_at = NOW(), central_event_id = NULL WHERE id = ?',
        [id]
      );
      return res.affectedRows > 0;
    },
    () => Boolean(mem)
  );
}

/** Restore a soft-deleted event in MySQL and session memory. */
export async function restoreCalendarEventRecord(id: string, centralEventId: string | null): Promise<boolean> {
  const mem = calendarEvents().find((e) => e.id === id);
  if (mem) {
    mem.deletedAt = null;
    mem.centralEventId = centralEventId;
  }

  return withFallback(
    'restore',
    async () => {
      const [res] = await pool.query<ResultSetHeader>(
        'UPDATE calendar_events SET deleted_at = NULL, central_event_id = ? WHERE id = ?',
        [centralEventId, id]
      );
      return res.affectedRows > 0;
    },
    () => Boolean(mem)
  );
}

/** Permanently delete an event from MySQL and session memory. */
export async function permanentlyDeleteCalendarEventRecord(id: string): Promise<boolean> {
  global.__memoryCalendarEvents = calendarEvents().filter((e) => e.id !== id);

  return withFallback(
    'permanent delete',
    async () => {
      const [res] = await pool.query<ResultSetHeader>(
        'DELETE FROM calendar_events WHERE id = ?',
        [id]
      );
      return res.affectedRows > 0;
    },
    () => true
  );
}

/** Empty all recycled events from MySQL and session memory. */
export async function emptyRecycledCalendarEventsRecords(): Promise<number> {
  const before = calendarEvents().length;
  global.__memoryCalendarEvents = calendarEvents().filter((e) => !e.deletedAt);
  const countMem = before - global.__memoryCalendarEvents.length;

  return withFallback(
    'empty recycled',
    async () => {
      const [res] = await pool.query<ResultSetHeader>(
        'DELETE FROM calendar_events WHERE deleted_at IS NOT NULL'
      );
      return res.affectedRows;
    },
    () => countMem
  );
}

/** Purge events that have been in the Recycle Bin for more than 30 days. */
export async function purgeExpiredCalendarEvents(): Promise<void> {
  const retentionDays = 30;
  global.__memoryCalendarEvents = calendarEvents().filter((e) => {
    if (!e.deletedAt) return true;
    const elapsed = Math.floor((Date.now() - new Date(e.deletedAt).getTime()) / (1000 * 60 * 60 * 24));
    return retentionDays - elapsed > 0;
  });

  await withFallback(
    'purge expired',
    async () => {
      await pool.query(
        'DELETE FROM calendar_events WHERE deleted_at IS NOT NULL AND deleted_at < DATE_SUB(NOW(), INTERVAL 30 DAY)'
      );
    },
    () => {}
  );
}
