/**
 * Low-Stock Alert System
 *
 * Evaluates stock levels against configured minimum thresholds and classifies
 * stock alerts into severity levels:
 * - CRITICAL: Out of stock (currentStock <= 0)
 * - WARNING: Low stock (currentStock <= minThreshold)
 * - null: Sufficient stock (currentStock > minThreshold)
 */

export type StockAlert = {
  itemId: string;
  itemName: string;
  currentStock: number;
  minThreshold: number;
  severity: 'WARNING' | 'CRITICAL';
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
): 'WARNING' | 'CRITICAL' | null {
  if (currentStock <= 0) {
    return 'CRITICAL';
  }
  if (currentStock <= minThreshold) {
    return 'WARNING';
  }
  return null;
}

/**
 * Evaluate items requiring stock replenishment across a specific module or the entire registry.
 *
 * @param moduleId - Optional module filter
 * @returns Promise resolving to an array of active StockAlerts
 */
export async function evaluateAlerts(_moduleId?: string): Promise<StockAlert[]> {
  /*
  -- Query to evaluate stock levels against thresholds:
  const sql = `
    SELECT 
      i.id AS itemId,
      i.name AS itemName,
      i.current_stock AS currentStock,
      i.min_threshold AS minThreshold,
      CASE 
        WHEN i.current_stock <= 0 THEN 'CRITICAL'
        WHEN i.current_stock <= i.min_threshold THEN 'WARNING'
      END AS severity
    FROM stock_items i
    WHERE (? IS NULL OR i.module_id = ?)
      AND i.current_stock <= i.min_threshold
    ORDER BY 
      CASE WHEN i.current_stock <= 0 THEN 0 ELSE 1 END,
      i.current_stock ASC;
  `;
  const alerts = await query<StockAlert[]>(sql, [moduleId ?? null, moduleId ?? null]);
  return alerts;
  */

  // Stub: returns empty array for now
  return [];
}
