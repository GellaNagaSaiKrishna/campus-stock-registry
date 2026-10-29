import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from 'mysql2';
import pool from '@/lib/db';

interface RouteContext {
  params: { maintenanceId: string };
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

const recordSelect = `SELECT r.id, r.asset_id AS assetId,
  DATE_FORMAT(r.completed_at, '%Y-%m-%d') AS completedAt, r.notes,
  DATE_FORMAT(s.next_maintenance_date, '%Y-%m-%d') AS nextMaintenanceDate,
  s.status, r.created_by AS createdBy, r.created_at AS createdAt
  FROM asset_maintenance_records r
  INNER JOIN asset_maintenance_schedules s ON s.id = r.id`;

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  const keys = Object.keys(body);
  if (!keys.length || keys.some((key) => key !== 'nextMaintenanceDate' && key !== 'status')) {
    return NextResponse.json({ error: 'Only nextMaintenanceDate and status may be updated' }, { status: 400 });
  }
  if (body.status !== undefined && body.status !== 'SCHEDULED' && body.status !== 'CANCELLED') {
    return NextResponse.json({ error: 'status must be SCHEDULED or CANCELLED' }, { status: 400 });
  }
  if (body.nextMaintenanceDate !== undefined && body.nextMaintenanceDate !== null && !isIsoDate(body.nextMaintenanceDate)) {
    return NextResponse.json({ error: 'nextMaintenanceDate must be an ISO date' }, { status: 400 });
  }
  if (body.status === 'SCHEDULED' && !isIsoDate(body.nextMaintenanceDate)) {
    return NextResponse.json({ error: 'A scheduled maintenance record requires nextMaintenanceDate' }, { status: 400 });
  }

  const updatedBy = request.headers.get('x-user-id') || 'usr-local-development';
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT id, status FROM asset_maintenance_schedules WHERE id = ? FOR UPDATE`,
      [params.maintenanceId]
    );
    if (!rows.length) {
      await connection.rollback();
      return NextResponse.json({ error: 'Maintenance schedule not found' }, { status: 404 });
    }

    if (body.status === 'SCHEDULED') {
      await connection.query(
        `UPDATE asset_maintenance_schedules
         SET next_maintenance_date = ?, status = 'SCHEDULED', updated_by = ?
         WHERE id = ?`,
        [body.nextMaintenanceDate, updatedBy, params.maintenanceId]
      );
    } else if (body.status === 'CANCELLED') {
      await connection.query(
        `UPDATE asset_maintenance_schedules
         SET status = 'CANCELLED', updated_by = ?
         WHERE id = ?`,
        [updatedBy, params.maintenanceId]
      );
    } else if (body.nextMaintenanceDate !== undefined) {
      await connection.query(
        `UPDATE asset_maintenance_schedules
         SET next_maintenance_date = ?, updated_by = ?
         WHERE id = ? AND status = 'SCHEDULED'`,
        [body.nextMaintenanceDate, updatedBy, params.maintenanceId]
      );
    }

    await connection.commit();
    const [updated] = await pool.query<RowDataPacket[]>(`${recordSelect} WHERE r.id = ?`, [params.maintenanceId]);
    if (!updated.length) {
      return NextResponse.json({ error: 'Maintenance record not found' }, { status: 404 });
    }
    return NextResponse.json(updated[0], { status: 200 });
  } catch (error) {
    await connection.rollback();
    console.error('Maintenance update error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  } finally {
    connection.release();
  }
}
