'use client';

import React from 'react';

export default function TopBar() {
  return (
    <header className="h-16 bg-white border-b border-gray-200 flex items-center justify-between px-6 flex-shrink-0">
      <div className="flex items-center space-x-4">
        <span className="text-xs font-semibold px-2.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
          SuperApp IMS
        </span>
        <span className="text-sm font-medium text-gray-700">Stock Registry & Alert System</span>
      </div>
      <div className="flex items-center space-x-4">
        <div className="text-xs text-right">
          <p className="font-medium text-gray-900">IIT Gandhinagar</p>
          <p className="text-gray-500">Campus Infrastructure</p>
        </div>
        <div className="h-8 w-8 rounded-full bg-blue-600 text-white flex items-center justify-center text-xs font-bold">
          IIT
        </div>
      </div>
    </header>
  );
}

export { TopBar };
