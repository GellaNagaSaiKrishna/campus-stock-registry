import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { RowDataPacket } from 'mysql2';
import { getActorId } from '@/lib/identity';
import { isSuperAdmin } from '@/lib/users';
import { loadServerRbac } from '@/lib/rbac-server';
import { getEffectiveAccess } from '@/lib/rbac';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const moduleId = searchParams.get('moduleId');
    const lowStockOnly = searchParams.get('lowStockOnly') === 'true';

    const actorId = getActorId(request);
    const superAdmin = isSuperAdmin(actorId);

    let sql = `
      SELECT s.id, s.name, s.sku, s.current_stock AS currentStock,
             s.min_threshold AS minThreshold, s.reorder_qty AS reorderQty,
             s.unit,
             s.module_id AS moduleId,
             m.name AS departmentName
      FROM stock_items s
      LEFT JOIN modules m ON m.id = s.module_id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (!superAdmin) {
      const { departments, grants, parentMap } = await loadServerRbac(actorId);
      const accessibleDeptIds = departments
        .filter((d) => getEffectiveAccess(actorId, d.id, grants, parentMap) !== null)
        .map((d) => d.id);

      if (accessibleDeptIds.length === 0) {
        return NextResponse.json([], { status: 200 });
      }

      if (moduleId && !accessibleDeptIds.includes(moduleId)) {
        return NextResponse.json([], { status: 200 });
      }

      sql += ` AND s.module_id IN (${accessibleDeptIds.map(() => '?').join(',')})`;
      params.push(...accessibleDeptIds);
    } else if (moduleId) {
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

    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Request body must be a JSON object' }, { status: 400 });
    }

    const requiredStringFields = ['name', 'sku', 'moduleId', 'unit'] as const;
    for (const field of requiredStringFields) {
      if (typeof body[field] !== 'string' || !body[field].trim()) {
        return NextResponse.json(
          { error: `${field} must be a non-empty string` },
          { status: 400 }
        );
      }
    }

    const currentStock = body.currentStock ?? 0;
    const minThreshold = body.minThreshold ?? 0;
    const reorderQty = body.reorderQty ?? 1;

    if (!Number.isInteger(currentStock) || currentStock < 0) {
      return NextResponse.json(
        { error: 'currentStock must be a non-negative integer' },
        { status: 400 }
      );
    }

    if (!Number.isInteger(minThreshold) || minThreshold < 0) {
      return NextResponse.json(
        { error: 'minThreshold must be a non-negative integer' },
        { status: 400 }
      );
    }

    if (!Number.isInteger(reorderQty) || reorderQty <= 0) {
      return NextResponse.json(
        { error: 'reorderQty must be a positive integer' },
        { status: 400 }
      );
    }

    const newId = `item-${Date.now()}`;

    await pool.query(
      `INSERT INTO stock_items (id, module_id, sku, name, current_stock, min_threshold, reorder_qty, unit, unit_cost) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      [
        newId,
        body.moduleId.trim(),
        body.sku.trim(),
        body.name.trim(),
        currentStock,
        minThreshold,
        reorderQty,
        body.unit.trim(),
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

    return NextResponse.json(rows[0], { status: 201 });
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