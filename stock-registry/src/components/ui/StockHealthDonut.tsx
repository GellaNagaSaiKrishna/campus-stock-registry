'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import type { StockStatus } from '@/lib/types';

export interface StockHealthCounts {
  good: number;
  low: number;
  critical: number;
}

interface Segment {
  key: keyof StockHealthCounts;
  status: StockStatus;
  label: string;
  description: string;
  color: string;
  icon: React.ReactNode;
}

// Reserved status palette (good / warning / critical); never reused for series.
const SEGMENTS: Segment[] = [
  {
    key: 'good',
    status: 'in-stock',
    label: 'Good',
    description: 'Above safety threshold',
    color: '#0ca30c',
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />,
  },
  {
    key: 'low',
    status: 'low-stock',
    label: 'Low',
    description: 'At or below threshold',
    color: '#fab219',
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />,
  },
  {
    key: 'critical',
    status: 'critical',
    label: 'Critical',
    description: 'Out of stock',
    color: '#d03b3b',
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />,
  },
];

const SIZE = 184;
const STROKE = 22;
const RADIUS = (SIZE - STROKE) / 2 - 4;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const GAP = 2; // surface gap between adjacent segments, in px of arc

function pct(part: number, total: number): string {
  if (total === 0) return '0%';
  const value = (part / total) * 100;
  return `${value < 10 && value > 0 ? value.toFixed(1) : Math.round(value)}%`;
}

export default function StockHealthDonut({ counts, loading = false }: { counts: StockHealthCounts; loading?: boolean }) {
  const [hovered, setHovered] = useState<keyof StockHealthCounts | null>(null);
  const total = counts.good + counts.low + counts.critical;
  const visible = SEGMENTS.filter((s) => counts[s.key] > 0);

  // Lay segments out clockwise from 12 o'clock
  let offset = 0;
  const arcs = visible.map((s) => {
    const length = (counts[s.key] / total) * CIRCUMFERENCE;
    const drawn = visible.length > 1 ? Math.max(length - GAP, 0.5) : length;
    const arc = { segment: s, dash: `${drawn} ${CIRCUMFERENCE - drawn}`, dashOffset: -offset };
    offset += length;
    return arc;
  });

  const active = hovered ? SEGMENTS.find((s) => s.key === hovered)! : null;

  return (
    <div className="flex flex-col sm:flex-row items-center gap-6">
      <div className="relative shrink-0" style={{ width: SIZE, height: SIZE }}>
        <svg
          width={SIZE}
          height={SIZE}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          role="img"
          aria-label={
            loading
              ? 'Loading stock health'
              : `Stock health: ${counts.good} good, ${counts.low} low, ${counts.critical} critical of ${total} consumables`
          }
        >
          <g transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}>
            {/* Track */}
            <circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} fill="none" stroke="#f1f1ee" strokeWidth={STROKE} />
            {!loading &&
              arcs.map(({ segment, dash, dashOffset }) => (
                <circle
                  key={segment.key}
                  cx={SIZE / 2}
                  cy={SIZE / 2}
                  r={RADIUS}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={hovered === segment.key ? STROKE + 4 : STROKE}
                  strokeDasharray={dash}
                  strokeDashoffset={dashOffset}
                  opacity={hovered && hovered !== segment.key ? 0.35 : 1}
                  className="cursor-pointer transition-all duration-150"
                  onMouseEnter={() => setHovered(segment.key)}
                  onMouseLeave={() => setHovered(null)}
                >
                  <title>{`${segment.label}: ${counts[segment.key]} (${pct(counts[segment.key], total)})`}</title>
                </circle>
              ))}
          </g>
        </svg>

        {/* Centre readout: total by default, the hovered segment otherwise */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none text-center">
          {loading ? (
            <span className="text-xs text-gray-400">Loading…</span>
          ) : active ? (
            <>
              <span className="text-2xl font-bold text-gray-900">{counts[active.key]}</span>
              <span className="text-xs font-semibold text-gray-700">{active.label}</span>
              <span className="text-[11px] text-gray-500">{pct(counts[active.key], total)} of items</span>
            </>
          ) : (
            <>
              <span className="text-2xl font-bold text-gray-900">{total}</span>
              <span className="text-[11px] text-gray-500">consumables</span>
            </>
          )}
        </div>
      </div>

      {/* Legend (doubles as the table view) */}
      <ul className="w-full space-y-1.5" aria-label="Stock health breakdown">
        {SEGMENTS.map((s) => (
          <li key={s.key}>
            <Link
              href={`/stock?status=${s.status}`}
              onMouseEnter={() => setHovered(counts[s.key] > 0 ? s.key : null)}
              onMouseLeave={() => setHovered(null)}
              onFocus={() => setHovered(counts[s.key] > 0 ? s.key : null)}
              onBlur={() => setHovered(null)}
              className={`flex items-center gap-3 px-3 py-2 rounded-lg border transition-colors ${
                hovered === s.key ? 'bg-gray-50 border-gray-300' : 'border-gray-100 hover:bg-gray-50'
              }`}
            >
              <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ backgroundColor: s.color }} aria-hidden="true" />
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke={s.color} strokeWidth={2} aria-hidden="true">
                {s.icon}
              </svg>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-gray-900">{s.label}</span>
                <span className="block text-[11px] text-gray-500">{s.description}</span>
              </span>
              <span className="text-right">
                <span className="block text-sm font-bold text-gray-900 font-mono">{loading ? '…' : counts[s.key]}</span>
                <span className="block text-[11px] text-gray-500">{loading ? '' : pct(counts[s.key], total)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
