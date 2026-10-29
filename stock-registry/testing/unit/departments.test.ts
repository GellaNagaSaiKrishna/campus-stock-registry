/**
 * Unit tests — Department / module hierarchy helpers (src/lib/departments.ts)
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDepartmentTree,
  flattenDepartmentTree,
  buildParentMap,
  getAncestorIds,
  getDescendantIds,
  departmentPath,
} from '../../src/lib/departments';
import type { Department } from '../../src/lib/types';

// Mirrors the hierarchy in database/seeds.sql
const DEPARTMENTS: Department[] = [
  { id: 'mod-civil', name: 'Civil Engineering', parentId: null },
  { id: 'mod-masonry', name: 'Masonry', parentId: 'mod-civil' },
  { id: 'mod-painting', name: 'Painting', parentId: 'mod-civil' },
  { id: 'mod-electrical', name: 'Electrical', parentId: null },
  { id: 'mod-wiring', name: 'Wiring', parentId: 'mod-electrical' },
  { id: 'mod-wiring-hv', name: 'High Voltage', parentId: 'mod-wiring' },
];

describe('buildDepartmentTree', () => {
  const tree = buildDepartmentTree(DEPARTMENTS);

  it('roots are departments without a parent', () => {
    assert.deepEqual(tree.map((n) => n.id), ['mod-civil', 'mod-electrical']);
  });

  it('nests children under their parents, preserving input order', () => {
    assert.deepEqual(tree[0].children.map((n) => n.id), ['mod-masonry', 'mod-painting']);
    assert.equal(tree[1].children[0].children[0].id, 'mod-wiring-hv');
  });

  it('treats a department whose parent is missing as a root (orphan)', () => {
    const roots = buildDepartmentTree([{ id: 'x', name: 'X', parentId: 'gone' }]);
    assert.deepEqual(roots.map((n) => n.id), ['x']);
  });

  it('does not mutate the input objects', () => {
    const input = structuredClone(DEPARTMENTS);
    buildDepartmentTree(input);
    assert.deepEqual(input, DEPARTMENTS);
  });

  it('empty input gives an empty forest', () => assert.deepEqual(buildDepartmentTree([]), []));
});

describe('flattenDepartmentTree', () => {
  it('produces depth-first order with indentation depth', () => {
    const flat = flattenDepartmentTree(buildDepartmentTree(DEPARTMENTS));
    assert.deepEqual(
      flat.map((d) => `${d.depth}:${d.id}`),
      ['0:mod-civil', '1:mod-masonry', '1:mod-painting', '0:mod-electrical', '1:mod-wiring', '2:mod-wiring-hv']
    );
  });
});

describe('ancestors and descendants', () => {
  const parentMap = buildParentMap(DEPARTMENTS);

  it('buildParentMap maps every id to its parent or null', () => {
    assert.equal(parentMap['mod-wiring-hv'], 'mod-wiring');
    assert.equal(parentMap['mod-civil'], null);
    assert.equal(Object.keys(parentMap).length, DEPARTMENTS.length);
  });

  it('getAncestorIds walks from immediate parent up to the root', () => {
    assert.deepEqual(getAncestorIds('mod-wiring-hv', parentMap), ['mod-wiring', 'mod-electrical']);
    assert.deepEqual(getAncestorIds('mod-civil', parentMap), []);
    assert.deepEqual(getAncestorIds('unknown', parentMap), []);
  });

  it('getAncestorIds terminates on a corrupt cyclic hierarchy', () => {
    assert.deepEqual(getAncestorIds('a', { a: 'b', b: 'a' }), ['b', 'a']);
  });

  it('getDescendantIds includes the department itself and every level below it', () => {
    assert.deepEqual([...getDescendantIds('mod-electrical', DEPARTMENTS)].sort(), [
      'mod-electrical',
      'mod-wiring',
      'mod-wiring-hv',
    ]);
    assert.deepEqual([...getDescendantIds('mod-masonry', DEPARTMENTS)], ['mod-masonry']);
  });

  it('getDescendantIds terminates on a cycle', () => {
    const cyclic: Department[] = [
      { id: 'a', name: 'A', parentId: 'b' },
      { id: 'b', name: 'B', parentId: 'a' },
    ];
    assert.deepEqual([...getDescendantIds('a', cyclic)].sort(), ['a', 'b']);
  });
});

describe('departmentPath', () => {
  it('formats a readable breadcrumb from an array', () => {
    assert.equal(departmentPath('mod-wiring-hv', DEPARTMENTS), 'Electrical > Wiring > High Voltage');
  });

  it('accepts a Map of departments', () => {
    const map = new Map(DEPARTMENTS.map((d) => [d.id, d]));
    assert.equal(departmentPath('mod-masonry', map), 'Civil Engineering > Masonry');
  });

  it('accepts a parent map (ids are used as names)', () => {
    assert.equal(departmentPath('mod-wiring', buildParentMap(DEPARTMENTS)), 'mod-electrical > mod-wiring');
  });

  it('falls back to the raw id for an unknown department', () => {
    assert.equal(departmentPath('mod-unknown', DEPARTMENTS), 'mod-unknown');
  });
});
