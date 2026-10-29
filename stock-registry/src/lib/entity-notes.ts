import pool from './db';
import { recordAuditLog } from './audit';
import type { EntityNote, NoteEntityType, RecycledNote } from './types';
import { RowDataPacket } from 'mysql2';

/**
 * Item Notes
 *
 * Discussion threads attached to an individual consumable (STOCK_ITEM) or
 * durable asset (ASSET) — e.g. "Why was this restocked?" followed by the
 * answer. Notes can be pinned to the top of the thread, and deleted notes are
 * held in the 30-day Recycle Bin. Every change is written to the Audit Log.
 *
 * MySQL is the source of truth; when it is unreachable (sandbox/dev mode) the
 * functions fall back to an in-memory store, mirroring audit.ts.
 */

declare global {
  // eslint-disable-next-line no-var
  var __memoryEntityNotes: EntityNote[] | undefined;
}

if (!global.__memoryEntityNotes) {
  global.__memoryEntityNotes = [];
}

const RETENTION_DAYS = 30;

export const NOTE_ENTITY_TYPES: NoteEntityType[] = ['STOCK_ITEM', 'ASSET'];

export function isNoteEntityType(value: unknown): value is NoteEntityType {
  return typeof value === 'string' && NOTE_ENTITY_TYPES.includes(value as NoteEntityType);
}

const ENTITY_LABELS: Record<NoteEntityType, string> = {
  STOCK_ITEM: 'consumable',
  ASSET: 'asset',
};

const noteSelect = `
  SELECT n.id, n.entity_type AS entityType, n.entity_id AS entityId,
         n.author_id AS authorId, n.author_name AS authorName,
         n.content, n.is_pinned AS isPinned,
         n.created_at AS createdAt, n.updated_at AS updatedAt,
         n.deleted_at AS deletedAt
  FROM entity_notes n
`;

function toIso(value: unknown): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

function mapNoteRow(r: any): EntityNote {
  return {
    id: r.id,
    entityType: r.entityType,
    entityId: r.entityId,
    authorId: r.authorId,
    authorName: r.authorName,
    content: r.content,
    isPinned: Boolean(r.isPinned),
    createdAt: toIso(r.createdAt),
    updatedAt: toIso(r.updatedAt),
    deletedAt: r.deletedAt ? toIso(r.deletedAt) : null,
  };
}

function excerpt(text: string, max = 100): string {
  return text.length > max ? `${text.slice(0, max)}...` : text;
}

