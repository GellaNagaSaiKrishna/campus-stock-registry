'use client';

import React, { useState, useEffect } from 'react';

interface PermissionEntry {
  id: string;
  userId: string;
  user: string;
  moduleId: string;
  module: string;
  privilege: 'ASSIGN' | 'EDIT' | 'VIEW';
  grantedBy: string;
  grantedAt?: string;
}

interface ApiModule {
  id: string;
  name: string;
  parentId: string | null;
  areaCode: string;
}

const USERS = [
  { id: 'usr-anvit', label: 'Anvit Aggarwal' },
  { id: 'usr-eshaan', label: 'Eshaan Jaiswal' },
  { id: 'usr-sai', label: 'Sai Krishna' },
  { id: 'usr-divyansh', label: 'Divyansh Sharma' },
];

const PRIVILEGES = ['VIEW', 'EDIT', 'ASSIGN'] as const;
type Privilege = (typeof PRIVILEGES)[number];

function getPrivilegeBadge(privilege: Privilege) {
  const base =
    'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold';
  switch (privilege) {
    case 'ASSIGN':
      return <span className={`${base} bg-red-100 text-red-700`}>ASSIGN</span>;
    case 'EDIT':
      return <span className={`${base} bg-amber-100 text-amber-700`}>EDIT</span>;
    case 'VIEW':
      return <span className={`${base} bg-green-100 text-green-700`}>VIEW</span>;
  }
}

