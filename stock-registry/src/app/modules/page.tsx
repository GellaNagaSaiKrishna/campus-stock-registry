'use client';

import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';

/* ---------- Types ---------- */

interface FlatModule {
  id: string;
  name: string;
  parentId: string | null;
  areaCode: string;
}

interface TreeNode {
  id: string;
  name: string;
  areaCode: string;
  children: TreeNode[];
}

/* ---------- Tree builder ---------- */

function buildTree(flat: FlatModule[]): TreeNode[] {
  const map = new Map<string, TreeNode>();
  const roots: TreeNode[] = [];

  for (const m of flat) {
    map.set(m.id, { id: m.id, name: m.name, areaCode: m.areaCode, children: [] });
  }

  for (const m of flat) {
    const node = map.get(m.id)!;
    if (m.parentId && map.has(m.parentId)) {
      map.get(m.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  return roots;
}

/* ---------- Tree node component ---------- */

interface TreeNodeProps {
  node: TreeNode;
  depth: number;
  selectedId: string | null;
  onSelect: (id: string) => void;
  defaultExpanded?: boolean;
}

function TreeNodeComponent({ node, depth, selectedId, onSelect, defaultExpanded = false }: TreeNodeProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const hasChildren = node.children.length > 0;
  const isSelected = selectedId === node.id;

  /** Mock low-stock indicator: nodes with areaCode containing 'ELE' or 'PLB' */
  const hasLowStock = node.areaCode.startsWith('ELE') || node.areaCode.startsWith('PLB');

  return (
    <div>
      <div
        className={[
          'flex items-center py-1.5 px-2 rounded text-sm transition-colors cursor-pointer min-w-0',
          isSelected
            ? 'bg-blue-50 border border-blue-200'
            : 'hover:bg-gray-50 border border-transparent',
        ].join(' ')}
        style={{ paddingLeft: `${depth * 20 + 8}px` }}
        onClick={() => onSelect(node.id)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(node.id); } }}
        tabIndex={0}
        role="treeitem"
        aria-expanded={hasChildren ? expanded : undefined}
        aria-selected={isSelected}
      >
        {hasChildren ? (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
            className="w-5 h-5 mr-1.5 flex items-center justify-center text-xs rounded hover:bg-gray-200 focus:ring-2 focus:ring-blue-500 transition-colors"
            style={{ color: 'var(--color-fg-muted)' }}
            aria-label={expanded ? `Collapse ${node.name}` : `Expand ${node.name}`}
          >
            <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden="true">
              {expanded
                ? <path d="M6 9l6 6 6-6" />
                : <path d="M9 6l6 6-6 6" />
              }
            </svg>
          </button>
        ) : (
          <span className="w-5 h-5 mr-1.5 flex items-center justify-center text-xs select-none" style={{ color: 'var(--color-fg-muted)' }} aria-hidden="true">
            •
          </span>
        )}

        <span className="font-medium min-w-0 flex-1 truncate" style={{ color: 'var(--color-fg)' }}>{node.name}</span>
        <span className="ml-2 text-xs shrink-0" style={{ color: 'var(--color-fg-muted)' }}>{node.areaCode}</span>

        {hasLowStock && (
          <span
            className="ml-2 shrink-0 text-[10px] font-medium px-1.5 py-0.5 rounded"
            style={{ backgroundColor: 'var(--color-warning-subtle)', color: 'var(--color-warning)' }}
          >
            Low stock
          </span>
        )}
      </div>

      {hasChildren && expanded && (
        <div role="group" className="border-l ml-4" style={{ borderColor: 'var(--color-border)' }}>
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

/* ---------- Page ---------- */

export default function ModulesPage() {
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const res = await fetch('/api/modules');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: FlatModule[] = await res.json();
        if (!cancelled) {
          setTree(buildTree(data));
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load departments');
          setLoading(false);
        }
      }
    }
    load();
    return () => { cancelled = true; };
  }, []);

  const handleSelect = useCallback((id: string) => {
    setSelectedId((prev) => (prev === id ? null : id));
  }, []);

  return (
    <div>
      <div className="mb-4">
        <h1 className="text-xl font-bold" style={{ color: 'var(--color-fg)' }}>Departments</h1>
        <p className="text-sm" style={{ color: 'var(--color-fg-muted)' }}>
          Browse organizational hierarchy and module tree
        </p>
      </div>

      <div
        className="rounded border w-full max-w-2xl"
        style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface)' }}
      >
        {loading ? (
          <div className="px-4 py-8 text-center text-sm" style={{ color: 'var(--color-fg-muted)' }}>
            Loading departments…
          </div>
        ) : error ? (
          <div className="px-4 py-8 text-center text-sm" style={{ color: 'var(--color-danger)' }}>
            {error}
          </div>
        ) : (
          <div className="p-3" role="tree" aria-label="Department hierarchy">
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
          <div className="px-4 py-3 border-t" style={{ borderColor: 'var(--color-border)' }}>
            <Link
              href={`/stock?dept=${encodeURIComponent(selectedId)}`}
              className="text-sm font-medium hover:underline focus:ring-2 focus:ring-blue-500 rounded px-1 inline-flex items-center gap-1.5"
              style={{ color: 'var(--color-primary)' }}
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