function daysRemaining(deletedAt: string): number {
  const elapsedDays = Math.floor((Date.now() - new Date(deletedAt).getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(0, RETENTION_DAYS - elapsedDays);
}

/** Run a database operation, falling back to the in-memory store when MySQL is unreachable. */
async function withFallback<T>(label: string, dbFn: () => Promise<T>, memoryFn: () => T): Promise<T> {
  try {
    return await dbFn();
  } catch (err) {
    console.warn(`[EntityNotes] ${label}: database unavailable, using session memory:`, (err as Error).message);
    return memoryFn();
  }
}

function memoryStore(): EntityNote[] {
  if (!global.__memoryEntityNotes) global.__memoryEntityNotes = [];
  return global.__memoryEntityNotes;
}

/** Look up the display name of the consumable or asset a note belongs to. */
export async function resolveEntityName(entityType: NoteEntityType, entityId: string): Promise<string> {
  try {
    const table = entityType === 'ASSET' ? 'assets' : 'stock_items';
    const [rows] = await pool.query<RowDataPacket[]>(`SELECT name FROM ${table} WHERE id = ? LIMIT 1`, [entityId]);
    if (rows.length > 0) return rows[0].name;
  } catch {
    // fall through to the raw id
  }
  return entityId;
}

/** Active (non-deleted) notes for one consumable or asset, oldest first. */
export async function getEntityNotes(entityType: NoteEntityType, entityId: string): Promise<EntityNote[]> {
  return withFallback(
    'read',
    async () => {
      const [rows] = await pool.query<RowDataPacket[]>(
        `${noteSelect}
         WHERE n.entity_type = ? AND n.entity_id = ? AND n.deleted_at IS NULL
         ORDER BY n.created_at ASC, n.id ASC`,
        [entityType, entityId]
      );
      return rows.map(mapNoteRow);
    },
    () =>
      memoryStore()
        .filter((n) => n.entityType === entityType && n.entityId === entityId && !n.deletedAt)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
  );
}

/** Active note counts keyed by entity id, for showing counts in inventory tables. */
export async function getEntityNoteCounts(entityType: NoteEntityType): Promise<Record<string, number>> {
  return withFallback(
    'count',
    async () => {
      const [rows] = await pool.query<RowDataPacket[]>(
        `SELECT entity_id AS entityId, COUNT(*) AS total
         FROM entity_notes
         WHERE entity_type = ? AND deleted_at IS NULL
         GROUP BY entity_id`,
        [entityType]
      );
      return Object.fromEntries(rows.map((r: any) => [r.entityId, Number(r.total)]));
    },
    () => {
      const counts: Record<string, number> = {};
      memoryStore()
        .filter((n) => n.entityType === entityType && !n.deletedAt)
        .forEach((n) => {
          counts[n.entityId] = (counts[n.entityId] || 0) + 1;
        });
      return counts;
    }
  );
}

/** Fetch a single note, including soft-deleted ones. */
export async function getEntityNote(noteId: string): Promise<EntityNote | null> {
  return withFallback(
    'get',
    async () => {
      const [rows] = await pool.query<RowDataPacket[]>(`${noteSelect} WHERE n.id = ? LIMIT 1`, [noteId]);
      return rows.length > 0 ? mapNoteRow(rows[0]) : null;
    },
    () => memoryStore().find((n) => n.id === noteId) || null
  );
}

export async function createEntityNote(data: {
  entityType: NoteEntityType;
  entityId: string;
  authorId: string;
  authorName: string;
  content: string;
}): Promise<EntityNote> {
  const id = `note-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
  const content = data.content.trim();
  const now = new Date().toISOString();

  const note = await withFallback(
    'create',
    async () => {
      await pool.query(
        `INSERT INTO entity_notes (id, entity_type, entity_id, author_id, author_name, content, is_pinned)
         VALUES (?, ?, ?, ?, ?, ?, 0)`,
        [id, data.entityType, data.entityId, data.authorId, data.authorName, content]
      );
      const [rows] = await pool.query<RowDataPacket[]>(`${noteSelect} WHERE n.id = ? LIMIT 1`, [id]);
      return mapNoteRow(rows[0]);
    },
    () => {
      const memoryNote: EntityNote = {
        id,
        entityType: data.entityType,
        entityId: data.entityId,
        authorId: data.authorId,
        authorName: data.authorName,
        content,
        isPinned: false,
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      };
      memoryStore().push(memoryNote);
      return memoryNote;
    }
  );

  const entityName = await resolveEntityName(data.entityType, data.entityId);
  await recordAuditLog({
    action: 'ITEM_NOTE_POSTED',
    entityType: 'NOTE',
    entityId: note.id,
    entityName: `Note on ${entityName}`,
    performedBy: data.authorName,
    details: `Posted on ${ENTITY_LABELS[data.entityType]} "${entityName}": "${excerpt(content)}"`,
  });

  return note;
}

/**
 * Edit a note's content and/or pin state. Returns null when the note does not
 * exist or is in the Recycle Bin.
 */
export async function updateEntityNote(
  noteId: string,
  data: { content?: string; isPinned?: boolean },
  performedBy: string
): Promise<EntityNote | null> {
  const existing = await getEntityNote(noteId);
  if (!existing || existing.deletedAt) return null;

  const nextContent = data.content !== undefined ? data.content.trim() : existing.content;
  const nextPinned = data.isPinned !== undefined ? data.isPinned : existing.isPinned;
  const contentChanged = nextContent !== existing.content;
  const pinChanged = nextPinned !== existing.isPinned;

  if (!contentChanged && !pinChanged) return existing;

  const updated = await withFallback(
    'update',
    async () => {
      await pool.query(
        'UPDATE entity_notes SET content = ?, is_pinned = ? WHERE id = ?',
        [nextContent, nextPinned ? 1 : 0, noteId]
      );
      const [rows] = await pool.query<RowDataPacket[]>(`${noteSelect} WHERE n.id = ? LIMIT 1`, [noteId]);
      return mapNoteRow(rows[0]);
    },
    () => {
      const found = memoryStore().find((n) => n.id === noteId)!;
      found.content = nextContent;
      found.isPinned = nextPinned;
      found.updatedAt = new Date().toISOString();
      return { ...found };
    }
  );

  const entityName = await resolveEntityName(existing.entityType, existing.entityId);
  if (contentChanged) {
    await recordAuditLog({
      action: 'ITEM_NOTE_EDITED',
      entityType: 'NOTE',
      entityId: noteId,
      entityName: `Note on ${entityName}`,
      performedBy,
      details: `Edited note by ${existing.authorName} from "${excerpt(existing.content)}" to "${excerpt(nextContent)}"`,
    });
  }
  if (pinChanged) {
    await recordAuditLog({
      action: nextPinned ? 'ITEM_NOTE_PINNED' : 'ITEM_NOTE_UNPINNED',
      entityType: 'NOTE',
      entityId: noteId,
      entityName: `Note on ${entityName}`,
      performedBy,
      details: `${nextPinned ? 'Pinned' : 'Unpinned'} note by ${existing.authorName}: "${excerpt(existing.content, 60)}"`,
    });
  }

  return updated;
}

/** Soft-delete a note into the 30-day Recycle Bin. Returns false when not found. */
export async function recycleEntityNote(noteId: string, performedBy: string): Promise<boolean> {
  const existing = await getEntityNote(noteId);
  if (!existing || existing.deletedAt) return false;

  await withFallback(
    'recycle',
    async () => {
      await pool.query('UPDATE entity_notes SET deleted_at = NOW() WHERE id = ?', [noteId]);
    },
    () => {
      const found = memoryStore().find((n) => n.id === noteId);
      if (found) found.deletedAt = new Date().toISOString();
    }
  );

  const entityName = await resolveEntityName(existing.entityType, existing.entityId);
  await recordAuditLog({
    action: 'ITEM_NOTE_RECYCLED',
    entityType: 'NOTE',
    entityId: noteId,
    entityName: `Note on ${entityName}`,
    performedBy,
    details: `Moved note by ${existing.authorName} to Recycle Bin (retained for ${RETENTION_DAYS} days): "${excerpt(existing.content, 60)}"`,
  });

  return true;
}

/** Notes held in the Recycle Bin, newest deletion first. Purges notes past retention. */
export async function getRecycledEntityNotes(): Promise<RecycledNote[]> {
  return withFallback(
    'recycled read',
    async () => {
      await pool.query(
        `DELETE FROM entity_notes WHERE deleted_at IS NOT NULL AND deleted_at < DATE_SUB(NOW(), INTERVAL ${RETENTION_DAYS} DAY)`
      );
      const [rows] = await pool.query<RowDataPacket[]>(`
        SELECT n.id, n.entity_type AS entityType, n.entity_id AS entityId,
               n.author_id AS authorId, n.author_name AS authorName,
               n.content, n.is_pinned AS isPinned,
               n.created_at AS createdAt, n.updated_at AS updatedAt,
               n.deleted_at AS deletedAt,
               COALESCE(s.name, a.name) AS entityName,
               GREATEST(0, ${RETENTION_DAYS} - DATEDIFF(NOW(), n.deleted_at)) AS daysRemaining
        FROM entity_notes n
        LEFT JOIN stock_items s ON n.entity_type = 'STOCK_ITEM' AND s.id = n.entity_id
        LEFT JOIN assets a ON n.entity_type = 'ASSET' AND a.id = n.entity_id
        WHERE n.deleted_at IS NOT NULL
        ORDER BY n.deleted_at DESC
      `);
      return rows.map((r: any) => ({
        ...mapNoteRow(r),
        entityName: r.entityName,
        deletedAt: toIso(r.deletedAt),
        daysRemaining: Number(r.daysRemaining ?? RETENTION_DAYS),
      }));
    },
    () =>
      memoryStore()
        .filter((n) => Boolean(n.deletedAt) && daysRemaining(n.deletedAt!) > 0)
        .map((n) => ({ ...n, entityName: null, deletedAt: n.deletedAt!, daysRemaining: daysRemaining(n.deletedAt!) }))
  );
}

/** Restore a note from the Recycle Bin. Returns false when it is not in the bin. */
export async function restoreEntityNote(noteId: string, performedBy: string): Promise<boolean> {
  const existing = await getEntityNote(noteId);
  if (!existing || !existing.deletedAt) return false;

  await withFallback(
    'restore',
    async () => {
      await pool.query('UPDATE entity_notes SET deleted_at = NULL WHERE id = ?', [noteId]);
    },
    () => {
      const found = memoryStore().find((n) => n.id === noteId);
      if (found) found.deletedAt = null;
    }
  );

  const entityName = await resolveEntityName(existing.entityType, existing.entityId);
  await recordAuditLog({
    action: 'ITEM_NOTE_RESTORED',
    entityType: 'NOTE',
    entityId: noteId,
    entityName: `Note on ${entityName}`,
    performedBy,
    details: `Restored note by ${existing.authorName} from Recycle Bin to the ${ENTITY_LABELS[existing.entityType]}'s notes`,
  });

  return true;
}

