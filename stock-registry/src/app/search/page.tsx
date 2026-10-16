'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import type { SearchResultItem } from '@/app/api/search/route';
import EmptyState from '@/components/ui/EmptyState';

function SearchResultsContent() {
  const searchParams = useSearchParams();
  const q = searchParams?.get('q') || '';

  const [queryInput, setQueryInput] = useState(q);
  const [results, setResults] = useState<{
    consumables: SearchResultItem[];
    assets: SearchResultItem[];
    departments: SearchResultItem[];
    people: SearchResultItem[];
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<'all' | 'consumables' | 'assets' | 'departments' | 'people'>('all');

  useEffect(() => {
    setQueryInput(q);
  }, [q]);

  useEffect(() => {
    let cancelled = false;
    async function executeSearch() {
      if (!q.trim()) {
        setResults(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q.trim())}`);
        if (res.ok) {
          const data = await res.json();
          if (!cancelled) {
            setResults(data.results);
          }
        }
      } catch (err) {
        console.error('Search failed', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    executeSearch();
    return () => {
      cancelled = true;
    };
  }, [q]);

  const total = results
    ? results.consumables.length +
      results.assets.length +
      results.departments.length +
      results.people.length
    : 0;

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Institute Search</h1>
        <p className="text-sm text-gray-500 mt-1">
          Search consumables, assets, departments, and team members.
        </p>
      </div>

      {/* Query Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (queryInput.trim()) {
            window.location.href = `/search?q=${encodeURIComponent(queryInput.trim())}`;
          }
        }}
        className="flex gap-2"
      >
        <div className="relative flex-1">
          <svg
            className="absolute inset-y-0 left-3 my-auto w-4 h-4 text-gray-400 pointer-events-none"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
          >
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            type="search"
            value={queryInput}
            onChange={(e) => setQueryInput(e.target.value)}
            placeholder="Search stock, equipment tags, serial numbers, departments, staff…"
            className="w-full pl-9 pr-4 py-2 text-sm rounded-lg border border-gray-300 focus:ring-2 focus:ring-blue-500 bg-white"
          />
        </div>
        <button
          type="submit"
          className="px-5 py-2 rounded-lg bg-blue-600 text-white font-semibold text-sm hover:bg-blue-700 shadow-sm transition-colors"
        >
          Search
        </button>
      </form>

      {/* Results Header & Tabs */}
      {q && (
        <div className="border-b border-gray-200">
          <div className="flex items-center justify-between pb-3">
            <p className="text-xs text-gray-500">
              {loading ? (
                'Searching institute database…'
              ) : (
                <>
                  Found <span className="font-bold text-gray-900">{total}</span> results for &ldquo;{q}&rdquo;
                </>
              )}
            </p>
          </div>

          <nav className="flex space-x-6 text-xs font-semibold">
            {[
              { id: 'all', label: 'All Results', count: total },
              { id: 'consumables', label: 'Consumables', count: results?.consumables.length ?? 0 },
              { id: 'assets', label: 'Assets', count: results?.assets.length ?? 0 },
              { id: 'departments', label: 'Departments', count: results?.departments.length ?? 0 },
              { id: 'people', label: 'Team', count: results?.people.length ?? 0 },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveCategory(tab.id as any)}
                className={`pb-3 border-b-2 flex items-center gap-1.5 transition-colors ${
                  activeCategory === tab.id
                    ? 'border-blue-600 text-blue-600'
                    : 'border-transparent text-gray-500 hover:text-gray-700'
                }`}
              >
                <span>{tab.label}</span>
                <span className="text-[10px] font-mono bg-gray-100 px-1.5 py-0.2 rounded-full text-gray-600">
                  {tab.count}
                </span>
              </button>
            ))}
          </nav>
        </div>
      )}

      {/* Results List */}
      {loading ? (
        <div className="p-8 text-center text-sm text-gray-500">Searching...</div>
      ) : total === 0 && q ? (
        <div className="p-8 bg-white rounded-lg border border-gray-200">
          <EmptyState
            title="No matches found"
            description={`We couldn't find any stock items, assets, departments, or personnel matching "${q}".`}
          />
        </div>
      ) : results ? (
        <div className="space-y-6">
          {/* Consumables section */}
          {(activeCategory === 'all' || activeCategory === 'consumables') &&
            results.consumables.length > 0 && (
              <div className="bg-white rounded-lg border border-gray-200 p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b pb-2">
                  <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <span>Consumables</span>
                    <span className="text-xs font-mono text-gray-400">({results.consumables.length})</span>
                  </h2>
                </div>
                <div className="divide-y divide-gray-100">
                  {results.consumables.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="py-3 flex items-center justify-between hover:bg-gray-50 px-2 rounded-md transition-colors"
                    >
                      <div>
                        <p className="font-semibold text-sm text-gray-900 hover:text-blue-600">{item.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{item.subtitle}</p>
                      </div>
                      {item.badge && (
                        <span
                          className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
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
              </div>
            )}

          {/* Assets section */}
          {(activeCategory === 'all' || activeCategory === 'assets') &&
            results.assets.length > 0 && (
              <div className="bg-white rounded-lg border border-gray-200 p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b pb-2">
                  <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <span>Assets</span>
                    <span className="text-xs font-mono text-gray-400">({results.assets.length})</span>
                  </h2>
                </div>
                <div className="divide-y divide-gray-100">
                  {results.assets.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="py-3 flex items-center justify-between hover:bg-gray-50 px-2 rounded-md transition-colors"
                    >
                      <div>
                        <p className="font-semibold text-sm text-gray-900 hover:text-purple-600">{item.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{item.subtitle}</p>
                      </div>
                      {item.badge && (
                        <span
                          className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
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
              </div>
            )}

          {/* Departments section */}
          {(activeCategory === 'all' || activeCategory === 'departments') &&
            results.departments.length > 0 && (
              <div className="bg-white rounded-lg border border-gray-200 p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b pb-2">
                  <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <span>Departments</span>
                    <span className="text-xs font-mono text-gray-400">({results.departments.length})</span>
                  </h2>
                </div>
                <div className="divide-y divide-gray-100">
                  {results.departments.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="py-3 flex items-center justify-between hover:bg-gray-50 px-2 rounded-md transition-colors"
                    >
                      <div>
                        <p className="font-semibold text-sm text-gray-900 hover:text-blue-600">{item.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{item.subtitle}</p>
                      </div>
                      {item.badge && (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  ))}
                </div>
              </div>
            )}

          {/* People section */}
          {(activeCategory === 'all' || activeCategory === 'people') &&
            results.people.length > 0 && (
              <div className="bg-white rounded-lg border border-gray-200 p-5 shadow-xs space-y-3">
                <div className="flex items-center justify-between border-b pb-2">
                  <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                    <span>Team Members</span>
                    <span className="text-xs font-mono text-gray-400">({results.people.length})</span>
                  </h2>
                </div>
                <div className="divide-y divide-gray-100">
                  {results.people.map((item) => (
                    <Link
                      key={item.id}
                      href={item.href}
                      className="py-3 flex items-center justify-between hover:bg-gray-50 px-2 rounded-md transition-colors"
                    >
                      <div>
                        <p className="font-semibold text-sm text-gray-900 hover:text-blue-600">{item.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{item.subtitle}</p>
                      </div>
                      <span className="text-xs font-medium px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                        {item.badge}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
        </div>
      ) : null}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-gray-500">Loading search…</div>}>
      <SearchResultsContent />
    </Suspense>
  );
}
