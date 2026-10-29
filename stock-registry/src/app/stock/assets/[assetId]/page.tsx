'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import MetricCard from '@/components/ui/MetricCard';
import NotesButton from '@/components/notes/NotesButton';
import NotesDrawer from '@/components/notes/NotesDrawer';
import { PencilIcon } from '@/components/ui/Icons';
import { useSession } from '@/lib/session-context';
import { userDisplayName } from '@/lib/users';
import { parseDateKey, todayKey } from '@/lib/calendar-events';
import type { Asset, AssetStatus, AuditLogEntry } from '@/lib/types';

interface ServiceRecord {
  id: string;
  completedAt: string;
  notes: string | null;
  createdBy: string;
  createdAt: string;
}

const STATUS_OPTIONS: { value: AssetStatus; label: string }[] = [
  { value: 'ACTIVE', label: 'Active' },
  { value: 'IN_REPAIR', label: 'In Repair' },
  { value: 'RETIRED', label: 'Retired' },
  { value: 'LOST', label: 'Lost' },
];

const STATUS_CLASSES: Record<string, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  IN_REPAIR: 'bg-amber-50 text-amber-700 border-amber-200',
};

const ACTIVITY_LABELS: Record<string, string> = {
  ASSET_CREATED: 'Registered',
  ASSET_UPDATED: 'Details edited',
  ASSET_STATUS_CHANGED: 'Status changed',
  ASSET_MAINTENANCE_LOGGED: 'Service logged',
  ASSET_SERVICE_SCHEDULED: 'Service scheduled',
  ASSET_SERVICE_RESCHEDULED: 'Service rescheduled',
  ASSET_SERVICE_CANCELLED: 'Service cancelled',
};

function formatDay(key: string): string {
  return parseDateKey(key).toLocaleDateString('en-IN', { dateStyle: 'medium' });
}

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

/** "in 5 days", "today", "3 days overdue" */
function relativeDue(key: string): string {
  const days = Math.round((parseDateKey(key).getTime() - parseDateKey(todayKey()).getTime()) / 86_400_000);
  if (days === 0) return 'Due today';
  if (days === 1) return 'Due tomorrow';
  if (days > 1) return `Due in ${days} days`;
  return `${-days} ${days === -1 ? 'day' : 'days'} overdue`;
}

const inputClass = 'w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm';

