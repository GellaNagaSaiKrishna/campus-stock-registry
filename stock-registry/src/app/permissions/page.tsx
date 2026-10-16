'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useSession } from '@/lib/session-context';
import type { Department, Privilege, DirectoryUser, PermissionGrant } from '@/lib/types';
import { PRIVILEGES } from '@/lib/types';
import { buildDepartmentTree, flattenDepartmentTree, getAncestorIds } from '@/lib/departments';
import { PRIVILEGE_WEIGHTS, outranks } from '@/lib/rbac';
import { userInitials } from '@/lib/users';

function getPrivilegeBadge(privilege: Privilege, inherited = false, sourceDeptName?: string) {
  const base = 'inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold';
  let badgeColor = '';
  switch (privilege) {
    case 'ASSIGN':
      badgeColor = 'bg-red-100 text-red-700 border border-red-200';
      break;
    case 'EDIT':
      badgeColor = 'bg-amber-100 text-amber-800 border border-amber-200';
      break;
    case 'VIEW':
      badgeColor = 'bg-green-100 text-green-700 border border-green-200';
      break;
  }

  return (
    <div className="inline-flex items-center gap-1.5 flex-wrap">
      <span className={`${base} ${badgeColor}`}>{privilege}</span>
      {inherited && (
        <span
          className="text-[10px] font-medium bg-gray-100 text-gray-600 px-1.5 py-0.5 rounded border border-gray-200"
          title={`Cascaded down from parent department: ${sourceDeptName ?? 'Parent'}`}
        >
          Inherited ({sourceDeptName ?? 'Parent'})
        </span>
      )}
    </div>
  );
}

