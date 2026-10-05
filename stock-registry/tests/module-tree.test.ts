import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

/**
 * Inline copy of the buildTree helper from modules/page.tsx.
 * Tests exercise the tree-building logic in isolation without importing
 * the React component (which requires a DOM environment).
 */

interface ModuleFlat {
  id: string;
  name: string;
  parentId: string | null;
  areaCode: string;
}

interface TreeNode extends ModuleFlat {
  children: TreeNode[];
}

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

// ── Fixture ──────────────────────────────────────────────────────────────────

const FLAT_MODULES: ModuleFlat[] = [
  { id: 'mod-civil', name: 'Civil Engineering', parentId: null, areaCode: 'CIV' },
  { id: 'mod-masonry', name: 'Masonry', parentId: 'mod-civil', areaCode: 'CIV-MAS' },
  { id: 'mod-painting', name: 'Painting', parentId: 'mod-civil', areaCode: 'CIV-PNT' },
  { id: 'mod-electrical', name: 'Electrical', parentId: null, areaCode: 'ELE' },
  { id: 'mod-wiring', name: 'Wiring', parentId: 'mod-electrical', areaCode: 'ELE-WIR' },
  { id: 'mod-fixtures', name: 'Fixtures', parentId: 'mod-electrical', areaCode: 'ELE-FIX' },
  { id: 'mod-plumbing', name: 'Plumbing', parentId: null, areaCode: 'PLB' },
];

// ── Tests ────────────────────────────────────────────────────────────────────

describe('Module Tree Builder (buildTree from modules/page.tsx)', () => {
  describe('Root node identification', () => {
    it('should produce exactly 3 root nodes for the campus module dataset', () => {
      const tree = buildTree(FLAT_MODULES);
      assert.strictEqual(tree.length, 3);
    });

    it('root nodes should all have null parentId', () => {
      const tree = buildTree(FLAT_MODULES);
      assert.ok(
        tree.every((n) => n.parentId === null),
        'All root nodes must have parentId === null'
      );
    });

    it('should correctly identify Civil, Electrical, and Plumbing as roots', () => {
      const tree = buildTree(FLAT_MODULES);
      const rootIds = tree.map((n) => n.id).sort();
      assert.deepStrictEqual(rootIds, ['mod-civil', 'mod-electrical', 'mod-plumbing']);
    });
  });

  describe('Child node nesting', () => {
    it('Civil Engineering should have 2 children (Masonry, Painting)', () => {
      const tree = buildTree(FLAT_MODULES);
      const civil = tree.find((n) => n.id === 'mod-civil')!;
      assert.strictEqual(civil.children.length, 2);
    });

    it('Masonry child should carry correct metadata', () => {
      const tree = buildTree(FLAT_MODULES);
      const civil = tree.find((n) => n.id === 'mod-civil')!;
      const masonry = civil.children.find((c) => c.id === 'mod-masonry');
      assert.ok(masonry, 'Masonry should be a child of Civil');
      assert.strictEqual(masonry!.areaCode, 'CIV-MAS');
      assert.strictEqual(masonry!.parentId, 'mod-civil');
    });

    it('Electrical should have 2 children (Wiring, Fixtures)', () => {
      const tree = buildTree(FLAT_MODULES);
      const elec = tree.find((n) => n.id === 'mod-electrical')!;
      assert.strictEqual(elec.children.length, 2);
    });

    it('Plumbing should have 0 children when none are provided', () => {
      const tree = buildTree(FLAT_MODULES);
      const plumbing = tree.find((n) => n.id === 'mod-plumbing')!;
      assert.strictEqual(plumbing.children.length, 0);
    });

    it('leaf nodes should have empty children arrays', () => {
      const tree = buildTree(FLAT_MODULES);
      const civil = tree.find((n) => n.id === 'mod-civil')!;
      for (const child of civil.children) {
        assert.deepStrictEqual(child.children, []);
      }
    });
  });

  describe('Edge cases', () => {
    it('should return empty array for empty input', () => {
      const tree = buildTree([]);
      assert.deepStrictEqual(tree, []);
    });

    it('should treat an orphan node (unknown parentId) as a root', () => {
      const withOrphan: ModuleFlat[] = [
        { id: 'mod-a', name: 'Module A', parentId: null, areaCode: 'A' },
        { id: 'mod-orphan', name: 'Orphan', parentId: 'mod-nonexistent', areaCode: 'ORF' },
      ];
      const tree = buildTree(withOrphan);
      assert.strictEqual(tree.length, 2, 'Orphan should be promoted to root');
    });

    it('should handle a single root node with no children', () => {
      const single: ModuleFlat[] = [
        { id: 'mod-solo', name: 'Solo', parentId: null, areaCode: 'SOLO' },
      ];
      const tree = buildTree(single);
      assert.strictEqual(tree.length, 1);
      assert.deepStrictEqual(tree[0].children, []);
    });

    it('should support 3-level deep nesting', () => {
      const deep: ModuleFlat[] = [
        { id: 'root', name: 'Root', parentId: null, areaCode: 'ROOT' },
        { id: 'child', name: 'Child', parentId: 'root', areaCode: 'CHD' },
        { id: 'grandchild', name: 'Grandchild', parentId: 'child', areaCode: 'GCH' },
      ];
      const tree = buildTree(deep);
      assert.strictEqual(tree.length, 1);
      assert.strictEqual(tree[0].children.length, 1);
      assert.strictEqual(tree[0].children[0].children.length, 1);
      assert.strictEqual(tree[0].children[0].children[0].id, 'grandchild');
    });
  });
});
