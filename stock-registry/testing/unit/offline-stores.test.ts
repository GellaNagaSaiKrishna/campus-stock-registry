/**
 * Unit tests — offline (in-memory) behaviour of the persistence modules.
 *
 * audit.ts, entity-notes.ts, recycle-bin.ts and calendar-bin.ts keep working
 * when MySQL is unreachable by falling back to a process-local store. The DB
 * is replaced with a stub that always refuses connections (support/offline-db),
 * so these tests exercise the fallback logic in isolation.
 */
import '../support/offline-db';
import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { recordAuditLog, getAuditLogs, getAuditActors } from '../../src/lib/audit';
import {
  isNoteEntityType,
  createEntityNote,
  getEntityNotes,
  getEntityNote,
  getEntityNoteCounts,
  updateEntityNote,
  recycleEntityNote,
  getRecycledEntityNotes,
  restoreEntityNote,
  permanentlyDeleteEntityNote,
  emptyRecycledEntityNotes,
  purgeNotesForEntity,
  resolveEntityName,
} from '../../src/lib/entity-notes';
import { getRecycledItems, recycleStockItem, restoreStockItem, permanentlyDeleteItem, emptyRecycleBin } from '../../src/lib/recycle-bin';
import {
  calendarEvents,
  activeCalendarEvents,
  saveCalendarEvent,
  getCalendarEventById,
  getActiveCalendarEvents,
} from '../../src/lib/calendar-store';
import type { CalendarEventRecord } from '../../src/lib/calendar-store';
import {
  recycleCalendarEvent,
  restoreCalendarEvent,
  getRecycledCalendarEvents,
  permanentlyDeleteCalendarEvent,
  emptyRecycledCalendarEvents,
} from '../../src/lib/calendar-bin';

const DAY = 24 * 3600 * 1000;
const lastAudit = async () => (await getAuditLogs({ limit: 1 }))[0];

describe('audit log (in-memory fallback)', () => {
  it('records an entry with an id, timestamp and defaults', async () => {
    const entry = await recordAuditLog({ action: 'STOCK_CREATED', entityType: 'STOCK_ITEM', entityId: 'i1', performedBy: '' });
    assert.match(entry.id, /^aud-/);
    assert.equal(entry.performedBy, 'Campus Staff');
    assert.equal(entry.entityName, null);
    assert.equal(entry.details, null);
    assert.ok(Math.abs(Date.parse(entry.createdAt) - Date.now()) < 5000);
  });

  it('newest entry comes first', async () => {
    const entry = await recordAuditLog({ action: 'X_NEWEST', entityType: 'SYSTEM', entityId: 's', performedBy: 'T' });
    assert.equal((await lastAudit()).id, entry.id);
  });

  it('filters by action, entity type and entity id', async () => {
    await recordAuditLog({ action: 'ASSET_CREATED', entityType: 'ASSET', entityId: 'asset-77', performedBy: 'Sai' });
    assert.ok((await getAuditLogs({ action: 'ASSET_CREATED' })).every((l) => l.action === 'ASSET_CREATED'));
    assert.ok((await getAuditLogs({ entityType: 'ASSET' })).every((l) => l.entityType === 'ASSET'));
    assert.deepEqual((await getAuditLogs({ entityId: 'asset-77' })).map((l) => l.entityId), ['asset-77']);
  });

  it('"all" means no filter', async () => {
    const all = await getAuditLogs({ action: 'all', entityType: 'all', limit: 1000 });
    assert.equal(all.length, (await getAuditLogs({ limit: 1000 })).length);
  });

  it('search is case-insensitive across name, actor, details, id and action', async () => {
    await recordAuditLog({
      action: 'STOCK_ISSUE',
      entityType: 'STOCK_ITEM',
      entityId: 'item-zebra',
      entityName: 'Zebra Crossing Paint',
      performedBy: 'Night Shift',
      details: 'Issued for ROAD marking',
    });
    for (const term of ['zebra crossing', 'NIGHT', 'road marking', 'ITEM-ZEBRA']) {
      assert.ok((await getAuditLogs({ search: term })).some((l) => l.entityId === 'item-zebra'), term);
    }
  });

  it('filters by actor list', async () => {
    const logs = await getAuditLogs({ performedBy: ['Eshaan Jaiswal'] });
    assert.ok(logs.length > 0);
    assert.ok(logs.every((l) => l.performedBy === 'Eshaan Jaiswal'));
  });

  it('filters by time window (inclusive)', async () => {
    const all = await getAuditLogs({ limit: 1000 });
    const pivot = new Date(all[Math.floor(all.length / 2)].createdAt);
    assert.ok((await getAuditLogs({ from: pivot, limit: 1000 })).every((l) => Date.parse(l.createdAt) >= +pivot));
    assert.ok((await getAuditLogs({ to: pivot, limit: 1000 })).every((l) => Date.parse(l.createdAt) <= +pivot));
  });

  it('honours the limit', async () => assert.equal((await getAuditLogs({ limit: 2 })).length, 2));

  it('lists distinct actors alphabetically', async () => {
    const actors = await getAuditActors();
    assert.deepEqual(actors, [...new Set(actors)].sort());
    assert.ok(actors.includes('Divyansh Sharma'));
  });
});

