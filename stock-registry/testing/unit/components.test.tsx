/**
 * Unit tests — presentational UI components (src/components/ui)
 *
 * Components are rendered to static HTML with react-dom/server and the markup
 * is checked for the content and semantics the pages rely on.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import StatusBadge from '../../src/components/ui/StatusBadge';
import type { StatusType } from '../../src/components/ui/StatusBadge';
import MetricCard from '../../src/components/ui/MetricCard';
import EmptyState from '../../src/components/ui/EmptyState';
import DataTable from '../../src/components/ui/DataTable';
import StockHealthDonut from '../../src/components/ui/StockHealthDonut';

const render = (el: React.ReactElement) => renderToStaticMarkup(el);
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('StatusBadge', () => {
  const expected: [StatusType, string, string][] = [
    ['critical', 'Critical', 'danger'],
    ['overdue', 'Overdue', 'danger'],
    ['low-stock', 'Low Stock', 'warning'],
    ['pending', 'Pending', 'warning'],
    ['in-stock', 'In Stock', 'success'],
    ['completed', 'Completed', 'success'],
    ['active', 'Active', 'success'],
  ];
  for (const [status, label, tone] of expected) {
    it(`${status} renders "${label}" in the ${tone} palette`, () => {
      const html = render(<StatusBadge status={status} />);
      assert.equal(text(html), label);
      assert.match(html, new RegExp(`bg-${tone}-50 text-${tone}-700`));
    });
  }

  it('children override the default label', () => {
    assert.equal(text(render(<StatusBadge status="critical">0 left</StatusBadge>)), '0 left');
  });

  it('unknown status falls back to a neutral badge showing the raw value', () => {
    const html = render(<StatusBadge status={'archived' as StatusType} />);
    assert.equal(text(html), 'archived');
    assert.match(html, /bg-gray-100/);
  });
});

describe('MetricCard', () => {
  it('shows title, value and subtitle', () => {
    assert.equal(text(render(<MetricCard title="Low stock" value={7} subtitle="items" />)), 'Low stock 7 items');
  });

  it('renders no trend pill or subtitle when omitted', () => {
    const html = render(<MetricCard title="T" value="V" />);
    assert.ok(!html.includes('<svg'));
    assert.ok(!html.includes('<p'));
  });

  for (const [trend, tone] of [['up', 'success'], ['down', 'danger'], ['neutral', 'gray']] as const) {
    it(`trend "${trend}" uses the ${tone} colour and an icon`, () => {
      const html = render(<MetricCard title="T" value={1} trend={trend} />);
      assert.match(html, new RegExp(`bg-${tone}-(50|100)`));
      assert.equal((html.match(/<svg/g) ?? []).length, 1);
      assert.equal(text(html), `T ${trend} 1`);
    });
  }
});

describe('EmptyState', () => {
  it('renders title and description', () => {
    assert.equal(text(render(<EmptyState title="Nothing here" description="Add an item" />)), 'Nothing here Add an item');
  });

  it('renders a call-to-action link only when both label and href are given', () => {
    assert.match(render(<EmptyState title="t" description="d" actionLabel="Add" actionHref="/stock" />), /<a [^>]*href="\/stock"[^>]*>Add<\/a>/);
    assert.ok(!render(<EmptyState title="t" description="d" actionLabel="Add" />).includes('<a'));
    assert.ok(!render(<EmptyState title="t" description="d" actionHref="/stock" />).includes('<a'));
  });
});

describe('DataTable', () => {
  const columns = [
    { key: 'name', label: 'Name' },
    { key: 'stock', label: 'Stock' },
  ];

  it('renders a header cell per column', () => {
    const html = render(<DataTable columns={columns} data={[]} />);
    assert.equal((html.match(/<th /g) ?? []).length, 2);
    assert.match(html, /scope="col"[^>]*>Name<\/th>/);
  });

  it('shows the empty message spanning all columns', () => {
    const html = render(<DataTable columns={columns} data={[]} emptyMessage="No consumables" />);
    assert.match(html, /colSpan="2"[^>]*>No consumables</);
  });

  it('renders rows, using an em dash for missing values', () => {
    const html = render(<DataTable columns={columns} data={[{ id: 1, name: 'Cement', stock: 0 }, { id: 2, name: 'Sand' }]} />);
    assert.equal((html.match(/<tr/g) ?? []).length, 3);
    assert.match(text(html), /Cement 0 Sand —/);
  });

  it('column render functions receive value, row and index', () => {
    const cols = [{ key: 'name', label: 'Name', render: (v: string, _row: unknown, i: number) => <b>{`${i}:${v}`}</b> }];
    assert.match(render(<DataTable columns={cols} data={[{ name: 'A' }, { name: 'B' }]} />), /<b>0:A<\/b>.*<b>1:B<\/b>/);
  });

  it('renderCell overrides cells and falls back when it returns undefined', () => {
    const html = render(
      <DataTable columns={columns} data={[{ name: 'Cement', stock: 5 }]} renderCell={(key, v) => (key === 'stock' ? `${v} bags` : undefined)} />
    );
    assert.match(text(html), /Cement 5 bags/);
  });
});

describe('StockHealthDonut', () => {
  it('summarises counts in an accessible label and the centre readout', () => {
    const html = render(<StockHealthDonut counts={{ good: 6, low: 3, critical: 1 }} />);
    assert.match(html, /aria-label="Stock health: 6 good, 3 low, 1 critical of 10 consumables"/);
    assert.match(text(html), /\b10 consumables\b/);
  });

  it('each arc has a hover tooltip with count and share', () => {
    const html = render(<StockHealthDonut counts={{ good: 6, low: 3, critical: 1 }} />);
    assert.match(html, /<title>Good: 6 \(60%\)<\/title>.*<title>Low: 3 \(30%\)<\/title>.*<title>Critical: 1 \(10%\)<\/title>/);
  });

  it('draws one arc per non-empty segment', () => {
    const arcs = (counts: { good: number; low: number; critical: number }) =>
      (render(<StockHealthDonut counts={counts} />).match(/<circle/g) ?? []).length - 1; // minus the track
    assert.equal(arcs({ good: 6, low: 3, critical: 1 }), 3);
    assert.equal(arcs({ good: 5, low: 0, critical: 0 }), 1);
    assert.equal(arcs({ good: 0, low: 0, critical: 0 }), 0);
  });

  it('percentages: whole numbers, one decimal below 10%, 0% for an empty registry', () => {
    assert.match(text(render(<StockHealthDonut counts={{ good: 2, low: 1, critical: 0 }} />)), /67%.*33%.*0%/);
    assert.match(text(render(<StockHealthDonut counts={{ good: 19, low: 1, critical: 0 }} />)), /95%.*5\.0%/);
    assert.match(text(render(<StockHealthDonut counts={{ good: 0, low: 0, critical: 0 }} />)), /0%.*0%.*0%/);
  });

  it('legend links filter the stock page by status', () => {
    const html = render(<StockHealthDonut counts={{ good: 1, low: 1, critical: 1 }} />);
    for (const status of ['in-stock', 'low-stock', 'critical']) assert.ok(html.includes(`href="/stock?status=${status}"`));
  });

  it('loading state hides arcs and numbers', () => {
    const html = render(<StockHealthDonut counts={{ good: 1, low: 1, critical: 1 }} loading />);
    assert.match(html, /aria-label="Loading stock health"/);
    assert.equal((html.match(/<circle/g) ?? []).length, 1);
    assert.match(text(html), /Loading…/);
  });
});
