/**
 * Ledger entry edit / delete / restore against a real MySQL database.
 *
 * Skipped automatically when the database is unreachable (the default for
 * `npm test`, which runs without .env.local). To run it:
 *   node --env-file=.env.local -r sucrase/register --test tests/ledger.integration.test.ts
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pool from '../src/lib/db';
import {
  updateTransaction,
  recycleTransaction,
  restoreTransaction,
  getRecycledTransactions,
  permanentlyDeleteTransaction,
} from '../src/lib/ledger';

const STAMP = Date.now().toString(36);
const ITEM_ID = `item-ledger-it-${STAMP}`;
let dbAvailable = false;
let skipReason = 'database unavailable';

async function stockOnHand(): Promise<number> {
  const [rows]: any = await pool.query('SELECT current_stock FROM stock_items WHERE id = ?', [ITEM_ID]);
  return Number(rows[0].current_stock);
}

async function chain(): Promise<{ id: string; before: number; after: number }[]> {
  const [rows]: any = await pool.query(
    `SELECT id, balance_before AS b, balance_after AS a FROM stock_transactions
     WHERE item_id = ? AND deleted_at IS NULL ORDER BY created_at, id`,
    [ITEM_ID]
  );
  return rows.map((r: any) => ({ id: r.id, before: Number(r.b), after: Number(r.a) }));
}

const id = (n: number) => `txn-it${n}-${STAMP}`;

describe('Ledger entry maintenance (MySQL integration)', () => {
  before(async () => {
    try {
      const [mods]: any = await pool.query('SELECT id FROM modules LIMIT 1');
      await pool.query(
        `INSERT INTO stock_items (id, module_id, sku, name, current_stock, min_threshold, reorder_qty, unit)
         VALUES (?, ?, ?, 'Ledger Integration Test Item', 30, 5, 10, 'Units')`,
        [ITEM_ID, mods[0].id, `SKU-${ITEM_ID}`]
      );
      // Opening stock 10; chain: RESTOCK 20 (->30), ISSUE 8 (->22), RESTOCK 8 (->30)
      const rows = [
        [id(1), 'RESTOCK', 20, 10, 30, '2026-01-01 10:00:00'],
        [id(2), 'ISSUE', 8, 30, 22, '2026-01-02 10:00:00'],
        [id(3), 'RESTOCK', 8, 22, 30, '2026-01-03 10:00:00'],
      ];
      for (const [txnId, type, qty, b, a, at] of rows) {
        await pool.query(
          `INSERT INTO stock_transactions (id, item_id, type, quantity, balance_before, balance_after, performed_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, 'Integration Test', ?)`,
          [txnId, ITEM_ID, type, qty, b, a, at]
        );
      }
      dbAvailable = true;
    } catch (err) {
      dbAvailable = false;
      skipReason = `database unavailable: ${(err as Error).message}`;
    }
  });

  after(async () => {
    if (dbAvailable) {
      await pool.query('DELETE FROM stock_transactions WHERE item_id = ?', [ITEM_ID]);
      await pool.query('DELETE FROM stock_items WHERE id = ?', [ITEM_ID]);
    }
    await pool.end();
  });

  it('edits a quantity and replays later entries', async (t) => {
    if (!dbAvailable) return t.skip(skipReason);
    const result = await updateTransaction(id(1), { quantity: 25 }, 'Integration Test');
    assert.ok(result.ok);
    assert.equal(await stockOnHand(), 35);
    assert.deepEqual((await chain()).map((r) => r.after), [35, 27, 35]);
  });

  it('rejects an edit that would push a later ISSUE negative', async (t) => {
    if (!dbAvailable) return t.skip(skipReason);
    const result = await updateTransaction(id(2), { quantity: 100 }, 'Integration Test');
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.status, 422);
    assert.equal(await stockOnHand(), 35, 'nothing changes on rejection');
  });

  it('moves an entry to the recycle bin, reversing its effect', async (t) => {
    if (!dbAvailable) return t.skip(skipReason);
    const result = await recycleTransaction(id(3), 'Integration Test');
    assert.ok(result.ok);
    assert.equal(await stockOnHand(), 27);
    assert.deepEqual((await chain()).map((r) => r.id), [id(1), id(2)]);
    assert.ok((await getRecycledTransactions()).some((r) => r.id === id(3)));
  });

  it('restores an entry back into the chain', async (t) => {
    if (!dbAvailable) return t.skip(skipReason);
    const result = await restoreTransaction(id(3), 'Integration Test');
    assert.ok(result.ok);
    assert.equal(await stockOnHand(), 35);
    assert.deepEqual((await chain()).map((r) => [r.before, r.after]), [[10, 35], [35, 27], [27, 35]]);
  });

  it('blocks deleting a restock that a later issue depends on', async (t) => {
    if (!dbAvailable) return t.skip(skipReason);
    // Raise the ISSUE to 30 so it depends on the +25 RESTOCK before it
    // (opening stock 10 alone cannot cover it), then try to delete that RESTOCK.
    assert.ok((await updateTransaction(id(2), { quantity: 30 }, 'Integration Test')).ok);
    const result = await recycleTransaction(id(1), 'Integration Test');
    assert.equal(result.ok, false);
    assert.equal(!result.ok && result.status, 422);
  });

  it('only permanently deletes entries that are already in the recycle bin', async (t) => {
    if (!dbAvailable) return t.skip(skipReason);
    const notBinned = await permanentlyDeleteTransaction(id(3), 'Integration Test');
    assert.equal(notBinned.ok, false);

    assert.ok((await recycleTransaction(id(3), 'Integration Test')).ok);
    assert.ok((await permanentlyDeleteTransaction(id(3), 'Integration Test')).ok);
    assert.ok(!(await getRecycledTransactions()).some((r) => r.id === id(3)));
  });
});
