'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import MetricCard from '@/components/ui/MetricCard';
import type { AuditLogEntry } from '@/lib/types';
import { userDisplayName } from '@/lib/users';

const ACTION_COLORS: Record<string, string> = {
  STOCK_RESTOCK: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  STOCK_ISSUE: 'bg-amber-50 text-amber-700 border-amber-200',
  STOCK_ADJUST: 'bg-blue-50 text-blue-700 border-blue-200',
  STOCK_SCRAP: 'bg-red-50 text-red-700 border-red-200',
  STOCK_CREATED: 'bg-teal-50 text-teal-700 border-teal-200',
  STOCK_UPDATED: 'bg-sky-50 text-sky-700 border-sky-200',
  STOCK_RECYCLED: 'bg-orange-50 text-orange-700 border-orange-200',
  STOCK_RESTORED: 'bg-green-50 text-green-700 border-green-200',
  STOCK_PERMANENTLY_DELETED: 'bg-rose-50 text-rose-800 border-rose-300',
  RECYCLE_BIN_EMPTIED: 'bg-rose-50 text-rose-800 border-rose-300',
  TRANSACTION_NOTE_EDITED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  TRANSACTION_UPDATED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  TRANSACTION_RECYCLED: 'bg-orange-50 text-orange-700 border-orange-200',
  TRANSACTION_RESTORED: 'bg-green-50 text-green-700 border-green-200',
  TRANSACTION_PERMANENTLY_DELETED: 'bg-rose-50 text-rose-800 border-rose-300',
  ITEM_NOTE_POSTED: 'bg-purple-50 text-purple-700 border-purple-200',
  ITEM_NOTE_EDITED: 'bg-purple-50 text-purple-700 border-purple-200',
  ITEM_NOTE_PINNED: 'bg-purple-50 text-purple-700 border-purple-200',
  ITEM_NOTE_UNPINNED: 'bg-purple-50 text-purple-700 border-purple-200',
  ITEM_NOTE_RECYCLED: 'bg-orange-50 text-orange-700 border-orange-200',
  ITEM_NOTE_RESTORED: 'bg-green-50 text-green-700 border-green-200',
  ITEM_NOTE_PERMANENTLY_DELETED: 'bg-rose-50 text-rose-800 border-rose-300',
  // Legacy entries from the retired global Notes board
  HANDOVER_NOTE_POSTED: 'bg-purple-50 text-purple-700 border-purple-200',
  HANDOVER_NOTE_EDITED: 'bg-purple-50 text-purple-700 border-purple-200',
  HANDOVER_NOTE_DELETED: 'bg-gray-100 text-gray-700 border-gray-300',
  CALENDAR_EVENT_CREATED: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  CALENDAR_EVENT_COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CALENDAR_EVENT_REOPENED: 'bg-amber-50 text-amber-700 border-amber-200',
  CALENDAR_EVENT_UPDATED: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  CALENDAR_EVENT_RECYCLED: 'bg-orange-50 text-orange-700 border-orange-200',
  CALENDAR_EVENT_RESTORED: 'bg-green-50 text-green-700 border-green-200',
  CALENDAR_EVENT_PERMANENTLY_DELETED: 'bg-rose-50 text-rose-800 border-rose-300',
  ASSET_CREATED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  ASSET_UPDATED: 'bg-sky-50 text-sky-700 border-sky-200',
  ASSET_STATUS_CHANGED: 'bg-amber-50 text-amber-700 border-amber-200',
  ASSET_DELETED: 'bg-rose-50 text-rose-800 border-rose-300',
  ASSET_MAINTENANCE_LOGGED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  ASSET_SERVICE_SCHEDULED: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  ASSET_SERVICE_RESCHEDULED: 'bg-cyan-50 text-cyan-700 border-cyan-200',
  ASSET_SERVICE_CANCELLED: 'bg-orange-50 text-orange-700 border-orange-200',
};

const MOVEMENT_ACTIONS = ['STOCK_RESTOCK', 'STOCK_ISSUE', 'STOCK_ADJUST', 'STOCK_SCRAP'];

