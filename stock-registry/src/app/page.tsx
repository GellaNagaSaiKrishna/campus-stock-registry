'use client';

import React, { useState, useEffect, useCallback, useMemo } from 'react';
import Link from 'next/link';
import MetricCard from '@/components/ui/MetricCard';
import StatusBadge from '@/components/ui/StatusBadge';
import StockHealthDonut from '@/components/ui/StockHealthDonut';
import type { ConsumableItem, Asset } from '@/lib/types';
import { computeStockStatus } from '@/lib/types';
import { addDays, fetchCalendarEvents, parseDateKey, todayKey } from '@/lib/calendar-events';
import type { CalendarEventItem } from '@/lib/calendar-events';

const KIND_LABELS: Record<CalendarEventItem['kind'], string> = {
  maintenance: 'Maintenance',
  replenishment: 'Restock',
  custom: 'Event',
  campus: 'Campus',
};

/** Where an upcoming event row links to: its asset, its item, or the calendar day. */
function eventHref(ev: CalendarEventItem): string {
  if (ev.kind === 'maintenance' && ev.assetId) return `/stock/assets/${ev.assetId}`;
  if (ev.kind === 'replenishment' && ev.itemId) return `/stock/${ev.itemId}`;
  return `/calendar?date=${ev.date}`;
}

function dayHeading(key: string, today: string): string {
  if (key === today) return 'Today';
  if (key === addDays(today, 1)) return 'Tomorrow';
  return parseDateKey(key).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' });
}

export default function DashboardPage() {
  const [consumables, setConsumables] = useState<ConsumableItem[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [events, setEvents] = useState<CalendarEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [eventsLoading, setEventsLoading] = useState(true);

  const loadData = useCallback(async () => {
    try {
      const [stockRes, assetRes] = await Promise.all([fetch('/api/stock'), fetch('/api/assets')]);
      if (stockRes.ok) setConsumables(await stockRes.json());
      if (assetRes.ok) setAssets(await assetRes.json());
    } catch (e) {
      console.error('Failed to load dashboard data', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadEvents = useCallback(async () => {
    try {
      setEvents(await fetchCalendarEvents());
    } catch (e) {
      console.error('Failed to load upcoming events', e);
    } finally {
      setEventsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    loadEvents();
  }, [loadData, loadEvents]);

  // Stock health breakdown (same rule as the status badges)
  const health = useMemo(() => {
    const counts = { good: 0, low: 0, critical: 0 };
    consumables.forEach((c) => {
      const status = computeStockStatus(c.currentStock, c.minThreshold);
      if (status === 'critical') counts.critical++;
      else if (status === 'low-stock') counts.low++;
      else counts.good++;
    });
    return counts;
  }, [consumables]);

  const activeAssets = useMemo(() => assets.filter((a) => a.status === 'ACTIVE').length, [assets]);

  // Open events in the next 7 days (today through today + 6), grouped by day
  const today = todayKey();
  const weekEnd = addDays(today, 6);
  const upcoming = useMemo(
    () => events.filter((ev) => ev.status !== 'completed' && ev.date >= today && ev.date <= weekEnd),
    [events, today, weekEnd]
  );
  const upcomingByDay = useMemo(() => {
    const groups = new Map<string, CalendarEventItem[]>();
    upcoming.forEach((ev) => groups.set(ev.date, [...(groups.get(ev.date) || []), ev]));
    return Array.from(groups.entries());
  }, [upcoming]);
  const overdueCount = useMemo(() => events.filter((ev) => ev.status === 'overdue').length, [events]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-gray-900">Operational Dashboard</h1>
        <p className="text-xs text-gray-500 mt-1">
          Summary of campus inventory health and the week ahead.
        </p>
      </div>

      {/* Primary Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Registered consumables"
          value={loading ? '...' : consumables.length}
          subtitle="Consumables in active tracking"
        />
        <MetricCard
          title="Out of Stock"
          value={loading ? '...' : health.critical}
          subtitle="Zero balance on hand"
        />
        <MetricCard
          title="Low Stock Warnings"
          value={loading ? '...' : health.low}
          subtitle="Below safety threshold"
        />
        <MetricCard
          title="Assets In Service"
          value={loading ? '...' : `${activeAssets} / ${assets.length}`}
          subtitle="Active machinery & instruments"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Stock health donut */}
        <section className="bg-white rounded-xl border border-gray-200 shadow-xs p-5">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-gray-900">Stock Health</h2>
              <p className="text-xs text-gray-500 mt-0.5">Share of consumables by stock level</p>
            </div>
            <Link href="/stock" className="text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap">
              View stock &rarr;
            </Link>
          </div>
          {!loading && consumables.length === 0 ? (
            <p className="py-12 text-center text-xs text-gray-400">No consumables registered yet.</p>
          ) : (
            <StockHealthDonut counts={health} loading={loading} />
          )}
        </section>

        {/* Upcoming in the next 7 days */}
        <section className="bg-white rounded-xl border border-gray-200 shadow-xs p-5 flex flex-col">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-gray-900">Next 7 Days</h2>
              <p className="text-xs text-gray-500 mt-0.5">
                {parseDateKey(today).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} –{' '}
                {parseDateKey(weekEnd).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
              </p>
            </div>
            <Link href="/calendar" className="text-xs font-semibold text-blue-600 hover:underline whitespace-nowrap">
              Open calendar &rarr;
            </Link>
          </div>

          {overdueCount > 0 && !eventsLoading && (
            <Link
              href="/calendar"
              className="mb-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 font-medium hover:bg-red-100 transition-colors"
            >
              {overdueCount} overdue {overdueCount === 1 ? 'event needs' : 'events need'} attention &rarr;
            </Link>
          )}

          {eventsLoading ? (
            <p className="py-12 text-center text-xs text-gray-500">Loading upcoming events…</p>
          ) : upcomingByDay.length === 0 ? (
            <p className="py-12 text-center text-xs text-gray-400">Nothing scheduled for the next 7 days.</p>
          ) : (
            <div className="space-y-4 overflow-y-auto max-h-80 pr-1">
              {upcomingByDay.map(([day, dayEvents]) => (
                <div key={day}>
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                    {dayHeading(day, today)}
                  </h3>
                  <ul className="space-y-1.5">
                    {dayEvents.map((ev) => (
                      <li key={ev.id}>
                        <Link
                          href={eventHref(ev)}
                          className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-gray-100 bg-gray-50/60 hover:bg-gray-100 hover:border-gray-200 transition-colors"
                        >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-gray-900 truncate">{ev.title}</p>
                          <p className="text-[11px] text-gray-500 truncate">
                            {KIND_LABELS[ev.kind]} · {ev.department}
                          </p>
                        </div>
                        {ev.kind === 'campus' ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-sky-50 text-sky-700 whitespace-nowrap">Campus</span>
                        ) : (
                          <StatusBadge status={ev.status} />
                        )}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
