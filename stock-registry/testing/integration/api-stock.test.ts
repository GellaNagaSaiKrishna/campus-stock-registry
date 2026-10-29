/**
 * Integration tests — stock, ledger, alert and module API routes
 * (route handler -> lib -> MySQL), invoked exactly as Next.js invokes them.
 *
 *   /api/stock                      GET, POST
 *   /api/stock/[itemId]             GET, PATCH, DELETE
 *   /api/stock/[itemId]/transactions GET, POST
 *   /api/transactions/[id]          PATCH, DELETE
 *   /api/alerts                     GET
 *   /api/modules                    GET, POST
 */
import { SKIP_REASON, setupTestDatabase, teardownTestDatabase, sql } from '../support/test-db';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { call, as } from '../support/http';
import * as stockRoute from '../../src/app/api/stock/route';
import * as stockItemRoute from '../../src/app/api/stock/[itemId]/route';
import * as itemTxRoute from '../../src/app/api/stock/[itemId]/transactions/route';
import * as txRoute from '../../src/app/api/transactions/[transactionId]/route';
import * as alertsRoute from '../../src/app/api/alerts/route';
import * as modulesRoute from '../../src/app/api/modules/route';

const stockOf = async (id: string) => Number((await sql('SELECT current_stock AS s FROM stock_items WHERE id = ?', [id]))[0].s);
const auditFor = (id: string) => sql('SELECT action, performed_by AS by_, details FROM audit_logs WHERE entity_id = ? ORDER BY created_at DESC, id DESC', [id]);

