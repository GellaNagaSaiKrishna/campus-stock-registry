'use client';

import React, { useState, useEffect, useCallback } from 'react';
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
        setToastMessage(`Restored "${item.name}" back to the active stock registry.`);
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
        setToastMessage(`Restored note "${note.title || 'Note'}" back to the Handover Notes board.`);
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
        {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
      </span>
    );
  };

  const getCategoryBadge = (category: string) => {
    switch (category) {
      case 'URGENT':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-800 border border-red-200">Urgent</span>;
      case 'HANDOVER':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">Handover</span>;
      case 'FACILITY_TIP':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">Tip</span>;
      case 'PROCUREMENT':
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200">Procurement</span>;
      default:
        return <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-gray-100 text-gray-800 border border-gray-200">General</span>;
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
            className="text-emerald-600 hover:text-emerald-900 ml-4 p-1 rounded-md transition-colors"
            aria-label="Dismiss alert"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">Recycle Bin</h1>
      </div>

      {/* Notice Banner */}
      <div className="p-4 rounded-xl bg-amber-50/80 border border-amber-200 text-amber-900 text-xs flex items-center gap-3 shadow-2xs">
        <svg className="w-5 h-5 text-amber-600 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
        <p className="text-amber-800 font-medium">deleted items can be restored in due time</p>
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
          <span>Binned Stock Items</span>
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
          <span>Binned Handover Notes</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] ${
              activeTab === 'notes' ? 'bg-blue-700 text-white' : 'bg-gray-100 text-gray-700'
            }`}
          >
            {notes.length}
          </span>
        </button>
      </div>

      {/* Binned Stock Items Tab */}
      {activeTab === 'items' && (
        <section className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-gray-900">Binned Inventory Items</h2>
              <p className="text-xs text-gray-500">Deleted consumable stock items eligible for restoration</p>
            </div>
            <span className="text-xs font-mono px-2 py-0.5 bg-gray-100 rounded text-gray-700">
              {items.length} items
            </span>
          </div>

          {loading ? (
            <div className="p-12 text-center text-xs text-gray-500">Loading recycle bin…</div>
          ) : items.length === 0 ? (
            <div className="p-12 text-center">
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
                        <button
                          type="button"
                          onClick={() => handleRestoreItem(item)}
                          disabled={actionInProgress === item.id}
                          className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors disabled:opacity-50"
                        >
                          {actionInProgress === item.id ? 'Restoring…' : 'Restore'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Binned Handover Notes Tab */}
      {activeTab === 'notes' && (
        <section className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-gray-900">Binned Handover Notes</h2>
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
                            <span className="text-[11px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200 font-medium">
                              Pinned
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
                        <button
                          type="button"
                          onClick={() => handleRestoreNote(note)}
                          disabled={actionInProgress === note.id}
                          className="px-2.5 py-1 text-xs font-semibold rounded bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200 transition-colors disabled:opacity-50"
                        >
                          {actionInProgress === note.id ? 'Restoring…' : 'Restore Note'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
