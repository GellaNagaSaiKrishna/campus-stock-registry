'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export default function Sidebar() {
  const pathname = usePathname();

  const navigation = [
    { name: 'Dashboard', href: '/' },
    { name: 'Stock Registry', href: '/stock' },
    { name: 'Departments', href: '/modules' },
    { name: 'Permissions', href: '/permissions' },
    { name: 'Calendar', href: '/calendar' },
  ];

  return (
    <aside className="w-64 bg-slate-900 text-white flex flex-col flex-shrink-0 h-full border-r border-slate-800">
      <div className="h-16 flex items-center px-6 border-b border-slate-800">
        <div className="flex items-center space-x-2">
          <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center font-bold text-white text-lg">
            S
          </div>
          <div>
            <h1 className="font-semibold text-sm tracking-wide text-white">Campus IMS</h1>
            <p className="text-xs text-slate-400">Stock Registry</p>
          </div>
        </div>
      </div>
      <nav className="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
        {navigation.map((item) => {
          const isActive =
            item.href === '/'
              ? pathname === '/'
              : pathname.startsWith(item.href);
          return (
            <Link
              key={item.name}
              href={item.href}
              className={`flex items-center px-3 py-2 text-sm font-medium rounded-md transition-colors ${
                isActive
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {item.name}
            </Link>
          );
        })}
      </nav>
      <div className="p-4 border-t border-slate-800">
        <div className="flex items-center space-x-3 text-xs text-slate-400">
          <div className="w-7 h-7 rounded-full bg-slate-700 flex items-center justify-center text-white font-medium">
            U
          </div>
          <div>
            <p className="font-medium text-slate-200">SuperApp User</p>
            <p className="text-[11px] text-slate-400">admin@iitgn.ac.in</p>
          </div>
        </div>
      </div>
    </aside>
  );
}

export { Sidebar };
