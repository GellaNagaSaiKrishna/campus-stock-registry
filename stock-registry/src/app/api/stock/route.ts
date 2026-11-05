import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { RowDataPacket } from 'mysql2';
import { recordAuditLog } from '@/lib/audit';
import { ensureDepartment } from '@/lib/departments-server';
import { isPlainObject, isValidUnsignedInt, MAX_MYSQL_INT } from '@/lib/validation';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const moduleId = searchParams.get('moduleId');
    const lowStockOnly = searchParams.get('lowStockOnly') === 'true';

    let sql = `
      SELECT s.id, s.name, s.sku, s.current_stock AS currentStock,
             s.min_threshold AS minThreshold, s.reorder_qty AS reorderQty,
             s.unit,
             s.module_id AS moduleId,
             m.name AS departmentName
      FROM stock_items s
      LEFT JOIN modules m ON m.id = s.module_id
      WHERE s.deleted_at IS NULL
    `;
    const params: any[] = [];

    if (moduleId) {
      sql += ' AND s.module_id = ?';
      params.push(moduleId);
    }

    if (lowStockOnly) {
      sql += ' AND s.current_stock <= s.min_threshold';
    }

    sql += ' ORDER BY s.name ASC';

    const [rows] = await pool.query<RowDataPacket[]>(sql, params);
    return NextResponse.json(rows, { status: 200 });
  } catch (error) {
    console.error('Database Error:', error);
    return NextResponse.json({ error: 'Failed to fetch inventory from database' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();

    if (!isPlainObject(body)) {
      return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
    }

    const requiredStringFields = ['name', 'sku', 'unit'] as const;
    for (const field of requiredStringFields) {
      if (typeof body[field] !== 'string' || !body[field].trim()) {
        return NextResponse.json(
          { error: `${field} must be a non-empty string` },
          { status: 400 }
        );
      }
    }

    const rawDept = typeof body.department === 'string'
      ? body.department
      : (typeof body.moduleId === 'string'
          ? body.moduleId
          : (body.department === undefined && body.moduleId === undefined ? 'General' : null));
    if (!rawDept || !rawDept.trim()) {
      return NextResponse.json(
        { error: 'department must be a non-empty string' },
        { status: 400 }
      );
    }
    const deptInput = rawDept.trim();

    const currentStock = body.currentStock ?? 0;
    const minThreshold = body.minThreshold ?? 0;
    const reorderQty = body.reorderQty ?? 1;

    if (!isValidUnsignedInt(currentStock, 0, MAX_MYSQL_INT)) {
      return NextResponse.json(
        { error: 'currentStock must be a non-negative integer within valid range' },
        { status: 400 }
      );
    }

    if (!isValidUnsignedInt(minThreshold, 0, MAX_MYSQL_INT)) {
      return NextResponse.json(
        { error: 'minThreshold must be a non-negative integer within valid range' },
        { status: 400 }
      );
    }

    if (!isValidUnsignedInt(reorderQty, 1, MAX_MYSQL_INT)) {
      return NextResponse.json(
        { error: 'reorderQty must be a positive integer within valid range' },
        { status: 400 }
      );
    }

    const sku = (body.sku as string).trim();
    const name = (body.name as string).trim();
    const unit = (body.unit as string).trim();

    const newId = `item-${Date.now()}`;
    const resolvedDeptId = await ensureDepartment(deptInput);

    await pool.query(
      `INSERT INTO stock_items (id, module_id, sku, name, current_stock, min_threshold, reorder_qty, unit, unit_cost) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        newId,
        resolvedDeptId,
        sku,
        name,
        currentStock,
        minThreshold,
        reorderQty,
        unit,
      ]
    );

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT s.id, s.name, s.sku, s.current_stock AS currentStock,
              s.min_threshold AS minThreshold, s.reorder_qty AS reorderQty,
              s.unit,
              s.module_id AS moduleId,
              m.name AS departmentName
       FROM stock_items s
       LEFT JOIN modules m ON m.id = s.module_id
       WHERE s.id = ? LIMIT 1`,
      [newId]
    );

    const newItem = rows[0];
    const performedBy = typeof body.performedBy === 'string' && body.performedBy.trim() ? body.performedBy.trim() : 'Campus Staff';

    await recordAuditLog({
      action: 'STOCK_CREATED',
      entityType: 'STOCK_ITEM',
      entityId: newId,
      entityName: newItem.name,
      performedBy,
      details: `Created new item SKU ${newItem.sku} with initial balance of ${currentStock} ${newItem.unit}`,
    });

    return NextResponse.json(newItem, { status: 201 });
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
      return NextResponse.json({ error: 'SKU already exists' }, { status: 409 });
    }
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      return NextResponse.json({ error: 'Department does not exist' }, { status: 404 });
    }
    console.error('Stock Item Creation Error:', error);
    return NextResponse.json({ error: 'Failed to create item' }, { status: 500 });
  }
}