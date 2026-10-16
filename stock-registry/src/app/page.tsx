'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import MetricCard from '@/components/ui/MetricCard';
import StatusBadge from '@/components/ui/StatusBadge';
import type { StockAlert, ConsumableItem, Asset, Department } from '@/lib/types';

export default function DashboardPage() {
  const [alerts, setAlerts] = useState<StockAlert[]>([]);
  const [consumables, setConsumables] = useState<ConsumableItem[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadDashboard() {
      try {
        const [alertRes, stockRes, assetRes, deptRes] = await Promise.all([
          fetch('/api/alerts'),
          fetch('/api/stock'),
          fetch('/api/assets'),
          fetch('/api/modules'),
        ]);

        if (alertRes.ok) setAlerts(await alertRes.json());
        if (stockRes.ok) setConsumables(await stockRes.json());
        if (assetRes.ok) setAssets(await assetRes.json());
        if (deptRes.ok) setDepartments(await deptRes.json());
      } catch (e) {
        console.error('Failed to load dashboard data', e);
      } finally {
        setLoading(false);
      }
    }
    loadDashboard();
  }, []);

  const criticalCount = alerts.filter((a) => a.severity === 'CRITICAL').length;
  const warningCount = alerts.filter((a) => a.severity === 'WARNING').length;
  const activeAssets = assets.filter((a) => a.status === 'ACTIVE').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
          <p className="text-sm text-gray-500 mt-1">
            Overview of consumables, assets, and low-stock alerts.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/stock?tab=consumables"
            className="px-3.5 py-1.5 rounded-md bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold text-xs transition-colors"
          >
            Consumables
          </Link>
          <Link
            href="/stock?tab=assets"
            className="px-3.5 py-1.5 rounded-md bg-gray-100 text-gray-700 hover:bg-gray-200 font-semibold text-xs transition-colors"
          >
            Assets
          </Link>
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          title="Consumables"
          value={loading ? '...' : consumables.length}
          subtitle="Registered items"
        />
        <MetricCard
          title="Out of Stock"
          value={loading ? '...' : criticalCount}
          trend={criticalCount > 0 ? 'down' : 'neutral'}
          subtitle="Zero balance"
        />
        <MetricCard
          title="Low Stock"
          value={loading ? '...' : warningCount}
          trend={warningCount > 0 ? 'down' : 'neutral'}
          subtitle="Below safety threshold"
        />
        <MetricCard
          title="Active Assets"
          value={loading ? '...' : `${activeAssets} / ${assets.length}`}
          trend="up"
          subtitle={`${departments.length} departments`}
        />
      </div>

      {/* Active Alerts Table */}
      <section className="bg-white rounded-lg border border-gray-200 overflow-hidden shadow-xs">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-gray-200">
          <div>
            <h2 className="text-sm font-bold text-gray-900">Low-Stock Alerts</h2>
            <p className="text-xs text-gray-500">Items requiring restocking</p>
          </div>
          <Link
            href="/stock"
            className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
          >
            View all &rarr;
          </Link>
        </div>

        {loading ? (
          <div className="p-8 text-center text-xs text-gray-500">Loading alerts...</div>
        ) : alerts.length === 0 ? (
          <div className="p-8 text-center text-xs text-gray-400">
            All stock items are currently above safety thresholds.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-gray-50 text-gray-500 border-b border-gray-200">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Item</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Current Stock</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Min Threshold</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 text-gray-700">
                {alerts.map((item) => (
                  <tr key={item.itemId} className="hover:bg-gray-50/70 transition-colors">
                    <td className="py-3 px-4 font-medium text-gray-900">
                      <Link href={`/stock/${item.itemId}`} className="hover:text-blue-600 hover:underline font-semibold">
                        {item.itemName}
                      </Link>
                    </td>
                    <td className="py-3 px-4 text-right font-bold text-gray-900">
                      <span className={item.currentStock <= 0 ? 'text-red-600' : 'text-amber-600'}>
                        {item.currentStock}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right text-gray-500 font-medium">
                      {item.minThreshold}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusBadge status={item.severity === 'CRITICAL' ? 'critical' : 'low-stock'} />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <Link
                        href={`/stock/${item.itemId}`}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                      >
                        Restock &rarr;
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
