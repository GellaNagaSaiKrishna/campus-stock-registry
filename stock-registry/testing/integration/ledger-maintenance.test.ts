/**
 * Integration tests — ledger entry edit / recycle / restore / purge
 * (src/lib/ledger.ts + src/lib/transactions.ts + src/lib/audit.ts + MySQL)
 *
 * Each change must replay the balance chain inside one InnoDB transaction,
 * keep stock on hand consistent, refuse changes that would make any later
 * ISSUE/SCRAP go negative, and write an audit entry.
 */
import { SKIP_REASON, setupTestDatabase, teardownTestDatabase, sql } from '../support/test-db';
import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  updateTransaction,
  recycleTransaction,
  restoreTransaction,
  getRecycledTransactions,
  permanentlyDeleteTransaction,
  emptyRecycledTransactions,
} from '../../src/lib/ledger';

const ITEM = 'item-ledger-it';
const T = (n: number) => `txn-it-${n}`;

async function stock(): Promise<number> {
  return Number((await sql('SELECT current_stock AS s FROM stock_items WHERE id = ?', [ITEM]))[0].s);
}

async function chain() {
  const rows = await sql(
    `SELECT id, balance_before AS b, balance_after AS a FROM stock_transactions
     WHERE item_id = ? AND deleted_at IS NULL ORDER BY created_at, id`,
    [ITEM]
  );
  return rows.map((r) => [r.id, r.b, r.a]);
}

async function lastAudit(entityId: string) {
  return (await sql('SELECT action, details FROM audit_logs WHERE entity_id = ? ORDER BY created_at DESC, id DESC LIMIT 1', [entityId]))[0];
}

/** Opening stock 10; RESTOCK 20 (->30), ISSUE 8 (->22), RESTOCK 8 (->30) */
async function resetChain() {
  await sql('DELETE FROM stock_transactions WHERE item_id = ?', [ITEM]);
  await sql('UPDATE stock_items SET current_stock = 30, deleted_at = NULL WHERE id = ?', [ITEM]);
  const rows: [string, string, number, number, number, string][] = [
    [T(1), 'RESTOCK', 20, 10, 30, '2026-01-01 10:00:00'],
    [T(2), 'ISSUE', 8, 30, 22, '2026-01-02 10:00:00'],
    [T(3), 'RESTOCK', 8, 22, 30, '2026-01-03 10:00:00'],
  ];
  for (const [id, type, qty, b, a, at] of rows) {
    await sql(
      `INSERT INTO stock_transactions (id, item_id, type, quantity, balance_before, balance_after, performed_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Integration Test', ?)`,
      [id, ITEM, type, qty, b, a, at]
    );
  }
}