export default function AssetDetailPage() {
  const params = useParams();
  const assetId = params?.assetId as string;
  const { user } = useSession();

  const [asset, setAsset] = useState<Asset | null>(null);
  const [history, setHistory] = useState<ServiceRecord[]>([]);
  const [activity, setActivity] = useState<AuditLogEntry[]>([]);
  const [noteCount, setNoteCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [notesOpen, setNotesOpen] = useState(false);
  const [modal, setModal] = useState<'edit' | 'schedule' | 'cancel' | 'log' | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [editForm, setEditForm] = useState({ name: '', assetTag: '', serialNumber: '', department: '', status: 'ACTIVE' as AssetStatus });
  const [scheduleDate, setScheduleDate] = useState('');
  const [logForm, setLogForm] = useState({ completedAt: todayKey(), notes: '', nextMaintenanceDate: '' });

  const loadAsset = useCallback(async () => {
    if (!assetId) return;
    setError(null);
    try {
      const [assetRes, maintRes, auditRes, notesRes] = await Promise.all([
        fetch(`/api/assets/${assetId}`),
        fetch(`/api/assets/${assetId}/maintenance`),
        fetch(`/api/audit?entityType=ASSET&entityId=${encodeURIComponent(assetId)}&limit=200`),
        fetch(`/api/notes?entityType=ASSET&entityId=${encodeURIComponent(assetId)}`),
      ]);
      if (!assetRes.ok) throw new Error('Asset not found.');
      setAsset(await assetRes.json());
      if (maintRes.ok) setHistory((await maintRes.json()).history || []);
      if (auditRes.ok) setActivity(await auditRes.json());
      if (notesRes.ok) setNoteCount((await notesRes.json()).length);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load asset');
    } finally {
      setLoading(false);
    }
  }, [assetId]);

  useEffect(() => {
    loadAsset();
  }, [loadAsset]);

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  const openModal = (which: NonNullable<typeof modal>) => {
    setModalError(null);
    if (which === 'edit' && asset) {
      setEditForm({
        name: asset.name,
        assetTag: asset.assetTag,
        serialNumber: asset.serialNumber,
        department: asset.departmentName || asset.moduleId,
        status: asset.status,
      });
    }
    if (which === 'schedule') {
      const next = asset?.nextMaintenanceDate;
      setScheduleDate(next ? (next < todayKey() ? todayKey() : next) : '');
    }
    if (which === 'log') setLogForm({ completedAt: todayKey(), notes: '', nextMaintenanceDate: '' });
    setModal(which);
  };

  /** Run a mutation, then reload the page data and show a toast. */
  const mutate = async (request: () => Promise<Response>, success: string) => {
    setSubmitting(true);
    setModalError(null);
    try {
      const res = await request();
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setModal(null);
      setToastMessage(success);
      await loadAsset();
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setSubmitting(false);
    }
  };

  const json = (method: string, url: string, body: unknown) => () =>
    fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

  const handleStatusChange = async (status: AssetStatus) => {
    const res = await json('PATCH', `/api/assets/${assetId}`, { status, performedBy: user.name })();
    if (res.ok) {
      setToastMessage('Status updated.');
      await loadAsset();
    } else {
      const data = await res.json().catch(() => ({}));
      alert(data.error || 'Failed to update status.');
    }
  };

  const handleEdit = (e: React.FormEvent) => {
    e.preventDefault();
    mutate(
      json('PATCH', `/api/assets/${assetId}`, {
        name: editForm.name.trim(),
        assetTag: editForm.assetTag.trim(),
        serialNumber: editForm.serialNumber.trim(),
        department: editForm.department.trim(),
        status: editForm.status,
        performedBy: user.name,
      }),
      'Asset details updated.'
    );
  };

  const handleSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    mutate(
      json('PUT', `/api/assets/${assetId}/schedule`, { nextMaintenanceDate: scheduleDate, performedBy: user.name }),
      `Service scheduled for ${formatDay(scheduleDate)}. It now appears on the calendar.`
    );
  };

  const handleCancelSchedule = () =>
    mutate(
      () => fetch(`/api/assets/${assetId}/schedule?performedBy=${encodeURIComponent(user.name)}`, { method: 'DELETE' }),
      'Scheduled service cancelled.'
    );

  const handleLogService = (e: React.FormEvent) => {
    e.preventDefault();
    mutate(
      json('POST', `/api/assets/${assetId}/maintenance`, {
        completedAt: logForm.completedAt,
        notes: logForm.notes.trim() || undefined,
        nextMaintenanceDate: logForm.nextMaintenanceDate || undefined,
        performedBy: user.name,
      }),
      logForm.nextMaintenanceDate
        ? `Service logged. Next service scheduled for ${formatDay(logForm.nextMaintenanceDate)}.`
        : 'Service logged.'
    );
  };

  if (loading) {
    return <div className="p-8 text-center text-sm text-gray-500">Loading asset details…</div>;
  }

  if (error || !asset) {
    return (
      <div className="p-6 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
        <p className="font-semibold mb-2">Unable to load asset</p>
        <p className="mb-4">{error ?? 'Asset not found.'}</p>
        <Link href="/stock?tab=assets" className="text-blue-600 underline font-medium">
          &larr; Back to Assets
        </Link>
      </div>
    );
  }

  const lastService = history[0]?.completedAt;
  const nextService = asset.nextMaintenanceDate || null;
  const nextOverdue = nextService ? nextService < todayKey() : false;

  const modalShell = (title: string, subtitle: string, body: React.ReactNode) => (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in" role="dialog" aria-modal="true">
      <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
        <div className="flex items-center justify-between border-b pb-3">
          <div>
            <h3 className="text-base font-bold text-gray-900">{title}</h3>
            <p className="text-xs text-gray-500">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={() => setModal(null)}
            className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
            aria-label="Close"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        {modalError && (
          <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200 text-xs">{modalError}</div>
        )}
        {body}
      </div>
    </div>
  );

  const modalFooter = (
    label: string,
    tone: 'blue' | 'emerald' | 'red' = 'blue',
    onClick?: () => void,
    dismissLabel = 'Cancel'
  ) => (
    <div className="flex items-center justify-end gap-2 pt-3 border-t">
      <button
        type="button"
        onClick={() => setModal(null)}
        className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium text-xs"
      >
        {dismissLabel}
      </button>
      <button
        type={onClick ? 'button' : 'submit'}
        onClick={onClick}
        disabled={submitting}
        className={`px-4 py-2 rounded-md text-white font-semibold text-xs disabled:opacity-50 ${
          tone === 'red' ? 'bg-red-600 hover:bg-red-700' : tone === 'emerald' ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700'
        }`}
      >
        {submitting ? 'Saving…' : label}
      </button>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Toast */}
      {toastMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-lg shadow-sm flex items-center justify-between animate-in fade-in">
          <span>{toastMessage}</span>
          <button onClick={() => setToastMessage(null)} className="text-emerald-600 hover:text-emerald-900 ml-4 p-1 rounded-md" aria-label="Dismiss alert">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      <div>
        <Link
          href="/stock?tab=assets"
          className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline inline-flex items-center gap-1"
        >
          &larr; Back to Assets
        </Link>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white p-6 rounded-lg border border-gray-200 shadow-xs">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-bold text-gray-900">{asset.name}</h1>
            <select
              value={asset.status}
              onChange={(e) => handleStatusChange(e.target.value as AssetStatus)}
              aria-label="Asset status"
              className={`text-xs font-semibold px-2 py-1 rounded border cursor-pointer ${
                STATUS_CLASSES[asset.status] || 'bg-gray-100 text-gray-600 border-gray-300'
              }`}
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Tag: <span className="font-mono font-semibold text-gray-700">{asset.assetTag}</span> · SN:{' '}
            <span className="font-mono text-gray-700">{asset.serialNumber}</span> · Department:{' '}
            <span className="font-medium text-gray-700">{asset.departmentName || asset.moduleId}</span>
            {asset.purchaseDate && <> · Purchased {formatDay(asset.purchaseDate)}</>}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <NotesButton variant="button" count={noteCount} onClick={() => setNotesOpen(true)} />
          <button
            type="button"
            onClick={() => openModal('edit')}
            className="inline-flex items-center justify-center p-2 rounded-md text-gray-700 bg-white hover:bg-gray-50 border border-gray-300 shadow-2xs transition-colors"
            title="Edit asset details"
            aria-label="Edit asset details"
          >
            <PencilIcon className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => openModal('log')}
            className="inline-flex items-center justify-center px-4 py-2 text-xs font-semibold rounded-md text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-colors"
          >
            Log Service
          </button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Next Service"
          value={nextService ? formatDay(nextService) : 'Not scheduled'}
          subtitle={nextService ? relativeDue(nextService) : 'Schedule one below'}
        />
        <MetricCard
          title="Last Serviced"
          value={lastService ? formatDay(lastService) : '—'}
          subtitle={lastService ? `by ${userDisplayName(history[0].createdBy)}` : 'No service logged yet'}
        />
        <MetricCard title="Services Logged" value={history.length} subtitle="Completed maintenance records" />
        <MetricCard title="Notes" value={noteCount} subtitle="Discussion on this asset" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Service schedule */}
        <section className="bg-white rounded-lg border border-gray-200 shadow-xs p-5 space-y-4 self-start">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-sm font-bold text-gray-900">Service Schedule</h2>
            {nextService && (
              <Link href={`/calendar?date=${nextService}`} className="text-xs font-semibold text-blue-600 hover:underline">
                View in calendar &rarr;
              </Link>
            )}
          </div>

          {nextService ? (
            <div
              className={`p-3 rounded-lg border ${
                nextOverdue ? 'bg-red-50 border-red-200' : 'bg-blue-50 border-blue-200'
              }`}
            >
              <p className={`text-[11px] font-semibold ${nextOverdue ? 'text-red-700' : 'text-blue-700'}`}>
                {relativeDue(nextService)}
              </p>
              <p className="text-lg font-bold text-gray-900">{formatDay(nextService)}</p>
            </div>
          ) : (
            <p className="text-xs text-gray-500">
              No service is scheduled. Scheduled services show up on the Campus Calendar.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => openModal('schedule')}
              className="px-3 py-1.5 text-xs font-semibold rounded-md bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
            >
              {nextService ? 'Reschedule' : 'Schedule Service'}
            </button>
            {nextService && (
              <button
                type="button"
                onClick={() => openModal('cancel')}
                className="px-3 py-1.5 text-xs font-semibold rounded-md text-red-700 hover:bg-red-50 border border-red-200"
              >
                Cancel Service
              </button>
            )}
          </div>
        </section>

        {/* Service history */}
        <section className="lg:col-span-2 bg-white rounded-lg border border-gray-200 shadow-xs overflow-hidden">
          <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900">Service History</h2>
            <span className="text-xs font-mono bg-gray-100 text-gray-700 px-2 py-0.5 rounded">{history.length} records</span>
          </div>
          {history.length === 0 ? (
            <div className="p-8 text-center text-sm text-gray-400">No services logged for this asset yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Serviced On</th>
                    <th className="py-2.5 px-4 font-semibold">Notes &amp; Findings</th>
                    <th className="py-2.5 px-4 font-semibold">Logged By</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-gray-700">
                  {history.map((r) => (
                    <tr key={r.id} className="hover:bg-gray-50/70">
                      <td className="py-3 px-4 whitespace-nowrap font-medium text-gray-900">{formatDay(r.completedAt)}</td>
                      <td className="py-3 px-4 min-w-[240px] whitespace-pre-wrap break-words">
                        {r.notes || <span className="text-gray-400 italic">No notes</span>}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">{userDisplayName(r.createdBy)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Activity ledger (from the audit log) */}
      <section className="bg-white rounded-lg border border-gray-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
          <h2 className="text-sm font-bold text-gray-900">Ledger</h2>
          <span className="text-xs font-mono bg-gray-100 text-gray-700 px-2 py-0.5 rounded">{activity.length} records</span>
        </div>
        {activity.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-400">No recorded activity for this asset yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Timestamp</th>
                  <th className="py-2.5 px-4 font-semibold">Activity</th>
                  <th className="py-2.5 px-4 font-semibold">Details</th>
                  <th className="py-2.5 px-4 font-semibold">Performed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {activity.map((log) => (
                  <tr key={log.id} className="hover:bg-gray-50/70">
                    <td className="py-3 px-4 whitespace-nowrap text-gray-500">{formatTimestamp(log.createdAt)}</td>
                    <td className="py-3 px-4 whitespace-nowrap font-semibold text-gray-900">
                      {ACTIVITY_LABELS[log.action] || log.action}
                    </td>
                    <td className="py-3 px-4 min-w-[240px] whitespace-pre-wrap break-words">{log.details || '—'}</td>
                    <td className="py-3 px-4 whitespace-nowrap font-medium text-gray-900">{userDisplayName(log.performedBy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Modals */}
      {modal === 'edit' &&
        modalShell(
          'Edit Asset',
          asset.name,
          <form onSubmit={handleEdit} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Asset Name</label>
              <input required value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} className={inputClass} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Asset Tag</label>
                <input required value={editForm.assetTag} onChange={(e) => setEditForm({ ...editForm, assetTag: e.target.value })} className={`${inputClass} font-mono`} />
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Serial Number</label>
                <input required value={editForm.serialNumber} onChange={(e) => setEditForm({ ...editForm, serialNumber: e.target.value })} className={`${inputClass} font-mono`} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Department</label>
                <input required value={editForm.department} onChange={(e) => setEditForm({ ...editForm, department: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Status</label>
                <select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value as AssetStatus })} className={`${inputClass} bg-white`}>
                  {STATUS_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {modalFooter('Save Changes')}
          </form>
        )}

      {modal === 'schedule' &&
        modalShell(
          nextService ? 'Reschedule Service' : 'Schedule Service',
          asset.name,
          <form onSubmit={handleSchedule} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Service Date</label>
              <input type="date" required min={todayKey()} value={scheduleDate} onChange={(e) => setScheduleDate(e.target.value)} className={inputClass} />
              <p className="text-[11px] text-gray-400 mt-1">The service appears on the Campus Calendar and is recorded in the Audit Log.</p>
            </div>
            {modalFooter(nextService ? 'Reschedule' : 'Schedule')}
          </form>
        )}

      {modal === 'cancel' &&
        nextService &&
        modalShell(
          'Cancel Scheduled Service?',
          asset.name,
          <div className="space-y-4 text-xs">
            <p className="text-gray-600 leading-relaxed">
              The service due <span className="font-semibold text-gray-900">{formatDay(nextService)}</span> will be removed
              from the calendar. You can schedule a new one at any time.
            </p>
            {modalFooter('Cancel Service', 'red', handleCancelSchedule, 'Keep Scheduled')}
          </div>
        )}

      {modal === 'log' &&
        modalShell(
          'Log Service',
          asset.name,
          <form onSubmit={handleLogService} className="space-y-4 text-xs">
            {nextService && (
              <p className="text-gray-600 leading-relaxed">
                This completes the service scheduled for {formatDay(nextService)}. Set a next service date to keep the asset
                on the calendar.
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Completed On</label>
                <input type="date" required max={todayKey()} value={logForm.completedAt} onChange={(e) => setLogForm({ ...logForm, completedAt: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Next Service <span className="text-gray-400 font-normal">(Optional)</span>
                </label>
                <input type="date" min={logForm.completedAt} value={logForm.nextMaintenanceDate} onChange={(e) => setLogForm({ ...logForm, nextMaintenanceDate: e.target.value })} className={inputClass} />
              </div>
            </div>
            <div>
              <label className="block font-semibold text-gray-700 mb-1">Service Notes &amp; Findings</label>
              <textarea rows={3} value={logForm.notes} onChange={(e) => setLogForm({ ...logForm, notes: e.target.value })} placeholder="e.g. Oil changed, filters replaced, running at nominal load" className={inputClass} />
            </div>
            {modalFooter('Log Service', 'emerald')}
          </form>
        )}

      {notesOpen && (
        <NotesDrawer
          entityType="ASSET"
          entityId={asset.id}
          entityName={asset.name}
          onClose={() => setNotesOpen(false)}
          onCountChange={(_, count) => setNoteCount(count)}
        />
      )}
    </div>
  );
}
