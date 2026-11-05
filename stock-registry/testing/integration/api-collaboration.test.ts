/**
 * Integration tests — collaboration & housekeeping API routes
 *
 *   /api/notes, /api/notes/[noteId], /api/notes/counts      item notes
 *   /api/recycle-bin, /api/recycle-bin/[itemId]             recycle bin
 *   /api/audit, /api/audit/actors                           audit log
 *   /api/calendar, /api/calendar/[eventId]                  custom calendar events
 *   /api/me, /api/users                                     acting user
 */
import { SKIP_REASON, setupTestDatabase, teardownTestDatabase, sql } from '../support/test-db';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { call, as } from '../support/http';
import * as notesRoute from '../../src/app/api/notes/route';
import * as noteRoute from '../../src/app/api/notes/[noteId]/route';
import * as noteCountsRoute from '../../src/app/api/notes/counts/route';
import * as binRoute from '../../src/app/api/recycle-bin/route';
import * as binItemRoute from '../../src/app/api/recycle-bin/[itemId]/route';
import * as auditRoute from '../../src/app/api/audit/route';
import * as actorsRoute from '../../src/app/api/audit/actors/route';
import * as calendarRoute from '../../src/app/api/calendar/route';
import * as calendarEventRoute from '../../src/app/api/calendar/[eventId]/route';
import * as meRoute from '../../src/app/api/me/route';
import * as usersRoute from '../../src/app/api/users/route';
import * as stockItemRoute from '../../src/app/api/stock/[itemId]/route';
import * as itemTxRoute from '../../src/app/api/stock/[itemId]/transactions/route';
import * as txRoute from '../../src/app/api/transactions/[transactionId]/route';

