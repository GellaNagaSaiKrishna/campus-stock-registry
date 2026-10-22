'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import EmptyState from '@/components/ui/EmptyState';
import { useSession } from '@/lib/session-context';
import type { RecycledItem } from '@/lib/types';

export default function RecycleBinPage() {
  const { user } = useSession();
  const [items, setItems] = useState<RecycledItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showEmptyConfirm, setShowEmptyConfirm] = useState(false);

  const fetchRecycledItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/recycle-bin');
      if (res.ok) {
        const data = await res.json();
        setItems(data);
      }
    } catch (e) {
      console.error('Failed to load recycle bin:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecycledItems();
  }, [fetchRecycledItems]);

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Restore item
  const handleRestore = async (item: RecycledItem) => {
    setActionInProgress(item.id);
    try {
      const res = await fetch(`/api/recycle-bin/${item.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ performedBy: user.name }),
      });

      if (res.ok) {
        setToastMessage(`✓ Restored "${item.name}" back to the active stock registry.`);
        await fetchRecycledItems();
      } else {
        alert('Failed to restore item.');
      }
    } catch (err) {
      console.error(err);
      alert('Error restoring item.');
    } finally {
      setActionInProgress(null);
    }
  };

  // Permanently delete item
  const handlePermanentDelete = async (item: RecycledItem) => {
    if (!confirm(`Are you sure you want to permanently delete "${item.name}"? This cannot be undone.`)) {
      return;
    }

    setActionInProgress(item.id);
    try {
      const res = await fetch(`/api/recycle-bin/${item.id}?performedBy=${encodeURIComponent(user.name)}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        setToastMessage(`Permanently deleted "${item.name}".`);
        await fetchRecycledItems();
      } else {
        alert('Failed to delete item permanently.');
      }
    } catch (err) {
      console.error(err);
      alert('Error deleting item.');
    } finally {
      setActionInProgress(null);
    }
  };

  // Empty entire bin
  const handleEmptyRecycleBin = async () => {
    try {
      const res = await fetch(`/api/recycle-bin?performedBy=${encodeURIComponent(user.name)}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        setToastMessage('Recycle bin has been emptied.');
        setShowEmptyConfirm(false);
        await fetchRecycledItems();
      }
    } catch (err) {
      console.error(err);
      alert('Error emptying recycle bin.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-lg shadow-sm flex items-center justify-between animate-in fade-in">
          <span>{toastMessage}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="text-emerald-600 hover:text-emerald-900 ml-4 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-2xl">🗑️</span>
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">Recycle Bin</h1>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Items remain here for 30 days before automated permanent deletion. You can restore items at any time.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/stock"
            className="px-3 py-1.5 text-xs font-semibold rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors shadow-2xs"
          >
            &larr; Back to Stock Registry
          </Link>
          {items.length > 0 && (
            <button
              type="button"
              onClick={() => setShowEmptyConfirm(true)}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-red-600 text-white hover:bg-red-700 transition-colors shadow-2xs"
            >
              Empty Recycle Bin
            </button>
          )}
        </div>
      </div>

      {/* Notice Banner */}
      <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-start gap-3 shadow-2xs">
        <span className="text-lg shrink-0">ℹ️</span>
        <div>
          <p className="font-bold">30-Day Retention Policy</p>
          <p className="mt-0.5 text-amber-800 leading-relaxed">
            Per campus operational guidelines, deleting stock does not immediately purge records. Items are safely quarantined in this Recycle Bin for 30 calendar days. If not restored within 30 days, they are automatically purged.
          </p>
        </div>
      </div>

      {/* Recycled Items Table */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-gray-900">Quarantined Inventory Items</h2>
            <p className="text-xs text-gray-500">Items eligible for restoration or permanent purge</p>
          </div>
          <span className="text-xs font-mono px-2 py-0.5 bg-gray-100 rounded text-gray-700">
            {items.length} items
          </span>
        </div>

        {loading ? (
          <div className="p-12 text-center text-xs text-gray-500">Loading recycle bin…</div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center">
            <span className="text-4xl block mb-2">✨</span>
            <p className="font-bold text-sm text-gray-900">Recycle Bin is empty</p>
            <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
              No items have been deleted. When items are removed from the stock registry, they will appear here.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Item &amp; SKU</th>
                  <th className="py-3 px-4 font-semibold">Department / Module</th>
                  <th className="py-3 px-4 font-semibold text-right">Last Recorded Balance</th>
                  <th className="py-3 px-4 font-semibold">Deleted Date</th>
                  <th className="py-3 px-4 font-semibold text-center">Auto-Purge Countdown</th>
                  <th className="py-3 px-4 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {items.map((item) => {
                  const daysLeft = item.daysRemaining ?? 30;
                  const countdownColor =
                    daysLeft > 15
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : daysLeft > 5
                      ? 'bg-amber-50 text-amber-700 border-amber-200'
                      : 'bg-red-50 text-red-700 border-red-200 animate-pulse';

                  return (
                    <tr key={item.id} className="hover:bg-gray-50/70">
                      <td className="py-3 px-4">
                        <span className="font-semibold text-gray-900 block">{item.name}</span>
                        <span className="font-mono text-[11px] text-gray-500">SKU: {item.sku}</span>
                      </td>
                      <td className="py-3 px-4 text-gray-600">
                        {item.departmentName || item.moduleId}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-gray-700 whitespace-nowrap">
                        {item.currentStock} {item.unit}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-gray-500">
                        {new Date(item.deletedAt).toLocaleDateString('en-IN', {
                          dateStyle: 'medium',
                        })}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        <span className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border ${countdownColor}`}>
                          ⏳ {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleRestore(item)}
                            disabled={actionInProgress === item.id}
                            className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors disabled:opacity-50"
                          >
                            {actionInProgress === item.id ? 'Restoring…' : '↺ Restore'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePermanentDelete(item)}
                            disabled={actionInProgress === item.id}
                            className="px-2.5 py-1 text-xs font-semibold rounded bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 transition-colors disabled:opacity-50"
                          >
                            Delete Forever
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Empty Bin Confirmation Modal */}
      {showEmptyConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <h3 className="text-base font-bold text-gray-900">Empty Recycle Bin?</h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              This will permanently delete all {items.length} quarantined items and their historical ledger entries from the database immediately. This action cannot be reversed.
            </p>
            <div className="flex justify-end gap-2 pt-3 border-t">
              <button
                type="button"
                onClick={() => setShowEmptyConfirm(false)}
                className="px-4 py-2 border rounded-md text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleEmptyRecycleBin}
                className="px-4 py-2 bg-red-600 text-white rounded-md text-xs font-semibold hover:bg-red-700"
              >
                Permanently Empty All
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

