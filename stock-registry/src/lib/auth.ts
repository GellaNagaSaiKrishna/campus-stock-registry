/**
 * SuperApp User representation for the Stock Registry module.
 *
 * Authentication is managed centrally by the Campus Infrastructure Management
 * SuperApp. This module only consumes the validated user identity.
 */
export type User = {
  id: string;
  email: string;
  name: string;
  role: string;
};

/**
 * Retrieve the current authenticated user session.
 *
 * Currently returns a mock user for local development and testing.
 *
 * TODO: SuperApp Session Integration:
 * 1. Read session token / cookie from incoming request headers using `cookies()` or `headers()` from `next/headers`.
 * 2. Validate token signature against SuperApp central auth public key or shared secret (`SUPERAPP_AUTH_SECRET`).
 * 3. Or query SuperApp auth gateway endpoint (e.g., `NEXT_PUBLIC_SUPERAPP_URL/api/auth/session`) to verify session validity.
 * 4. Map the decoded claims (sub, email, name, role) to the `User` object.
 * 5. Return `null` if the session is absent, expired, or invalid.
 */
export async function getCurrentUser(): Promise<User | null> {
  // Mock user for development and testing
  return {
    id: 'user-001',
    email: 'anvit@iitgn.ac.in',
    name: 'Anvit Aggarwal',
    role: 'editor',
  };
}
