import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from 'mysql2';
import pool from '@/lib/db';

export const dynamic = 'force-dynamic';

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
  try {
    const { searchParams } = new URL(request.url);
    const moduleId = searchParams.get('moduleId');
    const params: string[] = [];

    let sql = `
      SELECT
        i.id AS itemId,
        i.name AS itemName,
        i.sku,
        i.unit,
        i.current_stock AS currentStock,
        i.min_threshold AS minThreshold,
        i.reorder_qty AS reorderQty,
        CASE
          WHEN i.current_stock <= 0 THEN 'CRITICAL'
          ELSE 'WARNING'
        END AS severity
      FROM stock_items i
      WHERE i.current_stock <= i.min_threshold
        AND i.deleted_at IS NULL
    `;

    if (moduleId) {
      sql += ' AND i.module_id = ?';
      params.push(moduleId);
    }

    sql += `
      ORDER BY
        CASE WHEN i.current_stock <= 0 THEN 0 ELSE 1 END,
        i.current_stock ASC
    `;

    const [alerts] = await pool.query<RowDataPacket[]>(sql, params);
    return NextResponse.json(alerts, { status: 200 });
  } catch (error) {
    console.error('Alert query error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
