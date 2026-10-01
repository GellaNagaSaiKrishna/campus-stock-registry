import { NextRequest, NextResponse } from 'next/server';
import { MOCK_STOCK_ITEMS } from '@/lib/mock-data';
import { computeAlerts } from '@/lib/alerts';

/**
 * GET /api/alerts
 * Returns an array of active stock alerts ordered by severity (CRITICAL first).
 *
 * Supports optional query parameters:
 *   ?moduleId=mod-masonry  — Filter alerts to a specific module
 *
 * MySQL 8.0 equivalent query (for production reference):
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
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const moduleId = searchParams.get('moduleId') ?? undefined;

  const alerts = computeAlerts(MOCK_STOCK_ITEMS, moduleId);
  return NextResponse.json(alerts, { status: 200 });
}
