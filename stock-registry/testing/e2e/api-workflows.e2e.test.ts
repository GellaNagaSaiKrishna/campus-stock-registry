/**
 * End-to-end (system) tests — complete user workflows over real HTTP.
 *
 * The runner starts the actual Next.js app (`next dev`) backed by a seeded
 * MySQL database and exports E2E_BASE_URL. These tests are black-box: they
 * only use the public HTTP API, the way the browser UI or the SuperApp would.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.E2E_BASE_URL;
const SKIP = BASE ? false : 'E2E_BASE_URL not set (run via testing/run-tests.mjs e2e)';

async function api(method: string, path: string, body?: unknown, headers: Record<string, string> = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: { ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: typeof body === 'string' ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json: any = text;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // HTML or empty body
  }
  return { status: res.status, body: json, headers: res.headers };
}

const user = (id: string) => ({ 'x-user-id': id });

describe('E2E: consumable lifecycle with low-stock alerts', { skip: SKIP }, () => {
  const sku = `E2E-SAN-${Date.now()}`;
  let itemId: string;
  let issueId: string;

  it('a storekeeper registers a new consumable', async () => {
    const res = await api('POST', '/api/stock', {
      name: 'E2E Hand Sanitiser 5L', sku, unit: 'Cans', department: 'Housekeeping',
      currentStock: 0, minThreshold: 10, reorderQty: 20, performedBy: 'GN Sai Krishna',
    });
    assert.equal(res.status, 201);
    itemId = res.body.id;
  });

  it('a new item with no stock immediately shows a CRITICAL alert', async () => {
    const alerts = await api('GET', '/api/alerts');
    assert.equal(alerts.body.find((a: any) => a.itemId === itemId)?.severity, 'CRITICAL');
  });

  it('restocking above the threshold clears the alert', async () => {
    const res = await api('POST', `/api/stock/${itemId}/transactions`, { type: 'RESTOCK', quantity: 25, referenceId: 'PO-E2E-1' }, user('usr-sai'));
    assert.deepEqual([res.status, res.body.balanceAfter], [201, 25]);
    assert.ok(!(await api('GET', '/api/alerts')).body.some((a: any) => a.itemId === itemId));
  });

  it('issuing down to the threshold raises a WARNING (boundary: stock == threshold)', async () => {
    const res = await api('POST', `/api/stock/${itemId}/transactions`, { type: 'ISSUE', quantity: 15, referenceId: 'WO-E2E-1' }, user('usr-anvit'));
    issueId = res.body.id;
    assert.equal(res.body.balanceAfter, 10);
    const alert = (await api('GET', '/api/alerts')).body.find((a: any) => a.itemId === itemId);
    assert.equal(alert?.severity, 'WARNING');
    const low = await api('GET', '/api/stock?lowStockOnly=true');
    assert.ok(low.body.some((i: any) => i.id === itemId));
  });

  it('over-issuing is refused with 422 and does not change stock', async () => {
    const res = await api('POST', `/api/stock/${itemId}/transactions`, { type: 'ISSUE', quantity: 11 });
    assert.equal(res.status, 422);
    assert.equal((await api('GET', `/api/stock/${itemId}`)).body.currentStock, 10);
  });

  it('correcting the issued quantity rebalances stock and clears the alert', async () => {
    const res = await api('PATCH', `/api/transactions/${issueId}`, { quantity: 5, notes: 'Only 5 cans were actually taken' }, user('usr-divyansh'));
    assert.equal(res.status, 200);
    assert.equal((await api('GET', `/api/stock/${itemId}`)).body.currentStock, 20);
    assert.ok(!(await api('GET', '/api/alerts')).body.some((a: any) => a.itemId === itemId));
  });

  it('the ledger shows every movement, newest first', async () => {
    const history = await api('GET', `/api/stock/${itemId}/transactions`);
    assert.deepEqual(history.body.map((t: any) => [t.type, t.quantity, t.balanceAfter]), [['ISSUE', 5, 20], ['RESTOCK', 25, 25]]);
  });

  it('deleting moves the item to the Recycle Bin; restoring brings it back', async () => {
    assert.equal((await api('DELETE', `/api/stock/${itemId}?performedBy=Divyansh%20Sharma`)).status, 200);
    assert.equal((await api('GET', `/api/stock/${itemId}`)).status, 404);
    assert.ok((await api('GET', '/api/recycle-bin')).body.some((i: any) => i.id === itemId));
    assert.equal((await api('POST', `/api/recycle-bin/${itemId}`, { performedBy: 'Divyansh Sharma' })).status, 200);
    assert.equal((await api('GET', `/api/stock/${itemId}`)).body.currentStock, 20);
  });

  it('the audit log tells the whole story in order', async () => {
    const logs = await api('GET', `/api/audit?entityId=${itemId}`);
    assert.deepEqual(logs.body.map((l: any) => l.action).reverse(), [
      'STOCK_CREATED', 'STOCK_RESTOCK', 'STOCK_ISSUE', 'STOCK_RECYCLED', 'STOCK_RESTORED',
    ]);
    const edit = await api('GET', `/api/audit?entityId=${issueId}`);
    assert.equal(edit.body[0].action, 'TRANSACTION_UPDATED');
    assert.equal(edit.body[0].performedBy, 'Divyansh Sharma');
  });
});

describe('E2E: asset servicing shows up on the calendar feed', { skip: SKIP }, () => {
  let assetId: string;

  it('register an asset, schedule its service, and see it in the asset list', async () => {
    const created = await api('POST', '/api/assets', {
      name: 'E2E Diesel Generator', assetTag: `AST-E2E-${Date.now()}`, serialNumber: `SN-E2E-${Date.now()}`, department: 'Electrical',
    }, user('usr-eshaan'));
    assert.equal(created.status, 201);
    assetId = created.body.id;
    assert.equal((await api('PUT', `/api/assets/${assetId}/schedule`, { nextMaintenanceDate: '2026-11-20' }, user('usr-eshaan'))).status, 200);
    const listed = (await api('GET', '/api/assets')).body.find((a: any) => a.id === assetId);
    assert.equal(listed.nextMaintenanceDate, '2026-11-20');
  });

  it('logging the completed service records history and books the next one', async () => {
    const res = await api('POST', `/api/assets/${assetId}/maintenance`, { completedAt: '2026-11-20', notes: 'Oil change', nextMaintenanceDate: '2027-02-20' }, user('usr-eshaan'));
    assert.equal(res.status, 201);
    const completed = await api('GET', '/api/maintenance?from=2026-11-20&to=2026-11-20');
    assert.ok(completed.body.some((r: any) => r.assetId === assetId && r.assetName === 'E2E Diesel Generator'));
    assert.equal((await api('GET', `/api/assets/${assetId}`)).body.nextMaintenanceDate, '2027-02-20');
  });

  it('sending the asset for repair is audited as a status change', async () => {
    await api('PATCH', `/api/assets/${assetId}`, { status: 'IN_REPAIR', performedBy: 'Eshaan Jaiswal' });
    const actions = (await api('GET', `/api/audit?entityId=${assetId}`)).body.map((l: any) => l.action).reverse();
    assert.deepEqual(actions, ['ASSET_CREATED', 'ASSET_SERVICE_SCHEDULED', 'ASSET_MAINTENANCE_LOGGED', 'ASSET_STATUS_CHANGED']);
  });
});

describe('E2E: multi-user notes with cookie-based identity', { skip: SKIP }, () => {
  let noteId: string;

  it('switching user via /api/me sets the session cookie', async () => {
    const res = await api('GET', '/api/me', undefined, user('usr-anvit'));
    assert.equal(res.body.user.name, 'Anvit Agarwal');
    assert.match(res.headers.get('set-cookie') ?? '', /sr-acting-user=usr-anvit/);
  });

  it('a note posted with only the session cookie is attributed to that user', async () => {
    const res = await api('POST', '/api/notes', { entityType: 'STOCK_ITEM', entityId: 'item-bricks', content: 'Pallets are stacked at Gate 2' }, { cookie: 'sr-acting-user=usr-anvit' });
    assert.equal(res.status, 201);
    noteId = res.body.id;
    assert.equal(res.body.authorName, 'Anvit Agarwal');
  });

  it('another user cannot rewrite it but can pin it', async () => {
    assert.equal((await api('PATCH', `/api/notes/${noteId}`, { content: 'hijacked' }, user('usr-sai'))).status, 403);
    assert.equal((await api('PATCH', `/api/notes/${noteId}`, { isPinned: true }, user('usr-sai'))).body.isPinned, true);
  });

  it('the inventory note counter includes the new note', async () => {
    assert.equal((await api('GET', '/api/notes/counts?entityType=STOCK_ITEM')).body['item-bricks'], 1);
  });
});

describe('E2E: calendar event lifecycle', { skip: SKIP }, () => {
  it('create -> complete -> recycle -> restore', async () => {
    const created = await api('POST', '/api/calendar', { title: 'E2E monsoon paint order', targetDate: '2027-05-01', recurrence: 'NONE' }, user('usr-sai'));
    assert.equal(created.status, 201);
    const id = created.body.id;
    assert.equal((await api('PATCH', `/api/calendar/${id}`, { status: 'COMPLETED' }, user('usr-sai'))).body.completedBy, 'GN Sai Krishna');
    assert.equal((await api('DELETE', `/api/calendar/${id}`)).status, 200);
    assert.ok((await api('GET', '/api/recycle-bin?type=events')).body.some((e: any) => e.id === id));
    assert.equal((await api('POST', `/api/recycle-bin/${id}`)).status, 200);
    assert.ok((await api('GET', '/api/calendar')).body.some((e: any) => e.id === id && e.status === 'COMPLETED'));
  });
});

describe('E2E: HTTP-level robustness', { skip: SKIP }, () => {
  it('unknown API route -> 404', async () => assert.equal((await api('GET', '/api/does-not-exist')).status, 404));
  it('unsupported method -> 405', async () => assert.equal((await api('PUT', '/api/stock', {})).status, 405));
  it('malformed JSON -> 400, not a crash', async () => assert.equal((await api('POST', '/api/modules', '{"name":')).status, 400));
  it('every page route renders (HTTP 200, HTML)', async () => {
    for (const path of ['/', '/stock', '/stock/item-cement', '/stock/assets/ast-001', '/audit', '/recycle-bin', '/calendar']) {
      const res = await fetch(BASE + path);
      assert.equal(res.status, 200, path);
      assert.match(res.headers.get('content-type') ?? '', /text\/html/, path);
      assert.match(await res.text(), /<title>Stock Registry \| Campus IMS<\/title>/, path);
    }
  });
});
