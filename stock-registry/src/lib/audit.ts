import pool from './db';
import type { AuditLogEntry, AuditActionType } from './types';
import { RowDataPacket } from 'mysql2';

declare global {
  // eslint-disable-next-line no-var
  var __memoryAuditLogs: AuditLogEntry[] | undefined;
}

const SEED_AUDIT_LOGS: AuditLogEntry[] = [
  {
    id: 'aud-001',
    action: 'STOCK_RESTOCK',
    entityType: 'STOCK_ITEM',
    entityId: 'item-cement',
    entityName: 'Portland Pozzolana Cement 50kg Bag',
    performedBy: 'Divyansh Sharma',
    details: 'Restocked 50 Bags (balance: 70 -> 120). PO: PO-2026-0891',
    createdAt: new Date(Date.now() - 3600000 * 24 * 5).toISOString(),
  },
  {
    id: 'aud-002',
    action: 'STOCK_ISSUE',
    entityType: 'STOCK_ITEM',
    entityId: 'item-bricks',
    entityName: 'Standard Red Clay Bricks (1000 pcs pallet)',
    performedBy: 'Divyansh Sharma',
    details: 'Issued 5 Pallets (balance: 20 -> 15). Work Order: WO-CAMPUS-412',
    createdAt: new Date(Date.now() - 3600000 * 24 * 4).toISOString(),
  },
  {
    id: 'aud-003',
    action: 'STOCK_ISSUE',
    entityType: 'STOCK_ITEM',
    entityId: 'item-paint-white',
    entityName: 'Exterior Weathercoat Paint White 20L',
    performedBy: 'Anvit Agarwal',
    details: 'Issued 7 Buckets (balance: 15 -> 8). Work Order: WO-CAMPUS-430',
    createdAt: new Date(Date.now() - 3600000 * 24 * 3).toISOString(),
  },
  {
    id: 'aud-004',
    action: 'TRANSACTION_NOTE_EDITED',
    entityType: 'TRANSACTION',
    entityId: 'txn-003',
    entityName: 'Transaction txn-003 Note',
    performedBy: 'Anvit Agarwal',
    details: 'Updated note for transaction txn-003: Added contractor confirmation reference',
    createdAt: new Date(Date.now() - 3600000 * 24 * 2).toISOString(),
  },
  {
    id: 'aud-005',
    action: 'STOCK_RESTOCK',
    entityType: 'STOCK_ITEM',
    entityId: 'item-wire-copper',
    entityName: 'FR PVC Insulated Copper Wire 2.5 sq mm',
    performedBy: 'GN Sai Krishna',
    details: 'Replenished 25 Rolls (balance: 20 -> 45). PO: PO-2026-0904',
    createdAt: new Date(Date.now() - 3600000 * 18).toISOString(),
  },
  {
    id: 'aud-006',
    action: 'STOCK_SCRAP',
    entityType: 'STOCK_ITEM',
    entityId: 'item-led-tube',
    entityName: '4ft LED Batten Tube Light 20W 6500K',
    performedBy: 'Eshaan Jaiswal',
    details: 'Scrapped 3 Units due to transit crack damage (balance: 15 -> 12)',
    createdAt: new Date(Date.now() - 3600000 * 6).toISOString(),
  },
];

if (!global.__memoryAuditLogs) {
  global.__memoryAuditLogs = [...SEED_AUDIT_LOGS];
}

export interface RecordAuditParams {
  action: AuditActionType | string;
  entityType: 'STOCK_ITEM' | 'TRANSACTION' | 'ASSET' | 'NOTE' | 'CALENDAR_EVENT' | 'SYSTEM' | string;
  entityId: string;
  entityName?: string | null;
  performedBy: string;
  details?: string | null;
}

export async function recordAuditLog(params: RecordAuditParams): Promise<AuditLogEntry> {
  const id = `aud-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const entry: AuditLogEntry = {
    id,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    entityName: params.entityName || null,
    performedBy: params.performedBy || 'Campus Staff',
    details: params.details || null,
    createdAt: new Date().toISOString(),
  };

  // Always keep in-memory copy for instant feedback / fallback
  if (global.__memoryAuditLogs) {
    global.__memoryAuditLogs.unshift(entry);
  }

  // Attempt database persistence
  try {
    await pool.query(
      `INSERT INTO audit_logs (id, action, entity_type, entity_id, entity_name, performed_by, details, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        entry.id,
        entry.action,
        entry.entityType,
        entry.entityId,
        entry.entityName,
        entry.performedBy,
        entry.details,
        // Pass a Date so mysql2 converts it with the same timezone used when reading rows back
        new Date(entry.createdAt),
      ]
    );
  } catch (err) {
    // Database may be offline during sandbox/dev mode — memory fallback active
    console.warn('[AuditLog] Database write skipped, stored in session memory:', (err as Error).message);
  }

  return entry;
}

