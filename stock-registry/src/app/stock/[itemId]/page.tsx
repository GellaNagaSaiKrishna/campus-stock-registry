import Link from "next/link";
import StatusBadge from "@/components/ui/StatusBadge";
import MetricCard from "@/components/ui/MetricCard";

// TODO: Fetch real item data from database using params.itemId
const mockItem = {
  id: "item-cement",
  name: "Portland Cement",
  sku: "CIV-001",
  currentStock: 45,
  minThreshold: 50,
  reorderQty: 100,
  unit: "bags",
  unitCost: 350.0,
  moduleName: "Masonry",
};

const mockTransactions = [
  {
    id: "txn-001",
    type: "RESTOCK",
    quantity: 200,
    balanceBefore: 45,
    balanceAfter: 245,
    performedBy: "Divyansh Sharma",
    notes: "Quarterly cement restock",
    createdAt: "2026-09-10",
  },
  {
    id: "txn-002",
    type: "ISSUE",
    quantity: 50,
    balanceBefore: 245,
    balanceAfter: 195,
    performedBy: "Anvit Aggarwal",
    notes: "Library renovation project",
    createdAt: "2026-09-12",
  },
  {
    id: "txn-003",
    type: "ISSUE",
    quantity: 100,
    balanceBefore: 195,
    balanceAfter: 95,
    performedBy: "Eshaan Jaiswal",
    notes: "Hostel block C repairs",
    createdAt: "2026-09-14",
  },
  {
    id: "txn-004",
    type: "SCRAP",
    quantity: 50,
    balanceBefore: 95,
    balanceAfter: 45,
    performedBy: "Sai Krishna",
    notes: "Expired batch — moisture damage",
    createdAt: "2026-09-15",
  },
];

const typeColors: Record<string, string> = {
  RESTOCK: "bg-success-50 text-success-700",
  ISSUE: "bg-warning-50 text-warning-700",
  ADJUST: "bg-gray-100 text-gray-700",
  SCRAP: "bg-danger-50 text-danger-700",
};

export default function ItemDetailPage() {
  const status =
    mockItem.currentStock === 0
      ? "critical"
      : mockItem.currentStock <= mockItem.minThreshold
      ? "low-stock"
      : "in-stock";

  return (
    <div>
      {/* Back link */}
      <Link
        href="/stock"
        className="text-sm text-blue-600 hover:text-blue-800 mb-4 inline-block"
      >
        ← Back to Stock Registry
      </Link>

      {/* Item header */}
      <div className="flex items-center gap-3 mb-6">
        <h1 className="text-2xl font-bold text-gray-900">{mockItem.name}</h1>
        <StatusBadge status={status} />
      </div>
      <p className="text-sm text-gray-500 mb-6">
        SKU: {mockItem.sku} · Module: {mockItem.moduleName}
      </p>

      {/* Metric cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        <MetricCard
          title="Current Stock"
          value={`${mockItem.currentStock} ${mockItem.unit}`}
        />
        <MetricCard
          title="Min Threshold"
          value={`${mockItem.minThreshold} ${mockItem.unit}`}
        />
        <MetricCard
          title="Unit Cost"
          value={`₹${mockItem.unitCost.toFixed(2)}`}
        />
        <MetricCard
          title="Reorder Qty"
          value={`${mockItem.reorderQty} ${mockItem.unit}`}
        />
      </div>

      {/* Transaction history */}
      <h2 className="text-lg font-semibold text-gray-900 mb-4">
        Transaction History
      </h2>
      <div className="bg-white rounded-lg border border-gray-200 overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-50 border-b border-gray-200">
              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">
                Date
              </th>
              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">
                Type
              </th>
              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">
                Quantity
              </th>
              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">
                Balance
              </th>
              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">
                Performed By
              </th>
              <th className="text-left px-4 py-3 text-xs font-medium text-gray-500 uppercase tracking-wider">
                Notes
              </th>
            </tr>
          </thead>
          <tbody>
            {mockTransactions.map((txn) => (
              <tr
                key={txn.id}
                className="border-b border-gray-200 hover:bg-gray-50"
              >
                <td className="px-4 py-3 text-sm text-gray-900">
                  {txn.createdAt}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      typeColors[txn.type] || "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {txn.type}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm text-gray-900">
                  {txn.quantity}
                </td>
                <td className="px-4 py-3 text-sm text-gray-500">
                  {txn.balanceBefore} → {txn.balanceAfter}
                </td>
                <td className="px-4 py-3 text-sm text-gray-900">
                  {txn.performedBy}
                </td>
                <td className="px-4 py-3 text-sm text-gray-500">
                  {txn.notes}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
