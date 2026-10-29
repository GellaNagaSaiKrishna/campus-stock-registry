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
  deletedAt?: string | null;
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
  updatedAt?: string;
}

export interface RecycledItem extends ConsumableItem {
  deletedAt: string;
  daysRemaining: number;
}

export interface RecycledNote extends EntityNote {
  entityName?: string | null;
  deletedAt: string;
  daysRemaining: number;
}

export interface RecycledTransaction extends StockTransaction {
  itemName?: string | null;
  unit?: string | null;
  /** True when the parent stock item is itself in the Recycle Bin */
  itemDeleted?: boolean;
  deletedAt: string;
  daysRemaining: number;
}

export type AuditActionType =
  | 'STOCK_RESTOCK'
  | 'STOCK_ISSUE'
  | 'STOCK_ADJUST'
  | 'STOCK_SCRAP'
  | 'STOCK_CREATED'
  | 'STOCK_UPDATED'
  | 'STOCK_RECYCLED'
  | 'STOCK_RESTORED'
  | 'STOCK_PERMANENTLY_DELETED'
  | 'RECYCLE_BIN_EMPTIED'
  | 'TRANSACTION_NOTE_EDITED'
  | 'TRANSACTION_UPDATED'
  | 'TRANSACTION_RECYCLED'
  | 'TRANSACTION_RESTORED'
  | 'TRANSACTION_PERMANENTLY_DELETED'
  | 'ITEM_NOTE_POSTED'
  | 'ITEM_NOTE_EDITED'
  | 'ITEM_NOTE_PINNED'
  | 'ITEM_NOTE_UNPINNED'
  | 'ITEM_NOTE_RECYCLED'
  | 'ITEM_NOTE_RESTORED'
  | 'ITEM_NOTE_PERMANENTLY_DELETED'
  | 'CALENDAR_EVENT_CREATED'
  | 'CALENDAR_EVENT_UPDATED'
  | 'CALENDAR_EVENT_COMPLETED'
  | 'CALENDAR_EVENT_REOPENED'
  | 'CALENDAR_EVENT_RECYCLED'
  | 'CALENDAR_EVENT_RESTORED'
  | 'CALENDAR_EVENT_PERMANENTLY_DELETED'
  | 'ASSET_CREATED'
  | 'ASSET_UPDATED'
  | 'ASSET_STATUS_CHANGED'
  | 'ASSET_DELETED'
  | 'ASSET_MAINTENANCE_LOGGED'
  | 'ASSET_SERVICE_SCHEDULED'
  | 'ASSET_SERVICE_RESCHEDULED'
  | 'ASSET_SERVICE_CANCELLED';

export interface AuditLogEntry {
  id: string;
  action: AuditActionType | string;
  entityType: 'STOCK_ITEM' | 'TRANSACTION' | 'ASSET' | 'NOTE' | 'CALENDAR_EVENT' | 'SYSTEM' | string;
  entityId: string;
  entityName?: string | null;
  performedBy: string;
  details?: string | null;
  createdAt: string;
}

/** Entities that can carry a notes thread */
export type NoteEntityType = 'STOCK_ITEM' | 'ASSET';

export interface EntityNote {
  id: string;
  entityType: NoteEntityType;
  entityId: string;
  authorId: string;
  authorName: string;
  content: string;
  isPinned: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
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
  reorderQty?: number;
  unit: string;
  severity: 'CRITICAL' | 'WARNING';
  message: string;
  timestamp: string;
}
