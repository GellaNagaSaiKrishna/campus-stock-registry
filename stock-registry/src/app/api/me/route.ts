import { NextRequest, NextResponse } from 'next/server';
import { getActorId } from '@/lib/identity';
import { findUser, isSuperAdmin } from '@/lib/users';
import { loadServerRbac } from '@/lib/rbac-server';
import { getEffectiveAccess } from '@/lib/rbac';
import type { Privilege } from '@/lib/types';

/**
 * GET /api/me
 * Returns the currently active actor (from x-user-id header or dev cookie),
 * their user record, super_admin status, and effective access per department.
 */
export async function GET(request: NextRequest) {
  const actorId = getActorId(request);
  const user = findUser(actorId) ?? {
    id: actorId,
    name: actorId,
    email: `${actorId}@iitgn.ac.in`,
    role: 'staff' as const,
    title: 'Campus Member',
  };

  const superAdmin = isSuperAdmin(actorId);
  const { departments, grants, parentMap } = await loadServerRbac(actorId);

  // Calculate effective privilege per department
  const effective: Record<string, { privilege: Privilege; inherited: boolean; sourceModuleId: string } | null> = {};
  for (const dept of departments) {
    if (superAdmin) {
      effective[dept.id] = { privilege: 'ASSIGN', inherited: false, sourceModuleId: dept.id };
    } else {
      const access = getEffectiveAccess(actorId, dept.id, grants, parentMap);
      effective[dept.id] = access
        ? {
            privilege: access.privilege,
            inherited: access.inherited,
            sourceModuleId: access.sourceModuleId,
          }
        : null;
    }
  }

  const response = NextResponse.json({
    actorId,
    user,
    isSuperAdmin: superAdmin,
    effective,
  });

  // Ensure client browser cookie is synchronized with valid actorId
  response.cookies.set('sr-acting-user', actorId, {
    path: '/',
    maxAge: 86400 * 7,
    sameSite: 'lax',
  });

  return response;
}

