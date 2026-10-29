import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { recordAuditLog, getAuditLogs } from '../src/lib/audit';
import {
  getRecycledItems,
  recycleStockItem,
  restoreStockItem,
  permanentlyDeleteItem,
  getRecycledEntityNotes,
  restoreEntityNote,
  permanentlyDeleteEntityNote,
} from '../src/lib/recycle-bin';
import {
  getEntityNotes,
  getEntityNoteCounts,
  createEntityNote,
  updateEntityNote,
  recycleEntityNote,
} from '../src/lib/entity-notes';

describe('POC Requirements: Audit Log', () => {
  it('records an audit log entry and retrieves it by action filter', async () => {
    const entry = await recordAuditLog({
      action: 'STOCK_RESTOCK',
      entityType: 'STOCK_ITEM',
      entityId: 'test-cement-01',
      entityName: 'Portland Pozzolana Cement',
      performedBy: 'Test User',
      details: 'Restocked 10 bags',
    });

    assert.ok(entry.id);
    assert.equal(entry.action, 'STOCK_RESTOCK');
    assert.equal(entry.performedBy, 'Test User');

    const logs = await getAuditLogs({ action: 'STOCK_RESTOCK' });
    const found = logs.find((l) => l.id === entry.id);
    assert.ok(found);
    assert.equal(found?.entityId, 'test-cement-01');
  });

  it('searches audit log entries by keyword or actor', async () => {
    await recordAuditLog({
      action: 'TRANSACTION_NOTE_EDITED',
      entityType: 'TRANSACTION',
      entityId: 'txn-test-99',
      entityName: 'Special Work Order Note',
      performedBy: 'Auditor Inspector',
      details: 'Challan verified and updated with inspection stamp',
    });

    const searchResults = await getAuditLogs({ search: 'Auditor Inspector' });
    assert.ok(searchResults.length > 0);
    assert.equal(searchResults[0].performedBy, 'Auditor Inspector');
  });

  it('filters audit log entries by user', async () => {
    const actor = `Filter Tester ${Date.now()}`;
    await recordAuditLog({
      action: 'STOCK_UPDATED',
      entityType: 'STOCK_ITEM',
      entityId: 'item-filter-test',
      performedBy: actor,
    });

    const logs = await getAuditLogs({ performedBy: [actor] });
    assert.ok(logs.length > 0);
    assert.ok(logs.every((l) => l.performedBy === actor));
  });

  it('filters audit log entries by date-time range (after, before, or both)', async () => {
    const actor = `Range Tester ${Date.now()}`;
    const entry = await recordAuditLog({
      action: 'STOCK_UPDATED',
      entityType: 'STOCK_ITEM',
      entityId: 'item-range-test',
      performedBy: actor,
    });
    const at = new Date(entry.createdAt).getTime();

    const afterOnly = await getAuditLogs({ performedBy: [actor], from: new Date(at - 60_000) });
    assert.ok(afterOnly.some((l) => l.id === entry.id), 'entry is after the lower bound');

    const beforeOnly = await getAuditLogs({ performedBy: [actor], to: new Date(at - 60_000) });
    assert.ok(!beforeOnly.some((l) => l.id === entry.id), 'entry is not before an earlier upper bound');

    const window = await getAuditLogs({
      performedBy: [actor],
      from: new Date(at - 60_000),
      to: new Date(at + 60_000),
    });
    assert.ok(window.some((l) => l.id === entry.id), 'entry is inside the window');

    const futureWindow = await getAuditLogs({
      performedBy: [actor],
      from: new Date(at + 60_000),
      to: new Date(at + 120_000),
    });
    assert.equal(futureWindow.length, 0, 'a filtered query with no matches returns nothing');
  });
});

describe('POC Requirements: Recycle Bin (30-Day Soft Delete)', () => {
  it('moves an item to the recycle bin and tracks countdown', async () => {
    const testItemId = `item-del-${Date.now()}`;
    await recycleStockItem(testItemId, 'Facility Manager', 'Discontinued Pipe Fitting');

    const recycled = await getRecycledItems();
    const found = recycled.find((i) => i.id === testItemId);
    assert.ok(found, 'Item should be present in recycle bin');
    assert.ok(found!.daysRemaining >= 29 && found!.daysRemaining <= 30);
  });

  it('restores an item from the recycle bin back to active registry', async () => {
    const testItemId = `item-restore-${Date.now()}`;
    await recycleStockItem(testItemId, 'Manager', 'Temporary Shelving');

    let recycled = await getRecycledItems();
    assert.ok(recycled.some((i) => i.id === testItemId));

    await restoreStockItem(testItemId, 'Manager');

    recycled = await getRecycledItems();
    assert.ok(!recycled.some((i) => i.id === testItemId), 'Item should no longer be in recycle bin');
  });

  it('permanently deletes an item from the recycle bin', async () => {
    const testItemId = `item-perm-${Date.now()}`;
    await recycleStockItem(testItemId, 'Manager', 'Corroded Rebar');

    await permanentlyDeleteItem(testItemId, 'Manager');

    const recycled = await getRecycledItems();
    assert.ok(!recycled.some((i) => i.id === testItemId), 'Item should be purged');
  });
});

