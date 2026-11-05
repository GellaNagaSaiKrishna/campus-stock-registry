import pool from './db';
import { recordAuditLog } from './audit';
import { purgeNotesForEntity } from './entity-notes';
import type { RecycledItem, ConsumableItem } from './types';
import { RowDataPacket } from 'mysql2';

declare global {
  // eslint-disable-next-line no-var
  var __memoryRecycleBin: RecycledItem[] | undefined;
}

if (!global.__memoryRecycleBin) {
  // Initial sample item in recycle bin for demonstration
  global.__memoryRecycleBin = [
    {
      id: 'item-recycled-sample',
      name: 'Decommissioned Hydraulic Hand Jack 2T',
      sku: 'CIV-TLS-099',
      currentStock: 0,
      minThreshold: 1,
      reorderQty: 2,
      unit: 'Units',
      moduleId: 'mod-civil',
      departmentName: 'Civil Engineering',
      deletedAt: new Date(Date.now() - 3600000 * 24 * 4).toISOString(), // Deleted 4 days ago
      daysRemaining: 26,
    },
  ];
}

export async function getRecycledItems(): Promise<RecycledItem[]> {
  try {
    // 1. Auto-purge items older than 30 days (ledger entries and notes first, to satisfy foreign keys)
    const [expired] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM stock_items WHERE deleted_at IS NOT NULL AND deleted_at < DATE_SUB(NOW(), INTERVAL 30 DAY)'
    );
    for (const r of expired) {
      await pool.query('DELETE FROM stock_transactions WHERE item_id = ?', [r.id]);
      await purgeNotesForEntity('STOCK_ITEM', r.id);
      await pool.query('DELETE FROM stock_items WHERE id = ?', [r.id]);
    }

    // 2. Fetch all soft-deleted items
    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT s.id, s.name, s.sku, s.current_stock AS currentStock,
             s.min_threshold AS minThreshold, s.reorder_qty AS reorderQty,
             s.unit, s.unit_cost AS unitCost, s.module_id AS moduleId,
             m.name AS departmentName, s.deleted_at AS deletedAt,
             GREATEST(0, 30 - DATEDIFF(NOW(), s.deleted_at)) AS daysRemaining
      FROM stock_items s
      LEFT JOIN modules m ON m.id = s.module_id
      WHERE s.deleted_at IS NOT NULL
      ORDER BY s.deleted_at DESC
    `);

    if (rows && rows.length >= 0) {
      return rows.map((r: any) => ({
        id: r.id,
        name: r.name,
        sku: r.sku,
        currentStock: r.currentStock,
        minThreshold: r.minThreshold,
        reorderQty: r.reorderQty,
        unit: r.unit,
        unitCost: r.unitCost,
        moduleId: r.moduleId,
        departmentName: r.departmentName || r.moduleId,
        deletedAt: r.deletedAt instanceof Date ? r.deletedAt.toISOString() : String(r.deletedAt),
        daysRemaining: Number(r.daysRemaining ?? 30),
      }));
    }
  } catch (err) {
    console.warn('[RecycleBin] Database read fallback to in-memory store:', (err as Error).message);
  }

  // Fallback to memory
  return (global.__memoryRecycleBin || []).map((item) => {
    const elapsedDays = Math.floor(
      (Date.now() - new Date(item.deletedAt).getTime()) / (1000 * 60 * 60 * 24)
    );
    return {
      ...item,
      daysRemaining: Math.max(0, 30 - elapsedDays),
    };
  });
}

export async function recycleStockItem(itemId: string, performedBy: string, itemName?: string): Promise<boolean> {
  const deletedAt = new Date().toISOString();

  // Try DB soft delete
  try {
    await pool.query(
      'UPDATE stock_items SET deleted_at = NOW() WHERE id = ?',
      [itemId]
    );
  } catch (err) {
    console.warn('[RecycleBin] DB soft delete skipped:', (err as Error).message);
  }

  // Update memory
  if (global.__memoryRecycleBin) {
    global.__memoryRecycleBin.unshift({
      id: itemId,
      name: itemName || `Stock Item ${itemId}`,
      sku: 'RECYCLED',
      currentStock: 0,
      minThreshold: 0,
      unit: 'Units',
      moduleId: 'mod-general',
      deletedAt,
      daysRemaining: 30,
    });
  }

  await recordAuditLog({
    action: 'STOCK_RECYCLED',
    entityType: 'STOCK_ITEM',
    entityId: itemId,
    entityName: itemName || itemId,
    performedBy,
    details: 'Moved to Recycle Bin (retained for 30 days before permanent purge)',
  });

  return true;
}

export async function restoreStockItem(itemId: string, performedBy: string): Promise<boolean> {
  let restoredName: string = itemId;
  let didRestore = false;

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT name FROM stock_items WHERE id = ? AND deleted_at IS NOT NULL LIMIT 1',
      [itemId]
    );
    if (rows.length > 0) {
      restoredName = rows[0].name;
      const [res]: any = await pool.query(
        'UPDATE stock_items SET deleted_at = NULL WHERE id = ? AND deleted_at IS NOT NULL',
        [itemId]
      );
      if (res && res.affectedRows > 0) didRestore = true;
    }
  } catch (err) {
    console.warn('[RecycleBin] DB restore skipped:', (err as Error).message);
  }

  if (global.__memoryRecycleBin) {
    const found = global.__memoryRecycleBin.find((i) => i.id === itemId);
    if (found) {
      restoredName = found.name;
      global.__memoryRecycleBin = global.__memoryRecycleBin.filter((i) => i.id !== itemId);
      didRestore = true;
    }
  }

  if (!didRestore) {
    return false;
  }

  await recordAuditLog({
    action: 'STOCK_RESTORED',
    entityType: 'STOCK_ITEM',
    entityId: itemId,
    entityName: restoredName,
    performedBy,
    details: 'Restored from Recycle Bin to active inventory registry',
  });

  return true;
}

export async function permanentlyDeleteItem(itemId: string, performedBy: string): Promise<boolean> {
  let deletedName = itemId;

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT name FROM stock_items WHERE id = ? LIMIT 1',
      [itemId]
    );
    if (rows.length > 0) deletedName = rows[0].name;

    // Remove transactions and notes first to avoid foreign key issues and orphans
    await pool.query('DELETE FROM stock_transactions WHERE item_id = ?', [itemId]);
    await purgeNotesForEntity('STOCK_ITEM', itemId);
    await pool.query('DELETE FROM stock_items WHERE id = ?', [itemId]);
  } catch (err) {
    console.warn('[RecycleBin] DB permanent delete skipped:', (err as Error).message);
  }

  if (global.__memoryRecycleBin) {
    const found = global.__memoryRecycleBin.find((i) => i.id === itemId);
    if (found) deletedName = found.name;
    global.__memoryRecycleBin = global.__memoryRecycleBin.filter((i) => i.id !== itemId);
  }

  await recordAuditLog({
    action: 'STOCK_PERMANENTLY_DELETED',
    entityType: 'STOCK_ITEM',
    entityId: itemId,
    entityName: deletedName,
    performedBy,
    details: 'Permanently purged from database, transaction ledger, and item notes',
  });

  return true;
}

export async function emptyRecycleBin(performedBy: string): Promise<number> {
  let count = 0;
  let dbSuccess = false;

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM stock_items WHERE deleted_at IS NOT NULL'
    );
    count = rows.length;
    for (const r of rows) {
      await pool.query('DELETE FROM stock_transactions WHERE item_id = ?', [r.id]);
      await purgeNotesForEntity('STOCK_ITEM', r.id);
    }
    await pool.query('DELETE FROM stock_items WHERE deleted_at IS NOT NULL');
    dbSuccess = true;
  } catch (err) {
    console.warn('[RecycleBin] DB empty skipped:', (err as Error).message);
  }

  if (global.__memoryRecycleBin) {
    if (!dbSuccess) {
      count = global.__memoryRecycleBin.length;
    }
    global.__memoryRecycleBin = [];
  }

  await recordAuditLog({
    action: 'RECYCLE_BIN_EMPTIED',
    entityType: 'SYSTEM',
    entityId: 'recycle-bin',
    entityName: 'Recycle Bin',
    performedBy,
    details: `Emptied all ${count} items permanently from Recycle Bin`,
  });

  return count;
}

// Re-export Item Notes Recycle Bin operations
export {
  getRecycledEntityNotes,
  restoreEntityNote,
  permanentlyDeleteEntityNote,
  emptyRecycledEntityNotes,
} from './entity-notes';

// Re-export Calendar Event Recycle Bin operations
export {
  getRecycledCalendarEvents,
  restoreCalendarEvent,
  permanentlyDeleteCalendarEvent,
  emptyRecycledCalendarEvents,
} from './calendar-bin';

// Re-export Ledger Entry Recycle Bin operations
export {
  getRecycledTransactions,
  restoreTransaction,
  permanentlyDeleteTransaction,
  emptyRecycledTransactions,
} from './ledger';