describe('collaboration API', { skip: SKIP_REASON }, () => {
  before(() => setupTestDatabase());
  after(() => teardownTestDatabase());

  describe('item notes', () => {
    let noteId: string;
    const patch = (id: string, body: unknown, user: string) => call(noteRoute.PATCH, 'PATCH', `/api/notes/${id}`, { params: { noteId: id }, body, headers: as(user) });

    it('GET requires a valid entityType and entityId', async () => {
      assert.equal((await call(notesRoute.GET, 'GET', '/api/notes', { query: { entityType: 'STOCK_ITEM' } })).status, 400);
      assert.equal((await call(notesRoute.GET, 'GET', '/api/notes', { query: { entityType: 'ROOM', entityId: 'x' } })).status, 400);
    });

    it('GET returns the thread for one item', async () => {
      const res = await call(notesRoute.GET, 'GET', '/api/notes', { query: { entityType: 'STOCK_ITEM', entityId: 'item-cement' } });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.map((n: any) => n.authorName), ['Divyansh Sharma', 'Anvit Agarwal', 'Divyansh Sharma']);
    });

    it('POST adds a note authored by the acting user', async () => {
      const res = await call(notesRoute.POST, 'POST', '/api/notes', {
        body: { entityType: 'STOCK_ITEM', entityId: 'item-bricks', content: 'Supplier changed in October' },
        headers: as('usr-sai'),
      });
      assert.equal(res.status, 201);
      noteId = res.body.id;
      assert.deepEqual([res.body.authorId, res.body.authorName], ['usr-sai', 'GN Sai Krishna']);
    });

    it('POST validation: unknown item 404, empty content 400, malformed JSON 400', async () => {
      const post = (body: unknown) => call(notesRoute.POST, 'POST', '/api/notes', { body });
      assert.equal((await post({ entityType: 'ASSET', entityId: 'ast-none', content: 'x' })).status, 404);
      assert.equal((await post({ entityType: 'ASSET', entityId: 'ast-001', content: '   ' })).status, 400);
      assert.equal((await post({ entityType: 'asset', entityId: 'ast-001', content: 'x' })).status, 400);
      assert.equal((await call(notesRoute.POST, 'POST', '/api/notes', { rawBody: '{,}' })).status, 400);
    });

    it('only the author may edit the text (403 for others)', async () => {
      const res = await patch(noteId, { content: 'Rewritten by someone else' }, 'usr-anvit');
      assert.equal(res.status, 403);
    });

    it('anyone may pin a note', async () => {
      const res = await patch(noteId, { isPinned: true }, 'usr-anvit');
      assert.equal(res.status, 200);
      assert.equal(res.body.isPinned, true);
    });

    it('the author can edit the text', async () => {
      const res = await patch(noteId, { content: 'Supplier changed to Rajkot depot' }, 'usr-sai');
      assert.equal(res.body.content, 'Supplier changed to Rajkot depot');
    });

    it('PATCH validation', async () => {
      assert.equal((await patch(noteId, {}, 'usr-sai')).status, 400);
      assert.equal((await patch(noteId, { content: '' }, 'usr-sai')).status, 400);
      assert.equal((await patch(noteId, { isPinned: 'yes' }, 'usr-sai')).status, 400);
      assert.equal((await patch('note-missing', { isPinned: true }, 'usr-sai')).status, 404);
    });

    it('counts reflect active notes', async () => {
      const res = await call(noteCountsRoute.GET, 'GET', '/api/notes/counts', { query: { entityType: 'STOCK_ITEM' } });
      assert.deepEqual([res.body['item-cement'], res.body['item-bricks']], [3, 1]);
      assert.equal((await call(noteCountsRoute.GET, 'GET', '/api/notes/counts')).status, 400);
    });

    it('DELETE moves the note to the bin (204); it can no longer be edited', async () => {
      const res = await call(noteRoute.DELETE, 'DELETE', `/api/notes/${noteId}`, { params: { noteId } });
      assert.equal(res.status, 204);
      assert.equal((await patch(noteId, { isPinned: false }, 'usr-sai')).status, 404);
      assert.equal((await call(noteRoute.DELETE, 'DELETE', `/api/notes/${noteId}`, { params: { noteId } })).status, 404);
    });

    describe('recycle bin', () => {
      it('GET ?type=all returns every section', async () => {
        const res = await call(binRoute.GET, 'GET', '/api/recycle-bin', { query: { type: 'all' } });
        assert.equal(res.status, 200);
        assert.deepEqual(Object.keys(res.body).sort(), ['events', 'items', 'notes', 'transactions']);
        assert.ok(res.body.notes.some((n: any) => n.id === noteId));
      });

      it('restores a note (type inferred from the note- prefix)', async () => {
        const res = await call(binItemRoute.POST, 'POST', `/api/recycle-bin/${noteId}`, { params: { itemId: noteId } });
        assert.equal(res.status, 200);
        const thread = await call(notesRoute.GET, 'GET', '/api/notes', { query: { entityType: 'STOCK_ITEM', entityId: 'item-bricks' } });
        assert.equal(thread.body.length, 1);
      });

      it('restoring a note that is not in the bin -> 404', async () => {
        assert.equal((await call(binItemRoute.POST, 'POST', `/api/recycle-bin/${noteId}`, { params: { itemId: noteId } })).status, 404);
      });

      it('stock item: delete -> listed in bin -> restore -> back in inventory', async () => {
        await call(stockItemRoute.DELETE, 'DELETE', '/api/stock/item-tiles', { params: { itemId: 'item-tiles' } });
        const bin = await call(binRoute.GET, 'GET', '/api/recycle-bin');
        assert.ok(bin.body.some((i: any) => i.id === 'item-tiles'));
        const res = await call(binItemRoute.POST, 'POST', '/api/recycle-bin/item-tiles', { params: { itemId: 'item-tiles' }, body: { performedBy: 'Sai' } });
        assert.equal(res.status, 200);
        assert.equal((await call(stockItemRoute.GET, 'GET', '/api/stock/item-tiles', { params: { itemId: 'item-tiles' } })).status, 200);
      });

      it('restoring a stock item that is not in the bin -> 404', async () => {
        const res = await call(binItemRoute.POST, 'POST', '/api/recycle-bin/item-does-not-exist', { params: { itemId: 'item-does-not-exist' } });
        assert.equal(res.status, 404, `got ${res.status}: ${JSON.stringify(res.body)}`);
      });

      it('ledger entry: delete -> restore through the bin -> stock rebalanced', async () => {
        const tx = await call(itemTxRoute.POST, 'POST', '/api/stock/item-cpvc-pipe/transactions', { params: { itemId: 'item-cpvc-pipe' }, body: { type: 'ISSUE', quantity: 5 } });
        await call(txRoute.DELETE, 'DELETE', `/api/transactions/${tx.body.id}`, { params: { transactionId: tx.body.id } });
        const bin = await call(binRoute.GET, 'GET', '/api/recycle-bin', { query: { type: 'transactions' } });
        assert.ok(bin.body.some((t: any) => t.id === tx.body.id));
        const res = await call(binItemRoute.POST, 'POST', `/api/recycle-bin/${tx.body.id}`, { params: { itemId: tx.body.id } });
        assert.deepEqual([res.status, res.body.currentStock], [200, 30]);
      });

      it('permanently deleting an active ledger entry is refused (409)', async () => {
        const [row] = await sql("SELECT id FROM stock_transactions WHERE item_id = 'item-cpvc-pipe' AND deleted_at IS NULL LIMIT 1");
        const res = await call(binItemRoute.DELETE, 'DELETE', `/api/recycle-bin/${row.id}`, { params: { itemId: row.id }, query: { type: 'transaction' } });
        assert.equal(res.status, 409);
      });

      it('permanently deletes a recycled note (204)', async () => {
        await call(noteRoute.DELETE, 'DELETE', `/api/notes/${noteId}`, { params: { noteId } });
        assert.equal((await call(binItemRoute.DELETE, 'DELETE', `/api/recycle-bin/${noteId}`, { params: { itemId: noteId } })).status, 204);
        assert.equal((await sql('SELECT id FROM entity_notes WHERE id = ?', [noteId])).length, 0);
      });

      it('DELETE ?type=notes empties only the notes section and reports the count', async () => {
        await call(noteRoute.DELETE, 'DELETE', '/api/notes/note-004', { params: { noteId: 'note-004' } });
        await call(noteRoute.DELETE, 'DELETE', '/api/notes/note-005', { params: { noteId: 'note-005' } });
        const res = await call(binRoute.DELETE, 'DELETE', '/api/recycle-bin', { query: { type: 'notes' } });
        assert.deepEqual([res.status, res.body.count], [200, 2]);
      });
    });
  });

  describe('audit log API', () => {
    it('GET returns entries; ?user= matches both the name and the user id', async () => {
      await call(auditRoute.POST, 'POST', '/api/audit', { body: { action: 'MANUAL', entityType: 'SYSTEM', entityId: 'm-1', performedBy: 'usr-sai' } });
      const res = await call(auditRoute.GET, 'GET', '/api/audit', { query: { user: 'GN Sai Krishna' } });
      assert.equal(res.status, 200);
      const actors = new Set(res.body.map((l: any) => l.performedBy));
      assert.ok(actors.has('usr-sai') && actors.has('GN Sai Krishna'));
    });

    it('filters by entityId and action', async () => {
      const res = await call(auditRoute.GET, 'GET', '/api/audit', { query: { entityId: 'item-cement', action: 'STOCK_RESTOCK' } });
      assert.deepEqual(res.body.map((l: any) => l.id), ['aud-001']);
    });

    it('limit caps the number of entries', async () => {
      assert.equal((await call(auditRoute.GET, 'GET', '/api/audit', { query: { limit: '3' } })).body.length, 3);
    });

    it('invalid or reversed time window -> 400', async () => {
      assert.equal((await call(auditRoute.GET, 'GET', '/api/audit', { query: { from: 'last tuesday' } })).status, 400);
      assert.equal((await call(auditRoute.GET, 'GET', '/api/audit', { query: { from: '2026-10-02', to: '2026-10-01' } })).status, 400);
    });

    it('POST requires action, entityType and entityId', async () => {
      assert.equal((await call(auditRoute.POST, 'POST', '/api/audit', { body: { action: 'X' } })).status, 400);
      const ok = await call(auditRoute.POST, 'POST', '/api/audit', { body: { action: 'X', entityType: 'SYSTEM', entityId: 'y' } });
      assert.deepEqual([ok.status, ok.body.performedBy], [201, 'Campus Staff']);
    });

    it('actors are display names, de-duplicated and sorted', async () => {
      const res = await call(actorsRoute.GET, 'GET', '/api/audit/actors');
      assert.ok(res.body.includes('GN Sai Krishna'));
      assert.ok(!res.body.includes('usr-sai'), 'user ids are mapped to names');
      assert.deepEqual(res.body, [...new Set(res.body)].sort((a: string, b: string) => a.localeCompare(b)));
    });
  });

  describe('calendar events', () => {
    let eventId: string;
    const patch = (body: unknown) => call(calendarEventRoute.PATCH, 'PATCH', `/api/calendar/${eventId}`, { params: { eventId }, body, headers: as('usr-eshaan') });

    it('POST creates an event credited to the acting user', async () => {
      const res = await call(calendarRoute.POST, 'POST', '/api/calendar', {
        body: { title: '  Quarterly stock audit ', targetDate: '2026-12-01', recurrence: 'QUARTERLY' },
        headers: as('usr-anvit'),
      });
      assert.equal(res.status, 201);
      eventId = res.body.id;
      assert.deepEqual([res.body.title, res.body.status, res.body.createdBy], ['Quarterly stock audit', 'SCHEDULED', 'Anvit Agarwal']);
      const [audit] = await sql('SELECT details FROM audit_logs WHERE entity_id = ?', [eventId]);
      assert.match(audit.details, /repeats quarterly/);
    });

    for (const [name, body] of [
      ['missing title', { targetDate: '2026-12-01' }],
      ['missing date', { title: 'X' }],
      ['non-ISO date', { title: 'X', targetDate: '01-12-2026' }],
    ] as const) {
      it(`POST with ${name} -> 400`, async () => assert.equal((await call(calendarRoute.POST, 'POST', '/api/calendar', { body })).status, 400));
    }

    it('GET lists active events by date', async () => {
      await call(calendarRoute.POST, 'POST', '/api/calendar', { body: { title: 'Earlier', targetDate: '2026-11-01' } });
      const res = await call(calendarRoute.GET, 'GET', '/api/calendar');
      // the two seeded events (cal-evt-001 on 2026-11-20, cal-evt-002 on 2026-12-05) plus the two created here
      assert.deepEqual(res.body.map((e: any) => e.targetDate), ['2026-11-01', '2026-11-20', '2026-12-01', '2026-12-05']);
    });

    it('PATCH edits fields and marks complete / reopens', async () => {
      assert.equal((await patch({ targetDate: '2026-12-05', recurrence: 'MONTHLY' })).body.recurrence, 'MONTHLY');
      const done = await patch({ status: 'COMPLETED' });
      assert.deepEqual([done.body.status, done.body.completedBy], ['COMPLETED', 'Eshaan Jaiswal']);
      const reopened = await patch({ status: 'SCHEDULED' });
      assert.deepEqual([reopened.body.completedAt, reopened.body.completedBy], [null, null]);
      const actions = (await sql('SELECT action FROM audit_logs WHERE entity_id = ? ORDER BY created_at, id', [eventId])).map((r) => r.action);
      assert.deepEqual(actions, ['CALENDAR_EVENT_CREATED', 'CALENDAR_EVENT_UPDATED', 'CALENDAR_EVENT_COMPLETED', 'CALENDAR_EVENT_REOPENED']);
    });

    it('PATCH validation', async () => {
      assert.equal((await patch({})).status, 400);
      assert.equal((await patch({ title: ' ' })).status, 400);
      assert.equal((await patch({ recurrence: 'YEARLY' })).status, 400);
      assert.equal((await patch({ status: 'CANCELLED' })).status, 400);
      const missing = await call(calendarEventRoute.PATCH, 'PATCH', '/api/calendar/x', { params: { eventId: 'x' }, body: { title: 'a' } });
      assert.equal(missing.status, 404);
    });

    it('DELETE recycles the event; restore through the bin brings it back', async () => {
      assert.equal((await call(calendarEventRoute.DELETE, 'DELETE', `/api/calendar/${eventId}`, { params: { eventId } })).status, 200);
      assert.ok(!(await call(calendarRoute.GET, 'GET', '/api/calendar')).body.some((e: any) => e.id === eventId));
      assert.equal((await call(calendarEventRoute.DELETE, 'DELETE', `/api/calendar/${eventId}`, { params: { eventId } })).status, 404);
      assert.equal((await call(binItemRoute.POST, 'POST', `/api/recycle-bin/${eventId}`, { params: { itemId: eventId } })).status, 200);
      assert.ok((await call(calendarRoute.GET, 'GET', '/api/calendar')).body.some((e: any) => e.id === eventId));
    });
  });

  describe('acting user', () => {
    it('GET /api/users lists the team directory', async () => {
      const res = await call(usersRoute.GET, 'GET', '/api/users');
      assert.deepEqual(res.body.map((u: any) => u.id), ['usr-divyansh', 'usr-anvit', 'usr-sai', 'usr-eshaan']);
    });

    it('GET /api/me resolves the acting user and syncs the session cookie', async () => {
      const res = await call(meRoute.GET, 'GET', '/api/me', { headers: as('usr-eshaan') });
      assert.equal(res.body.actorId, 'usr-eshaan');
      assert.equal(res.body.user.name, 'Eshaan Jaiswal');
      assert.match(res.headers.get('set-cookie') ?? '', /sr-acting-user=usr-eshaan;.*Path=\/.*SameSite=lax/i);
    });

    it('an unknown user falls back to the default actor', async () => {
      const res = await call(meRoute.GET, 'GET', '/api/me', { headers: as('usr-mallory') });
      assert.equal(res.body.actorId, 'usr-divyansh');
    });
  });
});