describe('ledger maintenance against MySQL', { skip: SKIP_REASON }, () => {
  before(async () => {
    await setupTestDatabase();
    await sql(
      `INSERT INTO stock_items (id, module_id, sku, name, current_stock, min_threshold, reorder_qty, unit)
       VALUES (?, 'mod-masonry', 'SKU-LEDGER-IT', 'Ledger Test Cement', 30, 5, 10, 'Bags')`,
      [ITEM]
    );
  });
  after(() => teardownTestDatabase());
  beforeEach(() => resetChain());

  describe('updateTransaction', () => {
    it('editing a quantity replays every later entry and moves stock on hand', async () => {
      const result = await updateTransaction(T(1), { quantity: 25 }, 'Sai');
      assert.ok(result.ok);
      assert.equal(result.ok && result.data.quantity, 25);
      assert.deepEqual(await chain(), [[T(1), 10, 35], [T(2), 35, 27], [T(3), 27, 35]]);
      assert.equal(await stock(), 35);
      const audit = await lastAudit(T(1));
      assert.equal(audit.action, 'TRANSACTION_UPDATED');
      assert.match(audit.details, /quantity 20 -> 25 Bags.*stock on hand: 30 -> 35 Bags/);
    });

    it('rejects (422) an edit that would make a later ISSUE go negative, changing nothing', async () => {
      // Boundary just inside: RESTOCK 1 leaves 11 on hand, still enough for the ISSUE of 8
      const result = await updateTransaction(T(1), { quantity: 1 }, 'Sai');
      assert.ok(result.ok, 'small but sufficient restock is allowed');
      await resetChain();
      const bad = await updateTransaction(T(2), { quantity: 31 }, 'Sai');
      assert.equal(bad.ok, false);
      assert.equal(!bad.ok && bad.status, 422);
      assert.deepEqual(await chain(), [[T(1), 10, 30], [T(2), 30, 22], [T(3), 22, 30]]);
      assert.equal(await stock(), 30);
    });

    it('notes-only edits are audited as TRANSACTION_NOTE_EDITED and leave balances alone', async () => {
      const result = await updateTransaction(T(2), { notes: 'Issued to hostel block 4' }, 'Anvit');
      assert.ok(result.ok);
      assert.equal(result.ok && result.data.notes, 'Issued to hostel block 4');
      assert.equal((await lastAudit(T(2))).action, 'TRANSACTION_NOTE_EDITED');
      assert.equal(await stock(), 30);
    });

    it('reference edits are recorded and empty strings clear the field', async () => {
      await updateTransaction(T(3), { referenceId: 'PO-1' }, 'Sai');
      const cleared = await updateTransaction(T(3), { referenceId: '' }, 'Sai');
      assert.equal(cleared.ok && cleared.data.referenceId, undefined);
      assert.match((await lastAudit(T(3))).details, /reference "PO-1" -> "—"/);
    });

    it('a zero quantity is rejected for non-ADJUST entries (400)', async () => {
      const result = await updateTransaction(T(1), { quantity: 0 }, 'Sai');
      assert.equal(!result.ok && result.status, 400);
    });

    it('unknown entry -> 404', async () => {
      const result = await updateTransaction('txn-missing', { notes: 'x' }, 'Sai');
      assert.equal(!result.ok && result.status, 404);
    });

    it('entries in the Recycle Bin cannot be edited (409)', async () => {
      await recycleTransaction(T(3), 'Sai');
      const result = await updateTransaction(T(3), { notes: 'x' }, 'Sai');
      assert.equal(!result.ok && result.status, 409);
    });

    it("entries of an item that is itself in the Recycle Bin cannot be edited (409)", async () => {
      await sql('UPDATE stock_items SET deleted_at = NOW() WHERE id = ?', [ITEM]);
      const result = await updateTransaction(T(1), { quantity: 21 }, 'Sai');
      assert.equal(!result.ok && result.status, 409);
    });
  });

  describe('recycle / restore / purge', () => {
    it('recycling reverses the entry and re-chains later entries', async () => {
      const result = await recycleTransaction(T(2), 'Sai');
      assert.ok(result.ok);
      assert.equal(result.ok && result.data.stockAfter, 38);
      assert.deepEqual(await chain(), [[T(1), 10, 30], [T(3), 30, 38]]);
      const binned = (await getRecycledTransactions()).find((r) => r.id === T(2));
      assert.equal(binned?.itemName, 'Ledger Test Cement');
      assert.equal(binned?.daysRemaining, 30);
      assert.equal(binned?.itemDeleted, false);
      assert.match((await lastAudit(T(2))).details, /ISSUE -8 Bags.*stock on hand 30 -> 38/);
    });

    it('recycling twice -> 409', async () => {
      await recycleTransaction(T(2), 'Sai');
      const again = await recycleTransaction(T(2), 'Sai');
      assert.equal(!again.ok && again.status, 409);
    });

    it('refuses to recycle a restock that a later issue depends on (422)', async () => {
      await updateTransaction(T(2), { quantity: 30 }, 'Sai'); // ISSUE 30 now needs the RESTOCK 20
      const result = await recycleTransaction(T(1), 'Sai');
      assert.equal(!result.ok && result.status, 422);
      assert.equal(await stock(), 8);
    });

    it('restoring puts the entry back in chronological position', async () => {
      await recycleTransaction(T(1), 'Sai');
      assert.equal(await stock(), 10);
      const result = await restoreTransaction(T(1), 'Sai');
      assert.ok(result.ok);
      assert.deepEqual(await chain(), [[T(1), 10, 30], [T(2), 30, 22], [T(3), 22, 30]]);
      assert.equal(await stock(), 30);
      assert.equal((await lastAudit(T(1))).action, 'TRANSACTION_RESTORED');
    });

    it('restoring an entry that is not in the bin -> 409', async () => {
      const result = await restoreTransaction(T(1), 'Sai');
      assert.equal(!result.ok && result.status, 409);
    });

    it('only binned entries can be purged; purge is permanent', async () => {
      const notBinned = await permanentlyDeleteTransaction(T(3), 'Sai');
      assert.equal(!notBinned.ok && notBinned.status, 409);
      await recycleTransaction(T(3), 'Sai');
      assert.ok((await permanentlyDeleteTransaction(T(3), 'Sai')).ok);
      assert.equal((await sql('SELECT id FROM stock_transactions WHERE id = ?', [T(3)])).length, 0);
      const missing = await permanentlyDeleteTransaction(T(3), 'Sai');
      assert.equal(!missing.ok && missing.status, 404);
    });

    it('entries recycled more than 30 days ago are purged automatically', async () => {
      await recycleTransaction(T(3), 'Sai');
      await sql('UPDATE stock_transactions SET deleted_at = NOW() - INTERVAL 31 DAY WHERE id = ?', [T(3)]);
      assert.ok(!(await getRecycledTransactions()).some((r) => r.id === T(3)));
      assert.equal((await sql('SELECT id FROM stock_transactions WHERE id = ?', [T(3)])).length, 0);
    });

    it('emptying the ledger bin purges every recycled entry and reports the count', async () => {
      await recycleTransaction(T(3), 'Sai');
      await recycleTransaction(T(2), 'Sai');
      assert.equal(await emptyRecycledTransactions('Sai'), 2);
      assert.deepEqual(await getRecycledTransactions(), []);
    });
  });
});
