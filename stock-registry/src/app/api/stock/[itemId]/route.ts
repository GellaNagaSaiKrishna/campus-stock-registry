import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { RowDataPacket } from 'mysql2';
import { recycleStockItem } from '@/lib/recycle-bin';
import { recordAuditLog } from '@/lib/audit';
import { ensureDepartment } from '@/lib/departments-server';
import { isPlainObject, isValidUnsignedInt, MAX_MYSQL_INT } from '@/lib/validation';

interface RouteContext {
  params: { itemId: string; };
}

const itemSelect = `
  SELECT s.id, s.name, s.sku, s.current_stock AS currentStock,
         s.min_threshold AS minThreshold, s.reorder_qty AS reorderQty,
         s.unit, s.unit_cost AS unitCost,
         s.module_id AS moduleId,
         m.name AS departmentName
  FROM stock_items s
  LEFT JOIN modules m ON m.id = s.module_id
`;

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { itemId } = params;
    const [rows] = await pool.query<RowDataPacket[]>(
      `${itemSelect} WHERE s.id = ? AND s.deleted_at IS NULL LIMIT 1`,
      [itemId]
    );

    if (!rows.length) {
      return NextResponse.json({ error: 'Stock item not found or has been moved to Recycle Bin' }, { status: 404 });
    }
    return NextResponse.json(rows[0], { status: 200 });
  } catch (error) {
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, { params }: RouteContext) {
  try {
    const { itemId } = params;
    const body = await request.json();

    if (!isPlainObject(body)) {
      return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
    }

    const updates: string[] = [];
    const values: any[] = [];
    const fieldMappings = [
      { requestField: 'name', column: 'name', validate: (value: unknown) => typeof value === 'string' && Boolean(value.trim()) },
      { requestField: 'sku', column: 'sku', validate: (value: unknown) => typeof value === 'string' && Boolean(value.trim()) },
      { requestField: 'moduleId', column: 'module_id', validate: (value: unknown) => typeof value === 'string' && Boolean(value.trim()) },
      { requestField: 'unit', column: 'unit', validate: (value: unknown) => typeof value === 'string' && Boolean(value.trim()) },
      { requestField: 'minThreshold', column: 'min_threshold', validate: (value: unknown) => isValidUnsignedInt(value, 0, MAX_MYSQL_INT) },
      { requestField: 'reorderQty', column: 'reorder_qty', validate: (value: unknown) => isValidUnsignedInt(value, 1, MAX_MYSQL_INT) },
      { requestField: 'unitCost', column: 'unit_cost', validate: (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 99_999_999.99 },
    ] as const;

    const deptInput = body.department !== undefined ? body.department : body.moduleId;
    if (deptInput !== undefined) {
      if (typeof deptInput !== 'string' || !deptInput.trim()) {
        return NextResponse.json({ error: 'department must be a non-empty string' }, { status: 400 });
      }
      const resolvedDeptId = await ensureDepartment(deptInput.trim());
      updates.push('module_id = ?');
      values.push(resolvedDeptId);
    }

    for (const { requestField, column, validate } of fieldMappings) {
      if (requestField === 'moduleId') continue; // Handled above with ensureDepartment
      if (body[requestField] !== undefined) {
        const val = body[requestField];
        if (!validate(val)) {
          return NextResponse.json(
            { error: `${requestField} has an invalid value` },
            { status: 400 }
          );
        }

        updates.push(`${column} = ?`);
        values.push(
          typeof val === 'string'
            ? val.trim()
            : val
        );
      }
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No valid fields provided for update' }, { status: 400 });
    }

    values.push(itemId);
    await pool.query(`UPDATE stock_items SET ${updates.join(', ')} WHERE id = ?`, values);

    const [rows] = await pool.query<RowDataPacket[]>(
      `${itemSelect} WHERE s.id = ? LIMIT 1`,
      [itemId]
    );

    if (!rows.length) {
      return NextResponse.json({ error: 'Stock item not found' }, { status: 404 });
    }

    const updatedItem = rows[0];
    const performedBy = typeof body.performedBy === 'string' && body.performedBy.trim() ? body.performedBy.trim() : 'Campus Staff';

    await recordAuditLog({
      action: 'STOCK_UPDATED',
      entityType: 'STOCK_ITEM',
      entityId: itemId,
      entityName: updatedItem.name,
      performedBy,
      details: `Updated attributes: ${Object.keys(body).filter((k) => k !== 'performedBy').join(', ')}`,
    });

    return NextResponse.json(updatedItem, { status: 200 });
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
      return NextResponse.json({ error: 'SKU already exists' }, { status: 409 });
    }
    if (error instanceof SyntaxError) {
      return NextResponse.json({ error: 'Invalid JSON body provided' }, { status: 400 });
    }
    return NextResponse.json({ error: 'Database error during update' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const { itemId } = params;
    const { searchParams } = new URL(request.url);
    const performedBy = searchParams.get('performedBy') || 'Campus Staff';

    // Retrieve item name if available for audit trail
    let itemName = itemId;
    try {
      const [rows] = await pool.query<RowDataPacket[]>(
        'SELECT name FROM stock_items WHERE id = ? LIMIT 1',
        [itemId]
      );
      if (rows.length > 0) itemName = rows[0].name;
    } catch {
      // fallback
    }

    // Soft-delete to 30-day Recycle Bin
    await recycleStockItem(itemId, performedBy, itemName);

    return NextResponse.json(
      {
        message: 'Item moved to Recycle Bin. It will be permanently removed after 30 days.',
        id: itemId,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error('Stock item deletion error:', error);
    return NextResponse.json({ error: 'Database error during deletion' }, { status: 500 });
  }
}
