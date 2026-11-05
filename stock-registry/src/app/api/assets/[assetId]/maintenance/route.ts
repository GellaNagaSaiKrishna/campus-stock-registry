import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from 'mysql2';
import pool from '@/lib/db';
import { recordAuditLog } from '@/lib/audit';
import { getActorId } from '@/lib/identity';
import { userDisplayName } from '@/lib/users';
import { isPlainObject, isValidDateKey } from '@/lib/validation';

interface RouteContext {
  params: { assetId: string };
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

const historySelect = `SELECT r.id, r.asset_id AS assetId,
  DATE_FORMAT(r.completed_at, '%Y-%m-%d') AS completedAt, r.notes,
  DATE_FORMAT(s.next_maintenance_date, '%Y-%m-%d') AS nextMaintenanceDate,
  COALESCE(s.status, 'COMPLETED') AS status, r.created_by AS createdBy,
  r.created_at AS createdAt
  FROM asset_maintenance_records r
  LEFT JOIN asset_maintenance_schedules s ON s.id = r.id`;

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const [assets] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM assets WHERE id = ? LIMIT 1',
      [params.assetId]
    );
    if (!assets.length) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    const [history] = await pool.query<RowDataPacket[]>(
      `${historySelect} WHERE r.asset_id = ? ORDER BY r.completed_at DESC, r.created_at DESC`,
      [params.assetId]
    );
    const [schedule] = await pool.query<RowDataPacket[]>(
      `SELECT DATE_FORMAT(next_maintenance_date, '%Y-%m-%d') AS nextMaintenanceDate
       FROM asset_maintenance_schedules
       WHERE asset_id = ? AND status = 'SCHEDULED'
       ORDER BY updated_at DESC LIMIT 1`,
      [params.assetId]
    );

    return NextResponse.json({
      assetId: params.assetId,
      nextMaintenanceDate: schedule[0]?.nextMaintenanceDate ?? null,
      history,
    }, { status: 200 });
  } catch (error) {
    console.error('Maintenance history error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest, { params }: RouteContext) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  if (!isPlainObject(body)) {
    return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
  }

  const { completedAt, notes, nextMaintenanceDate } = body;
  if (typeof completedAt !== 'string' || !isValidDateKey(completedAt)) {
    return NextResponse.json({ error: 'completedAt must be an ISO date' }, { status: 400 });
  }
  if (nextMaintenanceDate !== undefined && nextMaintenanceDate !== null && (typeof nextMaintenanceDate !== 'string' || !isValidDateKey(nextMaintenanceDate))) {
    return NextResponse.json({ error: 'nextMaintenanceDate must be an ISO date' }, { status: 400 });
  }
  if (notes !== undefined && notes !== null && typeof notes !== 'string') {
    return NextResponse.json({ error: 'notes must be a string' }, { status: 400 });
  }

  const createdBy = getActorId(request);
  const id = randomUUID();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [assets] = await connection.query<RowDataPacket[]>(
      'SELECT id FROM assets WHERE id = ? FOR UPDATE',
      [params.assetId]
    );
    if (!assets.length) {
      await connection.rollback();
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    await connection.query(
      `INSERT INTO asset_maintenance_records
        (id, asset_id, completed_at, notes, created_by)
       VALUES (?, ?, ?, ?, ?)`,
      [id, params.assetId, completedAt, notes ?? null, createdBy]
    );

    if (nextMaintenanceDate) {
      await connection.query(
        `UPDATE asset_maintenance_schedules
         SET status = 'CANCELLED', updated_by = ?
         WHERE asset_id = ? AND status = 'SCHEDULED'`,
        [createdBy, params.assetId]
      );
      await connection.query(
        `INSERT INTO asset_maintenance_schedules
          (id, asset_id, next_maintenance_date, status, updated_by)
         VALUES (?, ?, ?, 'SCHEDULED', ?)`,
        [id, params.assetId, nextMaintenanceDate, createdBy]
      );
    } else {
      await connection.query(
        `UPDATE asset_maintenance_schedules
         SET status = 'CANCELLED', updated_by = ?
         WHERE asset_id = ? AND status = 'SCHEDULED'`,
        [createdBy, params.assetId]
      );
    }

    await connection.commit();
    const [rows] = await pool.query<RowDataPacket[]>(`${historySelect} WHERE r.id = ?`, [id]);
    const record = rows[0];

    const [assetRows] = await pool.query<RowDataPacket[]>('SELECT name FROM assets WHERE id = ? LIMIT 1', [params.assetId]);
    const assetName = assetRows[0]?.name || params.assetId;
    const performedBy =
      (typeof body.performedBy === 'string' && body.performedBy.trim()) ||
      userDisplayName(createdBy);

    await recordAuditLog({
      action: 'ASSET_MAINTENANCE_LOGGED',
      entityType: 'ASSET',
      entityId: params.assetId,
      entityName: assetName,
      performedBy,
      details: `Logged maintenance on ${completedAt}${notes ? ': "' + notes + '"' : ''}${nextMaintenanceDate ? ' (Next scheduled: ' + nextMaintenanceDate + ')' : ''}`,
    });

    return NextResponse.json(record, { status: 201 });
  } catch (error) {
    await connection.rollback();
    console.error('Maintenance creation error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  } finally {
    connection.release();
  }
}
