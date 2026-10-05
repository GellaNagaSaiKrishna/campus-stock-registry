import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { RowDataPacket } from 'mysql2';

interface RouteContext {
  params: { itemId: string; };
}

export async function GET(request: NextRequest, { params }: RouteContext) {
  try {
    const { itemId } = params;
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, name, sku, current_stock AS currentStock,
              min_threshold AS minThreshold, unit, unit_cost AS unitCost,
              module_id AS moduleId
       FROM stock_items WHERE id = ? LIMIT 1`,
      [itemId]
    );

    if (!rows.length) {
      return NextResponse.json({ error: 'Stock item not found' }, { status: 404 });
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
    
    const updates: string[] = [];
    const values: any[] = [];
    const allowedFields = ['name', 'sku', 'min_threshold', 'unit', 'unit_cost', 'module_id'];
    
    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(body[field]);
      }
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No valid fields provided for update' }, { status: 400 });
    }

    values.push(itemId);
    await pool.query(`UPDATE stock_items SET ${updates.join(', ')} WHERE id = ?`, values);

    return NextResponse.json({ success: true, itemId }, { status: 200 });
  } catch (error) {
    return NextResponse.json({ error: 'Database error during update' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: RouteContext) {
  try {
    const { itemId } = params;
    
    // Prevent deletion if the item has an existing ledger history
    const [txRows] = await pool.query<RowDataPacket[]>(
      'SELECT COUNT(*) as count FROM stock_transactions WHERE item_id = ?', 
      [itemId]
    );
    
    if (txRows[0].count > 0) {
       return NextResponse.json({ error: 'Cannot delete item with transaction history.' }, { status: 409 });
    }
    
    await pool.query('DELETE FROM stock_items WHERE id = ?', [itemId]);
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    return NextResponse.json({ error: 'Database error during deletion' }, { status: 500 });
  }
}