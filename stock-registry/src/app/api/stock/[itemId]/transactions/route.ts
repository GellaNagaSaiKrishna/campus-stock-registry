import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { RowDataPacket } from 'mysql2';

export type TransactionType = 'RESTOCK' | 'ISSUE' | 'ADJUST' | 'SCRAP';

interface RouteContext {
  params: {
    itemId: string;
  };
}

export async function POST(
  request: NextRequest,
  { params }: RouteContext
) {
  const { itemId } = params;
  let conn;

  try {
    const body = await request.json();
    const { type, quantity, referenceId, notes } = body;

    if (typeof quantity !== 'number' || isNaN(quantity) || quantity <= 0) {
      return NextResponse.json(
        { error: 'Invalid quantity: must be a number greater than 0.' },
        { status: 400 }
      );
    }

    const validTypes: TransactionType[] = ['RESTOCK', 'ISSUE', 'ADJUST', 'SCRAP'];
    if (!type || !validTypes.includes(type)) {
      return NextResponse.json(
        { error: `Invalid transaction type. Allowed: ${validTypes.join(', ')}.` },
        { status: 400 }
      );
    }

    // 1. Acquire a dedicated connection for the transaction
    conn = await pool.getConnection();
    await conn.beginTransaction();

    // 2. Lock the specific item row to prevent race conditions
    const [rows] = await conn.execute<RowDataPacket[]>(
      'SELECT current_stock, min_threshold FROM stock_items WHERE id = ? FOR UPDATE',
      [itemId]
    );

    if (!rows.length) {
      await conn.rollback();
      conn.release();
      return NextResponse.json({ error: 'Item not found in database.' }, { status: 404 });
    }

    const currentBalance = rows[0].current_stock;
    let newBalance = currentBalance;

    // 3. Compute new balance
    switch (type) {
      case 'RESTOCK':
        newBalance = currentBalance + quantity;
        break;
      case 'ISSUE':
      case 'SCRAP':
        newBalance = currentBalance - quantity;
        break;
      case 'ADJUST':
        newBalance = quantity;
        break;
    }

    // 4. Prevent negative inventory
    if (newBalance < 0) {
      await conn.rollback();
      conn.release();
      return NextResponse.json(
        { error: 'Insufficient stock available for this transaction.' },
        { status: 422 }
      );
    }

    // 5. Insert immutable audit ledger record
    await conn.execute(
      `INSERT INTO stock_transactions 
       (id, item_id, type, quantity, balance_before, balance_after, performed_by, reference_id, notes, created_at) 
       VALUES (UUID(), ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        itemId, 
        type, 
        quantity, 
        currentBalance, 
        newBalance, 
        'usr-supervisor-01', // Static for now, will map to SuperApp JWT later
        referenceId || null, 
        notes || null
      ]
    );

    // 6. Update the master stock level
    await conn.execute(
      'UPDATE stock_items SET current_stock = ? WHERE id = ?',
      [newBalance, itemId]
    );

    // 7. Commit changes
    await conn.commit();
    conn.release();

    return NextResponse.json({
      success: true,
      itemId,
      type,
      balanceBefore: currentBalance,
      balanceAfter: newBalance
    }, { status: 201 });

  } catch (error) {
    // Failsafe: Rollback any partial changes if the server crashes
    if (conn) {
      await conn.rollback();
      conn.release();
    }
    console.error('Transaction Failed:', error);
    return NextResponse.json(
      { error: 'Internal server error during transaction processing.' },
      { status: 500 }
    );
  }
}