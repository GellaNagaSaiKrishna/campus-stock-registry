/**
 * Unit tests — SuperApp Global Calendar client (src/lib/superapp-calendar.ts)
 * and the local-to-central sync layer (src/lib/calendar-sync.ts).
 *
 * The SuperApp service is replaced by a fetch stub that records each request,
 * so these tests check the wire contract: auth headers, ISO timestamps with an
 * explicit offset, no ownership fields in bodies, and error/requestId handling.
 */
import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  CentralCalendarError,
  RELATED_ENTITY_TYPE,
  allDayWindow,
  cancelCentralEvent,
  createCentralEvent,
  describeTask,
  isCentralCalendarConfigured,
  isValidDateKey,
  listAllCentralEvents,
  listCentralEvents,
  toCampusDateKey,
  toCampusTime,
  updateCentralEvent,
} from '../../src/lib/superapp-calendar';
import { publishCalendarEvent, syncCalendarEventUpdate, withdrawCalendarEvent } from '../../src/lib/calendar-sync';
import type { CalendarEventRecord } from '../../src/lib/calendar-store';

interface Recorded {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

const ENV_KEYS = ['SUPERAPP_CALENDAR_BASE_URL', 'SUPERAPP_MODULE_KEY', 'SUPERAPP_MODULE_TOKEN'] as const;
const realFetch = globalThis.fetch;
const savedEnv: Record<string, string | undefined> = {};

function configure() {
  process.env.SUPERAPP_CALENDAR_BASE_URL = 'https://superapp.test/';
  process.env.SUPERAPP_MODULE_KEY = 'stock-registry';
  process.env.SUPERAPP_MODULE_TOKEN = 'secret-token';
}

type Responder = (req: Recorded) => { status?: number; body?: unknown; headers?: Record<string, string> };

function stubSuperApp(respond: Responder): Recorded[] {
  const calls: Recorded[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
    const req: Recorded = {
      method: init.method || 'GET',
      url,
      headers: (init.headers as Record<string, string>) || {},
      body: init.body ? JSON.parse(init.body as string) : undefined,
    };
    calls.push(req);
    const { status = 200, body, headers = {} } = respond(req);
    return new Response(body === undefined ? null : JSON.stringify(body), { status, headers });
  }) as typeof fetch;
  return calls;
}

function localEvent(overrides: Partial<CalendarEventRecord> = {}): CalendarEventRecord {
  return {
    id: 'cal-evt-1',
    title: 'Quarterly audit',
    targetDate: '2026-11-05',
    recurrence: 'NONE',
    moduleId: null,
    assignedTo: null,
    status: 'SCHEDULED',
    centralEventId: 'central-1',
    createdBy: 'Sai',
    createdAt: '2026-10-31T00:00:00.000Z',
    ...overrides,
  };
}

