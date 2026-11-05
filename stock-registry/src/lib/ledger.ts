import type { PoolConnection, RowDataPacket } from 'mysql2/promise';
import pool from './db';
import { recordAuditLog } from './audit';
import { replayLedger } from './transactions';
import type { TransactionType } from './transactions';
import type { RecycledTransaction, StockTransaction } from './types';

/**
 * Ledger entry maintenance: editing, soft-deleting (30-day Recycle Bin),
 * restoring, and purging individual stock transactions.
 *
 * Any change that affects a quantity replays the balance chain from the
 * affected entry onwards (see replayLedger) inside a single InnoDB transaction
 * holding a row lock on the parent stock item:
 *
 *   START TRANSACTION;
 *   SELECT current_stock FROM stock_items WHERE id = ? FOR UPDATE;
 *   -- replay subsequent entries, reject if any ISSUE/SCRAP would go negative
 *   UPDATE stock_transactions SET balance_before = ?, balance_after = ? WHERE id = ?;  -- per entry
 *   UPDATE stock_items SET current_stock = current_stock + <net change> WHERE id = ?;
 *   COMMIT;
 *
 * The parent item's on-hand balance moves by the net change in the replayed
 * final balance, so any opening stock set outside the ledger is preserved.
 */

const RETENTION_DAYS = 30;

export type LedgerResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

interface LedgerRow {
  id: string;
  itemId: string;
  type: TransactionType;
  quantity: number;
  balanceBefore: number;
  balanceAfter: number;
  performedBy: string;
  referenceId: string | null;
  notes: string | null;
  createdAt: Date | string;
  deletedAt: Date | string | null;
}

interface LockedItem {
  name: string;
  unit: string;
  currentStock: number;
  deleted: boolean;
}

const txColumns = `t.id, t.item_id AS itemId, t.type, t.quantity,
  t.balance_before AS balanceBefore, t.balance_after AS balanceAfter,
  t.performed_by AS performedBy, t.reference_id AS referenceId, t.notes,
  t.created_at AS createdAt, t.updated_at AS updatedAt, t.deleted_at AS deletedAt`;

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapRow(r: any): LedgerRow {
  return {
    ...r,
    quantity: Number(r.quantity),
    balanceBefore: Number(r.balanceBefore),
    balanceAfter: Number(r.balanceAfter),
  };
}

function toTransaction(r: LedgerRow): StockTransaction {
  return {
    id: r.id,
    itemId: r.itemId,
    type: r.type,
    quantity: r.quantity,
    balanceBefore: r.balanceBefore,
    balanceAfter: r.balanceAfter,
    performedBy: r.performedBy,
    referenceId: r.referenceId ?? undefined,
    notes: r.notes ?? undefined,
    createdAt: toIso(r.createdAt),
  };
}

/** Chronological ordering used everywhere the chain is replayed. */
function compareRows(a: LedgerRow, b: LedgerRow): number {
  const diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
  return diff !== 0 ? diff : a.id.localeCompare(b.id);
}

function signedQuantity(type: TransactionType, quantity: number): string {
  if (type === 'RESTOCK') return `+${quantity}`;
  if (type === 'ISSUE' || type === 'SCRAP') return `-${quantity}`;
  return `=${quantity}`;
}

async function findTransaction(conn: PoolConnection, transactionId: string): Promise<LedgerRow | null> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT ${txColumns} FROM stock_transactions t WHERE t.id = ? LIMIT 1`,
    [transactionId]
  );
  return rows.length ? mapRow(rows[0]) : null;
}

async function lockItem(conn: PoolConnection, itemId: string): Promise<LockedItem | null> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT name, unit, current_stock AS currentStock, deleted_at AS deletedAt
     FROM stock_items WHERE id = ? FOR UPDATE`,
    [itemId]
  );
  if (!rows.length) return null;
  return {
    name: rows[0].name,
    unit: rows[0].unit,
    currentStock: Number(rows[0].currentStock),
    deleted: rows[0].deletedAt !== null,
  };
}

async function activeChain(conn: PoolConnection, itemId: string): Promise<LedgerRow[]> {
  const [rows] = await conn.query<RowDataPacket[]>(
    `SELECT ${txColumns} FROM stock_transactions t
     WHERE t.item_id = ? AND t.deleted_at IS NULL
     ORDER BY t.created_at ASC, t.id ASC`,
    [itemId]
  );
  return rows.map(mapRow);
}

