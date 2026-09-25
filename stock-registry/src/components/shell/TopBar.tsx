'use client';

import React from 'react';

export default function TopBar() {
  return (
    <header
      className="h-14 flex items-center justify-between px-4 sm:px-6 shrink-0"
      style={{
        backgroundColor: 'var(--color-surface)',
        borderBottom: '1px solid var(--color-border)',
      }}
    >
      {/* Left: current page / module context */}
      <div className="flex items-center gap-2.5 min-w-0">
        {/* Spacer for mobile hamburger button */}
        <div className="w-8 lg:hidden shrink-0" aria-hidden="true" />
        <h2
          className="text-sm font-semibold truncate"
          style={{ color: 'var(--color-fg)' }}
        >
          Stock Registry &amp; Alert System
        </h2>
      </div>

      {/* Center: global search (presentational preview) */}
      <div className="hidden md:flex flex-1 justify-center px-4 max-w-md mx-auto">
        <div className="relative w-full">
          <svg
            className="absolute inset-y-0 left-2.5 my-auto w-3.5 h-3.5 pointer-events-none"
            style={{ color: 'var(--color-fg-muted)' }}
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
            type="search"
            placeholder="Search stock, departments…"
            aria-label="Global search (presentational preview)"
            title="Global search across modules is a presentational preview"
            className="w-full pl-8 pr-3 py-1.5 text-[13px] rounded border bg-transparent placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 hover:border-gray-400 transition-colors"
            style={{
              borderColor: 'var(--color-border)',
              color: 'var(--color-fg)',
            }}
          />
        </div>
      </div>

      {/* Right: notifications + user profile for Eshaan Jaiswal */}
      <div className="flex items-center gap-3">
        {/* Notification bell (presentational preview) */}
        <button
          type="button"
          className="relative p-1.5 rounded hover:bg-gray-100 focus:ring-2 focus:ring-blue-500 transition-colors"
          aria-label="Notifications (3 active alerts — alert drawer is a presentational preview)"
          title="Notification drawer is a presentational preview"
        >
          <svg
            className="w-5 h-5"
            style={{ color: 'var(--color-fg-muted)' }}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            aria-hidden="true"
          >
            <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 01-3.46 0" />
          </svg>
          {/* Unread indicator */}
          <span
            className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full"
            style={{ backgroundColor: 'var(--color-danger)' }}
            aria-hidden="true"
          />
        </button>

        {/* User profile: Eshaan Jaiswal */}
        <div className="flex items-center gap-2.5 pl-1">
          <div className="text-xs text-right hidden sm:block">
            <p className="font-medium leading-tight" style={{ color: 'var(--color-fg)' }}>
              Eshaan Jaiswal
            </p>
            <p className="text-[11px] leading-tight" style={{ color: 'var(--color-fg-muted)' }}>
              Module User
            </p>
          </div>
          <div
            className="h-8 w-8 rounded-full text-white flex items-center justify-center text-xs font-semibold shrink-0 select-none"
            style={{ backgroundColor: 'var(--color-primary)' }}
            aria-label="User avatar: Eshaan Jaiswal"
            role="img"
          >
            EJ
          </div>
        </div>
      </div>
    </header>
  );
}

export { TopBar };
