import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const moduleId = searchParams.get('moduleId');
    const lowStockOnly = searchParams.get('lowStockOnly') === 'true';

    let sql = `
      SELECT id, name, sku, current_stock AS currentStock,
             min_threshold AS minThreshold, unit, unit_cost AS unitCost,
             module_id AS moduleId, type
      FROM stock_items
      WHERE 1=1
    `;
    const params: any[] = [];

    if (moduleId) {
      sql += ' AND module_id = ?';
      params.push(moduleId);
    }

    if (lowStockOnly) {
      sql += ' AND current_stock <= min_threshold';
    }

    sql += ' ORDER BY name ASC';

    const [rows] = await pool.query(sql, params);
    
    return NextResponse.json(rows, { status: 200 });
  } catch (error) {
    console.error("Database Error:", error);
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
    const unitCost = body.unitCost ?? 0;
    const type = body.type === 'ASSET' ? 'ASSET' : 'CONSUMABLE';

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

    if (typeof unitCost !== 'number' || !Number.isFinite(unitCost) || unitCost < 0) {
      return NextResponse.json(
        { error: 'unitCost must be a non-negative number' },
        { status: 400 }
      );
    }

    const newId = `item-${Date.now()}`;
    
    await pool.query(
      `INSERT INTO stock_items (id, module_id, sku, name, current_stock, min_threshold, unit, unit_cost, type) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId,
        body.moduleId.trim(),
        body.sku.trim(),
        body.name.trim(),
        currentStock,
        minThreshold,
        body.unit.trim(),
        unitCost,
        type
      ]
    );

    const [rows] = await pool.query(
      `SELECT id, name, sku, current_stock AS currentStock,
              min_threshold AS minThreshold, unit, unit_cost AS unitCost,
              module_id AS moduleId, type
       FROM stock_items WHERE id = ? LIMIT 1`,
      [newId]
    );

    return NextResponse.json((rows as object[])[0], { status: 201 });
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
      return NextResponse.json({ error: 'SKU already exists' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Failed to create item' }, { status: 500 });
  }
}