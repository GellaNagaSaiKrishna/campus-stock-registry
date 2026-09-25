import MetricCard from '@/components/ui/MetricCard';
import EmptyState from '@/components/ui/EmptyState';

export default function DashboardPage() {
  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
      <p className="text-sm text-gray-500 mb-6">Overview of stock registry and alerts</p>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <MetricCard title="Total Items" value={156} />
        <MetricCard title="Low Stock Alerts" value={8} trend="up" />
        <MetricCard title="Transactions Today" value={23} />
        <MetricCard title="Departments" value={5} />
      </div>

      <section className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Recent Alerts</h2>
        <EmptyState
          title="No critical alerts"
          description="All stock levels are within acceptable thresholds."
        />
      </section>
    </div>
  );
}
