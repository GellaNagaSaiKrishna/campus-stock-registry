'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';

/* ---------- Types ---------- */

export interface ModuleFlat {
  id: string;
  name: string;
  parentId: string | null;
  areaCode: string;
}

export interface TreeNode extends ModuleFlat {
  children: TreeNode[];
  itemCount?: number;
}

/* ---------- Tree Builder ---------- */

function buildTree(flat: ModuleFlat[]): TreeNode[] {
  const map = new Map<string, TreeNode>();
  flat.forEach((m) => map.set(m.id, { ...m, children: [] }));

  const roots: TreeNode[] = [];
  flat.forEach((m) => {
    const node = map.get(m.id)!;
    if (m.parentId && map.has(m.parentId)) {
      map.get(m.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  });

  return roots;
}

/* ---------- Tree Node Component ---------- */

interface TreeNodeComponentProps {
  node: TreeNode;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  defaultExpanded?: boolean;
}

function TreeNodeComponent({
  node,
  depth,
  selectedId,
  onSelect,
  defaultExpanded = true,
}: TreeNodeComponentProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const hasChildren = node.children.length > 0;
  const isSelected = selectedId === node.id;

  /** Low-stock indicator: nodes with areaCode containing 'ELE' or 'PLB' */
  const hasLowStock = node.areaCode.startsWith('ELE') || node.areaCode.startsWith('PLB');

  return (
    <div className="py-0.5">
      <div
        onClick={() => onSelect(node.id)}
        className={[
          'flex items-center py-1.5 px-2 rounded-md text-sm transition-colors cursor-pointer',
          isSelected
            ? 'bg-blue-50 border border-blue-200 text-blue-900 font-semibold'
            : 'hover:bg-gray-50 border border-transparent text-gray-900',
        ].join(' ')}
        style={{ paddingLeft: `${depth * 20 + 8}px` }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(!expanded);
            }}
            className="w-5 h-5 mr-1 flex items-center justify-center text-xs text-gray-400 hover:text-gray-600 rounded"
            aria-label={expanded ? 'Collapse' : 'Expand'}
            aria-expanded={expanded}
          >
            {expanded ? '▼' : '▶'}
          </button>
        ) : (
          <span className="w-5 h-5 mr-1 flex items-center justify-center text-gray-300 text-xs select-none">
            •
          </span>
        )}

        <span>{node.name}</span>
        <span className="ml-2 text-xs text-gray-400 font-mono">[{node.areaCode}]</span>

        {hasLowStock && (
          <span className="ml-auto text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200">
            Low stock
          </span>
        )}
      </div>

      {hasChildren && expanded && (
        <div role="group">
          {node.children.map((child) => (
            <TreeNodeComponent
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              onSelect={onSelect}
              defaultExpanded={false}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Main Page Component ---------- */

export default function ModulesPage() {
  const [flatModules, setFlatModules] = useState<ModuleFlat[]>([]);
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Add Module form state
  const [showForm, setShowForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAreaCode, setNewAreaCode] = useState('');
  const [newParentId, setNewParentId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const fetchModules = useCallback(async () => {
    try {
      const res = await fetch('/api/modules');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: ModuleFlat[] = await res.json();
      setFlatModules(data);
      setTree(buildTree(data));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load modules');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchModules();
  }, [fetchModules]);

  const handleSelect = useCallback((id: string) => {
    setSelectedId((prev) => (prev === id ? null : id));
  }, []);

  async function handleAddModule(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) {
      setFormError('Module name is required.');
      return;
    }
    if (!newAreaCode.trim()) {
      setFormError('Area code is required.');
      return;
    }

    setSubmitting(true);
    setFormError(null);

    try {
      const res = await fetch('/api/modules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          areaCode: newAreaCode.trim().toUpperCase(),
          parentId: newParentId || null,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to create module');
      }

      const created: ModuleFlat = await res.json();
      const updatedFlat = [...flatModules, created];
      setFlatModules(updatedFlat);
      setTree(buildTree(updatedFlat));

      // Reset form
      setNewName('');
      setNewAreaCode('');
      setNewParentId('');
      setShowForm(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error creating module');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Departments</h1>
          <p className="text-sm text-gray-500">
            Browse organizational hierarchy and department tree
          </p>
        </div>
        <button
          id="add-module-toggle-btn"
          type="button"
          onClick={() => setShowForm(!showForm)}
          className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors"
        >
          {showForm ? '✕ Cancel' : '+ Add Department'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleAddModule}
          id="add-module-form"
          className="bg-white rounded-lg border border-gray-200 p-5 shadow-sm max-w-2xl mb-6"
        >
          <h2 className="text-base font-semibold text-gray-900 mb-4">New Department</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label
                htmlFor="mod-name-input"
                className="block text-xs font-medium text-gray-700 mb-1"
              >
                Name
              </label>
              <input
                id="mod-name-input"
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Roofing Works"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label
                htmlFor="mod-areacode-input"
                className="block text-xs font-medium text-gray-700 mb-1"
              >
                Area Code
              </label>
              <input
                id="mod-areacode-input"
                type="text"
                value={newAreaCode}
                onChange={(e) => setNewAreaCode(e.target.value)}
                placeholder="e.g. CIV-ROOF"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label
                htmlFor="mod-parent-select"
                className="block text-xs font-medium text-gray-700 mb-1"
              >
                Parent Department (optional)
              </label>
              <select
                id="mod-parent-select"
                value={newParentId}
                onChange={(e) => setNewParentId(e.target.value)}
                className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">— Root Department —</option>
                {flatModules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {formError && (
            <p className="mb-3 text-sm text-red-600" role="alert">
              {formError}
            </p>
          )}

          <button
            id="add-module-submit-btn"
            type="submit"
            disabled={submitting}
            className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? 'Creating…' : 'Create Department'}
          </button>
        </form>
      )}

      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm max-w-3xl">
        {loading ? (
          <p className="text-sm text-gray-500">Loading department tree…</p>
        ) : error ? (
          <p className="text-sm text-red-600">{error}</p>
        ) : tree.length === 0 ? (
          <p className="text-sm text-gray-400">No departments found.</p>
        ) : (
          <div className="space-y-1" role="tree" aria-label="Department hierarchy">
            {tree.map((node) => (
              <TreeNodeComponent
                key={node.id}
                node={node}
                depth={0}
                selectedId={selectedId}
                onSelect={handleSelect}
                defaultExpanded={true}
              />
            ))}
          </div>
        )}

        {/* Link to stock registry filtered by selected department */}
        {selectedId && (
          <div className="mt-4 pt-3 border-t border-gray-200">
            <Link
              href={`/stock?dept=${encodeURIComponent(selectedId)}`}
              className="text-sm font-medium text-blue-600 hover:text-blue-800 hover:underline inline-flex items-center gap-1.5"
            >
              <span>View stock for selected department</span>
              <span aria-hidden="true">&rarr;</span>
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