describe('item notes (in-memory fallback)', () => {
  const author = { authorId: 'usr-sai', authorName: 'GN Sai Krishna' };

  it('isNoteEntityType accepts exactly STOCK_ITEM and ASSET', () => {
    assert.ok(isNoteEntityType('STOCK_ITEM') && isNoteEntityType('ASSET'));
    for (const bad of ['stock_item', 'NOTE', '', null, 1]) assert.equal(isNoteEntityType(bad), false);
  });

  it('creates a trimmed, unpinned note and audits it', async () => {
    const note = await createEntityNote({ entityType: 'STOCK_ITEM', entityId: 'item-n1', content: '  Why so low?  ', ...author });
    assert.equal(note.content, 'Why so low?');
    assert.equal(note.isPinned, false);
    assert.equal(note.deletedAt, null);
    const audit = await lastAudit();
    assert.equal(audit.action, 'ITEM_NOTE_POSTED');
    assert.equal(audit.performedBy, 'GN Sai Krishna');
    assert.match(audit.details!, /consumable "item-n1": "Why so low\?"/);
  });

  it('threads are per entity and oldest first', async () => {
    const a = await createEntityNote({ entityType: 'ASSET', entityId: 'asset-n', content: 'first', ...author });
    const b = await createEntityNote({ entityType: 'ASSET', entityId: 'asset-n', content: 'second', ...author });
    await createEntityNote({ entityType: 'STOCK_ITEM', entityId: 'asset-n', content: 'other type', ...author });
    assert.deepEqual((await getEntityNotes('ASSET', 'asset-n')).map((n) => n.id), [a.id, b.id]);
  });

  it('counts active notes per entity', async () => {
    const counts = await getEntityNoteCounts('ASSET');
    assert.equal(counts['asset-n'], 2);
  });

  it('long note text is shortened to 100 characters in the audit trail', async () => {
    await createEntityNote({ entityType: 'STOCK_ITEM', entityId: 'item-long', content: 'x'.repeat(150), ...author });
    assert.match((await lastAudit()).details!, new RegExp(`"${'x'.repeat(100)}\\.\\.\\."`));
  });

  it('pin and edit are audited separately', async () => {
    const note = await createEntityNote({ entityType: 'STOCK_ITEM', entityId: 'item-n2', content: 'draft', ...author });
    const updated = await updateEntityNote(note.id, { content: 'final', isPinned: true }, 'Anvit Agarwal');
    assert.equal(updated?.content, 'final');
    assert.equal(updated?.isPinned, true);
    const [pinned, edited] = await getAuditLogs({ entityId: note.id, limit: 2 });
    assert.equal(pinned.action, 'ITEM_NOTE_PINNED');
    assert.equal(edited.action, 'ITEM_NOTE_EDITED');
  });

  it('an update that changes nothing is a no-op (no audit entry)', async () => {
    const note = await createEntityNote({ entityType: 'STOCK_ITEM', entityId: 'item-n3', content: 'same', ...author });
    const before = (await getAuditLogs({ entityId: note.id })).length;
    await updateEntityNote(note.id, { content: '  same ', isPinned: false }, 'X');
    assert.equal((await getAuditLogs({ entityId: note.id })).length, before);
  });

  it('recycle -> hidden from thread, listed in bin with 30 days left -> restore', async () => {
    const note = await createEntityNote({ entityType: 'STOCK_ITEM', entityId: 'item-n4', content: 'oops', ...author });
    assert.equal(await recycleEntityNote(note.id, 'X'), true);
    assert.equal(await recycleEntityNote(note.id, 'X'), false, 'already in the bin');
    assert.deepEqual(await getEntityNotes('STOCK_ITEM', 'item-n4'), []);
    const binned = (await getRecycledEntityNotes()).find((n) => n.id === note.id);
    assert.equal(binned?.daysRemaining, 30);
    assert.equal(await updateEntityNote(note.id, { content: 'edit' }, 'X'), null, 'cannot edit a recycled note');

    assert.equal(await restoreEntityNote(note.id, 'X'), true);
    assert.equal(await restoreEntityNote(note.id, 'X'), false, 'no longer in the bin');
    assert.equal((await getEntityNotes('STOCK_ITEM', 'item-n4')).length, 1);
  });

  it('notes past the 30-day retention disappear from the bin', async () => {
    const note = await createEntityNote({ entityType: 'STOCK_ITEM', entityId: 'item-old', content: 'old', ...author });
    await recycleEntityNote(note.id, 'X');
    global.__memoryEntityNotes!.find((n) => n.id === note.id)!.deletedAt = new Date(Date.now() - 31 * DAY).toISOString();
    assert.ok(!(await getRecycledEntityNotes()).some((n) => n.id === note.id));
  });

  it('permanent delete removes the note entirely', async () => {
    const note = await createEntityNote({ entityType: 'ASSET', entityId: 'asset-pd', content: 'bye', ...author });
    assert.equal(await permanentlyDeleteEntityNote(note.id, 'X'), true);
    assert.equal(await getEntityNote(note.id), null);
    assert.equal(await permanentlyDeleteEntityNote(note.id, 'X'), false);
  });

  it('emptying the notes bin returns how many were purged', async () => {
    await emptyRecycledEntityNotes('X');
    for (const content of ['a', 'b']) {
      const n = await createEntityNote({ entityType: 'ASSET', entityId: 'asset-e', content, ...author });
      await recycleEntityNote(n.id, 'X');
    }
    assert.equal(await emptyRecycledEntityNotes('X'), 2);
    assert.deepEqual(await getRecycledEntityNotes(), []);
  });

  it('purgeNotesForEntity removes every note on that entity only', async () => {
    await createEntityNote({ entityType: 'ASSET', entityId: 'asset-purge', content: 'x', ...author });
    await createEntityNote({ entityType: 'ASSET', entityId: 'asset-keep', content: 'y', ...author });
    await purgeNotesForEntity('ASSET', 'asset-purge');
    assert.equal((await getEntityNotes('ASSET', 'asset-purge')).length, 0);
    assert.equal((await getEntityNotes('ASSET', 'asset-keep')).length, 1);
  });

  it('resolveEntityName falls back to the id when the DB is down', async () => {
    assert.equal(await resolveEntityName('ASSET', 'asset-xyz'), 'asset-xyz');
  });
});

