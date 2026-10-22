'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import MetricCard from '@/components/ui/MetricCard';
import StatusBadge from '@/components/ui/StatusBadge';
import { useSession } from '@/lib/session-context';
import type {
  ConsumableItem,
  Asset,
  TransactionType,
  AuditLogEntry,
  HandoverNote,
} from '@/lib/types';
import { computeStockStatus } from '@/lib/types';

export default function DashboardPage() {
  const { user } = useSession();

  // State
  const [consumables, setConsumables] = useState<ConsumableItem[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [recentAudits, setRecentAudits] = useState<AuditLogEntry[]>([]);
  const [handoverNotes, setHandoverNotes] = useState<HandoverNote[]>([]);
  const [loading, setLoading] = useState(true);

  // Table filter & search
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'alerts_only'>('alerts_only');

  // Direct Stock Action Modal state
  const [activeItemForEdit, setActiveItemForEdit] = useState<ConsumableItem | null>(null);
  const [editAction, setEditAction] = useState<TransactionType>('RESTOCK');
  const [editQuantity, setEditQuantity] = useState<number>(10);
  const [editNotes, setEditNotes] = useState<string>('');
  const [editReference, setEditReference] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [stockRes, assetRes, auditRes, noteRes] = await Promise.all([
        fetch('/api/stock'),
        fetch('/api/assets'),
        fetch('/api/audit?limit=5'),
        fetch('/api/notes?limit=3'),
      ]);

      if (stockRes.ok) setConsumables(await stockRes.json());
      if (assetRes.ok) setAssets(await assetRes.json());
      if (auditRes.ok) setRecentAudits(await auditRes.json());
      if (noteRes.ok) setHandoverNotes(await noteRes.json());
    } catch (e) {
      console.error('Failed to load dashboard data', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Notifications toast auto-clear
  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  // Derived metrics
  const criticalItems = useMemo(
    () => consumables.filter((c) => c.currentStock <= 0),
    [consumables]
  );
  const lowStockItems = useMemo(
    () => consumables.filter((c) => c.currentStock > 0 && c.currentStock <= c.minThreshold),
    [consumables]
  );
  const activeAssets = useMemo(
    () => assets.filter((a) => a.status === 'ACTIVE').length,
    [assets]
  );

  // Filtered stock list for dashboard quick-editor
  const filteredStock = useMemo(() => {
    return consumables.filter((item) => {
      const matchesSearch =
        item.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        item.sku.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      if (filterMode === 'alerts_only') {
        return item.currentStock <= item.minThreshold;
      }
      return true;
    });
  }, [consumables, searchQuery, filterMode]);

  // Open Direct Stock Modal
  const openDirectEdit = (item: ConsumableItem, action: TransactionType) => {
    setActiveItemForEdit(item);
    setEditAction(action);
    setEditQuantity(action === 'ADJUST' ? item.currentStock : item.reorderQty || 10);
    setEditNotes('');
    setEditReference('');
    setSubmitError(null);
  };

  // Submit Direct Stock Change
  const handleDirectStockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeItemForEdit) return;

    setSubmitting(true);
    setSubmitError(null);

    try {
      const res = await fetch(`/api/stock/${activeItemForEdit.id}/transactions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: editAction,
          quantity: Number(editQuantity),
          performedBy: user.name,
          referenceId: editReference.trim() || undefined,
          notes: editNotes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to record stock movement');
      }

      setToastMessage(
        `✓ ${activeItemForEdit.name} updated: New balance is ${data.balanceAfter} ${activeItemForEdit.unit}.`
      );
      setActiveItemForEdit(null);
      await loadData();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Stock update failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Banner */}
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
          <h1 className="text-2xl font-bold tracking-tight text-gray-900">Operational Dashboard</h1>
          <p className="text-xs text-gray-500 mt-1">
            Real-time campus inventory, low-stock alerts, and direct stock adjustment hub.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/notes"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 text-xs font-semibold transition-colors"
          >
            <span>💬</span> Notes Log
          </Link>
          <Link
            href="/audit"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200 border border-gray-300 text-xs font-semibold transition-colors"
          >
            <span>🛡️</span> Audit Log
          </Link>
          <Link
            href="/recycle-bin"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 text-xs font-semibold transition-colors"
          >
            <span>🗑️</span> Recycle Bin
          </Link>
        </div>
      </div>

      {/* Primary Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Stock Registry Items"
          value={loading ? '...' : consumables.length}
          subtitle="Consumables in active tracking"
        />
        <MetricCard
          title="Out of Stock (Critical)"
          value={loading ? '...' : criticalItems.length}
          trend={criticalItems.length > 0 ? 'down' : 'neutral'}
          subtitle="Zero balance on hand"
        />
        <MetricCard
          title="Low Stock Warnings"
          value={loading ? '...' : lowStockItems.length}
          trend={lowStockItems.length > 0 ? 'down' : 'neutral'}
          subtitle="Below safety threshold"
        />
        <MetricCard
          title="Durable Assets In Service"
          value={loading ? '...' : `${activeAssets} / ${assets.length}`}
          trend="up"
          subtitle="Active machinery & instruments"
        />
      </div>

      {/* Main Section: DIRECT STOCK EDITING & RESTOCK HUB */}
      <section className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-gray-200 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-gray-50/50">
          <div>
            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <span>⚡ Direct Stock Action Hub</span>
              <span className="text-[11px] font-normal px-2 py-0.5 bg-blue-100 text-blue-800 rounded-full">
                Instant Editing
              </span>
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              Directly restock, issue, or adjust quantities right from the dashboard without navigating away.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Toggle */}
            <div className="flex items-center rounded-lg border border-gray-200 bg-white p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setFilterMode('alerts_only')}
                className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                  filterMode === 'alerts_only'
                    ? 'bg-amber-100 text-amber-900 shadow-2xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Needs Restock ({criticalItems.length + lowStockItems.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`px-3 py-1 rounded-md font-semibold transition-colors ${
                  filterMode === 'all'
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                All Items ({consumables.length})
              </button>
            </div>

            {/* Quick search input */}
            <div className="relative">
              <input
                type="text"
                placeholder="Filter stock by name / SKU…"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-48 sm:w-60 pl-8 pr-3 py-1 text-xs border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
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
        </div>

        {/* Direct Stock Table */}
        {loading ? (
          <div className="p-12 text-center text-xs text-gray-500">Loading stock catalog…</div>
        ) : filteredStock.length === 0 ? (
          <div className="p-12 text-center text-xs text-gray-400">
            {filterMode === 'alerts_only'
              ? '🎉 All stock items are currently above safety thresholds! Click "All Items" to view and adjust any stock.'
              : 'No matching stock items found.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Item &amp; SKU</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Current Stock</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Safety Threshold</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-center w-56">Direct Stock Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {filteredStock.map((item) => {
                  const status = computeStockStatus(item.currentStock, item.minThreshold);
                  return (
                    <tr key={item.id} className="hover:bg-gray-50/80 transition-colors">
                      <td className="py-3 px-4">
                        <Link
                          href={`/stock/${item.id}`}
                          className="font-semibold text-gray-900 hover:text-blue-600 hover:underline"
                        >
                          {item.name}
                        </Link>
                        <div className="text-[11px] text-gray-500 mt-0.5">
                          SKU: <span className="font-mono font-medium">{item.sku}</span> · {item.departmentName || item.moduleId}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span
                          className={`font-mono font-bold text-sm ${
                            item.currentStock <= 0
                              ? 'text-red-600'
                              : item.currentStock <= item.minThreshold
                              ? 'text-amber-600'
                              : 'text-gray-900'
                          }`}
                        >
                          {item.currentStock}
                        </span>{' '}
                        <span className="text-[11px] text-gray-500">{item.unit}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-gray-500 whitespace-nowrap">
                        {item.minThreshold} {item.unit}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <StatusBadge status={status} />
                      </td>
                      <td className="py-3 px-4 text-center whitespace-nowrap">
                        {/* Direct Stock Action Buttons */}
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDirectEdit(item, 'RESTOCK')}
                            className="px-2.5 py-1 text-xs font-semibold rounded bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200 transition-colors shadow-2xs"
                            title="Directly add received stock"
                          >
                            + Restock
                          </button>
                          <button
                            type="button"
                            onClick={() => openDirectEdit(item, 'ISSUE')}
                            disabled={item.currentStock <= 0}
                            className={`px-2.5 py-1 text-xs font-semibold rounded border transition-colors shadow-2xs ${
                              item.currentStock <= 0
                                ? 'bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed'
                                : 'bg-amber-50 text-amber-700 hover:bg-amber-100 border-amber-200'
                            }`}
                            title="Issue stock to campus site"
                          >
                            - Issue
                          </button>
                          <button
                            type="button"
                            onClick={() => openDirectEdit(item, 'ADJUST')}
                            className="px-2 py-1 text-xs font-medium rounded bg-gray-50 text-gray-700 hover:bg-gray-100 border border-gray-200 transition-colors"
                            title="Directly correct count"
                          >
                            Adjust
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

      {/* Two-Column Glance: Handover Bulletin & Live Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Handover Noticeboard Glance */}
        <section className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <span className="text-lg">💬</span>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Notes Log &amp; Handovers</h3>
                  <p className="text-[11px] text-gray-500">Institutional memory and handover tips</p>
                </div>
              </div>
              <Link
                href="/notes"
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
              >
                Open Notes Feed &rarr;
              </Link>
            </div>

            <div className="mt-3 space-y-2.5">
              {handoverNotes.length === 0 ? (
                <p className="text-xs text-gray-400 py-4 text-center">No notes posted yet.</p>
              ) : (
                handoverNotes.slice(0, 3).map((note) => (
                  <div
                    key={note.id}
                    className="p-3 rounded-lg bg-gray-50/70 border border-gray-100 hover:border-gray-200 transition-colors text-xs"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold text-gray-900 truncate">
                        {note.title || note.authorName}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-bold uppercase">
                        {note.category}
                      </span>
                    </div>
                    <p className="text-gray-600 line-clamp-2 text-[11px] leading-relaxed">
                      {note.content}
                    </p>
                    <p className="text-[10px] text-gray-400 mt-1">
                      By {note.authorName} · {new Date(note.createdAt).toLocaleDateString('en-IN', { dateStyle: 'medium' })}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="pt-3 border-t border-gray-100 mt-3 text-right">
            <Link
              href="/notes"
              className="text-xs font-semibold text-amber-700 hover:text-amber-900"
            >
              + Post New Handover Note &rarr;
            </Link>
          </div>
        </section>

        {/* Live Audit Log Activity Glance */}
        <section className="bg-white rounded-xl border border-gray-200 p-5 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between pb-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <span className="text-lg">🛡️</span>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">Security &amp; Audit Trail</h3>
                  <p className="text-[11px] text-gray-500">Automatic tamper-evident tracking</p>
                </div>
              </div>
              <Link
                href="/audit"
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
              >
                View Full Audit Log &rarr;
              </Link>
            </div>

            <div className="mt-3 divide-y divide-gray-100">
              {recentAudits.length === 0 ? (
                <p className="text-xs text-gray-400 py-4 text-center">No audit entries yet.</p>
              ) : (
                recentAudits.slice(0, 4).map((log) => (
                  <div key={log.id} className="py-2 text-xs flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-[10px] px-1 rounded bg-gray-100 text-gray-700 font-bold">
                          {log.action}
                        </span>
                        <span className="font-semibold text-gray-900 truncate">
                          {log.entityName || log.entityId}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-500 truncate mt-0.5">
                        {log.details || 'System operation executed'}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-[10px] font-medium text-gray-700">{log.performedBy}</p>
                      <p className="text-[9px] text-gray-400">
                        {new Date(log.createdAt).toLocaleTimeString('en-IN', { timeStyle: 'short' })}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
          <div className="pt-3 border-t border-gray-100 mt-3 text-right">
            <Link
              href="/audit"
              className="text-xs font-semibold text-blue-600 hover:text-blue-800"
            >
              Export Audit Trail (CSV) &rarr;
            </Link>
          </div>
        </section>
      </div>

      {/* DIRECT STOCK ACTION MODAL */}
      {activeItemForEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  Direct Stock Action: {editAction}
                </h3>
                <p className="text-xs text-gray-500">{activeItemForEdit.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveItemForEdit(null)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleDirectStockSubmit} className="space-y-4 text-xs">
              {submitError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">
                  {submitError}
                </div>
              )}

              {/* Action tabs inside modal */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Select Action</label>
                <div className="grid grid-cols-3 gap-2">
                  {(['RESTOCK', 'ISSUE', 'ADJUST'] as TransactionType[]).map((action) => (
                    <button
                      key={action}
                      type="button"
                      onClick={() => {
                        setEditAction(action);
                        if (action === 'ADJUST') {
                          setEditQuantity(activeItemForEdit.currentStock);
                        } else {
                          setEditQuantity(activeItemForEdit.reorderQty || 10);
                        }
                      }}
                      className={`py-2 px-3 rounded-md font-semibold text-xs border text-center transition-colors ${
                        editAction === action
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                      }`}
                    >
                      {action}
                    </button>
                  ))}
                </div>
              </div>

              {/* Stock preview badge */}
              <div className="p-3 bg-gray-50 rounded-lg border border-gray-200 flex justify-between items-center">
                <div>
                  <span className="text-[11px] text-gray-500">Current On Hand</span>
                  <p className="font-bold text-sm text-gray-900">
                    {activeItemForEdit.currentStock} {activeItemForEdit.unit}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[11px] text-gray-500">Projected Balance</span>
                  <p className="font-bold text-sm text-blue-600">
                    {editAction === 'RESTOCK'
                      ? activeItemForEdit.currentStock + Number(editQuantity || 0)
                      : editAction === 'ISSUE'
                      ? Math.max(0, activeItemForEdit.currentStock - Number(editQuantity || 0))
                      : Number(editQuantity || 0)}{' '}
                    {activeItemForEdit.unit}
                  </p>
                </div>
              </div>

              {/* Quantity input */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  {editAction === 'ADJUST' ? 'New Exact Balance Count' : 'Quantity to Move'} ({activeItemForEdit.unit})
                </label>
                <input
                  type="number"
                  min={editAction === 'ADJUST' ? 0 : 1}
                  max={editAction === 'ISSUE' ? activeItemForEdit.currentStock : 999999}
                  required
                  value={editQuantity}
                  onChange={(e) => setEditQuantity(Number(e.target.value))}
                  className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500 text-sm font-semibold"
                />
              </div>

              {/* Mutable Notes input */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Movement Note <span className="text-gray-400 font-normal">(Mutable later)</span>
                </label>
                <textarea
                  rows={2}
                  required
                  placeholder="e.g. Received from vendor challan #1049, or issued for academic block repairs"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500"
                />
              </div>

              {/* Reference */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Work Order / PO Reference <span className="text-gray-400 font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  placeholder="PO-2026-0891 or WO-CAMPUS-102"
                  value={editReference}
                  onChange={(e) => setEditReference(e.target.value)}
                  className="w-full px-3 py-2 border rounded-md focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t">
                <button
                  type="button"
                  onClick={() => setActiveItemForEdit(null)}
                  className="px-4 py-2 border border-gray-300 rounded-md font-semibold text-gray-700 hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-md font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting ? 'Applying…' : 'Confirm Stock Change'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
