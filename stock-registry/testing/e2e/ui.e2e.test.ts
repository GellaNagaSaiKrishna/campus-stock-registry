/**
 * End-to-end (system) tests — the real UI in a real browser.
 *
 * Drives the running app with Playwright (headless Microsoft Edge by default;
 * set E2E_BROWSER_CHANNEL=chrome to use Chrome). Each journey is what a store
 * keeper does on campus: navigate, add an item, record a stock movement, read
 * the audit trail, restore from the recycle bin.
 */
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import type { Browser, Page } from 'playwright-core';

const BASE = process.env.E2E_BASE_URL;
const SKIP = BASE ? false : 'E2E_BASE_URL not set (run via testing/run-tests.mjs e2e)';
const TIMEOUT = 30_000;

async function api(method: string, path: string, body?: unknown) {
  const res = await fetch(BASE + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  return res.status === 204 ? null : res.json();
}

describe('E2E: browser UI journeys', { skip: SKIP }, () => {
  let browser: Browser;
  let page: Page;
  const pageErrors: string[] = [];

  before(async () => {
    browser = await chromium.launch({ channel: process.env.E2E_BROWSER_CHANNEL ?? 'msedge', headless: true });
    page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    page.setDefaultTimeout(TIMEOUT);
    page.on('pageerror', (err) => pageErrors.push(`${page.url()}: ${err.message}`));
  });

  after(async () => {
    await browser?.close();
  });

  it('the dashboard loads with the stock health overview', async () => {
    await page.goto(BASE + '/');
    await page.getByRole('heading', { name: 'Operational Dashboard' }).waitFor();
    await page.getByRole('heading', { name: 'Stock Health' }).waitFor();
    await page.getByRole('img', { name: /Stock health: \d+ good, \d+ low, \d+ critical/ }).waitFor();
  });

  it('the sidebar navigates to Stock & Assets', async () => {
    await page.getByRole('link', { name: 'Stock & Assets' }).first().click();
    await page.waitForURL('**/stock');
    await page.getByRole('heading', { name: 'Stock & Assets' }).waitFor();
  });

  it('the consumables table lists the seeded inventory', async () => {
    const table = page.getByRole('table', { name: 'Consumables inventory' });
    await table.getByText('Portland Pozzolana Cement 50kg Bag').waitFor();
    assert.ok((await table.locator('tbody tr').count()) >= 8);
  });

  it('a user adds a consumable through the form and it appears in the table and the API', async () => {
    const name = `UI Test Handwash ${Date.now()}`;
    await page.getByRole('button', { name: 'Add Consumable' }).click();
    await page.getByPlaceholder('e.g. Handwash 5L Can').fill(name);
    await page.getByPlaceholder('CIV-SAN-001').fill(`UI-${Date.now()}`);
    await page.getByPlaceholder('Bottles, Litres, Cans, Boxes').fill('Cans');
    await page.getByPlaceholder('e.g. Electrical, Civil, Sports, Chemistry Lab').first().fill('Housekeeping');
    await page.getByRole('button', { name: 'Save Consumable' }).click();
    await page.getByRole('table', { name: 'Consumables inventory' }).getByText(name).waitFor();
    const stock = await api('GET', '/api/stock');
    assert.ok(stock.some((i: any) => i.name === name), 'persisted through the API');
  });

  it('the item page shows the ledger with references', async () => {
    await page.goto(BASE + '/stock/item-wire-copper');
    await page.getByRole('heading', { name: /FR PVC Insulated Copper Wire/ }).waitFor();
    await page.getByText('PO-2026-0904').waitFor();
  });

  it('recording an ISSUE through the movement form updates the balance', async () => {
    const before = (await api('GET', '/api/stock/item-wire-copper')).currentStock;
    await page.getByRole('button', { name: 'Record Movement' }).click();
    const form = page.locator('form', { has: page.getByRole('button', { name: 'Commit Movement' }) });
    await form.getByRole('button', { name: 'ISSUE', exact: true }).click();
    await form.locator('input[type="number"]').fill('5');
    await form.getByPlaceholder('e.g. WO-CAMPUS-2026-89 or PO-Havells-441').fill('WO-UI-TEST');
    await form.getByRole('button', { name: 'Commit Movement' }).click();
    await page.getByText(`Movement recorded: Balance updated to ${before - 5}`).waitFor();
    await page.getByText('WO-UI-TEST').waitFor();
    assert.equal((await api('GET', '/api/stock/item-wire-copper')).currentStock, before - 5);
  });

  it('over-issuing in the form shows the insufficient-stock error and changes nothing', async () => {
    const before = (await api('GET', '/api/stock/item-wire-copper')).currentStock;
    await page.getByRole('button', { name: 'Record Movement' }).click();
    const form = page.locator('form', { has: page.getByRole('button', { name: 'Commit Movement' }) });
    await form.getByRole('button', { name: 'ISSUE', exact: true }).click();
    await form.locator('input[type="number"]').fill(String(before + 1));
    await form.getByRole('button', { name: 'Commit Movement' }).click();
    await form.getByText(/Insufficient stock: requested \d+, available \d+/).waitFor();
    assert.equal((await api('GET', '/api/stock/item-wire-copper')).currentStock, before);
  });

  it('the audit log page shows the movement just recorded', async () => {
    await page.goto(BASE + '/audit');
    await page.getByRole('heading', { name: 'Module Audit Log' }).waitFor();
    await page.getByText(/ISSUE of 5 units/).first().waitFor();
  });

  it('a deleted item can be restored from the Recycle Bin page', async () => {
    await api('DELETE', '/api/stock/item-cpvc-pipe?performedBy=UI%20Test');
    await page.goto(BASE + '/recycle-bin');
    await page.getByRole('heading', { name: 'Recycle Bin' }).waitFor();
    const row = page.locator('tr, li, div').filter({ hasText: 'CPVC Schedule 40 Pipe' }).filter({ has: page.getByRole('button', { name: 'Restore' }) }).last();
    await row.getByRole('button', { name: 'Restore' }).click();
    await page.getByText('CPVC Schedule 40 Pipe').waitFor({ state: 'detached' });
    const item = await fetch(BASE + '/api/stock/item-cpvc-pipe');
    assert.equal(item.status, 200);
  });

  it('the asset page shows the service schedule and history', async () => {
    await page.goto(BASE + '/stock/assets/ast-001');
    await page.getByRole('heading', { name: 'Honda Commercial Lawn Mower HRU196' }).waitFor();
    await page.getByRole('heading', { name: 'Service Schedule' }).waitFor();
    await page.getByRole('heading', { name: 'Service History' }).waitFor();
  });

  it('the campus calendar page loads', async () => {
    await page.goto(BASE + '/calendar');
    await page.getByRole('heading', { name: 'Centralized Campus Calendar' }).waitFor();
  });

  it('no page threw an uncaught JavaScript error during the journeys', () => {
    assert.deepEqual(pageErrors, []);
  });
});
