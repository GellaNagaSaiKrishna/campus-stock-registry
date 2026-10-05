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
             module_id AS moduleId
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
    
    if (!body.name || !body.sku || !body.moduleId || !body.unit) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const newId = `item-${Date.now()}`;
    
    await pool.query(
      `INSERT INTO stock_items (id, module_id, sku, name, current_stock, min_threshold, unit, unit_cost) 
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        newId,
        body.moduleId,
        body.sku,
        body.name,
        body.currentStock || 0,
        body.minThreshold || 0,
        body.unit,
        body.unitCost || 0.0
      ]
    );

    return NextResponse.json({ success: true, id: newId }, { status: 201 });
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
      return NextResponse.json({ error: 'SKU already exists' }, { status: 409 });
    }
    return NextResponse.json({ error: 'Failed to create item' }, { status: 500 });
  }
}