import { NextRequest, NextResponse } from 'next/server';

export type TransactionType = 'RESTOCK' | 'ISSUE' | 'ADJUST' | 'SCRAP';

export interface StockTransactionInput {
  type: TransactionType;
  quantity: number;
  referenceId?: string;
  notes?: string;
}

export interface StockTransactionRecord {
  id: string;
  itemId: string;
  type: TransactionType;
  quantity: number;
  balanceBefore: number;
  balanceAfter: number;
  performedBy: string;
  referenceId?: string;
  notes?: string;
  createdAt: string;
}

interface RouteContext {
  params: {
    itemId: string;
  };
}

/**
 * POST /api/stock/[itemId]/transactions
 * Reads body: { type: 'RESTOCK'|'ISSUE'|'ADJUST'|'SCRAP', quantity: number, referenceId?: string, notes?: string }
 * Validates quantity > 0 (returns 400 if not).
 * Returns 201 with mock transaction record.
 */
export async function POST(
  request: NextRequest,
  { params }: RouteContext
) {
  const { itemId } = params;

  try {
    const body: Partial<StockTransactionInput> = await request.json();
    const { type, quantity, referenceId, notes } = body;

    // Validation: quantity must be a positive number greater than 0
    if (typeof quantity !== 'number' || isNaN(quantity) || quantity <= 0) {
      return NextResponse.json(
        { error: 'Invalid quantity: quantity must be a number greater than 0.' },
        { status: 400 }
      );
    }

    // Validation: transaction type must be one of the supported enum variants
    const validTypes: TransactionType[] = ['RESTOCK', 'ISSUE', 'ADJUST', 'SCRAP'];
    if (!type || !validTypes.includes(type)) {
      return NextResponse.json(
        {
          error: `Invalid transaction type '${type}'. Allowed types are: ${validTypes.join(', ')}.`,
        },
        { status: 400 }
      );
    }

    // Mock stock balances calculation
    const balanceBefore = 100;
    let balanceAfter = balanceBefore;

    switch (type) {
      case 'RESTOCK':
        balanceAfter = balanceBefore + quantity;
        break;
      case 'ISSUE':
      case 'SCRAP':
        balanceAfter = Math.max(0, balanceBefore - quantity);
        break;
      case 'ADJUST':
        balanceAfter = quantity;
        break;
    }

    // TODO: Real DB Integration (MySQL 8.0 + InnoDB Transaction):
    // 1. Acquire dedicated connection from pool: const conn = await pool.getConnection();
    // 2. await conn.beginTransaction();
    // 3. Row-level locking to prevent race conditions & negative stock:
    //    const [rows] = await conn.execute<RowDataPacket[]>(
    //      'SELECT current_stock, min_threshold FROM stock_items WHERE id = ? FOR UPDATE',
    //      [itemId]
    //    );
    //    if (!rows.length) {
    //      await conn.rollback();
    //      conn.release();
    //      return NextResponse.json({ error: 'Item not found' }, { status: 404 });
    //    }
    //    const currentBalance = rows[0].current_stock;
    // 4. Negative inventory prevention:
    //    if ((type === 'ISSUE' || type === 'SCRAP') && currentBalance < quantity) {
    //      await conn.rollback();
    //      conn.release();
    //      return NextResponse.json({ error: 'Insufficient stock available' }, { status: 422 });
    //    }
    // 5. Compute newBalance and persist immutable audit record:
    //    INSERT INTO stock_transactions (id, item_id, type, quantity, balance_before, balance_after, reference_id, notes, performed_by, created_at)
    //    VALUES (UUID(), ?, ?, ?, ?, ?, ?, ?, ?, NOW());
    // 6. Atomically update item current stock:
    //    UPDATE stock_items SET current_stock = ? WHERE id = ?;
    // 7. Check if newBalance <= min_threshold -> flag low stock alert.
    // 8. await conn.commit();
    // 9. conn.release();

    const mockTransaction: StockTransactionRecord = {
      id: `tx-${Date.now()}`,
      itemId,
      type,
      quantity,
      balanceBefore,
      balanceAfter,
      performedBy: 'usr-supervisor-01', // TODO: Replace with getCurrentUser().id from SuperApp identity
      referenceId: referenceId || undefined,
      notes: notes || undefined,
      createdAt: new Date().toISOString(),
    };

    return NextResponse.json(mockTransaction, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }
}
