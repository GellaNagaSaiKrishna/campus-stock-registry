import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from 'mysql2';
import pool from '@/lib/db';

const ASSET_STATUSES = ['ACTIVE', 'IN_REPAIR', 'RETIRED', 'LOST'] as const;
type AssetStatus = (typeof ASSET_STATUSES)[number];

interface RouteContext {
  params: { assetId: string };
}

function isAssetStatus(value: unknown): value is AssetStatus {
  return typeof value === 'string' && ASSET_STATUSES.includes(value as AssetStatus);
}

const assetSelect = `
  SELECT a.id, a.name, a.asset_tag AS assetTag, a.serial_number AS serialNumber,
         a.module_id AS moduleId, m.name AS departmentName, a.status,
         a.purchase_date AS purchaseDate,
         a.created_at AS createdAt, a.updated_at AS updatedAt,
         (
           SELECT s.next_maintenance_date
           FROM asset_maintenance_schedules s
           WHERE s.asset_id = a.id AND s.status = 'SCHEDULED'
           ORDER BY s.updated_at DESC LIMIT 1
         ) AS nextMaintenanceDate
  FROM assets a
  LEFT JOIN modules m ON m.id = a.module_id
`;

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      `${assetSelect} WHERE a.id = ? LIMIT 1`,
      [params.assetId]
    );
    if (!rows.length) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }
    return NextResponse.json(rows[0], { status: 200 });
  } catch (error) {
    console.error('Asset query error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  let body: Record<string, any>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
  }

  try {
    const [currentRows] = await pool.query<RowDataPacket[]>(
      'SELECT status FROM assets WHERE id = ? LIMIT 1',
      [params.assetId]
    );
    if (!currentRows.length) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    const updates: string[] = [];
    const values: any[] = [];

    if (body.name !== undefined && typeof body.name === 'string' && body.name.trim()) {
      updates.push('name = ?');
      values.push(body.name.trim());
    }

    if (body.assetTag !== undefined && typeof body.assetTag === 'string' && body.assetTag.trim()) {
      updates.push('asset_tag = ?');
      values.push(body.assetTag.trim());
    }

    if (body.serialNumber !== undefined && typeof body.serialNumber === 'string' && body.serialNumber.trim()) {
      updates.push('serial_number = ?');
      values.push(body.serialNumber.trim());
    }

    if (body.moduleId !== undefined && typeof body.moduleId === 'string' && body.moduleId.trim()) {
      updates.push('module_id = ?');
      values.push(body.moduleId.trim());
    }

    if (body.status !== undefined) {
      if (!isAssetStatus(body.status)) {
        return NextResponse.json({ error: 'Invalid asset status' }, { status: 400 });
      }
      updates.push('status = ?');
      values.push(body.status);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No valid fields provided for update' }, { status: 400 });
    }

    values.push(params.assetId);
    await pool.query(`UPDATE assets SET ${updates.join(', ')} WHERE id = ?`, values);

    const [rows] = await pool.query<RowDataPacket[]>(
      `${assetSelect} WHERE a.id = ? LIMIT 1`,
      [params.assetId]
    );
    return NextResponse.json(rows[0], { status: 200 });
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
      return NextResponse.json({ error: 'Asset tag or serial number already exists' }, { status: 409 });
    }
    console.error('Asset update error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
