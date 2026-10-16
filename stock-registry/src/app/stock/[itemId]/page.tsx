'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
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
  const itemId = params?.itemId as string;
  const { user } = useSession();

  const [item, setItem] = useState<ConsumableItem & { departmentName?: string } | null>(null);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Transaction mutation form state
  const [showTxModal, setShowTxModal] = useState(false);
  const [txType, setTxType] = useState<TransactionType>('RESTOCK');
  const [txQuantity, setTxQuantity] = useState<number>(10);
  const [txReference, setTxReference] = useState('');
  const [txNotes, setTxNotes] = useState('');
  const [txSubmitting, setTxSubmitting] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  const loadItemData = useCallback(async () => {
    if (!itemId) return;
    setLoading(true);
    setError(null);
    try {
      const [itemRes, txRes] = await Promise.all([
        fetch(`/api/stock/${itemId}`),
        fetch(`/api/stock/${itemId}/transactions`),
      ]);

      if (!itemRes.ok) throw new Error('Stock item not found.');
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

      // Refresh item and history
      setShowTxModal(false);
      setTxReference('');
      setTxNotes('');
      loadItemData();
    } catch (err) {
      setTxError(err instanceof Error ? err.message : 'Failed to record transaction');
    } finally {
      setTxSubmitting(false);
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
        <p className="mb-4">{error ?? 'Item not found.'}</p>
        <Link href="/stock" className="text-blue-600 underline font-medium">
          &larr; Back to Stock Registry
        </Link>
      </div>
    );
  }

  const status = computeStockStatus(item.currentStock, item.minThreshold);

  return (
    <div className="space-y-6">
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
            <h2 className="text-sm font-bold text-gray-900">Immutable Audit Ledger</h2>
            <p className="text-xs text-gray-500">
              Verified stock movements, balance changes, work orders, and operator records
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
                  <th className="py-2.5 px-4 font-semibold">Notes</th>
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
                    <td className="py-3 px-4 text-gray-600 max-w-xs truncate" title={tx.notes || ''}>
                      {tx.notes || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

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
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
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
                <label className="block font-semibold text-gray-700 mb-1">Notes / Reason</label>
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
