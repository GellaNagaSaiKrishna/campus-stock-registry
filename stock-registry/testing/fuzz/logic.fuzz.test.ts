/**
 * Fuzz tests — random inputs against the pure business logic.
 *
 * Thousands of generated inputs per function; instead of expected outputs, each
 * run is checked against invariants that must hold for ANY input (property-based
 * oracles). The generator is seeded (FUZZ_SEED) so any failure is reproducible.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { validateTransaction, applyTransaction, replayLedger } from '../../src/lib/transactions';
import type { TransactionRequest, TransactionType } from '../../src/lib/transactions';
import { computeAlerts, getAlertSeverity } from '../../src/lib/alerts';
import { computeStockStatus } from '../../src/lib/types';
import { extractUserFromHeaders } from '../../src/lib/auth';
import { getActorId } from '../../src/lib/identity';
import { findUser } from '../../src/lib/users';
import { getAncestorIds, getDescendantIds, departmentPath, buildDepartmentTree } from '../../src/lib/departments';
import { addDays, toDateKey, parseDateKey } from '../../src/lib/calendar-events';
import { createRng, FUZZ_SEED, INTERESTING_VALUES } from '../support/random';

const ITERATIONS = Number(process.env.FUZZ_ITERATIONS ?? 5000);
const TYPES = ['RESTOCK', 'ISSUE', 'ADJUST', 'SCRAP'] as const;

console.log(`logic fuzz: seed=${FUZZ_SEED} iterations=${ITERATIONS}`);

describe('fuzz: transaction validation never permits negative or fractional stock', () => {
  it(`${ITERATIONS} random requests`, () => {
    const rng = createRng(FUZZ_SEED);
    for (let i = 0; i < ITERATIONS; i++) {
      const stock = rng.int(0, 1000);
      const req = {
        itemId: rng.pick(['item-1', '', ' ', rng.string(), null, 7]),
        type: rng.pick([...TYPES, ...TYPES, 'restock', 'TRANSFER', '', null]),
        quantity: rng.bool() ? rng.int(-5, 1100) : rng.pick(INTERESTING_VALUES),
        performedBy: rng.pick(['usr-sai', '', '  ', rng.string(), undefined]),
      } as unknown as TransactionRequest;

      let error: string | null;
      assert.doesNotThrow(() => (error = validateTransaction(req, stock)), JSON.stringify(req));
      assert.ok(error! === null || (typeof error! === 'string' && error!.length > 0));
      if (error! !== null) continue;

      const after = applyTransaction(req.type, stock, req.quantity);
      const context = `${req.type} ${req.quantity} on ${stock} -> ${after}`;
      assert.ok(Number.isInteger(after) && after >= 0, context);
      if (req.type === 'RESTOCK') assert.ok(after > stock, context);
      if (req.type === 'ISSUE' || req.type === 'SCRAP') assert.ok(after < stock, context);
    }
  });
});

describe('fuzz: ledger replay keeps the chain consistent', () => {
  it(`${ITERATIONS} random ledgers`, () => {
    const rng = createRng(FUZZ_SEED + 1);
    for (let i = 0; i < ITERATIONS; i++) {
      const opening = rng.int(0, 200);
      const entries = Array.from({ length: rng.int(0, 12) }, (_, k) => ({
        id: `t${k}`,
        type: rng.pick(TYPES) as TransactionType,
        quantity: rng.int(0, 80),
      }));
      const result = replayLedger(opening, entries);
      const ctx = JSON.stringify({ opening, entries });

      // every replayed entry continues from the previous balance and never goes negative
      let expected = opening;
      for (const [k, e] of result.entries.entries()) {
        assert.equal(e.id, entries[k].id, ctx);
        assert.equal(e.balanceBefore, expected, ctx);
        assert.equal(e.balanceAfter, applyTransaction(entries[k].type, expected, entries[k].quantity), ctx);
        assert.ok(e.balanceAfter >= 0, ctx);
        expected = e.balanceAfter;
      }
      assert.equal(result.finalBalance, expected, ctx);

      if (result.error === null) {
        assert.equal(result.entries.length, entries.length, ctx);
      } else {
        // it stopped exactly at an ISSUE/SCRAP that exceeded the running balance
        const failing = entries[result.entries.length];
        assert.ok(failing && (failing.type === 'ISSUE' || failing.type === 'SCRAP'), ctx);
        assert.ok(failing.quantity > result.finalBalance, ctx);
        assert.ok(result.error.includes(failing.id), ctx);
      }
    }
  });
});

describe('fuzz: alert computation', () => {
  it(`${ITERATIONS / 10} random inventories`, () => {
    const rng = createRng(FUZZ_SEED + 2);
    for (let i = 0; i < ITERATIONS / 10; i++) {
      const items = Array.from({ length: rng.int(0, 40) }, (_, k) => ({
        id: `i${k}`,
        name: rng.string(10),
        sku: `S${k}`,
        currentStock: rng.int(0, 60),
        minThreshold: rng.int(0, 50),
        unit: 'u',
        unitCost: 1,
        moduleId: rng.pick(['m1', 'm2', 'm3']),
      }));
      const moduleId = rng.bool() ? undefined : rng.pick(['m1', 'm2', 'm3', 'm4']);
      const alerts = computeAlerts(items, moduleId);
      const scoped = moduleId ? items.filter((it) => it.moduleId === moduleId) : items;

      assert.equal(alerts.length, scoped.filter((it) => it.currentStock <= it.minThreshold).length);
      for (const a of alerts) {
        assert.equal(a.severity, getAlertSeverity(a.currentStock, a.minThreshold));
        assert.ok(a.currentStock <= a.minThreshold);
      }
      for (let k = 1; k < alerts.length; k++) {
        const [p, c] = [alerts[k - 1], alerts[k]];
        assert.ok(p.severity === c.severity ? p.currentStock <= c.currentStock : p.severity === 'CRITICAL');
      }
    }
  });

  it('status and severity agree on random (including negative) pairs', () => {
    const rng = createRng(FUZZ_SEED + 3);
    const map = { critical: 'CRITICAL', 'low-stock': 'WARNING', 'in-stock': null } as const;
    for (let i = 0; i < ITERATIONS; i++) {
      const stock = rng.int(-100, 100_000);
      const threshold = rng.int(0, 100_000);
      assert.equal(map[computeStockStatus(stock, threshold)], getAlertSeverity(stock, threshold));
    }
  });
});

describe('fuzz: identity parsing never crashes on hostile input', () => {
  it(`extractUserFromHeaders on ${ITERATIONS} random header sets and bearer tokens`, () => {
    const rng = createRng(FUZZ_SEED + 4);
    for (let i = 0; i < ITERATIONS; i++) {
      const claims = rng.pick<unknown>([
        { sub: rng.string(8) }, { id: 5 }, { userId: '' }, null, [], 'x', rng.string(30), { email: rng.string() },
      ]);
      const payload = Buffer.from(typeof claims === 'string' ? claims : JSON.stringify(claims)).toString('base64');
      const headers: Record<string, string | undefined> = {
        'x-user-id': rng.bool() ? rng.string(12) : undefined,
        'x-user-email': rng.bool() ? `${rng.string(6)}@iitgn.ac.in` : undefined,
        authorization: rng.pick([
          undefined, `Bearer ${rng.string(40)}`, `Bearer a.${payload}.b`, `Bearer ${payload}`, 'Bearer ', `Basic ${payload}`,
        ]),
      };
      let user: ReturnType<typeof extractUserFromHeaders> = null;
      assert.doesNotThrow(() => (user = extractUserFromHeaders(headers)), JSON.stringify(headers));
      if (user) {
        assert.ok((user as any).id, 'any identity has an id');
        assert.equal(typeof (user as any).role, 'string');
      }
    }
  });

  it(`getActorId always resolves to a real team member (${ITERATIONS / 5} random requests)`, () => {
    const rng = createRng(FUZZ_SEED + 5);
    const headerSafe = 'abcXYZ019 -_./%;=';
    for (let i = 0; i < ITERATIONS / 5; i++) {
      const headers: Record<string, string> = {};
      if (rng.bool()) headers['x-user-id'] = rng.pick(['usr-sai', 'USR-SAI', rng.string(10, headerSafe)]);
      if (rng.bool()) headers.cookie = `${rng.string(5, headerSafe)}; sr-acting-user=${rng.pick(['usr-anvit', '%E0%A4', rng.string(8, headerSafe)])}`;
      let actor = '';
      assert.doesNotThrow(() => (actor = getActorId(new NextRequest('http://x/', { headers }))), JSON.stringify(headers));
      assert.ok(findUser(actor), `${JSON.stringify(headers)} -> ${actor}`);
    }
  });
});

describe('fuzz: hierarchy helpers terminate on arbitrary (even cyclic) graphs', () => {
  it(`${ITERATIONS / 5} random department graphs`, () => {
    const rng = createRng(FUZZ_SEED + 6);
    for (let i = 0; i < ITERATIONS / 5; i++) {
      const n = rng.int(1, 15);
      const departments = Array.from({ length: n }, (_, k) => ({
        id: `d${k}`,
        name: `D${k}`,
        parentId: rng.bool() ? null : `d${rng.int(0, n)}`, // may self-reference, cycle, or dangle
      }));
      const parentMap = Object.fromEntries(departments.map((d) => [d.id, d.parentId]));
      const target = `d${rng.int(0, n - 1)}`;
      const ancestors = getAncestorIds(target, parentMap);
      assert.ok(ancestors.length <= n);
      assert.ok(getDescendantIds(target, departments).has(target));
      assert.ok(departmentPath(target, departments).split(' > ').length <= n);
      assert.doesNotThrow(() => buildDepartmentTree(departments));
    }
  });
});

describe('fuzz: calendar date arithmetic', () => {
  it('addDays(addDays(d, n), -n) == d for random dates and offsets', () => {
    const rng = createRng(FUZZ_SEED + 7);
    for (let i = 0; i < ITERATIONS; i++) {
      const key = toDateKey(new Date(rng.int(1990, 2060), rng.int(0, 11), rng.int(1, 28)));
      const n = rng.int(-3000, 3000);
      assert.equal(addDays(addDays(key, n), -n), key, `${key} ${n}`);
      assert.equal(toDateKey(parseDateKey(key)), key);
    }
  });
});
