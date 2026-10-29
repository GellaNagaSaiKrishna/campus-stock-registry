import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateTransaction,
  applyTransaction,
  buildTransactionRecord,
  replayLedger,
} from '../src/lib/transactions.ts';
import type { TransactionRequest } from '../src/lib/transactions.ts';

describe('Stock Transaction Ledger (transactions.ts)', () => {
  // ── validateTransaction ────────────────────────────────────────────────────

  describe('validateTransaction — field & business-rule validation', () => {
    const base: TransactionRequest = {
      itemId: 'item-001',
      type: 'RESTOCK',
      quantity: 10,
      performedBy: 'usr-supervisor-01',
    };

    it('should return null for a valid RESTOCK request', () => {
      assert.strictEqual(validateTransaction(base, 100), null);
    });

    it('should return null for a valid ISSUE request with sufficient stock', () => {
      const req: TransactionRequest = { ...base, type: 'ISSUE', quantity: 30 };
      assert.strictEqual(validateTransaction(req, 100), null);
    });

    it('should reject empty itemId', () => {
      const req = { ...base, itemId: '' };
      const err = validateTransaction(req, 100);
      assert.ok(err, 'Expected an error message');
      assert.match(err!, /itemId/);
    });

    it('should reject unknown transaction type', () => {
      const req = { ...base, type: 'INVALID' } as unknown as TransactionRequest;
      const err = validateTransaction(req, 100);
      assert.ok(err);
      assert.match(err!, /RESTOCK.*ISSUE.*ADJUST.*SCRAP/);
    });

    it('should allow ADJUST to set stock to zero', () => {
      const req: TransactionRequest = { ...base, type: 'ADJUST', quantity: 0 };
      assert.strictEqual(validateTransaction(req, 100), null);
    });

    it('should allow SCRAP when quantity does not exceed current stock', () => {
      const req: TransactionRequest = { ...base, type: 'SCRAP', quantity: 10 };
      assert.strictEqual(validateTransaction(req, 20), null);
    });

    it('should reject SCRAP when quantity exceeds current stock', () => {
      const req: TransactionRequest = { ...base, type: 'SCRAP', quantity: 21 };
      const err = validateTransaction(req, 20);
      assert.ok(err);
      assert.match(err!, /Insufficient stock/);
    });

    it('should reject zero quantity', () => {
      const req = { ...base, quantity: 0 };
      const err = validateTransaction(req, 100);
      assert.ok(err);
      assert.match(err!, /positive integer/);
    });

    it('should reject negative quantity', () => {
      const req = { ...base, quantity: -5 };
      const err = validateTransaction(req, 100);
      assert.ok(err);
      assert.match(err!, /positive integer/);
    });

    it('should reject fractional quantity', () => {
      const req = { ...base, quantity: 2.5 };
      const err = validateTransaction(req, 100);
      assert.ok(err);
      assert.match(err!, /positive integer/);
    });

    it('should reject empty performedBy', () => {
      const req = { ...base, performedBy: '   ' };
      const err = validateTransaction(req, 100);
      assert.ok(err);
      assert.match(err!, /performedBy/);
    });

    it('should reject ISSUE when quantity exceeds current stock', () => {
      const req: TransactionRequest = { ...base, type: 'ISSUE', quantity: 50 };
      const err = validateTransaction(req, 20);
      assert.ok(err);
      assert.match(err!, /Insufficient stock/);
      assert.match(err!, /50/);   // requested
      assert.match(err!, /20/);   // available
    });

    it('should allow ISSUE when quantity exactly equals current stock', () => {
      const req: TransactionRequest = { ...base, type: 'ISSUE', quantity: 20 };
      assert.strictEqual(validateTransaction(req, 20), null);
    });

    it('should allow RESTOCK even when current stock is 0', () => {
      const req: TransactionRequest = { ...base, type: 'RESTOCK', quantity: 100 };
      assert.strictEqual(validateTransaction(req, 0), null);
    });
  });

  // ── applyTransaction ───────────────────────────────────────────────────────

  describe('applyTransaction — balance computation', () => {
    it('should increment stock on RESTOCK', () => {
      assert.strictEqual(applyTransaction('RESTOCK', 50, 30), 80);
    });

    it('should decrement stock on ISSUE', () => {
      assert.strictEqual(applyTransaction('ISSUE', 100, 25), 75);
    });

    it('should decrement stock on SCRAP', () => {
      assert.strictEqual(applyTransaction('SCRAP', 100, 25), 75);
    });

    it('should set stock to the counted balance on ADJUST', () => {
      assert.strictEqual(applyTransaction('ADJUST', 100, 47), 47);
    });

    it('should produce zero balance when issuing exact stock', () => {
      assert.strictEqual(applyTransaction('ISSUE', 10, 10), 0);
    });

    it('RESTOCK from zero stock should equal the restocked quantity', () => {
      assert.strictEqual(applyTransaction('RESTOCK', 0, 200), 200);
    });
  });

  // ── buildTransactionRecord ─────────────────────────────────────────────────

  describe('buildTransactionRecord — record construction', () => {
    const req: TransactionRequest = {
      itemId: 'item-003',
      type: 'ISSUE',
      quantity: 5,
      performedBy: 'usr-electrician-01',
      referenceId: 'WO-ELE-2026-01',
      notes: 'Emergency wiring repair',
    };

    it('should produce a record with all required fields populated', () => {
      const record = buildTransactionRecord(req, 20, 15);
      assert.strictEqual(record.itemId, 'item-003');
      assert.strictEqual(record.type, 'ISSUE');
      assert.strictEqual(record.quantity, 5);
      assert.strictEqual(record.balanceBefore, 20);
      assert.strictEqual(record.balanceAfter, 15);
      assert.strictEqual(record.performedBy, 'usr-electrician-01');
      assert.strictEqual(record.referenceId, 'WO-ELE-2026-01');
      assert.strictEqual(record.notes, 'Emergency wiring repair');
      assert.ok(record.id.startsWith('txn-'), 'ID should be prefixed with txn-');
      assert.ok(record.createdAt, 'createdAt should be set');
    });

    it('should generate a unique id for each call', () => {
      const r1 = buildTransactionRecord(req, 20, 10);
      const r2 = buildTransactionRecord(req, 20, 10);
      assert.notStrictEqual(r1.id, r2.id);
    });

    it('should produce an ISO 8601 createdAt timestamp', () => {
      const record = buildTransactionRecord(req, 20, 10);
      const parsed = new Date(record.createdAt);
      assert.ok(!isNaN(parsed.getTime()), 'createdAt should be a valid ISO date');
    });

    it('should leave note undefined when not provided in request', () => {
      const reqNoNotes: TransactionRequest = {
        itemId: 'item-001',
        type: 'RESTOCK',
        quantity: 20,
        performedBy: 'usr-storekeeper-01',
      };
      const record = buildTransactionRecord(reqNoNotes, 50, 70);
      assert.strictEqual(record.notes, undefined);
    });
  });

  // ── replayLedger ───────────────────────────────────────────────────────────

  describe('replayLedger — recomputing the balance chain after an edit/delete', () => {
    it('recomputes before/after snapshots from the opening balance', () => {
      const result = replayLedger(10, [
        { id: 't1', type: 'RESTOCK', quantity: 5 },
        { id: 't2', type: 'ISSUE', quantity: 3 },
        { id: 't3', type: 'SCRAP', quantity: 2 },
      ]);
      assert.strictEqual(result.error, null);
      assert.deepStrictEqual(result.entries, [
        { id: 't1', balanceBefore: 10, balanceAfter: 15 },
        { id: 't2', balanceBefore: 15, balanceAfter: 12 },
        { id: 't3', balanceBefore: 12, balanceAfter: 10 },
      ]);
      assert.strictEqual(result.finalBalance, 10);
    });

    it('returns the opening balance for an empty chain', () => {
      const result = replayLedger(7, []);
      assert.strictEqual(result.finalBalance, 7);
      assert.deepStrictEqual(result.entries, []);
    });

    it('lets a later ADJUST absorb changes to earlier entries', () => {
      // A physical count (ADJUST) sets an absolute balance, so the final result
      // is the same whether or not an earlier RESTOCK is in the chain.
      const later = [
        { id: 't3', type: 'ADJUST' as const, quantity: 40 },
        { id: 't4', type: 'ISSUE' as const, quantity: 5 },
      ];
      const withRestock = replayLedger(10, [{ id: 't2', type: 'RESTOCK', quantity: 20 }, ...later]);
      const withoutRestock = replayLedger(10, later);
      assert.strictEqual(withRestock.finalBalance, 35);
      assert.strictEqual(withoutRestock.finalBalance, 35);
    });

    it('flags a later ISSUE that would go negative', () => {
      // Removing a RESTOCK of 20 leaves only 5 on hand for an ISSUE of 10.
      const result = replayLedger(5, [{ id: 't2', type: 'ISSUE', quantity: 10 }]);
      assert.ok(result.error);
      assert.ok(result.error!.includes('t2'));
    });

    it('allows an ISSUE that exactly empties the stock', () => {
      const result = replayLedger(5, [{ id: 't2', type: 'ISSUE', quantity: 5 }]);
      assert.strictEqual(result.error, null);
      assert.strictEqual(result.finalBalance, 0);
    });
  });
});
