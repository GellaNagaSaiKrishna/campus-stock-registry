import { NextRequest } from 'next/server';
import { DEFAULT_ACTOR_ID, findUser } from './users';

/**
 * Resolves the authenticated actor ID from:
 * 1. x-user-id HTTP header (when called through SuperApp gateway or client fetch)
 * 2. sr-acting-user dev cookie (for the interactive account switcher)
 * 3. Fallback to DEFAULT_ACTOR_ID
 *
 * Validates that the ID corresponds to a recognized active team member.
 * Unknown or stale user IDs immediately fallback to DEFAULT_ACTOR_ID.
 */
export function getActorId(request?: NextRequest | Request): string {
  if (!request) return DEFAULT_ACTOR_ID;

  // 1. Check x-user-id header
  const headerId = request.headers.get('x-user-id');
  if (headerId && headerId.trim()) {
    const trimmed = headerId.trim();
    if (findUser(trimmed)) {
      return trimmed;
    }
  }

  // 2. Check cookie if available on NextRequest
  if ('cookies' in request && typeof (request as NextRequest).cookies?.get === 'function') {
    const cookie = (request as NextRequest).cookies.get('sr-acting-user')?.value;
    if (cookie && cookie.trim()) {
      const trimmed = cookie.trim();
      if (findUser(trimmed)) {
        return trimmed;
      }
    }
  }

  // 3. Fallback to cookie header string if Request without next cookies API
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    const match = cookieHeader.match(/(?:^|;\s*)sr-acting-user=([^;]+)/);
    if (match) {
      try {
        const parsed = decodeURIComponent(match[1]).trim();
        if (findUser(parsed)) {
          return parsed;
        }
      } catch {
        // Malformed percent-encoding in cookie, ignore and fallback
      }
    }
  }

  return DEFAULT_ACTOR_ID;
}

