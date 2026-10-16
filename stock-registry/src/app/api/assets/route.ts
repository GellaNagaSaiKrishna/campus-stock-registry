import { randomUUID } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from 'mysql2';
import pool from '@/lib/db';
import { getActorId } from '@/lib/identity';
import { isSuperAdmin } from '@/lib/users';
import { loadServerRbac } from '@/lib/rbac-server';
import { getEffectiveAccess } from '@/lib/rbac';

const ASSET_STATUSES = ['ACTIVE', 'IN_REPAIR', 'RETIRED', 'LOST'] as const;
type AssetStatus = (typeof ASSET_STATUSES)[number];

function isAssetStatus(value: unknown): value is AssetStatus {
  return typeof value === 'string' && ASSET_STATUSES.includes(value as AssetStatus);
}

function assetSelect() {
  return `SELECT a.id, a.name, a.asset_tag AS assetTag, a.serial_number AS serialNumber,
                 a.module_id AS moduleId, m.name AS departmentName, a.status,
                 a.purchase_date AS purchaseDate,
                 a.created_at AS createdAt,
                 a.updated_at AS updatedAt,
                 (
                   SELECT s.next_maintenance_date
                   FROM asset_maintenance_schedules s
                   WHERE s.asset_id = a.id AND s.status = 'SCHEDULED'
                   ORDER BY s.updated_at DESC LIMIT 1
                 ) AS nextMaintenanceDate
          FROM assets a
          LEFT JOIN modules m ON m.id = a.module_id`;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const conditions: string[] = [];
    const values: string[] = [];

    const actorId = getActorId(request);
    const superAdmin = isSuperAdmin(actorId);

    if (!superAdmin) {
      const { departments, grants, parentMap } = await loadServerRbac(actorId);
      const accessibleDeptIds = departments
        .filter((d) => getEffectiveAccess(actorId, d.id, grants, parentMap) !== null)
        .map((d) => d.id);

      if (accessibleDeptIds.length === 0) {
        return NextResponse.json([], { status: 200 });
      }

      conditions.push(`a.module_id IN (${accessibleDeptIds.map(() => '?').join(',')})`);
      values.push(...accessibleDeptIds);
    }

    const moduleId = searchParams.get('moduleId');
    const status = searchParams.get('status');
    if (moduleId) {
      conditions.push('a.module_id = ?');
      values.push(moduleId);
    }
    if (status) {
      if (!isAssetStatus(status)) {
        return NextResponse.json({ error: 'Invalid asset status' }, { status: 400 });
      }
      conditions.push('a.status = ?');
      values.push(status);
    }

    const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.query<RowDataPacket[]>(
      `${assetSelect()}${where} ORDER BY a.name ASC`,
      values
    );
    return NextResponse.json(rows, { status: 200 });
  } catch (error) {
    console.error('Asset query error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
  }

  const { name, assetTag, serialNumber, moduleId, status, purchaseDate } = body;
  if ([name, assetTag, serialNumber, moduleId].some(
    (value) => typeof value !== 'string' || !value.trim()
  )) {
    return NextResponse.json(
      { error: 'name, assetTag, serialNumber, and moduleId are required non-empty strings' },
      { status: 400 }
    );
  }
  if (status !== undefined && !isAssetStatus(status)) {
    return NextResponse.json({ error: 'Invalid asset status' }, { status: 400 });
  }
  if (purchaseDate !== undefined && purchaseDate !== null &&
      (typeof purchaseDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate))) {
    return NextResponse.json({ error: 'purchaseDate must be an ISO date' }, { status: 400 });
  }

  const id = randomUUID();
  try {
    await pool.query(
      `INSERT INTO assets
        (id, name, asset_tag, serial_number, module_id, status, purchase_date, purchase_cost)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        id,
        (name as string).trim(),
        (assetTag as string).trim(),
        (serialNumber as string).trim(),
        (moduleId as string).trim(),
        status ?? 'ACTIVE',
        purchaseDate ?? null,
      ]
    );
    const [rows] = await pool.query<RowDataPacket[]>(`${assetSelect()} WHERE a.id = ?`, [id]);
    return NextResponse.json(rows[0], { status: 201 });
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
      return NextResponse.json({ error: 'Asset tag or serial number already exists' }, { status: 409 });
    }
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      return NextResponse.json({ error: 'Department not found' }, { status: 404 });
    }
    console.error('Asset creation error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