const isMovement = (l: AuditLogEntry) => MOVEMENT_ACTIONS.includes(l.action);
const isLedgerEdit = (l: AuditLogEntry) => l.action.startsWith('TRANSACTION_');
const isAssetEvent = (l: AuditLogEntry) => l.entityType === 'ASSET' || l.action.startsWith('ASSET_');
const isNoteEvent = (l: AuditLogEntry) => l.action.startsWith('ITEM_NOTE_') || l.action.startsWith('HANDOVER_NOTE_');
const isCalendarEvent = (l: AuditLogEntry) => l.action.startsWith('CALENDAR_EVENT_');
const isRecycleEvent = (l: AuditLogEntry) =>
  /_(RECYCLED|RESTORED|PERMANENTLY_DELETED)$/.test(l.action) || l.action === 'RECYCLE_BIN_EMPTIED';

const CATEGORY_FILTERS: Record<string, (l: AuditLogEntry) => boolean> = {
  STOCK_MOVEMENTS: isMovement,
  LEDGER_EDITS: isLedgerEdit,
  ASSETS: isAssetEvent,
  ITEM_NOTES: isNoteEvent,
  CALENDAR: isCalendarEvent,
  RECYCLE_BIN: isRecycleEvent,
};

/** Convert a <input type="datetime-local"> value (local time) to an ISO instant. */
function localInputToIso(value: string, endOfMinute = false): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  if (endOfMinute) date.setSeconds(59, 999);
  return date.toISOString();
}

