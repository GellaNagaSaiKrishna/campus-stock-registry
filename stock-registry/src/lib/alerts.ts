/**
 * Low-Stock Alert System
 *
 * Evaluates stock levels against configured minimum thresholds and classifies
 * stock alerts into severity levels:
 * - CRITICAL: Out of stock (currentStock <= 0)
 * - WARNING: Low stock (currentStock <= minThreshold)
 * - null: Sufficient stock (currentStock > minThreshold)
 */

import type { StockItem } from './mock-data';

export type AlertSeverity = 'WARNING' | 'CRITICAL';

export type StockAlert = {
  itemId: string;
  itemName: string;
  currentStock: number;
  minThreshold: number;
  severity: AlertSeverity;
};

/**
 * Determine the severity level of an item's stock status.
 *
 * @param currentStock - Current quantity available in stock
 * @param minThreshold - Minimum threshold configured for the item
 * @returns 'CRITICAL' if stock is 0 (or depleted), 'WARNING' if stock <= threshold, null otherwise
 */
export function getAlertSeverity(
  currentStock: number,
  minThreshold: number
): AlertSeverity | null {
  if (currentStock <= 0) {
    return 'CRITICAL';
  }
  if (currentStock <= minThreshold) {
    return 'WARNING';
  }
  return null;
}

/**
 * Scan a list of stock items and return only those that breach their threshold.
 * Pure function — accepts the item list explicitly so it works in tests and production alike.
 *
 * @param items - Full stock item list to scan
 * @param moduleId - Optional filter to restrict scan to a specific module
 * @returns Array of StockAlerts ordered: CRITICAL first, then WARNING, both sorted by ascending stock
 */
export function computeAlerts(items: StockItem[], moduleId?: string): StockAlert[] {
  let scoped = items;
  if (moduleId) {
    scoped = items.filter((i) => i.moduleId === moduleId);
  }

  const alerts: StockAlert[] = [];
  for (const item of scoped) {
    const severity = getAlertSeverity(item.currentStock, item.minThreshold);
    if (severity !== null) {
      alerts.push({
        itemId: item.id,
        itemName: item.name,
        currentStock: item.currentStock,
        minThreshold: item.minThreshold,
        severity,
      });
    }
  }

  // Order: CRITICAL first, then WARNING; within same severity sort by ascending stock
  return alerts.sort((a, b) => {
    if (a.severity !== b.severity) {
      return a.severity === 'CRITICAL' ? -1 : 1;
    }
    return a.currentStock - b.currentStock;
  });
}

/**
 * Evaluate items requiring stock replenishment across a specific module or the entire registry.
 * In production this executes a parameterized MySQL 8.0 query; in development it uses the
 * shared mock dataset.
 *
 * MySQL equivalent query (for reference):
 *   SELECT
 *     i.id AS itemId,
 *     i.name AS itemName,
 *     i.current_stock AS currentStock,
 *     i.min_threshold AS minThreshold,
 *     CASE
 *       WHEN i.current_stock <= 0 THEN 'CRITICAL'
 *       WHEN i.current_stock <= i.min_threshold THEN 'WARNING'
 *     END AS severity
 *   FROM stock_items i
 *   WHERE (? IS NULL OR i.module_id = ?)
 *     AND i.current_stock <= i.min_threshold
 *   ORDER BY
 *     CASE WHEN i.current_stock <= 0 THEN 0 ELSE 1 END,
 *     i.current_stock ASC;
 *
 * @param moduleId - Optional module filter
 * @param items - Stock item dataset (defaults to MOCK_STOCK_ITEMS when not provided)
 * @returns Promise resolving to an array of active StockAlerts
 */
export async function evaluateAlerts(
  moduleId?: string,
  items?: StockItem[]
): Promise<StockAlert[]> {
  // Lazy-import mock data so production code paths can swap in DB results
  const dataset = items ?? (await import('./mock-data')).MOCK_STOCK_ITEMS;
  return computeAlerts(dataset, moduleId);
}
