import Link from 'next/link';
import MetricCard from '@/components/ui/MetricCard';
import StatusBadge from '@/components/ui/StatusBadge';

/** Mock alert data derived from stock items that are below threshold or at zero. */
const alerts = [
  { id: 'item-003', name: 'Copper Wire 2.5mm', sku: 'ELE-001', currentStock: 0, minThreshold: 20, unit: 'meters', status: 'critical' as const, department: 'Wiring' },
  { id: 'item-007', name: 'Sand Fine Grade', sku: 'CIV-004', currentStock: 0, minThreshold: 100, unit: 'cubic meters', status: 'critical' as const, department: 'Masonry' },
  { id: 'item-001', name: 'Portland Cement', sku: 'CIV-001', currentStock: 45, minThreshold: 50, unit: 'bags', status: 'low-stock' as const, department: 'Masonry' },
  { id: 'item-004', name: 'PVC Pipes 4inch', sku: 'PLB-001', currentStock: 15, minThreshold: 25, unit: 'pieces', status: 'low-stock' as const, department: 'Plumbing' },
  { id: 'item-005', name: 'White Emulsion Paint', sku: 'CIV-003', currentStock: 8, minThreshold: 10, unit: 'litres', status: 'low-stock' as const, department: 'Painting' },
];

export default function DashboardPage() {
  const criticalCount = alerts.filter((a) => a.status === 'critical').length;
  const lowStockCount = alerts.filter((a) => a.status === 'low-stock').length;

  return (
    <div>
      <h1 className="text-xl font-bold" style={{ color: 'var(--color-fg)' }}>Dashboard</h1>
      <p className="text-sm mb-6" style={{ color: 'var(--color-fg-muted)' }}>Overview of stock registry and alerts</p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        <MetricCard title="Total Items" value={8} />
        <MetricCard title="Critical" value={criticalCount} trend="up" />
        <MetricCard title="Low Stock" value={lowStockCount} trend="up" />
        <MetricCard title="Departments" value={5} />
      </div>

      <section
        className="rounded border"
        style={{ borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface)' }}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b" style={{ borderColor: 'var(--color-border)' }}>
          <h2 className="text-sm font-semibold" style={{ color: 'var(--color-fg)' }}>Active Alerts</h2>
          <Link
            href="/stock?status=critical"
            className="text-xs font-medium hover:underline focus:ring-2 focus:ring-blue-500 rounded px-1"
            style={{ color: 'var(--color-primary)' }}
          >
            View stock registry
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr style={{ backgroundColor: 'var(--color-page-bg)' }}>
                <th className="text-left px-4 py-2 text-xs font-semibold uppercase tracking-wider border-b" style={{ color: 'var(--color-fg-muted)', borderColor: 'var(--color-border)' }}>Item</th>
                <th className="text-left px-4 py-2 text-xs font-semibold uppercase tracking-wider border-b" style={{ color: 'var(--color-fg-muted)', borderColor: 'var(--color-border)' }}>SKU</th>
                <th className="text-left px-4 py-2 text-xs font-semibold uppercase tracking-wider border-b" style={{ color: 'var(--color-fg-muted)', borderColor: 'var(--color-border)' }}>Dept</th>
                <th className="text-right px-4 py-2 text-xs font-semibold uppercase tracking-wider border-b" style={{ color: 'var(--color-fg-muted)', borderColor: 'var(--color-border)' }}>Stock</th>
                <th className="text-right px-4 py-2 text-xs font-semibold uppercase tracking-wider border-b" style={{ color: 'var(--color-fg-muted)', borderColor: 'var(--color-border)' }}>Threshold</th>
                <th className="text-left px-4 py-2 text-xs font-semibold uppercase tracking-wider border-b" style={{ color: 'var(--color-fg-muted)', borderColor: 'var(--color-border)' }}>Status</th>
              </tr>
            </thead>
            <tbody>
              {alerts.map((item) => (
                <tr key={item.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-2 font-medium border-b" style={{ color: 'var(--color-fg)', borderColor: 'var(--color-border)' }}>{item.name}</td>
                  <td className="px-4 py-2 border-b" style={{ color: 'var(--color-fg-muted)', borderColor: 'var(--color-border)' }}>{item.sku}</td>
                  <td className="px-4 py-2 border-b" style={{ color: 'var(--color-fg-muted)', borderColor: 'var(--color-border)' }}>{item.department}</td>
                  <td className="px-4 py-2 text-right tabular-nums border-b" style={{ color: 'var(--color-fg)', borderColor: 'var(--color-border)' }}>{item.currentStock} {item.unit}</td>
                  <td className="px-4 py-2 text-right tabular-nums border-b" style={{ color: 'var(--color-fg-muted)', borderColor: 'var(--color-border)' }}>{item.minThreshold}</td>
                  <td className="px-4 py-2 border-b" style={{ borderColor: 'var(--color-border)' }}><StatusBadge status={item.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
