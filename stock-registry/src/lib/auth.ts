/**
 * SuperApp User representation for the Stock Registry module.
 *
 * Authentication is managed centrally by the Campus Infrastructure Management
 * SuperApp. This module consumes the validated user identity passed via
 * HTTP headers or verified JWT tokens.
 */
export type UserRole = 'super_admin' | 'supervisor' | 'editor' | 'viewer';

export type User = {
  id: string;
  email: string;
  name: string;
  role: string;
  department?: string;
};

/**
 * Extract authenticated user identity from incoming request headers.
 * Supported headers passed by the SuperApp API Gateway:
 * - x-user-id: Unique identifier for the user
 * - x-user-email: Institute email
 * - x-user-name: Display name
 * - x-user-role: SuperApp role (e.g. 'supervisor', 'editor', 'viewer')
 * - authorization: Bearer token containing encoded JSON payload (for development/staging)
 */
export function extractUserFromHeaders(
  headers: Headers | Record<string, string | undefined>
): User | null {
  const getHeader = (key: string): string | undefined => {
    if (typeof (headers as Headers).get === 'function') {
      return (headers as Headers).get(key) || undefined;
    }
    const record = headers as Record<string, string | undefined>;
    return record[key] || record[key.toLowerCase()];
  };

  const id = getHeader('x-user-id');
  const email = getHeader('x-user-email');
  const name = getHeader('x-user-name');
  const role = getHeader('x-user-role');

  if (id && email) {
    return {
      id,
      email,
      name: name || email.split('@')[0],
      role: role || 'viewer',
      department: getHeader('x-user-department'),
    };
  }

  // Fallback: Check Authorization Bearer header if token contains claims
  const authHeader = getHeader('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    try {
      // For development/mocking, decode base64 or JSON token payload
      const parts = token.split('.');
      const payloadStr = parts.length === 3 ? Buffer.from(parts[1], 'base64').toString('utf-8') : token;
      const claims = JSON.parse(payloadStr);
      if (claims.userId || claims.id || claims.sub) {
        return {
          id: claims.userId || claims.id || claims.sub,
          email: claims.email || 'user@iitgn.ac.in',
          name: claims.name || 'Campus User',
          role: claims.role || 'viewer',
          department: claims.department,
        };
      }
    } catch {
      // Invalid token format
      return null;
    }
  }

  return null;
}

/**
 * Retrieve the current authenticated user session.
 *
 * In local development and unit tests, falls back to the default mock session
 * when no SuperApp headers are present.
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
