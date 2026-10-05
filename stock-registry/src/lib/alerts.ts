import { query } from '@/lib/db';

export type StockAlert = {
  itemId: string;
  itemName: string;
  currentStock: number;
  minThreshold: number;
  severity: 'WARNING' | 'CRITICAL';
};

export function getAlertSeverity(
  currentStock: number,
  minThreshold: number
): 'WARNING' | 'CRITICAL' | null {
  if (currentStock <= 0) return 'CRITICAL';
  if (currentStock <= minThreshold) return 'WARNING';
  return null;
}

export async function evaluateAlerts(moduleId?: string): Promise<StockAlert[]> {
  const sql = `
    SELECT 
      id AS itemId,
      name AS itemName,
      current_stock AS currentStock,
      min_threshold AS minThreshold,
      CASE 
        WHEN current_stock <= 0 THEN 'CRITICAL'
        WHEN current_stock <= min_threshold THEN 'WARNING'
      END AS severity
    FROM stock_items
    WHERE (? IS NULL OR module_id = ?)
      AND current_stock <= min_threshold
    ORDER BY 
      CASE WHEN current_stock <= 0 THEN 0 ELSE 1 END,
      current_stock ASC;
  `;
  
  return await query<StockAlert[]>(sql, [moduleId || null, moduleId || null]);
}