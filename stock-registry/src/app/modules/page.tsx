'use client';

import React, { useState } from 'react';

export interface TreeNode {
  id: string;
  name: string;
  areaCode: string;
  itemCount: number;
  children?: TreeNode[];
}

const moduleTreeData: TreeNode[] = [
  {
    id: 'civil',
    name: 'Civil Engineering',
    areaCode: 'civil',
    itemCount: 45,
    children: [
      {
        id: 'civ-masonry',
        name: 'Masonry',
        areaCode: 'civil',
        itemCount: 12,
      },
      {
        id: 'civ-painting',
        name: 'Painting',
        areaCode: 'civil',
        itemCount: 8,
      },
      {
        id: 'civ-flooring',
        name: 'Flooring',
        areaCode: 'civil',
        itemCount: 5,
      },
    ],
  },
  {
    id: 'electrical',
    name: 'Electrical',
    areaCode: 'electrical',
    itemCount: 32,
    children: [
      {
        id: 'ele-wiring',
        name: 'Wiring',
        areaCode: 'electrical',
        itemCount: 18,
      },
      {
        id: 'ele-fixtures',
        name: 'Fixtures',
        areaCode: 'electrical',
        itemCount: 14,
      },
    ],
  },
  {
    id: 'plumbing',
    name: 'Plumbing',
    areaCode: 'plumbing',
    itemCount: 20,
    children: [
      {
        id: 'plb-pipes',
        name: 'Pipes',
        areaCode: 'plumbing',
        itemCount: 12,
      },
      {
        id: 'plb-fittings',
        name: 'Fittings',
        areaCode: 'plumbing',
        itemCount: 8,
      },
    ],
  },
];

interface TreeNodeComponentProps {
  node: TreeNode;
  initialExpanded?: boolean;
}

function TreeNodeComponent({ node, initialExpanded = false }: TreeNodeComponentProps) {
  const [isExpanded, setIsExpanded] = useState(initialExpanded);
  const hasChildren = Boolean(node.children && node.children.length > 0);

  return (
    <div className="py-1">
      <div className="flex items-center group py-1.5 px-2 rounded-md hover:bg-gray-50 transition-colors">
        {hasChildren ? (
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="w-5 h-5 mr-2 flex items-center justify-center text-xs text-gray-500 hover:text-gray-800 transition-colors focus:outline-none"
            aria-label={isExpanded ? 'Collapse' : 'Expand'}
          >
            {isExpanded ? '▼' : '▶'}
          </button>
        ) : (
          <span className="w-5 h-5 mr-2 flex items-center justify-center text-gray-300 text-xs select-none">
            •
          </span>
        )}

        <span className="font-medium text-gray-900 text-sm">{node.name}</span>
        <span className="ml-2 text-xs text-gray-400">({node.itemCount} items)</span>
      </div>

      {hasChildren && isExpanded && (
        <div className="pl-6 border-l-2 border-gray-200 ml-2.5 mt-1 space-y-1">
          {node.children!.map((child) => (
            <TreeNodeComponent key={child.id} node={child} initialExpanded={false} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function ModulesPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Departments</h1>
        <p className="text-sm text-gray-500">
          Browse organizational hierarchy and module tree
        </p>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm max-w-3xl">
        <div className="space-y-2">
          {moduleTreeData.map((node) => (
            <TreeNodeComponent key={node.id} node={node} initialExpanded={true} />
          ))}
        </div>
      </div>
    </div>
  );
}
