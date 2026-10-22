'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useSession } from '@/lib/session-context';
import type { RecycledItem, RecycledNote } from '@/lib/types';

export default function RecycleBinPage() {
  const { user } = useSession();
  const [activeTab, setActiveTab] = useState<'items' | 'notes'>('items');
  const [items, setItems] = useState<RecycledItem[]>([]);
  const [notes, setNotes] = useState<RecycledNote[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showEmptyConfirm, setShowEmptyConfirm] = useState(false);

  const fetchRecycledData = useCallback(async () => {
    setLoading(true);
    try {
      const [itemsRes, notesRes] = await Promise.all([
        fetch('/api/recycle-bin'),
        fetch('/api/recycle-bin?type=notes'),
      ]);

      if (itemsRes.ok) {
        const itemsData = await itemsRes.json();
        setItems(itemsData);
      }
      if (notesRes.ok) {
        const notesData = await notesRes.json();
        setNotes(notesData);
      }
    } catch (e) {
      console.error('Failed to load recycle bin data:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRecycledData();
  }, [fetchRecycledData]);

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Restore Stock Item
  const handleRestoreItem = async (item: RecycledItem) => {
    setActionInProgress(item.id);
    try {
      const res = await fetch(`/api/recycle-bin/${item.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ performedBy: user.name }),
      });

      if (res.ok) {
        setToastMessage(`✓ Restored "${item.name}" back to the active stock registry.`);
        await fetchRecycledData();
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

  // Permanently Delete Stock Item
  const handlePermanentDeleteItem = async (item: RecycledItem) => {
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
        await fetchRecycledData();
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

  // Restore Handover Note
  const handleRestoreNote = async (note: RecycledNote) => {
    setActionInProgress(note.id);
    try {
      const res = await fetch(`/api/recycle-bin/${note.id}?type=note`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ performedBy: user.name, type: 'note' }),
      });

      if (res.ok) {
        setToastMessage(`✓ Restored note "${note.title || 'Note'}" back to the Handover Notes board.`);
        await fetchRecycledData();
      } else {
        alert('Failed to restore note.');
      }
    } catch (err) {
      console.error(err);
      alert('Error restoring note.');
    } finally {
      setActionInProgress(null);
    }
  };

  // Permanently Delete Handover Note
  const handlePermanentDeleteNote = async (note: RecycledNote) => {
    if (!confirm(`Are you sure you want to permanently delete note "${note.title || note.content.slice(0, 30)}"? This cannot be undone.`)) {
      return;
    }

    setActionInProgress(note.id);
    try {
      const res = await fetch(`/api/recycle-bin/${note.id}?type=note&performedBy=${encodeURIComponent(user.name)}`, {
        method: 'DELETE',
      });

      if (res.ok) {
        setToastMessage(`Permanently deleted note.`);
        await fetchRecycledData();
      } else {
        alert('Failed to delete note permanently.');
      }
    } catch (err) {
      console.error(err);
      alert('Error deleting note.');
    } finally {
      setActionInProgress(null);
    }
  };

  // Empty Bin (for selected category or all)
  const handleEmptyRecycleBin = async () => {
    try {
      const endpoint =
        activeTab === 'notes'
          ? `/api/recycle-bin?type=notes&performedBy=${encodeURIComponent(user.name)}`
          : `/api/recycle-bin?performedBy=${encodeURIComponent(user.name)}`;

      const res = await fetch(endpoint, {
        method: 'DELETE',
      });

      if (res.ok) {
        setToastMessage(activeTab === 'notes' ? 'Recycled notes emptied.' : 'Recycle bin items emptied.');
        setShowEmptyConfirm(false);
        await fetchRecycledData();
      }
    } catch (err) {
      console.error(err);
      alert('Error emptying recycle bin.');
    }
  };

  const getCountdownBadge = (daysRemaining?: number) => {
    const daysLeft = daysRemaining ?? 30;
    const countdownColor =
      daysLeft > 15
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : daysLeft > 5
        ? 'bg-amber-50 text-amber-700 border-amber-200'
        : 'bg-red-50 text-red-700 border-red-200 animate-pulse';

    return (
      <span className={`inline-block px-2.5 py-1 rounded-full text-[11px] font-bold border ${countdownColor}`}>
        ⏳ {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
      </span>
    );
  };

  const getCategoryBadge = (category: string) => {
    switch (category) {
      case 'URGENT':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-800 border border-red-200">⚠️ Urgent</span>;
      case 'HANDOVER':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">🎒 Handover</span>;
      case 'FACILITY_TIP':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">💡 Tip</span>;
      case 'PROCUREMENT':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">📦 Procurement</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-100 text-gray-800 border border-gray-200">💬 General</span>;
    }
  };

  const currentTabCount = activeTab === 'items' ? items.length : notes.length;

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
            Quarantine area for soft-deleted stock items and handover notes. Records are automatically purged after 30 calendar days.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/stock"
            className="px-3 py-1.5 text-xs font-semibold rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors shadow-2xs"
          >
            &larr; Stock Registry
          </Link>
          <Link
            href="/notes"
            className="px-3 py-1.5 text-xs font-semibold rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors shadow-2xs"
          >
            💬 Notes Log
          </Link>
          {currentTabCount > 0 && (
            <button
              type="button"
              onClick={() => setShowEmptyConfirm(true)}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-red-600 text-white hover:bg-red-700 transition-colors shadow-2xs"
            >
              Empty {activeTab === 'items' ? 'Stock Items' : 'Notes'}
            </button>
          )}
        </div>
      </div>

      {/* Notice Banner */}
      <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-start gap-3 shadow-2xs">
        <span className="text-lg shrink-0">ℹ️</span>
        <div>
          <p className="font-bold">30-Day Automated Retention Policy</p>
          <p className="mt-0.5 text-amber-800 leading-relaxed">
            Per campus operational guidelines, deleting items or handover notes does not immediately destroy them. They are safely quarantined in this Recycle Bin for 30 days. Any team member can restore them at any time with full data integrity.
          </p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-gray-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab('items')}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-colors ${
            activeTab === 'items'
              ? 'bg-emerald-600 text-white shadow-2xs'
              : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
          }`}
        >
          <span>📦 Quarantined Stock Items</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] ${
              activeTab === 'items' ? 'bg-emerald-700 text-white' : 'bg-gray-100 text-gray-700'
            }`}
          >
            {items.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('notes')}
          className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-colors ${
            activeTab === 'notes'
              ? 'bg-blue-600 text-white shadow-2xs'
              : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
          }`}
        >
          <span>💬 Quarantined Handover Notes</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] ${
              activeTab === 'notes' ? 'bg-blue-700 text-white' : 'bg-gray-100 text-gray-700'
            }`}
          >
            {notes.length}
          </span>
        </button>
      </div>

      {/* Quarantined Stock Items Tab */}
      {activeTab === 'items' && (
        <section className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-gray-900">Quarantined Inventory Items</h2>
              <p className="text-xs text-gray-500">Deleted consumable stock items eligible for restoration or permanent purge</p>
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
              <p className="font-bold text-sm text-gray-900">No stock items in Recycle Bin</p>
              <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                No inventory items have been deleted. When items are removed from the stock registry, they will appear here.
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
                  {items.map((item) => (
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
                        {getCountdownBadge(item.daysRemaining)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleRestoreItem(item)}
                            disabled={actionInProgress === item.id}
                            className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors disabled:opacity-50"
                          >
                            {actionInProgress === item.id ? 'Restoring…' : '↺ Restore'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePermanentDeleteItem(item)}
                            disabled={actionInProgress === item.id}
                            className="px-2.5 py-1 text-xs font-semibold rounded bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 transition-colors disabled:opacity-50"
                          >
                            Delete Forever
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Quarantined Handover Notes Tab */}
      {activeTab === 'notes' && (
        <section className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-gray-900">Quarantined Handover Notes</h2>
              <p className="text-xs text-gray-500">Soft-deleted institutional notices and handover logs eligible for restore</p>
            </div>
            <span className="text-xs font-mono px-2 py-0.5 bg-gray-100 rounded text-gray-700">
              {notes.length} notes
            </span>
          </div>

          {loading ? (
            <div className="p-12 text-center text-xs text-gray-500">Loading recycle bin…</div>
          ) : notes.length === 0 ? (
            <div className="p-12 text-center">
              <span className="text-4xl block mb-2">💬</span>
              <p className="font-bold text-sm text-gray-900">No handover notes in Recycle Bin</p>
              <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
                No handover notes have been deleted. When notes are removed from the institutional notice board, they will be preserved here for 30 days.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Note &amp; Category</th>
                    <th className="py-3 px-4 font-semibold">Author</th>
                    <th className="py-3 px-4 font-semibold">Deleted Date</th>
                    <th className="py-3 px-4 font-semibold text-center">Auto-Purge Countdown</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {notes.map((note) => (
                    <tr key={note.id} className="hover:bg-gray-50/70">
                      <td className="py-3 px-4 max-w-md">
                        <div className="flex items-center gap-2 mb-1">
                          {getCategoryBadge(note.category)}
                          {note.isPinned && (
                            <span className="text-[11px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                              📌 Pinned
                            </span>
                          )}
                        </div>
                        {note.title && <span className="font-bold text-gray-900 block">{note.title}</span>}
                        <p className="text-gray-600 line-clamp-2 text-[11px] leading-relaxed mt-0.5">
                          {note.content}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-gray-800 font-medium">
                        {note.authorName}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-gray-500">
                        {new Date(note.deletedAt).toLocaleDateString('en-IN', {
                          dateStyle: 'medium',
                        })}
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {getCountdownBadge(note.daysRemaining)}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleRestoreNote(note)}
                            disabled={actionInProgress === note.id}
                            className="px-2.5 py-1 text-xs font-semibold rounded bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors disabled:opacity-50"
                          >
                            {actionInProgress === note.id ? 'Restoring…' : '↺ Restore Note'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePermanentDeleteNote(note)}
                            disabled={actionInProgress === note.id}
                            className="px-2.5 py-1 text-xs font-semibold rounded bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 transition-colors disabled:opacity-50"
                          >
                            Delete Forever
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Empty Bin Confirmation Modal */}
      {showEmptyConfirm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <h3 className="text-base font-bold text-gray-900">
              Empty Quarantined {activeTab === 'items' ? 'Stock Items' : 'Handover Notes'}?
            </h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              This will permanently purge all {currentTabCount} quarantined {activeTab === 'items' ? 'items and their transaction ledger entries' : 'handover notes'} immediately. This action cannot be reversed.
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
                Permanently Empty
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