export default function PermissionsPage() {
  const { user, isSuperAdmin, effectiveAccess } = useSession();

  // State
  const [departments, setDepartments] = useState<Department[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<DirectoryUser[]>([]);
  const [grants, setGrants] = useState<PermissionGrant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filter & Search
  const [searchQuery, setSearchQuery] = useState('');
  const [filterDept, setFilterDept] = useState<string>('all');
  const [filterUser, setFilterUser] = useState<string>('all');

  // Grant Modal state
  const [isGrantModalOpen, setIsGrantModalOpen] = useState(false);
  const [targetDeptId, setTargetDeptId] = useState<string>('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedPrivilege, setSelectedPrivilege] = useState<Privilege>('VIEW');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Revoke state
  const [revokingId, setRevokingId] = useState<number | null>(null);

  // Fetch departments, users, and grants
  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [deptRes, usersRes, permRes] = await Promise.all([
        fetch('/api/modules', { headers: { 'x-user-id': user.id } }),
        fetch('/api/users', { headers: { 'x-user-id': user.id } }),
        fetch('/api/permissions', { headers: { 'x-user-id': user.id } }),
      ]);

      if (!deptRes.ok || !usersRes.ok || !permRes.ok) {
        throw new Error('Failed to load permissions and department records.');
      }

      const [deptData, usersData, permData] = await Promise.all([
        deptRes.json(),
        usersRes.json(),
        permRes.json(),
      ]);

      setDepartments(deptData);
      setDirectoryUsers(usersData);
      setGrants(permData);
    } catch (err: any) {
      setError(err.message || 'An error occurred while fetching data');
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);


  // Scoped departments for current actor
  const accessibleDepartments = useMemo(() => {
    if (isSuperAdmin) return departments;
    return departments.filter((d) => effectiveAccess[d.id] != null);
  }, [departments, isSuperAdmin, effectiveAccess]);

  const hasAccessToAnyDepartment = isSuperAdmin || accessibleDepartments.length > 0;

  // Build department parent map
  const parentMap = useMemo(() => {
    const map: Record<string, string | null> = {};
    for (const d of departments) {
      map[d.id] = d.parentId || null;
    }
    return map;
  }, [departments]);

  // Fast department lookup map
  const deptMap = useMemo(() => {
    const map = new Map<string, Department>();
    departments.forEach((d) => map.set(d.id, d));
    return map;
  }, [departments]);

  // Fast user lookup map
  const userMap = useMemo(() => {
    const map = new Map<string, DirectoryUser>();
    directoryUsers.forEach((u) => map.set(u.id, u));
    return map;
  }, [directoryUsers]);

  // Flattened department tree for accessible departments
  const flatDepts = useMemo(() => {
    const tree = buildDepartmentTree(accessibleDepartments);
    return flattenDepartmentTree(tree);
  }, [accessibleDepartments]);

  // Actor's maximum privilege on a department
  const maxActorPrivilegeOnDept = useCallback(
    (moduleId: string): Privilege | null => {
      if (isSuperAdmin) return 'ASSIGN';
      return effectiveAccess[moduleId]?.privilege || null;
    },
    [isSuperAdmin, effectiveAccess]
  );

  // Can actor grant permissions on a department?
  const canActorGrantOnDept = useCallback(
    (moduleId: string): boolean => {
      if (isSuperAdmin) return true;
      const priv = effectiveAccess[moduleId]?.privilege;
      return priv === 'ASSIGN';
    },
    [isSuperAdmin, effectiveAccess]
  );

  // Can actor revoke a grant?
  const canActorRevoke = useCallback(
    (grant: PermissionGrant): boolean => {
      if (isSuperAdmin) return true;
      if (grant.userId === user.id) return false;
      const targetUser = userMap.get(grant.userId);
      if (targetUser?.role === 'super_admin') return false;

      const cap = maxActorPrivilegeOnDept(grant.moduleId);
      if (!cap) return false;

      const grantsSimple = grants.map((g) => ({
        userId: g.userId,
        moduleId: g.moduleId,
        privilege: g.privilege,
      }));

      const isOutranked = outranks(grant.userId, user.id, grant.moduleId, grantsSimple, parentMap);
      if (isOutranked) return false;

      return PRIVILEGE_WEIGHTS[grant.privilege] <= PRIVILEGE_WEIGHTS[cap];
    },
    [isSuperAdmin, user.id, userMap, maxActorPrivilegeOnDept, grants, parentMap]
  );

  // Handle Grant submission
  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!selectedUserId || !targetDeptId || !selectedPrivilege) {
      setFormError('Please fill in all required fields.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/permissions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': user.id,
        },
        body: JSON.stringify({
          userId: selectedUserId,
          moduleId: targetDeptId,
          privilege: selectedPrivilege,
          action: 'GRANT',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to grant permission');
      }

      setFormSuccess(data.message || 'Permission granted successfully.');
      await fetchData();
      setIsGrantModalOpen(false);
      setSelectedUserId('');
    } catch (err: any) {
      setFormError(err.message || 'Error granting access');
    } finally {
      setSubmitting(false);
    }
  };

  // Handle Revoke submission
  const handleRevoke = async (grant: PermissionGrant) => {
    const targetName = userMap.get(grant.userId)?.name ?? grant.userId;
    const deptName = deptMap.get(grant.moduleId)?.name ?? grant.moduleId;

    const confirmMsg = `Revoke '${grant.privilege}' access for ${targetName} on ${deptName}?`;
    if (!window.confirm(confirmMsg)) return;

    setRevokingId(grant.id ?? null);
    try {
      const res = await fetch('/api/permissions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-user-id': user.id,
        },
        body: JSON.stringify({
          userId: grant.userId,
          moduleId: grant.moduleId,
          privilege: grant.privilege,
          action: 'REVOKE',
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to revoke permission');
      }

      await fetchData();
    } catch (err: any) {
      alert(err.message || 'Error revoking permission');
    } finally {
      setRevokingId(null);
    }

  };

  // Compute effective permissions for a department node
  const getPermissionsForDepartment = useCallback(
    (deptId: string) => {
      const explicit = grants.filter((g) => g.moduleId === deptId);
      const ancestorIds = getAncestorIds(deptId, parentMap);

      const inherited: Array<PermissionGrant & { sourceDeptName: string }> = [];
      const userDirectIds = new Set(explicit.map((g) => g.userId));

      for (const ancId of ancestorIds) {
        const ancGrants = grants.filter((g) => g.moduleId === ancId);
        for (const ag of ancGrants) {
          if (!userDirectIds.has(ag.userId)) {
            inherited.push({
              ...ag,
              sourceDeptName: deptMap.get(ancId)?.name ?? ancId,
            });
            userDirectIds.add(ag.userId);
          }
        }
      }

      return { explicit, inherited };
    },
    [grants, parentMap, deptMap]
  );

  // Departments where actor has ASSIGN rights
  const grantableDepts = useMemo(() => {
    if (isSuperAdmin) return flatDepts;
    return flatDepts.filter((d) => effectiveAccess[d.id]?.privilege === 'ASSIGN');
  }, [flatDepts, isSuperAdmin, effectiveAccess]);

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Role-Based Access Control</h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage granular department access and permission delegation.
          </p>
        </div>

        {hasAccessToAnyDepartment && (
          <button
            type="button"
            onClick={() => {
              setTargetDeptId(grantableDepts[0]?.id || '');
              setFormError(null);
              setFormSuccess(null);
              setIsGrantModalOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-colors"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
              <path d="M12 5v14M5 12h14" />
            </svg>
            Grant Access
          </button>
        )}
      </div>

      {/* Acting User Status Card */}
      <div className="bg-blue-50/70 border border-blue-200 rounded-lg p-4 text-xs text-blue-900">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center shrink-0 font-semibold text-xs">
            {userInitials(user.id)}
          </div>
          <div>
            <p className="font-semibold text-sm">
              Current Session: <span className="underline">{user.name}</span> ({user.title})
            </p>
            <p className="text-blue-800 mt-0.5">
              {isSuperAdmin
                ? 'Super Administrator: You hold global administrative access across all departments.'
                : 'Department Access: You can view and manage permissions for departments assigned to you.'}
            </p>
          </div>
        </div>
      </div>

      {!hasAccessToAnyDepartment ? (
        <div className="bg-white rounded-lg border border-gray-200 p-8 text-center">
          <h3 className="text-base font-semibold text-gray-900">No Department Permissions</h3>
          <p className="text-sm text-gray-500 mt-1 max-w-md mx-auto">
            You do not currently have access to view or manage permissions for any department.
          </p>
        </div>
      ) : (
        <>
          {/* Filter Bar */}
          <div className="bg-white rounded-lg border border-gray-200 p-4 shadow-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="relative">
                <svg
                  className="absolute inset-y-0 left-2.5 my-auto w-3.5 h-3.5 text-gray-400 pointer-events-none"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="M21 21l-4.35-4.35" />
                </svg>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search department or user..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded border border-gray-300 focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <select
                  value={filterDept}
                  onChange={(e) => setFilterDept(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">All Accessible Departments</option>
                  {flatDepts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.depth > 0 ? '— '.repeat(d.depth) : ''}
                      {d.name} {d.areaCode ? `[${d.areaCode}]` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <select
                  value={filterUser}
                  onChange={(e) => setFilterUser(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs rounded border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500"
                >
                  <option value="all">All Team Members</option>
                  {directoryUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.title})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Department Permission Hierarchy Tree */}
          <div className="bg-white rounded-lg border border-gray-200 shadow-xs divide-y divide-gray-200">
            <div className="px-5 py-4 bg-gray-50/70 border-b border-gray-200 flex items-center justify-between">
              <h2 className="text-sm font-bold text-gray-900">
                Department Hierarchy &amp; Permissions
              </h2>
              <span className="text-xs text-gray-500 font-medium">
                {accessibleDepartments.length} accessible departments
              </span>
            </div>

            {loading ? (
              <div className="p-8 text-center text-sm text-gray-500">
                Loading permissions...
              </div>
            ) : error ? (
              <div className="p-6 text-sm text-red-600 bg-red-50 border-t border-red-200">
                {error}
              </div>
            ) : flatDepts.length === 0 ? (
              <div className="p-8 text-center text-sm text-gray-400">
                No matching departments found.
              </div>
            ) : (
              flatDepts
                .filter((node) => {
                  if (filterDept !== 'all' && node.id !== filterDept) return false;
                  if (searchQuery.trim()) {
                    const q = searchQuery.toLowerCase();
                    const matchesDept =
                      node.name.toLowerCase().includes(q) ||
                      (node.areaCode?.toLowerCase().includes(q) ?? false);
                    const { explicit, inherited } = getPermissionsForDepartment(node.id);
                    const matchesUser = [...explicit, ...inherited].some((g) => {
                      const uname = userMap.get(g.userId)?.name.toLowerCase() ?? '';
                      return uname.includes(q);
                    });
                    return matchesDept || matchesUser;
                  }
                  return true;
                })
                .map((node) => {
                  const { explicit, inherited } = getPermissionsForDepartment(node.id);
                  const canGrantHere = canActorGrantOnDept(node.id);

                  return (
                    <div
                      key={node.id}
                      className="p-5 hover:bg-gray-50/50 transition-colors space-y-3"
                      style={{ paddingLeft: `${node.depth * 24 + 20}px` }}
                    >
                      {/* Department Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-gray-900">{node.name}</span>
                          {node.areaCode && (
                            <span className="font-mono text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                              {node.areaCode}
                            </span>
                          )}
                          {node.parentId && (
                            <span className="text-[10px] text-gray-400">
                              Sub-department of {deptMap.get(node.parentId)?.name || node.parentId}
                            </span>
                          )}
                        </div>

                        {canGrantHere && (
                          <button
                            type="button"
                            onClick={() => {
                              setTargetDeptId(node.id);
                              setFormError(null);
                              setFormSuccess(null);
                              setIsGrantModalOpen(true);
                            }}
                            className="text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                          >
                            Assign Permission
                          </button>
                        )}
                      </div>

                      {/* Permissions List */}
                      {explicit.length === 0 && inherited.length === 0 ? (
                        <p className="text-xs text-gray-400 italic py-1">
                          No direct or inherited permissions assigned to this department.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                          {/* Direct Grants */}
                          {explicit
                            .filter((g) => filterUser === 'all' || g.userId === filterUser)
                            .map((grant) => {
                              const u = userMap.get(grant.userId);
                              const canRevokeThis = canActorRevoke(grant);
                              const isSelf = grant.userId === user.id;

                              return (
                                <div
                                  key={`exp-${grant.userId}-${grant.moduleId}`}
                                  className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
                                    isSelf
                                      ? 'bg-blue-50/40 border-blue-200'
                                      : 'bg-white border-gray-200 hover:border-gray-300'
                                  }`}
                                >
                                  <div className="min-w-0 pr-1">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-semibold text-gray-900 truncate">
                                        {u?.name || grant.userId}
                                      </span>
                                      {isSelf && (
                                        <span className="text-[9px] bg-blue-100 text-blue-800 px-1 rounded font-bold">
                                          YOU
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-gray-400 truncate">{u?.title || u?.email}</p>
                                    <div className="mt-1">
                                      {getPrivilegeBadge(grant.privilege, false)}
                                    </div>
                                  </div>

                                  {canRevokeThis && (
                                    <button
                                      type="button"
                                      disabled={revokingId === grant.id}
                                      onClick={() => handleRevoke(grant)}
                                      className="shrink-0 text-[11px] font-semibold text-red-600 hover:text-red-800 hover:bg-red-50 p-1.5 rounded transition-colors disabled:opacity-50"
                                      title="Revoke access"
                                    >
                                      {revokingId === grant.id ? 'Revoking...' : 'Revoke'}
                                    </button>
                                  )}
                                </div>
                              );
                            })}

                          {/* Inherited Grants */}
                          {inherited
                            .filter((g) => filterUser === 'all' || g.userId === filterUser)
                            .map((grant) => {
                              const u = userMap.get(grant.userId);
                              const isSelf = grant.userId === user.id;

                              return (
                                <div
                                  key={`inh-${grant.userId}-${grant.moduleId}`}
                                  className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 opacity-85 ${
                                    isSelf
                                      ? 'bg-blue-50/30 border-blue-200'
                                      : 'bg-gray-50/80 border-gray-200'
                                  }`}
                                >
                                  <div className="min-w-0 pr-1">
                                    <div className="flex items-center gap-1.5">
                                      <span className="font-semibold text-gray-800 truncate">
                                        {u?.name || grant.userId}
                                      </span>
                                      {isSelf && (
                                        <span className="text-[9px] bg-blue-100 text-blue-800 px-1 rounded font-bold">
                                          YOU
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-gray-400 truncate">{u?.title || u?.email}</p>
                                    <div className="mt-1">
                                      {getPrivilegeBadge(grant.privilege, true, grant.sourceDeptName)}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                        </div>
                      )}
                    </div>
                  );
                })
            )}
          </div>
        </>
      )}

      {/* Grant Access Modal */}
      {isGrantModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl shadow-2xl border bg-white p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-3">
              <div>
                <h3 className="text-base font-bold text-gray-900">Grant Department Permission</h3>
                <p className="text-xs text-gray-500">
                  Assign VIEW, EDIT, or ASSIGN access to team members.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsGrantModalOpen(false)}
                className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100"
                aria-label="Close"
              >
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <form onSubmit={handleGrant} className="space-y-4 text-xs">
              {formError && (
                <div className="p-3 rounded-md bg-red-50 text-red-700 border border-red-200">
                  {formError}
                </div>
              )}
              {formSuccess && (
                <div className="p-3 rounded-md bg-green-50 text-green-700 border border-green-200">
                  {formSuccess}
                </div>
              )}

              {/* Department Selector */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Department <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={targetDeptId}
                  onChange={(e) => setTargetDeptId(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500 text-sm"
                >
                  {grantableDepts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.depth > 0 ? '— '.repeat(d.depth) : ''}
                      {d.name} {d.areaCode ? `[${d.areaCode}]` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* User Selector */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Team Member <span className="text-red-500">*</span>
                </label>
                <select
                  required
                  value={selectedUserId}
                  onChange={(e) => setSelectedUserId(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-gray-300 bg-white focus:ring-2 focus:ring-blue-500 text-sm"
                >
                  <option value="" disabled>
                    Select member to grant access to...
                  </option>
                  {directoryUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.title})
                    </option>
                  ))}
                </select>
              </div>

              {/* Privilege Level */}
              <div>
                <label className="block font-semibold text-gray-700 mb-1">
                  Privilege Level <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {PRIVILEGES.map((p) => {
                    const maxCap = maxActorPrivilegeOnDept(targetDeptId);
                    const disabled = !isSuperAdmin && (!maxCap || PRIVILEGE_WEIGHTS[p] > PRIVILEGE_WEIGHTS[maxCap]);

                    return (
                      <button
                        key={p}
                        type="button"
                        disabled={disabled}
                        onClick={() => setSelectedPrivilege(p)}
                        className={`p-3 rounded-md border text-center transition-all ${
                          selectedPrivilege === p
                            ? 'border-blue-600 bg-blue-50 text-blue-900 ring-2 ring-blue-500 font-bold'
                            : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                        } ${disabled ? 'opacity-40 cursor-not-allowed bg-gray-50' : ''}`}
                      >
                        <p className="text-sm font-semibold">{p}</p>
                        <p className="text-[10px] text-gray-500 mt-0.5">
                          {p === 'VIEW' ? 'Read-only' : p === 'EDIT' ? 'Stock & mutations' : 'Admin'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t">
                <button
                  type="button"
                  onClick={() => setIsGrantModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700 focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                >
                  {submitting ? 'Granting...' : 'Save Permission'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