export default function PermissionsPage() {
  const [permissions, setPermissions] = useState<PermissionEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Grant form state
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedModuleId, setSelectedModuleId] = useState('');
  const [selectedPrivilege, setSelectedPrivilege] = useState<Privilege | ''>('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);
  
  const [departments, setDepartments] = useState<ApiModule[]>([]);

  // Load existing permissions and departments from API on mount
  useEffect(() => {
    async function loadData() {
      try {
        const [permRes, deptRes] = await Promise.all([
          fetch('/api/permissions'),
          fetch('/api/modules')
        ]);
        if (!permRes.ok) throw new Error(`HTTP ${permRes.status}`);
        if (!deptRes.ok) throw new Error(`HTTP ${deptRes.status}`);
        
        const data = await permRes.json();
        const deptData: ApiModule[] = await deptRes.json();
        
        setDepartments(deptData);

        // Map API records to display entries
        const mapped: PermissionEntry[] = data.map(
          (p: {
            id?: string;
            userId: string;
            moduleId: string;
            privilege: Privilege;
            grantedBy: string;
            grantedAt?: string;
          }) => ({
            id: p.id ?? `perm-${Date.now()}`,
            userId: p.userId,
            user: USERS.find((u) => u.id === p.userId)?.label ?? p.userId,
            moduleId: p.moduleId,
            module: deptData.find((m) => m.id === p.moduleId)?.name ?? p.moduleId,
            privilege: p.privilege,
            grantedBy: p.grantedBy,
            grantedAt: p.grantedAt,
          })
        );
        setPermissions(mapped);
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : 'Failed to load permissions.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, []);

  async function handleGrant(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!selectedUserId || !selectedModuleId || !selectedPrivilege) {
      setFormError('All fields are required to grant a permission.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/permissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: selectedUserId,
          moduleId: selectedModuleId,
          privilege: selectedPrivilege,
          action: 'GRANT',
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setFormError(data.error ?? 'Failed to grant permission.');
        return;
      }

      // Optimistically append the new row to the table
      const newEntry: PermissionEntry = {
        id: `perm-${Date.now()}`,
        userId: selectedUserId,
        user: USERS.find((u) => u.id === selectedUserId)?.label ?? selectedUserId,
        moduleId: selectedModuleId,
        module:
          departments.find((m) => m.id === selectedModuleId)?.name ?? selectedModuleId,
        privilege: selectedPrivilege as Privilege,
        grantedBy: 'Current User',
        grantedAt: new Date().toISOString(),
      };
      setPermissions((prev) => {
        const filtered = prev.filter(
          (p) => !(p.userId === selectedUserId && p.moduleId === selectedModuleId)
        );
        return [newEntry, ...filtered];
      });
      setFormSuccess(
        `Permission '${selectedPrivilege}' granted to ${newEntry.user} on ${newEntry.module}.`
      );
      // Reset form
      setSelectedUserId('');
      setSelectedModuleId('');
      setSelectedPrivilege('');
    } catch {
      setFormError('Network error — could not reach the permissions API.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevoke(userId: string, moduleId: string, privilege: string) {
    if (!confirm(`Are you sure you want to revoke ${privilege} from this user?`)) return;
    try {
      const res = await fetch('/api/permissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId,
          moduleId,
          privilege,
          action: 'REVOKE',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error ?? 'Failed to revoke permission.');
        return;
      }
      setPermissions((prev) => prev.filter(
        (p) => !(p.userId === userId && p.moduleId === moduleId && p.privilege === privilege)
      ));
    } catch (err) {
      alert('Network error');
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Team &amp; Permissions</h1>
        <p className="text-sm text-gray-500">
          Manage department access privileges and role delegations via RBAC
        </p>
      </div>

      {/* Permissions Table */}
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden mb-8">
        {loading ? (
          <p className="px-6 py-8 text-sm text-gray-500">Loading permissions…</p>
        ) : error ? (
          <p className="px-6 py-8 text-sm text-red-600">{error}</p>
        ) : (
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold uppercase tracking-wider text-gray-500">
                <th className="px-6 py-3.5">User</th>
                <th className="px-6 py-3.5">Department</th>
                <th className="px-6 py-3.5">Privilege</th>
                <th className="px-6 py-3.5">Granted By</th>
                <th className="px-6 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 text-sm text-gray-700">
              {permissions.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-6 py-8 text-center text-gray-400">
                    No permissions found.
                  </td>
                </tr>
              ) : (
                permissions.map((row) => (
                  <tr key={row.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-6 py-4 font-medium text-gray-900">{row.user}</td>
                    <td className="px-6 py-4">{row.module}</td>
                    <td className="px-6 py-4">{getPrivilegeBadge(row.privilege)}</td>
                    <td className="px-6 py-4 text-gray-500">{row.grantedBy}</td>
                    <td className="px-6 py-4 text-right">
                      <button 
                        onClick={() => handleRevoke(row.userId, row.moduleId, row.privilege)}
                        className="text-xs font-medium text-red-600 hover:text-red-800 focus:outline-none"
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Grant Permission Form */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm max-w-3xl">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Grant Permission</h2>

        <form onSubmit={handleGrant} id="grant-permission-form" noValidate>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
            <div>
              <label
                htmlFor="user-select"
                className="block text-xs font-medium text-gray-700 mb-1"
              >
                User
              </label>
              <select
                id="user-select"
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="" disabled>
                  Select User…
                </option>
                {USERS.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="module-select"
                className="block text-xs font-medium text-gray-700 mb-1"
              >
                Department
              </label>
              <select
                id="module-select"
                value={selectedModuleId}
                onChange={(e) => setSelectedModuleId(e.target.value)}
                className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="" disabled>
                  Select Department…
                </option>
                {departments.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.parentId ? `— ${m.name}` : m.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="privilege-select"
                className="block text-xs font-medium text-gray-700 mb-1"
              >
                Privilege
              </label>
              <select
                id="privilege-select"
                value={selectedPrivilege}
                onChange={(e) => setSelectedPrivilege(e.target.value as Privilege)}
                className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="" disabled>
                  Select Privilege…
                </option>
                {PRIVILEGES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {formError && (
            <p className="mb-3 text-sm text-red-600" role="alert">
              {formError}
            </p>
          )}
          {formSuccess && (
            <p className="mb-3 text-sm text-green-600" role="status">
              ✓ {formSuccess}
            </p>
          )}

          <button
            id="grant-permission-btn"
            type="submit"
            disabled={submitting}
            className="inline-flex items-center justify-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {submitting ? 'Granting…' : 'Grant'}
          </button>
        </form>
      </div>
    </div>
  );
}
