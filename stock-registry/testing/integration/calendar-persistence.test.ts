/**
 * Integration tests — persistent calendar events and the campus calendar proxy
 *
 *   calendar-store.ts / calendar-bin.ts      calendar_events table (migration 005)
 *   /api/calendar, /api/calendar/[eventId]   create / edit / complete / recycle
 *   /api/recycle-bin (type=events)           30-day bin, permanent delete, empty
 *   /api/calendar/campus                     SuperApp Global Calendar proxy
 *
 * Checks that calendar events are really written to MySQL (not only to the
 * in-memory fallback), so they survive a server restart, and that a write the
 * database refuses is never acknowledged to the caller as a success.
 */
import { SKIP_REASON, setupTestDatabase, teardownTestDatabase, sql } from '../support/test-db';
import { describe, it, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { call, as } from '../support/http';
import * as calendarRoute from '../../src/app/api/calendar/route';
import * as calendarEventRoute from '../../src/app/api/calendar/[eventId]/route';
import * as campusRoute from '../../src/app/api/calendar/campus/route';
import * as binRoute from '../../src/app/api/recycle-bin/route';
import * as binItemRoute from '../../src/app/api/recycle-bin/[itemId]/route';

// Route handlers log their own failures; keep the test output readable.
const realWarn = console.warn;
const realError = console.error;

const create = (body: Record<string, unknown>, user = 'usr-sai') =>
  call(calendarRoute.POST, 'POST', '/api/calendar', { body, headers: as(user) });
const patch = (eventId: string, body: unknown) =>
  call(calendarEventRoute.PATCH, 'PATCH', `/api/calendar/${eventId}`, { params: { eventId }, body, headers: as('usr-eshaan') });
const recycle = (eventId: string) =>
  call(calendarEventRoute.DELETE, 'DELETE', `/api/calendar/${eventId}`, { params: { eventId } });
const row = async (id: string) => (await sql('SELECT * FROM calendar_events WHERE id = ?', [id]))[0];
const binEvents = async () => (await call(binRoute.GET, 'GET', '/api/recycle-bin', { query: { type: 'events' } })).body;
/** Simulate a server restart: the in-memory fallback copy is lost. */
const restartServer = () => {
  global.__memoryCalendarEvents = [];
};

// One database (and one connection pool) for the whole file: teardown closes the pool.
describe('calendar persistence & campus proxy', { skip: SKIP_REASON }, () => {
  before(async () => {
    console.warn = () => {};
    console.error = () => {};
    await setupTestDatabase();
  });
  after(async () => {
    console.warn = realWarn;
    console.error = realError;
    await teardownTestDatabase();
  });

  describe('calendar events persisted in MySQL', () => {
    it('the seed data contains the two Stock Registry calendar events', async () => {
      const rows = await sql('SELECT id, status, deleted_at FROM calendar_events ORDER BY id');
      assert.deepEqual(rows.map((r) => [r.id, r.status, r.deleted_at]), [
        ['cal-evt-001', 'SCHEDULED', null],
        ['cal-evt-002', 'SCHEDULED', null],
      ]);
    });

    it('POST writes the event to calendar_events, so it survives a server restart', async () => {
      const res = await create({ title: ' Stores stock-take ', targetDate: '2026-12-10', recurrence: 'MONTHLY', moduleId: 'mod-civil' }, 'usr-anvit');
      assert.equal(res.status, 201);
      const stored = await row(res.body.id);
      assert.ok(stored, 'row exists in MySQL');
      assert.deepEqual(
        [stored.title, stored.recurrence, stored.module_id, stored.status, stored.created_by],
        ['Stores stock-take', 'MONTHLY', 'mod-civil', 'SCHEDULED', 'Anvit Agarwal']
      );

      restartServer();
      const listed = (await call(calendarRoute.GET, 'GET', '/api/calendar')).body.find((e: any) => e.id === res.body.id);
      assert.equal(listed?.targetDate, '2026-12-10', 'date read back from MySQL unchanged (no timezone shift)');
    });

    it('GET lists every active event (seeded and new) in date order', async () => {
      const dates = (await call(calendarRoute.GET, 'GET', '/api/calendar')).body.map((e: any) => e.targetDate);
      assert.ok(dates.length >= 3);
      assert.deepEqual(dates, [...dates].sort());
    });

    it('PATCH completion and reopening are written to the database', async () => {
      const id = (await create({ title: 'Fire extinguisher refill', targetDate: '2026-12-15' })).body.id;
      restartServer();
      assert.equal((await patch(id, { status: 'COMPLETED' })).status, 200, 'event found in MySQL after a restart');
      let stored = await row(id);
      assert.deepEqual([stored.status, stored.completed_by], ['COMPLETED', 'Eshaan Jaiswal']);
      assert.ok(stored.completed_at);

      await patch(id, { status: 'SCHEDULED', targetDate: '2026-12-20' });
      stored = await row(id);
      assert.deepEqual([stored.status, stored.completed_by, stored.completed_at], ['SCHEDULED', null, null]);
      restartServer();
      assert.equal((await call(calendarRoute.GET, 'GET', '/api/calendar')).body.find((e: any) => e.id === id)?.targetDate, '2026-12-20');
    });

    it('DELETE soft-deletes in MySQL; the bin lists it with 30 days left; restore brings it back', async () => {
      const id = (await create({ title: 'Generator load test', targetDate: '2026-12-22' })).body.id;
      assert.equal((await recycle(id)).status, 200);
      assert.notEqual((await row(id)).deleted_at, null);

      restartServer();
      const binned = (await binEvents()).find((e: any) => e.id === id);
      assert.equal(binned?.daysRemaining, 30);
      assert.ok(!(await call(calendarRoute.GET, 'GET', '/api/calendar')).body.some((e: any) => e.id === id));
      assert.equal((await patch(id, { title: 'x' })).status, 404, 'a binned event cannot be edited');

      assert.equal((await call(binItemRoute.POST, 'POST', `/api/recycle-bin/${id}`, { params: { itemId: id } })).status, 200);
      assert.equal((await row(id)).deleted_at, null);
    });

    it('the bin keeps an event deleted 29 days ago and purges one deleted more than 30 days ago', async () => {
      const kept = (await create({ title: 'Kept', targetDate: '2026-12-01' })).body.id;
      const expired = (await create({ title: 'Expired', targetDate: '2026-12-02' })).body.id;
      await recycle(kept);
      await recycle(expired);
      await sql('UPDATE calendar_events SET deleted_at = NOW() - INTERVAL 29 DAY WHERE id = ?', [kept]);
      await sql('UPDATE calendar_events SET deleted_at = NOW() - INTERVAL 31 DAY WHERE id = ?', [expired]);

      const bin = await binEvents();
      assert.equal(bin.find((e: any) => e.id === kept)?.daysRemaining, 1);
      assert.ok(!bin.some((e: any) => e.id === expired));
      assert.equal(await row(expired), undefined, 'expired row deleted from MySQL');
    });

    it('permanent delete from the bin removes the row; a second delete is 404', async () => {
      const id = (await create({ title: 'One-off check', targetDate: '2026-12-03' })).body.id;
      await recycle(id);
      const del = () => call(binItemRoute.DELETE, 'DELETE', `/api/recycle-bin/${id}`, { params: { itemId: id } });
      assert.equal((await del()).status, 204);
      assert.equal(await row(id), undefined);
      assert.equal((await del()).status, 404);
    });

    it('emptying the events bin deletes every recycled event and returns the database count', async () => {
      await sql('DELETE FROM calendar_events WHERE deleted_at IS NOT NULL');
      for (const title of ['Bin A', 'Bin B']) await recycle((await create({ title, targetDate: '2026-12-04' })).body.id);
      const res = await call(binRoute.DELETE, 'DELETE', '/api/recycle-bin', { query: { type: 'events' } });
      assert.deepEqual([res.status, res.body.count], [200, 2]);
      assert.equal((await sql('SELECT id FROM calendar_events WHERE deleted_at IS NOT NULL')).length, 0);
    });

    describe('writes MySQL refuses are not reported as successful', () => {
      it('POST with an impossible date (2026-02-31) -> 400, or the event is really stored', async () => {
        const res = await create({ title: 'Impossible date', targetDate: '2026-02-31' });
        if (res.status === 201) assert.ok(await row(res.body.id), 'answered 201 but the event was never stored in MySQL');
        else assert.equal(res.status, 400);
      });

      it('POST with a 201-character title -> 400, or the event is really stored', async () => {
        const res = await create({ title: 'T'.repeat(201), targetDate: '2026-12-06' });
        if (res.status === 201) assert.ok(await row(res.body.id), 'answered 201 but the event was never stored in MySQL');
        else assert.equal(res.status, 400);
      });

      it('PATCH to an impossible date -> 400, or the change is really stored', async () => {
        const id = (await create({ title: 'Reschedule me', targetDate: '2026-12-07' })).body.id;
        const res = await patch(id, { targetDate: '2026-04-31' });
        if (res.status === 200) assert.equal((await row(id)).target_date.getDate(), 31, 'answered 200 but MySQL still has the old date');
        else assert.equal(res.status, 400);
      });

      it('events created at the same moment get distinct ids and none is overwritten', async () => {
        const titles = ['Same-ms A', 'Same-ms B', 'Same-ms C', 'Same-ms D', 'Same-ms E'];
        const results = await Promise.all(titles.map((title) => create({ title, targetDate: '2026-12-08' })));
        assert.ok(results.every((r) => r.status === 201));
        const ids = results.map((r) => r.body.id);
        assert.equal(new Set(ids).size, titles.length, `duplicate ids handed out: ${ids.join(', ')}`);
        const stored = await sql("SELECT title FROM calendar_events WHERE title LIKE 'Same-ms %'");
        assert.equal(stored.length, titles.length);
      });
    });
  });

  describe('GET /api/calendar/campus (SuperApp proxy)', () => {
    const ENV_KEYS = ['SUPERAPP_CALENDAR_BASE_URL', 'SUPERAPP_MODULE_KEY', 'SUPERAPP_MODULE_TOKEN'] as const;
    const savedEnv: Record<string, string | undefined> = {};
    const realFetch = globalThis.fetch;
    let requested: string[] = [];

    const campus = (query: Record<string, string> = {}) =>
      call(campusRoute.GET, 'GET', '/api/calendar/campus', { query });
    const configure = () => {
      process.env.SUPERAPP_CALENDAR_BASE_URL = 'https://superapp.test/';
      process.env.SUPERAPP_MODULE_KEY = 'stock-registry';
      process.env.SUPERAPP_MODULE_TOKEN = 'secret-token';
    };
    const stubSuperApp = (status: number, body: unknown) => {
      globalThis.fetch = (async (url: string) => {
        requested.push(url);
        return new Response(JSON.stringify(body), { status, headers: { 'x-request-id': 'req-42' } });
      }) as typeof fetch;
    };

    before(async () => {
      for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
      // One of our own seeded events is already mirrored to SuperApp as central-own.
      await sql("UPDATE calendar_events SET central_event_id = 'central-own' WHERE id = 'cal-evt-001'");
    });
    afterEach(() => {
      globalThis.fetch = realFetch;
      requested = [];
      for (const k of ENV_KEYS) {
        if (savedEnv[k] === undefined) delete process.env[k];
        else process.env[k] = savedEnv[k];
      }
    });

    it('without SuperApp credentials -> 200 { configured: false, events: [] } and no outbound call', async () => {
      for (const k of ENV_KEYS) delete process.env[k];
      stubSuperApp(200, []);
      const res = await campus();
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, { configured: false, events: [] });
      assert.equal(requested.length, 0);
    });

    for (const [name, query] of [
      ['a non-ISO from', { from: '05-11-2026' }],
      ['an impossible to (2026-02-31)', { to: '2026-02-31' }],
      ['an impossible month (2027-41-01)', { from: '2027-41-01' }],
      ['from after to', { from: '2026-11-10', to: '2026-11-01' }],
    ] as const) {
      it(`${name} -> 400 without calling SuperApp`, async () => {
        configure();
        stubSuperApp(200, []);
        assert.equal((await campus(query)).status, 400);
        assert.equal(requested.length, 0);
      });
    }

    it('returns other modules\' events, hides our own mirrored copies and cancelled events', async () => {
      configure();
      stubSuperApp(200, {
        data: [
          { id: 'central-own', title: 'Our own copy', startAt: '2026-11-20T00:00:00+05:30', allDay: true, moduleKey: 'stock-registry' },
          { id: 'c-1', title: 'Convocation', startAt: '2026-11-07T10:30:00+05:30', endAt: '2026-11-07T12:00:00+05:30', allDay: false, location: 'Auditorium', ownerModuleKey: 'events' },
          { id: 'c-2', title: 'Holiday', startAt: '2026-11-08T00:00:00+05:30', allDay: true, moduleKey: 'academics' },
          { id: 'c-3', title: 'Cancelled talk', startAt: '2026-11-09T09:00:00+05:30', status: 'CANCELLED' },
          { id: 'c-4', title: 'Bad timestamp', startAt: 'not-a-date' },
        ],
      });
      const res = await campus({ from: '2026-11-01', to: '2026-11-30' });
      assert.equal(res.status, 200);
      assert.equal(res.body.configured, true);
      assert.deepEqual(res.body.events.map((e: any) => e.centralId), ['c-1', 'c-2']);
      const [convocation, holiday] = res.body.events;
      assert.deepEqual(
        [convocation.date, convocation.startTime, convocation.endTime, convocation.location, convocation.sourceModule],
        ['2026-11-07', '10:30', '12:00', 'Auditorium', 'events']
      );
      assert.deepEqual([holiday.allDay, holiday.startTime, holiday.sourceModule], [true, null, 'academics']);
    });

    it('`to` is inclusive: SuperApp is asked for events before the start of the next campus day', async () => {
      configure();
      stubSuperApp(200, []);
      await campus({ from: '2026-11-01', to: '2026-11-30' });
      const url = new URL(requested[0]);
      assert.equal(url.searchParams.get('from'), '2026-11-01T00:00:00+05:30');
      assert.equal(url.searchParams.get('to'), '2026-12-01T00:00:00+05:30');
    });

    it('a SuperApp error -> 200 with no events, an error message and the request id', async () => {
      configure();
      stubSuperApp(503, { error: { code: 'UNAVAILABLE', message: 'maintenance', requestId: 'req-503' } });
      const res = await campus();
      assert.equal(res.status, 200);
      assert.deepEqual([res.body.configured, res.body.events, res.body.requestId], [true, [], 'req-503']);
      assert.ok(res.body.error);
    });
  });
});