describe('POC Requirements: Item Notes (per consumable / asset)', () => {
  it('posts notes to a single item and keeps threads separate per item', async () => {
    const itemA = `item-notes-a-${Date.now()}`;
    const itemB = `item-notes-b-${Date.now()}`;

    const question = await createEntityNote({
      entityType: 'STOCK_ITEM',
      entityId: itemA,
      authorId: 'usr-anvit',
      authorName: 'Anvit Agarwal',
      content: 'Why did we restock this?',
    });
    await createEntityNote({
      entityType: 'STOCK_ITEM',
      entityId: itemA,
      authorId: 'usr-divyansh',
      authorName: 'Divyansh Sharma',
      content: 'Renovation work next week needs it.',
    });
    await createEntityNote({
      entityType: 'ASSET',
      entityId: itemB,
      authorId: 'usr-sai',
      authorName: 'GN Sai Krishna',
      content: 'Service due soon.',
    });

    assert.ok(question.id);
    assert.equal(question.isPinned, false);

    const thread = await getEntityNotes('STOCK_ITEM', itemA);
    assert.deepEqual(
      thread.map((n) => n.content),
      ['Why did we restock this?', 'Renovation work next week needs it.'],
      'thread is chronological and scoped to the item'
    );
    assert.equal((await getEntityNotes('ASSET', itemB)).length, 1);
    assert.equal((await getEntityNoteCounts('STOCK_ITEM'))[itemA], 2);
  });

  it('pins and unpins notes, and edits content', async () => {
    const itemId = `item-notes-pin-${Date.now()}`;
    const note = await createEntityNote({
      entityType: 'STOCK_ITEM',
      entityId: itemId,
      authorId: 'usr-eshaan',
      authorName: 'Eshaan Jaiswal',
      content: 'Keep two spare boxes for emergencies.',
    });

    const pinned = await updateEntityNote(note.id, { isPinned: true }, 'Divyansh Sharma');
    assert.equal(pinned?.isPinned, true);

    const edited = await updateEntityNote(note.id, { content: 'Keep three spare boxes.' }, 'Eshaan Jaiswal');
    assert.equal(edited?.content, 'Keep three spare boxes.');
    assert.equal(edited?.isPinned, true);

    const unpinned = await updateEntityNote(note.id, { isPinned: false }, 'Divyansh Sharma');
    assert.equal(unpinned?.isPinned, false);
  });

  it('quarantines deleted notes in the 30-day Recycle Bin with restore capability', async () => {
    const itemId = `item-notes-bin-${Date.now()}`;
    const note = await createEntityNote({
      entityType: 'ASSET',
      entityId: itemId,
      authorId: 'usr-sai',
      authorName: 'GN Sai Krishna',
      content: 'Generator fuel filter replaced.',
    });

    assert.equal(await recycleEntityNote(note.id, 'GN Sai Krishna'), true);
    assert.ok(!(await getEntityNotes('ASSET', itemId)).some((n) => n.id === note.id), 'deleted note leaves the thread');
    assert.equal(await updateEntityNote(note.id, { isPinned: true }, 'x'), null, 'recycled notes cannot be edited');

    const recycled = await getRecycledEntityNotes();
    const found = recycled.find((n) => n.id === note.id);
    assert.ok(found, 'Deleted note must appear in recycled notes list');
    assert.ok(found!.daysRemaining >= 29 && found!.daysRemaining <= 30);

    assert.equal(await restoreEntityNote(note.id, 'GN Sai Krishna'), true);
    assert.ok((await getEntityNotes('ASSET', itemId)).some((n) => n.id === note.id), 'Restored note reappears');
    assert.ok(!(await getRecycledEntityNotes()).some((n) => n.id === note.id), 'Restored note leaves recycle bin');

    await recycleEntityNote(note.id, 'GN Sai Krishna');
    await permanentlyDeleteEntityNote(note.id, 'GN Sai Krishna');
    assert.ok(!(await getRecycledEntityNotes()).some((n) => n.id === note.id), 'Purged note must be removed');
  });
});
