import type { Department, DepartmentNode } from './types';

export type FlattenedDepartment = Department & { depth: number };

/**
 * Builds a nested tree of departments from a flat array.
 */
export function buildDepartmentTree(departments: Department[]): DepartmentNode[] {
  const map = new Map<string, DepartmentNode>();

  departments.forEach((dept) => {
    map.set(dept.id, { ...dept, children: [] });
  });

  const roots: DepartmentNode[] = [];

  departments.forEach((dept) => {
    const node = map.get(dept.id)!;
    if (dept.parentId && map.has(dept.parentId)) {
      map.get(dept.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  });

  return roots;
}

/**
 * Flattens a department tree into an ordered array with indentation depth.
 */
export function flattenDepartmentTree(
  nodes: DepartmentNode[],
  depth = 0
): FlattenedDepartment[] {
  const result: FlattenedDepartment[] = [];

  for (const node of nodes) {
    result.push({ ...node, depth });
    if (node.children && node.children.length > 0) {
      result.push(...flattenDepartmentTree(node.children, depth + 1));
    }
  }

  return result;
}

/**
 * Builds a fast lookup map: deptId -> parentId | null
 */
export function buildParentMap(departments: Department[]): Record<string, string | null> {
  const map: Record<string, string | null> = {};
  for (const d of departments) {
    map[d.id] = d.parentId || null;
  }
  return map;
}

/**
 * Resolves all ancestor IDs of a department (from immediate parent up to root).
 */
export function getAncestorIds(
  deptId: string,
  parentMap: Record<string, string | null>
): string[] {
  const ancestors: string[] = [];
  let current = parentMap[deptId];
  const visited = new Set<string>();

  while (current && !visited.has(current)) {
    visited.add(current);
    ancestors.push(current);
    current = parentMap[current] || null;
  }

  return ancestors;
}

/**
 * Resolves a set containing the department itself and all its descendant IDs.
 */
export function getDescendantIds(
  deptId: string,
  departments: Department[]
): Set<string> {
  const childrenMap: Record<string, string[]> = {};
  for (const d of departments) {
    if (d.parentId) {
      if (!childrenMap[d.parentId]) childrenMap[d.parentId] = [];
      childrenMap[d.parentId].push(d.id);
    }
  }

  const resultSet = new Set<string>();
  resultSet.add(deptId);

  const queue = [...(childrenMap[deptId] || [])];

  while (queue.length > 0) {
    const next = queue.shift()!;
    if (!resultSet.has(next)) {
      resultSet.add(next);
      if (childrenMap[next]) {
        queue.push(...childrenMap[next]);
      }
    }
  }

  return resultSet;
}

/**
 * Formats a hierarchical human-readable path for a department, e.g. "Civil Engineering > Masonry".
 */
export function departmentPath(
  deptId: string,
  departments: Department[] | Record<string, string | null> | Map<string, Department>
): string {
  const deptMap: Record<string, { name: string; parentId: string | null }> = {};

  if (departments instanceof Map) {
    departments.forEach((dept, id) => {
      deptMap[id] = { name: dept.name, parentId: dept.parentId };
    });
  } else if (Array.isArray(departments)) {
    for (const d of departments) {
      deptMap[d.id] = { name: d.name, parentId: d.parentId };
    }
  } else {
    for (const [id, pid] of Object.entries(departments)) {
      deptMap[id] = { name: id, parentId: pid };
    }
  }

  const parts: string[] = [];
  let current: string | null = deptId;
  const visited = new Set<string>();

  while (current && deptMap[current] && !visited.has(current)) {
    visited.add(current);
    parts.unshift(deptMap[current].name);
    current = deptMap[current].parentId;
  }

  return parts.length > 0 ? parts.join(' > ') : deptId;
}
