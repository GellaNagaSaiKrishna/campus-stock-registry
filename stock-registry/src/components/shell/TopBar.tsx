'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from '@/lib/session-context';
import type { SearchResultItem } from '@/app/api/search/route';
import { userInitials } from '@/lib/users';

export default function TopBar() {
  const router = useRouter();
  const { user, isSuperAdmin, allUsers, switchUser } = useSession();

  // Search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{
    consumables: SearchResultItem[];
    assets: SearchResultItem[];
    departments: SearchResultItem[];
    people: SearchResultItem[];
  } | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  // User switcher dropdown state
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);

  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  // Keyboard shortcut (Ctrl+K or /) to focus search
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.ctrlKey && e.key.toLowerCase() === 'k') || (e.key === '/' && document.activeElement?.tagName !== 'INPUT')) {
        e.preventDefault();
        searchInputRef.current?.focus();
        setIsDropdownOpen(true);
      }
      if (e.key === 'Escape') {
        setIsDropdownOpen(false);
        setIsUserMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Debounced search query
  useEffect(() => {
    if (!searchQuery.trim()) {
      setSearchResults(null);
      setIsSearching(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearching(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(searchQuery.trim())}`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.results);
          setIsDropdownOpen(true);
        }
      } catch (err) {
        console.error('Search query error', err);
      } finally {
        setIsSearching(false);
      }
    }, 200);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Click outside listener
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (searchContainerRef.current && !searchContainerRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(event.target as Node)) {
        setIsUserMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      setIsDropdownOpen(false);
      router.push(`/search?q=${encodeURIComponent(searchQuery.trim())}`);
    }
  };

  const totalResultsCount = searchResults
    ? searchResults.consumables.length +
      searchResults.assets.length +
      searchResults.departments.length +
      searchResults.people.length
    : 0;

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

      {/* Center: Smart Search */}
      <div ref={searchContainerRef} className="flex-1 max-w-lg mx-4 relative">
        <form onSubmit={handleSearchSubmit}>
          <div className="relative">
            <svg
              className="absolute inset-y-0 left-2.5 my-auto w-4 h-4 pointer-events-none text-gray-400"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8" />
              <path d="M21 21l-4.35-4.35" />
            </svg>
            <input
              ref={searchInputRef}
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onFocus={() => {
                if (searchQuery.trim()) setIsDropdownOpen(true);
              }}
              placeholder="Search stock, assets, departments, people… (Ctrl+K)"
              aria-label="Smart institute search"
              className="w-full pl-9 pr-16 py-1.5 text-xs rounded-lg border bg-gray-50/70 hover:bg-white placeholder:text-gray-400 focus:bg-white focus:ring-2 focus:ring-blue-500 transition-all"
              style={{
                borderColor: 'var(--color-border)',
                color: 'var(--color-fg)',
              }}
            />
            <div className="absolute inset-y-0 right-2 flex items-center gap-1 pointer-events-none">
              {isSearching ? (
                <span className="text-[10px] text-blue-600 font-medium animate-pulse">Searching…</span>
              ) : (
                <kbd className="hidden sm:inline-block px-1.5 py-0.5 text-[10px] font-mono text-gray-400 bg-gray-100 rounded border border-gray-200">
                  Ctrl+K
                </kbd>
              )}
            </div>
          </div>
        </form>

        {/* Live Search Dropdown */}
        {isDropdownOpen && searchQuery.trim() && (
          <div
            className="absolute left-0 right-0 top-full mt-1.5 max-h-[28rem] overflow-y-auto rounded-lg shadow-xl border bg-white p-2 divide-y divide-gray-100 text-xs"
            style={{ borderColor: 'var(--color-border)' }}
          >
            {totalResultsCount === 0 && !isSearching ? (
              <div className="py-6 px-4 text-center text-gray-500">
                <p className="font-medium">No results found for &ldquo;{searchQuery}&rdquo;</p>
                <p className="text-[11px] text-gray-400 mt-1">
                  Try searching for item names (cement, wire), tags (LAND-MOW-001), departments (Civil), or people.
                </p>
              </div>
            ) : (
              <>
                {/* Consumables Category */}
                {searchResults && searchResults.consumables.length > 0 && (
                  <div className="py-1.5">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400 flex items-center justify-between">
                      <span>Consumable Inventory</span>
                      <span className="font-mono text-[9px] bg-blue-50 text-blue-700 px-1.5 py-0.2 rounded">
                        {searchResults.consumables.length}
                      </span>
                    </div>
                    {searchResults.consumables.map((item) => (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={() => setIsDropdownOpen(false)}
                        className="flex items-center justify-between px-2.5 py-2 rounded-md hover:bg-gray-50 transition-colors group"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-medium text-gray-900 group-hover:text-blue-600 truncate">{item.title}</p>
                          <p className="text-[11px] text-gray-500 truncate">{item.subtitle}</p>
                        </div>
                        {item.badge && (
                          <span
                            className={`shrink-0 text-[10px] font-medium px-2 py-0.5 rounded-full ${
                              item.badgeVariant === 'danger'
                                ? 'bg-red-50 text-red-700 border border-red-200'
                                : item.badgeVariant === 'warning'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-green-50 text-green-700 border border-green-200'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                )}

                {/* Assets Category */}
                {searchResults && searchResults.assets.length > 0 && (
                  <div className="py-1.5">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400 flex items-center justify-between">
                      <span>Assets</span>
                      <span className="font-mono text-[9px] bg-purple-50 text-purple-700 px-1.5 py-0.2 rounded">
                        {searchResults.assets.length}
                      </span>
                    </div>
                    {searchResults.assets.map((item) => (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={() => setIsDropdownOpen(false)}
                        className="flex items-center justify-between px-2.5 py-2 rounded-md hover:bg-gray-50 transition-colors group"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-medium text-gray-900 group-hover:text-blue-600 truncate">{item.title}</p>
                          <p className="text-[11px] text-gray-500 truncate">{item.subtitle}</p>
                        </div>
                        {item.badge && (
                          <span
                            className={`shrink-0 text-[10px] font-medium px-2 py-0.5 rounded-full ${
                              item.badgeVariant === 'success'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : item.badgeVariant === 'warning'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                )}

                {/* Departments Category */}
                {searchResults && searchResults.departments.length > 0 && (
                  <div className="py-1.5">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400 flex items-center justify-between">
                      <span>Departments &amp; Sub-departments</span>
                      <span className="font-mono text-[9px] bg-emerald-50 text-emerald-700 px-1.5 py-0.2 rounded">
                        {searchResults.departments.length}
                      </span>
                    </div>
                    {searchResults.departments.map((item) => (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={() => setIsDropdownOpen(false)}
                        className="flex items-center justify-between px-2.5 py-2 rounded-md hover:bg-gray-50 transition-colors group"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-medium text-gray-900 group-hover:text-blue-600 truncate">{item.title}</p>
                          <p className="text-[11px] text-gray-500 truncate">{item.subtitle}</p>
                        </div>
                        {item.badge && (
                          <span className="shrink-0 text-[10px] font-medium px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    ))}
                  </div>
                )}

                {/* People Category */}
                {searchResults && searchResults.people.length > 0 && (
                  <div className="py-1.5">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400 flex items-center justify-between">
                      <span>People &amp; Team</span>
                      <span className="font-mono text-[9px] bg-amber-50 text-amber-700 px-1.5 py-0.2 rounded">
                        {searchResults.people.length}
                      </span>
                    </div>
                    {searchResults.people.map((item) => (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={() => setIsDropdownOpen(false)}
                        className="flex items-center justify-between px-2.5 py-2 rounded-md hover:bg-gray-50 transition-colors group"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-medium text-gray-900 group-hover:text-blue-600 truncate">{item.title}</p>
                          <p className="text-[11px] text-gray-500 truncate">{item.subtitle}</p>
                        </div>
                        <span className="shrink-0 text-[10px] font-medium px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                          {item.badge}
                        </span>
                      </Link>
                    ))}
                  </div>
                )}

                {/* View Full Page link */}
                <div className="pt-2">
                  <Link
                    href={`/search?q=${encodeURIComponent(searchQuery.trim())}`}
                    onClick={() => setIsDropdownOpen(false)}
                    className="block text-center py-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800 hover:underline"
                  >
                    View all results for &ldquo;{searchQuery}&rdquo; &rarr;
                  </Link>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* Right: Acting As User Switcher (No notification bell - removed per prompt!) */}
      <div className="flex items-center gap-3">
        <div ref={userMenuRef} className="relative">
          <button
            type="button"
            onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
            className="flex items-center gap-2 p-1.5 rounded-lg border border-gray-200 hover:border-blue-400 hover:bg-blue-50/40 transition-colors focus:outline-none focus:ring-2 focus:ring-blue-500"
            aria-expanded={isUserMenuOpen}
            aria-haspopup="true"
            title="Click to switch user account and test RBAC privileges"
          >
            <div
              className={`h-7 w-7 rounded-full text-white flex items-center justify-center text-xs font-semibold shrink-0 select-none ${
                isSuperAdmin ? 'bg-red-600' : 'bg-blue-600'
              }`}
            >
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
                {isSuperAdmin ? 'Super Admin' : user.title}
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
                <p className="text-[10px] text-blue-700 font-medium mt-1">
                  Role: {isSuperAdmin ? 'Admin' : 'Staff'}
                </p>
              </div>

              <div className="py-1">
                <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-gray-400">
                  Switch User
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
                        <span
                          className={`shrink-0 text-[9px] font-semibold px-1.5 py-0.5 rounded ${
                            u.role === 'super_admin'
                              ? 'bg-red-100 text-red-700'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {u.role === 'super_admin' ? 'ADMIN' : 'STAFF'}
                        </span>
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
