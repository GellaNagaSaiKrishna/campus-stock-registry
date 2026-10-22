'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

interface NavItem {
  name: string;
  href: string;
  icon: React.ReactNode;
}

interface NavGroup {
  heading: string;
  items: NavItem[];
}

function IconDashboard() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="4" rx="1" />
      <rect x="14" y="11" width="7" height="10" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

function IconStock() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path d="M20 7H4a1 1 0 00-1 1v11a1 1 0 001 1h16a1 1 0 001-1V8a1 1 0 00-1-1z" />
      <path d="M16 7V5a2 2 0 00-2-2h-4a2 2 0 00-2 2v2" />
    </svg>
  );
}

function IconCalendar() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function IconNotes() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

function IconAudit() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function IconRecycle() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </svg>
  );
}

const navGroups: NavGroup[] = [
  {
    heading: 'Overview',
    items: [
      { name: 'Dashboard', href: '/', icon: <IconDashboard /> },
    ],
  },
  {
    heading: 'Inventory & Operations',
    items: [
      { name: 'Stock & Assets', href: '/stock', icon: <IconStock /> },
      { name: 'Recycle Bin', href: '/recycle-bin', icon: <IconRecycle /> },
    ],
  },
  {
    heading: 'Collaboration & Compliance',
    items: [
      { name: 'Notes Log', href: '/notes', icon: <IconNotes /> },
      { name: 'Audit Log', href: '/audit', icon: <IconAudit /> },
      { name: 'Campus Calendar', href: '/calendar', icon: <IconCalendar /> },
    ],
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const sidebarContent = (
    <>
      {/* Brand header */}
      <div className="h-14 flex items-center px-4 border-b" style={{ borderColor: 'var(--color-sidebar-border)' }}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative w-8 h-8 rounded shrink-0 flex items-center justify-center overflow-hidden bg-white/10">
            <Image
              src="/iitgn-logo.png"
              alt="IIT Gandhinagar logo"
              width={32}
              height={32}
              className="w-8 h-8 object-contain"
              priority
            />
          </div>
          <div className="min-w-0">
            <h1 className="font-semibold text-xs tracking-wide text-white truncate">Stock Registry</h1>
            <p className="text-[11px] truncate text-slate-400">IIT Gandhinagar</p>
          </div>
        </div>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 px-3 py-3 overflow-y-auto" aria-label="Main navigation">
        {navGroups.map((group) => (
          <div key={group.heading} className="mb-4">
            <p
              className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-wider select-none text-slate-400"
              aria-hidden="true"
            >
              {group.heading}
            </p>
            <ul role="list" className="space-y-0.5">
              {group.items.map((item) => {
                const isActive =
                  item.href === '/'
                    ? pathname === '/'
                    : pathname.startsWith(item.href);
                return (
                  <li key={item.name}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={[
                        'flex items-center gap-2.5 px-2.5 py-2 text-[13px] font-medium rounded-md transition-colors',
                        isActive
                          ? 'text-white bg-blue-600 shadow-sm'
                          : 'text-slate-300 hover:text-white hover:bg-white/10',
                      ].join(' ')}
                      aria-current={isActive ? 'page' : undefined}
                    >
                      <span className="w-5 flex items-center justify-center shrink-0">{item.icon}</span>
                      <span className="truncate">{item.name}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
    </>
  );

  return (
    <>
      {/* Mobile hamburger toggle */}
      <button
        type="button"
        className="lg:hidden fixed top-3 left-3 z-50 p-1.5 rounded-md border bg-white text-gray-700 hover:bg-gray-100 shadow-sm focus:ring-2 focus:ring-blue-500"
        style={{ borderColor: 'var(--color-border)' }}
        onClick={() => setMobileOpen(!mobileOpen)}
        aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'}
      >
        <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          {mobileOpen
            ? <path d="M6 18L18 6M6 6l12 12" />
            : <path d="M4 6h16M4 12h16M4 18h16" />
          }
        </svg>
      </button>

      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Sidebar panel */}
      <aside
        className={[
          'fixed inset-y-0 left-0 z-40 w-56 flex flex-col shrink-0 h-full transition-transform duration-200',
          'lg:translate-x-0',
          mobileOpen ? 'translate-x-0' : '-translate-x-full',
        ].join(' ')}
        style={{ backgroundColor: 'var(--color-sidebar-bg)', borderRight: '1px solid var(--color-sidebar-border)' }}
        aria-label="Sidebar"
      >
        {sidebarContent}
      </aside>
    </>
  );
}

export { Sidebar };
