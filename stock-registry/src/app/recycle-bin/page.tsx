'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useSession } from '@/lib/session-context';
import { userDisplayName } from '@/lib/users';
import type { RecycledItem, RecycledNote, RecycledTransaction } from '@/lib/types';
import type { RecycledCalendarEvent } from '@/lib/calendar-bin';

type BinTab = 'items' | 'transactions' | 'notes' | 'events';

const TX_SIGN: Record<string, string> = { RESTOCK: '+', ISSUE: '-', SCRAP: '-', ADJUST: '=' };

export default function RecycleBinPage() {
  const { user } = useSession();
  const [activeTab, setActiveTab] = useState<BinTab>('items');
  const [items, setItems] = useState<RecycledItem[]>([]);
  const [transactions, setTransactions] = useState<RecycledTransaction[]>([]);
  const [notes, setNotes] = useState<RecycledNote[]>([]);
  const [events, setEvents] = useState<RecycledCalendarEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  const fetchRecycledData = useCallback(async () => {
    setLoading(true);
    try {
      const [itemsRes, txRes, notesRes, eventsRes] = await Promise.all([
        fetch('/api/recycle-bin'),
        fetch('/api/recycle-bin?type=transactions'),
        fetch('/api/recycle-bin?type=notes'),
        fetch('/api/recycle-bin?type=events'),
      ]);

      if (itemsRes.ok) setItems(await itemsRes.json());
      if (txRes.ok) setTransactions(await txRes.json());
      if (notesRes.ok) setNotes(await notesRes.json());
      if (eventsRes.ok) setEvents(await eventsRes.json());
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
    if (toast) {
      const timer = setTimeout(() => setToast(null), 5000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  const restore = async (id: string, type: 'item' | 'transaction' | 'note' | 'event', successMessage: string) => {
    setActionInProgress(id);
    try {
      const res = await fetch(`/api/recycle-bin/${id}?type=${type}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ performedBy: user.name, type }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setToast({ kind: 'success', message: successMessage });
        await fetchRecycledData();
      } else {
        setToast({ kind: 'error', message: data.error || 'Failed to restore.' });
      }
    } catch (err) {
      console.error(err);
      setToast({ kind: 'error', message: 'Error contacting the server while restoring.' });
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

  const formatDate = (iso: string) => new Date(iso).toLocaleDateString('en-IN', { dateStyle: 'medium' });

  const tabs: { id: BinTab; label: string; count: number }[] = [
    { id: 'items', label: 'Stock Items', count: items.length },
    { id: 'transactions', label: 'Ledger Entries', count: transactions.length },
    { id: 'notes', label: 'Item Notes', count: notes.length },
    { id: 'events', label: 'Calendar Events', count: events.length },
  ];

  const emptyState = (title: string, description: string) => (
    <div className="p-12 text-center">
      <p className="font-bold text-sm text-gray-900">{title}</p>
      <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">{description}</p>
    </div>
  );

  const sectionHeader = (title: string, subtitle: string, count: number, unit: string) => (
    <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
      <div>
        <h2 className="text-sm font-bold text-gray-900">{title}</h2>
        <p className="text-xs text-gray-500">{subtitle}</p>
      </div>
      <span className="text-xs font-mono px-2 py-0.5 bg-gray-100 rounded text-gray-700">
        {count} {unit}
      </span>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toast && (
        <div
          className={`p-3 border text-xs font-semibold rounded-lg shadow-sm flex items-center justify-between animate-in fade-in ${
            toast.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
          role={toast.kind === 'error' ? 'alert' : 'status'}
        >
          <span>{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            className="ml-4 p-1 rounded-md opacity-70 hover:opacity-100 transition-opacity"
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
        <p className="text-amber-800 font-medium">
          Deleted stock items, ledger entries, notes, and calendar events can be restored within 30 days of deletion.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 pb-2">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-2 text-xs font-bold rounded-lg transition-colors ${
              activeTab === tab.id
                ? 'bg-blue-600 text-white shadow-2xs'
                : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
            }`}
          >
            <span>{tab.label}</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                activeTab === tab.id ? 'bg-blue-700 text-white' : 'bg-gray-100 text-gray-700'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Stock Items Tab */}
      {activeTab === 'items' && (
        <section className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          {sectionHeader('Binned Inventory Items', 'Deleted consumable stock items eligible for restoration', items.length, 'items')}

          {loading ? (
            <div className="p-12 text-center text-xs text-gray-500">Loading recycle bin…</div>
          ) : items.length === 0 ? (
            emptyState(
              'No stock items in Recycle Bin',
              'No inventory items have been deleted. When items are removed from the stock registry, they will appear here.'
            )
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
                      <td className="py-3 px-4 text-gray-600">{item.departmentName || item.moduleId}</td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-gray-700 whitespace-nowrap">
                        {item.currentStock} {item.unit}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-gray-500">{formatDate(item.deletedAt)}</td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">{getCountdownBadge(item.daysRemaining)}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            restore(item.id, 'item', `Restored "${item.name}" back to the active stock registry.`)
                          }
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

      {/* Ledger Entries Tab */}
      {activeTab === 'transactions' && (
        <section className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          {sectionHeader(
            'Binned Ledger Entries',
            "Deleted stock movements. Restoring one re-applies it to the item's balance.",
            transactions.length,
            'entries'
          )}

          {loading ? (
            <div className="p-12 text-center text-xs text-gray-500">Loading recycle bin…</div>
          ) : transactions.length === 0 ? (
            emptyState(
              'No ledger entries in Recycle Bin',
              'When a stock movement is deleted from an item ledger, it is held here for 30 days.'
            )
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Stock Item</th>
                    <th className="py-3 px-4 font-semibold">Movement</th>
                    <th className="py-3 px-4 font-semibold">Recorded</th>
                    <th className="py-3 px-4 font-semibold">Deleted Date</th>
                    <th className="py-3 px-4 font-semibold text-center">Auto-Purge Countdown</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {transactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-gray-50/70">
                      <td className="py-3 px-4">
                        {tx.itemDeleted || !tx.itemName ? (
                          <span className="font-semibold text-gray-900 block">{tx.itemName || tx.itemId}</span>
                        ) : (
                          <Link href={`/stock/${tx.itemId}`} className="font-semibold text-gray-900 hover:text-blue-600 hover:underline block">
                            {tx.itemName}
                          </Link>
                        )}
                        {tx.itemDeleted && (
                          <span className="text-[11px] text-amber-700">Item is also in the Recycle Bin</span>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-semibold text-gray-900">{tx.type}</span>{' '}
                        <span className="font-mono">
                          {TX_SIGN[tx.type] || ''}
                          {tx.quantity} {tx.unit || ''}
                        </span>
                        {tx.notes && (
                          <p className="text-[11px] text-gray-500 max-w-xs truncate" title={tx.notes}>
                            {tx.notes}
                          </p>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-gray-500">
                        {formatDate(tx.createdAt)} · {userDisplayName(tx.performedBy)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-gray-500">{formatDate(tx.deletedAt)}</td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">{getCountdownBadge(tx.daysRemaining)}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            restore(
                              tx.id,
                              'transaction',
                              `Restored ${tx.type} of ${tx.quantity} ${tx.unit || ''} to "${tx.itemName || tx.itemId}".`
                            )
                          }
                          disabled={actionInProgress === tx.id || tx.itemDeleted}
                          title={tx.itemDeleted ? 'Restore the stock item first' : undefined}
                          className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors disabled:opacity-50"
                        >
                          {actionInProgress === tx.id ? 'Restoring…' : 'Restore'}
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

      {/* Item Notes Tab */}
      {activeTab === 'notes' && (
        <section className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          {sectionHeader(
            'Binned Item Notes',
            'Deleted notes from consumable and asset threads, eligible for restore',
            notes.length,
            'notes'
          )}

          {loading ? (
            <div className="p-12 text-center text-xs text-gray-500">Loading recycle bin…</div>
          ) : notes.length === 0 ? (
            emptyState(
              'No notes in Recycle Bin',
              'When a note is deleted from a consumable or asset, it is preserved here for 30 days.'
            )
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Note</th>
                    <th className="py-3 px-4 font-semibold">Attached To</th>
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
                        {note.isPinned && (
                          <span className="text-[11px] text-amber-700 font-medium block mb-0.5">Pinned</span>
                        )}
                        <p className="text-gray-700 line-clamp-2 text-[11px] leading-relaxed">{note.content}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-semibold text-gray-900 block">{note.entityName || note.entityId}</span>
                        <span className="text-[11px] text-gray-500">
                          {note.entityType === 'ASSET' ? 'Asset' : 'Consumable'}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-gray-800 font-medium">{note.authorName}</td>
                      <td className="py-3 px-4 whitespace-nowrap text-gray-500">{formatDate(note.deletedAt)}</td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">{getCountdownBadge(note.daysRemaining)}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() =>
                            restore(
                              note.id,
                              'note',
                              `Restored note by ${note.authorName} to "${note.entityName || note.entityId}".`
                            )
                          }
                          disabled={actionInProgress === note.id}
                          className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors disabled:opacity-50"
                        >
                          {actionInProgress === note.id ? 'Restoring…' : 'Restore'}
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
      {/* Calendar Events Tab */}
      {activeTab === 'events' && (
        <section className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          {sectionHeader('Binned Calendar Events', 'Deleted custom calendar events, eligible for restore', events.length, 'events')}

          {loading ? (
            <div className="p-12 text-center text-xs text-gray-500">Loading recycle bin…</div>
          ) : events.length === 0 ? (
            emptyState(
              'No calendar events in Recycle Bin',
              'When a custom event is deleted from the calendar, it is held here for 30 days.'
            )
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                  <tr>
                    <th className="py-3 px-4 font-semibold">Event</th>
                    <th className="py-3 px-4 font-semibold">Due Date</th>
                    <th className="py-3 px-4 font-semibold">Created By</th>
                    <th className="py-3 px-4 font-semibold">Deleted Date</th>
                    <th className="py-3 px-4 font-semibold text-center">Auto-Purge Countdown</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {events.map((ev) => (
                    <tr key={ev.id} className="hover:bg-gray-50/70">
                      <td className="py-3 px-4">
                        <span className="font-semibold text-gray-900 block">{ev.title}</span>
                        <span className="text-[11px] text-gray-500">
                          {ev.status === 'COMPLETED' ? 'Completed' : 'Scheduled'}
                          {ev.recurrence !== 'NONE' ? ` · repeats ${ev.recurrence.toLowerCase()}` : ''}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-gray-500">{formatDate(ev.targetDate)}</td>
                      <td className="py-3 px-4 whitespace-nowrap text-gray-800 font-medium">{userDisplayName(ev.createdBy)}</td>
                      <td className="py-3 px-4 whitespace-nowrap text-gray-500">{formatDate(ev.deletedAt)}</td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">{getCountdownBadge(ev.daysRemaining)}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => restore(ev.id, 'event', `Restored "${ev.title}" to the calendar.`)}
                          disabled={actionInProgress === ev.id}
                          className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors disabled:opacity-50"
                        >
                          {actionInProgress === ev.id ? 'Restoring…' : 'Restore'}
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
