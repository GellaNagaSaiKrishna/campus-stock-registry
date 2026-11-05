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

/**
 * PUT /api/assets/[assetId]/schedule
 * Body: { nextMaintenanceDate: 'YYYY-MM-DD', performedBy?: string }
 * Schedules the asset's next service, or reschedules the active one in place.
 * The scheduled service appears on the Campus Calendar.
 */
export async function PUT(request: NextRequest, { params }: RouteContext) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  if (!isPlainObject(body)) {
    return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
  }

  if (typeof body.nextMaintenanceDate !== 'string' || !isValidDateKey(body.nextMaintenanceDate)) {
    return NextResponse.json({ error: 'nextMaintenanceDate must be an ISO date (YYYY-MM-DD)' }, { status: 400 });
  }
  const nextDate = body.nextMaintenanceDate;
  const actorId = getActorId(request);
  const performedBy = (typeof body.performedBy === 'string' && body.performedBy.trim()) ? body.performedBy.trim() : userDisplayName(actorId);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [assets] = await connection.query<RowDataPacket[]>(
      'SELECT name FROM assets WHERE id = ? FOR UPDATE',
      [params.assetId]
    );
    if (!assets.length) {
      await connection.rollback();
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    const [active] = await connection.query<RowDataPacket[]>(
      `SELECT id, DATE_FORMAT(next_maintenance_date, '%Y-%m-%d') AS nextMaintenanceDate
       FROM asset_maintenance_schedules
       WHERE asset_id = ? AND status = 'SCHEDULED' LIMIT 1`,
      [params.assetId]
    );

    let action: 'ASSET_SERVICE_SCHEDULED' | 'ASSET_SERVICE_RESCHEDULED';
    let details: string;
    if (active.length) {
      const previous = active[0].nextMaintenanceDate;
      if (previous === nextDate) {
        await connection.rollback();
        return NextResponse.json({ assetId: params.assetId, nextMaintenanceDate: nextDate }, { status: 200 });
      }
      await connection.query(
        'UPDATE asset_maintenance_schedules SET next_maintenance_date = ?, updated_by = ? WHERE id = ?',
        [nextDate, actorId, active[0].id]
      );
      action = 'ASSET_SERVICE_RESCHEDULED';
      details = `Rescheduled next service from ${previous} to ${nextDate}`;
    } else {
      await connection.query(
        `INSERT INTO asset_maintenance_schedules (id, asset_id, next_maintenance_date, status, updated_by)
         VALUES (?, ?, ?, 'SCHEDULED', ?)`,
        [randomUUID(), params.assetId, nextDate, actorId]
      );
      action = 'ASSET_SERVICE_SCHEDULED';
      details = `Scheduled next service for ${nextDate}`;
    }

    await connection.commit();

    await recordAuditLog({
      action,
      entityType: 'ASSET',
      entityId: params.assetId,
      entityName: assets[0].name,
      performedBy,
      details,
    });

    return NextResponse.json({ assetId: params.assetId, nextMaintenanceDate: nextDate }, { status: 200 });
  } catch (error) {
    await connection.rollback();
    console.error('Service schedule error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  } finally {
    connection.release();
  }
}

/**
 * DELETE /api/assets/[assetId]/schedule?performedBy=...
 * Cancels the asset's active scheduled service (it leaves the calendar).
 */
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  const { searchParams } = new URL(request.url);
  const actorId = getActorId(request);
  const performedBy = searchParams.get('performedBy') || userDisplayName(actorId);

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT s.id, a.name, DATE_FORMAT(s.next_maintenance_date, '%Y-%m-%d') AS nextMaintenanceDate
       FROM asset_maintenance_schedules s
       INNER JOIN assets a ON a.id = s.asset_id
       WHERE s.asset_id = ? AND s.status = 'SCHEDULED' LIMIT 1`,
      [params.assetId]
    );
    if (!rows.length) {
      return NextResponse.json({ error: 'This asset has no scheduled service' }, { status: 404 });
    }

    await pool.query(
      "UPDATE asset_maintenance_schedules SET status = 'CANCELLED', updated_by = ? WHERE id = ?",
      [actorId, rows[0].id]
    );

    await recordAuditLog({
      action: 'ASSET_SERVICE_CANCELLED',
      entityType: 'ASSET',
      entityId: params.assetId,
      entityName: rows[0].name,
      performedBy,
      details: `Cancelled the service scheduled for ${rows[0].nextMaintenanceDate}`,
    });

    return NextResponse.json({ message: 'Scheduled service cancelled' }, { status: 200 });
  } catch (error) {
    console.error('Service schedule cancel error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
