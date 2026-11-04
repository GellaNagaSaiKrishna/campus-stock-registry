/**
 * Server-side client for the SuperApp Global Calendar API (v1).
 *
 * SERVER ONLY: this module reads the module credentials from the environment
 * and must never be imported from a 'use client' component. The credentials
 * are not NEXT_PUBLIC_ variables, so Next.js will not bundle them for the
 * browser.
 *
 * Configuration (stock-registry/.env.local):
 *   SUPERAPP_CALENDAR_BASE_URL  e.g. https://superapp.example.edu  (no trailing /api)
 *   SUPERAPP_MODULE_KEY         sent as X-Module-Key
 *   SUPERAPP_MODULE_TOKEN       sent as X-Module-Token
 *
 * When any of these is missing the integration is disabled and the Stock
 * Registry keeps its events locally only (isCentralCalendarConfigured()).
 *
 * Rules from the SuperApp contract that this client enforces:
 *   - Timestamps are ISO 8601 with seconds and an explicit offset.
 *   - Ownership comes from the caller's credentials; we never send moduleKey,
 *     moduleId, ownerModuleKey or ownerModuleId in a body.
 *   - Entries must not hold confidential details, so only titles and
 *     non-sensitive descriptions are sent.
 */

export const CAMPUS_TIME_ZONE = 'Asia/Kolkata';
/** Asia/Kolkata has no DST, so a fixed offset is exact. */
const CAMPUS_UTC_OFFSET = '+05:30';

/** relatedEntityType used for events this module publishes. */
export const RELATED_ENTITY_TYPE = 'STOCK_REGISTRY_CALENDAR_EVENT';

const REQUEST_TIMEOUT_MS = 8000;

export interface CentralCalendarEvent {
  id: string;
  title: string;
  description?: string | null;
  startAt: string;
  endAt: string;
  timeZone?: string | null;
  allDay?: boolean;
  location?: string | null;
  relatedEntityType?: string | null;
  relatedEntityId?: string | null;
  moduleKey?: string | null;
  ownerModuleKey?: string | null;
  status?: string | null;
  cancelledAt?: string | null;
}

export interface CentralEventInput {
  title: string;
  startAt: string;
  endAt: string;
  description?: string;
  timeZone?: string;
  allDay?: boolean;
  location?: string;
  relatedEntityType?: string;
  relatedEntityId?: string;
}

export interface ListEventsQuery {
  from?: string;
  to?: string;
  moduleKey?: string;
  limit?: number;
  offset?: number;
  includeCancelled?: boolean;
}

/** Error returned by the SuperApp API, or a network/timeout failure (status 502/504). */
export class CentralCalendarError extends Error {
  status: number;
  code: string;
  requestId: string | null;

