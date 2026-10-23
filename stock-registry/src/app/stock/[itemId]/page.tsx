'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import StatusBadge from '@/components/ui/StatusBadge';
import MetricCard from '@/components/ui/MetricCard';
import { useSession } from '@/lib/session-context';
import type { ConsumableItem, StockTransaction, TransactionType } from '@/lib/types';
import { computeStockStatus } from '@/lib/types';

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

  // Mutable Transaction Note Edit modal state
  const [editingTx, setEditingTx] = useState<StockTransaction | null>(null);
  const [editNoteText, setEditNoteText] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [noteEditError, setNoteEditError] = useState<string | null>(null);

  // Recycle bin confirmation
  const [showRecycleModal, setShowRecycleModal] = useState(false);
  const [recycling, setRecycling] = useState(false);

  const loadItemData = useCallback(async () => {
    if (!itemId) return;
    setLoading(true);
    setError(null);
    try {
      const [itemRes, txRes] = await Promise.all([
        fetch(`/api/stock/${itemId}`),
        fetch(`/api/stock/${itemId}/transactions`),
      ]);

      if (!itemRes.ok) throw new Error('Stock item not found or currently in Recycle Bin.');
      const itemData = await itemRes.json();
      setItem(itemData);

      if (txRes.ok) {
        const txData = await txRes.json();
        setTransactions(txData);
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

  // Mutable Note: Save updated note
  const handleSaveTransactionNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTx) return;

    setSavingNote(true);
    setNoteEditError(null);

    try {
      const res = await fetch(`/api/transactions/${editingTx.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notes: editNoteText.trim(),
          performedBy: user.name,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update transaction note');
      }

      // Update in local transaction list
      setTransactions((prev) =>
        prev.map((t) => (t.id === editingTx.id ? { ...t, notes: editNoteText.trim() } : t))
      );
      setToastMessage('Transaction note updated & recorded in audit log.');
      setEditingTx(null);
    } catch (err) {
      setNoteEditError(err instanceof Error ? err.message : 'Failed to update note');
    } finally {
      setSavingNote(false);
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
          trend={item.currentStock <= item.minThreshold ? 'down' : 'up'}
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
          <div>
            <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
              <span>Transaction Ledger</span>
              <span className="text-[11px] font-normal px-2 py-0.5 bg-blue-100 text-blue-800 rounded-full">
                Notes Mutable
              </span>
            </h2>
            <p className="text-xs text-gray-500">
              Verified stock movements. You can click on any note to edit or add remarks.
            </p>
          </div>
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
                  <th className="py-2.5 px-4 font-semibold">Notes (Click to Edit)</th>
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
                      {tx.performedBy}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-gray-500 whitespace-nowrap">
                      {tx.referenceId || '—'}
                    </td>
                    {/* MUTABLE NOTE CELL */}
                    <td className="py-3 px-4 max-w-xs">
                      <div className="flex items-center justify-between gap-2 group">
                        <span className="truncate text-gray-700" title={tx.notes || 'No note'}>
                          {tx.notes || <span className="text-gray-400 italic">No note added</span>}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTx(tx);
                            setEditNoteText(tx.notes || '');
                            setNoteEditError(null);
                          }}
                          className="opacity-70 group-hover:opacity-100 inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[11px] font-semibold text-blue-600 hover:text-blue-800 hover:bg-blue-50 border border-transparent hover:border-blue-200 transition-all shrink-0"
                          title="Edit transaction note"
                        >
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                          </svg>
                          Edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* MUTABLE NOTE EDIT MODAL */}
      {editingTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Edit Transaction Note</h3>
                <p className="text-xs text-gray-500">
                  {editingTx.type} of {editingTx.quantity} {item.unit} ({editingTx.id})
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

            <form onSubmit={handleSaveTransactionNote} className="space-y-4 text-xs">
              {noteEditError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">
                  {noteEditError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Remark / Note on Transaction
                </label>
                <textarea
                  rows={3}
                  required
                  placeholder="Update transaction remarks, delivery challan details, or contractor usage notes..."
                  value={editNoteText}
                  onChange={(e) => setEditNoteText(e.target.value)}
                  className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 text-xs"
                />
                <p className="text-[11px] text-gray-400 mt-1">
                  All note edits are automatically logged with your user identity in the module Audit Log.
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
                  disabled={savingNote}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingNote ? 'Saving…' : 'Save Note'}
                </button>
              </div>
            </form>
          </div>
        </div>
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
              ℹ️ The item will be held in the Recycle Bin for <strong>30 days</strong>, during which it can be restored at any time. After 30 days, it is automatically purged.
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
                  Notes / Reason <span className="text-gray-400 font-normal">(Mutable)</span>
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
