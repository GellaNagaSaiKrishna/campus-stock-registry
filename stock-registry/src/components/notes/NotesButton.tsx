'use client';

import React from 'react';

interface NotesButtonProps {
  onClick: () => void;
  count?: number;
  /** "icon" for table rows, "button" for page headers */
  variant?: 'icon' | 'button';
}

function IconNotes() {
  return (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
    </svg>
  );
}

export default function NotesButton({ onClick, count = 0, variant = 'icon' }: NotesButtonProps) {
  const label = count > 0 ? `Open notes (${count})` : 'Open notes';

  if (variant === 'button') {
    return (
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md text-gray-700 bg-white hover:bg-gray-50 border border-gray-300 shadow-2xs transition-colors"
        aria-label={label}
      >
        <IconNotes />
        Notes
        {count > 0 && <span className="text-gray-500 font-mono">{count}</span>}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex items-center gap-1 px-1.5 py-1 rounded text-xs transition-colors mr-1 ${
        count > 0 ? 'text-blue-700 hover:bg-blue-50' : 'text-gray-500 hover:text-gray-800 hover:bg-gray-100'
      }`}
      title={label}
      aria-label={label}
    >
      <IconNotes />
      {count > 0 && <span className="font-mono text-[11px]">{count}</span>}
    </button>
  );
}
