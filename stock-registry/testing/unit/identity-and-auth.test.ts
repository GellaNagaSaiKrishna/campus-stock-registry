/**
 * Unit tests — who is acting?
 *  - src/lib/users.ts     directory of team members
 *  - src/lib/identity.ts  actor resolution: x-user-id header > cookie > default
 *  - src/lib/auth.ts      SuperApp identity headers / bearer claims
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { DIRECTORY_USERS, DEFAULT_ACTOR_ID, findUser, userDisplayName, userInitials } from '../../src/lib/users';
import { getActorId } from '../../src/lib/identity';
import { extractUserFromHeaders, getCurrentUser } from '../../src/lib/auth';

describe('users directory', () => {
  it('user ids and emails are unique and institutional', () => {
    assert.equal(new Set(DIRECTORY_USERS.map((u) => u.id)).size, DIRECTORY_USERS.length);
    assert.equal(new Set(DIRECTORY_USERS.map((u) => u.email)).size, DIRECTORY_USERS.length);
    for (const u of DIRECTORY_USERS) assert.match(u.email, /@iitgn\.ac\.in$/);
  });

  it('the default actor exists in the directory', () => assert.ok(findUser(DEFAULT_ACTOR_ID)));

  it('findUser is exact-match only', () => {
    assert.equal(findUser('usr-sai')?.name, 'GN Sai Krishna');
    assert.equal(findUser('USR-SAI'), undefined);
    assert.equal(findUser(''), undefined);
  });

  it('userDisplayName maps ids to names and passes unknown values through', () => {
    assert.equal(userDisplayName('usr-anvit'), 'Anvit Agarwal');
    assert.equal(userDisplayName('Campus Staff'), 'Campus Staff');
  });

  it('userInitials uses first and last name', () => {
    assert.equal(userInitials('usr-sai'), 'GK');
    assert.equal(userInitials('Eshaan Jaiswal'), 'EJ');
    assert.equal(userInitials('  ada   lovelace  '), 'AL');
  });

  it('userInitials of a single word uses its first two letters', () => {
    assert.equal(userInitials('storekeeper'), 'ST');
    assert.equal(userInitials('x'), 'X');
  });
});

describe('getActorId — precedence: header, then cookie, then default', () => {
  const request = (headers: Record<string, string> = {}) => new NextRequest('http://localhost/api/me', { headers });

  it('no request -> default actor', () => assert.equal(getActorId(), DEFAULT_ACTOR_ID));
  it('no identity at all -> default actor', () => assert.equal(getActorId(request()), DEFAULT_ACTOR_ID));
  it('known x-user-id header wins', () => assert.equal(getActorId(request({ 'x-user-id': 'usr-eshaan' })), 'usr-eshaan'));
  it('header value is trimmed', () => assert.equal(getActorId(request({ 'x-user-id': '  usr-sai ' })), 'usr-sai'));

  it('unknown header falls through to the cookie', () => {
    assert.equal(getActorId(request({ 'x-user-id': 'usr-intruder', cookie: 'sr-acting-user=usr-anvit' })), 'usr-anvit');
  });

  it('header beats cookie when both are valid', () => {
    assert.equal(getActorId(request({ 'x-user-id': 'usr-sai', cookie: 'sr-acting-user=usr-anvit' })), 'usr-sai');
  });

  it('reads the cookie among other cookies', () => {
    assert.equal(getActorId(request({ cookie: 'theme=dark; sr-acting-user=usr-eshaan; x=1' })), 'usr-eshaan');
  });

  it('plain Request (no cookies API) parses the raw cookie header, URL-decoded', () => {
    const plain = new Request('http://localhost/', { headers: { cookie: 'a=b; sr-acting-user=usr%2Dsai' } });
    assert.equal(getActorId(plain), 'usr-sai');
  });

  it('unknown cookie value -> default actor (stale session)', () => {
    assert.equal(getActorId(request({ cookie: 'sr-acting-user=usr-left-the-team' })), DEFAULT_ACTOR_ID);
  });
});

describe('extractUserFromHeaders — SuperApp gateway identity', () => {
  it('reads all identity headers from a Headers object', () => {
    const user = extractUserFromHeaders(
      new Headers({
        'x-user-id': 'u1',
        'x-user-email': 'a.b@iitgn.ac.in',
        'x-user-name': 'A B',
        'x-user-role': 'supervisor',
        'x-user-department': 'Civil',
      })
    );
    assert.deepEqual(user, { id: 'u1', email: 'a.b@iitgn.ac.in', name: 'A B', role: 'supervisor', department: 'Civil' });
  });

  it('defaults name to the email local part and role to viewer', () => {
    const user = extractUserFromHeaders({ 'x-user-id': 'u2', 'x-user-email': 'store.keeper@iitgn.ac.in' });
    assert.equal(user?.name, 'store.keeper');
    assert.equal(user?.role, 'viewer');
  });

  it('id without email is not an identity', () => {
    assert.equal(extractUserFromHeaders({ 'x-user-id': 'u3' }), null);
  });

  it('decodes the payload segment of a JWT-shaped bearer token', () => {
    const payload = Buffer.from(JSON.stringify({ sub: 'sso-7', email: 'x@iitgn.ac.in', role: 'editor' })).toString('base64');
    const user = extractUserFromHeaders({ authorization: `Bearer hdr.${payload}.sig` });
    assert.equal(user?.id, 'sso-7');
    assert.equal(user?.role, 'editor');
    assert.equal(user?.name, 'Campus User');
  });

  it('accepts a raw JSON bearer token in development', () => {
    const user = extractUserFromHeaders({ authorization: 'Bearer {"id":"dev-1"}' });
    assert.deepEqual(user, { id: 'dev-1', email: 'user@iitgn.ac.in', name: 'Campus User', role: 'viewer', department: undefined });
  });

  it('rejects a malformed token', () => {
    assert.equal(extractUserFromHeaders({ authorization: 'Bearer not-json' }), null);
  });

  it('rejects claims without any id', () => {
    assert.equal(extractUserFromHeaders({ authorization: 'Bearer {"email":"x@iitgn.ac.in"}' }), null);
  });

  it('ignores non-Bearer schemes', () => {
    assert.equal(extractUserFromHeaders({ authorization: 'Basic dXNlcjpwYXNz' }), null);
  });

  it('getCurrentUser returns the development session', async () => {
    const user = await getCurrentUser();
    assert.ok(user && user.id && user.email.endsWith('@iitgn.ac.in'));
  });
});
