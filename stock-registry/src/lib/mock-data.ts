/**
 * Shared mock stock data used by API route handlers during development.
 * TODO: Remove this file once real database queries are implemented.
 */

export interface StockItem {
  id: string;
  name: string;
  sku: string;
  currentStock: number;
  minThreshold: number;
  unit: string;
  unitCost: number;
  moduleId: string;
}

export const MOCK_STOCK_ITEMS: StockItem[] = [
  {
    id: 'item-001',
    name: 'Portland Pozzolana Cement (50kg)',
    sku: 'CIV-001',
    currentStock: 45,
    minThreshold: 50,
    unit: 'bags',
    unitCost: 350.00,
    moduleId: 'mod-masonry',
  },
  {
    id: 'item-002',
    name: 'Red Clay Bricks',
    sku: 'CIV-002',
    currentStock: 1200,
    minThreshold: 500,
    unit: 'pieces',
    unitCost: 8.50,
    moduleId: 'mod-masonry',
  },
  {
    id: 'item-003',
    name: 'Copper Wire 2.5mm',
    sku: 'ELE-001',
    currentStock: 0,
    minThreshold: 20,
    unit: 'meters',
    unitCost: 45.00,
    moduleId: 'mod-wiring',
  },
  {
    id: 'item-004',
    name: 'PVC Pipes 4-inch',
    sku: 'PLB-001',
    currentStock: 15,
    minThreshold: 25,
    unit: 'pieces',
    unitCost: 220.00,
    moduleId: 'mod-plumbing',
  },
  {
    id: 'item-005',
    name: 'White Emulsion Paint',
    sku: 'CIV-003',
    currentStock: 8,
    minThreshold: 10,
    unit: 'litres',
    unitCost: 180.00,
    moduleId: 'mod-painting',
  },
  {
    id: 'item-006',
    name: 'LED Tube Light 36W',
    sku: 'ELE-002',
    currentStock: 150,
    minThreshold: 30,
    unit: 'pieces',
    unitCost: 320.00,
    moduleId: 'mod-fixtures',
  },
  {
    id: 'item-007',
    name: 'Fine River Sand',
    sku: 'CIV-004',
    currentStock: 0,
    minThreshold: 100,
    unit: 'cubic meters',
    unitCost: 1200.00,
    moduleId: 'mod-masonry',
  },
  {
    id: 'item-008',
    name: 'GI Pipes 2-inch',
    sku: 'PLB-002',
    currentStock: 35,
    minThreshold: 20,
    unit: 'pieces',
    unitCost: 480.00,
    moduleId: 'mod-plumbing',
  },
];

/**
 * In-memory transaction ledger (development stand-in for the MySQL stock_transactions table).
 * Route handlers append to this array; tests may inspect or pre-populate it.
 */
export interface LedgerEntry {
  id: string;
  itemId: string;
  type: 'ISSUE' | 'RESTOCK' | 'ADJUST' | 'SCRAP';
  quantity: number;
  balanceBefore: number;
  balanceAfter: number;
  performedBy: string;
  referenceId?: string;
  notes?: string;
  createdAt: string;
}

export const MOCK_LEDGER: LedgerEntry[] = [];
