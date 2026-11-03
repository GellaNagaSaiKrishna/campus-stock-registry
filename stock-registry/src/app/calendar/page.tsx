'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import StatusBadge from '@/components/ui/StatusBadge';
import { PencilIcon, TrashIcon } from '@/components/ui/Icons';
import { useSession } from '@/lib/session-context';
import {
  fetchCalendarEvents,
  todayKey,
  toDateKey,
} from '@/lib/calendar-events';
import type { CalendarEventItem } from '@/lib/calendar-events';

const dayHeaders = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const monthNames = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const KIND_LABELS: Record<CalendarEventItem['kind'], string> = {
  maintenance: 'Asset maintenance',
  replenishment: 'Stock replenishment',
  custom: 'Custom event',
  campus: 'Campus calendar',
};

const CAMPUS_CHIP_CLASS = 'bg-sky-100 text-sky-900';

function chipClass(ev: CalendarEventItem): string {
  return ev.kind === 'campus' ? CAMPUS_CHIP_CLASS : CHIP_CLASSES[ev.status];
}

/** "09:00–10:30" for timed campus events, "All day" otherwise. */
function campusTimeLabel(ev: CalendarEventItem): string {
  if (!ev.startTime) return 'All day';
  return ev.endTime ? `${ev.startTime}–${ev.endTime}` : ev.startTime;
}

const CHIP_CLASSES: Record<CalendarEventItem['status'], string> = {
  pending: 'bg-purple-100/80 text-purple-900',
  overdue: 'bg-red-100 text-red-800',
  completed: 'bg-emerald-50 text-emerald-700 line-through',
};

