import React from 'react';

interface PermissionEntry {
  id: string;
  user: string;
  module: string;
  privilege: 'ASSIGN' | 'EDIT' | 'VIEW';
  grantedBy: string;
}

const permissionsData: PermissionEntry[] = [
  {
    id: '1',
    user: 'Anvit Aggarwal',
    module: 'Civil Engineering',
    privilege: 'EDIT',
    grantedBy: 'admin@iitgn.ac.in',
  },
  {
    id: '2',
    user: 'Eshaan Jaiswal',
    module: 'Electrical',
    privilege: 'VIEW',
    grantedBy: 'admin@iitgn.ac.in',
  },
  {
    id: '3',
    user: 'Sai Krishna',
    module: 'Civil Engineering',
    privilege: 'ASSIGN',
    grantedBy: 'admin@iitgn.ac.in',
  },
  {
    id: '4',
    user: 'Divyansh Sharma',
    module: 'Plumbing',
    privilege: 'EDIT',
    grantedBy: 'admin@iitgn.ac.in',
  },
];

function getPrivilegeBadge(privilege: PermissionEntry['privilege']) {
  switch (privilege) {
    case 'ASSIGN':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-red-100 text-red-700">
          ASSIGN
        </span>
      );
    case 'EDIT':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
          EDIT
        </span>
      );
    case 'VIEW':
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-700">
          VIEW
        </span>
      );
  }
}

export default function PermissionsPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Team & Permissions</h1>
        <p className="text-sm text-gray-500">
          Manage module access privileges and role delegations via RBAC
        </p>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden mb-8">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200 text-xs font-semibold uppercase tracking-wider text-gray-500">
              <th className="px-6 py-3.5">User</th>
              <th className="px-6 py-3.5">Module</th>
              <th className="px-6 py-3.5">Privilege</th>
              <th className="px-6 py-3.5">Granted By</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 text-sm text-gray-700">
            {permissionsData.map((row) => (
              <tr key={row.id} className="hover:bg-gray-50 transition-colors">
                <td className="px-6 py-4 font-medium text-gray-900">{row.user}</td>
                <td className="px-6 py-4">{row.module}</td>
                <td className="px-6 py-4">{getPrivilegeBadge(row.privilege)}</td>
                <td className="px-6 py-4 text-gray-500">{row.grantedBy}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm max-w-3xl">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Grant Permission</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
          <div>
            <label htmlFor="user-select" className="block text-xs font-medium text-gray-700 mb-1">
              User
            </label>
            <select
              id="user-select"
              defaultValue=""
              className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="" disabled>
                Select User...
              </option>
              <option value="anvit">Anvit Aggarwal</option>
              <option value="eshaan">Eshaan Jaiswal</option>
              <option value="sai">Sai Krishna</option>
              <option value="divyansh">Divyansh Sharma</option>
            </select>
          </div>

          <div>
            <label htmlFor="module-select" className="block text-xs font-medium text-gray-700 mb-1">
              Module
            </label>
            <select
              id="module-select"
              defaultValue=""
              className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="" disabled>
                Select Module...
              </option>
              <option value="civil">Civil Engineering</option>
              <option value="electrical">Electrical</option>
              <option value="plumbing">Plumbing</option>
            </select>
          </div>

          <div>
            <label htmlFor="privilege-select" className="block text-xs font-medium text-gray-700 mb-1">
              Privilege
            </label>
            <select
              id="privilege-select"
              defaultValue=""
              className="w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="" disabled>
                Select Privilege...
              </option>
              <option value="VIEW">VIEW</option>
              <option value="EDIT">EDIT</option>
              <option value="ASSIGN">ASSIGN</option>
            </select>
          </div>
        </div>

        <button
          type="button"
          className="inline-flex items-center justify-center rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 transition-colors"
        >
          Grant
        </button>
      </div>
    </div>
  );
}
