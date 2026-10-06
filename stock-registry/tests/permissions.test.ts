import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';

interface PermissionMutation {
  userId?: string;
  moduleId?: string;
  privilege?: string;
  action?: string;
}

function validatePermissionPayload(body: PermissionMutation): { valid: boolean; error?: string } {
  if (!body.userId || !body.moduleId || !body.privilege || !body.action) {
    return { valid: false, error: 'userId, moduleId, privilege, and action are required fields.' };
  }

  if (body.action !== 'GRANT' && body.action !== 'REVOKE') {
    return { valid: false, error: "action must be either 'GRANT' or 'REVOKE'." };
  }

  const validPrivileges = ['VIEW', 'EDIT', 'ASSIGN'];
  if (!validPrivileges.includes(body.privilege)) {
    return { valid: false, error: "privilege must be one of 'VIEW', 'EDIT', or 'ASSIGN'." };
  }

  return { valid: true };
}

describe('Permissions API & Delegation Validation (permissions)', () => {
  it('should accept valid GRANT request payload', () => {
    const payload: PermissionMutation = {
      userId: 'usr-storekeeper-01',
      moduleId: 'mod-civil',
      privilege: 'EDIT',
      action: 'GRANT',
    };
    const res = validatePermissionPayload(payload);
    assert.strictEqual(res.valid, true);
  });

  it('should accept valid REVOKE request payload', () => {
    const payload: PermissionMutation = {
      userId: 'usr-storekeeper-01',
      moduleId: 'mod-civil',
      privilege: 'EDIT',
      action: 'REVOKE',
    };
    const res = validatePermissionPayload(payload);
    assert.strictEqual(res.valid, true);
  });

  it('should reject request missing mandatory fields', () => {
    const incompletePayload: PermissionMutation = {
      userId: 'usr-storekeeper-01',
      privilege: 'EDIT',
      action: 'GRANT',
    };
    const res = validatePermissionPayload(incompletePayload);
    assert.strictEqual(res.valid, false);
    assert.ok(res.error?.includes('required fields'));
  });

  it('should reject invalid action verb (e.g. UPDATE or DELETE)', () => {
    const invalidAction: PermissionMutation = {
      userId: 'usr-001',
      moduleId: 'mod-civil',
      privilege: 'VIEW',
      action: 'UPDATE',
    };
    const res = validatePermissionPayload(invalidAction);
    assert.strictEqual(res.valid, false);
    assert.ok(res.error?.includes("action must be either 'GRANT' or 'REVOKE'"));
  });

  it('should reject invalid privilege type (e.g. SUPERUSER or ADMIN)', () => {
    const invalidPrivilege: PermissionMutation = {
      userId: 'usr-001',
      moduleId: 'mod-civil',
      privilege: 'SUPERUSER',
      action: 'GRANT',
    };
    const res = validatePermissionPayload(invalidPrivilege);
    assert.strictEqual(res.valid, false);
    assert.ok(res.error?.includes("privilege must be one of 'VIEW', 'EDIT', or 'ASSIGN'"));
  });
});
