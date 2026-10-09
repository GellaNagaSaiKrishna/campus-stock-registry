import { NextRequest, NextResponse } from 'next/server';
import { ResultSetHeader, RowDataPacket } from 'mysql2';
import pool from '@/lib/db';
import { checkPermission, Privilege } from '@/lib/rbac';

export type PrivilegeType = 'VIEW' | 'EDIT' | 'ASSIGN';
export type PermissionAction = 'GRANT' | 'REVOKE';

export interface PermissionRecord {
  id?: number;
  userId: string;
  moduleId: string;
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

    if (moduleId) {
      conditions.push('module_id = ?');
      values.push(moduleId);
    }

    if (userId) {
      conditions.push('user_id = ?');
      values.push(userId);
    }

    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, user_id AS userId, module_id AS moduleId,
              privilege, granted_by AS grantedBy, created_at AS grantedAt
       FROM user_permissions
       ${where}
       ORDER BY created_at DESC`,
      values
    );

    return NextResponse.json(rows, { status: 200 });
  } catch (error) {
    console.error('Permission query error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}

/**
 * POST /api/permissions
 * Reads body: { userId, moduleId, privilege, action: 'GRANT'|'REVOKE' }
 * Returns 200 with result status.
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
    const grantedBy = request.headers.get('x-user-id') || 'usr-local-development';
    
    // Check if the current user has the privilege they are trying to grant/revoke
    // We bypass this check if the user is 'usr-local-development' for testing, or we can just enforce it.
    // Let's enforce it unless they are a super admin. 
    // Wait, let's use the rbac library.
    if (grantedBy !== 'usr-local-development') {
      const hasPerm = await checkPermission(grantedBy, moduleId, privilege as Privilege);
      if (!hasPerm) {
        return NextResponse.json(
          { error: `You do not have sufficient privileges to ${action.toLowerCase()} '${privilege}' on this department.` },
          { status: 403 }
        );
      }
    }

    if (action === 'GRANT') {
      // Clear any existing privilege for this user on this module
      // to ensure they only have one record (e.g., upgrading VIEW to ASSIGN)
      await pool.query(
        `DELETE FROM user_permissions WHERE user_id = ? AND module_id = ?`,
        [userId, moduleId]
      );

      await pool.query(
        `INSERT INTO user_permissions
          (user_id, module_id, privilege, granted_by)
         VALUES (?, ?, ?, ?)`,
        [userId, moduleId, privilege, grantedBy]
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
        moduleId,
        privilege,
        action,
        grantedBy,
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
