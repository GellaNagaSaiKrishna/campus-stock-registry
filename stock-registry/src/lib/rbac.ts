/**
 * RBAC (Role-Based Access Control) Permission Engine
 *
 * In the Campus Infrastructure Management System, resources and modules are
 * organized hierarchically (e.g., Campus -> Infrastructure Division ->
 * Department -> Stock Registry / Sub-inventory).
 *
 * Permission Inheritance Logic via Recursive traversal:
 * 1. Tree Hierarchy: Each department has a foreign key `parent_id` referencing its parent department.
 * 2. Upward Traversal: When checking permissions on a specific department (the target node),
 *    the hierarchy walks up the tree from leaf/child to root until `parent_id` is NULL.
 * 3. Privilege Inheritance: Permissions granted to a user at any ancestor level cascade
 *    down to all descendant departments.
 * 4. Aggregation: The query joins the collected ancestor set with user permissions
 *    to yield the effective permissions applicable to the target department.
 */

export type Privilege = 'VIEW' | 'EDIT' | 'ASSIGN';

export type Permission = {
  userId: string;
  moduleId: string;
  privilege: Privilege;
};

/**
 * Numeric weight hierarchy for privileges:
 * ASSIGN (3) > EDIT (2) > VIEW (1)
 */
export const PRIVILEGE_WEIGHTS: Record<Privilege, number> = {
  VIEW: 1,
  EDIT: 2,
  ASSIGN: 3,
};

/**
 * Compare privilege levels. Returns true if grantedPrivilege satisfies requiredPrivilege.
 * e.g., 'ASSIGN' satisfies 'EDIT' and 'VIEW', 'EDIT' satisfies 'VIEW'.
 */
export function hasSufficientPrivilege(
  grantedPrivilege: Privilege,
  requiredPrivilege: Privilege
): boolean {
  return PRIVILEGE_WEIGHTS[grantedPrivilege] >= PRIVILEGE_WEIGHTS[requiredPrivilege];
}

/**
 * Default module parent mapping for hierarchical testing & local fallback:
 * mod-masonry -> mod-civil
 * mod-painting -> mod-civil
 * mod-wiring -> mod-electrical
 * mod-fixtures -> mod-electrical
 * mod-pipes -> mod-plumbing
 */
export const DEFAULT_PARENT_MAP: Record<string, string | null> = {
  'mod-civil': null,
  'mod-masonry': 'mod-civil',
  'mod-painting': 'mod-civil',
  'mod-electrical': null,
  'mod-wiring': 'mod-electrical',
  'mod-fixtures': 'mod-electrical',
  'mod-plumbing': null,
  'mod-pipes': 'mod-plumbing',
};

/**
 * Resolve all ancestor module IDs including the module itself up to the root.
 */
export function getAncestorModuleIds(
  moduleId: string,
  parentMap: Record<string, string | null> = DEFAULT_PARENT_MAP
): string[] {
  const ancestors: string[] = [];
  let current: string | null = moduleId;
  const visited = new Set<string>();

  while (current && !visited.has(current)) {
    visited.add(current);
    ancestors.push(current);
    current = parentMap[current] || null;
  }

  return ancestors;
}

/**
 * Retrieve all effective permissions for a user on a given module,
 * taking into account hierarchical permission inheritance.
 */
export async function getUserPermissions(
  userId: string,
  moduleId: string,
  customStore?: Permission[],
  parentMap: Record<string, string | null> = DEFAULT_PARENT_MAP
): Promise<Permission[]> {
  if (customStore) {
    const ancestors = getAncestorModuleIds(moduleId, parentMap);
    return customStore.filter(
      (p) => p.userId === userId && ancestors.includes(p.moduleId)
    );
  }

  // Fallback default permissions for local prototyping
  return [
    { userId, moduleId, privilege: 'VIEW' },
    { userId, moduleId, privilege: 'EDIT' },
  ];
}

/**
 * Check whether a user holds a specific required privilege for a target module,
 * taking privilege hierarchy and ancestor inheritance into account.
 */
export async function checkPermission(
  userId: string,
  moduleId: string,
  required: Privilege,
  customStore?: Permission[],
  parentMap?: Record<string, string | null>
): Promise<boolean> {
  const perms = await getUserPermissions(userId, moduleId, customStore, parentMap);
  if (!perms || perms.length === 0) return false;

  return perms.some((p) => hasSufficientPrivilege(p.privilege, required));
}

export interface EffectiveAccessResult {
  privilege: Privilege;
  inherited: boolean;
  sourceModuleId: string;
}

/**
 * Calculates a user's single highest effective access on a target department,
 * resolving inheritance from ancestor departments.
 */
export function getEffectiveAccess(
  userId: string,
  targetModuleId: string,
  grants: Permission[],
  parentMap: Record<string, string | null> = DEFAULT_PARENT_MAP
): EffectiveAccessResult | null {
  const ancestors = getAncestorModuleIds(targetModuleId, parentMap);
  const matching = grants.filter(
    (g) => g.userId === userId && ancestors.includes(g.moduleId)
  );

  if (matching.length === 0) return null;

  // Sort by privilege weight descending, then by proximity to target
  matching.sort((a, b) => {
    const diff = PRIVILEGE_WEIGHTS[b.privilege] - PRIVILEGE_WEIGHTS[a.privilege];
    if (diff !== 0) return diff;
    return ancestors.indexOf(a.moduleId) - ancestors.indexOf(b.moduleId);
  });

  const best = matching[0];
  return {
    privilege: best.privilege,
    inherited: best.moduleId !== targetModuleId,
    sourceModuleId: best.moduleId,
  };
}

