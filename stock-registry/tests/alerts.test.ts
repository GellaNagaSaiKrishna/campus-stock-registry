import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { getAlertSeverity, computeAlerts } from '../src/lib/alerts.ts';
import type { StockItem } from '../src/lib/mock-data.ts';

// ── Fixture dataset ──────────────────────────────────────────────────────────

const ITEMS: StockItem[] = [
  {
    id: 'item-001',
    name: 'Portland Cement',
    sku: 'CIV-001',
    currentStock: 45,
    minThreshold: 50,
    unit: 'bags',
    unitCost: 350,
    moduleId: 'mod-masonry',
  },
  {
    id: 'item-002',
    name: 'Red Clay Bricks',
    sku: 'CIV-002',
    currentStock: 1200,
    minThreshold: 500,
    unit: 'pieces',
    unitCost: 8.5,
    moduleId: 'mod-masonry',
  },
  {
    id: 'item-003',
    name: 'Copper Wire 2.5mm',
    sku: 'ELE-001',
    currentStock: 0,
    minThreshold: 20,
    unit: 'meters',
    unitCost: 45,
    moduleId: 'mod-wiring',
  },
  {
    id: 'item-004',
    name: 'PVC Pipes 4-inch',
    sku: 'PLB-001',
    currentStock: 15,
    minThreshold: 25,
    unit: 'pieces',
    unitCost: 220,
    moduleId: 'mod-plumbing',
  },
  {
    id: 'item-005',
    name: 'White Emulsion Paint',
    sku: 'CIV-003',
    currentStock: 8,
    minThreshold: 10,
    unit: 'litres',
    unitCost: 180,
    moduleId: 'mod-painting',
  },
];

// ── getAlertSeverity ─────────────────────────────────────────────────────────

describe('Low-Stock Alert System (alerts.ts)', () => {
  describe('getAlertSeverity — severity classification', () => {
    it('should return CRITICAL when stock is exactly 0', () => {
      assert.strictEqual(getAlertSeverity(0, 10), 'CRITICAL');
    });

    it('should return CRITICAL when stock is negative', () => {
      assert.strictEqual(getAlertSeverity(-5, 10), 'CRITICAL');
    });

    it('should return WARNING when stock equals the threshold', () => {
      assert.strictEqual(getAlertSeverity(10, 10), 'WARNING');
    });

    it('should return WARNING when stock is below the threshold but above 0', () => {
      assert.strictEqual(getAlertSeverity(3, 10), 'WARNING');
    });

    it('should return null when stock is one unit above the threshold', () => {
      assert.strictEqual(getAlertSeverity(11, 10), null);
    });

    it('should return null when stock is well above the threshold', () => {
      assert.strictEqual(getAlertSeverity(500, 10), null);
    });

    it('should return null when threshold is 0 and stock is positive', () => {
      assert.strictEqual(getAlertSeverity(1, 0), null);
    });
  });

  // ── computeAlerts ──────────────────────────────────────────────────────────

  describe('computeAlerts — scanning and ordering', () => {
    it('should return only items breaching their thresholds', () => {
      const alerts = computeAlerts(ITEMS);
      // item-002 (1200 > 500) and the sufficient-stock items should be excluded
      const alertIds = alerts.map((a) => a.itemId);
      assert.ok(!alertIds.includes('item-002'), 'Well-stocked item should not appear');
    });

    it('should classify item-003 (stock=0) as CRITICAL', () => {
      const alerts = computeAlerts(ITEMS);
      const criticalAlert = alerts.find((a) => a.itemId === 'item-003');
      assert.ok(criticalAlert, 'item-003 should be in alerts');
      assert.strictEqual(criticalAlert!.severity, 'CRITICAL');
    });

    it('should classify item-001 (stock=45, threshold=50) as WARNING', () => {
      const alerts = computeAlerts(ITEMS);
      const warningAlert = alerts.find((a) => a.itemId === 'item-001');
      assert.ok(warningAlert);
      assert.strictEqual(warningAlert!.severity, 'WARNING');
    });

    it('should place all CRITICAL alerts before WARNING alerts', () => {
      const alerts = computeAlerts(ITEMS);
      const severities = alerts.map((a) => a.severity);
      const firstWarningIdx = severities.indexOf('WARNING');
      const lastCriticalIdx = severities.lastIndexOf('CRITICAL');
      if (firstWarningIdx !== -1 && lastCriticalIdx !== -1) {
        assert.ok(
          lastCriticalIdx < firstWarningIdx,
          'CRITICAL entries must precede WARNING entries'
        );
      }
    });

    it('should include correct metadata on each alert', () => {
      const alerts = computeAlerts(ITEMS);
      const cement = alerts.find((a) => a.itemId === 'item-001');
      assert.ok(cement);
      assert.strictEqual(cement!.itemName, 'Portland Cement');
      assert.strictEqual(cement!.currentStock, 45);
      assert.strictEqual(cement!.minThreshold, 50);
    });

    it('should return empty array when all items are within threshold', () => {
      const healthy: StockItem[] = [
        { ...ITEMS[1] }, // Red Clay Bricks: 1200 > 500
      ];
      const alerts = computeAlerts(healthy);
      assert.strictEqual(alerts.length, 0);
    });

    it('should filter alerts to a specific moduleId when provided', () => {
      const alerts = computeAlerts(ITEMS, 'mod-masonry');
      const nonMasonry = alerts.filter((a) => {
        const item = ITEMS.find((i) => i.id === a.itemId);
        return item?.moduleId !== 'mod-masonry';
      });
      assert.strictEqual(nonMasonry.length, 0, 'Non-masonry items should be excluded');
    });

    it('should return correct alerts for mod-wiring (only CRITICAL item-003)', () => {
      const alerts = computeAlerts(ITEMS, 'mod-wiring');
      assert.strictEqual(alerts.length, 1);
      assert.strictEqual(alerts[0].itemId, 'item-003');
      assert.strictEqual(alerts[0].severity, 'CRITICAL');
    });

    it('should return no alerts for a module with no low-stock items', () => {
      const alerts = computeAlerts(ITEMS, 'mod-masonry');
      // item-002 (masonry) is well-stocked; only item-001 triggers an alert
      assert.ok(
        alerts.every((a) => a.itemId === 'item-001'),
        'Only item-001 from masonry should alert'
      );
    });

    it('should return empty array for an unknown module', () => {
      const alerts = computeAlerts(ITEMS, 'mod-unknown');
      assert.strictEqual(alerts.length, 0);
    });

    it('should return empty array when item list is empty', () => {
      const alerts = computeAlerts([]);
      assert.strictEqual(alerts.length, 0);
    });
  });
});
