import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';

interface ModuleItem {
  id: string;
  name: string;
  parentId: string | null;
  areaCode: string;
}

const SEED_MODULES: ModuleItem[] = [
  { id: 'mod-civil', name: 'Civil Engineering & Infrastructure', parentId: null, areaCode: 'CIV' },
  { id: 'mod-masonry', name: 'Masonry & Concrete Works', parentId: 'mod-civil', areaCode: 'CIV-MAS' },
  { id: 'mod-painting', name: 'Painting & Surface Finishing', parentId: 'mod-civil', areaCode: 'CIV-PNT' },
  { id: 'mod-electrical', name: 'Electrical Systems & Maintenance', parentId: null, areaCode: 'ELE' },
  { id: 'mod-wiring', name: 'Wiring & Power Distribution', parentId: 'mod-electrical', areaCode: 'ELE-WIR' },
  { id: 'mod-fixtures', name: 'Lighting & Fixtures', parentId: 'mod-electrical', areaCode: 'ELE-FIX' },
  { id: 'mod-plumbing', name: 'Plumbing & Water Sanitation', parentId: null, areaCode: 'PLB' },
];

describe('Campus Module Hierarchy Tree (modules)', () => {
  it('should have distinct root modules with null parentId', () => {
    const roots = SEED_MODULES.filter((m) => m.parentId === null);
    assert.strictEqual(roots.length, 3);
    const rootIds = roots.map((r) => r.id);
    assert.ok(rootIds.includes('mod-civil'));
    assert.ok(rootIds.includes('mod-electrical'));
    assert.ok(rootIds.includes('mod-plumbing'));
  });

  it('all child modules must reference an existing parent module id', () => {
    const allIds = new Set(SEED_MODULES.map((m) => m.id));
    const children = SEED_MODULES.filter((m) => m.parentId !== null);

    for (const child of children) {
      assert.ok(
        child.parentId && allIds.has(child.parentId),
        `Parent ${child.parentId} not found for child ${child.id}`
      );
    }
  });

  it('all module IDs must be unique', () => {
    const ids = SEED_MODULES.map((m) => m.id);
    const uniqueIds = new Set(ids);
    assert.strictEqual(ids.length, uniqueIds.size);
  });

  it('area codes should follow standard departmental acronym format', () => {
    const codeRegex = /^[A-Z]{3}(-[A-Z]{3})?$/;
    for (const mod of SEED_MODULES) {
      assert.match(
        mod.areaCode,
        codeRegex,
        `Invalid area code format for module ${mod.id}: ${mod.areaCode}`
      );
    }
  });
});
