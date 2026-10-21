import { NextRequest, NextResponse } from 'next/server';
import { getActorId } from '@/lib/identity';
import { findUser } from '@/lib/users';

/**
 * GET /api/me
 * Returns the currently active actor (from x-user-id header or dev cookie)
 * and their user record. All authenticated users have full access across the module.
 */
export async function GET(request: NextRequest) {
  const actorId = getActorId(request);
  const user = findUser(actorId) ?? {
    id: actorId,
    name: actorId,
    email: `${actorId}@iitgn.ac.in`,
    title: 'Campus Member',
  };

  const response = NextResponse.json({
    actorId,
    user,
  });

  // Ensure client browser cookie is synchronized with valid actorId
  response.cookies.set('sr-acting-user', actorId, {
    path: '/',
    maxAge: 86400 * 7,
    sameSite: 'lax',
  });

  return response;
}

