/**
 * Stock Transaction Ledger
 *
 * Every mutation of inventory (issuing materials or restocking) is recorded
 * as an immutable ledger entry. The transaction type determines the direction
 * of stock change:
 *   - ISSUE  : Decrement current_stock by quantity (materials consumed / issued)
 *   - RESTOCK: Increment current_stock by quantity (new stock received)
 *
 * Concurrency safety note (MySQL 8.0 InnoDB):
 * The stock update uses a SELECT ... FOR UPDATE row-level lock inside an
 * explicit transaction to prevent race-condition negative inventory:
 *
 *   START TRANSACTION;
 *   SELECT current_stock FROM stock_items WHERE id = ? FOR UPDATE;
 *   -- validate: current_stock - quantity >= 0 for ISSUE
 *   UPDATE stock_items SET current_stock = current_stock - ? WHERE id = ?;
 *   INSERT INTO stock_transactions (...) VALUES (...);
 *   COMMIT;
 */

export type TransactionType = 'ISSUE' | 'RESTOCK' | 'ADJUST' | 'SCRAP';

export interface StockTransaction {
  id: string;
  itemId: string;
  type: TransactionType;
  quantity: number;
  balanceBefore: number;
  /** Stock level after this transaction was applied */
  balanceAfter: number;
  performedBy: string;
  referenceId?: string;
  notes?: string;
  createdAt: string;
}

export interface TransactionRequest {
  itemId: string;
  type: TransactionType;
  quantity: number;
  performedBy: string;
  referenceId?: string;
  notes?: string;
}

/**
 * Validate a transaction request against business rules.
 *
 * @param req - The incoming transaction request
 * @param currentStock - The current on-hand stock quantity for the item
 * @returns An error message string if validation fails, or null if valid
 */
export function validateTransaction(
  req: TransactionRequest,
  currentStock: number
): string | null {
  if (!req.itemId || typeof req.itemId !== 'string' || !req.itemId.trim()) {
    return 'itemId is required.';
  }

  if (!['ISSUE', 'RESTOCK', 'ADJUST', 'SCRAP'].includes(req.type)) {
    return "type must be one of 'RESTOCK', 'ISSUE', 'ADJUST', or 'SCRAP'.";
  }

  if (
    typeof req.quantity !== 'number' ||
    !Number.isInteger(req.quantity) ||
    req.quantity > 4_294_967_295 ||
    (req.type === 'ADJUST' ? req.quantity < 0 : req.quantity <= 0)
  ) {
    return req.type === 'ADJUST'
      ? 'quantity must be a non-negative integer for ADJUST.'
      : 'quantity must be a positive integer.';
  }

  if (req.type === 'RESTOCK' && currentStock + req.quantity > 4_294_967_295) {
    return 'Resulting stock would exceed maximum allowed.';
  }

  if (!req.performedBy || typeof req.performedBy !== 'string' || !req.performedBy.trim()) {
    return 'performedBy is required.';
  }

  if ((req.type === 'ISSUE' || req.type === 'SCRAP') && req.quantity > currentStock) {
    return `Insufficient stock: requested ${req.quantity}, available ${currentStock}.`;
  }

  return null;
}

/**
 * Apply a validated transaction to an existing stock quantity and return
 * the resulting balance.
 *
 * @param type - The transaction type determining how the balance changes
 * @param currentStock - Current on-hand quantity before the transaction
 * @param quantity - Quantity to apply
 * @returns New stock balance after the transaction
 */
export function applyTransaction(
  type: TransactionType,
  currentStock: number,
  quantity: number
): number {
  switch (type) {
    case 'RESTOCK':
      return currentStock + quantity;
    case 'ISSUE':
    case 'SCRAP':
      return currentStock - quantity;
    case 'ADJUST':
      return quantity;
  }
}

/**
 * Build a StockTransaction record from a validated request and its resulting balance.
 */
export function buildTransactionRecord(
  req: TransactionRequest,
  balanceBefore: number,
  balanceAfter: number
): StockTransaction {
  return {
    id: `txn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    itemId: req.itemId,
    type: req.type,
    quantity: req.quantity,
    balanceBefore,
    balanceAfter,
    performedBy: req.performedBy,
    referenceId: req.referenceId,
    notes: req.notes,
    createdAt: new Date().toISOString(),
  };
}

export interface LedgerReplayEntry {
  id: string;
  type: TransactionType;
  quantity: number;
}

export interface LedgerReplayResult {
  /** Recomputed balance snapshots, in the order the entries were supplied */
  entries: { id: string; balanceBefore: number; balanceAfter: number }[];
  /** Balance after the last entry (or the opening balance when empty) */
  finalBalance: number;
  /** Set when an ISSUE/SCRAP would take the running balance below zero */
  error: string | null;
}

/**
 * Replay a chronologically ordered run of ledger entries from an opening
 * balance, recomputing every balanceBefore/balanceAfter snapshot.
 *
 * Used when an entry is edited, deleted, or restored: the entries after it are
 * replayed so the chain stays consistent. ADJUST entries set an absolute count,
 * so they naturally absorb changes made to earlier entries.
 */
export function replayLedger(openingBalance: number, entries: LedgerReplayEntry[]): LedgerReplayResult {
  const replayed: LedgerReplayResult['entries'] = [];
  let balance = openingBalance;

  for (const entry of entries) {
    if ((entry.type === 'ISSUE' || entry.type === 'SCRAP') && entry.quantity > balance) {
      return {
        entries: replayed,
        finalBalance: balance,
        error: `This change would leave ${entry.type} ${entry.id} short: it needs ${entry.quantity} but only ${balance} would be on hand.`,
      };
    }
    const next = applyTransaction(entry.type, balance, entry.quantity);
    replayed.push({ id: entry.id, balanceBefore: balance, balanceAfter: next });
    balance = next;
  }

  return { entries: replayed, finalBalance: balance, error: null };
}
