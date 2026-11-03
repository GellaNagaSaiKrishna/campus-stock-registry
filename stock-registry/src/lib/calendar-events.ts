/**
 * Calendar event feed shared by the Campus Calendar page and the Dashboard.
 *
 * Events are derived from module data (asset maintenance schedules, completed
 * maintenance records, low-stock alerts), custom events created from this
 * module (mirrored to the SuperApp Global Calendar), and read-only campus
 * events other modules published to the SuperApp Global Calendar.
 */

import type { Asset, StockAlert } from './types';
import type { CalendarEventRecord } from './calendar-store';
import type { CampusCalendarResponse } from '../app/api/calendar/campus/route';

export type CalendarEventKind = 'maintenance' | 'replenishment' | 'custom' | 'campus';
export type CalendarEventStatus = 'pending' | 'overdue' | 'completed';

export interface CalendarEventItem {
  id: string;
  title: string;
  /** Local calendar date, YYYY-MM-DD */
  date: string;
  kind: CalendarEventKind;
  department: string;
  status: CalendarEventStatus;
  /** Source record ids, used by the "mark complete" actions */
  assetId?: string;
  itemId?: string;
  customEventId?: string;
  unit?: string;
  reorderQty?: number;
  recurrence?: string;
  completedBy?: string | null;
  /** Campus (SuperApp) events only */
  centralId?: string;
  startTime?: string | null;
  endTime?: string | null;
  location?: string | null;
}

interface MaintenanceRecordRow {
  id: string;
  assetId: string;
  assetName: string;
  departmentName?: string | null;
  completedAt: string;
  notes?: string | null;
}

/** Format a Date as a local YYYY-MM-DD key (not UTC, so it matches the grid). */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Parse a YYYY-MM-DD key as local midnight. */
export function parseDateKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key: string, days: number): string {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

export function todayKey(): string {
  return toDateKey(new Date());
}

/** Accepts YYYY-MM-DD or a full ISO timestamp and returns a local date key. */
function normaliseDate(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : toDateKey(new Date(value));
}

function openStatus(date: string, today: string): CalendarEventStatus {
  return date < today ? 'overdue' : 'pending';
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url, { cache: 'no-store' });
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

/** Window of SuperApp campus events loaded around today. */
const CAMPUS_DAYS_BEFORE = 90;
const CAMPUS_DAYS_AFTER = 365;

export async function fetchCalendarEvents(): Promise<CalendarEventItem[]> {
  const today = todayKey();
  const campusUrl = `/api/calendar/campus?from=${addDays(today, -CAMPUS_DAYS_BEFORE)}&to=${addDays(
    today,
    CAMPUS_DAYS_AFTER
  )}`;
  const [assets, alerts, maintenance, custom, campus] = await Promise.all([
    getJson<Asset[]>('/api/assets'),
    getJson<StockAlert[]>('/api/alerts'),
    getJson<MaintenanceRecordRow[]>('/api/maintenance'),
    getJson<CalendarEventRecord[]>('/api/calendar'),
    getJson<CampusCalendarResponse>(campusUrl),
  ]);

  const items: CalendarEventItem[] = [];

  // Scheduled asset maintenance
  (assets || []).forEach((a) => {
    if (!a.nextMaintenanceDate) return;
    const date = normaliseDate(a.nextMaintenanceDate);
    items.push({
      id: `asset-maint-${a.id}`,
      title: `Service: ${a.name}`,
      date,
      kind: 'maintenance',
      department: a.departmentName || 'Equipment',
      status: openStatus(date, today),
      assetId: a.id,
    });
  });

  // Completed asset maintenance (history)
  (maintenance || []).forEach((r) => {
    items.push({
      id: `asset-serviced-${r.id}`,
      title: `Serviced: ${r.assetName}`,
      date: normaliseDate(r.completedAt),
      kind: 'maintenance',
      department: r.departmentName || 'Equipment',
      status: 'completed',
      assetId: r.assetId,
    });
  });

  // Stock replenishment reminders.
  // TODO: Central Calendar API Integration: replace these placeholder dates with
  // the replenishment dates scheduled in the central campus calendar.
  (alerts || []).slice(0, 3).forEach((al, idx) => {
    const fakeDay = 18 + idx * 3;
    const date = `2026-10-${fakeDay}`;
    items.push({
      id: `stock-replenish-${al.itemId}`,
      title: `Restock: ${al.itemName}`,
      date,
      kind: 'replenishment',
      department: 'Stores Inventory',
      status: openStatus(date, today),
      itemId: al.itemId,
      unit: al.unit,
      reorderQty: al.reorderQty,
    });
  });

  // Custom events created from this module
  (custom || []).forEach((e) => {
    items.push({
      id: e.id,
      title: e.title,
      date: e.targetDate,
      kind: 'custom',
      department: 'Campus Infrastructure',
      status: e.status === 'COMPLETED' ? 'completed' : openStatus(e.targetDate, today),
      customEventId: e.id,
      recurrence: e.recurrence,
      completedBy: e.completedBy ?? null,
    });
  });

  // Read-only events from other modules on the SuperApp Global Calendar.
  // Past ones are shown as completed since they have already happened.
  const campusEvents = campus && Array.isArray(campus.events) ? campus.events : [];
  campusEvents.forEach((e) => {
    items.push({
      id: `campus-${e.centralId}`,
      title: e.title,
      date: e.date,
      kind: 'campus',
      department: e.sourceModule ? `Campus · ${e.sourceModule}` : 'Campus',
      status: e.date < today ? 'completed' : 'pending',
      centralId: e.centralId,
      startTime: e.startTime,
      endTime: e.endTime,
      location: e.location,
    });
  });

  return items.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}
