import { randomUUID } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from 'mysql2';
import pool from '@/lib/db';
import { ensureDepartment } from '@/lib/departments-server';
import { isPlainObject, isValidDateKey } from '@/lib/validation';
import { recordAuditLog } from '@/lib/audit';

const ASSET_STATUSES = ['ACTIVE', 'IN_REPAIR', 'RETIRED', 'LOST'] as const;
type AssetStatus = (typeof ASSET_STATUSES)[number];

function isAssetStatus(value: unknown): value is AssetStatus {
  return typeof value === 'string' && ASSET_STATUSES.includes(value as AssetStatus);
}

function assetSelect() {
  return `SELECT a.id, a.name, a.asset_tag AS assetTag, a.serial_number AS serialNumber,
                 a.module_id AS moduleId, m.name AS departmentName, a.status,
                 DATE_FORMAT(a.purchase_date, '%Y-%m-%d') AS purchaseDate,
                 a.created_at AS createdAt,
                 a.updated_at AS updatedAt,
                 (
                   SELECT DATE_FORMAT(s.next_maintenance_date, '%Y-%m-%d')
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

    if (!isPlainObject(body)) {
      return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
    }

    const { name, assetTag, serialNumber, moduleId, department, status, purchaseDate, purchaseCost } = body;
    const rawDept = typeof department === 'string' ? department : (typeof moduleId === 'string' ? moduleId : null);
    const deptInput = rawDept ? rawDept.trim() : null;

    if ([name, assetTag, serialNumber].some(
      (value) => typeof value !== 'string' || !value.trim()
    ) || !deptInput) {
      return NextResponse.json(
        { error: 'name, assetTag, serialNumber, and department are required non-empty strings' },
        { status: 400 }
      );
    }
    if (status !== undefined && !isAssetStatus(status)) {
      return NextResponse.json({ error: 'Invalid asset status' }, { status: 400 });
    }
    if (purchaseDate !== undefined && purchaseDate !== null &&
        (typeof purchaseDate !== 'string' || !isValidDateKey(purchaseDate))) {
      return NextResponse.json({ error: 'purchaseDate must be an ISO date' }, { status: 400 });
    }
    if (purchaseCost !== undefined && purchaseCost !== null &&
        (typeof purchaseCost !== 'number' || !Number.isFinite(purchaseCost) || purchaseCost < 0 || purchaseCost > 99_999_999.99)) {
      return NextResponse.json({ error: 'purchaseCost must be a valid non-negative number' }, { status: 400 });
    }

  const id = randomUUID();
  try {
    const resolvedDeptId = await ensureDepartment(deptInput);

    await pool.query(
      `INSERT INTO assets
        (id, name, asset_tag, serial_number, module_id, status, purchase_date, purchase_cost)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL)`,
      [
        id,
        (name as string).trim(),
        (assetTag as string).trim(),
        (serialNumber as string).trim(),
        resolvedDeptId,
        status ?? 'ACTIVE',
        purchaseDate ?? null,
      ]
    );
    const [rows] = await pool.query<RowDataPacket[]>(`${assetSelect()} WHERE a.id = ?`, [id]);
    const createdAsset = rows[0];

    const performedBy =
      (typeof body.performedBy === 'string' && body.performedBy.trim()) ||
      request.headers.get('x-user-id') ||
      'Campus Staff';
    await recordAuditLog({
      action: 'ASSET_CREATED',
      entityType: 'ASSET',
      entityId: id,
      entityName: createdAsset.name,
      performedBy,
      details: `Registered asset "${createdAsset.name}" (Tag: ${createdAsset.assetTag}, SN: ${createdAsset.serialNumber}, Status: ${createdAsset.status}, Dept: ${createdAsset.departmentName || deptInput})`,
    });

    return NextResponse.json(createdAsset, { status: 201 });
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
      return NextResponse.json({ error: 'Asset tag or serial number already exists' }, { status: 409 });
    }
    console.error('Asset creation error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
