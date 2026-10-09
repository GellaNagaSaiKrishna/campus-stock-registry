'use client';

import React, { useState, useMemo, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import StatusBadge from '@/components/ui/StatusBadge';
import EmptyState from '@/components/ui/EmptyState';

type StockStatus = 'critical' | 'low-stock' | 'in-stock';

interface ApiModule {
  id: string;
  name: string;
  parentId: string | null;
  areaCode: string;
}

interface ApiStockItem {
  id: string;
  name: string;
  sku: string;
  currentStock: number;
  minThreshold: number;
  unit: string;
  unitCost?: number;
  moduleId: string;
  status?: StockStatus;
  department?: string;
  type?: 'ASSET' | 'CONSUMABLE';
}

interface StockItem {
  id: string;
  name: string;
  sku: string;
  currentStock: number;
  minThreshold: number;
  unit: string;
  unitCost?: number;
  status: StockStatus;
  department: string;
  moduleId: string;
  type: 'ASSET' | 'CONSUMABLE';
}

interface DeptOption {
  id: string;
  label: string;
  isChild: boolean;
}

function computeStatus(currentStock: number, minThreshold: number): StockStatus {
  if (currentStock === 0) return 'critical';
  if (currentStock <= minThreshold) return 'low-stock';
  return 'in-stock';
}

function buildDeptOptions(modules: ApiModule[]): DeptOption[] {
  const roots = modules.filter((m) => m.parentId === null);
  const options: DeptOption[] = [];
  for (const root of roots) {
    options.push({ id: root.id, label: root.name, isChild: false });
    for (const child of modules.filter((m) => m.parentId === root.id)) {
      options.push({ id: child.id, label: `— ${child.name}`, isChild: true });
    }
  }
  return options;
}

function buildLabelMap(modules: ApiModule[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const m of modules) map[m.id] = m.name;
  return map;
}

function buildChildMap(modules: ApiModule[]): Record<string, Set<string>> {
  const map: Record<string, Set<string>> = {};
  for (const m of modules) {
    if (m.parentId !== null) {
      if (!map[m.parentId]) map[m.parentId] = new Set();
      map[m.parentId].add(m.id);
    }
  }
  return map;
}

function matchesDepartment(
  itemModuleId: string,
  filterModuleId: string,
  childMap: Record<string, Set<string>>
): boolean {
  if (!filterModuleId || filterModuleId === 'all') return true;
  if (itemModuleId === filterModuleId) return true;
  const children = childMap[filterModuleId];
  return children ? children.has(itemModuleId) : false;
}

type SortKey = 'name' | 'currentStock' | 'minThreshold' | 'status';
type SortDir = 'asc' | 'desc';

const STATUS_ORDER: Record<StockStatus, number> = { critical: 0, 'low-stock': 1, 'in-stock': 2 };

const CAN_ADD_ITEM = true;

function StockContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramDept = searchParams?.get('dept') || 'all';

  const [modules, setModules] = useState<ApiModule[]>([]);
  const [modulesLoading, setModulesLoading] = useState(true);
  const [modulesError, setModulesError] = useState<string | null>(null);

  const [stockItems, setStockItems] = useState<StockItem[]>([]);
  const [stockLoading, setStockLoading] = useState(true);
  const [stockError, setStockError] = useState<string | null>(null);

  const [search, setSearch] = useState(searchParams?.get('q') || '');
  const [statusFilter, setStatusFilter] = useState<StockStatus | 'all'>('all');
  const [typeFilter, setTypeFilter] = useState<'ASSET' | 'CONSUMABLE' | 'all'>('all');
  const [deptFilter, setDeptFilter] = useState<string>(paramDept);
  const [showCriticalOnly, setShowCriticalOnly] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadModules() {
      setModulesLoading(true);
      setModulesError(null);
      try {
        const res = await fetch('/api/modules');
        if (!res.ok) throw new Error(`Failed to load modules (HTTP ${res.status})`);
        const data: unknown = await res.json();
        if (!Array.isArray(data)) throw new Error('Unexpected response from /api/modules');
        if (!cancelled) { setModules(data as ApiModule[]); setModulesLoading(false); }
      } catch (err) {
        if (!cancelled) {
          setModulesError(err instanceof Error ? err.message : 'Failed to load modules');
          setModules([]);
          setModulesLoading(false);
        }
      }
    }
    loadModules();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    async function loadStock() {
      setStockLoading(true);
      setStockError(null);
      try {
        const res = await fetch('/api/stock');
        if (!res.ok) throw new Error(`Failed to load stock items (HTTP ${res.status})`);
        const data: unknown = await res.json();
        if (!Array.isArray(data)) throw new Error('Unexpected response from /api/stock');
        if (!cancelled) {
          const normalized: StockItem[] = (data as ApiStockItem[]).map((item) => ({
            ...item,
            status: item.status ?? computeStatus(item.currentStock, item.minThreshold),
            department: item.department ?? item.moduleId,
            type: item.type ?? 'CONSUMABLE',
          }));
          setStockItems(normalized);
          setStockLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setStockError(err instanceof Error ? err.message : 'Failed to load stock items');
          setStockItems([]);
          setStockLoading(false);
        }
      }
    }
    loadStock();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => { setDeptFilter(paramDept); }, [paramDept]);

  const deptOptions = useMemo(() => buildDeptOptions(modules), [modules]);
  const labelMap = useMemo(() => buildLabelMap(modules), [modules]);
  const childMap = useMemo(() => buildChildMap(modules), [modules]);

  const resolvedStockItems: StockItem[] = useMemo(() => {
    if (Object.keys(labelMap).length === 0) return stockItems;
    return stockItems.map((item) => ({
      ...item,
      department: labelMap[item.moduleId] ?? item.moduleId,
    }));
  }, [stockItems, labelMap]);

  const handleDeptChange = (newDept: string) => {
    setDeptFilter(newDept);
    if (newDept === 'all') router.push('/stock');
    else router.push(`/stock?dept=${encodeURIComponent(newDept)}`);
  };

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else { setSortKey(key); setSortDir('asc'); }
  };

  const filteredItems = useMemo(() => {
    return resolvedStockItems.filter((item) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        if (
          !item.name.toLowerCase().includes(q) &&
          !item.sku.toLowerCase().includes(q) &&
          !item.department.toLowerCase().includes(q)
        ) return false;
      }
      if (!matchesDepartment(item.moduleId, deptFilter, childMap)) return false;
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (typeFilter !== 'all' && item.type !== typeFilter) return false;
      if (showCriticalOnly && item.status === 'in-stock') return false;
      return true;
    });
  }, [resolvedStockItems, search, deptFilter, statusFilter, typeFilter, showCriticalOnly, childMap]);

  const sortedItems = useMemo(() => {
    return [...filteredItems].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'name') cmp = a.name.localeCompare(b.name);
      else if (sortKey === 'currentStock') cmp = a.currentStock - b.currentStock;
      else if (sortKey === 'minThreshold') cmp = a.minThreshold - b.minThreshold;
      else if (sortKey === 'status') cmp = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [filteredItems, sortKey, sortDir]);

  const resetFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setTypeFilter('all');
    setShowCriticalOnly(false);
    handleDeptChange('all');
  };

  const hasActiveFilters =
    search.trim() !== '' || deptFilter !== 'all' || statusFilter !== 'all' || typeFilter !== 'all' || showCriticalOnly;

  if (stockLoading || modulesLoading) {
    return (
      <div className="p-8 text-center text-sm" style={{ color: 'var(--color-fg-muted)' }}>
        Loading stock registry…
      </div>
    );
  }

  if (stockError) {
    return (
      <div
        className="rounded border p-6 text-sm"
        style={{ borderColor: 'var(--color-danger)', backgroundColor: '#fff5f5', color: 'var(--color-danger)' }}
      >
        <p className="font-semibold mb-1">Failed to load stock data</p>
        <p>{stockError}</p>
      </div>
    );
  }

  return (
    <div>
      {modulesError && (
        <div
          className="rounded border px-4 py-2 mb-4 text-xs"
          style={{ borderColor: 'var(--color-warning)', backgroundColor: '#fffbeb', color: 'var(--color-warning)' }}
        >
          Department filter unavailable: {modulesError}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl font-bold" style={{ color: 'var(--color-fg)' }}>Stock Registry</h1>
          <p className="text-sm mt-0.5" style={{ color: 'var(--color-fg-muted)' }}>
            Real-time inventory levels, reorder thresholds, and low-stock tracking
          </p>
        </div>
        {CAN_ADD_ITEM && (
          <button
            type="button"
            onClick={() => setIsAddModalOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded text-white shadow-sm hover:opacity-95 focus:ring-2 focus:ring-blue-500 transition-opacity self-start sm:self-auto"
            style={{ backgroundColor: 'var(--color-primary)' }}
          >
            <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add Item
          </button>
        )}
      </div>

      <div
        className="rounded border p-4 mb-4 space-y-3"
        style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface)' }}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <svg
              className="absolute inset-y-0 left-2.5 my-auto w-3.5 h-3.5 pointer-events-none"
              style={{ color: 'var(--color-fg-muted)' }}
              viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="M21 21l-4.35-4.35" />
            </svg>
            <input
              type="search" value={search} onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, SKU…" aria-label="Search stock items"
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded border bg-transparent placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 transition-colors"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-fg)' }}
            />
          </div>

          <div>
            <select
              value={deptFilter} onChange={(e) => handleDeptChange(e.target.value)}
              aria-label="Filter by department"
              className="w-full px-2.5 py-1.5 text-xs rounded border focus:ring-2 focus:ring-blue-500 transition-colors"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-fg)', backgroundColor: 'var(--color-surface)' }}
            >
              <option value="all">All departments</option>
              {deptOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>{opt.label}</option>
              ))}
            </select>
          </div>

          <div>
            <select
              value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StockStatus | 'all')}
              aria-label="Filter by stock status"
              className="w-full px-2.5 py-1.5 text-xs rounded border focus:ring-2 focus:ring-blue-500 transition-colors"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-fg)', backgroundColor: 'var(--color-surface)' }}
            >
              <option value="all">All stock statuses</option>
              <option value="in-stock">Healthy (In Stock)</option>
              <option value="low-stock">Low Stock</option>
              <option value="critical">Critical (Out of Stock)</option>
            </select>
          </div>

          <div>
            <select
              value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as 'ASSET' | 'CONSUMABLE' | 'all')}
              aria-label="Filter by type"
              className="w-full px-2.5 py-1.5 text-xs rounded border focus:ring-2 focus:ring-blue-500 transition-colors"
              style={{ borderColor: 'var(--color-border)', color: 'var(--color-fg)', backgroundColor: 'var(--color-surface)' }}
            >
              <option value="all">All Types</option>
              <option value="ASSET">Asset</option>
              <option value="CONSUMABLE">Consumable</option>
            </select>
          </div>

          <div className="flex items-center">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs" style={{ color: 'var(--color-fg)' }}>
              <input
                type="checkbox" checked={showCriticalOnly}
                onChange={(e) => setShowCriticalOnly(e.target.checked)}
                className="rounded text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
              />
              <span>Needs attention only</span>
            </label>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t text-xs"
          style={{ borderColor: 'var(--color-border)', color: 'var(--color-fg-muted)' }}
        >
          <div>
            Showing{' '}
            <span className="font-semibold" style={{ color: 'var(--color-fg)' }}>{sortedItems.length}</span>
            {' '}of {resolvedStockItems.length} items
            {deptFilter !== 'all' && (
              <span className="ml-2 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                Dept: {deptOptions.find((o) => o.id === deptFilter)?.label || deptFilter}
              </span>
            )}
          </div>
          {hasActiveFilters && (
            <button type="button" onClick={resetFilters} className="text-xs font-medium text-blue-600 hover:underline focus:outline-none">
              Reset filters
            </button>
          )}
        </div>
      </div>

      <div className="rounded border overflow-hidden" style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface)' }}>
        {stockItems.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No inventory items available"
              description="The stock service returned no inventory items. Add items or check back later."
            />
          </div>
        ) : sortedItems.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No items found"
              description="No inventory matches the current search or filter criteria."
              actionLabel="Clear all filters"
              actionHref="/stock"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs" aria-label="Stock registry items">
              <thead className="border-b" style={{ borderColor: 'var(--color-border)', backgroundColor: '#f8fafc' }}>
                <tr>
                  <th scope="col" className="py-2.5 px-4 font-semibold" style={{ color: 'var(--color-fg)' }}>
                    <button type="button" onClick={() => handleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-blue-600 focus:outline-none"
                      aria-sort={sortKey === 'name' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                      Item Name<span aria-hidden="true">{sortKey === 'name' ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ' ↕'}</span>
                    </button>
                  </th>
                  <th scope="col" className="py-2.5 px-4 font-semibold" style={{ color: 'var(--color-fg)' }}>Type</th>
                  <th scope="col" className="py-2.5 px-4 font-semibold" style={{ color: 'var(--color-fg)' }}>SKU</th>
                  <th scope="col" className="py-2.5 px-4 font-semibold" style={{ color: 'var(--color-fg)' }}>Department</th>
                  <th scope="col" className="py-2.5 px-4 font-semibold text-right" style={{ color: 'var(--color-fg)' }}>
                    <button type="button" onClick={() => handleSort('currentStock')}
                      className="inline-flex items-center gap-1 hover:text-blue-600 focus:outline-none ml-auto"
                      aria-sort={sortKey === 'currentStock' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                      Current Stock<span aria-hidden="true">{sortKey === 'currentStock' ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ' ↕'}</span>
                    </button>
                  </th>
                  <th scope="col" className="py-2.5 px-4 font-semibold text-right" style={{ color: 'var(--color-fg)' }}>
                    <button type="button" onClick={() => handleSort('minThreshold')}
                      className="inline-flex items-center gap-1 hover:text-blue-600 focus:outline-none ml-auto"
                      aria-sort={sortKey === 'minThreshold' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                      Threshold<span aria-hidden="true">{sortKey === 'minThreshold' ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ' ↕'}</span>
                    </button>
                  </th>
                  <th scope="col" className="py-2.5 px-4 font-semibold" style={{ color: 'var(--color-fg)' }}>Unit</th>
                  <th scope="col" className="py-2.5 px-4 font-semibold" style={{ color: 'var(--color-fg)' }}>
                    <button type="button" onClick={() => handleSort('status')}
                      className="inline-flex items-center gap-1 hover:text-blue-600 focus:outline-none"
                      aria-sort={sortKey === 'status' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                      Status<span aria-hidden="true">{sortKey === 'status' ? (sortDir === 'asc' ? ' ▲' : ' ▼') : ' ↕'}</span>
                    </button>
                  </th>
                  <th scope="col" className="py-2.5 px-4 font-semibold text-right" style={{ color: 'var(--color-fg)' }}>Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--color-border)' }}>
                {sortedItems.map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50/75 transition-colors">
                    <td className="py-2.5 px-4 font-medium" style={{ color: 'var(--color-fg)' }}>
                      <Link href={`/stock/${item.id}`} className="hover:underline hover:text-blue-600 block truncate max-w-[10rem] sm:max-w-[14rem]">{item.name}</Link>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap" style={{ color: 'var(--color-fg-muted)' }}>{item.type === 'ASSET' ? 'Asset' : 'Consumable'}</td>
                    <td className="py-2.5 px-4 font-mono text-[11px] whitespace-nowrap" style={{ color: 'var(--color-fg-muted)' }}>{item.sku}</td>
                    <td className="py-2.5 px-4 max-w-[8rem] truncate" style={{ color: 'var(--color-fg-muted)' }}>{item.department}</td>
                    <td className="py-2.5 px-4 text-right font-medium whitespace-nowrap" style={{ color: 'var(--color-fg)' }}>{item.currentStock.toLocaleString()}</td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap" style={{ color: 'var(--color-fg-muted)' }}>{item.minThreshold.toLocaleString()}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap" style={{ color: 'var(--color-fg-muted)' }}>{item.unit}</td>
                    <td className="py-2.5 px-4 whitespace-nowrap"><StatusBadge status={item.status} /></td>
                    <td className="py-2.5 px-4 text-right whitespace-nowrap">
                      <Link href={`/stock/${item.id}`} className="inline-flex items-center px-2 py-1 rounded text-xs font-medium text-blue-600 hover:bg-blue-50 focus:ring-2 focus:ring-blue-500 transition-colors">
                        Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" role="dialog" aria-modal="true" aria-labelledby="modal-add-title">
          <div className="w-full max-w-md rounded-lg shadow-xl border p-5 space-y-4" style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface)' }}>
            <div className="flex items-center justify-between border-b pb-3" style={{ borderColor: 'var(--color-border)' }}>
              <div>
                <h3 id="modal-add-title" className="text-base font-semibold" style={{ color: 'var(--color-fg)' }}>Add Inventory Item</h3>
                <p className="text-xs" style={{ color: 'var(--color-fg-muted)' }}>
                  Presentational UI preview — inventory mutation logic is handled by backend services
                </p>
              </div>
              <button type="button" onClick={() => setIsAddModalOpen(false)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100" aria-label="Close dialog">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
                  <path d="M18 6L6 18M6 6l12 12" />
                </svg>
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const formData = new FormData(e.currentTarget);
                const payload = {
                  name: formData.get('name'),
                  sku: formData.get('sku'),
                  unit: formData.get('unit'),
                  moduleId: formData.get('moduleId'),
                  currentStock: parseInt(formData.get('currentStock') as string, 10),
                  minThreshold: parseInt(formData.get('minThreshold') as string, 10),
                  type: formData.get('type')
                };
                
                try {
                  const res = await fetch('/api/stock', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                  });
                  if (!res.ok) {
                    const err = await res.json();
                    alert(`Error: ${err.error}`);
                    return;
                  }
                  const newItem = await res.json();
                  const finalItem = {
                    ...newItem,
                    status: computeStatus(newItem.currentStock, newItem.minThreshold),
                    department: labelMap[newItem.moduleId] ?? newItem.moduleId,
                    type: newItem.type ?? 'CONSUMABLE'
                  };
                  setStockItems(prev => [...prev, finalItem]);
                  setIsAddModalOpen(false);
                } catch (err) {
                  alert('Network error');
                }
              }}
              className="space-y-3 text-xs"
            >
              <div>
                <label className="block font-medium mb-1" style={{ color: 'var(--color-fg)' }}>Item Name</label>
                <input type="text" name="name" required placeholder="e.g., Cement Bags Grade 43"
                  className="w-full px-2.5 py-1.5 rounded border focus:ring-2 focus:ring-blue-500"
                  style={{ borderColor: 'var(--color-border)' }} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1" style={{ color: 'var(--color-fg)' }}>SKU</label>
                  <input type="text" name="sku" required placeholder="CIV-010"
                    className="w-full px-2.5 py-1.5 rounded border focus:ring-2 focus:ring-blue-500"
                    style={{ borderColor: 'var(--color-border)' }} />
                </div>
                <div>
                  <label className="block font-medium mb-1" style={{ color: 'var(--color-fg)' }}>Unit</label>
                  <input type="text" name="unit" required placeholder="bags, meters, pcs"
                    className="w-full px-2.5 py-1.5 rounded border focus:ring-2 focus:ring-blue-500"
                    style={{ borderColor: 'var(--color-border)' }} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1" style={{ color: 'var(--color-fg)' }}>Type</label>
                  <select name="type" className="w-full px-2.5 py-1.5 rounded border focus:ring-2 focus:ring-blue-500"
                    style={{ borderColor: 'var(--color-border)', color: 'var(--color-fg)', backgroundColor: 'var(--color-surface)' }}>
                    <option value="CONSUMABLE">Consumable</option>
                    <option value="ASSET">Asset</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1" style={{ color: 'var(--color-fg)' }}>Department</label>
                  <select name="moduleId" className="w-full px-2.5 py-1.5 rounded border focus:ring-2 focus:ring-blue-500"
                    style={{ borderColor: 'var(--color-border)', color: 'var(--color-fg)', backgroundColor: 'var(--color-surface)' }}>
                    {deptOptions.filter((o) => o.isChild).map((o) => (
                      <option key={o.id} value={o.id}>{o.label.replace(/^— /, '')}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium mb-1" style={{ color: 'var(--color-fg)' }}>Initial Quantity</label>
                  <input type="number" name="currentStock" min="0" defaultValue="0"
                    className="w-full px-2.5 py-1.5 rounded border focus:ring-2 focus:ring-blue-500"
                    style={{ borderColor: 'var(--color-border)' }} />
                </div>
                <div>
                  <label className="block font-medium mb-1" style={{ color: 'var(--color-fg)' }}>Low-Stock Alert Level</label>
                  <input type="number" name="minThreshold" min="0" defaultValue="10"
                    className="w-full px-2.5 py-1.5 rounded border focus:ring-2 focus:ring-blue-500"
                    style={{ borderColor: 'var(--color-border)' }} />
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
                <button type="button" onClick={() => setIsAddModalOpen(false)}
                  className="px-3 py-1.5 rounded border hover:opacity-80 focus:ring-2 focus:ring-gray-300 transition-colors"
                  style={{ borderColor: 'var(--color-border)', color: 'var(--color-fg)' }}>
                  Cancel
                </button>
                <button type="submit"
                  className="px-3 py-1.5 rounded text-white font-medium hover:opacity-95 focus:ring-2 focus:ring-blue-500 transition-opacity"
                  style={{ backgroundColor: 'var(--color-primary)' }}>
                  Save (Preview)
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function StockPage() {
  return (
    <Suspense fallback={
      <div className="p-8 text-center text-sm" style={{ color: 'var(--color-fg-muted)' }}>
        Loading stock registry…
      </div>
    }>
      <StockContent />
    </Suspense>
  );
}
