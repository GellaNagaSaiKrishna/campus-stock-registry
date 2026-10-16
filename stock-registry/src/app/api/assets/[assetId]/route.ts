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

const assetSelect = `SELECT id, name, asset_tag AS assetTag, serial_number AS serialNumber,
  module_id AS moduleId, status, purchase_date AS purchaseDate,
  purchase_cost AS purchaseCost, created_at AS createdAt, updated_at AS updatedAt
  FROM assets`;

export async function GET(_request: NextRequest, { params }: RouteContext) {
  try {
    const [rows] = await pool.query<RowDataPacket[]>(`${assetSelect} WHERE id = ? LIMIT 1`, [params.assetId]);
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
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  const keys = Object.keys(body);
  if (keys.length !== 1 || keys[0] !== 'status' || !isAssetStatus(body.status)) {
    return NextResponse.json(
      { error: 'Only a valid status may be updated' },
      { status: 400 }
    );
  }

  try {
    const [currentRows] = await pool.query<RowDataPacket[]>(
      'SELECT status FROM assets WHERE id = ? LIMIT 1',
      [params.assetId]
    );
    if (!currentRows.length) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }

    const currentStatus = currentRows[0].status as AssetStatus;
    if (currentStatus === 'RETIRED' || currentStatus === 'LOST') {
      return NextResponse.json(
        { error: 'Retired or lost assets cannot change status' },
        { status: 422 }
      );
    }

    await pool.query('UPDATE assets SET status = ? WHERE id = ?', [body.status, params.assetId]);
    const [rows] = await pool.query<RowDataPacket[]>(`${assetSelect} WHERE id = ? LIMIT 1`, [params.assetId]);
    return NextResponse.json(rows[0], { status: 200 });
  } catch (error) {
    console.error('Asset update error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