/**
 * Replace `oldChain` with `newChain` (both chronological), where they differ
 * only at `target`. Recomputes and persists snapshots from the target onwards
 * and moves the item's on-hand balance by the net change.
 */
async function rebalance(
  conn: PoolConnection,
  itemId: string,
  item: LockedItem,
  target: LedgerRow,
  oldChain: LedgerRow[],
  newChain: LedgerRow[]
): Promise<LedgerResult<{ stockBefore: number; stockAfter: number }>> {
  const chainWithTarget = newChain.some((r) => r.id === target.id) ? newChain : oldChain;
  const position = chainWithTarget.findIndex((r) => r.id === target.id);
  const previous = position > 0 ? chainWithTarget[position - 1] : null;
  const anchor = previous ? previous.balanceAfter : target.balanceBefore;

  const after = (r: LedgerRow) => compareRows(r, target) >= 0;
  const oldTail = oldChain.filter(after);
  const newTail = newChain.filter(after);

  const oldFinal = oldTail.length ? oldTail[oldTail.length - 1].balanceAfter : anchor;
  const replay = replayLedger(anchor, newTail);
  if (replay.error) {
    return { ok: false, status: 422, error: replay.error };
  }

  const stockAfter = item.currentStock + (replay.finalBalance - oldFinal);
  if (stockAfter < 0) {
    return {
      ok: false,
      status: 422,
      error: `This change would leave ${item.name} at ${stockAfter} ${item.unit}; stock on hand cannot go negative.`,
    };
  }

  for (const entry of replay.entries) {
    await conn.query(
      'UPDATE stock_transactions SET balance_before = ?, balance_after = ? WHERE id = ?',
      [entry.balanceBefore, entry.balanceAfter, entry.id]
    );
  }
  await conn.query('UPDATE stock_items SET current_stock = ? WHERE id = ?', [stockAfter, itemId]);

  return { ok: true, data: { stockBefore: item.currentStock, stockAfter } };
}

/** Shared scaffolding: open a transaction, load + lock, run, commit or roll back. */
async function withLockedEntry<T>(
  transactionId: string,
  run: (conn: PoolConnection, target: LedgerRow, item: LockedItem) => Promise<LedgerResult<T>>
): Promise<LedgerResult<T>> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const peek = await findTransaction(conn, transactionId);
    if (!peek) {
      await conn.rollback();
      return { ok: false, status: 404, error: `Ledger entry '${transactionId}' not found.` };
    }
    const item = await lockItem(conn, peek.itemId);
    // Re-read after taking the item lock so the entry cannot change underneath us.
    const target = item ? await findTransaction(conn, transactionId) : null;
    if (!item || !target) {
      await conn.rollback();
      return { ok: false, status: 404, error: `Ledger entry '${transactionId}' not found.` };
    }

    const result = await run(conn, target, item);
    if (result.ok) await conn.commit();
    else await conn.rollback();
    return result;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

export interface TransactionUpdate {
  quantity?: number;
  referenceId?: string | null;
  notes?: string | null;
}

/**
 * Edit a ledger entry's quantity, work order / PO reference, and/or notes.
 * Quantity changes replay the rest of the chain and update stock on hand.
 */
