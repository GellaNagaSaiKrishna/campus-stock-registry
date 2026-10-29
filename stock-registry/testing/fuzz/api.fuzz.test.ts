/**
 * Fuzz tests — mutation-based fuzzing of the HTTP API (route handlers + MySQL).
 *
 * For each endpoint a valid "seed" request is mutated many times using the
 * heuristics from the lecture: replace a field with an interesting value
 * (INT_MAX, -1, 0, '', huge strings, null, wrong types...), drop a field, add
 * an unexpected field, replace the whole body, or flip bytes in the raw JSON.
 *
 * Oracle: bad input must be answered with a 4xx. A thrown exception or a 5xx
 * means the handler did not validate its input (a robustness defect). After
 * fuzzing, the database must still satisfy the ledger invariants.
 */
import { SKIP_REASON, setupTestDatabase, teardownTestDatabase, sql } from '../support/test-db';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { call } from '../support/http';
import { createRng, FUZZ_SEED, INTERESTING_VALUES } from '../support/random';
import { applyTransaction } from '../../src/lib/transactions';
import * as stockRoute from '../../src/app/api/stock/route';
import * as stockItemRoute from '../../src/app/api/stock/[itemId]/route';
import * as itemTxRoute from '../../src/app/api/stock/[itemId]/transactions/route';
import * as txRoute from '../../src/app/api/transactions/[transactionId]/route';
import * as assetsRoute from '../../src/app/api/assets/route';
import * as scheduleRoute from '../../src/app/api/assets/[assetId]/schedule/route';
import * as assetMaintRoute from '../../src/app/api/assets/[assetId]/maintenance/route';
import * as notesRoute from '../../src/app/api/notes/route';
import * as modulesRoute from '../../src/app/api/modules/route';
import * as auditRoute from '../../src/app/api/audit/route';
import * as calendarRoute from '../../src/app/api/calendar/route';
import * as calendarEventRoute from '../../src/app/api/calendar/[eventId]/route';

const PER_ENDPOINT = Number(process.env.FUZZ_API_ITERATIONS ?? 120);

// Route handlers log their own 500s; keep the fuzz output readable.
const realError = console.error;
console.error = () => {};
const realWarn = console.warn;
console.warn = () => {};

interface Target {
  name: string;
  handler: (...args: any[]) => any;
  method: string;
  path: string;
  params?: Record<string, string>;
  seed: () => Record<string, unknown>;
}

let calendarEventId = '';

const TARGETS: Target[] = [
  { name: 'POST /api/stock', handler: stockRoute.POST, method: 'POST', path: '/api/stock',
    seed: () => ({ name: 'Fuzz Item', sku: `FZ-${Math.random()}`, unit: 'Units', department: 'Civil Engineering', currentStock: 5, minThreshold: 2, reorderQty: 3 }) },
  { name: 'PATCH /api/stock/[itemId]', handler: stockItemRoute.PATCH, method: 'PATCH', path: '/api/stock/item-tiles', params: { itemId: 'item-tiles' },
    seed: () => ({ name: 'Tiles', minThreshold: 20, reorderQty: 40, unitCost: 920 }) },
  { name: 'POST /api/stock/[itemId]/transactions', handler: itemTxRoute.POST, method: 'POST', path: '/api/stock/item-cement/transactions', params: { itemId: 'item-cement' },
    seed: () => ({ type: 'RESTOCK', quantity: 1, referenceId: 'PO-FZ', notes: 'fuzz' }) },
  { name: 'PATCH /api/transactions/[id]', handler: txRoute.PATCH, method: 'PATCH', path: '/api/transactions/X', params: { transactionId: 'txn-001' },
    seed: () => ({ notes: 'fuzzed note', referenceId: 'PO-2026-0891' }) },
  { name: 'POST /api/assets', handler: assetsRoute.POST, method: 'POST', path: '/api/assets',
    seed: () => ({ name: 'Fuzz Pump', assetTag: `T-${Math.random()}`, serialNumber: `S-${Math.random()}`, department: 'Plumbing', status: 'ACTIVE', purchaseDate: '2026-01-01' }) },
  { name: 'PUT /api/assets/[id]/schedule', handler: scheduleRoute.PUT, method: 'PUT', path: '/api/assets/ast-001/schedule', params: { assetId: 'ast-001' },
    seed: () => ({ nextMaintenanceDate: '2027-01-01' }) },
  { name: 'POST /api/assets/[id]/maintenance', handler: assetMaintRoute.POST, method: 'POST', path: '/api/assets/ast-002/maintenance', params: { assetId: 'ast-002' },
    seed: () => ({ completedAt: '2026-10-01', notes: 'fuzz', nextMaintenanceDate: '2027-01-01' }) },
  { name: 'POST /api/notes', handler: notesRoute.POST, method: 'POST', path: '/api/notes',
    seed: () => ({ entityType: 'STOCK_ITEM', entityId: 'item-bricks', content: 'fuzz note' }) },
  { name: 'POST /api/modules', handler: modulesRoute.POST, method: 'POST', path: '/api/modules',
    seed: () => ({ name: 'Fuzz Module', parentId: 'mod-civil', areaCode: 'FZ', description: 'x' }) },
  { name: 'POST /api/audit', handler: auditRoute.POST, method: 'POST', path: '/api/audit',
    seed: () => ({ action: 'FUZZ', entityType: 'SYSTEM', entityId: 'fz', performedBy: 'fuzzer', details: 'x' }) },
  { name: 'POST /api/calendar', handler: calendarRoute.POST, method: 'POST', path: '/api/calendar',
    seed: () => ({ title: 'Fuzz event', targetDate: '2027-01-01', recurrence: 'NONE' }) },
  { name: 'PATCH /api/calendar/[id]', handler: calendarEventRoute.PATCH, method: 'PATCH', path: '/api/calendar/X', params: { eventId: 'set-in-before' },
    seed: () => ({ title: 'Renamed', targetDate: '2027-02-02', recurrence: 'WEEKLY', status: 'SCHEDULED' }) },
];