export interface AuditLogQuery {
  action?: string;
  entityType?: string;
  /** Only entries about this entity (e.g. one asset) */
  entityId?: string;
  search?: string;
  /** Only entries performed by one of these actor strings (names and/or user ids) */
  performedBy?: string[];
  /** Only entries at or after this instant */
  from?: Date;
  /** Only entries at or before this instant */
  to?: Date;
  limit?: number;
}

function hasNarrowingFilters(options?: AuditLogQuery): boolean {
  return Boolean(
    options &&
      ((options.action && options.action !== 'all') ||
        (options.entityType && options.entityType !== 'all') ||
        options.entityId ||
        options.search ||
        options.performedBy?.length ||
        options.from ||
        options.to)
  );
}

export async function getAuditLogs(options?: AuditLogQuery): Promise<AuditLogEntry[]> {
  const limit = options?.limit || 100;

  try {
    let sql = `
      SELECT id, action, entity_type AS entityType, entity_id AS entityId,
             entity_name AS entityName, performed_by AS performedBy,
             details, created_at AS createdAt
      FROM audit_logs
      WHERE 1=1
    `;
    const params: any[] = [];

    if (options?.action && options.action !== 'all') {
      sql += ' AND action = ?';
      params.push(options.action);
    }

    if (options?.entityType && options.entityType !== 'all') {
      sql += ' AND entity_type = ?';
      params.push(options.entityType);
    }

    if (options?.entityId) {
      sql += ' AND entity_id = ?';
      params.push(options.entityId);
    }

    if (options?.search) {
      sql += ' AND (entity_name LIKE ? OR performed_by LIKE ? OR details LIKE ? OR entity_id LIKE ? OR action LIKE ?)';
      const term = `%${options.search}%`;
      params.push(term, term, term, term, term);
    }

    if (options?.performedBy?.length) {
      sql += ` AND performed_by IN (${options.performedBy.map(() => '?').join(', ')})`;
      params.push(...options.performedBy);
    }

    if (options?.from) {
      sql += ' AND created_at >= ?';
      params.push(options.from);
    }

    if (options?.to) {
      sql += ' AND created_at <= ?';
      params.push(options.to);
    }

    sql += ' ORDER BY created_at DESC, id DESC LIMIT ?';
    params.push(limit);

    const [rows] = await pool.query<RowDataPacket[]>(sql, params);
    // An empty, unfiltered table falls through to the in-memory seed log for demos.
    // A filtered query that matches nothing is a real (empty) answer.
    if (rows && (rows.length > 0 || hasNarrowingFilters(options))) {
      return rows.map((r: any) => ({
        id: r.id,
        action: r.action,
        entityType: r.entityType,
        entityId: r.entityId,
        entityName: r.entityName,
        performedBy: r.performedBy,
        details: r.details,
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
      }));
    }
  } catch (err) {
    console.warn('[AuditLog] Database read fallback to in-memory store:', (err as Error).message);
  }

  // Fallback to in-memory logs
  let logs = global.__memoryAuditLogs ? [...global.__memoryAuditLogs] : [...SEED_AUDIT_LOGS];

  if (options?.action && options.action !== 'all') {
    logs = logs.filter((l) => l.action === options.action);
  }
  if (options?.entityType && options.entityType !== 'all') {
    logs = logs.filter((l) => l.entityType === options.entityType);
  }
  if (options?.entityId) {
    logs = logs.filter((l) => l.entityId === options.entityId);
  }
  if (options?.search) {
    const q = options.search.toLowerCase();
    logs = logs.filter(
      (l) =>
        (l.entityName && l.entityName.toLowerCase().includes(q)) ||
        l.performedBy.toLowerCase().includes(q) ||
        (l.details && l.details.toLowerCase().includes(q)) ||
        l.entityId.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q)
    );
  }
  if (options?.performedBy?.length) {
    const actors = new Set(options.performedBy);
    logs = logs.filter((l) => actors.has(l.performedBy));
  }
  if (options?.from) {
    const fromMs = options.from.getTime();
    logs = logs.filter((l) => new Date(l.createdAt).getTime() >= fromMs);
  }
  if (options?.to) {
    const toMs = options.to.getTime();
    logs = logs.filter((l) => new Date(l.createdAt).getTime() <= toMs);
  }

  return logs.slice(0, limit);
}

/** Distinct actor strings that appear in the audit log, for the user filter. */
export async function getAuditActors(): Promise<string[]> {
  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT DISTINCT performed_by AS performedBy FROM audit_logs ORDER BY performed_by ASC'
    );
    if (rows.length > 0) return rows.map((r: any) => String(r.performedBy));
  } catch (err) {
    console.warn('[AuditLog] Actor list fallback to in-memory store:', (err as Error).message);
  }
  const logs = global.__memoryAuditLogs ?? SEED_AUDIT_LOGS;
  return Array.from(new Set(logs.map((l) => l.performedBy))).sort();
}