describe('stock recycle bin (in-memory fallback)', () => {
  it('starts with the demo item, 4 days into its 30-day retention', async () => {
    const sample = (await getRecycledItems()).find((i) => i.id === 'item-recycled-sample');
    assert.equal(sample?.daysRemaining, 26);
  });

  it('recycle -> listed; restore -> gone; both audited', async () => {
    await recycleStockItem('item-r1', 'Sai', 'Teak Plywood');
    const listed = (await getRecycledItems()).find((i) => i.id === 'item-r1');
    assert.equal(listed?.name, 'Teak Plywood');
    assert.equal(listed?.daysRemaining, 30);
    assert.equal((await lastAudit()).action, 'STOCK_RECYCLED');

    await restoreStockItem('item-r1', 'Sai');
    assert.ok(!(await getRecycledItems()).some((i) => i.id === 'item-r1'));
    const audit = await lastAudit();
    assert.equal(audit.action, 'STOCK_RESTORED');
    assert.equal(audit.entityName, 'Teak Plywood');
  });

  it('permanent delete removes the item and records the purge', async () => {
    await recycleStockItem('item-r2', 'Sai', 'Old Cement');
    await permanentlyDeleteItem('item-r2', 'Sai');
    assert.ok(!(await getRecycledItems()).some((i) => i.id === 'item-r2'));
    assert.equal((await lastAudit()).action, 'STOCK_PERMANENTLY_DELETED');
  });

  it('emptying the bin purges everything and reports the count', async () => {
    await recycleStockItem('item-r3', 'Sai');
    const count = (await getRecycledItems()).length;
    assert.equal(await emptyRecycleBin('Sai'), count);
    assert.deepEqual(await getRecycledItems(), []);
  });
});

