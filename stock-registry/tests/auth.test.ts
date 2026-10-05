import test, { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { extractUserFromHeaders, getCurrentUser } from '../src/lib/auth.ts';

describe('SuperApp Identity & Session Consumer (auth.ts)', () => {
  it('should extract user profile when valid SuperApp headers are present', () => {
    const headers = {
      'x-user-id': 'usr-campus-101',
      'x-user-email': 'sai.krishna@iitgn.ac.in',
      'x-user-name': 'Sai Krishna',
      'x-user-role': 'supervisor',
      'x-user-department': 'Civil Engineering',
    };

    const user = extractUserFromHeaders(headers);

    assert.ok(user, 'User should not be null');
    assert.strictEqual(user?.id, 'usr-campus-101');
    assert.strictEqual(user?.email, 'sai.krishna@iitgn.ac.in');
    assert.strictEqual(user?.name, 'Sai Krishna');
    assert.strictEqual(user?.role, 'supervisor');
    assert.strictEqual(user?.department, 'Civil Engineering');
  });

  it('should default role to viewer when x-user-role is omitted', () => {
    const headers = {
      'x-user-id': 'usr-student-01',
      'x-user-email': 'student@iitgn.ac.in',
    };

    const user = extractUserFromHeaders(headers);

    assert.ok(user);
    assert.strictEqual(user?.role, 'viewer');
    assert.strictEqual(user?.name, 'student');
  });

  it('should return null when required identity headers (id or email) are missing', () => {
    const incompleteHeaders = {
      'x-user-name': 'Anonymous Student',
    };

    const user = extractUserFromHeaders(incompleteHeaders);
    assert.strictEqual(user, null);
  });

  it('should extract user claims from Authorization Bearer token header', () => {
    const payload = JSON.stringify({
      userId: 'usr-sso-99',
      email: 'sso.admin@iitgn.ac.in',
      name: 'SSO Admin',
      role: 'super_admin',
    });
    const encodedPayload = Buffer.from(payload).toString('base64');
    const mockJwt = `header.${encodedPayload}.signature`;

    const headers = {
      authorization: `Bearer ${mockJwt}`,
    };

    const user = extractUserFromHeaders(headers);

    assert.ok(user);
    assert.strictEqual(user?.id, 'usr-sso-99');
    assert.strictEqual(user?.email, 'sso.admin@iitgn.ac.in');
    assert.strictEqual(user?.role, 'super_admin');
  });

  it('should fallback to development mock user when calling getCurrentUser()', async () => {
    const user = await getCurrentUser();
    assert.ok(user);
    assert.ok(user.id);
    assert.ok(user.email.endsWith('@iitgn.ac.in'));
  });
});