  constructor(status: number, code: string, message: string, requestId: string | null) {
    super(message);
    this.name = 'CentralCalendarError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }

  /** Message suitable for showing to a user, including the request id for support. */
  toUserMessage(): string {
    const ref = this.requestId ? ` (request id ${this.requestId})` : '';
    return `Central calendar: ${this.message}${ref}`;
  }
}

interface Config {
  baseUrl: string;
  moduleKey: string;
  moduleToken: string;
}

function readConfig(): Config | null {
  const baseUrl = process.env.SUPERAPP_CALENDAR_BASE_URL?.trim();
  const moduleKey = process.env.SUPERAPP_MODULE_KEY?.trim();
  const moduleToken = process.env.SUPERAPP_MODULE_TOKEN?.trim();
  if (!baseUrl || !moduleKey || !moduleToken) return null;
  return { baseUrl: baseUrl.replace(/\/+$/, ''), moduleKey, moduleToken };
}

export function isCentralCalendarConfigured(): boolean {
  return readConfig() !== null;
}

/** This module's key, used to tell our own events apart in shared listings. */
export function ownModuleKey(): string | null {
  return readConfig()?.moduleKey ?? null;
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const config = readConfig();
  if (!config) {
    throw new CentralCalendarError(503, 'NOT_CONFIGURED', 'integration is not configured', null);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${config.baseUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        'X-Module-Key': config.moduleKey,
        'X-Module-Token': config.moduleToken,
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (err) {
    const timedOut = (err as Error)?.name === 'AbortError';
    throw new CentralCalendarError(
      timedOut ? 504 : 502,
      timedOut ? 'TIMEOUT' : 'UNREACHABLE',
      timedOut ? 'service did not respond in time' : 'service is unreachable',
      null
    );
  } finally {
    clearTimeout(timer);
  }

  const headerRequestId = res.headers.get('x-request-id');
  const text = await res.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!res.ok) {
    const err = (json as { error?: { code?: string; message?: string; requestId?: string } } | null)?.error;
    throw new CentralCalendarError(
      res.status,
      err?.code || `HTTP_${res.status}`,
      err?.message || res.statusText || 'request failed',
      err?.requestId || headerRequestId
    );
  }
  return json as T;
}

/** Accepts a bare event, or one wrapped as { data } / { event }. */
function unwrapEvent(payload: unknown): CentralCalendarEvent {
  const p = payload as Record<string, unknown> | null;
  const inner = (p?.data ?? p?.event ?? p) as CentralCalendarEvent | null;
  if (!inner || typeof inner.id !== 'string') {
    throw new CentralCalendarError(502, 'BAD_RESPONSE', 'response did not contain an event', null);
  }
  return inner;
}

/** Accepts a bare array, or one wrapped as { data } / { events } / { items }. */
function unwrapList(payload: unknown): CentralCalendarEvent[] {
  if (Array.isArray(payload)) return payload as CentralCalendarEvent[];
  const p = payload as Record<string, unknown> | null;
  const list = p?.data ?? p?.events ?? p?.items;
  return Array.isArray(list) ? (list as CentralCalendarEvent[]) : [];
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

export async function listCentralEvents(query: ListEventsQuery = {}): Promise<CentralCalendarEvent[]> {
  const params = new URLSearchParams();
  if (query.from) params.set('from', query.from);
  if (query.to) params.set('to', query.to);
  if (query.moduleKey) params.set('moduleKey', query.moduleKey);
  if (query.limit !== undefined) params.set('limit', String(Math.min(Math.max(query.limit, 1), 100)));
  if (query.offset !== undefined) params.set('offset', String(Math.max(query.offset, 0)));
  if (query.includeCancelled) params.set('includeCancelled', 'true');
  const qs = params.toString();
  return unwrapList(await request('GET', `/api/v1/calendar/events${qs ? `?${qs}` : ''}`));
}

/** Pages through the listing (100 per page) up to maxEvents. */
export async function listAllCentralEvents(
  query: Omit<ListEventsQuery, 'limit' | 'offset'>,
  maxEvents = 500
): Promise<CentralCalendarEvent[]> {
  const all: CentralCalendarEvent[] = [];
  for (let offset = 0; offset < maxEvents; offset += 100) {
    const page = await listCentralEvents({ ...query, limit: 100, offset });
    all.push(...page);
    if (page.length < 100) break;
  }
  return all;
}

export async function getCentralEvent(id: string): Promise<CentralCalendarEvent> {
  return unwrapEvent(await request('GET', `/api/v1/calendar/events/${encodeURIComponent(id)}`));
}

export async function createCentralEvent(input: CentralEventInput): Promise<CentralCalendarEvent> {
  return unwrapEvent(await request('POST', '/api/v1/calendar/events', input));
}

export async function updateCentralEvent(
  id: string,
  changes: Partial<CentralEventInput>
): Promise<CentralCalendarEvent> {
  return unwrapEvent(await request('PATCH', `/api/v1/calendar/events/${encodeURIComponent(id)}`, changes));
}

/** Cancels (soft-deletes) an event. A 404 is treated as already gone. */
export async function cancelCentralEvent(id: string): Promise<void> {
  try {
    await request('DELETE', `/api/v1/calendar/events/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err instanceof CentralCalendarError && err.status === 404) return;
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Date helpers: Stock Registry uses local YYYY-MM-DD dates; SuperApp uses
// offset timestamps. Our tasks are published as all-day events in IST.
// ---------------------------------------------------------------------------

function nextDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + 1));
  return next.toISOString().slice(0, 10);
}

/**
 * Validates that a string is a real calendar date in YYYY-MM-DD format.
 * Strictly rejects non-strings, malformed formats, and impossible dates
 * such as 2026-02-31, 2026-04-31, or 2027-41-01.
 */
export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return (
    date.getUTCFullYear() === y &&
    date.getUTCMonth() === m - 1 &&
    date.getUTCDate() === d
  );
}

/** All-day window for a YYYY-MM-DD date in campus time. */
export function allDayWindow(dateKey: string): Pick<CentralEventInput, 'startAt' | 'endAt' | 'allDay' | 'timeZone'> {
  return {
    startAt: `${dateKey}T00:00:00${CAMPUS_UTC_OFFSET}`,
    endAt: `${nextDateKey(dateKey)}T00:00:00${CAMPUS_UTC_OFFSET}`,
    allDay: true,
    timeZone: CAMPUS_TIME_ZONE,
  };
}

/** UTC timestamp (as returned by SuperApp) to a campus-time YYYY-MM-DD key. */
export function toCampusDateKey(timestamp: string): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: CAMPUS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(timestamp));
}

/** Campus-time HH:MM for a timestamp. */
export function toCampusTime(timestamp: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: CAMPUS_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(timestamp));
}

/** Start of a campus-time day as an offset timestamp, for list filters. */
export function campusDayStart(dateKey: string): string {
  return `${dateKey}T00:00:00${CAMPUS_UTC_OFFSET}`;
}

/** Non-confidential description for a Stock Registry task. */
export function describeTask(recurrence: string, status: 'SCHEDULED' | 'COMPLETED'): string {
  const parts = ['Stock Registry task'];
  if (recurrence && recurrence !== 'NONE') parts.push(`repeats ${recurrence.toLowerCase()}`);
  if (status === 'COMPLETED') parts.push('completed');
  return parts.join(' · ');
}
