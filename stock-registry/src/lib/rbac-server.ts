import pool from '@/lib/db';
import { RowDataPacket } from 'mysql2';
import {
  canGrant,
  canRevoke,
  getEffectiveAccess,
  maxGrantablePrivilege,
  type DelegationContext,
  type DelegationDecision,
  type Permission,
  type Privilege,
} from './rbac';
import { isSuperAdmin } from './users';
import { buildParentMap } from './departments';
import type { Department } from './types';

export interface ServerRbacState {
  context: DelegationContext;
  departments: Department[];
  grants: Permission[];
  parentMap: Record<string, string | null>;
}

/**
 * Loads current departments and permission grants from MySQL and constructs
 * a DelegationContext for the given actor.
 */
export async function loadServerRbac(actorId: string): Promise<ServerRbacState> {
  const [modules] = await pool.query<RowDataPacket[]>(
    `SELECT id, name, parent_id AS parentId, area_code AS areaCode, description
     FROM modules`
  );

  const departments: Department[] = (modules as any[]).map((m) => ({
    id: m.id,
    name: m.name,
    parentId: m.parentId ?? null,
    areaCode: m.areaCode,
    description: m.description,
  }));

  const parentMap = buildParentMap(departments);

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT user_id AS userId, module_id AS moduleId, privilege
     FROM user_permissions`
  );

  const grants: Permission[] = (rows as any[]).map((r) => ({
    userId: r.userId,
    moduleId: r.moduleId,
    privilege: r.privilege as Privilege,
  }));

  const actorIsSuperAdmin = isSuperAdmin(actorId);

  const context: DelegationContext = {
    actorId,
    actorIsSuperAdmin,
    isSuperAdmin,
    grants,
    parentMap,
  };

  return {
    context,
    departments,
    grants,
    parentMap,
  };
}

export { canGrant, canRevoke, getEffectiveAccess, maxGrantablePrivilege };
