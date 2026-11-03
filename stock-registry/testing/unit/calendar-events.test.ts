/**
 * Unit tests — Calendar feed (src/lib/calendar-events.ts)
 *
 * Date helpers are tested at month/year/leap-year boundaries. The event feed is
 * tested in isolation by replacing global fetch with a stub (a test double for
 * the five API endpoints it aggregates).
 */
import { describe, it, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { toDateKey, parseDateKey, addDays, todayKey, fetchCalendarEvents } from '../../src/lib/calendar-events';

describe('date key helpers', () => {
  it('toDateKey zero-pads month and day', () => assert.equal(toDateKey(new Date(2026, 0, 5)), '2026-01-05'));

  it('parseDateKey returns local midnight', () => {
    const d = parseDateKey('2026-10-29');
    assert.deepEqual([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()], [2026, 9, 29, 0]);
  });

  it('parse/format round-trips', () => {
    for (const key of ['2026-01-01', '2026-12-31', '2028-02-29']) assert.equal(toDateKey(parseDateKey(key)), key);
  });

  const additions: [string, number, string][] = [
    ['2026-10-29', 0, '2026-10-29'],
    ['2026-10-31', 1, '2026-11-01'], // month boundary
    ['2026-12-31', 1, '2027-01-01'], // year boundary
    ['2028-02-28', 1, '2028-02-29'], // leap year
    ['2027-02-28', 1, '2027-03-01'], // non-leap year
    ['2026-03-01', -1, '2026-02-28'], // backwards
    ['2026-01-01', 365, '2027-01-01'],
  ];
  for (const [from, days, expected] of additions) {
    it(`addDays(${from}, ${days}) = ${expected}`, () => assert.equal(addDays(from, days), expected));
  }

  it('todayKey matches the local date', () => assert.equal(todayKey(), toDateKey(new Date())));
});

describe('fetchCalendarEvents — aggregates module data into calendar items', () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
  });

  function stubApi(routes: Record<string, unknown>, failing: string[] = []) {
    const calls: string[] = [];
    globalThis.fetch = (async (url: string) => {
      calls.push(url);
      const path = url.split('?')[0];
      if (failing.includes(path)) return new Response('boom', { status: 500 });
      return new Response(JSON.stringify(routes[path] ?? []), { status: 200 });
    }) as typeof fetch;
    return calls;
  }

  it('queries the five source endpoints', async () => {
    const calls = stubApi({});
    await fetchCalendarEvents();
    assert.deepEqual(calls.map((c) => c.split('?')[0]).sort(), [
      '/api/alerts',
      '/api/assets',
      '/api/calendar',
      '/api/calendar/campus',
      '/api/maintenance',
    ]);
  });

  it('asks for campus events in a window around today', async () => {
    const calls = stubApi({});
    await fetchCalendarEvents();
    const campus = new URL(calls.find((c) => c.startsWith('/api/calendar/campus'))!, 'http://x');
    const today = todayKey();
    assert.ok(campus.searchParams.get('from')! < today);
    assert.ok(campus.searchParams.get('to')! > today);
  });

  it('maps SuperApp campus events as read-only "campus" items', async () => {
    const today = todayKey();
    stubApi({
      '/api/calendar/campus': {
        configured: true,
        events: [
          { centralId: 'c1', title: 'Convocation', date: addDays(today, 3), startTime: '09:00', endTime: '12:00', allDay: false, location: 'Auditorium', description: null, sourceModule: 'events' },
          { centralId: 'c2', title: 'Holiday', date: addDays(today, -3), startTime: null, endTime: null, allDay: true, location: null, description: null, sourceModule: null },
        ],
      },
    });
    const byId = Object.fromEntries((await fetchCalendarEvents()).map((e) => [e.id, e]));
    assert.equal(byId['campus-c1'].kind, 'campus');
    assert.equal(byId['campus-c1'].status, 'pending');
    assert.equal(byId['campus-c1'].department, 'Campus · events');
    assert.equal(byId['campus-c1'].startTime, '09:00');
    assert.equal(byId['campus-c1'].location, 'Auditorium');
    assert.equal(byId['campus-c2'].status, 'completed', 'past campus events read as done');
    assert.equal(byId['campus-c2'].department, 'Campus');
  });

  it('an unconfigured or failing campus feed adds nothing', async () => {
    stubApi({ '/api/calendar/campus': { configured: false, events: [] } });
    assert.deepEqual(await fetchCalendarEvents(), []);
    stubApi({}, ['/api/calendar/campus']);
    assert.deepEqual(await fetchCalendarEvents(), []);
  });

  it('maps scheduled service, completed service, restock reminders and custom events', async () => {
    stubApi({
      '/api/assets': [
        { id: 'a1', name: 'Lawn Mower', nextMaintenanceDate: '2999-01-01', departmentName: 'Landscaping' },
        { id: 'a2', name: 'Water Pump', nextMaintenanceDate: '2000-01-01' },
        { id: 'a3', name: 'Ladder', nextMaintenanceDate: null },
      ],
      '/api/maintenance': [{ id: 'm1', assetId: 'a1', assetName: 'Lawn Mower', completedAt: '2026-09-01' }],
      '/api/alerts': [
        { itemId: 'i1', itemName: 'Cement', unit: 'Bags', reorderQty: 50 },
        { itemId: 'i2', itemName: 'Bricks' },
        { itemId: 'i3', itemName: 'Paint' },
        { itemId: 'i4', itemName: 'Tiles' },
      ],
      '/api/calendar': [
        { id: 'cal-evt-1', title: 'Audit', targetDate: '2999-05-05', recurrence: 'MONTHLY', status: 'SCHEDULED' },
        { id: 'cal-evt-2', title: 'Old', targetDate: '2000-05-05', recurrence: 'NONE', status: 'COMPLETED', completedBy: 'Sai' },
      ],
    });
    const events = await fetchCalendarEvents();
    const byId = Object.fromEntries(events.map((e) => [e.id, e]));

    assert.equal(byId['asset-maint-a1'].status, 'pending');
    assert.equal(byId['asset-maint-a1'].department, 'Landscaping');
    assert.equal(byId['asset-maint-a2'].status, 'overdue');
    assert.equal(byId['asset-maint-a2'].department, 'Equipment', 'default department');
    assert.ok(!byId['asset-maint-a3'], 'assets without a schedule are skipped');

    assert.equal(byId['asset-serviced-m1'].status, 'completed');
    assert.equal(byId['asset-serviced-m1'].title, 'Serviced: Lawn Mower');

    const restocks = events.filter((e) => e.kind === 'replenishment');
    assert.equal(restocks.length, 3, 'at most three restock reminders');
    assert.equal(byId['stock-replenish-i1'].reorderQty, 50);

    assert.equal(byId['cal-evt-1'].status, 'pending');
    assert.equal(byId['cal-evt-1'].recurrence, 'MONTHLY');
    assert.equal(byId['cal-evt-2'].status, 'completed', 'completed beats overdue');
    assert.equal(byId['cal-evt-2'].completedBy, 'Sai');
  });

  it('overdue boundary: due yesterday is overdue, due today and tomorrow are pending', async () => {
    const today = todayKey();
    stubApi({
      '/api/calendar': [
        { id: 'yesterday', title: 'a', targetDate: addDays(today, -1), status: 'SCHEDULED' },
        { id: 'today', title: 'b', targetDate: today, status: 'SCHEDULED' },
        { id: 'tomorrow', title: 'c', targetDate: addDays(today, 1), status: 'SCHEDULED' },
      ],
    });
    assert.deepEqual(
      (await fetchCalendarEvents()).map((e) => [e.id, e.status]),
      [['yesterday', 'overdue'], ['today', 'pending'], ['tomorrow', 'pending']]
    );
  });

  it('sorts by date, then title', async () => {
    stubApi({
      '/api/calendar': [
        { id: 'c', title: 'B', targetDate: '2030-01-02', status: 'SCHEDULED' },
        { id: 'b', title: 'Z', targetDate: '2030-01-01', status: 'SCHEDULED' },
        { id: 'a', title: 'A', targetDate: '2030-01-02', status: 'SCHEDULED' },
      ],
    });
    assert.deepEqual((await fetchCalendarEvents()).map((e) => e.id), ['b', 'a', 'c']);
  });

  it('normalises ISO timestamps to local date keys', async () => {
    const instant = new Date(2030, 6, 4, 15, 30).toISOString();
    stubApi({ '/api/maintenance': [{ id: 'm', assetId: 'a', assetName: 'X', completedAt: instant }] });
    const [event] = await fetchCalendarEvents();
    assert.equal(event.date, '2030-07-04');
  });

  it('a failing endpoint is skipped, not fatal', async () => {
    stubApi({ '/api/calendar': [{ id: 'x', title: 'Still here', targetDate: '2999-01-01', status: 'SCHEDULED' }] }, [
      '/api/assets',
      '/api/alerts',
    ]);
    assert.deepEqual((await fetchCalendarEvents()).map((e) => e.id), ['x']);
  });

  it('a network error yields an empty feed', async () => {
    globalThis.fetch = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    assert.deepEqual(await fetchCalendarEvents(), []);
  });
});