export default function AuditLogPage() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [actionCategory, setActionCategory] = useState<string>('ALL');
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);

  // Date-time range and user filters (applied server-side)
  const [afterInput, setAfterInput] = useState('');
  const [beforeInput, setBeforeInput] = useState('');
  const [userFilter, setUserFilter] = useState('');
  const [actors, setActors] = useState<string[]>([]);

  const fromIso = localInputToIso(afterInput);
  const toIso = localInputToIso(beforeInput, true);
  const rangeInvalid = Boolean(fromIso && toIso && fromIso > toIso);

  // Debounce free-text search so we don't query on every keystroke
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const fetchLogs = useCallback(async () => {
    if (rangeInvalid) return;
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams({ limit: '500' });
      if (debouncedSearch) params.set('search', debouncedSearch);
      if (userFilter) params.set('user', userFilter);
      if (fromIso) params.set('from', fromIso);
      if (toIso) params.set('to', toIso);

      const res = await fetch(`/api/audit?${params.toString()}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to load audit logs');
      setLogs(data);
    } catch (e) {
      console.error('Failed to load audit logs:', e);
      setLoadError(e instanceof Error ? e.message : 'Failed to load audit logs');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, userFilter, fromIso, toIso, rangeInvalid]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  useEffect(() => {
    fetch('/api/audit/actors')
      .then((res) => (res.ok ? res.json() : []))
      .then(setActors)
      .catch(() => setActors([]));
  }, []);

  const hasServerFilters = Boolean(debouncedSearch || userFilter || afterInput || beforeInput);

  const clearFilters = () => {
    setSearch('');
    setDebouncedSearch('');
    setAfterInput('');
    setBeforeInput('');
    setUserFilter('');
    setActionCategory('ALL');
  };

  // Filtered logs (category pills are applied on top of the server-side filters)
  const filteredLogs = useMemo(() => {
    const matcher = CATEGORY_FILTERS[actionCategory];
    return matcher ? logs.filter(matcher) : logs;
  }, [logs, actionCategory]);

  // Derived counts
  const counts = useMemo(
    () => ({
      movements: logs.filter(isMovement).length,
      ledgerEdits: logs.filter(isLedgerEdit).length,
      assets: logs.filter(isAssetEvent).length,
      notes: logs.filter(isNoteEvent).length,
      calendar: logs.filter(isCalendarEvent).length,
      recycle: logs.filter(isRecycleEvent).length,
    }),
    [logs]
  );

  // CSV Export
  const handleExportCSV = () => {
    if (filteredLogs.length === 0) return;
    const headers = ['Timestamp', 'Action', 'Entity Type', 'Entity Name', 'Entity ID', 'Performed By', 'Details'];
    const rows = filteredLogs.map((l) => [
      `"${new Date(l.createdAt).toISOString()}"`,
      `"${l.action}"`,
      `"${l.entityType}"`,
      `"${(l.entityName || '').replace(/"/g, '""')}"`,
      `"${l.entityId}"`,
      `"${l.performedBy.replace(/"/g, '""')}"`,
      `"${(l.details || '').replace(/"/g, '""')}"`,
    ]);
    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `stock_registry_audit_log_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-gray-900">Module Audit Log</h1>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Tamper-evident record of stock movements, ledger edits, item notes, deletions/restorations, and calendar activity.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={fetchLogs}
            className="px-3 py-1.5 text-xs font-semibold rounded-md border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 transition-colors shadow-2xs"
          >
            ↻ Refresh
          </button>
          <button
            type="button"
            onClick={handleExportCSV}
            disabled={filteredLogs.length === 0}
            className="px-3 py-1.5 text-xs font-semibold rounded-md bg-blue-600 text-white hover:bg-blue-700 transition-colors shadow-2xs disabled:opacity-50"
          >
            ↓ Export CSV ({filteredLogs.length})
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title={hasServerFilters ? 'Matching Audit Events' : 'Total Audit Events'}
          value={loading ? '...' : logs.length}
          subtitle={hasServerFilters ? 'Within the current filters' : 'System & user operations tracked'}
        />
        <MetricCard
          title="Stock Ledger Movements"
          value={loading ? '...' : counts.movements}
          subtitle="Restocks, issues, adjustments"
        />
        <MetricCard
          title="Ledger Edits"
          value={loading ? '...' : counts.ledgerEdits}
          subtitle="Edited, deleted, or restored entries"
        />
        <MetricCard
          title="Recycle Bin Events"
          value={loading ? '...' : counts.recycle}
          subtitle="Soft deletes & restorations"
        />
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {/* Search input */}
          <div>
            <label htmlFor="audit-search" className="block font-semibold text-gray-600 mb-1">Search</label>
            <div className="relative">
              <input
                id="audit-search"
                type="search"
                placeholder="Item, action, or details…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              />
              <svg
                className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-2 pointer-events-none"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
          </div>

          {/* User filter */}
          <div>
            <label htmlFor="audit-user" className="block font-semibold text-gray-600 mb-1">User</label>
            <select
              id="audit-user"
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
              className="w-full py-1.5 px-2.5 text-xs rounded-lg border border-gray-300 bg-white text-gray-700 focus:ring-2 focus:ring-blue-500"
            >
              <option value="">All users</option>
              {actors.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>

          {/* Date-time range */}
          <div>
            <label htmlFor="audit-after" className="block font-semibold text-gray-600 mb-1">After</label>
            <input
              id="audit-after"
              type="datetime-local"
              value={afterInput}
              max={beforeInput || undefined}
              onChange={(e) => setAfterInput(e.target.value)}
              className={`w-full py-1.5 px-2.5 text-xs rounded-lg border bg-white text-gray-700 focus:ring-2 focus:ring-blue-500 ${
                rangeInvalid ? 'border-red-400' : 'border-gray-300'
              }`}
            />
          </div>
          <div>
            <label htmlFor="audit-before" className="block font-semibold text-gray-600 mb-1">Before</label>
            <input
              id="audit-before"
              type="datetime-local"
              value={beforeInput}
              min={afterInput || undefined}
              onChange={(e) => setBeforeInput(e.target.value)}
              className={`w-full py-1.5 px-2.5 text-xs rounded-lg border bg-white text-gray-700 focus:ring-2 focus:ring-blue-500 ${
                rangeInvalid ? 'border-red-400' : 'border-gray-300'
              }`}
            />
          </div>
        </div>

        {rangeInvalid && (
          <p className="text-xs text-red-600" role="alert">
            &ldquo;After&rdquo; must be earlier than &ldquo;Before&rdquo;.
          </p>
        )}

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-3 border-t border-gray-100">
          {/* Category Pills */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { id: 'ALL', label: `All Events (${logs.length})` },
              { id: 'STOCK_MOVEMENTS', label: `Movements (${counts.movements})` },
              { id: 'LEDGER_EDITS', label: `Ledger Edits (${counts.ledgerEdits})` },
              { id: 'ASSETS', label: `Assets (${counts.assets})` },
              { id: 'ITEM_NOTES', label: `Item Notes (${counts.notes})` },
              { id: 'CALENDAR', label: `Calendar (${counts.calendar})` },
              { id: 'RECYCLE_BIN', label: `Recycle Bin (${counts.recycle})` },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActionCategory(cat.id)}
                className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                  actionCategory === cat.id
                    ? 'bg-blue-600 text-white font-semibold shadow-2xs'
                    : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {(hasServerFilters || actionCategory !== 'ALL') && (
            <button
              type="button"
              onClick={clearFilters}
              className="self-start md:self-auto text-xs font-semibold text-blue-600 hover:text-blue-800 whitespace-nowrap"
            >
              Clear filters
            </button>
          )}
        </div>
      </div>

      {/* Audit Log Table */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-gray-500">Loading audit records…</div>
        ) : loadError ? (
          <div className="p-12 text-center text-xs text-red-600">{loadError}</div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-12 text-center text-xs text-gray-400">
            No audit records found matching your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                <tr>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">Timestamp</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">Action Type</th>
                  <th className="py-3 px-4 font-semibold">Entity Target</th>
                  <th className="py-3 px-4 font-semibold whitespace-nowrap">Actor</th>
                  <th className="py-3 px-4 font-semibold">Details &amp; Trace</th>
                  <th className="py-3 px-4 font-semibold text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {filteredLogs.map((log) => {
                  const badgeClass =
                    ACTION_COLORS[log.action] || 'bg-gray-100 text-gray-700 border-gray-200';
                  return (
                    <tr
                      key={log.id}
                      onClick={() => setSelectedLog(log)}
                      className="hover:bg-blue-50/50 cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 whitespace-nowrap text-gray-500 font-mono text-[11px]">
                        {new Date(log.createdAt).toLocaleString('en-IN', {
                          dateStyle: 'medium',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-bold border ${badgeClass}`}>
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-gray-900 block truncate max-w-xs">
                          {log.entityName || log.entityId}
                        </span>
                        <span className="text-[10px] text-gray-400 font-mono">
                          {log.entityType} · {log.entityId}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-medium text-gray-900">
                        {userDisplayName(log.performedBy)}
                      </td>
                      <td className="py-3 px-4 max-w-md">
                        <p className="truncate text-gray-600 text-xs" title={log.details || ''}>
                          {log.details || '—'}
                        </p>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span className="text-blue-600 font-semibold hover:underline">
                          Details &rarr;
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Selected Audit Log Modal */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Audit Record Details</h3>
                <p className="text-xs font-mono text-gray-400">{selectedLog.id}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 bg-gray-50 rounded-lg">
                <div>
                  <span className="text-gray-500 block">Action Executed</span>
                  <span className="font-bold text-gray-900 text-sm">{selectedLog.action}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Timestamp</span>
                  <span className="font-medium text-gray-900">
                    {new Date(selectedLog.createdAt).toLocaleString('en-IN', {
                      dateStyle: 'full',
                      timeStyle: 'medium',
                    })}
                  </span>
                </div>
                <div>
                  <span className="text-gray-500 block">Operator / Performed By</span>
                  <span className="font-semibold text-gray-900">{userDisplayName(selectedLog.performedBy)}</span>
                </div>
                <div>
                  <span className="text-gray-500 block">Target Entity</span>
                  <span className="font-semibold text-gray-900">
                    {selectedLog.entityType} ({selectedLog.entityName || selectedLog.entityId})
                  </span>
                </div>
              </div>

              <div>
                <label className="font-semibold text-gray-700 block mb-1">Details &amp; Audit Trace</label>
                <div className="p-3 bg-gray-100/70 rounded-md font-mono text-[11px] text-gray-800 break-words whitespace-pre-wrap border border-gray-200">
                  {selectedLog.details || 'No additional parameters logged'}
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t">
              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="px-4 py-2 bg-gray-900 text-white rounded-md text-xs font-semibold hover:bg-gray-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