export async function updateTransaction(
  transactionId: string,
  changes: TransactionUpdate,
  performedBy: string
): Promise<LedgerResult<StockTransaction>> {
  const audit: { action: string; entityName: string; details: string }[] = [];

  const result = await withLockedEntry<StockTransaction>(transactionId, async (conn, target, item) => {
    if (target.deletedAt) {
      return { ok: false, status: 409, error: 'This ledger entry is in the Recycle Bin. Restore it before editing.' };
    }
    if (item.deleted) {
      return { ok: false, status: 409, error: `${item.name} is in the Recycle Bin. Restore the item before editing its ledger.` };
    }

    const nextQuantity = changes.quantity ?? target.quantity;
    if (nextQuantity > 4_294_967_295) {
      return { ok: false, status: 400, error: 'quantity exceeds maximum allowed integer.' };
    }
    if (target.type !== 'ADJUST' && nextQuantity <= 0) {
      return { ok: false, status: 400, error: `quantity must be a positive integer for ${target.type}.` };
    }
    const nextReference = changes.referenceId !== undefined ? changes.referenceId || null : target.referenceId;
    const nextNotes = changes.notes !== undefined ? changes.notes || null : target.notes;

    const descriptions: string[] = [];
    let stockChange: { stockBefore: number; stockAfter: number } | null = null;

    if (nextQuantity !== target.quantity) {
      const oldChain = await activeChain(conn, target.itemId);
      const newChain = oldChain.map((r) => (r.id === target.id ? { ...r, quantity: nextQuantity } : r));
      const rebalanced = await rebalance(conn, target.itemId, item, target, oldChain, newChain);
      if (!rebalanced.ok) return rebalanced;
      stockChange = rebalanced.data;
      descriptions.push(`quantity ${target.quantity} -> ${nextQuantity} ${item.unit}`);
    }
    if (nextReference !== target.referenceId) {
      descriptions.push(`reference "${target.referenceId || '—'}" -> "${nextReference || '—'}"`);
    }
    if (nextNotes !== target.notes) {
      descriptions.push(target.notes ? `note "${target.notes}" -> "${nextNotes || ''}"` : `note set to "${nextNotes || ''}"`);
    }

    await conn.query(
      'UPDATE stock_transactions SET quantity = ?, reference_id = ?, notes = ? WHERE id = ?',
      [nextQuantity, nextReference, nextNotes, transactionId]
    );

    const updated = await findTransaction(conn, transactionId);

    if (descriptions.length > 0) {
      const onlyNote = descriptions.length === 1 && nextNotes !== target.notes;
      audit.push({
        action: onlyNote ? 'TRANSACTION_NOTE_EDITED' : 'TRANSACTION_UPDATED',
        entityName: `${target.type} on ${item.name}`,
        details: `Edited ledger entry ${transactionId}: ${descriptions.join('; ')}${
          stockChange && stockChange.stockBefore !== stockChange.stockAfter
            ? ` (stock on hand: ${stockChange.stockBefore} -> ${stockChange.stockAfter} ${item.unit})`
            : ''
        }`,
      });
    }

    return { ok: true, data: toTransaction(updated!) };
  });

  for (const entry of audit) {
    await recordAuditLog({ ...entry, entityType: 'TRANSACTION', entityId: transactionId, performedBy });
  }
  return result;
}

/** Move a ledger entry to the Recycle Bin, reversing its effect on stock on hand. */
export async function recycleTransaction(
  transactionId: string,
  performedBy: string
): Promise<LedgerResult<{ stockAfter: number }>> {
  let auditDetails: { entityName: string; details: string } | null = null;

  const result = await withLockedEntry<{ stockAfter: number }>(transactionId, async (conn, target, item) => {
    if (target.deletedAt) {
      return { ok: false, status: 409, error: 'This ledger entry is already in the Recycle Bin.' };
    }
    if (item.deleted) {
      return { ok: false, status: 409, error: `${item.name} is in the Recycle Bin. Restore the item before changing its ledger.` };
    }

    const oldChain = await activeChain(conn, target.itemId);
    const newChain = oldChain.filter((r) => r.id !== target.id);
    const rebalanced = await rebalance(conn, target.itemId, item, target, oldChain, newChain);
    if (!rebalanced.ok) return rebalanced;

    await conn.query('UPDATE stock_transactions SET deleted_at = NOW() WHERE id = ?', [transactionId]);

    auditDetails = {
      entityName: `${target.type} on ${item.name}`,
      details: `Moved ledger entry ${transactionId} (${target.type} ${signedQuantity(target.type, target.quantity)} ${item.unit}) to Recycle Bin; stock on hand ${rebalanced.data.stockBefore} -> ${rebalanced.data.stockAfter} ${item.unit}`,
    };
    return { ok: true, data: { stockAfter: rebalanced.data.stockAfter } };
  });

  if (auditDetails) {
    await recordAuditLog({
      action: 'TRANSACTION_RECYCLED',
      entityType: 'TRANSACTION',
      entityId: transactionId,
      performedBy,
      ...(auditDetails as { entityName: string; details: string }),
    });
  }
  return result;
}

