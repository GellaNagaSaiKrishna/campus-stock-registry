'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';

/* ---------- Types ---------- */

interface ModuleFlat {
  id: string;
  name: string;
  parentId: string | null;
  areaCode: string;
  description?: string | null;
}

interface TreeNode extends ModuleFlat {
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

  return (
    <div className="py-0.5">
      <div
        onClick={() => onSelect(node.id)}
        className={[
          'flex items-center py-2 px-3 rounded-lg text-xs transition-all cursor-pointer select-none',
          isSelected
            ? 'bg-blue-50 border border-blue-300 text-blue-900 font-semibold shadow-2xs'
            : 'hover:bg-gray-50 border border-transparent text-gray-800',
        ].join(' ')}
        style={{ paddingLeft: `${depth * 20 + 10}px` }}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setExpanded(!expanded);
            }}
            className="w-5 h-5 mr-1 flex items-center justify-center text-[10px] text-gray-400 hover:text-gray-700 rounded hover:bg-gray-200/50"
            aria-label={expanded ? 'Collapse' : 'Expand'}
            aria-expanded={expanded}
          >
            {expanded ? '▼' : '▶'}
          </button>
        ) : (
          <span className="w-5 h-5 mr-1 flex items-center justify-center text-gray-300 text-[10px] select-none">
            •
          </span>
        )}

        <span className="font-medium text-sm">{node.name}</span>
        <span className="ml-2 text-[11px] text-gray-400 font-mono bg-gray-100 px-1.5 py-0.5 rounded">
          {node.areaCode}
        </span>

        {depth > 0 && (
          <span className="ml-2 text-[10px] text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
            Sub-department
          </span>
        )}
      </div>

      {hasChildren && expanded && (
        <div role="group" className="mt-0.5">
          {node.children.map((child) => (
            <TreeNodeComponent
              key={child.id}
              node={child}
              depth={depth + 1}
              selectedId={selectedId}
              onSelect={onSelect}
              defaultExpanded={true}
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

  // Add Department form state
  const [showForm, setShowForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAreaCode, setNewAreaCode] = useState('');
  const [newParentId, setNewParentId] = useState('');
  const [newDescription, setNewDescription] = useState('');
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
      setError(err instanceof Error ? err.message : 'Failed to load departments');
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
      setFormError('Department name is required.');
      return;
    }
    if (!newAreaCode.trim()) {
      setFormError('Area code is required (e.g. CIV-ROOF).');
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
          description: newDescription.trim() || null,
        }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to create department');
      }

      const created: ModuleFlat = await res.json();
      const updatedFlat = [...flatModules, created];
      setFlatModules(updatedFlat);
      setTree(buildTree(updatedFlat));

      // Reset form
      setNewName('');
      setNewAreaCode('');
      setNewParentId('');
      setNewDescription('');
      setShowForm(false);
      setSelectedId(created.id);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Error creating department');
    } finally {
      setSubmitting(false);
    }
  }

  const selectedNode = flatModules.find((m) => m.id === selectedId);
  const parentNode = selectedNode?.parentId
    ? flatModules.find((m) => m.id === selectedNode.parentId)
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Departments &amp; Sub-departments</h1>
          <p className="text-sm text-gray-500 mt-1">
            Browse the organizational hierarchy across Civil, Electrical, Plumbing, Carpentry, and Landscaping
          </p>
        </div>
        <button
          id="add-module-toggle-btn"
          type="button"
          onClick={() => setShowForm(!showForm)}
          className="inline-flex items-center rounded-md bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-colors"
        >
          {showForm ? 'Close Form' : 'Add Department'}
        </button>
      </div>

      {showForm && (
        <form
          onSubmit={handleAddModule}
          id="add-module-form"
          className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm max-w-3xl space-y-4 animate-in fade-in"
        >
          <div className="border-b pb-2">
            <h2 className="text-base font-semibold text-gray-900">Create New Department or Sub-department</h2>
            <p className="text-xs text-gray-500">
              New sub-departments automatically inherit permissions from their parent department.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label htmlFor="mod-name-input" className="block text-xs font-medium text-gray-700 mb-1">
                Department Name <span className="text-red-500">*</span>
              </label>
              <input
                id="mod-name-input"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Roofing Works"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-xs focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label htmlFor="mod-areacode-input" className="block text-xs font-medium text-gray-700 mb-1">
                Area Code <span className="text-red-500">*</span>
              </label>
              <input
                id="mod-areacode-input"
                type="text"
                required
                value={newAreaCode}
                onChange={(e) => setNewAreaCode(e.target.value)}
                placeholder="e.g. CIV-ROOF"
                className="w-full rounded-md border border-gray-300 px-3 py-2 text-xs font-mono focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div>
              <label htmlFor="mod-parent-select" className="block text-xs font-medium text-gray-700 mb-1">
                Parent Department (for Sub-departments)
              </label>
              <select
                id="mod-parent-select"
                value={newParentId}
                onChange={(e) => setNewParentId(e.target.value)}
                className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-xs text-gray-700 focus:ring-2 focus:ring-blue-500"
              >
                <option value="">— None (Root Department) —</option>
                {flatModules.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.parentId ? '↳ ' : ''}{m.name} [{m.areaCode}]
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">Description (optional)</label>
            <textarea
              rows={2}
              value={newDescription}
              onChange={(e) => setNewDescription(e.target.value)}
              placeholder="e.g. Maintenance and structural upkeep of campus roof waterproofing coats"
              className="w-full rounded-md border border-gray-300 px-3 py-2 text-xs focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {formError && (
            <p className="text-xs text-red-600 bg-red-50 p-2 rounded" role="alert">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-3 py-1.5 rounded border border-gray-300 text-xs text-gray-700 hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              id="add-module-submit-btn"
              type="submit"
              disabled={submitting}
              className="inline-flex items-center rounded-md bg-blue-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
            >
              {submitting ? 'Creating…' : 'Create Department'}
            </button>
          </div>
        </form>
      )}

      {/* Main Grid: Tree on Left, Details & Actions on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-6 shadow-xs">
          <div className="flex items-center justify-between border-b pb-3 mb-4">
            <h2 className="text-sm font-bold text-gray-900">Organizational Hierarchy Tree</h2>
            <span className="text-xs text-gray-400">Click any department to inspect details</span>
          </div>

          {loading ? (
            <p className="text-xs text-gray-500">Loading department hierarchy…</p>
          ) : error ? (
            <p className="text-xs text-red-600">{error}</p>
          ) : tree.length === 0 ? (
            <p className="text-xs text-gray-400">No departments found.</p>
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
        </div>

        {/* Selected Department Details Sidebar */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-xs flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-bold text-gray-900 mb-3 border-b pb-2">
              Department Profile
            </h2>

            {selectedNode ? (
              <div className="space-y-3 text-xs">
                <div>
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">Name</span>
                  <p className="font-bold text-base text-gray-900">{selectedNode.name}</p>
                </div>

                <div>
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">Area Code</span>
                  <p className="font-mono text-gray-700 bg-gray-100 px-2 py-0.5 rounded inline-block">
                    {selectedNode.areaCode}
                  </p>
                </div>

                <div>
                  <span className="text-gray-400 block text-[10px] uppercase font-semibold">Classification</span>
                  <p className="font-medium text-gray-800">
                    {parentNode ? (
                      <span className="text-purple-700 font-semibold">
                        Sub-department under {parentNode.name}
                      </span>
                    ) : (
                      <span className="text-blue-700 font-semibold">Root Department</span>
                    )}
                  </p>
                </div>

                {selectedNode.description && (
                  <div>
                    <span className="text-gray-400 block text-[10px] uppercase font-semibold">Scope &amp; Description</span>
                    <p className="text-gray-600 leading-relaxed mt-0.5">{selectedNode.description}</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="py-8 text-center text-gray-400 text-xs">
                Select a department from the hierarchy tree to inspect details, inventory, and permissions.
              </div>
            )}
          </div>

          {selectedNode && (
            <div className="mt-6 pt-4 border-t border-gray-200 space-y-2">
              <Link
                href={`/stock?tab=consumables&dept=${encodeURIComponent(selectedNode.id)}`}
                className="w-full flex items-center justify-between p-2 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold transition-colors"
              >
                <span>View Consumables ({selectedNode.name})</span>
                <span>&rarr;</span>
              </Link>

              <Link
                href={`/stock?tab=assets&dept=${encodeURIComponent(selectedNode.id)}`}
                className="w-full flex items-center justify-between p-2 rounded bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-semibold transition-colors"
              >
                <span>View Assets ({selectedNode.name})</span>
                <span>&rarr;</span>
              </Link>

              <Link
                href={`/permissions?dept=${encodeURIComponent(selectedNode.id)}`}
                className="w-full flex items-center justify-between p-2 rounded bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-semibold transition-colors"
              >
                <span>Manage Permissions</span>
                <span>&rarr;</span>
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
