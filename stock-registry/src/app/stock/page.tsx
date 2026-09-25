'use client';

import React from 'react';
import StatusBadge from '@/components/ui/StatusBadge';
import DataTable from '@/components/ui/DataTable';

type StockStatus = 'critical' | 'low-stock' | 'in-stock';

interface StockItem {
  id: string;
  name: string;
  sku: string;
  currentStock: number;
  minThreshold: number;
  unit: string;
  status: StockStatus;
}

const rawStockData = [
  { id: '1', name: 'Portland Cement', sku: 'CIV-001', currentStock: 45, minThreshold: 50, unit: 'bags' },
  { id: '2', name: 'Red Clay Bricks', sku: 'CIV-002', currentStock: 1200, minThreshold: 500, unit: 'pieces' },
  { id: '3', name: 'Copper Wire 2.5mm', sku: 'ELE-001', currentStock: 0, minThreshold: 20, unit: 'meters' },
  { id: '4', name: 'PVC Pipes 4inch', sku: 'PLB-001', currentStock: 15, minThreshold: 25, unit: 'pieces' },
  { id: '5', name: 'White Emulsion Paint', sku: 'CIV-003', currentStock: 8, minThreshold: 10, unit: 'litres' },
  { id: '6', name: 'LED Tube Lights', sku: 'ELE-002', currentStock: 150, minThreshold: 30, unit: 'pieces' },
  { id: '7', name: 'Sand Fine Grade', sku: 'CIV-004', currentStock: 0, minThreshold: 100, unit: 'cubic meters' },
  { id: '8', name: 'GI Pipes 2inch', sku: 'PLB-002', currentStock: 35, minThreshold: 20, unit: 'pieces' },
];

function computeStatus(currentStock: number, minThreshold: number): StockStatus {
  if (currentStock === 0) return 'critical';
  if (currentStock <= minThreshold) return 'low-stock';
  return 'in-stock';
}

const stockData: StockItem[] = rawStockData.map((item) => ({
  ...item,
  status: computeStatus(item.currentStock, item.minThreshold),
}));

const columns = [
  { key: 'name', label: 'Item Name' },
  { key: 'sku', label: 'SKU' },
  { key: 'currentStock', label: 'Current Stock' },
  { key: 'minThreshold', label: 'Min Threshold' },
  { key: 'unit', label: 'Unit' },
  { key: 'status', label: 'Status' },
];

export default function StockPage() {
  return (
    <div>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Stock Registry</h1>
        <p className="text-sm text-gray-500">
          Manage inventory levels, track thresholds, and monitor low-stock alerts
        </p>
      </div>

      <div className="mb-6">
        <input
          type="text"
          placeholder="Search items by name, SKU, or department..."
          readOnly
          className="w-full max-w-md rounded-lg bg-gray-100 px-4 py-2 text-sm text-gray-700 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      <DataTable
        columns={columns}
        data={stockData}
        renderCell={(key, value) => {
          if (key === 'status') {
            return <StatusBadge status={value} />;
          }
          return undefined;
        }}
      />
    </div>
  );
}