/** Build the Monday-first grid for a month: leading/trailing nulls pad whole weeks. */
function buildMonthCells(year: number, month: number): (string | null)[] {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const leading = (first.getDay() + 6) % 7; // Monday = 0
  const cells: (string | null)[] = Array.from({ length: leading }, () => null);
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push(toDateKey(new Date(year, month, d)));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

function formatDay(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-IN', { dateStyle: 'medium' });
}

export default function CalendarPage() {
  const { user } = useSession();
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Visible month and optional selected day
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  // Modal for scheduling reminder
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDate, setNewEventDate] = useState(todayKey());
  const [newEventRecurrence, setNewEventRecurrence] = useState('NONE');
  const [submitting, setSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Completion modal
  const [completing, setCompleting] = useState<CalendarEventItem | null>(null);
  const [completeForm, setCompleteForm] = useState({
    completedAt: todayKey(),
    notes: '',
    nextMaintenanceDate: '',
    quantity: 1,
    referenceId: '',
  });
  const [completeSubmitting, setCompleteSubmitting] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [reopeningId, setReopeningId] = useState<string | null>(null);

  // Edit / delete
  const [editing, setEditing] = useState<CalendarEventItem | null>(null);
  const [editForm, setEditForm] = useState({ title: '', date: '', recurrence: 'NONE' });
  const [deleting, setDeleting] = useState<CalendarEventItem | null>(null);
  const [changeSubmitting, setChangeSubmitting] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);

  const loadCalendarData = useCallback(async () => {
    try {
      setEvents(await fetchCalendarEvents());
    } catch (e) {
      console.error('Failed to load calendar events', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCalendarData();
  }, [loadCalendarData]);

  useEffect(() => {
    const date = new URLSearchParams(window.location.search).get('date');
    if (date && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
      const [y, m] = date.split('-').map(Number);
      setViewYear(y);
      setViewMonth(m - 1);
      setSelectedDay(date);
    }
  }, []);

  useEffect(() => {
    if (toastMessage) {
      const timer = setTimeout(() => setToastMessage(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toastMessage]);

  const today = todayKey();
  const cells = useMemo(() => buildMonthCells(viewYear, viewMonth), [viewYear, viewMonth]);
  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEventItem[]>();
    events.forEach((ev) => {
      const list = map.get(ev.date) || [];
      list.push(ev);
      map.set(ev.date, list);
    });
    return map;
  }, [events]);

  // Year dropdown: +/- 5 years around today, widened to cover every event
  const yearOptions = useMemo(() => {
    const years = events.map((e) => Number(e.date.slice(0, 4))).filter(Boolean);
    const min = Math.min(now.getFullYear() - 5, viewYear, ...years);
    const max = Math.max(now.getFullYear() + 5, viewYear, ...years);
    return Array.from({ length: max - min + 1 }, (_, i) => min + i);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events, viewYear]);

  const visibleEvents = useMemo(
    () => events.filter((ev) => (selectedDay ? ev.date === selectedDay : ev.date.startsWith(monthPrefix))),
    [events, selectedDay, monthPrefix]
  );
  const openEvents = visibleEvents.filter((ev) => ev.status !== 'completed');
  const completedEvents = visibleEvents.filter((ev) => ev.status === 'completed');

  const goToMonth = (year: number, month: number) => {
    const normalised = new Date(year, month, 1);
    setViewYear(normalised.getFullYear());
    setViewMonth(normalised.getMonth());
    setSelectedDay(null);
  };

  const openCreateModal = () => {
    setNewEventDate(selectedDay || (today.startsWith(monthPrefix) ? today : `${monthPrefix}01`));
    setCreateError(null);
    setIsModalOpen(true);
  };

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventTitle.trim() || !newEventDate) return;
    setSubmitting(true);
    setCreateError(null);

    try {
      const res = await fetch('/api/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newEventTitle.trim(),
          targetDate: newEventDate,
          recurrence: newEventRecurrence,
          performedBy: user.name,
        }),
      });

      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to synchronize with Central Calendar');

      await loadCalendarData();
      setIsModalOpen(false);
      setNewEventTitle('');
      setNewEventRecurrence('NONE');
      setToastMessage(`"${data.title}" scheduled for ${formatDay(data.targetDate)}.`);
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Error scheduling event');
    } finally {
      setSubmitting(false);
    }
  };

  const openCompleteModal = (ev: CalendarEventItem) => {
    setCompleting(ev);
    setCompleteError(null);
    setCompleteForm({
      completedAt: today,
      notes: ev.kind === 'replenishment' ? 'Restocked from calendar reminder' : '',
      nextMaintenanceDate: '',
      quantity: ev.reorderQty && ev.reorderQty > 0 ? ev.reorderQty : 1,
      referenceId: '',
    });
  };

  const handleComplete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!completing) return;
    setCompleteSubmitting(true);
    setCompleteError(null);

    try {
      let res: Response;
      if (completing.kind === 'maintenance' && completing.assetId) {
        res = await fetch(`/api/assets/${completing.assetId}/maintenance`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            completedAt: completeForm.completedAt,
            notes: completeForm.notes.trim() || undefined,
            nextMaintenanceDate: completeForm.nextMaintenanceDate || undefined,
            performedBy: user.name,
          }),
        });
      } else if (completing.kind === 'replenishment' && completing.itemId) {
        res = await fetch(`/api/stock/${completing.itemId}/transactions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            type: 'RESTOCK',
            quantity: Number(completeForm.quantity),
            performedBy: user.name,
            referenceId: completeForm.referenceId.trim() || undefined,
            notes: completeForm.notes.trim() || undefined,
          }),
        });
      } else {
        res = await fetch(`/api/calendar/${completing.customEventId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'COMPLETED', performedBy: user.name }),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to complete event');

      setToastMessage(
        completing.kind === 'maintenance'
          ? `Service logged for ${completing.title.replace(/^Service: /, '')}.`
          : completing.kind === 'replenishment'
            ? `Restock recorded. New balance: ${data.balanceAfter} ${completing.unit || ''}.`
            : `"${completing.title}" marked as completed.`
      );
      setCompleting(null);
      await loadCalendarData();
    } catch (err) {
      setCompleteError(err instanceof Error ? err.message : 'Failed to complete event');
    } finally {
      setCompleteSubmitting(false);
    }
  };

  const handleReopen = async (ev: CalendarEventItem) => {
    if (!ev.customEventId) return;
    setReopeningId(ev.id);
    try {
      const res = await fetch(`/api/calendar/${ev.customEventId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'SCHEDULED', performedBy: user.name }),
      });
      if (res.ok) {
        setToastMessage(`"${ev.title}" reopened.`);
        await loadCalendarData();
      }
    } finally {
      setReopeningId(null);
    }
  };

  /** Custom events can always be edited; asset services only while still scheduled. */
  const isEditable = (ev: CalendarEventItem) =>
    ev.kind === 'custom' || (ev.kind === 'maintenance' && ev.status !== 'completed');

  const openEdit = (ev: CalendarEventItem) => {
    setEditing(ev);
    // An overdue service can only be moved forward, so start the picker at today
    const date = ev.kind === 'maintenance' && ev.date < today ? today : ev.date;
    setEditForm({ title: ev.title, date, recurrence: ev.recurrence || 'NONE' });
    setChangeError(null);
  };

  const openDelete = (ev: CalendarEventItem) => {
    setDeleting(ev);
    setChangeError(null);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setChangeSubmitting(true);
    setChangeError(null);
    try {
      const res =
        editing.kind === 'maintenance'
          ? await fetch(`/api/assets/${editing.assetId}/schedule`, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ nextMaintenanceDate: editForm.date, performedBy: user.name }),
            })
          : await fetch(`/api/calendar/${editing.customEventId}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                title: editForm.title.trim(),
                targetDate: editForm.date,
                recurrence: editForm.recurrence,
                performedBy: user.name,
              }),
            });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to update event');
      setToastMessage(
        editing.kind === 'maintenance' ? `Service rescheduled to ${formatDay(editForm.date)}.` : 'Event updated.'
      );
      setEditing(null);
      await loadCalendarData();
    } catch (err) {
      setChangeError(err instanceof Error ? err.message : 'Failed to update event');
    } finally {
      setChangeSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleting) return;
    setChangeSubmitting(true);
    setChangeError(null);
    try {
      const performed = encodeURIComponent(user.name);
      const res =
        deleting.kind === 'maintenance'
          ? await fetch(`/api/assets/${deleting.assetId}/schedule?performedBy=${performed}`, { method: 'DELETE' })
          : await fetch(`/api/calendar/${deleting.customEventId}?performedBy=${performed}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to delete event');
      setToastMessage(
        deleting.kind === 'maintenance'
          ? 'Scheduled service cancelled.'
          : `"${deleting.title}" moved to the Recycle Bin.`
      );
      setDeleting(null);
      await loadCalendarData();
    } catch (err) {
      setChangeError(err instanceof Error ? err.message : 'Failed to delete event');
    } finally {
      setChangeSubmitting(false);
    }
  };

  const renderEventCard = (ev: CalendarEventItem) => (
    <div
      key={ev.id}
      className={`p-3 rounded-lg border transition-colors ${
        ev.status === 'completed' ? 'border-gray-200 bg-white' : 'border-gray-200 bg-gray-50/60 hover:bg-gray-50'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <h3
          className={`text-xs font-semibold ${
            ev.status === 'completed' ? 'text-gray-500 line-through' : 'text-gray-900'
          }`}
        >
          {ev.title}
        </h3>
        {ev.kind === 'campus' ? (
          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-700 whitespace-nowrap">Campus</span>
        ) : (
          <StatusBadge status={ev.status} />
        )}
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-gray-500">
        <span>
          {KIND_LABELS[ev.kind]} · {ev.department}
        </span>
        <span className="font-medium text-gray-700 whitespace-nowrap">
          {ev.kind === 'campus'
            ? `${formatDay(ev.date)} · ${campusTimeLabel(ev)}`
            : `${ev.status === 'completed' && ev.kind === 'maintenance' ? 'Done' : 'Due'}: ${formatDay(ev.date)}`}
        </span>
      </div>
      {ev.kind === 'campus' && ev.location && (
        <p className="mt-1 text-[11px] text-gray-500 truncate">Location: {ev.location}</p>
      )}
      <div className="mt-2 flex items-center justify-end gap-2">
        {ev.kind === 'replenishment' && ev.itemId && (
          <Link href={`/stock/${ev.itemId}`} className="text-[11px] font-semibold text-blue-600 hover:underline">
            View item
          </Link>
        )}
        {ev.kind === 'maintenance' && ev.assetId && (
          <Link href={`/stock/assets/${ev.assetId}`} className="text-[11px] font-semibold text-blue-600 hover:underline">
            View asset
          </Link>
        )}
        {isEditable(ev) && (
          <>
            <button
              type="button"
              onClick={() => openEdit(ev)}
              className="p-1 rounded text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors"
              title={ev.kind === 'maintenance' ? 'Reschedule service' : 'Edit event'}
              aria-label={ev.kind === 'maintenance' ? 'Reschedule service' : 'Edit event'}
            >
              <PencilIcon />
            </button>
            <button
              type="button"
              onClick={() => openDelete(ev)}
              className="p-1 rounded text-red-600 hover:text-red-800 hover:bg-red-50 transition-colors"
              title={ev.kind === 'maintenance' ? 'Cancel scheduled service' : 'Delete event'}
              aria-label={ev.kind === 'maintenance' ? 'Cancel scheduled service' : 'Delete event'}
            >
              <TrashIcon />
            </button>
          </>
        )}
        {ev.kind === 'campus' ? null : ev.status !== 'completed' ? (
          <button
            type="button"
            onClick={() => openCompleteModal(ev)}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors"
          >
            <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
            Mark complete
          </button>
        ) : (
          ev.kind === 'custom' && (
            <button
              type="button"
              onClick={() => handleReopen(ev)}
              disabled={reopeningId === ev.id}
              className="px-2 py-1 rounded text-[11px] font-semibold text-gray-600 hover:bg-gray-100 border border-gray-200 transition-colors disabled:opacity-50"
            >
              {reopeningId === ev.id ? 'Reopening…' : 'Reopen'}
            </button>
          )
        )}
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Toast Banner */}
      {toastMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-lg shadow-sm flex items-center justify-between animate-in fade-in">
          <span>{toastMessage}</span>
          <button
            onClick={() => setToastMessage(null)}
            className="text-emerald-600 hover:text-emerald-900 ml-4 p-0.5 rounded"
            aria-label="Dismiss message"
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Centralized Campus Calendar</h1>
          <p className="text-sm text-gray-500 mt-1">
            Scheduled equipment maintenance, periodic audits, stock replenishment dates, and campus events from the SuperApp calendar
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 transition-colors"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Create Event
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Calendar Grid View (2 cols on desktop) */}
        <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-4 sm:p-6 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => goToMonth(viewYear, viewMonth - 1)}
                className="p-1.5 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50"
                aria-label="Previous month"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
                </svg>
              </button>
              <select
                value={viewMonth}
                onChange={(e) => goToMonth(viewYear, Number(e.target.value))}
                aria-label="Month"
                className="py-1.5 px-2 text-sm font-bold text-gray-900 rounded-md border border-gray-200 bg-white focus:ring-2 focus:ring-blue-500"
              >
                {monthNames.map((name, idx) => (
                  <option key={name} value={idx}>
                    {name}
                  </option>
                ))}
              </select>
              <select
                value={viewYear}
                onChange={(e) => goToMonth(Number(e.target.value), viewMonth)}
                aria-label="Year"
                className="py-1.5 px-2 text-sm font-bold text-gray-900 rounded-md border border-gray-200 bg-white focus:ring-2 focus:ring-blue-500"
              >
                {yearOptions.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => goToMonth(viewYear, viewMonth + 1)}
                className="p-1.5 rounded-md border border-gray-200 text-gray-600 hover:bg-gray-50"
                aria-label="Next month"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                </svg>
              </button>
            </div>
            <button
              type="button"
              onClick={() => goToMonth(now.getFullYear(), now.getMonth())}
              className="px-3 py-1.5 text-xs font-semibold rounded-md border border-gray-200 text-gray-700 hover:bg-gray-50"
            >
              Today
            </button>
          </div>

          {/* Days Header */}
          <div className="grid grid-cols-7 gap-px mb-2 text-center text-xs font-semibold text-gray-500 uppercase tracking-wider">
            {dayHeaders.map((day) => (
              <div key={day} className="py-1.5">
                {day}
              </div>
            ))}
          </div>

          {/* Days Grid */}
          <div className="grid grid-cols-7 gap-1 bg-gray-100 border border-gray-200 rounded-lg p-1">
            {cells.map((key, idx) => {
              if (key === null) {
                return <div key={`empty-${idx}`} className="h-20 bg-gray-50/50 rounded" />;
              }

              const dayEvents = eventsByDay.get(key) || [];
              const isToday = key === today;
              const isSelected = key === selectedDay;
              const dayNumber = Number(key.slice(8));

              return (
                <button
                  type="button"
                  key={key}
                  onClick={() => setSelectedDay(isSelected ? null : key)}
                  aria-pressed={isSelected}
                  aria-label={`${formatDay(key)}${dayEvents.length ? `, ${dayEvents.length} events` : ''}`}
                  className={`h-20 p-1 rounded border text-left transition-colors flex flex-col gap-0.5 overflow-hidden ${
                    isSelected
                      ? 'bg-blue-50 border-blue-500 ring-1 ring-blue-500'
                      : isToday
                        ? 'bg-blue-50/80 border-blue-300'
                        : dayEvents.length > 0
                          ? 'bg-white border-purple-200 hover:bg-purple-50/40'
                          : 'bg-white border-gray-100 hover:bg-gray-50'
                  }`}
                >
                  <span
                    className={`text-xs w-5 h-5 flex items-center justify-center rounded-full shrink-0 ${
                      isToday ? 'bg-blue-600 text-white font-bold' : 'text-gray-700'
                    }`}
                  >
                    {dayNumber}
                  </span>
                  {dayEvents.slice(0, 2).map((ev) => (
                    <span
                      key={ev.id}
                      className={`block truncate text-[9px] font-semibold px-1 py-0.5 rounded leading-none ${chipClass(ev)}`}
                    >
                      {ev.title}
                    </span>
                  ))}
                  {dayEvents.length > 2 && (
                    <span className="text-[9px] font-semibold text-gray-500 px-1">+{dayEvents.length - 2} more</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Events Feed (1 col on desktop) */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-xs">
          <div className="flex items-start justify-between mb-4 border-b pb-2 gap-2">
            <div>
              <h2 className="text-sm font-bold text-gray-900">
                {selectedDay ? formatDay(selectedDay) : `${monthNames[viewMonth]} ${viewYear}`}
              </h2>
              {selectedDay && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(null)}
                  className="text-[11px] font-semibold text-blue-600 hover:underline"
                >
                  Show whole month
                </button>
              )}
            </div>
            <span className="text-[10px] font-mono text-gray-500 whitespace-nowrap">{visibleEvents.length} events</span>
          </div>

          {loading ? (
            <p className="text-xs text-gray-500 py-6 text-center">Fetching centralized calendar events…</p>
          ) : visibleEvents.length === 0 ? (
            <p className="text-xs text-gray-400 py-6 text-center">
              {selectedDay ? 'Nothing scheduled on this day.' : 'No maintenance, restock, or custom events this month.'}
            </p>
          ) : (
            <div className="space-y-5">
              {openEvents.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Open ({openEvents.length})
                  </h3>
                  {openEvents.map(renderEventCard)}
                </section>
              )}
              {completedEvents.length > 0 && (
                <section className="space-y-3">
                  <h3 className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Completed ({completedEvents.length})
                  </h3>
                  {completedEvents.map(renderEventCard)}
                </section>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal: Schedule Outbound Event */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Dispatch Central Calendar Event</h3>
                <p className="text-xs text-gray-500">
                  Communicates directly with the campus-wide centralized calendar module.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleCreateReminder} className="space-y-4 text-xs">
              {createError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">{createError}</div>
              )}

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Event Title <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Quarterly Fire Safety & Cable Tray Audit"
                  value={newEventTitle}
                  onChange={(e) => setNewEventTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Target Date <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="date"
                    required
                    value={newEventDate}
                    onChange={(e) => setNewEventDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Recurrence Rule</label>
                  <select
                    value={newEventRecurrence}
                    onChange={(e) => setNewEventRecurrence(e.target.value)}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500 text-sm"
                  >
                    <option value="NONE">None (One-time)</option>
                    <option value="WEEKLY">Weekly</option>
                    <option value="MONTHLY">Monthly</option>
                    <option value="QUARTERLY">Quarterly</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {submitting ? 'Dispatching…' : 'Sync to Central Calendar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Mark Event Complete */}
      {completing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  {completing.kind === 'maintenance'
                    ? 'Complete Service'
                    : completing.kind === 'replenishment'
                      ? 'Complete Restock'
                      : 'Mark Event Complete'}
                </h3>
                <p className="text-xs text-gray-500">
                  {completing.title} · due {formatDay(completing.date)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompleting(null)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleComplete} className="space-y-4 text-xs">
              {completeError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">{completeError}</div>
              )}

              {completing.kind === 'maintenance' && (
                <>
                  <p className="text-gray-600 leading-relaxed">
                    Logs a maintenance record on the asset. Set a next service date to reschedule it, or leave it
                    blank to close the schedule.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-gray-700 mb-1">Completed On</label>
                      <input
                        type="date"
                        required
                        max={today}
                        value={completeForm.completedAt}
                        onChange={(e) => setCompleteForm({ ...completeForm, completedAt: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-gray-700 mb-1">
                        Next Service <span className="text-gray-400 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="date"
                        min={completeForm.completedAt}
                        value={completeForm.nextMaintenanceDate}
                        onChange={(e) => setCompleteForm({ ...completeForm, nextMaintenanceDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-gray-700 mb-1">Service Notes &amp; Findings</label>
                    <textarea
                      rows={2}
                      value={completeForm.notes}
                      onChange={(e) => setCompleteForm({ ...completeForm, notes: e.target.value })}
                      placeholder="e.g. Oil changed, filters replaced, running at nominal load"
                      className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </>
              )}

              {completing.kind === 'replenishment' && (
                <>
                  <p className="text-gray-600 leading-relaxed">
                    Records a RESTOCK movement on the item. Once it is back above its safety threshold, the reminder
                    clears from the calendar.
                  </p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-gray-700 mb-1">
                        Quantity Received {completing.unit && <span className="text-gray-400">({completing.unit})</span>}
                      </label>
                      <input
                        type="number"
                        min={1}
                        required
                        value={completeForm.quantity}
                        onChange={(e) => setCompleteForm({ ...completeForm, quantity: parseInt(e.target.value, 10) || 0 })}
                        className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm font-semibold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-gray-700 mb-1">
                        PO Reference <span className="text-gray-400 font-normal">(Optional)</span>
                      </label>
                      <input
                        type="text"
                        value={completeForm.referenceId}
                        onChange={(e) => setCompleteForm({ ...completeForm, referenceId: e.target.value })}
                        placeholder="PO-2026-0891"
                        className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 font-mono"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-gray-700 mb-1">Movement Note</label>
                    <textarea
                      rows={2}
                      value={completeForm.notes}
                      onChange={(e) => setCompleteForm({ ...completeForm, notes: e.target.value })}
                      className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </>
              )}

              {completing.kind === 'custom' && (
                <p className="text-gray-600 leading-relaxed">
                  Mark <span className="font-semibold text-gray-900">{completing.title}</span> as completed? You can
                  reopen it later. The change is recorded in the Audit Log.
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setCompleting(null)}
                  className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={completeSubmitting}
                  className="px-4 py-2 rounded-md bg-emerald-600 text-white font-semibold hover:bg-emerald-700 disabled:opacity-50"
                >
                  {completeSubmitting
                    ? 'Saving…'
                    : completing.kind === 'maintenance'
                      ? 'Log Service'
                      : completing.kind === 'replenishment'
                        ? 'Record Restock'
                        : 'Mark Complete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Modal: Edit Event / Reschedule Service */}
      {editing && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">
                  {editing.kind === 'maintenance' ? 'Reschedule Service' : 'Edit Event'}
                </h3>
                <p className="text-xs text-gray-500">{editing.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              {changeError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">{changeError}</div>
              )}

              {editing.kind === 'custom' && (
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Event Title</label>
                  <input
                    type="text"
                    required
                    value={editForm.title}
                    onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
              )}

              <div className={editing.kind === 'custom' ? 'grid grid-cols-2 gap-3' : ''}>
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    {editing.kind === 'maintenance' ? 'Service Date' : 'Target Date'}
                  </label>
                  <input
                    type="date"
                    required
                    min={editing.kind === 'maintenance' ? today : undefined}
                    value={editForm.date}
                    onChange={(e) => setEditForm({ ...editForm, date: e.target.value })}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
                {editing.kind === 'custom' && (
                  <div>
                    <label className="block font-semibold text-gray-700 mb-1">Recurrence Rule</label>
                    <select
                      value={editForm.recurrence}
                      onChange={(e) => setEditForm({ ...editForm, recurrence: e.target.value })}
                      className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500 text-sm"
                    >
                      <option value="NONE">None (One-time)</option>
                      <option value="WEEKLY">Weekly</option>
                      <option value="MONTHLY">Monthly</option>
                      <option value="QUARTERLY">Quarterly</option>
                    </select>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={changeSubmitting}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 disabled:opacity-50"
                >
                  {changeSubmitting ? 'Saving…' : editing.kind === 'maintenance' ? 'Reschedule' : 'Save Changes'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Delete Event / Cancel Service */}
      {deleting && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <h3 className="text-base font-bold text-gray-900">
              {deleting.kind === 'maintenance' ? 'Cancel Scheduled Service?' : 'Delete Event?'}
            </h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              <span className="font-semibold text-gray-900">{deleting.title}</span> · due {formatDay(deleting.date)}
            </p>
            <div className="p-3 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 text-xs leading-relaxed">
              {deleting.kind === 'maintenance'
                ? "The service is removed from the calendar and the asset's schedule. You can schedule a new one from the asset page."
                : 'The event is held in the Recycle Bin for 30 days and can be restored at any time.'}
            </div>
            {changeError && (
              <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200 text-xs">{changeError}</div>
            )}
            <div className="flex justify-end gap-2 pt-3 border-t">
              <button
                type="button"
                onClick={() => setDeleting(null)}
                className="px-4 py-2 border rounded-md text-xs font-semibold text-gray-700 hover:bg-gray-50"
              >
                {deleting.kind === 'maintenance' ? 'Keep Scheduled' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={changeSubmitting}
                className="px-4 py-2 bg-red-600 text-white rounded-md text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {changeSubmitting ? 'Working…' : deleting.kind === 'maintenance' ? 'Cancel Service' : 'Move to Recycle Bin'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