describe('stock & ledger API', { skip: SKIP_REASON }, () => {
  before(() => setupTestDatabase());
  after(() => teardownTestDatabase());

  describe('GET /api/stock', () => {
    it('lists active consumables alphabetically with their department', async () => {
      const res = await call(stockRoute.GET, 'GET', '/api/stock');
      assert.equal(res.status, 200);
      assert.equal(res.body.length, 8);
      const names = res.body.map((i: any) => i.name);
      assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)));
      const cement = res.body.find((i: any) => i.id === 'item-cement');
      assert.deepEqual(
        { stock: cement.currentStock, min: cement.minThreshold, dept: cement.departmentName },
        { stock: 120, min: 40, dept: 'Masonry' }
      );
    });

    it('filters by module', async () => {
      const res = await call(stockRoute.GET, 'GET', '/api/stock', { query: { moduleId: 'mod-masonry' } });
      assert.deepEqual(res.body.map((i: any) => i.id).sort(), ['item-bricks', 'item-cement']);
    });

    it('lowStockOnly returns items at or below threshold', async () => {
      const res = await call(stockRoute.GET, 'GET', '/api/stock', { query: { lowStockOnly: 'true' } });
      assert.deepEqual(res.body.map((i: any) => i.id).sort(), ['item-led-tube', 'item-paint-white', 'item-teak-plywood']);
    });
  });

  describe('GET /api/alerts', () => {
    it('returns low-stock alerts, lowest stock first', async () => {
      const res = await call(alertsRoute.GET, 'GET', '/api/alerts');
      assert.equal(res.status, 200);
      assert.deepEqual(
        res.body.map((a: any) => [a.itemId, a.severity, a.currentStock]),
        [['item-teak-plywood', 'WARNING', 4], ['item-paint-white', 'WARNING', 8], ['item-led-tube', 'WARNING', 12]]
      );
      assert.equal(res.body[0].reorderQty, 20);
    });

    it('filters by module', async () => {
      const res = await call(alertsRoute.GET, 'GET', '/api/alerts', { query: { moduleId: 'mod-painting' } });
      assert.deepEqual(res.body.map((a: any) => a.itemId), ['item-paint-white']);
    });
  });

  describe('POST /api/stock', () => {
    const valid = { name: 'Handwash 5L Can', sku: 'SAN-001', unit: 'Cans', department: 'Housekeeping', currentStock: 12, minThreshold: 5, reorderQty: 10, performedBy: 'GN Sai Krishna' };

    it('creates an item (201), resolving a new department, and audits it', async () => {
      const res = await call(stockRoute.POST, 'POST', '/api/stock', { body: valid });
      assert.equal(res.status, 201);
      assert.match(res.body.id, /^item-\d+$/);
      assert.equal(res.body.departmentName, 'Housekeeping');
      assert.equal(res.body.currentStock, 12);
      const [audit] = await auditFor(res.body.id);
      assert.equal(audit.action, 'STOCK_CREATED');
      assert.equal(audit.by_, 'GN Sai Krishna');
    });

    it('defaults: stock 0, threshold 0, reorder 1, department General', async () => {
      const res = await call(stockRoute.POST, 'POST', '/api/stock', { body: { name: 'Gloves', sku: 'GLV-1', unit: 'Pairs' } });
      assert.equal(res.status, 201);
      assert.deepEqual([res.body.currentStock, res.body.minThreshold, res.body.reorderQty, res.body.departmentName], [0, 0, 1, 'General']);
    });

    it('trims text fields', async () => {
      const res = await call(stockRoute.POST, 'POST', '/api/stock', { body: { ...valid, sku: '  TRIM-1 ', name: '  Spaced  ' } });
      assert.deepEqual([res.body.sku, res.body.name], ['TRIM-1', 'Spaced']);
    });

    it('duplicate SKU -> 409', async () => {
      const res = await call(stockRoute.POST, 'POST', '/api/stock', { body: { ...valid, sku: 'CIV-MAS-001' } });
      assert.equal(res.status, 409);
    });

    const invalid: [string, Record<string, unknown>, RegExp][] = [
      ['missing name', { name: undefined }, /name/],
      ['blank sku', { sku: '   ' }, /sku/],
      ['numeric unit', { unit: 5 }, /unit/],
      ['negative stock', { currentStock: -1 }, /currentStock/],
      ['fractional stock', { currentStock: 2.5 }, /currentStock/],
      ['stock as string', { currentStock: '10' }, /currentStock/],
      ['negative threshold', { minThreshold: -1 }, /minThreshold/],
      ['zero reorder quantity', { reorderQty: 0 }, /reorderQty/],
    ];
    for (const [name, patch, message] of invalid) {
      it(`${name} -> 400`, async () => {
        const res = await call(stockRoute.POST, 'POST', '/api/stock', { body: { ...valid, sku: `X-${name}`, ...patch } });
        assert.equal(res.status, 400);
        assert.match(res.body.error, message);
      });
    }
  });

  describe('/api/stock/[itemId]', () => {
    it('GET returns one item', async () => {
      const res = await call(stockItemRoute.GET, 'GET', '/api/stock/item-tiles', { params: { itemId: 'item-tiles' } });
      assert.equal(res.status, 200);
      assert.equal(res.body.sku, 'CIV-FLR-001');
      assert.equal(res.body.unitCost, '920.00');
    });

    it('GET unknown item -> 404', async () => {
      const res = await call(stockItemRoute.GET, 'GET', '/api/stock/nope', { params: { itemId: 'nope' } });
      assert.equal(res.status, 404);
    });

    it('PATCH updates the given fields and audits which ones changed', async () => {
      const res = await call(stockItemRoute.PATCH, 'PATCH', '/api/stock/item-tiles', {
        params: { itemId: 'item-tiles' },
        body: { minThreshold: 25, reorderQty: 50, unitCost: 999.5, performedBy: 'Anvit Agarwal' },
      });
      assert.equal(res.status, 200);
      assert.deepEqual([res.body.minThreshold, res.body.reorderQty, res.body.unitCost], [25, 50, '999.50']);
      const [audit] = await auditFor('item-tiles');
      assert.equal(audit.action, 'STOCK_UPDATED');
      assert.equal(audit.details, 'Updated attributes: minThreshold, reorderQty, unitCost');
    });

    it('PATCH can move an item to another department by name', async () => {
      const res = await call(stockItemRoute.PATCH, 'PATCH', '/api/stock/item-tiles', { params: { itemId: 'item-tiles' }, body: { department: 'Masonry' } });
      assert.equal(res.body.moduleId, 'mod-masonry');
    });

    for (const [name, body] of [
      ['empty body', {}],
      ['negative threshold', { minThreshold: -1 }],
      ['zero reorder quantity', { reorderQty: 0 }],
      ['negative unit cost', { unitCost: -0.01 }],
      ['blank name', { name: ' ' }],
    ] as const) {
      it(`PATCH with ${name} -> 400`, async () => {
        const res = await call(stockItemRoute.PATCH, 'PATCH', '/api/stock/item-tiles', { params: { itemId: 'item-tiles' }, body });
        assert.equal(res.status, 400);
      });
    }

    it('PATCH malformed JSON -> 400', async () => {
      const res = await call(stockItemRoute.PATCH, 'PATCH', '/api/stock/item-tiles', { params: { itemId: 'item-tiles' }, rawBody: '{bad' });
      assert.equal(res.status, 400);
    });

    it('PATCH to a SKU that already exists -> 409', async () => {
      const res = await call(stockItemRoute.PATCH, 'PATCH', '/api/stock/item-tiles', { params: { itemId: 'item-tiles' }, body: { sku: 'CIV-MAS-002' } });
      assert.equal(res.status, 409);
    });

    it('PATCH unknown item -> 404', async () => {
      const res = await call(stockItemRoute.PATCH, 'PATCH', '/api/stock/ghost', { params: { itemId: 'ghost' }, body: { minThreshold: 1 } });
      assert.equal(res.status, 404);
    });
  });

  describe('POST /api/stock/[itemId]/transactions', () => {
    const post = (itemId: string, body: unknown, headers?: Record<string, string>) =>
      call(itemTxRoute.POST, 'POST', `/api/stock/${itemId}/transactions`, { params: { itemId }, body, headers });

    it('RESTOCK increases stock, snapshots balances, and audits', async () => {
      const res = await post('item-wire-copper', { type: 'RESTOCK', quantity: 5, referenceId: 'PO-77', notes: 'monthly' }, as('usr-sai'));
      assert.equal(res.status, 201);
      assert.deepEqual([res.body.balanceBefore, res.body.balanceAfter, res.body.performedBy], [45, 50, 'usr-sai']);
      assert.equal(await stockOf('item-wire-copper'), 50);
      const [audit] = await auditFor('item-wire-copper');
      assert.equal(audit.action, 'STOCK_RESTOCK');
      assert.match(audit.details, /RESTOCK of 5 units \(balance: 45 -> 50\)\. Note: monthly\. Ref: PO-77/);
    });

    it('ISSUE of exactly the stock on hand empties it and raises a CRITICAL alert', async () => {
      const res = await post('item-paint-white', { type: 'ISSUE', quantity: 8, performedBy: 'Store' });
      assert.equal(res.status, 201);
      assert.equal(await stockOf('item-paint-white'), 0);
      const alerts = await call(alertsRoute.GET, 'GET', '/api/alerts');
      const paint = alerts.body.find((a: any) => a.itemId === 'item-paint-white');
      assert.equal(paint.severity, 'CRITICAL');
      const firstWarning = alerts.body.findIndex((a: any) => a.severity === 'WARNING');
      assert.ok(alerts.body.indexOf(paint) < firstWarning, 'critical alerts come before warnings');
    });

    it('ISSUE beyond stock -> 422 and nothing is written', async () => {
      const before = await sql("SELECT COUNT(*) AS n FROM stock_transactions WHERE item_id = 'item-bricks'");
      const res = await post('item-bricks', { type: 'ISSUE', quantity: 16 });
      assert.equal(res.status, 422);
      assert.match(res.body.error, /requested 16, available 15/);
      assert.equal(await stockOf('item-bricks'), 15);
      assert.deepEqual(await sql("SELECT COUNT(*) AS n FROM stock_transactions WHERE item_id = 'item-bricks'"), before);
    });

    it('ADJUST sets the counted balance', async () => {
      const res = await post('item-cpvc-pipe', { type: 'ADJUST', quantity: 33 });
      assert.equal(res.status, 201);
      assert.equal(await stockOf('item-cpvc-pipe'), 33);
    });

    it('SCRAP decreases stock and is audited as STOCK_SCRAP', async () => {
      await post('item-cpvc-pipe', { type: 'SCRAP', quantity: 3 });
      assert.equal(await stockOf('item-cpvc-pipe'), 30);
      assert.equal((await auditFor('item-cpvc-pipe'))[0].action, 'STOCK_SCRAP');
    });

    it('performedBy defaults to the acting user', async () => {
      const res = await post('item-cpvc-pipe', { type: 'RESTOCK', quantity: 1 }, as('usr-eshaan'));
      assert.equal(res.body.performedBy, 'usr-eshaan');
    });

    it('unknown item -> 404', async () => {
      assert.equal((await post('ghost', { type: 'RESTOCK', quantity: 1 })).status, 404);
    });

    it('invalid type / quantity -> 400', async () => {
      assert.equal((await post('item-cpvc-pipe', { type: 'BORROW', quantity: 1 })).status, 400);
      assert.equal((await post('item-cpvc-pipe', { type: 'RESTOCK', quantity: -2 })).status, 400);
      assert.equal((await post('item-cpvc-pipe', { type: 'RESTOCK', quantity: '2' })).status, 400);
    });

    it('malformed JSON -> 400', async () => {
      const res = await call(itemTxRoute.POST, 'POST', '/api/stock/item-cpvc-pipe/transactions', { params: { itemId: 'item-cpvc-pipe' }, rawBody: 'not json' });
      assert.equal(res.status, 400);
    });

    it('GET history is newest first and has one entry per movement', async () => {
      const res = await call(itemTxRoute.GET, 'GET', '/api/stock/item-cpvc-pipe/transactions', { params: { itemId: 'item-cpvc-pipe' } });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.map((t: any) => t.type), ['RESTOCK', 'SCRAP', 'ADJUST']);
      assert.deepEqual(res.body.map((t: any) => t.balanceAfter), [31, 30, 33]);
    });

    it('concurrent ISSUEs never oversell (row lock)', async () => {
      // 10 parallel requests for 4 units each against 33 on hand: at most 8 may succeed
      await post('item-tiles', { type: 'ADJUST', quantity: 33 });
      const results = await Promise.all(Array.from({ length: 10 }, () => post('item-tiles', { type: 'ISSUE', quantity: 4 })));
      const ok = results.filter((r) => r.status === 201).length;
      assert.equal(ok, 8);
      assert.ok(results.every((r) => r.status === 201 || r.status === 422));
      assert.equal(await stockOf('item-tiles'), 1);
    });
  });

  describe('/api/transactions/[transactionId]', () => {
    let txnId: string;
    before(async () => {
      const res = await call(itemTxRoute.POST, 'POST', '/api/stock/item-led-tube/transactions', {
        params: { itemId: 'item-led-tube' },
        body: { type: 'RESTOCK', quantity: 20 },
      });
      txnId = res.body.id;
    });

    it('PATCH quantity rebalances stock on hand', async () => {
      const res = await call(txRoute.PATCH, 'PATCH', `/api/transactions/${txnId}`, {
        params: { transactionId: txnId },
        body: { quantity: 30 },
        headers: as('usr-anvit'),
      });
      assert.equal(res.status, 200);
      assert.equal(res.body.quantity, 30);
      assert.equal(await stockOf('item-led-tube'), 42);
      assert.equal((await auditFor(txnId))[0].by_, 'Anvit Agarwal', 'actor id is shown as a display name');
    });

    for (const [name, body] of [
      ['no editable field', { performedBy: 'x' }],
      ['negative quantity', { quantity: -1 }],
      ['fractional quantity', { quantity: 1.5 }],
      ['numeric notes', { notes: 5 }],
    ] as const) {
      it(`PATCH with ${name} -> 400`, async () => {
        const res = await call(txRoute.PATCH, 'PATCH', `/api/transactions/${txnId}`, { params: { transactionId: txnId }, body });
        assert.equal(res.status, 400);
      });
    }

    it('PATCH unknown entry -> 404', async () => {
      const res = await call(txRoute.PATCH, 'PATCH', '/api/transactions/txn-x', { params: { transactionId: 'txn-x' }, body: { notes: 'a' } });
      assert.equal(res.status, 404);
    });

    it('DELETE moves the entry to the bin and reports the new stock', async () => {
      const res = await call(txRoute.DELETE, 'DELETE', `/api/transactions/${txnId}`, { params: { transactionId: txnId } });
      assert.equal(res.status, 200);
      assert.equal(res.body.currentStock, 12);
      assert.equal(await stockOf('item-led-tube'), 12);
    });

    it('DELETE again -> 409', async () => {
      const res = await call(txRoute.DELETE, 'DELETE', `/api/transactions/${txnId}`, { params: { transactionId: txnId } });
      assert.equal(res.status, 409);
    });
  });

  describe('DELETE /api/stock/[itemId] (soft delete)', () => {
    it('moves the item to the Recycle Bin and hides it from the inventory', async () => {
      const res = await call(stockItemRoute.DELETE, 'DELETE', '/api/stock/item-teak-plywood', {
        params: { itemId: 'item-teak-plywood' },
        query: { performedBy: 'Divyansh Sharma' },
      });
      assert.equal(res.status, 200);
      const get = await call(stockItemRoute.GET, 'GET', '/api/stock/item-teak-plywood', { params: { itemId: 'item-teak-plywood' } });
      assert.equal(get.status, 404);
      const list = await call(stockRoute.GET, 'GET', '/api/stock');
      assert.ok(!list.body.some((i: any) => i.id === 'item-teak-plywood'));
      const alerts = await call(alertsRoute.GET, 'GET', '/api/alerts');
      assert.ok(!alerts.body.some((a: any) => a.itemId === 'item-teak-plywood'), 'recycled items raise no alerts');
    });

    it('a recycled item accepts no new transactions (404)', async () => {
      const res = await call(itemTxRoute.POST, 'POST', '/api/stock/item-teak-plywood/transactions', {
        params: { itemId: 'item-teak-plywood' },
        body: { type: 'RESTOCK', quantity: 1 },
      });
      assert.equal(res.status, 404);
    });
  });

  describe('/api/modules', () => {
    it('GET lists every module with its parent', async () => {
      const res = await call(modulesRoute.GET, 'GET', '/api/modules');
      assert.equal(res.status, 200);
      const wiring = res.body.find((m: any) => m.id === 'mod-wiring');
      assert.deepEqual([wiring.parentId, wiring.areaCode], ['mod-electrical', 'ELEC-WIRING']);
    });

    it('POST creates a sub-module with an upper-cased area code', async () => {
      const res = await call(modulesRoute.POST, 'POST', '/api/modules', {
        body: { name: 'Roofing', parentId: 'mod-civil', areaCode: 'civil-roof', description: '  Sheets & gutters ' },
      });
      assert.equal(res.status, 201);
      assert.deepEqual([res.body.parentId, res.body.areaCode, res.body.description], ['mod-civil', 'CIVIL-ROOF', 'Sheets & gutters']);
    });

    for (const [name, body, status] of [
      ['missing name', { areaCode: 'X' }, 400],
      ['missing area code', { name: 'X' }, 400],
      ['blank parent id', { name: 'X', areaCode: 'X', parentId: ' ' }, 400],
      ['unknown parent', { name: 'X', areaCode: 'X', parentId: 'mod-nope' }, 404],
    ] as const) {
      it(`POST with ${name} -> ${status}`, async () => {
        assert.equal((await call(modulesRoute.POST, 'POST', '/api/modules', { body })).status, status);
      });
    }

    it('POST malformed JSON -> 400', async () => {
      assert.equal((await call(modulesRoute.POST, 'POST', '/api/modules', { rawBody: '{' })).status, 400);
    });
  });
});
