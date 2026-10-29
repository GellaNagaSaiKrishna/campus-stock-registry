/**
 * Unit tests — Low-stock alert system (src/lib/alerts.ts, computeStockStatus in src/lib/types.ts)
 *
 * Specification:
 *  - stock <= 0                 -> CRITICAL  ("critical" status)
 *  - 0 < stock <= minThreshold  -> WARNING   ("low-stock" status)
 *  - stock > minThreshold       -> no alert  ("in-stock" status)
 *  - alerts are ordered CRITICAL first, then by ascending stock
 *
 * Boundary-value analysis around 0 and around the threshold, plus a pairwise
 * grid checking the two classifiers agree for every (stock, threshold) pair.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getAlertSeverity, computeAlerts, evaluateAlerts } from '../../src/lib/alerts';
import { computeStockStatus } from '../../src/lib/types';
import { MOCK_STOCK_ITEMS } from '../../src/lib/mock-data';
import type { StockItem } from '../../src/lib/mock-data';

const item = (id: string, currentStock: number, minThreshold: number, moduleId = 'mod-a'): StockItem => ({
  id,
  name: `Item ${id}`,
  sku: `SKU-${id}`,
  currentStock,
  minThreshold,
  unit: 'Units',
  unitCost: 1,
  moduleId,
});

describe('getAlertSeverity — boundary values (threshold = 10)', () => {
  const table: [number, 'CRITICAL' | 'WARNING' | null][] = [
    [-1, 'CRITICAL'], // invalid but defensively critical
    [0, 'CRITICAL'],
    [1, 'WARNING'],
    [5, 'WARNING'],
    [9, 'WARNING'],
    [10, 'WARNING'], // "at or below threshold"
    [11, null],
    [10_000, null],
  ];
  for (const [stock, expected] of table) {
    it(`stock ${stock} -> ${expected}`, () => assert.equal(getAlertSeverity(stock, 10), expected));
  }

  it('threshold 0: only an empty shelf alerts', () => {
    assert.equal(getAlertSeverity(0, 0), 'CRITICAL');
    assert.equal(getAlertSeverity(1, 0), null);
  });
});

describe('computeStockStatus — boundary values (threshold = 10)', () => {
  const table: [number, string][] = [[0, 'critical'], [1, 'low-stock'], [10, 'low-stock'], [11, 'in-stock']];
  for (const [stock, expected] of table) {
    it(`stock ${stock} -> ${expected}`, () => assert.equal(computeStockStatus(stock, 10), expected));
  }
});

describe('pairwise consistency of the two classifiers', () => {
  it('status and severity agree for every stock 0..30 x threshold 0..20', () => {
    const map = { critical: 'CRITICAL', 'low-stock': 'WARNING', 'in-stock': null } as const;
    for (let threshold = 0; threshold <= 20; threshold++) {
      for (let stock = 0; stock <= 30; stock++) {
        assert.equal(
          map[computeStockStatus(stock, threshold)],
          getAlertSeverity(stock, threshold),
          `stock=${stock} threshold=${threshold}`
        );
      }
    }
  });
});

describe('computeAlerts', () => {
  const items = [
    item('healthy', 50, 10),
    item('warn-high', 9, 10),
    item('empty-1', 0, 5),
    item('warn-low', 2, 10, 'mod-b'),
    item('at-threshold', 10, 10, 'mod-b'),
    item('empty-2', 0, 1, 'mod-b'),
  ];

  it('returns only items at or below threshold', () => {
    const ids = computeAlerts(items).map((a) => a.itemId);
    assert.ok(!ids.includes('healthy'));
    assert.equal(ids.length, 5);
  });

  it('orders CRITICAL before WARNING, then by ascending stock', () => {
    const alerts = computeAlerts(items);
    assert.deepEqual(
      alerts.map((a) => [a.itemId, a.severity]),
      [
        ['empty-1', 'CRITICAL'],
        ['empty-2', 'CRITICAL'],
        ['warn-low', 'WARNING'],
        ['warn-high', 'WARNING'],
        ['at-threshold', 'WARNING'],
      ]
    );
  });

  it('filters by module when moduleId is given', () => {
    assert.deepEqual(
      computeAlerts(items, 'mod-b').map((a) => a.itemId),
      ['empty-2', 'warn-low', 'at-threshold']
    );
  });

  it('unknown module yields no alerts', () => {
    assert.deepEqual(computeAlerts(items, 'mod-none'), []);
  });

  it('copies the fields the dashboard needs', () => {
    const [first] = computeAlerts([item('x', 3, 4)]);
    assert.deepEqual(first, { itemId: 'x', itemName: 'Item x', currentStock: 3, minThreshold: 4, severity: 'WARNING' });
  });

  it('does not mutate the input list', () => {
    const copy = structuredClone(items);
    computeAlerts(items);
    assert.deepEqual(items, copy);
  });

  it('empty inventory yields no alerts', () => assert.deepEqual(computeAlerts([]), []));
});

describe('evaluateAlerts', () => {
  it('defaults to the development dataset', async () => {
    const alerts = await evaluateAlerts();
    assert.deepEqual(
      alerts.map((a) => a.itemId),
      ['item-003', 'item-007', 'item-005', 'item-004', 'item-001']
    );
    assert.equal(alerts.length, MOCK_STOCK_ITEMS.filter((i) => i.currentStock <= i.minThreshold).length);
  });

  it('uses the dataset it is given', async () => {
    assert.deepEqual(await evaluateAlerts(undefined, [item('a', 100, 1)]), []);
  });

  it('supports module filtering', async () => {
    const alerts = await evaluateAlerts('mod-masonry');
    assert.deepEqual(alerts.map((a) => a.itemId), ['item-007', 'item-001']);
  });
});
