'use client';

import React, { useState, useEffect } from 'react';
import StatusBadge from '@/components/ui/StatusBadge';
import type { Asset, StockAlert } from '@/lib/types';

interface CalendarEventItem {
  id: string;
  title: string;
  dateStr: string; // 'YYYY-MM-DD' or 'MMM D'
  dayNumber: number;
  type: 'maintenance' | 'replenishment' | 'custom';
  department: string;
  status: 'pending' | 'overdue' | 'active';
}

const dayHeaders = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export default function CalendarPage() {
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Modal for scheduling reminder
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDate, setNewEventDate] = useState(new Date().toISOString().split('T')[0]);
  const [newEventRecurrence, setNewEventRecurrence] = useState('NONE');
  const [submitting, setSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Current month reference: October 2026
  // Oct 1 2026 was Thursday -> 3 leading nulls (Mon, Tue, Wed = null, Thu = 1). 31 days in Oct.
  const octCells: (number | null)[] = [
    null, null, null, // Mon, Tue, Wed
    ...Array.from({ length: 31 }, (_, i) => i + 1),
    null, // Sunday padding
  ];

  useEffect(() => {
    async function loadCalendarData() {
      try {
        const [assetRes, alertRes] = await Promise.all([
          fetch('/api/assets'),
          fetch('/api/alerts'),
        ]);

        const items: CalendarEventItem[] = [];

        if (assetRes.ok) {
          const assetsData: Asset[] = await assetRes.json();
          assetsData.forEach((a) => {
            if (a.nextMaintenanceDate) {
              const day = parseInt(a.nextMaintenanceDate.split('-')[2], 10);
              items.push({
                id: `asset-maint-${a.id}`,
                title: `Service: ${a.name}`,
                dateStr: a.nextMaintenanceDate,
                dayNumber: day,
                type: 'maintenance',
                department: (a as any).departmentName || 'Equipment',
                status: 'pending',
              });
            }
          });
        }

        if (alertRes.ok) {
          const alertsData: StockAlert[] = await alertRes.json();
          alertsData.slice(0, 3).forEach((al, idx) => {
            const fakeDay = 18 + idx * 3;
            items.push({
              id: `stock-replenish-${al.itemId}`,
              title: `Restock: ${al.itemName}`,
              dateStr: `2026-10-${fakeDay}`,
              dayNumber: fakeDay,
              type: 'replenishment',
              department: 'Stores Inventory',
              status: al.severity === 'CRITICAL' ? 'overdue' : 'pending',
            });
          });
        }

        setEvents(items);
      } catch (e) {
        console.error('Failed to load calendar events', e);
      } finally {
        setLoading(false);
      }
    }
    loadCalendarData();
  }, []);

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventTitle.trim() || !newEventDate) return;
    setSubmitting(true);
    setFeedbackMsg(null);

    try {
      const res = await fetch('/api/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newEventTitle.trim(),
          targetDate: newEventDate,
          recurrence: newEventRecurrence,
        }),
      });

      if (!res.ok) throw new Error('Failed to synchronize with Central Calendar');
      const created = await res.json();

      const day = parseInt(newEventDate.split('-')[2], 10);
      setEvents((prev) => [
        ...prev,
        {
          id: created.id,
          title: created.title,
          dateStr: newEventDate,
          dayNumber: day,
          type: 'custom',
          department: 'Campus Infrastructure',
          status: 'pending',
        },
      ]);

      setFeedbackMsg('Event scheduled successfully.');
      setTimeout(() => {
        setIsModalOpen(false);
        setNewEventTitle('');
        setFeedbackMsg(null);
      }, 1200);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Error scheduling event');
    } finally {
      setSubmitting(false);
    }
  };

  const eventsByDay = new Map<number, CalendarEventItem[]>();
  events.forEach((ev) => {
    const list = eventsByDay.get(ev.dayNumber) || [];
    list.push(ev);
    eventsByDay.set(ev.dayNumber, list);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-gray-900">Centralized Campus Calendar</h1>
            <span className="text-xs bg-emerald-100 text-emerald-800 font-semibold px-2 py-0.5 rounded-full">
              Synchronized
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Centralized calendar bridge: scheduled equipment maintenance, periodic audits, and stock replenishment dates
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsModalOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-colors"
        >
          Schedule Event
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Calendar Grid View (2 cols on desktop) */}
        <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-6 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-gray-900">October 2026</h2>
              <p className="text-xs text-gray-400">Campus Semester Schedule · Term 1</p>
            </div>
            <span className="inline-flex items-center px-2.5 py-1 rounded text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
              Central Calendar Live Feed
            </span>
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
            {octCells.map((day, idx) => {
              if (day === null) {
                return <div key={`empty-${idx}`} className="h-16 bg-gray-50/50 rounded" />;
              }

              const dayEvents = eventsByDay.get(day) || [];
              const isToday = day === 16; // 16th Oct today!

              return (
                <div
                  key={`day-${day}`}
                  className={`h-16 p-1 rounded border transition-colors flex flex-col justify-between ${
                    isToday
                      ? 'bg-blue-50/80 border-blue-300 font-bold'
                      : dayEvents.length > 0
                      ? 'bg-purple-50/40 border-purple-200'
                      : 'bg-white border-gray-100 hover:bg-gray-50'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-xs w-5 h-5 flex items-center justify-center rounded-full ${
                        isToday ? 'bg-blue-600 text-white font-bold' : 'text-gray-700'
                      }`}
                    >
                      {day}
                    </span>
                    {dayEvents.length > 0 && (
                      <span className="w-1.5 h-1.5 rounded-full bg-purple-600" />
                    )}
                  </div>

                  {dayEvents.length > 0 && (
                    <div className="truncate text-[9px] font-semibold text-purple-900 bg-purple-100/80 px-1 py-0.5 rounded leading-none truncate">
                      {dayEvents[0].title}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Upcoming Events Feed (1 col on desktop) */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-xs flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4 border-b pb-2">
              <h2 className="text-sm font-bold text-gray-900">Upcoming Sync Feed</h2>
              <span className="text-[10px] font-mono text-gray-500">{events.length} events</span>
            </div>

            {loading ? (
              <p className="text-xs text-gray-500 py-6 text-center">Fetching centralized calendar events…</p>
            ) : events.length === 0 ? (
              <p className="text-xs text-gray-400 py-6 text-center">No upcoming maintenance or restock dates.</p>
            ) : (
              <div className="space-y-3">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="p-3 rounded-lg border border-gray-200 bg-gray-50/60 hover:bg-gray-50 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs font-semibold text-gray-900">{ev.title}</h3>
                      <StatusBadge status={ev.status} />
                    </div>
                    <div className="mt-2 flex items-center justify-between text-[11px] text-gray-500">
                      <span>{ev.department}</span>
                      <span className="font-medium text-gray-700">Due: {ev.dateStr}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-6 pt-4 border-t border-gray-200">
            <button
              type="button"
              onClick={() => setIsModalOpen(true)}
              className="w-full inline-flex items-center justify-center rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 transition-colors"
            >
              + Create Maintenance Reminder
            </button>
          </div>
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
              {feedbackMsg && (
                <div className="p-3 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                  {feedbackMsg}
                </div>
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
    </div>
  );
}
