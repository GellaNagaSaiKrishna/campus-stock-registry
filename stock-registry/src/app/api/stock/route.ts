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
    const newItem = {
      id: `item-${Date.now()}`,
      name: body.name || 'New Infrastructure Stock Item',
      sku: body.sku || `SKU-${Date.now().toString().slice(-6)}`,
      currentStock: typeof body.currentStock === 'number' ? body.currentStock : 0,
      minThreshold: typeof body.minThreshold === 'number' ? body.minThreshold : 10,
      unit: body.unit || 'units',
      unitCost: typeof body.unitCost === 'number' ? body.unitCost : 0.0,
      moduleId: body.moduleId || 'mod-masonry',
    };
    return NextResponse.json(newItem, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }
}