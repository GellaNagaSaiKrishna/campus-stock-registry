import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from 'mysql2';
import pool from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * GET /api/maintenance?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Completed maintenance records across all assets (newest first), with the
 * asset name. Used by the calendar to show completed service events.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const isoDate = /^\d{4}-\d{2}-\d{2}$/;

    if ((from && !isoDate.test(from)) || (to && !isoDate.test(to))) {
      return NextResponse.json({ error: 'from and to must be ISO dates (YYYY-MM-DD)' }, { status: 400 });
    }

    const conditions: string[] = [];
    const values: string[] = [];
    if (from) {
      conditions.push('r.completed_at >= ?');
      values.push(from);
    }
    if (to) {
      conditions.push('r.completed_at <= ?');
      values.push(to);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT r.id, r.asset_id AS assetId, a.name AS assetName, m.name AS departmentName,
              DATE_FORMAT(r.completed_at, '%Y-%m-%d') AS completedAt, r.notes,
              r.created_by AS createdBy, r.created_at AS createdAt
       FROM asset_maintenance_records r
       INNER JOIN assets a ON a.id = r.asset_id
       LEFT JOIN modules m ON m.id = a.module_id
       ${where}
       ORDER BY r.completed_at DESC, r.created_at DESC
       LIMIT 500`,
      values
    );
    return NextResponse.json(rows, { status: 200 });
  } catch (error) {
    console.error('Maintenance list error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
