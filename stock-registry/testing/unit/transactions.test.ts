/**
 * Unit tests — Stock transaction ledger rules (src/lib/transactions.ts)
 *
 * Specification (from the module docs / API contract):
 *  - RESTOCK adds, ISSUE and SCRAP subtract, ADJUST sets an absolute count
 *  - quantity must be a positive integer (ADJUST: non-negative integer)
 *  - ISSUE/SCRAP may not take stock below zero
 *  - itemId and performedBy are required
 *
 * Techniques: equivalence partitioning (one case per input class) and
 * boundary-value analysis around quantity == currentStock and quantity == 0.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateTransaction,
  applyTransaction,
  buildTransactionRecord,
  replayLedger,
} from '../../src/lib/transactions';
import type { TransactionRequest, TransactionType } from '../../src/lib/transactions';

const base: TransactionRequest = { itemId: 'item-cement', type: 'RESTOCK', quantity: 10, performedBy: 'usr-sai' };
const req = (overrides: Partial<TransactionRequest>) => ({ ...base, ...overrides }) as TransactionRequest;

describe('validateTransaction — equivalence classes of each field', () => {
  const cases: { name: string; request: TransactionRequest; stock: number; expect: RegExp | null }[] = [
    { name: 'valid RESTOCK', request: req({}), stock: 5, expect: null },
    { name: 'valid ISSUE within stock', request: req({ type: 'ISSUE', quantity: 3 }), stock: 5, expect: null },
    { name: 'valid SCRAP within stock', request: req({ type: 'SCRAP', quantity: 3 }), stock: 5, expect: null },
    { name: 'valid ADJUST (physical count)', request: req({ type: 'ADJUST', quantity: 42 }), stock: 5, expect: null },
    { name: 'empty itemId', request: req({ itemId: '' }), stock: 5, expect: /itemId is required/ },
    { name: 'whitespace-only itemId', request: req({ itemId: '   ' }), stock: 5, expect: /itemId is required/ },
    { name: 'non-string itemId', request: req({ itemId: 42 as unknown as string }), stock: 5, expect: /itemId is required/ },
    { name: 'unknown type', request: req({ type: 'TRANSFER' as TransactionType }), stock: 5, expect: /type must be one of/ },
    { name: 'lower-case type', request: req({ type: 'restock' as TransactionType }), stock: 5, expect: /type must be one of/ },
    { name: 'quantity as numeric string', request: req({ quantity: '5' as unknown as number }), stock: 5, expect: /positive integer/ },
    { name: 'quantity NaN', request: req({ quantity: NaN }), stock: 5, expect: /positive integer/ },
    { name: 'quantity Infinity', request: req({ quantity: Infinity }), stock: 5, expect: /positive integer/ },
    { name: 'fractional quantity', request: req({ quantity: 1.5 }), stock: 5, expect: /positive integer/ },
    { name: 'missing performedBy', request: req({ performedBy: '' }), stock: 5, expect: /performedBy is required/ },
    { name: 'whitespace performedBy', request: req({ performedBy: '  \t' }), stock: 5, expect: /performedBy is required/ },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const result = validateTransaction(c.request, c.stock);
      if (c.expect === null) assert.equal(result, null);
      else assert.match(result ?? '', c.expect);
    });
  }

  it('checks fields in a fixed order (itemId before type before quantity)', () => {
    const everythingWrong = { itemId: '', type: 'X', quantity: -1, performedBy: '' } as unknown as TransactionRequest;
    assert.match(validateTransaction(everythingWrong, 0)!, /itemId/);
  });
});

describe('validateTransaction — boundary values for quantity vs. stock on hand (stock = 20)', () => {
  // min-1, min, min+1, mid, max-1, max, max+1 for ISSUE/SCRAP where max = stock on hand
  const bva: [number, boolean][] = [
    [-1, false], [0, false], [1, true], [10, true], [19, true], [20, true], [21, false],
  ];
  for (const type of ['ISSUE', 'SCRAP'] as const) {
    for (const [quantity, ok] of bva) {
      it(`${type} quantity ${quantity} is ${ok ? 'accepted' : 'rejected'}`, () => {
        const result = validateTransaction(req({ type, quantity }), 20);
        assert.equal(result === null, ok, String(result));
      });
    }
  }

  it('ISSUE beyond stock reports requested and available amounts', () => {
    assert.equal(
      validateTransaction(req({ type: 'ISSUE', quantity: 21 }), 20),
      'Insufficient stock: requested 21, available 20.'
    );
  });

  it('ISSUE of 1 from zero stock is rejected', () => {
    assert.match(validateTransaction(req({ type: 'ISSUE', quantity: 1 }), 0)!, /Insufficient stock/);
  });

  it('RESTOCK has no upper bound relative to stock on hand', () => {
    assert.equal(validateTransaction(req({ quantity: 1_000_000 }), 0), null);
  });

  for (const [quantity, ok] of [[-1, false], [0, true], [1, true]] as const) {
    it(`ADJUST to ${quantity} is ${ok ? 'accepted' : 'rejected'} (zero is a valid count)`, () => {
      assert.equal(validateTransaction(req({ type: 'ADJUST', quantity }), 20) === null, ok);
    });
  }

  it('ADJUST error message mentions non-negative', () => {
    assert.match(validateTransaction(req({ type: 'ADJUST', quantity: -1 }), 20)!, /non-negative integer for ADJUST/);
  });

  it('RESTOCK of 0 is rejected as not positive', () => {
    assert.match(validateTransaction(req({ quantity: 0 }), 20)!, /positive integer/);
  });
});

describe('applyTransaction — balance arithmetic', () => {
  const table: [TransactionType, number, number, number][] = [
    ['RESTOCK', 0, 25, 25],
    ['RESTOCK', 100, 1, 101],
    ['ISSUE', 100, 1, 99],
    ['ISSUE', 7, 7, 0],
    ['SCRAP', 12, 3, 9],
    ['ADJUST', 50, 0, 0],
    ['ADJUST', 0, 80, 80],
  ];
  for (const [type, stock, qty, expected] of table) {
    it(`${type} ${qty} on ${stock} -> ${expected}`, () => {
      assert.equal(applyTransaction(type, stock, qty), expected);
    });
  }
});

describe('buildTransactionRecord', () => {
  const request = req({ type: 'ISSUE', quantity: 4, referenceId: 'WO-17', notes: 'Hostel block repair' });

  it('copies the request and the computed balances', () => {
    const record = buildTransactionRecord(request, 20, 16);
    assert.deepEqual(
      { ...record, id: undefined, createdAt: undefined },
      {
        id: undefined,
        itemId: 'item-cement',
        type: 'ISSUE',
        quantity: 4,
        balanceBefore: 20,
        balanceAfter: 16,
        performedBy: 'usr-sai',
        referenceId: 'WO-17',
        notes: 'Hostel block repair',
        createdAt: undefined,
      }
    );
  });

  it('generates txn- prefixed ids that fit the VARCHAR(36) column and are unique', () => {
    const ids = new Set(Array.from({ length: 200 }, () => buildTransactionRecord(request, 1, 1).id));
    assert.equal(ids.size, 200);
    for (const id of ids) {
      assert.match(id, /^txn-\d+-[a-z0-9]{1,5}$/);
      assert.ok(id.length <= 36, `${id} is longer than the column`);
    }
  });

  it('stamps createdAt with the current time in ISO-8601', () => {
    const before = Date.now();
    const { createdAt } = buildTransactionRecord(request, 1, 1);
    assert.match(createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    const t = Date.parse(createdAt);
    assert.ok(t >= before && t <= Date.now());
  });
});

describe('replayLedger — recomputing the balance chain', () => {
  it('chains each entry from the previous balance', () => {
    const result = replayLedger(10, [
      { id: 'a', type: 'RESTOCK', quantity: 5 },
      { id: 'b', type: 'ISSUE', quantity: 15 },
      { id: 'c', type: 'ADJUST', quantity: 8 },
      { id: 'd', type: 'SCRAP', quantity: 8 },
    ]);
    assert.equal(result.error, null);
    assert.deepEqual(
      result.entries.map((e) => [e.id, e.balanceBefore, e.balanceAfter]),
      [['a', 10, 15], ['b', 15, 0], ['c', 0, 8], ['d', 8, 0]]
    );
    assert.equal(result.finalBalance, 0);
  });

  it('stops at the first entry that would go negative and names it', () => {
    const result = replayLedger(5, [
      { id: 'ok', type: 'ISSUE', quantity: 2 },
      { id: 'bad', type: 'SCRAP', quantity: 4 },
      { id: 'never', type: 'RESTOCK', quantity: 100 },
    ]);
    assert.match(result.error!, /SCRAP bad short: it needs 4 but only 3/);
    assert.deepEqual(result.entries.map((e) => e.id), ['ok']);
    assert.equal(result.finalBalance, 3, 'balance before the failing entry');
  });

  it('an empty chain keeps the opening balance', () => {
    assert.deepEqual(replayLedger(42, []), { entries: [], finalBalance: 42, error: null });
  });

  it('ADJUST is not blocked by a low running balance', () => {
    assert.equal(replayLedger(0, [{ id: 'x', type: 'ADJUST', quantity: 500 }]).error, null);
  });
});
