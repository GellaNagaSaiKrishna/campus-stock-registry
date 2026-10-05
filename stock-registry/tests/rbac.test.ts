import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  hasSufficientPrivilege,
  getAncestorModuleIds,
  getUserPermissions,
  checkPermission,
} from '../src/lib/rbac.ts';
import type { Permission } from '../src/lib/rbac.ts';

describe('RBAC Permission Engine & Hierarchy Resolution (rbac.ts)', () => {
  describe('Privilege Ranking & Sufficiency', () => {
    it('ASSIGN privilege should satisfy ASSIGN, EDIT, and VIEW', () => {
      assert.strictEqual(hasSufficientPrivilege('ASSIGN', 'ASSIGN'), true);
      assert.strictEqual(hasSufficientPrivilege('ASSIGN', 'EDIT'), true);
      assert.strictEqual(hasSufficientPrivilege('ASSIGN', 'VIEW'), true);
    });

    it('EDIT privilege should satisfy EDIT and VIEW, but not ASSIGN', () => {
      assert.strictEqual(hasSufficientPrivilege('EDIT', 'EDIT'), true);
      assert.strictEqual(hasSufficientPrivilege('EDIT', 'VIEW'), true);
      assert.strictEqual(hasSufficientPrivilege('EDIT', 'ASSIGN'), false);
    });

    it('VIEW privilege should satisfy only VIEW', () => {
      assert.strictEqual(hasSufficientPrivilege('VIEW', 'VIEW'), true);
      assert.strictEqual(hasSufficientPrivilege('VIEW', 'EDIT'), false);
      assert.strictEqual(hasSufficientPrivilege('VIEW', 'ASSIGN'), false);
    });
  });

  describe('Hierarchical Ancestor Traversal', () => {
    it('should identify root module when node has no parent', () => {
      const ancestors = getAncestorModuleIds('mod-civil');
      assert.deepStrictEqual(ancestors, ['mod-civil']);
    });

    it('should resolve full branch ancestors from child to root', () => {
      const ancestors = getAncestorModuleIds('mod-masonry');
      assert.deepStrictEqual(ancestors, ['mod-masonry', 'mod-civil']);
    });

    it('should handle multi-tier tree structures without cyclic hanging', () => {
      const customTree = {
        'sub-fitting': 'plb-valves',
        'plb-valves': 'mod-plumbing',
        'mod-plumbing': null,
      };
      const ancestors = getAncestorModuleIds('sub-fitting', customTree);
      assert.deepStrictEqual(ancestors, ['sub-fitting', 'plb-valves', 'mod-plumbing']);
    });
  });

  describe('Permission Cascading & Inheritance Checks', () => {
    const mockStore: Permission[] = [
      { userId: 'usr-supervisor-01', moduleId: 'mod-civil', privilege: 'ASSIGN' },
      { userId: 'usr-mason-01', moduleId: 'mod-masonry', privilege: 'EDIT' },
      { userId: 'usr-visitor-01', moduleId: 'mod-painting', privilege: 'VIEW' },
    ];

    it('should cascade parent ASSIGN privilege to child module', async () => {
      // User has ASSIGN on mod-civil, checking on child mod-masonry
      const perms = await getUserPermissions('usr-supervisor-01', 'mod-masonry', mockStore);
      assert.strictEqual(perms.length, 1);
      assert.strictEqual(perms[0].privilege, 'ASSIGN');

      const canEditChild = await checkPermission(
        'usr-supervisor-01',
        'mod-masonry',
        'EDIT',
        mockStore
      );
      assert.strictEqual(canEditChild, true);
    });

    it('child EDIT privilege should not leak up to parent module', async () => {
      // User has EDIT on mod-masonry only, checking on parent mod-civil
      const perms = await getUserPermissions('usr-mason-01', 'mod-civil', mockStore);
      assert.strictEqual(perms.length, 0);

      const canViewParent = await checkPermission(
        'usr-mason-01',
        'mod-civil',
        'VIEW',
        mockStore
      );
      assert.strictEqual(canViewParent, false);
    });

    it('user with only VIEW privilege should be denied EDIT operations', async () => {
      const canEdit = await checkPermission(
        'usr-visitor-01',
        'mod-painting',
        'EDIT',
        mockStore
      );
      assert.strictEqual(canEdit, false);

      const canView = await checkPermission(
        'usr-visitor-01',
        'mod-painting',
        'VIEW',
        mockStore
      );
      assert.strictEqual(canView, true);
    });

    it('unauthorized user with no privileges should be denied all access', async () => {
      const canAccess = await checkPermission(
        'usr-unknown-99',
        'mod-masonry',
        'VIEW',
        mockStore
      );
      assert.strictEqual(canAccess, false);
    });
  });
});
