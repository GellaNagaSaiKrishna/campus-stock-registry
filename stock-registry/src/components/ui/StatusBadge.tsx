'use client';

import React from 'react';

export type StatusType =
  | 'low-stock'
  | 'critical'
  | 'in-stock'
  | 'pending'
  | 'overdue'
  | 'completed'
  | 'active';

export interface StatusBadgeProps {
  status: StatusType;
  className?: string;
  children?: React.ReactNode;
}

/**
 * Semantic status colours:
 * - Red (danger):  critical, overdue — zero stock, blocked
 * - Amber (warning): low-stock, pending — below threshold, due soon
 * - Green (success): in-stock, completed, active — healthy, approved
 */
const STATUS_CONFIG: Record<
  StatusType,
  { label: string; classes: string }
> = {
  critical: {
    label: 'Critical',
    classes: 'bg-danger-50 text-danger-700',
  },
  overdue: {
    label: 'Overdue',
    classes: 'bg-danger-50 text-danger-700',
  },
  'low-stock': {
    label: 'Low Stock',
    classes: 'bg-warning-50 text-warning-700',
  },
  pending: {
    label: 'Pending',
    classes: 'bg-warning-50 text-warning-700',
  },
  'in-stock': {
    label: 'In Stock',
    classes: 'bg-success-50 text-success-700',
  },
  completed: {
    label: 'Completed',
    classes: 'bg-success-50 text-success-700',
  },
  active: {
    label: 'Active',
    classes: 'bg-success-50 text-success-700',
  },
};

export default function StatusBadge({
  status,
  className = '',
  children,
}: StatusBadgeProps) {
  const config = STATUS_CONFIG[status] || {
    label: status,
    classes: 'bg-gray-100 text-gray-700',
  };

  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${config.classes} ${className}`.trim()}
    >
      {children ?? config.label}
    </span>
  );
}
