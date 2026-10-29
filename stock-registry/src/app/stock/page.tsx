'use client';

import React, { useState, useMemo, useEffect, Suspense, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import StatusBadge from '@/components/ui/StatusBadge';
import EmptyState from '@/components/ui/EmptyState';
import MetricCard from '@/components/ui/MetricCard';
import NotesButton from '@/components/notes/NotesButton';
import { PencilIcon, TrashIcon } from '@/components/ui/Icons';
import NotesDrawer from '@/components/notes/NotesDrawer';
import type { NotesTarget } from '@/components/notes/NotesDrawer';
import { useSession } from '@/lib/session-context';
import type { ConsumableItem, Asset, Department, StockStatus, AssetStatus, NoteEntityType } from '@/lib/types';
import { computeStockStatus } from '@/lib/types';
import {
  buildDepartmentTree,
  flattenDepartmentTree,
  getDescendantIds,
  departmentPath,
} from '@/lib/departments';

type InventoryTab = 'consumables' | 'assets';

function StockContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, actorId } = useSession();

  const paramTab = (searchParams?.get('tab') as InventoryTab) || 'consumables';
  const paramDept = searchParams?.get('dept') || 'all';
  const rawStatus = searchParams?.get('status');
  const paramStatus: StockStatus | 'all' =
    rawStatus === 'in-stock' || rawStatus === 'low-stock' || rawStatus === 'critical' ? rawStatus : 'all';

  const [activeTab, setActiveTab] = useState<InventoryTab>(paramTab);

  // Departments
  const [departments, setDepartments] = useState<Department[]>([]);
  const [deptLoading, setDeptLoading] = useState(true);

  // Consumables state
  const [consumables, setConsumables] = useState<ConsumableItem[]>([]);
  const [consumablesLoading, setConsumablesLoading] = useState(true);

  // Assets state
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetsLoading, setAssetsLoading] = useState(true);

  // Filter state
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>(paramDept);
  const [consumableStatusFilter, setConsumableStatusFilter] = useState<StockStatus | 'all'>(paramStatus);
  const [assetStatusFilter, setAssetStatusFilter] = useState<AssetStatus | 'all'>('all');
  const [needsAttentionOnly, setNeedsAttentionOnly] = useState(false);

  // Sorting
  const [sortKey, setSortKey] = useState<string>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  // Modals state
  const [isAddConsumableOpen, setIsAddConsumableOpen] = useState(false);
  const [isAddAssetOpen, setIsAddAssetOpen] = useState(false);
  const [editingConsumable, setEditingConsumable] = useState<ConsumableItem | null>(null);
  const [editingAsset, setEditingAsset] = useState<Asset | null>(null);
  const [selectedAssetForMaint, setSelectedAssetForMaint] = useState<Asset | null>(null);

  // Item notes sidebar
  const [notesTarget, setNotesTarget] = useState<NotesTarget | null>(null);
  const [noteCounts, setNoteCounts] = useState<Record<NoteEntityType, Record<string, number>>>({
    STOCK_ITEM: {},
    ASSET: {},
  });

  // Modal form states
  const [modalSubmitting, setModalSubmitting] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // New consumable form fields
  const [newConsumable, setNewConsumable] = useState({
    name: '',
    sku: '',
    moduleId: '',
    currentStock: 0,
    minThreshold: 10,
    reorderQty: 25,
    unit: 'Units',
  });

  // Edit consumable form fields
  const [editConsumableForm, setEditConsumableForm] = useState({
    name: '',
    sku: '',
    moduleId: '',
    minThreshold: 10,
    reorderQty: 25,
    unit: 'Units',
  });

  // New asset form fields
  const [newAsset, setNewAsset] = useState({
    name: '',
    assetTag: '',
    serialNumber: '',
    moduleId: '',
    status: 'ACTIVE' as AssetStatus,
    purchaseDate: new Date().toISOString().split('T')[0],
  });

  // Edit asset form fields
  const [editAssetForm, setEditAssetForm] = useState({
    name: '',
    assetTag: '',
    serialNumber: '',
    moduleId: '',
    status: 'ACTIVE' as AssetStatus,
  });

  // Maintenance log form fields
  const [maintenanceForm, setMaintenanceForm] = useState({
    completedAt: new Date().toISOString().split('T')[0],
    notes: '',
    nextMaintenanceDate: '',
  });

  // Fetch departments
  const loadDepartments = useCallback(async () => {
    try {
      const res = await fetch('/api/modules');
      if (res.ok) {
        const data = await res.json();
        setDepartments(data);
      }
    } catch (e) {
      console.error('Failed to load departments', e);
    } finally {
      setDeptLoading(false);
    }
  }, []);

  // Fetch consumables
  const loadConsumables = useCallback(async () => {
    try {
      const res = await fetch('/api/stock', {
        headers: { 'x-user-id': actorId },
      });
      if (res.ok) {
        const data = await res.json();
        setConsumables(data);
      }
    } catch (e) {
      console.error('Failed to load consumables', e);
    } finally {
      setConsumablesLoading(false);
    }
  }, [actorId]);

  // Fetch assets
  const loadAssets = useCallback(async () => {
    try {
      const res = await fetch('/api/assets', {
        headers: { 'x-user-id': actorId },
      });
      if (res.ok) {
        const data = await res.json();
        setAssets(data);
      }
    } catch (e) {
      console.error('Failed to load assets', e);
    } finally {
      setAssetsLoading(false);
    }
  }, [actorId]);

  // Fetch note counts for the notes indicators
  const loadNoteCounts = useCallback(async () => {
    try {
      const [stockRes, assetRes] = await Promise.all([
        fetch('/api/notes/counts?entityType=STOCK_ITEM'),
        fetch('/api/notes/counts?entityType=ASSET'),
      ]);
      setNoteCounts({
        STOCK_ITEM: stockRes.ok ? await stockRes.json() : {},
        ASSET: assetRes.ok ? await assetRes.json() : {},
      });
    } catch (e) {
      console.error('Failed to load note counts', e);
    }
  }, []);

  useEffect(() => {
    loadDepartments();
    loadConsumables();
    loadAssets();
    loadNoteCounts();
  }, [loadDepartments, loadConsumables, loadAssets, loadNoteCounts]);

  const handleNoteCountChange = useCallback(
    (entityId: string, count: number) => {
      if (!notesTarget) return;
      const type = notesTarget.entityType;
      setNoteCounts((prev) => ({ ...prev, [type]: { ...prev[type], [entityId]: count } }));
    },
    [notesTarget]
  );

  // Sync tab with URL
  const handleTabChange = (tab: InventoryTab) => {
    setActiveTab(tab);
    const params = new URLSearchParams(searchParams?.toString() ?? '');
    params.set('tab', tab);
    router.push(`/stock?${params.toString()}`);
  };

  // Sync dept filter with URL
  const handleDeptFilterChange = (newDept: string) => {
    setDeptFilter(newDept);
    const params = new URLSearchParams(searchParams?.toString() ?? '');
    if (newDept === 'all') params.delete('dept');
    else params.set('dept', newDept);
    router.push(`/stock?${params.toString()}`);
  };

  // All departments and items are accessible across the module
  const accessibleDepartments = departments;
  const visibleConsumables = consumables;
  const visibleAssets = assets;


  // Department lookup map
  const deptMap = useMemo(() => {
    const map = new Map<string, Department>();
    departments.forEach((d) => map.set(d.id, d));
    return map;
  }, [departments]);

  // Flat department hierarchy for dropdowns
  const flatDepts = useMemo(() => {
    const tree = buildDepartmentTree(accessibleDepartments);
    return flattenDepartmentTree(tree);
  }, [accessibleDepartments]);

  // Unique department list extracted from active consumables and assets
  const uniqueDepartments = useMemo(() => {
    const set = new Set<string>();
    consumables.forEach((c) => {
      const name = c.departmentName || deptMap.get(c.moduleId)?.name || c.moduleId;
      if (name) set.add(name);
    });
    assets.forEach((a) => {
      const name = a.departmentName || deptMap.get(a.moduleId)?.name || a.moduleId;
      if (name) set.add(name);
    });
    return Array.from(set).sort();
  }, [consumables, assets, deptMap]);

  // Clean flat department matcher
  const isDepartmentMatch = useCallback(
    (itemModuleId: string, itemDeptName: string | undefined, filterVal: string) => {
      if (!filterVal || filterVal === 'all') return true;
      const target = filterVal.toLowerCase();
      const modMatch = (itemModuleId || '').toLowerCase() === target;
      const nameMatch = (itemDeptName || '').toLowerCase() === target;
      const mapMatch = (deptMap.get(itemModuleId)?.name || '').toLowerCase() === target;
      return modMatch || nameMatch || mapMatch;
    },
    [deptMap]
  );

  // Filtered Consumables
  const filteredConsumables = useMemo(() => {
    return visibleConsumables.filter((item) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const deptName = (item.departmentName || deptMap.get(item.moduleId)?.name || item.moduleId).toLowerCase();
        if (
          !item.name.toLowerCase().includes(q) &&
          !item.sku.toLowerCase().includes(q) &&
          !deptName.includes(q)
        ) {
          return false;
        }
      }

      if (deptFilter !== 'all' && !isDepartmentMatch(item.moduleId, item.departmentName, deptFilter)) {
        return false;
      }

      const status = computeStockStatus(item.currentStock, item.minThreshold);
      if (consumableStatusFilter !== 'all' && status !== consumableStatusFilter) {
        return false;
      }

      if (needsAttentionOnly && status === 'in-stock') {
        return false;
      }

      return true;
    });
  }, [
    visibleConsumables,
    search,
    deptFilter,
    consumableStatusFilter,
    needsAttentionOnly,
    deptMap,
    isDepartmentMatch,
  ]);

  // Filtered Assets
  const filteredAssets = useMemo(() => {
    return visibleAssets.filter((asset) => {
      if (search.trim()) {
        const q = search.toLowerCase();
        const deptName = (asset.departmentName || deptMap.get(asset.moduleId)?.name || asset.moduleId).toLowerCase();
        if (
          !asset.name.toLowerCase().includes(q) &&
          !asset.assetTag.toLowerCase().includes(q) &&
          !asset.serialNumber.toLowerCase().includes(q) &&
          !deptName.includes(q)
        ) {
          return false;
        }
      }

      if (deptFilter !== 'all' && !isDepartmentMatch(asset.moduleId, asset.departmentName, deptFilter)) {
        return false;
      }

      if (assetStatusFilter !== 'all' && asset.status !== assetStatusFilter) {
        return false;
      }

      if (needsAttentionOnly && asset.status === 'ACTIVE') {
        return false;
      }

      return true;
    });
  }, [
    visibleAssets,
    search,
    deptFilter,
    assetStatusFilter,
    needsAttentionOnly,
    deptMap,
    isDepartmentMatch,
  ]);

  // Sorting
  const sortedConsumables = useMemo(() => {
    return [...filteredConsumables].sort((a, b) => {
      let vA: any = (a as any)[sortKey];
      let vB: any = (b as any)[sortKey];

      if (typeof vA === 'string') vA = vA.toLowerCase();
      if (typeof vB === 'string') vB = vB.toLowerCase();

      if (vA < vB) return sortDir === 'asc' ? -1 : 1;
      if (vA > vB) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredConsumables, sortKey, sortDir]);

  const sortedAssets = useMemo(() => {
    return [...filteredAssets].sort((a, b) => {
      let vA: any = (a as any)[sortKey];
      let vB: any = (b as any)[sortKey];

      if (typeof vA === 'string') vA = vA.toLowerCase();
      if (typeof vB === 'string') vB = vB.toLowerCase();

      if (vA < vB) return sortDir === 'asc' ? -1 : 1;
      if (vA > vB) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredAssets, sortKey, sortDir]);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  // Metrics for Consumables
  const lowStockConsumablesCount = useMemo(() => {
    return visibleConsumables.filter(
      (i) => i.currentStock <= i.minThreshold && i.currentStock > 0
    ).length;
  }, [visibleConsumables]);

  const criticalConsumablesCount = useMemo(() => {
    return visibleConsumables.filter((i) => i.currentStock <= 0).length;
  }, [visibleConsumables]);

  const totalQuantity = useMemo(() => {
    return visibleConsumables.reduce((acc, i) => acc + Number(i.currentStock || 0), 0);
  }, [visibleConsumables]);

  // Metrics for Assets
  const activeAssetsCount = useMemo(() => {
    return visibleAssets.filter((a) => a.status === 'ACTIVE').length;
  }, [visibleAssets]);

  const inRepairAssetsCount = useMemo(() => {
    return visibleAssets.filter((a) => a.status === 'IN_REPAIR').length;
  }, [visibleAssets]);

  const maintenanceDueCount = useMemo(() => {
    return visibleAssets.filter((a) => Boolean(a.nextMaintenanceDate)).length;
  }, [visibleAssets]);

  // Open Edit Consumable modal
  const openEditConsumable = (item: ConsumableItem) => {
    setEditingConsumable(item);
    setEditConsumableForm({
      name: item.name,
      sku: item.sku,
      moduleId: item.departmentName || item.moduleId,
      minThreshold: item.minThreshold,
      reorderQty: item.reorderQty ?? 25,
      unit: item.unit,
    });
    setModalError(null);
  };

  // Handle Edit Consumable Submit
  const handleEditConsumableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingConsumable) return;
    setModalSubmitting(true);
    setModalError(null);

    try {
      const res = await fetch(`/api/stock/${editingConsumable.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': actorId,
        },
        body: JSON.stringify({
          name: editConsumableForm.name.trim(),
          sku: editConsumableForm.sku.trim(),
          moduleId: editConsumableForm.moduleId.trim(),
          minThreshold: Number(editConsumableForm.minThreshold),
          reorderQty: Number(editConsumableForm.reorderQty),
          unit: editConsumableForm.unit.trim(),
          performedBy: user.name,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to update item');
      }

      const updated = await res.json();
      setConsumables((prev) =>
        prev.map((c) => (c.id === updated.id ? { ...c, ...updated } : c))
      );
      setEditingConsumable(null);
    } catch (err: any) {
      setModalError(err.message || 'Error updating item');
    } finally {
      setModalSubmitting(false);
    }
  };

  // Move consumable to Recycle Bin (30-day soft delete)
  const handleRecycleConsumable = async (item: ConsumableItem) => {
    if (!confirm(`Move "${item.name}" to the 30-day Recycle Bin? You can restore it at any time within 30 days.`)) {
      return;
    }
    try {
      const res = await fetch(`/api/stock/${item.id}?performedBy=${encodeURIComponent(user.name)}`, {
        method: 'DELETE',
      });
      if (res.ok) {
        setConsumables((prev) => prev.filter((c) => c.id !== item.id));
        setEditingConsumable(null);
        setToastMessage(`"${item.name}" moved to Recycle Bin (30 days retention).`);
      } else {
        alert('Failed to move item to recycle bin.');
      }
    } catch (err) {
      console.error(err);
      alert('Error moving item to recycle bin.');
    }
  };

  // Open Edit Asset modal
  const openEditAsset = (asset: Asset) => {
    setEditingAsset(asset);
    setEditAssetForm({
      name: asset.name,
      assetTag: asset.assetTag,
      serialNumber: asset.serialNumber,
      moduleId: asset.departmentName || asset.moduleId,
      status: asset.status,
    });
    setModalError(null);
  };

  // Handle Edit Asset Submit
  const handleEditAssetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAsset) return;
    setModalSubmitting(true);
    setModalError(null);

    try {
      const res = await fetch(`/api/assets/${editingAsset.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': actorId,
        },
        body: JSON.stringify({
          name: editAssetForm.name.trim(),
          assetTag: editAssetForm.assetTag.trim(),
          serialNumber: editAssetForm.serialNumber.trim(),
          moduleId: editAssetForm.moduleId.trim(),
          status: editAssetForm.status,
          performedBy: user.name,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to update asset');
      }

      const updated = await res.json();
      setAssets((prev) =>
        prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a))
      );
      setEditingAsset(null);
    } catch (err: any) {
      setModalError(err.message || 'Error updating asset');
    } finally {
      setModalSubmitting(false);
    }
  };

  // Handle Add Consumable
  const handleAddConsumableSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalSubmitting(true);
    setModalError(null);

    try {
      const res = await fetch('/api/stock', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': actorId,
        },
        body: JSON.stringify({
          name: newConsumable.name.trim(),
          sku: newConsumable.sku.trim(),
          moduleId: newConsumable.moduleId.trim(),
          currentStock: Number(newConsumable.currentStock),
          minThreshold: Number(newConsumable.minThreshold),
          reorderQty: Number(newConsumable.reorderQty),
          unit: newConsumable.unit.trim(),
          performedBy: user.name,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to save consumable item');
      }

      const created = await res.json();
      setConsumables((prev) => [created, ...prev]);
      setIsAddConsumableOpen(false);
      setNewConsumable({
        name: '',
        sku: '',
        moduleId: '',
        currentStock: 0,
        minThreshold: 10,
        reorderQty: 25,
        unit: 'Units',
      });
    } catch (err: any) {
      setModalError(err.message || 'An error occurred while creating item');
    } finally {
      setModalSubmitting(false);
    }
  };

  // Handle Add Asset
  const handleAddAssetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setModalSubmitting(true);
    setModalError(null);

    try {
      const res = await fetch('/api/assets', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': actorId,
        },
        body: JSON.stringify({
          name: newAsset.name.trim(),
          assetTag: newAsset.assetTag.trim(),
          serialNumber: newAsset.serialNumber.trim(),
          moduleId: newAsset.moduleId.trim(),
          status: newAsset.status,
          purchaseDate: newAsset.purchaseDate || null,
          performedBy: user.name,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to save asset');
      }

      const created = await res.json();
      setAssets((prev) => [created, ...prev]);
      setIsAddAssetOpen(false);
      setNewAsset({
        name: '',
        assetTag: '',
        serialNumber: '',
        moduleId: '',
        status: 'ACTIVE',
        purchaseDate: new Date().toISOString().split('T')[0],
      });
    } catch (err: any) {
      setModalError(err.message || 'An error occurred while registering asset');
    } finally {
      setModalSubmitting(false);
    }
  };

  // Handle Asset Status Change
  const handleAssetStatusChange = async (assetId: string, newStatus: AssetStatus) => {
    try {
      const res = await fetch(`/api/assets/${assetId}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': actorId,
        },
        body: JSON.stringify({
          status: newStatus,
          performedBy: user.name,
        }),
      });
      if (res.ok) {
        setAssets((prev) =>
          prev.map((a) => (a.id === assetId ? { ...a, status: newStatus } : a))
        );
      }
    } catch (e) {
      console.error('Failed to update asset status', e);
    }
  };

  // Handle Log Maintenance Submit
  const handleMaintenanceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAssetForMaint) return;
    setModalSubmitting(true);
    setModalError(null);

    try {
      const res = await fetch(`/api/assets/${selectedAssetForMaint.id}/maintenance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          completedAt: maintenanceForm.completedAt,
          notes: maintenanceForm.notes.trim() || undefined,
          nextMaintenanceDate: maintenanceForm.nextMaintenanceDate || undefined,
          performedBy: user.name,
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to log maintenance');
      }

      loadAssets();
      setSelectedAssetForMaint(null);
      setMaintenanceForm({
        completedAt: new Date().toISOString().split('T')[0],
        notes: '',
        nextMaintenanceDate: '',
      });
    } catch (err: any) {
      setModalError(err.message || 'Error saving maintenance');
    } finally {
      setModalSubmitting(false);
    }
  };

  const hasActiveFilters =
    search.trim() !== '' ||
    deptFilter !== 'all' ||
    consumableStatusFilter !== 'all' ||
    assetStatusFilter !== 'all' ||
    needsAttentionOnly;

  return (
    <div className="space-y-6">
      {/* Toast Banner */}
      {toastMessage && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-lg shadow-sm flex items-center justify-between animate-in fade-in">
          <span>{toastMessage}</span>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setToastMessage(null)}
              className="text-emerald-600 hover:text-emerald-900 p-1 rounded-md transition-colors"
              aria-label="Dismiss alert"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Stock &amp; Assets</h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage consumables and equipment across departments.
          </p>
        </div>

        {/* Action Button */}
        <div className="flex items-center gap-2">
          {activeTab === 'consumables' ? (
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setIsAddConsumableOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Add Consumable
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setIsAddAssetOpen(true);
              }}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-colors"
            >
              <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Add Asset
            </button>
          )}
        </div>
      </div>

      {/* Main Tabs */}
      <div className="border-b border-gray-200">
        <nav className="flex space-x-6" aria-label="Inventory Types">
          <button
            type="button"
            onClick={() => handleTabChange('consumables')}
            className={`py-3 px-1 border-b-2 font-semibold text-sm transition-colors ${
              activeTab === 'consumables'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Consumables
            <span
              className={`ml-2 py-0.5 px-2 rounded-full text-xs font-mono ${
                activeTab === 'consumables'
                  ? 'bg-blue-100 text-blue-700'
                  : 'bg-gray-100 text-gray-600'
              }`}
            >
              {visibleConsumables.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleTabChange('assets')}
            className={`py-3 px-1 border-b-2 font-semibold text-sm transition-colors ${
              activeTab === 'assets'
                ? 'border-blue-600 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            Assets
            <span
              className={`ml-2 py-0.5 px-2 rounded-full text-xs font-mono ${
                activeTab === 'assets'
                  ? 'bg-blue-100 text-blue-700'
                  : 'bg-gray-100 text-gray-600'
              }`}
            >
              {visibleAssets.length}
            </span>
          </button>
        </nav>
      </div>

      {/* Metric Cards */}
          {activeTab === 'consumables' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard
                title="Total Items"
                value={visibleConsumables.length}
                subtitle="Catalog entries"
              />
              <MetricCard
                title="Low Stock"
                value={lowStockConsumablesCount}
                subtitle="At or below minimum threshold"
              />
              <MetricCard
                title="Out of Stock"
                value={criticalConsumablesCount}
                subtitle="Zero balance"
              />
              <MetricCard
                title="Total Units On Hand"
                value={totalQuantity.toLocaleString()}
                subtitle="Aggregated stock quantity"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <MetricCard
                title="Total Assets"
                value={visibleAssets.length}
                subtitle="Tracked equipment units"
              />
              <MetricCard
                title="Active"
                value={activeAssetsCount}
                subtitle="Operational in service"
              />
              <MetricCard
                title="In Repair"
                value={inRepairAssetsCount}
                subtitle="Undergoing service"
              />
              <MetricCard
                title="Maintenance Scheduled"
                value={maintenanceDueCount}
                subtitle="Upcoming service dates"
              />
            </div>
          )}

          {/* Filter Bar */}
          <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-xs space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {/* Text Search */}
              <div className="relative">
                <svg
                  className="absolute inset-y-0 left-2.5 my-auto w-3.5 h-3.5 text-gray-400 pointer-events-none"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="M21 21l-4.35-4.35" />
                </svg>
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    activeTab === 'consumables' ? 'Search by name, SKU...' : 'Search by name, tag, serial...'
                  }
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded border border-gray-300 bg-white placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                />
              </div>

              {/* Clean Flat Department Filter */}
              <div>
                <select
                  value={deptFilter}
                  onChange={(e) => handleDeptFilterChange(e.target.value)}
                  className="w-full py-1.5 px-3 text-xs rounded border border-gray-300 bg-white text-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-colors"
                >
                  <option value="all">All Departments</option>
                  {uniqueDepartments.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              {/* Status Filter */}
              <div>
                {activeTab === 'consumables' ? (
                  <select
                    value={consumableStatusFilter}
                    onChange={(e) => setConsumableStatusFilter(e.target.value as StockStatus | 'all')}
                    className="w-full py-1.5 px-3 text-xs rounded border border-gray-300 bg-white text-gray-700 focus:ring-2 focus:ring-blue-500 transition-colors"
                  >
                    <option value="all">All Statuses</option>
                    <option value="in-stock">In Stock</option>
                    <option value="low-stock">Low Stock</option>
                    <option value="critical">Out of Stock</option>
                  </select>
                ) : (
                  <select
                    value={assetStatusFilter}
                    onChange={(e) => setAssetStatusFilter(e.target.value as AssetStatus | 'all')}
                    className="w-full py-1.5 px-3 text-xs rounded border border-gray-300 bg-white text-gray-700 focus:ring-2 focus:ring-blue-500 transition-colors"
                  >
                    <option value="all">All Statuses</option>
                    <option value="ACTIVE">Active</option>
                    <option value="IN_REPAIR">In Repair</option>
                    <option value="RETIRED">Retired</option>
                    <option value="LOST">Lost</option>
                  </select>
                )}
              </div>

              {/* Attention Quick Toggle */}
              <div className="flex items-center">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none text-xs text-gray-700">
                  <input
                    type="checkbox"
                    checked={needsAttentionOnly}
                    onChange={(e) => setNeedsAttentionOnly(e.target.checked)}
                    className="rounded border-gray-300 text-blue-600 focus:ring-blue-500 w-3.5 h-3.5"
                  />
                  <span>Needs Attention Only</span>
                </label>
              </div>
            </div>

            {hasActiveFilters && (
              <div className="flex items-center justify-between pt-2 border-t border-gray-100 text-xs text-gray-500">
                <span>
                  Showing{' '}
                  <strong className="text-gray-900">
                    {activeTab === 'consumables' ? filteredConsumables.length : filteredAssets.length}
                  </strong>{' '}
                  matching items
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    handleDeptFilterChange('all');
                    setConsumableStatusFilter('all');
                    setAssetStatusFilter('all');
                    setNeedsAttentionOnly(false);
                  }}
                  className="text-blue-600 hover:text-blue-800 font-semibold"
                >
                  Clear Filters
                </button>
              </div>
            )}
          </div>

          {/* Consumables Table */}
          {activeTab === 'consumables' && (
            <div className="bg-white rounded-lg border border-gray-200 overflow-hidden shadow-xs">
              {consumablesLoading ? (
                <div className="p-8 text-center text-sm text-gray-500">Loading consumables...</div>
              ) : sortedConsumables.length === 0 ? (
                <div className="p-12 text-center">
                  <EmptyState
                    title="No consumables found"
                    description={
                      hasActiveFilters
                        ? 'No consumables match your search or filter criteria.'
                        : 'No consumable stock items registered yet.'
                    }
                    actionLabel={hasActiveFilters ? 'Clear Filters' : 'Add Consumable'}
                    actionHref={hasActiveFilters ? '/stock' : undefined}
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs" aria-label="Consumables inventory">
                    <thead className="bg-gray-50/80 border-b border-gray-200 text-gray-700">
                      <tr>
                        <th scope="col" className="py-3 px-4 font-semibold">
                          <button
                            type="button"
                            onClick={() => handleSort('name')}
                            className="inline-flex items-center gap-1 hover:text-blue-600"
                          >
                            Item Name
                          </button>
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold">
                          SKU
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold">
                          Department
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold text-right">
                          <button
                            type="button"
                            onClick={() => handleSort('currentStock')}
                            className="inline-flex items-center gap-1 hover:text-blue-600 ml-auto"
                          >
                            Current Stock
                          </button>
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold text-right">
                          <button
                            type="button"
                            onClick={() => handleSort('minThreshold')}
                            className="inline-flex items-center gap-1 hover:text-blue-600 ml-auto"
                          >
                            Min Threshold
                          </button>
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold text-right">
                          Reorder Qty
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold">
                          Unit
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold">
                          Status
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold text-right">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-gray-700">
                      {sortedConsumables.map((item) => {
                        const status = computeStockStatus(item.currentStock, item.minThreshold);
                        const deptPathStr = departmentPath(item.moduleId, deptMap);

                        return (
                          <tr
                            key={item.id}
                            onClick={() => router.push(`/stock/${item.id}`)}
                            className="hover:bg-gray-50/80 transition-colors cursor-pointer"
                          >
                            <td className="py-3 px-4 font-medium text-gray-900">
                              <Link
                                href={`/stock/${item.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="hover:underline hover:text-blue-600 block font-semibold"
                              >
                                {item.name}
                              </Link>
                            </td>
                            <td className="py-3 px-4 font-mono text-[11px] text-gray-500 whitespace-nowrap">
                              {item.sku}
                            </td>
                            <td className="py-3 px-4 max-w-[12rem] truncate">
                              <span className="text-gray-900 font-medium">
                                {item.departmentName || deptMap.get(item.moduleId)?.name || item.moduleId}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right font-semibold text-gray-900 whitespace-nowrap">
                              <span
                                className={
                                  item.currentStock <= 0
                                    ? 'text-red-600 font-bold'
                                    : item.currentStock <= item.minThreshold
                                    ? 'text-amber-600 font-bold'
                                    : ''
                                }
                              >
                                {item.currentStock.toLocaleString()}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-right text-gray-500 whitespace-nowrap">
                              {item.minThreshold.toLocaleString()}
                            </td>
                            <td className="py-3 px-4 text-right text-gray-500 whitespace-nowrap">
                              {item.reorderQty ?? 1}
                            </td>
                            <td className="py-3 px-4 text-gray-500 whitespace-nowrap">{item.unit}</td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <StatusBadge status={status} />
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <NotesButton
                                count={noteCounts.STOCK_ITEM[item.id] || 0}
                                onClick={() =>
                                  setNotesTarget({ entityType: 'STOCK_ITEM', entityId: item.id, entityName: item.name })
                                }
                              />
                              <button
                                type="button"
                                onClick={() => openEditConsumable(item)}
                                className="inline-flex items-center p-1.5 rounded text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors mr-1"
                                title="Edit consumable"
                                aria-label="Edit consumable"
                              >
                                <PencilIcon />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRecycleConsumable(item)}
                                className="inline-flex items-center px-1.5 py-1 rounded text-xs text-red-600 hover:text-red-800 hover:bg-red-50 transition-colors"
                                title="Move to Recycle Bin (30-day retention)"
                                aria-label="Move to Recycle Bin"
                              >
                                <TrashIcon />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Assets Table */}
          {activeTab === 'assets' && (
            <div className="bg-white rounded-lg border border-gray-200 overflow-hidden shadow-xs">
              {assetsLoading ? (
                <div className="p-8 text-center text-sm text-gray-500">Loading assets...</div>
              ) : sortedAssets.length === 0 ? (
                <div className="p-12 text-center">
                  <EmptyState
                    title="No assets found"
                    description={
                      hasActiveFilters
                        ? 'No assets match your search or filter criteria.'
                        : 'No assets registered yet.'
                    }
                    actionLabel={hasActiveFilters ? 'Clear Filters' : 'Add Asset'}
                    actionHref={hasActiveFilters ? '/stock?tab=assets' : undefined}
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs" aria-label="Assets inventory">
                    <thead className="bg-gray-50/80 border-b border-gray-200 text-gray-700">
                      <tr>
                        <th scope="col" className="py-3 px-4 font-semibold">
                          <button
                            type="button"
                            onClick={() => handleSort('name')}
                            className="inline-flex items-center gap-1 hover:text-blue-600"
                          >
                            Asset Name
                          </button>
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold">
                          Asset Tag &amp; Serial
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold">
                          Department
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold">
                          Status
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold">
                          Next Maintenance Date
                        </th>
                        <th scope="col" className="py-3 px-4 font-semibold text-right">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 text-gray-700">
                      {sortedAssets.map((asset) => {
                        const deptPathStr = departmentPath(asset.moduleId, deptMap);

                        return (
                          <tr
                            key={asset.id}
                            onClick={() => router.push(`/stock/assets/${asset.id}`)}
                            className="hover:bg-gray-50/80 transition-colors cursor-pointer"
                          >
                            <td className="py-3 px-4 font-medium text-gray-900">
                              <Link
                                href={`/stock/assets/${asset.id}`}
                                onClick={(e) => e.stopPropagation()}
                                className="hover:underline hover:text-blue-600 block font-semibold text-gray-900"
                              >
                                {asset.name}
                              </Link>
                              {asset.purchaseDate && (
                                <p className="text-[11px] text-gray-400">
                                  Registered: {asset.purchaseDate}
                                </p>
                              )}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <span className="font-mono font-semibold text-gray-800 bg-gray-100 px-1.5 py-0.5 rounded text-[11px]">
                                {asset.assetTag}
                              </span>
                              <span className="block font-mono text-[10px] text-gray-400 mt-0.5">
                                SN: {asset.serialNumber}
                              </span>
                            </td>
                            <td className="py-3 px-4 max-w-[12rem] truncate">
                              <span className="text-gray-900 font-medium">
                                {asset.departmentName || deptMap.get(asset.moduleId)?.name || asset.moduleId}
                              </span>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <select
                                value={asset.status}
                                onChange={(e) => handleAssetStatusChange(asset.id, e.target.value as AssetStatus)}
                                className={`text-xs font-semibold px-2 py-1 rounded border cursor-pointer ${
                                  asset.status === 'ACTIVE'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                    : asset.status === 'IN_REPAIR'
                                    ? 'bg-amber-50 text-amber-700 border-amber-200'
                                    : 'bg-gray-100 text-gray-600 border-gray-300'
                                }`}
                              >
                                <option value="ACTIVE">Active</option>
                                <option value="IN_REPAIR">In Repair</option>
                                <option value="RETIRED">Retired</option>
                                <option value="LOST">Lost</option>
                              </select>
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              {asset.nextMaintenanceDate ? (
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-medium bg-blue-50 text-blue-700 border border-blue-200">
                                  <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                                  Due: {asset.nextMaintenanceDate}
                                </span>
                              ) : (
                                <span className="text-gray-400 italic">No schedule set</span>
                              )}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                              <NotesButton
                                count={noteCounts.ASSET[asset.id] || 0}
                                onClick={() =>
                                  setNotesTarget({ entityType: 'ASSET', entityId: asset.id, entityName: asset.name })
                                }
                              />
                              <button
                                type="button"
                                onClick={() => openEditAsset(asset)}
                                className="inline-flex items-center p-1.5 rounded text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors mr-1"
                                title="Edit asset"
                                aria-label="Edit asset"
                              >
                                <PencilIcon />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedAssetForMaint(asset);
                                  setModalError(null);
                                }}
                                className="inline-flex items-center px-2.5 py-1 rounded text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors"
                              >
                                Log Service
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

      {/* Item Notes Sidebar */}
      {notesTarget && (
        <NotesDrawer
          {...notesTarget}
          onClose={() => setNotesTarget(null)}
          onCountChange={handleNoteCountChange}
        />
      )}

      {/* Add Consumable Modal */}
      {isAddConsumableOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Add Consumable</h3>
                <p className="text-xs text-gray-500">
                  Consumables deplete upon usage and track minimum stock safety thresholds.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddConsumableOpen(false)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleAddConsumableSubmit} className="space-y-4 text-xs">
              {modalError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">
                  {modalError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Item Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newConsumable.name}
                  onChange={(e) => setNewConsumable({ ...newConsumable, name: e.target.value })}
                  placeholder="e.g. Handwash 5L Can"
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    SKU Code <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newConsumable.sku}
                    onChange={(e) => setNewConsumable({ ...newConsumable, sku: e.target.value })}
                    placeholder="CIV-SAN-001"
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Unit of Measure <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newConsumable.unit}
                    onChange={(e) => setNewConsumable({ ...newConsumable, unit: e.target.value })}
                    placeholder="Bottles, Litres, Cans, Boxes"
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Department <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newConsumable.moduleId}
                  onChange={(e) => setNewConsumable({ ...newConsumable, moduleId: e.target.value })}
                  placeholder="e.g. Electrical, Civil, Sports, Chemistry Lab"
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Initial Stock</label>
                  <input
                    type="number"
                    min="0"
                    value={newConsumable.currentStock}
                    onChange={(e) =>
                      setNewConsumable({ ...newConsumable, currentStock: parseInt(e.target.value, 10) || 0 })
                    }
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Min Threshold</label>
                  <input
                    type="number"
                    min="0"
                    value={newConsumable.minThreshold}
                    onChange={(e) =>
                      setNewConsumable({ ...newConsumable, minThreshold: parseInt(e.target.value, 10) || 0 })
                    }
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Reorder Qty</label>
                  <input
                    type="number"
                    min="1"
                    value={newConsumable.reorderQty}
                    onChange={(e) =>
                      setNewConsumable({ ...newConsumable, reorderQty: parseInt(e.target.value, 10) || 1 })
                    }
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setIsAddConsumableOpen(false)}
                  className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalSubmitting}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                >
                  {modalSubmitting ? 'Saving...' : 'Save Consumable'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Consumable Modal */}
      {editingConsumable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Edit Consumable</h3>
                <p className="text-xs text-gray-500">Update item details, thresholds, and department.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingConsumable(null)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleEditConsumableSubmit} className="space-y-4 text-xs">
              {modalError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">
                  {modalError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Item Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editConsumableForm.name}
                  onChange={(e) => setEditConsumableForm({ ...editConsumableForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    SKU Code <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editConsumableForm.sku}
                    onChange={(e) => setEditConsumableForm({ ...editConsumableForm, sku: e.target.value })}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Unit of Measure <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editConsumableForm.unit}
                    onChange={(e) => setEditConsumableForm({ ...editConsumableForm, unit: e.target.value })}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Department <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editConsumableForm.moduleId}
                  onChange={(e) => setEditConsumableForm({ ...editConsumableForm, moduleId: e.target.value })}
                  placeholder="e.g. Electrical, Civil, Sports, Chemistry Lab"
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Min Threshold</label>
                  <input
                    type="number"
                    min="0"
                    value={editConsumableForm.minThreshold}
                    onChange={(e) =>
                      setEditConsumableForm({
                        ...editConsumableForm,
                        minThreshold: parseInt(e.target.value, 10) || 0,
                      })
                    }
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Reorder Qty</label>
                  <input
                    type="number"
                    min="1"
                    value={editConsumableForm.reorderQty}
                    onChange={(e) =>
                      setEditConsumableForm({
                        ...editConsumableForm,
                        reorderQty: parseInt(e.target.value, 10) || 1,
                      })
                    }
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t">
                <button
                  type="button"
                  onClick={() => {
                    if (editingConsumable) handleRecycleConsumable(editingConsumable);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-red-600 hover:bg-red-50 text-xs font-semibold transition-colors"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                  </svg>
                  Move to Recycle Bin
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingConsumable(null)}
                    className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={modalSubmitting}
                    className="px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                  >
                    {modalSubmitting ? 'Saving...' : 'Update Consumable'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add Asset Modal */}
      {isAddAssetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Add Asset</h3>
                <p className="text-xs text-gray-500">
                  Assets are equipment units tracked individually by asset tag and serial number.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddAssetOpen(false)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleAddAssetSubmit} className="space-y-4 text-xs">
              {modalError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">
                  {modalError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Asset Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newAsset.name}
                  onChange={(e) => setNewAsset({ ...newAsset, name: e.target.value })}
                  placeholder="e.g. Submersible Water Pump 5HP"
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Asset Tag <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newAsset.assetTag}
                    onChange={(e) => setNewAsset({ ...newAsset, assetTag: e.target.value })}
                    placeholder="PLM-PMP-002"
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Serial Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={newAsset.serialNumber}
                    onChange={(e) => setNewAsset({ ...newAsset, serialNumber: e.target.value })}
                    placeholder="SN-998822"
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Department <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newAsset.moduleId}
                  onChange={(e) => setNewAsset({ ...newAsset, moduleId: e.target.value })}
                  placeholder="e.g. Electrical, Civil, Sports, Chemistry Lab"
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Status</label>
                  <select
                    value={newAsset.status}
                    onChange={(e) => setNewAsset({ ...newAsset, status: e.target.value as AssetStatus })}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500 text-sm"
                  >
                    <option value="ACTIVE">Active</option>
                    <option value="IN_REPAIR">In Repair</option>
                    <option value="RETIRED">Retired</option>
                    <option value="LOST">Lost</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">Registration Date</label>
                  <input
                    type="date"
                    value={newAsset.purchaseDate}
                    onChange={(e) => setNewAsset({ ...newAsset, purchaseDate: e.target.value })}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setIsAddAssetOpen(false)}
                  className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalSubmitting}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                >
                  {modalSubmitting ? 'Registering...' : 'Save Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Asset Modal */}
      {editingAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Edit Asset</h3>
                <p className="text-xs text-gray-500">Update asset identification, department, and operational status.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingAsset(null)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleEditAssetSubmit} className="space-y-4 text-xs">
              {modalError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">
                  {modalError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Asset Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editAssetForm.name}
                  onChange={(e) => setEditAssetForm({ ...editAssetForm, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Asset Tag <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editAssetForm.assetTag}
                    onChange={(e) => setEditAssetForm({ ...editAssetForm, assetTag: e.target.value })}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-gray-700 mb-1">
                    Serial Number <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={editAssetForm.serialNumber}
                    onChange={(e) => setEditAssetForm({ ...editAssetForm, serialNumber: e.target.value })}
                    className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 font-mono text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Department <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={editAssetForm.moduleId}
                  onChange={(e) => setEditAssetForm({ ...editAssetForm, moduleId: e.target.value })}
                  placeholder="e.g. Electrical, Civil, Sports, Chemistry Lab"
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Status</label>
                <select
                  value={editAssetForm.status}
                  onChange={(e) => setEditAssetForm({ ...editAssetForm, status: e.target.value as AssetStatus })}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500 text-sm"
                >
                  <option value="ACTIVE">Active</option>
                  <option value="IN_REPAIR">In Repair</option>
                  <option value="RETIRED">Retired</option>
                  <option value="LOST">Lost</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setEditingAsset(null)}
                  className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalSubmitting}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                >
                  {modalSubmitting ? 'Saving...' : 'Update Asset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Log Maintenance Modal */}
      {selectedAssetForMaint && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Log Asset Service</h3>
                <p className="text-xs text-gray-500">{selectedAssetForMaint.name}</p>
                <p className="text-[11px] font-mono text-gray-400">
                  Tag: {selectedAssetForMaint.assetTag} · SN: {selectedAssetForMaint.serialNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedAssetForMaint(null)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleMaintenanceSubmit} className="space-y-4 text-xs">
              {modalError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">
                  {modalError}
                </div>
              )}

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Service Date <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={maintenanceForm.completedAt}
                  onChange={(e) => setMaintenanceForm({ ...maintenanceForm, completedAt: e.target.value })}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">Service Notes &amp; Findings</label>
                <textarea
                  rows={3}
                  value={maintenanceForm.notes}
                  onChange={(e) => setMaintenanceForm({ ...maintenanceForm, notes: e.target.value })}
                  placeholder="Engine oil replaced, filter cleaned, electrical load test passed"
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-xs"
                />
              </div>

              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Next Maintenance Schedule <span className="text-gray-400">(Optional)</span>
                </label>
                <input
                  type="date"
                  value={maintenanceForm.nextMaintenanceDate}
                  onChange={(e) =>
                    setMaintenanceForm({ ...maintenanceForm, nextMaintenanceDate: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-md border border-gray-300 focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setSelectedAssetForMaint(null)}
                  className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={modalSubmitting}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                >
                  {modalSubmitting ? 'Saving...' : 'Save Record'}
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
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[300px]">
          <div className="text-center text-sm text-gray-500">Loading stock &amp; assets...</div>
        </div>
      }
    >
      <StockContent />
    </Suspense>
  );
}
