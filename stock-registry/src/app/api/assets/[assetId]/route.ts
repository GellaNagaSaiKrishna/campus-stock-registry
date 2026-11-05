import { NextRequest, NextResponse } from 'next/server';
import { RowDataPacket } from 'mysql2';
import pool from '@/lib/db';
import { ensureDepartment } from '@/lib/departments-server';
import { recordAuditLog } from '@/lib/audit';
import { purgeNotesForEntity } from '@/lib/entity-notes';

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
         DATE_FORMAT(a.purchase_date, '%Y-%m-%d') AS purchaseDate,
         a.created_at AS createdAt, a.updated_at AS updatedAt,
         (
           SELECT DATE_FORMAT(s.next_maintenance_date, '%Y-%m-%d')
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
      `${assetSelect} WHERE a.id = ? LIMIT 1`,
      [params.assetId]
    );
    if (!currentRows.length) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }
    const oldAsset = currentRows[0];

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

    const deptVal = body.department !== undefined ? body.department : body.moduleId;
    if (deptVal !== undefined && typeof deptVal === 'string' && deptVal.trim()) {
      const resolvedDeptId = await ensureDepartment(deptVal.trim());
      updates.push('module_id = ?');
      values.push(resolvedDeptId);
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
    const updatedAsset = rows[0];

    // Compute detailed changes for audit trail
    const changes: string[] = [];
    if (body.name !== undefined && body.name.trim() !== oldAsset.name) {
      changes.push(`Renamed from "${oldAsset.name}" to "${updatedAsset.name}"`);
    }
    if (body.status !== undefined && body.status !== oldAsset.status) {
      changes.push(`Status changed from ${oldAsset.status} to ${updatedAsset.status}`);
    }
    if (body.assetTag !== undefined && body.assetTag.trim() !== oldAsset.assetTag) {
      changes.push(`Asset tag changed from "${oldAsset.assetTag}" to "${updatedAsset.assetTag}"`);
    }
    if (body.serialNumber !== undefined && body.serialNumber.trim() !== oldAsset.serialNumber) {
      changes.push(`Serial number changed from "${oldAsset.serialNumber}" to "${updatedAsset.serialNumber}"`);
    }
    if (deptVal !== undefined && updatedAsset.moduleId !== oldAsset.moduleId) {
      changes.push(`Department changed from "${oldAsset.departmentName || oldAsset.moduleId}" to "${updatedAsset.departmentName || updatedAsset.moduleId}"`);
    }

    const performedBy = body.performedBy || request.headers.get('x-user-id') || 'Campus Staff';
    const isOnlyStatusChange = body.status !== undefined && body.status !== oldAsset.status && changes.length === 1;

    await recordAuditLog({
      action: isOnlyStatusChange ? 'ASSET_STATUS_CHANGED' : 'ASSET_UPDATED',
      entityType: 'ASSET',
      entityId: params.assetId,
      entityName: updatedAsset.name,
      performedBy,
      details: changes.length > 0 ? changes.join('; ') : 'Asset record updated',
    });

    return NextResponse.json(updatedAsset, { status: 200 });
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
      return NextResponse.json({ error: 'Asset tag or serial number already exists' }, { status: 409 });
    }
    console.error('Asset update error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const { searchParams } = new URL(request.url);
    const performedBy = searchParams.get('performedBy') || 'Campus Staff';

    const [rows] = await pool.query<RowDataPacket[]>(
      `${assetSelect} WHERE a.id = ? LIMIT 1`,
      [params.assetId]
    );
    if (!rows.length) {
      return NextResponse.json({ error: 'Asset not found' }, { status: 404 });
    }
    const asset = rows[0];

    await pool.query('DELETE FROM assets WHERE id = ?', [params.assetId]);
    await purgeNotesForEntity('ASSET', params.assetId);

    await recordAuditLog({
      action: 'ASSET_DELETED',
      entityType: 'ASSET',
      entityId: params.assetId,
      entityName: asset.name,
      performedBy,
      details: `Deleted asset "${asset.name}" (Tag: ${asset.assetTag}, SN: ${asset.serialNumber})`,
    });

    return NextResponse.json({ message: 'Asset deleted successfully' }, { status: 200 });
  } catch (err: any) {
    if (err && (err.code === 'ER_ROW_IS_REFERENCED_2' || err.code === 'ER_ROW_IS_REFERENCED')) {
      return NextResponse.json(
        { error: 'Cannot delete asset with existing maintenance history or active schedules' },
        { status: 409 }
      );
    }
    console.error('Asset delete error:', err);
    return NextResponse.json({ error: 'Database error deleting asset' }, { status: 500 });
  }
}
