/**
 * Integration tests — library modules against a real MySQL database:
 *   audit.ts, entity-notes.ts, recycle-bin.ts, departments-server.ts
 *
 * Verifies that each module reads/writes the database (rather than silently
 * falling back to memory) and that cross-module side effects happen, e.g.
 * permanently deleting an item also purges its ledger entries and notes.
 */
import { SKIP_REASON, setupTestDatabase, teardownTestDatabase, sql } from '../support/test-db';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { recordAuditLog, getAuditLogs, getAuditActors } from '../../src/lib/audit';
import {
  getEntityNotes,
  getEntityNoteCounts,
  createEntityNote,
  updateEntityNote,
  recycleEntityNote,
  getRecycledEntityNotes,
  restoreEntityNote,
  resolveEntityName,
} from '../../src/lib/entity-notes';
import { getRecycledItems, recycleStockItem, restoreStockItem, permanentlyDeleteItem, emptyRecycleBin } from '../../src/lib/recycle-bin';
import { ensureDepartment } from '../../src/lib/departments-server';

describe('persistence modules against MySQL', { skip: SKIP_REASON }, () => {
  before(() => setupTestDatabase());
  after(() => teardownTestDatabase());

  describe('audit log', () => {
    it('recordAuditLog persists the entry', async () => {
      const entry = await recordAuditLog({
        action: 'STOCK_ADJUST',
        entityType: 'STOCK_ITEM',
        entityId: 'item-tiles',
        entityName: 'Floor Tiles',
        performedBy: 'GN Sai Krishna',
        details: 'Cycle count',
      });
      const [row] = await sql('SELECT action, performed_by AS p, details FROM audit_logs WHERE id = ?', [entry.id]);
      assert.deepEqual({ ...row }, { action: 'STOCK_ADJUST', p: 'GN Sai Krishna', details: 'Cycle count' });
    });

    it('reads come from the database, newest first', async () => {
      const logs = await getAuditLogs({ limit: 500 });
      const dbCount = Number((await sql('SELECT COUNT(*) AS n FROM audit_logs'))[0].n);
      assert.equal(logs.length, dbCount);
      for (let i = 1; i < logs.length; i++) assert.ok(Date.parse(logs[i - 1].createdAt) >= Date.parse(logs[i].createdAt));
    });

    it('a filter that matches nothing returns [] (not the demo log)', async () => {
      assert.deepEqual(await getAuditLogs({ action: 'NO_SUCH_ACTION' }), []);
    });

    it('SQL search, actor and time filters', async () => {
      assert.deepEqual((await getAuditLogs({ search: 'WO-CAMPUS-412' })).map((l) => l.id), ['aud-002']);
      assert.ok((await getAuditLogs({ performedBy: ['Anvit Agarwal'] })).every((l) => l.performedBy === 'Anvit Agarwal'));
      const window = await getAuditLogs({ from: new Date('2026-09-11T00:00:00'), to: new Date('2026-09-12T23:59:59') });
      assert.deepEqual(window.map((l) => l.id).sort(), ['aud-002', 'aud-003', 'aud-004']);
    });

    it('search input is parameterised, not interpolated into SQL', async () => {
      assert.deepEqual(await getAuditLogs({ search: "' OR '1'='1" }), []);
      assert.ok(Number((await sql('SELECT COUNT(*) AS n FROM audit_logs'))[0].n) > 0, 'table intact');
    });

    it('actor list is distinct and sorted', async () => {
      const actors = await getAuditActors();
      assert.deepEqual(actors, [...new Set(actors)].sort());
      assert.ok(actors.includes('Eshaan Jaiswal'));
    });
  });

  describe('item notes', () => {
    it('reads seeded threads oldest first and counts per item', async () => {
      const thread = await getEntityNotes('STOCK_ITEM', 'item-cement');
      assert.deepEqual(thread.map((n) => n.id), ['note-001', 'note-002', 'note-003']);
      assert.equal(thread[0].isPinned, true);
      const counts = await getEntityNoteCounts('STOCK_ITEM');
      assert.equal(counts['item-cement'], 3);
      assert.equal((await getEntityNoteCounts('ASSET'))['ast-004'], 1);
    });

    it('resolves the display name of the item or asset a note belongs to', async () => {
      assert.equal(await resolveEntityName('STOCK_ITEM', 'item-bricks'), 'Standard Red Clay Bricks (1000 pcs pallet)');
      assert.equal(await resolveEntityName('ASSET', 'ast-001'), 'Honda Commercial Lawn Mower HRU196');
      assert.equal(await resolveEntityName('ASSET', 'ast-missing'), 'ast-missing');
    });

    it('create / pin / recycle / restore round-trip through the database', async () => {
      const note = await createEntityNote({
        entityType: 'ASSET', entityId: 'ast-002', authorId: 'usr-sai', authorName: 'GN Sai Krishna', content: 'Check impeller monthly',
      });
      assert.equal((await sql('SELECT content FROM entity_notes WHERE id = ?', [note.id]))[0].content, 'Check impeller monthly');
      const audit = (await sql('SELECT details FROM audit_logs WHERE entity_id = ? AND action = ?', [note.id, 'ITEM_NOTE_POSTED']))[0];
      assert.match(audit.details, /asset "Kirloskar 5HP Submersible Borewell Pump"/);

      assert.equal((await updateEntityNote(note.id, { isPinned: true }, 'Anvit Agarwal'))?.isPinned, true);
      assert.equal(await recycleEntityNote(note.id, 'Anvit Agarwal'), true);
      const binned = (await getRecycledEntityNotes()).find((n) => n.id === note.id);
      assert.equal(binned?.entityName, 'Kirloskar 5HP Submersible Borewell Pump');
      assert.equal(binned?.daysRemaining, 30);
      assert.equal(await restoreEntityNote(note.id, 'Anvit Agarwal'), true);
      assert.ok((await getEntityNotes('ASSET', 'ast-002')).some((n) => n.id === note.id));
    });
  });

  describe('stock recycle bin', () => {
    it('recycling soft-deletes in the database', async () => {
      await recycleStockItem('item-tiles', 'Sai', 'Vitrified Ceramic Floor Tiles 600x600mm');
      assert.notEqual((await sql('SELECT deleted_at FROM stock_items WHERE id = ?', ['item-tiles']))[0].deleted_at, null);
      const listed = await getRecycledItems();
      const tiles = listed.find((i) => i.id === 'item-tiles');
      assert.equal(tiles?.departmentName, 'Flooring');
      assert.equal(tiles?.daysRemaining, 30);
      assert.ok(!listed.some((i) => i.id === 'item-recycled-sample'), 'the offline demo item is not shown when MySQL is up');
    });

    it('restoring clears deleted_at', async () => {
      await restoreStockItem('item-tiles', 'Sai');
      assert.equal((await sql('SELECT deleted_at FROM stock_items WHERE id = ?', ['item-tiles']))[0].deleted_at, null);
    });

    it("permanent delete also purges the item's ledger entries and notes", async () => {
      await recycleStockItem('item-cement', 'Sai');
      await permanentlyDeleteItem('item-cement', 'Sai');
      assert.equal((await sql("SELECT id FROM stock_items WHERE id = 'item-cement'")).length, 0);
      assert.equal((await sql("SELECT id FROM stock_transactions WHERE item_id = 'item-cement'")).length, 0);
      assert.equal((await sql("SELECT id FROM entity_notes WHERE entity_id = 'item-cement'")).length, 0);
    });

    it('items recycled more than 30 days ago are purged on the next listing', async () => {
      await recycleStockItem('item-teak-plywood', 'Sai');
      await sql("UPDATE stock_items SET deleted_at = NOW() - INTERVAL 31 DAY WHERE id = 'item-teak-plywood'");
      assert.ok(!(await getRecycledItems()).some((i) => i.id === 'item-teak-plywood'));
      assert.equal((await sql("SELECT id FROM stock_items WHERE id = 'item-teak-plywood'")).length, 0);
    });

    it('emptying the bin deletes every recycled item (with its ledger) and returns the count', async () => {
      await recycleStockItem('item-bricks', 'Sai');
      await recycleStockItem('item-led-tube', 'Sai');
      assert.equal(await emptyRecycleBin('Sai'), 2);
      assert.equal((await sql('SELECT id FROM stock_items WHERE deleted_at IS NOT NULL')).length, 0);
      assert.equal((await sql("SELECT id FROM stock_transactions WHERE item_id IN ('item-bricks','item-led-tube')")).length, 0);
    });
  });

  describe('ensureDepartment (free-text department -> module id)', () => {
    it('matches an existing module by id or case-insensitive name', async () => {
      assert.equal(await ensureDepartment('mod-civil'), 'mod-civil');
      assert.equal(await ensureDepartment('  masonry '), 'mod-masonry');
    });

    it('creates a new root module for an unknown department, once', async () => {
      assert.equal(await ensureDepartment('Sports Complex'), 'dept-sports-complex');
      assert.equal(await ensureDepartment('sports complex'), 'dept-sports-complex');
      const rows = await sql("SELECT name, parent_id FROM modules WHERE id = 'dept-sports-complex'");
      assert.deepEqual({ ...rows[0] }, { name: 'Sports Complex', parent_id: null });
    });

    it('slugifies punctuation and keeps ids within the 36-character column', async () => {
      const id = await ensureDepartment('Chemistry Lab #2 (Annex) — Extremely Long Department Name');
      assert.ok(id.length <= 36);
      assert.match(id, /^dept-chemistry-lab-2-annex-/);
    });

    it('blank input maps to the general department id', async () => {
      assert.equal(await ensureDepartment('   '), 'mod-general');
    });
  });
});
