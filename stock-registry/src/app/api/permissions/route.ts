import { NextRequest, NextResponse } from 'next/server';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import pool from '@/lib/db';
import { getActorId } from '@/lib/identity';
import { loadServerRbac, canGrant, canRevoke } from '@/lib/rbac-server';
import { findUser, userDisplayName } from '@/lib/users';

export type PrivilegeType = 'VIEW' | 'EDIT' | 'ASSIGN';
export type PermissionAction = 'GRANT' | 'REVOKE';

export interface PermissionRecord {
  id?: number;
  userId: string;
  userName?: string;
  moduleId: string;
  moduleName?: string;
  privilege: PrivilegeType;
  grantedBy: string;
  grantedAt?: string;
}

export interface PermissionMutationBody {
  userId: string;
  moduleId: string;
  privilege: PrivilegeType;
  action: PermissionAction;
}

/**
 * GET /api/permissions
 * Returns explicit permission grants, optionally filtered by userId or moduleId.
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const moduleId = searchParams.get('moduleId');
    const userId = searchParams.get('userId');
    const conditions: string[] = [];
    const values: string[] = [];

    const actorId = getActorId(request);
    const { isSuperAdmin: checkSuperAdmin } = await import('@/lib/users');
    const { getEffectiveAccess } = await import('@/lib/rbac');

    if (!checkSuperAdmin(actorId)) {
      const { departments, grants, parentMap } = await loadServerRbac(actorId);
      const accessibleDeptIds = departments
        .filter((d) => getEffectiveAccess(actorId, d.id, grants, parentMap) !== null)
        .map((d) => d.id);

      if (accessibleDeptIds.length === 0) {
        return NextResponse.json([], { status: 200 });
      }

      if (moduleId && !accessibleDeptIds.includes(moduleId)) {
        return NextResponse.json([], { status: 200 });
      }

      conditions.push(`up.module_id IN (${accessibleDeptIds.map(() => '?').join(',')})`);
      values.push(...accessibleDeptIds);
    }

    if (moduleId && checkSuperAdmin(actorId)) {
      conditions.push('up.module_id = ?');
      values.push(moduleId);
    }

    if (userId) {
      conditions.push('up.user_id = ?');
      values.push(userId);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT up.id, up.user_id AS userId, up.module_id AS moduleId,
              m.name AS moduleName,
              up.privilege, up.granted_by AS grantedBy, up.created_at AS grantedAt
       FROM user_permissions up
       LEFT JOIN modules m ON m.id = up.module_id
       ${where}
       ORDER BY up.created_at DESC`,
      values
    );

    const enriched = (rows as any[]).map((r) => ({
      id: r.id,
      userId: r.userId,
      userName: userDisplayName(r.userId),
      moduleId: r.moduleId,
      moduleName: r.moduleName || r.moduleId,
      privilege: r.privilege,
      grantedBy: userDisplayName(r.grantedBy),
      grantedAt: r.grantedAt,
    }));

    return NextResponse.json(enriched, { status: 200 });
  } catch (error) {
    console.error('Permission query error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}

/**
 * POST /api/permissions
 * Reads body: { userId, moduleId, privilege, action: 'GRANT'|'REVOKE' }
 * Checks caller authorization:
 * - A user can only grant permissions up to or below their own level.
 * - Non-super-admins require ASSIGN on the target department or an ancestor.
 * - Cannot modify users who outrank the actor on that department.
 * - Non-super-admins cannot self-modify or modify super-admins.
 */
export async function POST(request: NextRequest) {
  let body: Partial<PermissionMutationBody>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }

  const { userId, moduleId, privilege, action } = body;

  if (!userId || !moduleId || !privilege || !action) {
    return NextResponse.json(
      { error: 'userId, moduleId, privilege, and action are required fields.' },
      { status: 400 }
    );
  }

  if (action !== 'GRANT' && action !== 'REVOKE') {
    return NextResponse.json(
      { error: "action must be either 'GRANT' or 'REVOKE'." },
      { status: 400 }
    );
  }

  const VALID_PRIVILEGES: PrivilegeType[] = ['VIEW', 'EDIT', 'ASSIGN'];
  if (!VALID_PRIVILEGES.includes(privilege as PrivilegeType)) {
    return NextResponse.json(
      { error: "privilege must be one of 'VIEW', 'EDIT', or 'ASSIGN'." },
      { status: 400 }
    );
  }

  try {
    const actorId = getActorId(request);
    const { context } = await loadServerRbac(actorId);

    // Enforce delegation rules
    const decision =
      action === 'GRANT'
        ? canGrant(context, userId, moduleId, privilege as PrivilegeType)
        : canRevoke(context, userId, moduleId, privilege as PrivilegeType);

    if (!decision.allowed) {
      return NextResponse.json(
        {
          error: decision.reason,
          code: decision.code,
        },
        { status: 403 }
      );
    }

    if (action === 'GRANT') {
      // Clean 1-privilege-per-(user, module) model: replace any previous grant for this pair
      await pool.query(
        `DELETE FROM user_permissions WHERE user_id = ? AND module_id = ?`,
        [userId, moduleId]
      );
      await pool.query(
        `INSERT INTO user_permissions (user_id, module_id, privilege, granted_by)
         VALUES (?, ?, ?, ?)`,
        [userId, moduleId, privilege, actorId]
      );
    } else {
      await pool.query<ResultSetHeader>(
        `DELETE FROM user_permissions
         WHERE user_id = ? AND module_id = ? AND privilege = ?`,
        [userId, moduleId, privilege]
      );
    }

    return NextResponse.json({
      success: true,
      message: `Permission '${privilege}' successfully ${
        action === 'GRANT' ? 'granted to' : 'revoked from'
      } user '${userId}' for module '${moduleId}'.`,
      data: {
        userId,
        userName: userDisplayName(userId),
        moduleId,
        privilege,
        action,
        grantedBy: actorId,
        timestamp: new Date().toISOString(),
      },
    }, { status: 200 });
  } catch (error: any) {
    if (error.code === 'ER_NO_REFERENCED_ROW_2') {
      return NextResponse.json({ error: 'Module not found' }, { status: 404 });
    }
    console.error('Permission mutation error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