/**
 * Compares two users on a department. Returns true if user A strictly outranks user B.
 */
export function outranks(
  userAId: string,
  userBId: string,
  moduleId: string,
  grants: Permission[],
  parentMap: Record<string, string | null> = DEFAULT_PARENT_MAP
): boolean {
  const accessA = getEffectiveAccess(userAId, moduleId, grants, parentMap);
  const accessB = getEffectiveAccess(userBId, moduleId, grants, parentMap);

  if (!accessA && !accessB) return false;
  if (accessA && !accessB) return true;
  if (!accessA && accessB) return false;

  const weightA = PRIVILEGE_WEIGHTS[accessA!.privilege];
  const weightB = PRIVILEGE_WEIGHTS[accessB!.privilege];

  return weightA > weightB;
}

/**
 * Determines the maximum privilege an actor can grant or manage.
 */
export function maxGrantablePrivilege(
  actorAccess: Privilege | null,
  isSuperAdmin: boolean
): Privilege | null {
  if (isSuperAdmin) return 'ASSIGN';
  return actorAccess;
}

export interface DelegationContext {
  actorId: string;
  actorIsSuperAdmin: boolean;
  isSuperAdmin: (userId: string) => boolean;
  grants: Permission[];
  parentMap: Record<string, string | null>;
}

export interface DelegationDecision {
  allowed: boolean;
  reason?: string;
  code?:
    | 'UNAUTHORIZED'
    | 'INSUFFICIENT_PRIVILEGE'
    | 'TARGET_OUTRANKS'
    | 'SELF_REVOKE_DISALLOWED'
    | 'SUPER_ADMIN_IMMUTABLE';
}

/**
 * Evaluates whether an actor can grant a privilege to a target user on a target department.
 * Rules:
 * 1. Super admin can grant anything.
 * 2. Cannot modify super administrator.
 * 3. Actor must have effective permissions on the department.
 * 4. A user can only grant permissions up to or below their level.
 * 5. Cannot grant if target user strictly outranks the actor.
 */
export function canGrant(
  context: DelegationContext,
  targetUserId: string,
  targetModuleId: string,
  requestedPrivilege: Privilege
): DelegationDecision {
  if (context.actorIsSuperAdmin) {
    return { allowed: true };
  }

  if (context.isSuperAdmin(targetUserId)) {
    return {
      allowed: false,
      reason: 'Cannot modify permissions for a super administrator.',
      code: 'SUPER_ADMIN_IMMUTABLE',
    };
  }

  const actorAccess = getEffectiveAccess(
    context.actorId,
    targetModuleId,
    context.grants,
    context.parentMap
  );

  if (!actorAccess) {
    return {
      allowed: false,
      reason: 'You do not have administrative privileges in this department subtree.',
      code: 'UNAUTHORIZED',
    };
  }

  if (PRIVILEGE_WEIGHTS[requestedPrivilege] > PRIVILEGE_WEIGHTS[actorAccess.privilege]) {
    return {
      allowed: false,
      reason: `Cannot grant '${requestedPrivilege}' because your effective privilege is '${actorAccess.privilege}'. You can only grant permissions up to or below your level.`,
      code: 'INSUFFICIENT_PRIVILEGE',
    };
  }

  if (outranks(targetUserId, context.actorId, targetModuleId, context.grants, context.parentMap)) {
    return {
      allowed: false,
      reason: 'Cannot modify permissions of a user who outranks you in this department.',
      code: 'TARGET_OUTRANKS',
    };
  }

  return { allowed: true };
}

/**
 * Evaluates whether an actor can revoke a privilege from a target user on a target department.
 * Rules:
 * 1. Super admin can revoke any grant.
 * 2. Cannot revoke own permissions.
 * 3. Cannot revoke super administrator.
 * 4. Actor must have effective access in department.
 * 5. Cannot revoke a privilege higher than the actor's level.
 * 6. Cannot revoke permissions of a user who outranks the actor.
 */
export function canRevoke(
  context: DelegationContext,
  targetUserId: string,
  targetModuleId: string,
  privilegeToRevoke: Privilege
): DelegationDecision {
  if (context.actorIsSuperAdmin) {
    return { allowed: true };
  }

  if (targetUserId === context.actorId) {
    return {
      allowed: false,
      reason: 'Cannot revoke your own permissions.',
      code: 'SELF_REVOKE_DISALLOWED',
    };
  }

  if (context.isSuperAdmin(targetUserId)) {
    return {
      allowed: false,
      reason: 'Cannot revoke permissions of a super administrator.',
      code: 'SUPER_ADMIN_IMMUTABLE',
    };
  }

  const actorAccess = getEffectiveAccess(
    context.actorId,
    targetModuleId,
    context.grants,
    context.parentMap
  );

  if (!actorAccess) {
    return {
      allowed: false,
      reason: 'You do not have administrative privileges in this department subtree.',
      code: 'UNAUTHORIZED',
    };
  }

  if (PRIVILEGE_WEIGHTS[privilegeToRevoke] > PRIVILEGE_WEIGHTS[actorAccess.privilege]) {
    return {
      allowed: false,
      reason: `Cannot revoke privilege '${privilegeToRevoke}' exceeding your own level '${actorAccess.privilege}'.`,
      code: 'INSUFFICIENT_PRIVILEGE',
    };
  }

  if (outranks(targetUserId, context.actorId, targetModuleId, context.grants, context.parentMap)) {
    return {
      allowed: false,
      reason: 'Cannot revoke permissions of a user who outranks you in this department.',
      code: 'TARGET_OUTRANKS',
    };
  }

  return { allowed: true };
}