/** Permanently delete a single note. */
export async function permanentlyDeleteEntityNote(noteId: string, performedBy: string): Promise<boolean> {
  const existing = await getEntityNote(noteId);
  if (!existing) return false;

  await withFallback(
    'permanent delete',
    async () => {
      await pool.query('DELETE FROM entity_notes WHERE id = ?', [noteId]);
    },
    () => {
      global.__memoryEntityNotes = memoryStore().filter((n) => n.id !== noteId);
    }
  );

  const entityName = await resolveEntityName(existing.entityType, existing.entityId);
  await recordAuditLog({
    action: 'ITEM_NOTE_PERMANENTLY_DELETED',
    entityType: 'NOTE',
    entityId: noteId,
    entityName: `Note on ${entityName}`,
    performedBy,
    details: `Permanently purged note by ${existing.authorName}`,
  });

  return true;
}

/** Permanently delete every note currently in the Recycle Bin. */
export async function emptyRecycledEntityNotes(performedBy: string): Promise<number> {
  const count = await withFallback(
    'empty',
    async () => {
      const [result]: any = await pool.query('DELETE FROM entity_notes WHERE deleted_at IS NOT NULL');
      return Number(result?.affectedRows ?? 0);
    },
    () => {
      const before = memoryStore().length;
      global.__memoryEntityNotes = memoryStore().filter((n) => !n.deletedAt);
      return before - global.__memoryEntityNotes.length;
    }
  );

  await recordAuditLog({
    action: 'RECYCLE_BIN_EMPTIED',
    entityType: 'SYSTEM',
    entityId: 'recycle-bin-notes',
    entityName: 'Recycled Item Notes',
    performedBy,
    details: `Permanently purged all ${count} recycled item notes`,
  });

  return count;
}

/**
 * Remove every note (active or recycled) attached to an entity. Called when the
 * consumable or asset itself is permanently deleted; that deletion is audited
 * by the caller.
 */
export async function purgeNotesForEntity(entityType: NoteEntityType, entityId: string): Promise<void> {
  await withFallback(
    'purge entity',
    async () => {
      await pool.query('DELETE FROM entity_notes WHERE entity_type = ? AND entity_id = ?', [entityType, entityId]);
    },
    () => {
      global.__memoryEntityNotes = memoryStore().filter(
        (n) => !(n.entityType === entityType && n.entityId === entityId)
      );
    }
  );
}
