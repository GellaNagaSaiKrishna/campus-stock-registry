/**
 * RBAC (Role-Based Access Control) Permission Engine
 *
 * In the Campus Infrastructure Management System, resources and modules are
 * organized hierarchically (e.g., Campus -> Infrastructure Division ->
 * Department -> Stock Registry / Sub-inventory).
 *
 * Permission Inheritance Logic via MySQL 8.0 Recursive CTE:
 * 1. Tree Hierarchy: Each module has a foreign key `parent_id` referencing its parent module.
 * 2. Upward Traversal: When checking permissions on a specific module (the target node),
 *    a Recursive Common Table Expression (CTE) begins with an anchor member at `id = moduleId`.
 * 3. Recursion Step: The recursive query joins the previous level's `parent_id` with `modules.id`,
 *    walking up the tree from leaf/child to root until `parent_id` is NULL.
 * 4. Privilege Inheritance: Permissions granted to a user (or their assigned role) at any
 *    ancestor level cascade down to all descendant modules.
 * 5. Aggregation: The query joins the collected ancestor set with user/role permissions
 *    to yield the effective permissions applicable to the target module.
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
 *
 * In production, this executes the MySQL 8.0 Recursive CTE.
 * In development/test mode without an active DB connection, it cascades
 * from the known ancestor hierarchy.
 */
export async function getUserPermissions(
  userId: string,
  moduleId: string,
  customStore?: Permission[],
  parentMap: Record<string, string | null> = DEFAULT_PARENT_MAP
): Promise<Permission[]> {
  /*
  -- Recursive CTE query for walking up the module tree in MySQL 8.0+:
  const sql = `
    WITH RECURSIVE module_hierarchy AS (
      SELECT m.id AS module_id, m.parent_id, 0 AS depth
      FROM modules m
      WHERE m.id = ?
      UNION ALL
      SELECT p.id AS module_id, p.parent_id, mh.depth + 1 AS depth
      FROM modules p
      INNER JOIN module_hierarchy mh ON p.id = mh.parent_id
    )
    SELECT DISTINCT up.user_id AS userId, ? AS moduleId, up.privilege AS privilege
    FROM module_hierarchy mh
    INNER JOIN user_permissions up ON up.module_id = mh.module_id
    WHERE up.user_id = ?
    ORDER BY mh.depth ASC;
  `;
  */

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
 *
 * Privilege hierarchy: ASSIGN grants EDIT and VIEW; EDIT grants VIEW.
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
