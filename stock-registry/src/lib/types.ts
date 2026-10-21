/**
 * Core Domain Types for IITGN Stock Registry Subsystem
 */

export interface DirectoryUser {
  id: string;
  name: string;
  email: string;
  title: string;
  department?: string;
}

export interface Department {
  id: string;
  name: string;
  parentId: string | null;
  areaCode?: string;
  description?: string;
  children?: Department[];
}

export interface DepartmentNode extends Department {
  children: DepartmentNode[];
}

export type StockStatus = 'critical' | 'low-stock' | 'in-stock';

export function computeStockStatus(currentStock: number, minThreshold: number): StockStatus {
  if (currentStock <= 0) return 'critical';
  if (currentStock <= minThreshold) return 'low-stock';
  return 'in-stock';
}

export interface ConsumableItem {
  id: string;
  name: string;
  sku: string;
  category?: string;
  currentStock: number;
  minThreshold: number;
  reorderQty?: number;
  unit: string;
  unitCost?: number;
  moduleId: string;
  departmentName?: string;
  location?: string;
  status?: StockStatus;
  updatedAt?: string;
}

export type AssetStatus =
  | 'ACTIVE'
  | 'IN_REPAIR'
  | 'RETIRED'
  | 'LOST'
  | 'DECOMMISSIONED'
  | 'DISPOSED';

export interface Asset {
  id: string;
  assetTag: string;
  name: string;
  category?: string;
  serialNumber: string;
  moduleId: string;
  departmentName?: string;
  location?: string;
  purchaseDate?: string;
  purchaseCost?: number;
  status: AssetStatus;
  nextMaintenanceDate?: string | null;
  notes?: string;
  createdAt?: string;
}

export type TransactionType = 'RESTOCK' | 'ISSUE' | 'ADJUST' | 'SCRAP';

export interface StockTransaction {
  id: string;
  itemId: string;
  type: TransactionType;
  quantity: number;
  balanceBefore?: number;
  balanceAfter: number;
  performedBy: string;
  referenceId?: string;
  notes?: string;
  note?: string;
  createdAt: string;
}

export interface StockAlert {
  id: string;
  itemId: string;
  itemName: string;
  sku: string;
  moduleId: string;
  departmentName?: string;
  currentStock: number;
  minThreshold: number;
  unit: string;
  severity: 'CRITICAL' | 'WARNING';
  message: string;
  timestamp: string;
}
