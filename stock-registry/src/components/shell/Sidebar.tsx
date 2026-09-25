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

/* Minimal inline SVG icons — avoids adding external icon library dependencies */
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

function IconDepartments() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path d="M3 9h18M9 9v12M3 3h18v18H3z" />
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

function IconPermissions() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06A1.65 1.65 0 004.68 15a1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06A1.65 1.65 0 009 4.68a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06A1.65 1.65 0 0019.4 9a1.65 1.65 0 001.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" />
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
    heading: 'Modules',
    items: [
      { name: 'Stock Registry', href: '/stock', icon: <IconStock /> },
      { name: 'Departments', href: '/modules', icon: <IconDepartments /> },
      { name: 'Calendar', href: '/calendar', icon: <IconCalendar /> },
    ],
  },
  {
    heading: 'Administration',
    items: [
      { name: 'Permissions', href: '/permissions', icon: <IconPermissions /> },
    ],
  },
];

export default function Sidebar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  const sidebarContent = (
    <>
      {/* Brand header: Sidebar owns institutional identity */}
      <div className="h-14 flex items-center px-4 border-b" style={{ borderColor: 'var(--color-sidebar-border)' }}>
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative w-8 h-8 rounded shrink-0 flex items-center justify-center overflow-hidden">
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
            <h1 className="font-semibold text-xs tracking-wide text-white truncate">Campus IMS</h1>
            <p className="text-[11px] truncate" style={{ color: 'var(--color-fg-muted)' }}>Stock Registry</p>
          </div>
        </div>
      </div>

      {/* Navigation groups */}
      <nav className="flex-1 px-3 py-3 overflow-y-auto" aria-label="Main navigation">
        {navGroups.map((group) => (
          <div key={group.heading} className="mb-4">
            <p
              className="px-2 mb-1 text-[10px] font-semibold uppercase tracking-wider select-none"
              style={{ color: 'var(--color-fg-muted)' }}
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
                        'flex items-center gap-2.5 px-2 py-1.5 text-[13px] font-medium rounded transition-colors',
                        isActive
                          ? 'text-white'
                          : 'hover:text-white hover:bg-white/5',
                      ].join(' ')}
                      style={{
                        color: isActive ? 'var(--color-sidebar-fg-active)' : 'var(--color-sidebar-fg)',
                        backgroundColor: isActive ? 'var(--color-sidebar-active-bg)' : undefined,
                      }}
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

      {/* Module status footer */}
      <div className="px-4 py-3 border-t" style={{ borderColor: 'var(--color-sidebar-border)' }}>
        <div className="flex items-center justify-between text-[11px]" style={{ color: 'var(--color-fg-muted)' }}>
          <span className="text-slate-400 font-medium">Inventory Module</span>
          <span className="inline-flex items-center gap-1.5 text-[10px] text-emerald-400 font-medium">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            Active
          </span>
        </div>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile hamburger toggle */}
      <button
        type="button"
        className="lg:hidden fixed top-3 left-3 z-50 p-1.5 rounded border bg-white text-gray-700 hover:bg-gray-100 focus:ring-2 focus:ring-blue-500"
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
          className="fixed inset-0 z-30 bg-black/40 lg:hidden"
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