type Mutation = { describe: string; body?: unknown; rawBody?: string };

function mutate(seed: Record<string, unknown>, rng: ReturnType<typeof createRng>): Mutation {
  const keys = Object.keys(seed);
  switch (rng.int(0, 4)) {
    case 0: {
      const key = rng.pick(keys);
      const value = rng.pick(INTERESTING_VALUES);
      return { describe: `${key} = ${JSON.stringify(value)?.slice(0, 40)}`, body: { ...seed, [key]: value } };
    }
    case 1: {
      const key = rng.pick(keys);
      const { [key]: _dropped, ...rest } = seed;
      return { describe: `drop ${key}`, body: rest };
    }
    case 2:
      return { describe: 'extra field __proto__/constructor', body: { ...seed, constructor: 'x', extra: rng.pick(INTERESTING_VALUES) } };
    case 3: {
      const value = rng.pick<unknown>([null, [], [seed], 'text', 42, true, {}]);
      return { describe: `whole body = ${JSON.stringify(value)?.slice(0, 40)}`, body: value };
    }
    default: {
      const json = JSON.stringify(seed);
      const pos = rng.int(0, json.length - 1);
      const flipped = json.slice(0, pos) + String.fromCharCode(json.charCodeAt(pos) ^ (1 << rng.int(0, 6))) + json.slice(pos + 1);
      return { describe: `byte flip @${pos}: ${flipped.slice(0, 50)}`, rawBody: flipped };
    }
  }
}

describe('fuzz: API handlers reject malformed input with 4xx, never crash', { skip: SKIP_REASON }, () => {
  before(async () => {
    await setupTestDatabase();
    const created = await call(calendarRoute.POST, 'POST', '/api/calendar', { body: { title: 'Fuzz target', targetDate: '2027-01-01' } });
    calendarEventId = created.body.id;
    TARGETS.find((t) => t.name === 'PATCH /api/calendar/[id]')!.params = { eventId: calendarEventId };
  });
  after(async () => {
    console.error = realError;
    console.warn = realWarn;
    await teardownTestDatabase();
  });

  for (const target of TARGETS) {
    it(`${target.name} (${PER_ENDPOINT} mutated requests)`, async () => {
      const rng = createRng(FUZZ_SEED + target.name.length * 7919);
      const failures = new Map<string, string>();
      for (let i = 0; i < PER_ENDPOINT; i++) {
        const m = mutate(target.seed(), rng);
        let outcome: string | null = null;
        try {
          const res = await call(target.handler, target.method, target.path, { params: target.params, body: m.body, rawBody: m.rawBody });
          if (res.status >= 500) outcome = `HTTP ${res.status} ${JSON.stringify(res.body)}`;
        } catch (err) {
          outcome = `unhandled ${(err as Error).name}: ${(err as Error).message.slice(0, 90)}`;
        }
        if (outcome) {
          const key = outcome.replace(/\d{6,}/g, 'N'); // group by failure kind
          if (!failures.has(key)) failures.set(key, m.describe);
        }
      }
      const report = [...failures].map(([outcome, input]) => `  - ${input}  ->  ${outcome}`).join('\n');
      assert.equal(failures.size, 0, `${failures.size} distinct crash/5xx kinds found:\n${report}`);
    });
  }

  it('after fuzzing, every ledger entry is still arithmetically consistent', async () => {
    const rows = await sql('SELECT id, type, quantity, balance_before AS b, balance_after AS a FROM stock_transactions WHERE deleted_at IS NULL');
    for (const r of rows) assert.equal(applyTransaction(r.type, r.b, r.quantity), r.a, r.id);
  });

  it("after fuzzing, each item's stock on hand still equals its latest ledger balance", async () => {
    const rows = await sql(`
      SELECT s.id, s.current_stock AS stock,
        (SELECT t.balance_after FROM stock_transactions t WHERE t.item_id = s.id AND t.deleted_at IS NULL
         ORDER BY t.created_at DESC, t.id DESC LIMIT 1) AS last
      FROM stock_items s HAVING last IS NOT NULL`);
    for (const r of rows) assert.equal(r.stock, r.last, r.id);
  });
});
