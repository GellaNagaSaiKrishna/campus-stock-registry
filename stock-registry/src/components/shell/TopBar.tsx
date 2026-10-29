'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useSession } from '@/lib/session-context';
import { userInitials } from '@/lib/users';

export default function TopBar() {
  const { user, allUsers, switchUser } = useSession();

  // User switcher dropdown state
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Escape closes the user menu
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setIsUserMenuOpen(false);
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Click outside listener
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <header
      className="h-14 flex items-center justify-between px-4 sm:px-6 shrink-0 relative z-30"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderBottom: '1px solid var(--color-border)',
      }}
    >
      {/* Left: current page / module context */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="w-8 lg:hidden shrink-0" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-semibold truncate leading-tight" style={{ color: 'var(--color-fg)' }}>
            Stock Registry
          </h2>
        </div>
      </div>

      {/* Right: Acting User Profile / Switcher */}
      <div className="flex items-center gap-3">
        <div ref={userMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
            className="flex items-center gap-2 p-1.5 rounded-lg border border-gray-200 hover:border-blue-400 hover:bg-blue-50/40 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
            aria-expanded={isUserMenuOpen}
            aria-haspopup="true"
            title="Active user account"
          >
            <div className="h-7 w-7 rounded-full text-white bg-blue-600 flex items-center justify-center text-xs font-semibold shrink-0 select-none">
              {userInitials(user.id)}
            </div>
            <div className="text-left hidden sm:block max-w-[140px]">
              <div className="flex items-center gap-1.5">
                <p className="font-semibold text-xs leading-none text-gray-900 truncate">{user.name}</p>
                <svg className="w-3 h-3 text-gray-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </div>
              <p className="text-[10px] text-gray-500 truncate mt-0.5">
                {user.title}
              </p>
            </div>
          </button>

          {/* User Switcher Dropdown */}
          {isUserMenuOpen && (
            <div
              className="absolute right-0 top-full mt-2 w-72 rounded-lg shadow-xl border bg-white p-2 text-xs divide-y divide-gray-100 z-50 animate-in fade-in"
              style={{ borderColor: 'var(--color-border)' }}
            >
              <div className="px-3 py-2 bg-blue-50/60 rounded-md mb-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-900">Current User</span>
                <p className="text-xs font-semibold text-gray-900 mt-1">{user.name}</p>
                <p className="text-[11px] text-gray-500">{user.email}</p>
              </div>

              <div className="py-1">
                <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Switch Active User
                </p>
                <div className="max-h-64 overflow-y-auto space-y-0.5">
                  {allUsers.map((u) => {
                    const isSelected = u.id === user.id;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          switchUser(u.id);
                          setIsUserMenuOpen(false);
                        }}
                        className={`w-full text-left px-2.5 py-2 rounded flex items-center justify-between transition-colors ${
                          isSelected
                            ? 'bg-blue-100/70 text-blue-950 font-semibold'
                            : 'hover:bg-gray-50 text-gray-800'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <p className="truncate text-xs">{u.name}</p>
                          <p className="text-[10px] text-gray-500 truncate">{u.title}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