describe('calendar event recycle bin', () => {
  const event = (id: string, extra: Partial<CalendarEventRecord> = {}): CalendarEventRecord => ({
    id,
    title: `Event ${id}`,
    targetDate: '2026-11-15',
    recurrence: 'NONE',
    moduleId: null,
    assignedTo: null,
    status: 'SCHEDULED',
    createdBy: 'Sai',
    createdAt: new Date().toISOString(),
    ...extra,
  });

  beforeEach(() => {
    global.__memoryCalendarEvents = [];
  });

  it('recycling hides the event from the active list', async () => {
    calendarEvents().push(event('cal-evt-1'));
    assert.equal(await recycleCalendarEvent('cal-evt-1', 'Sai'), true);
    assert.deepEqual(activeCalendarEvents(), []);
    assert.equal((await getRecycledCalendarEvents())[0].daysRemaining, 30);
  });

  it('recycling an unknown or already-binned event returns false', async () => {
    calendarEvents().push(event('cal-evt-2', { deletedAt: new Date().toISOString() }));
    assert.equal(await recycleCalendarEvent('cal-evt-2', 'Sai'), false);
    assert.equal(await recycleCalendarEvent('nope', 'Sai'), false);
  });

  it('restore brings it back; restoring an active event fails', async () => {
    calendarEvents().push(event('cal-evt-3', { deletedAt: new Date().toISOString() }));
    assert.equal(await restoreCalendarEvent('cal-evt-3', 'Sai'), true);
    assert.equal(activeCalendarEvents().length, 1);
    assert.equal(await restoreCalendarEvent('cal-evt-3', 'Sai'), false);
  });

  it('bin is newest-deletion-first and expired events are purged', async () => {
    calendarEvents().push(
      event('older', { deletedAt: new Date(Date.now() - 2 * DAY).toISOString() }),
      event('newer', { deletedAt: new Date(Date.now() - 1 * DAY).toISOString() }),
      event('expired', { deletedAt: new Date(Date.now() - 31 * DAY).toISOString() })
    );
    const bin = await getRecycledCalendarEvents();
    assert.deepEqual(bin.map((e) => [e.id, e.daysRemaining]), [['newer', 29], ['older', 28]]);
    assert.ok(!calendarEvents().some((e) => e.id === 'expired'), 'purged from the store');
  });

  it('retention boundary: deleted 29 days ago is kept (1 day left), exactly 30 days ago is purged', async () => {
    calendarEvents().push(
      event('day-29', { deletedAt: new Date(Date.now() - 29 * DAY - 60_000).toISOString() }),
      event('day-30', { deletedAt: new Date(Date.now() - 30 * DAY - 60_000).toISOString() })
    );
    const bin = await getRecycledCalendarEvents();
    assert.deepEqual(bin.map((e) => [e.id, e.daysRemaining]), [['day-29', 1]]);
    assert.ok(!calendarEvents().some((e) => e.id === 'day-30'), 'purged on day 30');
  });

  it('permanent delete and empty-bin', async () => {
    calendarEvents().push(
      event('p1', { deletedAt: new Date().toISOString() }),
      event('p2', { deletedAt: new Date().toISOString() }),
      event('live')
    );
    assert.equal(await permanentlyDeleteCalendarEvent('p1', 'Sai'), true);
    assert.equal(await permanentlyDeleteCalendarEvent('p1', 'Sai'), false);
    assert.equal(await emptyRecycledCalendarEvents('Sai'), 1);
    assert.deepEqual(calendarEvents().map((e) => e.id), ['live']);
  });
});

describe('calendar event store (offline fallback)', () => {
  const record = (id: string, targetDate: string, extra: Partial<CalendarEventRecord> = {}): CalendarEventRecord => ({
    id,
    title: `Event ${id}`,
    targetDate,
    recurrence: 'NONE',
    moduleId: null,
    assignedTo: null,
    status: 'SCHEDULED',
    createdBy: 'Sai',
    createdAt: new Date().toISOString(),
    ...extra,
  });

  beforeEach(() => {
    global.__memoryCalendarEvents = [];
  });

  it('saving a new event keeps it in session memory when MySQL is down', async () => {
    await saveCalendarEvent(record('s1', '2026-12-01'));
    assert.equal((await getCalendarEventById('s1'))?.targetDate, '2026-12-01');
    assert.equal(await getCalendarEventById('missing'), null);
  });

  it('saving an existing id updates it instead of adding a duplicate', async () => {
    await saveCalendarEvent(record('s2', '2026-12-01'));
    await saveCalendarEvent(record('s2', '2026-12-09', { status: 'COMPLETED' }));
    assert.deepEqual(calendarEvents().map((e) => [e.id, e.targetDate, e.status]), [['s2', '2026-12-09', 'COMPLETED']]);
  });

  it("saving stores a copy, so later changes to the caller's object do not leak in", async () => {
    const e = record('s3', '2026-12-01');
    await saveCalendarEvent(e);
    e.title = 'changed afterwards';
    assert.equal((await getCalendarEventById('s3'))?.title, 'Event s3');
  });

  it('active events are sorted by date and exclude binned ones', async () => {
    await saveCalendarEvent(record('late', '2026-12-20'));
    await saveCalendarEvent(record('early', '2026-12-02'));
    await saveCalendarEvent(record('binned', '2026-12-01', { deletedAt: new Date().toISOString() }));
    assert.deepEqual((await getActiveCalendarEvents()).map((e) => e.id), ['early', 'late']);
  });
});