/** Restore a ledger entry from the Recycle Bin back into the item's balance chain. */
export async function restoreTransaction(
  transactionId: string,
  performedBy: string
): Promise<LedgerResult<{ stockAfter: number }>> {
  let auditDetails: { entityName: string; details: string } | null = null;

  const result = await withLockedEntry<{ stockAfter: number }>(transactionId, async (conn, target, item) => {
    if (!target.deletedAt) {
      return { ok: false, status: 409, error: 'This ledger entry is not in the Recycle Bin.' };
    }
    if (item.deleted) {
      return { ok: false, status: 409, error: `${item.name} is in the Recycle Bin. Restore the item first.` };
    }

    const oldChain = await activeChain(conn, target.itemId);
    const newChain = [...oldChain, target].sort(compareRows);
    const rebalanced = await rebalance(conn, target.itemId, item, target, oldChain, newChain);
    if (!rebalanced.ok) return rebalanced;

    await conn.query('UPDATE stock_transactions SET deleted_at = NULL WHERE id = ?', [transactionId]);

    auditDetails = {
      entityName: `${target.type} on ${item.name}`,
      details: `Restored ledger entry ${transactionId} (${target.type} ${signedQuantity(target.type, target.quantity)} ${item.unit}) from Recycle Bin; stock on hand ${rebalanced.data.stockBefore} -> ${rebalanced.data.stockAfter} ${item.unit}`,
    };
    return { ok: true, data: { stockAfter: rebalanced.data.stockAfter } };
  });

  if (auditDetails) {
    await recordAuditLog({
      action: 'TRANSACTION_RESTORED',
      entityType: 'TRANSACTION',
      entityId: transactionId,
      performedBy,
      ...(auditDetails as { entityName: string; details: string }),
    });
  }
  return result;
}

/** Ledger entries currently in the Recycle Bin. Purges entries past retention. */
export async function getRecycledTransactions(): Promise<RecycledTransaction[]> {
  await pool.query(
    `DELETE FROM stock_transactions
     WHERE deleted_at IS NOT NULL AND deleted_at < DATE_SUB(NOW(), INTERVAL ${RETENTION_DAYS} DAY)`
  );

  const [rows] = await pool.query<RowDataPacket[]>(`
    SELECT ${txColumns}, s.name AS itemName, s.unit, (s.deleted_at IS NOT NULL) AS itemDeleted,
           GREATEST(0, ${RETENTION_DAYS} - DATEDIFF(NOW(), t.deleted_at)) AS daysRemaining
    FROM stock_transactions t
    LEFT JOIN stock_items s ON s.id = t.item_id
    WHERE t.deleted_at IS NOT NULL
    ORDER BY t.deleted_at DESC
  `);

  return rows.map((r: any) => ({
    ...toTransaction(mapRow(r)),
    itemName: r.itemName,
    unit: r.unit,
    itemDeleted: Boolean(Number(r.itemDeleted)),
    deletedAt: toIso(r.deletedAt),
    daysRemaining: Number(r.daysRemaining ?? RETENTION_DAYS),
  }));
}

/** Permanently delete a ledger entry that is already in the Recycle Bin. */
export async function permanentlyDeleteTransaction(
  transactionId: string,
  performedBy: string
): Promise<LedgerResult<null>> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT t.type, t.quantity, t.deleted_at AS deletedAt, s.name AS itemName, s.unit
     FROM stock_transactions t LEFT JOIN stock_items s ON s.id = t.item_id
     WHERE t.id = ? LIMIT 1`,
    [transactionId]
  );
  if (!rows.length) {
    return { ok: false, status: 404, error: `Ledger entry '${transactionId}' not found.` };
  }
  const row = rows[0];
  if (!row.deletedAt) {
    return { ok: false, status: 409, error: 'Only ledger entries in the Recycle Bin can be permanently deleted.' };
  }

  await pool.query('DELETE FROM stock_transactions WHERE id = ? AND deleted_at IS NOT NULL', [transactionId]);

  await recordAuditLog({
    action: 'TRANSACTION_PERMANENTLY_DELETED',
    entityType: 'TRANSACTION',
    entityId: transactionId,
    entityName: `${row.type} on ${row.itemName || 'deleted item'}`,
    performedBy,
    details: `Permanently purged ledger entry ${transactionId} (${row.type} ${signedQuantity(row.type, Number(row.quantity))} ${row.unit || 'units'})`,
  });
  return { ok: true, data: null };
}

/** Permanently delete every ledger entry in the Recycle Bin. */
export async function emptyRecycledTransactions(performedBy: string): Promise<number> {
  const [result]: any = await pool.query('DELETE FROM stock_transactions WHERE deleted_at IS NOT NULL');
  const count = Number(result?.affectedRows ?? 0);

  await recordAuditLog({
    action: 'RECYCLE_BIN_EMPTIED',
    entityType: 'SYSTEM',
    entityId: 'recycle-bin-ledger',
    entityName: 'Recycled Ledger Entries',
    performedBy,
    details: `Permanently purged all ${count} recycled ledger entries`,
  });
  return count;
}
