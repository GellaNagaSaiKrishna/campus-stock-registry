import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { recordAuditLog, getAuditLogs } from '../src/lib/audit';
import {
  getRecycledItems,
  recycleStockItem,
  restoreStockItem,
  permanentlyDeleteItem,
  getRecycledNotes,
  restoreHandoverNote,
  permanentlyDeleteHandoverNote,
} from '../src/lib/recycle-bin';
import {
  getHandoverNotes,
  createHandoverNote,
  updateHandoverNote,
  deleteHandoverNote,
} from '../src/lib/handover-notes';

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

describe('POC Requirements: Handover Notes Log (Chat App Style)', () => {
  it('posts a handover note with category and retrieves it in feed', async () => {
    const note = await createHandoverNote({
      authorName: 'Outgoing Subsystem Lead',
      authorId: 'usr-lead',
      title: 'Keys and Water Gate Valve Location',
      content: 'Master keys for Valve Pit 4 are in the supervisor desk middle drawer.',
      category: 'HANDOVER',
      isPinned: true,
    });

    assert.ok(note.id);
    assert.equal(note.category, 'HANDOVER');
    assert.equal(note.isPinned, true);

    const feed = await getHandoverNotes('HANDOVER');
    const found = feed.find((n) => n.id === note.id);
    assert.ok(found);
  });

  it('pins and unpins handover notes to sticky top', async () => {
    const note = await createHandoverNote({
      authorName: 'Safety Officer',
      authorId: 'usr-safety',
      title: 'Chemical Fume Hood Check',
      content: 'Check exhaust fans every Friday.',
      category: 'URGENT',
      isPinned: false,
    });

    const updated = await updateHandoverNote(note.id, { isPinned: true });
    assert.ok(updated);
    assert.equal(updated?.isPinned, true);

    await deleteHandoverNote(note.id, 'Safety Officer');
  });

  it('quarantines deleted handover notes in the 30-day Recycle Bin with restore capability', async () => {
    const note = await createHandoverNote({
      authorName: 'Store Keeper',
      authorId: 'usr-store',
      title: 'Specialty Solvent Storage Notice',
      content: 'Store flammable solvents in Cabinet B.',
      category: 'FACILITY_TIP',
      isPinned: false,
    });

    // Delete note -> should move to recycle bin
    await deleteHandoverNote(note.id, 'Store Keeper');

    // Should NOT appear in active notes feed
    const activeFeed = await getHandoverNotes();
    assert.ok(!activeFeed.some((n) => n.id === note.id), 'Deleted note must not appear in active feed');

    // Should appear in recycled notes with 30-day countdown
    const recycled = await getRecycledNotes();
    const found = recycled.find((n) => n.id === note.id);
    assert.ok(found, 'Deleted note must appear in recycled notes list');
    assert.ok(found!.daysRemaining >= 29 && found!.daysRemaining <= 30);

    // Restore note -> should return to active feed
    await restoreHandoverNote(note.id, 'Store Keeper');
    const restoredActive = await getHandoverNotes();
    assert.ok(restoredActive.some((n) => n.id === note.id), 'Restored note must reappear in active feed');

    const recycledAfterRestore = await getRecycledNotes();
    assert.ok(!recycledAfterRestore.some((n) => n.id === note.id), 'Restored note must leave recycle bin');

    // Permanently delete
    await deleteHandoverNote(note.id, 'Store Keeper');
    await permanentlyDeleteHandoverNote(note.id, 'Store Keeper');
    const recycledAfterPurge = await getRecycledNotes();
    assert.ok(!recycledAfterPurge.some((n) => n.id === note.id), 'Purged note must be completely removed');
  });
});

