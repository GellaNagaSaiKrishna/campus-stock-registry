'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import StatusBadge from '@/components/ui/StatusBadge';
import MetricCard from '@/components/ui/MetricCard';
import NotesButton from '@/components/notes/NotesButton';
import NotesDrawer from '@/components/notes/NotesDrawer';
import { useSession } from '@/lib/session-context';
import type { ConsumableItem, StockTransaction, TransactionType } from '@/lib/types';
import { computeStockStatus } from '@/lib/types';
import { userDisplayName } from '@/lib/users';

const typeColors: Record<string, string> = {
  RESTOCK: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  ISSUE: 'bg-amber-50 text-amber-700 border border-amber-200',
  ADJUST: 'bg-blue-50 text-blue-700 border border-blue-200',
  SCRAP: 'bg-red-50 text-red-700 border border-red-200',
};

export default function ItemDetailPage() {
  const params = useParams();
  const router = useRouter();
  const itemId = params?.itemId as string;
  const { user } = useSession();

  const [item, setItem] = useState<ConsumableItem & { departmentName?: string } | null>(null);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Transaction mutation form state
  const [showTxModal, setShowTxModal] = useState(false);
  const [txType, setTxType] = useState<TransactionType>('RESTOCK');
  const [txQuantity, setTxQuantity] = useState<number>(10);
  const [txReference, setTxReference] = useState('');
  const [txNotes, setTxNotes] = useState('');
  const [txSubmitting, setTxSubmitting] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  // Ledger entry edit modal state
  const [editingTx, setEditingTx] = useState<StockTransaction | null>(null);
  const [editTxForm, setEditTxForm] = useState({ quantity: 0, referenceId: '', notes: '' });
  const [savingTx, setSavingTx] = useState(false);
  const [txEditError, setTxEditError] = useState<string | null>(null);

  // Ledger entry delete confirmation
  const [deletingTx, setDeletingTx] = useState<StockTransaction | null>(null);
  const [deletingInProgress, setDeletingInProgress] = useState(false);
  const [txDeleteError, setTxDeleteError] = useState<string | null>(null);

  // Item notes sidebar
  const [notesOpen, setNotesOpen] = useState(false);
  const [noteCount, setNoteCount] = useState(0);

  // Recycle bin confirmation
  const [showRecycleModal, setShowRecycleModal] = useState(false);
  const [recycling, setRecycling] = useState(false);

  const loadItemData = useCallback(async () => {
    if (!itemId) return;
    setLoading(true);
    setError(null);
    try {
      const [itemRes, txRes, notesRes] = await Promise.all([
        fetch(`/api/stock/${itemId}`),
        fetch(`/api/stock/${itemId}/transactions`),
        fetch(`/api/notes?entityType=STOCK_ITEM&entityId=${encodeURIComponent(itemId)}`),
      ]);

      if (!itemRes.ok) throw new Error('Stock item not found or currently in Recycle Bin.');
      const itemData = await itemRes.json();
      setItem(itemData);

      if (txRes.ok) {
        const txData = await txRes.json();
        setTransactions(txData);
      }
      if (notesRes.ok) {
        const notesData = await notesRes.json();
        setNoteCount(notesData.length);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load item details');
    } finally {
      setLoading(false);
    }
  }, [itemId]);

  useEffect(() => {
    loadItemData();
  }, [loadItemData]);

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  const handleTransactionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setTxError(null);
    setTxSubmitting(true);

    try {
      const res = await fetch(`/api/stock/${itemId}/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: txType,
          quantity: Number(txQuantity),
          performedBy: user.name,
          referenceId: txReference.trim() || undefined,
          notes: txNotes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Transaction failed');
      }

      setShowTxModal(false);
      setTxReference('');
      setTxNotes('');
      setToastMessage(`Movement recorded: Balance updated to ${data.balanceAfter} ${item.unit}.`);
      loadItemData();
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Failed to record transaction');
    } finally {
      setTxSubmitting(false);
    }
  };

  const openEditTransaction = (tx: StockTransaction) => {
    setEditingTx(tx);
    setEditTxForm({
      quantity: tx.quantity,
      referenceId: tx.referenceId || '',
      notes: tx.notes || '',
    });
    setTxEditError(null);
  };

  // Save edits to a ledger entry (quantity, reference, notes)
  const handleSaveTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;

    const changes: Record<string, unknown> = {};
    if (Number(editTxForm.quantity) !== editingTx.quantity) changes.quantity = Number(editTxForm.quantity);
    if (editTxForm.referenceId.trim() !== (editingTx.referenceId || '')) changes.referenceId = editTxForm.referenceId.trim();
    if (editTxForm.notes.trim() !== (editingTx.notes || '')) changes.notes = editTxForm.notes.trim();

    if (Object.keys(changes).length === 0) {
      setEditingTx(null);
      return;
    }

    setSavingTx(true);
    setTxEditError(null);

    try {
      const res = await fetch(`/api/transactions/${editingTx.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...changes, performedBy: user.name }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update ledger entry');
      }

      setToastMessage(
        changes.quantity !== undefined
          ? 'Ledger entry updated. Later entries and stock on hand were recalculated.'
          : 'Ledger entry updated & recorded in audit log.'
      );
      setEditingTx(null);
      await loadItemData();
    } catch (err) {
      setTxEditError(err instanceof Error ? err.message : 'Failed to update ledger entry');
    } finally {
      setSavingTx(false);
    }
  };

  // Move a ledger entry to the Recycle Bin
  const handleDeleteTransaction = async () => {
    if (!deletingTx) return;
    setDeletingInProgress(true);
    setTxDeleteError(null);

    try {
      const res = await fetch(
        `/api/transactions/${deletingTx.id}?performedBy=${encodeURIComponent(user.name)}`,
        { method: 'DELETE' }
      );
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to delete ledger entry');
      }

      setToastMessage(`Ledger entry moved to Recycle Bin. Stock on hand is now ${data.currentStock} ${item?.unit ?? ''}.`);
      setDeletingTx(null);
      await loadItemData();
    } catch (err) {
      setTxDeleteError(err instanceof Error ? err.message : 'Failed to delete ledger entry');
    } finally {
      setDeletingInProgress(false);
    }
  };

  // Move item to Recycle Bin
  const handleMoveToRecycleBin = async () => {
    if (!item) return;
    setRecycling(true);
    try {
      const res = await fetch(
        `/api/stock/${item.id}?performedBy=${encodeURIComponent(user.name)}`,
        { method: 'DELETE' }
      );

      if (res.ok) {
        router.push('/recycle-bin');
      } else {
        alert('Failed to move item to Recycle Bin.');
        setRecycling(false);
      }
    } catch (err) {
      console.error(err);
      alert('Error moving item to Recycle Bin.');
      setRecycling(false);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-sm text-gray-500">
        Loading inventory details…
      </div>
    );
  }

  if (error || !item) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
        <p className="font-semibold mb-2">Unable to load stock item</p>
        <p className="mb-4">{error ?? 'Item not found or currently held in the Recycle Bin.'}</p>
        <div className="flex items-center gap-3">
          <Link href="/stock" className="text-blue-600 underline font-medium">
            &larr; Back to Stock Registry
          </Link>
        </div>
      </div>
    );
  }

  const status = computeStockStatus(item.currentStock, item.minThreshold);

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-lg shadow-sm flex items-center justify-between animate-in fade-in">
          <span>{toastMessage}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="text-emerald-600 hover:text-emerald-900 ml-4 p-1 rounded-md transition-colors"
            aria-label="Dismiss alert"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* Back navigation */}
      <div>
        <Link
          href="/stock"
          className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline inline-flex items-center gap-1"
        >
          &larr; Back to Inventory Registry
        </Link>
      </div>

      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-lg border border-gray-200 shadow-xs">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">{item.name}</h1>
            <StatusBadge status={status} />
          </div>
          <p className="text-xs text-gray-500 mt-1">
            SKU: <span className="font-mono font-semibold text-gray-700">{item.sku}</span> · Department:{' '}
            <span className="font-medium text-gray-700">{item.departmentName || item.moduleId}</span>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <NotesButton variant="button" count={noteCount} onClick={() => setNotesOpen(true)} />

          {/* Move to Recycle Bin button */}
          <button
            type="button"
            onClick={() => setShowRecycleModal(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 shadow-2xs transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
            Move to Recycle Bin
          </button>

          {/* Record Movement button */}
          <button
            type="button"
            onClick={() => {
              setTxError(null);
              setShowTxModal(true);
            }}
            className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold rounded-md text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-colors"
          >
            Record Movement
          </button>
        </div>
      </div>

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Current Stock On Hand"
          value={`${item.currentStock} ${item.unit}`}
          subtitle={`Unit of measure: ${item.unit}`}
        />
        <MetricCard
          title="Safety Min Threshold"
          value={`${item.minThreshold} ${item.unit}`}
          subtitle="Triggers automatic warning"
        />
        <MetricCard
          title="Reorder Quantity"
          value={`${item.reorderQty ?? 1} ${item.unit}`}
          subtitle="Batch replenishment size"
        />
        <MetricCard
          title="Ledger Records"
          value={transactions.length}
          subtitle="Total recorded movements"
        />
      </div>

      {/* Ledger History */}
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-gray-900">
            Ledger
          </h2>
          <span className="text-xs font-mono bg-gray-100 text-gray-700 px-2 py-0.5 rounded">
            {transactions.length} records
          </span>
        </div>

        {transactions.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-400">
            No stock movements recorded for this item yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                  <th className="py-2.5 px-4 font-semibold">Movement Type</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Quantity</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Balance Change</th>
                  <th className="py-2.5 px-4 font-semibold">Performed By</th>
                  <th className="py-2.5 px-4 font-semibold">Work Order / PO</th>
                  <th className="py-2.5 px-4 font-semibold">Notes</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-gray-50/70">
                    <td className="py-3 px-4 whitespace-nowrap text-gray-500">
                      {new Date(tx.createdAt).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold ${typeColors[tx.type] || 'bg-gray-100'}`}>
                        {tx.type}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-gray-900 whitespace-nowrap">
                      {tx.type === 'RESTOCK' ? `+${tx.quantity}` : tx.type === 'ISSUE' || tx.type === 'SCRAP' ? `-${tx.quantity}` : tx.quantity} {item.unit}
                    </td>
                    <td className="py-3 px-4 text-right text-gray-600 font-mono text-[11px] whitespace-nowrap">
                      {tx.balanceBefore} &rarr; <span className="font-bold text-gray-900">{tx.balanceAfter}</span>
                    </td>
                    <td className="py-3 px-4 text-gray-900 font-medium whitespace-nowrap">
                      {userDisplayName(tx.performedBy)}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-gray-500 whitespace-nowrap">
                      {tx.referenceId || '—'}
                    </td>
                    {/* NOTE CELL - Expands downwards so long notes are fully visible */}
                    <td className="py-3 px-4 min-w-[240px]">
                      <div className="text-gray-700 break-words whitespace-pre-wrap leading-relaxed">
                        {tx.notes ? (
                          <span>{tx.notes}</span>
                        ) : (
                          <span className="text-gray-400 italic">No note added</span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditTransaction(tx)}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold text-blue-600 hover:text-blue-800 hover:bg-blue-50 transition-colors mr-1"
                        title="Edit ledger entry"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                        </svg>
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setDeletingTx(tx);
                          setTxDeleteError(null);
                        }}
                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold text-red-600 hover:text-red-800 hover:bg-red-50 transition-colors"
                        title="Move ledger entry to Recycle Bin"
                      >
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* LEDGER ENTRY EDIT MODAL */}
      {editingTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Edit Ledger Entry</h3>
                <p className="text-xs text-gray-500">
                  {editingTx.type} ·{' '}
                  {new Date(editingTx.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} ·{' '}
                  {userDisplayName(editingTx.performedBy)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTx(null)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSaveTransaction} className="space-y-4 text-xs">
              {txEditError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">
                  {txEditError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  {editingTx.type === 'ADJUST' ? 'Absolute Physical Count' : 'Quantity'}{' '}
                  <span className="text-gray-400">({item.unit})</span>
                </label>
                <input
                  type="number"
                  min={editingTx.type === 'ADJUST' ? 0 : 1}
                  required
                  value={editTxForm.quantity}
                  onChange={(e) => setEditTxForm({ ...editTxForm, quantity: parseInt(e.target.value, 10) || 0 })}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm font-semibold"
                />
                {Number(editTxForm.quantity) !== editingTx.quantity && (
                  <p className="text-[11px] text-amber-700 mt-1">
                    Changing the quantity recalculates every later entry and the stock on hand.
                  </p>
                )}
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Work Order / PO Number</label>
                <input
                  type="text"
                  placeholder="e.g. WO-CAMPUS-2026-89 or PO-Havells-441"
                  value={editTxForm.referenceId}
                  onChange={(e) => setEditTxForm({ ...editTxForm, referenceId: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Notes / Reason</label>
                <textarea
                  rows={3}
                  placeholder="Update transaction remarks, delivery challan details, or contractor usage notes..."
                  value={editTxForm.notes}
                  onChange={(e) => setEditTxForm({ ...editTxForm, notes: e.target.value })}
                  className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 text-xs"
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  All edits are automatically logged with your user identity in the module Audit Log.
                </p>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setEditingTx(null)}
                  className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTx}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingTx ? 'Saving…' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* LEDGER ENTRY DELETE CONFIRMATION MODAL */}
      {deletingTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <h3 className="text-base font-bold text-gray-900">Delete Ledger Entry?</h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              <span className="font-semibold text-gray-900">
                {deletingTx.type} of {deletingTx.quantity} {item.unit}
              </span>{' '}
              by {userDisplayName(deletingTx.performedBy)} on{' '}
              {new Date(deletingTx.createdAt).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })}.
            </p>
            <div className="p-3 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-xs leading-relaxed">
              Its effect on stock is reversed and later entries are recalculated. The entry is held in the
              Recycle Bin for <strong>30 days</strong> and can be restored at any time.
            </div>
            {txDeleteError && (
              <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200 text-xs">
                {txDeleteError}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-3 border-t">
              <button
                type="button"
                onClick={() => setDeletingTx(null)}
                className="px-4 py-2 border rounded-md text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteTransaction}
                disabled={deletingInProgress}
                className="px-4 py-2 bg-red-600 text-white rounded-md text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {deletingInProgress ? 'Deleting…' : 'Move to Recycle Bin'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Item Notes Sidebar */}
      {notesOpen && (
        <NotesDrawer
          entityType="STOCK_ITEM"
          entityId={item.id}
          entityName={item.name}
          onClose={() => setNotesOpen(false)}
          onCountChange={(_, count) => setNoteCount(count)}
        />
      )}

      {/* RECYCLE BIN CONFIRMATION MODAL */}
      {showRecycleModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <h3 className="text-base font-bold text-gray-900">Move to Recycle Bin?</h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              Are you sure you want to move <span className="font-semibold text-gray-900">{item.name}</span> to the Recycle Bin?
            </p>
            <div className="p-3 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-xs leading-relaxed">
              The item will be held in the Recycle Bin for <strong>30 days</strong>, during which it can be restored at any time. After 30 days, it is automatically purged.
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t">
              <button
                type="button"
                onClick={() => setShowRecycleModal(false)}
                className="px-4 py-2 border rounded-md text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleMoveToRecycleBin}
                disabled={recycling}
                className="px-4 py-2 bg-red-600 text-white rounded-md text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {recycling ? 'Moving…' : 'Confirm Move to Recycle Bin'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Record Movement Modal */}
      {showTxModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Record Stock Movement</h3>
                <p className="text-xs text-gray-500">{item.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setShowTxModal(false)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleTransactionSubmit} className="space-y-4 text-xs">
              {txError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">
                  {txError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Transaction Type</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['RESTOCK', 'ISSUE', 'ADJUST', 'SCRAP'] as TransactionType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setTxType(t)}
                      className={`py-2 px-3 rounded-md font-semibold text-xs border text-center transition-colors ${
                        txType === t
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  {txType === 'ADJUST' ? 'Absolute Physical Count' : 'Quantity'}{' '}
                  <span className="text-gray-400">({item.unit})</span>
                </label>
                <input
                  type="number"
                  min={txType === 'ADJUST' ? 0 : 1}
                  required
                  value={txQuantity}
                  onChange={(e) => setTxQuantity(parseInt(e.target.value, 10) || 0)}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm font-semibold"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Work Order / PO Number</label>
                <input
                  type="text"
                  placeholder="e.g. WO-CAMPUS-2026-89 or PO-Havells-441"
                  value={txReference}
                  onChange={(e) => setTxReference(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 font-mono text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Notes / Reason
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Dispatched to Academic Block 4 for ceiling fan wiring"
                  value={txNotes}
                  onChange={(e) => setTxNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setShowTxModal(false)}
                  className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={txSubmitting}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                >
                  {txSubmitting ? 'Posting…' : 'Commit Movement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