beforeEach(() => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
});
afterEach(() => {
  globalThis.fetch = realFetch;
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe('configuration', () => {
  it('is disabled unless base URL, key and token are all set', () => {
    for (const k of ENV_KEYS) delete process.env[k];
    assert.equal(isCentralCalendarConfigured(), false);
    process.env.SUPERAPP_CALENDAR_BASE_URL = 'https://x';
    process.env.SUPERAPP_MODULE_KEY = 'k';
    assert.equal(isCentralCalendarConfigured(), false);
    process.env.SUPERAPP_MODULE_TOKEN = '  ';
    assert.equal(isCentralCalendarConfigured(), false, 'blank token counts as missing');
    process.env.SUPERAPP_MODULE_TOKEN = 't';
    assert.equal(isCentralCalendarConfigured(), true);
  });

  it('sync functions are no-ops without configuration (no network calls)', async () => {
    for (const k of ENV_KEYS) delete process.env[k];
    const calls = stubSuperApp(() => ({ body: {} }));
    assert.equal(await publishCalendarEvent(localEvent()), null);
    assert.equal(await syncCalendarEventUpdate(localEvent(), { ...localEvent(), title: 'x' }), 'central-1');
    await withdrawCalendarEvent(localEvent());
    assert.equal(calls.length, 0);
  });
});

describe('date helpers', () => {
  it('allDayWindow spans one IST day with seconds and an explicit offset', () => {
    assert.deepEqual(allDayWindow('2026-11-05'), {
      startAt: '2026-11-05T00:00:00+05:30',
      endAt: '2026-11-06T00:00:00+05:30',
      allDay: true,
      timeZone: 'Asia/Kolkata',
    });
  });

  it('allDayWindow crosses month, year and leap-day boundaries', () => {
    assert.equal(allDayWindow('2026-12-31').endAt, '2027-01-01T00:00:00+05:30');
    assert.equal(allDayWindow('2028-02-28').endAt, '2028-02-29T00:00:00+05:30');
    assert.equal(allDayWindow('2027-02-28').endAt, '2027-03-01T00:00:00+05:30');
  });

  it('UTC responses map back to the IST calendar date and time', () => {
    // 2026-11-04T18:30Z is midnight 5 Nov in IST
    assert.equal(toCampusDateKey('2026-11-04T18:30:00Z'), '2026-11-05');
    assert.equal(toCampusDateKey('2026-11-04T18:29:59Z'), '2026-11-04');
    assert.equal(toCampusTime('2026-11-05T03:30:00Z'), '09:00');
  });

  it('describeTask is short and non-confidential', () => {
    assert.equal(describeTask('NONE', 'SCHEDULED'), 'Stock Registry task');
    assert.equal(describeTask('WEEKLY', 'COMPLETED'), 'Stock Registry task · repeats weekly · completed');
  });

  it('isValidDateKey strictly validates real calendar dates and rejects impossible dates', () => {
    // Valid dates
    assert.equal(isValidDateKey('2026-11-05'), true);
    assert.equal(isValidDateKey('2026-02-28'), true);
    assert.equal(isValidDateKey('2028-02-29'), true, 'leap year leap day');
    assert.equal(isValidDateKey('2026-12-31'), true);

    // Impossible calendar dates that regex would naively accept
    assert.equal(isValidDateKey('2026-02-29'), false, 'non-leap year Feb 29');
    assert.equal(isValidDateKey('2026-02-31'), false, 'Feb 31 does not exist');
    assert.equal(isValidDateKey('2026-04-31'), false, 'April has only 30 days');
    assert.equal(isValidDateKey('2027-41-01'), false, 'month 41 does not exist');
    assert.equal(isValidDateKey('2026-00-10'), false, 'month 0 does not exist');
    assert.equal(isValidDateKey('2026-05-00'), false, 'day 0 does not exist');
    assert.equal(isValidDateKey('2026-05-32'), false, 'day 32 does not exist');

    // Malformed types or formats
    assert.equal(isValidDateKey(''), false);
    assert.equal(isValidDateKey('not-a-date'), false);
    assert.equal(isValidDateKey('2026/11/05'), false);
    assert.equal(isValidDateKey(null), false);
    assert.equal(isValidDateKey(undefined), false);
    assert.equal(isValidDateKey(12345), false);
  });
});

describe('HTTP client', () => {
  it('sends module credentials and never an ownership field', async () => {
    configure();
    const calls = stubSuperApp(() => ({ status: 201, body: { id: 'evt-9', title: 't' } }));
    const created = await createCentralEvent({ title: 't', ...allDayWindow('2026-11-05') });
    assert.equal(created.id, 'evt-9');

    const [req] = calls;
    assert.equal(req.method, 'POST');
    assert.equal(req.url, 'https://superapp.test/api/v1/calendar/events', 'trailing slash trimmed');
    assert.equal(req.headers['X-Module-Key'], 'stock-registry');
    assert.equal(req.headers['X-Module-Token'], 'secret-token');
    assert.equal(req.headers['Content-Type'], 'application/json');
    assert.ok(!('Authorization' in req.headers));
    for (const field of ['moduleKey', 'moduleId', 'ownerModuleKey', 'ownerModuleId']) {
      assert.ok(!(field in (req.body as object)), `${field} must not be sent`);
    }
  });

  it('unwraps { data } / { event } envelopes', async () => {
    configure();
    stubSuperApp(() => ({ body: { data: { id: 'a', title: 'x' } } }));
    assert.equal((await updateCentralEvent('a', { title: 'x' })).id, 'a');
    stubSuperApp(() => ({ body: { event: { id: 'b', title: 'x' } } }));
    assert.equal((await updateCentralEvent('b', { title: 'x' })).id, 'b');
  });

  it('builds list queries and clamps limit to 1..100', async () => {
    configure();
    const calls = stubSuperApp(() => ({ body: { data: [{ id: '1' }] } }));
    const list = await listCentralEvents({ from: '2026-11-01T00:00:00+05:30', limit: 500, offset: -4, includeCancelled: true });
    assert.equal(list.length, 1);
    const url = new URL(calls[0].url);
    assert.equal(url.pathname, '/api/v1/calendar/events');
    assert.equal(url.searchParams.get('from'), '2026-11-01T00:00:00+05:30');
    assert.equal(url.searchParams.get('limit'), '100');
    assert.equal(url.searchParams.get('offset'), '0');
    assert.equal(url.searchParams.get('includeCancelled'), 'true');
  });

  it('listAllCentralEvents pages until a short page', async () => {
    configure();
    const calls = stubSuperApp((req) => {
      const offset = Number(new URL(req.url).searchParams.get('offset'));
      const size = offset < 200 ? 100 : 7;
      return { body: Array.from({ length: size }, (_, i) => ({ id: `${offset + i}` })) };
    });
    const all = await listAllCentralEvents({});
    assert.equal(all.length, 207);
    assert.equal(calls.length, 3);
  });

  it('turns { error } bodies into CentralCalendarError with the request id', async () => {
    configure();
    stubSuperApp(() => ({
      status: 422,
      body: { error: { code: 'VALIDATION_ERROR', message: 'endAt must be after startAt', requestId: 'req-123' } },
    }));
    await assert.rejects(createCentralEvent({ title: 't', ...allDayWindow('2026-11-05') }), (err: unknown) => {
      assert.ok(err instanceof CentralCalendarError);
      assert.equal(err.status, 422);
      assert.equal(err.code, 'VALIDATION_ERROR');
      assert.equal(err.requestId, 'req-123');
      assert.match(err.toUserMessage(), /req-123/);
      return true;
    });
  });

  it('falls back to the X-Request-Id header when the body has none', async () => {
    configure();
    stubSuperApp(() => ({ status: 500, headers: { 'X-Request-Id': 'hdr-9' } }));
    await assert.rejects(updateCentralEvent('a', { title: 'x' }), (err: unknown) => {
      assert.ok(err instanceof CentralCalendarError);
      assert.equal(err.requestId, 'hdr-9');
      assert.equal(err.code, 'HTTP_500');
      return true;
    });
  });

  it('a network failure becomes a 502 UNREACHABLE error', async () => {
    configure();
    globalThis.fetch = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    await assert.rejects(listCentralEvents(), (err: unknown) => {
      assert.ok(err instanceof CentralCalendarError);
      assert.equal(err.status, 502);
      assert.equal(err.code, 'UNREACHABLE');
      return true;
    });
  });

  it('cancel treats 404 as already cancelled but surfaces other errors', async () => {
    configure();
    const calls = stubSuperApp(() => ({ status: 404, body: { error: { code: 'NOT_FOUND', message: 'x' } } }));
    await cancelCentralEvent('gone');
    assert.equal(calls[0].method, 'DELETE');
    assert.equal(calls[0].url, 'https://superapp.test/api/v1/calendar/events/gone');

    stubSuperApp(() => ({ status: 403, body: { error: { code: 'FORBIDDEN', message: 'not owner' } } }));
    await assert.rejects(cancelCentralEvent('theirs'), CentralCalendarError);
  });
});

describe('calendar sync', () => {
  it('publishes a local event as an all-day IST event linked back to its local id', async () => {
    configure();
    const calls = stubSuperApp(() => ({ status: 201, body: { id: 'central-77' } }));
    const id = await publishCalendarEvent(localEvent({ recurrence: 'MONTHLY' }));
    assert.equal(id, 'central-77');
    assert.deepEqual(calls[0].body, {
      title: 'Quarterly audit',
      description: 'Stock Registry task · repeats monthly',
      startAt: '2026-11-05T00:00:00+05:30',
      endAt: '2026-11-06T00:00:00+05:30',
      allDay: true,
      timeZone: 'Asia/Kolkata',
      relatedEntityType: RELATED_ENTITY_TYPE,
      relatedEntityId: 'cal-evt-1',
    });
  });

  it('PATCHes only what changed', async () => {
    configure();
    const calls = stubSuperApp(() => ({ body: { id: 'central-1' } }));
    const current = localEvent();

    await syncCalendarEventUpdate(current, { ...current, title: 'Renamed' });
    assert.deepEqual(calls[0].body, { title: 'Renamed' });
    assert.equal(calls[0].method, 'PATCH');
    assert.match(calls[0].url, /\/events\/central-1$/);

    await syncCalendarEventUpdate(current, { ...current, targetDate: '2026-12-01' });
    assert.deepEqual(calls[1].body, allDayWindow('2026-12-01'));

    await syncCalendarEventUpdate(current, { ...current, status: 'COMPLETED' });
    assert.deepEqual(calls[2].body, { description: 'Stock Registry task · completed' });

    await syncCalendarEventUpdate(current, { ...current });
    assert.equal(calls.length, 3, 'no-op edits make no request');
  });

  it('publishes on update when the event was never mirrored', async () => {
    configure();
    const calls = stubSuperApp(() => ({ status: 201, body: { id: 'central-new' } }));
    const current = localEvent({ centralEventId: null });
    assert.equal(await syncCalendarEventUpdate(current, { ...current, title: 'x' }), 'central-new');
    assert.equal(calls[0].method, 'POST');
  });

  it('withdraw cancels the central copy, and skips events that were never mirrored', async () => {
    configure();
    const calls = stubSuperApp(() => ({ status: 204 }));
    await withdrawCalendarEvent(localEvent({ centralEventId: null }));
    assert.equal(calls.length, 0);
    await withdrawCalendarEvent(localEvent());
    assert.equal(calls[0].method, 'DELETE');
  });
});
