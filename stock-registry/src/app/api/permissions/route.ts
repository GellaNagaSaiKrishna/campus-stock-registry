import { NextRequest, NextResponse } from 'next/server';

export type PrivilegeType = 'VIEW' | 'EDIT' | 'ASSIGN';
export type PermissionAction = 'GRANT' | 'REVOKE';

export interface PermissionRecord {
  id?: string;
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
 * 4 mock permission entries reflecting campus departmental delegation
 */
const MOCK_PERMISSIONS: PermissionRecord[] = [
  {
    id: 'perm-001',
    userId: 'usr-supervisor-01',
    moduleId: 'mod-civil',
    privilege: 'ASSIGN',
    grantedBy: 'usr-chief-engineer',
    grantedAt: '2026-01-15T09:00:00Z',
  },
  {
    id: 'perm-002',
    userId: 'usr-storekeeper-01',
    moduleId: 'mod-masonry',
    privilege: 'EDIT',
    grantedBy: 'usr-supervisor-01',
    grantedAt: '2026-01-16T10:30:00Z',
  },
  {
    id: 'perm-003',
    userId: 'usr-electrician-01',
    moduleId: 'mod-electrical',
    privilege: 'EDIT',
    grantedBy: 'usr-supervisor-02',
    grantedAt: '2026-02-01T14:15:00Z',
  },
  {
    id: 'perm-004',
    userId: 'usr-auditor-01',
    moduleId: 'mod-plumbing',
    privilege: 'VIEW',
    grantedBy: 'usr-chief-engineer',
    grantedAt: '2026-02-10T11:00:00Z',
  },
];

/**
 * GET /api/permissions
 * Returns a list of 4 mock permissions entries with userId, moduleId, privilege, grantedBy.
 */
export async function GET(request: NextRequest) {
  // TODO: Real DB Integration (MySQL 8.0 + InnoDB):
  // 1. Authenticate caller and extract requesting user ID.
  // 2. Evaluate caller authorization using MySQL 8.0 Recursive CTE to verify they hold 'ASSIGN'
  //    privilege on the requested moduleId or an ancestor node:
  //    WITH RECURSIVE module_ancestry AS (
  //      SELECT id, parent_id, 0 AS level FROM modules WHERE id = ?
  //      UNION ALL
  //      SELECT m.id, m.parent_id, ma.level + 1
  //      FROM modules m
  //      INNER JOIN module_ancestry ma ON m.id = ma.parent_id
  //    )
  //    SELECT p.* FROM user_permissions p
  //    INNER JOIN module_ancestry ma ON p.module_id = ma.id
  //    WHERE p.user_id = ? AND p.privilege = 'ASSIGN';
  // 3. Query all granted permissions under the module scope:
  //    SELECT id, user_id AS userId, module_id AS moduleId, privilege, granted_by AS grantedBy, created_at AS grantedAt
  //    FROM user_permissions
  //    ORDER BY created_at DESC;

  const { searchParams } = new URL(request.url);
  const moduleId = searchParams.get('moduleId');
  const userId = searchParams.get('userId');

  let results = [...MOCK_PERMISSIONS];

  if (moduleId) {
    results = results.filter((p) => p.moduleId === moduleId);
  }

  if (userId) {
    results = results.filter((p) => p.userId === userId);
  }

  return NextResponse.json(results, { status: 200 });
}

/**
 * POST /api/permissions
 * Reads body: { userId, moduleId, privilege, action: 'GRANT'|'REVOKE' }
 * Returns 200 with result status.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { userId, moduleId, privilege, action } = body as Partial<PermissionMutationBody>;

    // Validate required fields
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

    // TODO: Real DB Integration (MySQL 8.0 + InnoDB):
    // 1. Verify assigner privileges using MySQL 8.0 Recursive CTE:
    //    Ensure calling user holds 'ASSIGN' on moduleId or an ancestor,
    //    and cannot grant a privilege higher than their own scope.
    // 2. Handle 'GRANT':
    //    INSERT INTO user_permissions (user_id, module_id, privilege, granted_by, created_at)
    //    VALUES (?, ?, ?, ?, NOW())
    //    ON DUPLICATE KEY UPDATE granted_by = VALUES(granted_by), created_at = NOW();
    // 3. Handle 'REVOKE':
    //    DELETE FROM user_permissions
    //    WHERE user_id = ? AND module_id = ? AND privilege = ?;
    // 4. Invalidate permission cache or emit permission changed event.

    const responsePayload = {
      success: true,
      message: `Permission '${privilege}' successfully ${
        action === 'GRANT' ? 'granted to' : 'revoked from'
      } user '${userId}' for module '${moduleId}'.`,
      data: {
        userId,
        moduleId,
        privilege,
        action,
        grantedBy: 'usr-current-supervisor', // TODO: From SuperApp session
        timestamp: new Date().toISOString(),
      },
    };

    return NextResponse.json(responsePayload, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }
}
