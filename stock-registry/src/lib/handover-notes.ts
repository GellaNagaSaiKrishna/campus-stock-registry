import pool from './db';
import { recordAuditLog } from './audit';
import type { HandoverNote, HandoverCategory, RecycledNote } from './types';
import { RowDataPacket } from 'mysql2';

declare global {
  // eslint-disable-next-line no-var
  var __memoryHandoverNotes: HandoverNote[] | undefined;
}

const SEED_HANDOVER_NOTES: HandoverNote[] = [
  {
    id: 'note-001',
    authorName: 'Prof. Sushobhan Sen',
    authorId: 'usr-sushobhan',
    title: 'IMS Module Handover & Operational Policy',
    content:
      'Welcome to the Stock Registry module. Any authorized user arriving at this module has full administrative rights to execute stock movements, register materials, and update durable assets. Ensure every transaction has a descriptive note. When deleting stock items, they go to the 30-day Recycle Bin so accidental deletions can be recovered without database rollbacks.',
    category: 'HANDOVER',
    isPinned: true,
    createdAt: new Date(Date.now() - 3600000 * 24 * 6).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 24 * 6).toISOString(),
  },
  {
    id: 'note-002',
    authorName: 'Divyansh Sharma',
    authorId: 'usr-divyansh',
    title: 'Vendor Contact for Portland Cement Delivery',
    content:
      'The primary supplier for UltraTech 50kg cement bags is Rajkot Building Depot (Contact: Hemantbhai +91 98250 11223). Deliveries usually take 48 hours to reach Gate 1 unloading dock. Always inspect bags for moisture before signing the delivery challan.',
    category: 'PROCUREMENT',
    isPinned: true,
    createdAt: new Date(Date.now() - 3600000 * 24 * 4).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 24 * 4).toISOString(),
  },
  {
    id: 'note-003',
    authorName: 'Anvit Agarwal',
    authorId: 'usr-anvit',
    title: 'Monsoon Exterior Paint Pre-order Notice',
    content:
      'Make sure white exterior paint (CIV-PNT-001) is stocked up by June before monsoons hit. In case of emergency shortage, Asian Paints distributor in Gandhinagar Sector 11 can supply same-day at our pre-negotiated campus rate.',
    category: 'FACILITY_TIP',
    isPinned: false,
    createdAt: new Date(Date.now() - 3600000 * 24 * 2).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 24 * 2).toISOString(),
  },
  {
    id: 'note-004',
    authorName: 'GN Sai Krishna',
    authorId: 'usr-sai',
    title: 'Electrical Substation 3 Spare Wire Protocol',
    content:
      'Substation 3 requires only 4.0 sq mm and 2.5 sq mm fire-retardant (FR) wire rolls. Do not issue non-FR cabling to campus high-voltage utility trenches under any circumstances.',
    category: 'URGENT',
    isPinned: false,
    createdAt: new Date(Date.now() - 3600000 * 12).toISOString(),
    updatedAt: new Date(Date.now() - 3600000 * 12).toISOString(),
  },
];

if (!global.__memoryHandoverNotes) {
  global.__memoryHandoverNotes = [...SEED_HANDOVER_NOTES];
}

export async function getHandoverNotes(category?: string, search?: string): Promise<HandoverNote[]> {
  try {
    let sql = `
      SELECT id, author_name AS authorName, author_id AS authorId,
             title, content, category, is_pinned AS isPinned,
             created_at AS createdAt, updated_at AS updatedAt,
             deleted_at AS deletedAt
      FROM handover_notes
      WHERE (deleted_at IS NULL)
    `;
    const params: any[] = [];

    if (category && category !== 'ALL') {
      sql += ' AND category = ?';
      params.push(category);
    }

    if (search) {
      sql += ' AND (title LIKE ? OR content LIKE ? OR author_name LIKE ?)';
      const term = `%${search}%`;
      params.push(term, term, term);
    }

    sql += ' ORDER BY is_pinned DESC, created_at DESC';

    const [rows] = await pool.query<RowDataPacket[]>(sql, params);
    if (rows && rows.length > 0) {
      return rows.map((r: any) => ({
        id: r.id,
        authorName: r.authorName,
        authorId: r.authorId,
        title: r.title,
        content: r.content,
        category: r.category as HandoverCategory,
        isPinned: Boolean(r.isPinned),
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
        updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt),
        deletedAt: r.deletedAt ? (r.deletedAt instanceof Date ? r.deletedAt.toISOString() : String(r.deletedAt)) : null,
      }));
    }
  } catch (err) {
    console.warn('[HandoverNotes] DB read fallback to memory:', (err as Error).message);
  }

  // Memory fallback
  let notes = global.__memoryHandoverNotes ? [...global.__memoryHandoverNotes] : [...SEED_HANDOVER_NOTES];
  // Filter out soft-deleted notes
  notes = notes.filter((n) => !n.deletedAt);

  if (category && category !== 'ALL') {
    notes = notes.filter((n) => n.category === category);
  }
  if (search) {
    const q = search.toLowerCase();
    notes = notes.filter(
      (n) =>
        (n.title && n.title.toLowerCase().includes(q)) ||
        n.content.toLowerCase().includes(q) ||
        n.authorName.toLowerCase().includes(q)
    );
  }

  return notes.sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export async function createHandoverNote(data: {
  authorName: string;
  authorId: string;
  title?: string;
  content: string;
  category: HandoverCategory;
  isPinned?: boolean;
}): Promise<HandoverNote> {
  const newNote: HandoverNote = {
    id: `note-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
    authorName: data.authorName,
    authorId: data.authorId,
    title: data.title?.trim() || null,
    content: data.content.trim(),
    category: data.category || 'GENERAL',
    isPinned: Boolean(data.isPinned),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  if (global.__memoryHandoverNotes) {
    global.__memoryHandoverNotes.unshift(newNote);
  }

  try {
    await pool.query(
      `INSERT INTO handover_notes (id, author_name, author_id, title, content, category, is_pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NOW(), NOW())`,
      [
        newNote.id,
        newNote.authorName,
        newNote.authorId,
        newNote.title,
        newNote.content,
        newNote.category,
        newNote.isPinned ? 1 : 0,
      ]
    );
  } catch (err) {
    console.warn('[HandoverNotes] DB write skipped:', (err as Error).message);
  }

  await recordAuditLog({
    action: 'HANDOVER_NOTE_POSTED',
    entityType: 'HANDOVER_NOTE',
    entityId: newNote.id,
    entityName: newNote.title || `Note by ${newNote.authorName}`,
    performedBy: newNote.authorName,
    details: `Posted new ${newNote.category} note: "${newNote.content.slice(0, 100)}${newNote.content.length > 100 ? '...' : ''}"`,
  });

  return newNote;
}

export async function updateHandoverNote(
  noteId: string,
  data: {
    title?: string;
    content?: string;
    category?: HandoverCategory;
    isPinned?: boolean;
    performedBy?: string;
  }
): Promise<HandoverNote | null> {
  const performedBy = data.performedBy || 'Campus Staff';

  if (global.__memoryHandoverNotes) {
    const idx = global.__memoryHandoverNotes.findIndex((n) => n.id === noteId);
    if (idx !== -1) {
      const existing = global.__memoryHandoverNotes[idx];
      const updated: HandoverNote = {
        ...existing,
        title: data.title !== undefined ? data.title : existing.title,
        content: data.content !== undefined ? data.content : existing.content,
        category: data.category !== undefined ? data.category : existing.category,
        isPinned: data.isPinned !== undefined ? data.isPinned : existing.isPinned,
        updatedAt: new Date().toISOString(),
      };
      global.__memoryHandoverNotes[idx] = updated;

      try {
        await pool.query(
          `UPDATE handover_notes
           SET title = ?, content = ?, category = ?, is_pinned = ?, updated_at = NOW()
           WHERE id = ?`,
          [updated.title, updated.content, updated.category, updated.isPinned ? 1 : 0, noteId]
        );
      } catch (err) {
        console.warn('[HandoverNotes] DB update skipped:', (err as Error).message);
      }

      await recordAuditLog({
        action: 'HANDOVER_NOTE_EDITED',
        entityType: 'HANDOVER_NOTE',
        entityId: noteId,
        entityName: updated.title || `Note ${noteId}`,
        performedBy,
        details: `Updated handover note content/status`,
      });

      return updated;
    }
  }

  return null;
}

// Soft-delete: Move note to 30-day Recycle Bin
export async function deleteHandoverNote(noteId: string, performedBy: string): Promise<boolean> {
  let noteTitle = noteId;
  const deletedAt = new Date().toISOString();

  if (global.__memoryHandoverNotes) {
    const found = global.__memoryHandoverNotes.find((n) => n.id === noteId);
    if (found) {
      if (found.title) noteTitle = found.title;
      found.deletedAt = deletedAt;
    }
  }

  try {
    const [result]: any = await pool.query('UPDATE handover_notes SET deleted_at = NOW() WHERE id = ?', [noteId]);
    if (result && result.affectedRows === 0 && global.__memoryHandoverNotes) {
      const found = global.__memoryHandoverNotes.find((n) => n.id === noteId);
      if (found) {
        await pool.query(
          `INSERT INTO handover_notes (id, author_name, author_id, title, content, category, is_pinned, created_at, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
          [found.id, found.authorName, found.authorId, found.title, found.content, found.category, found.isPinned ? 1 : 0, found.createdAt, found.updatedAt]
        );
      }
    }
  } catch (err) {
    console.warn('[HandoverNotes] DB soft delete skipped:', (err as Error).message);
  }

  await recordAuditLog({
    action: 'HANDOVER_NOTE_RECYCLED',
    entityType: 'HANDOVER_NOTE',
    entityId: noteId,
    entityName: noteTitle,
    performedBy,
    details: 'Moved handover note to Recycle Bin (30-day retention before permanent purge)',
  });

  return true;
}

// Retrieve soft-deleted notes quarantined in the Recycle Bin
export async function getRecycledNotes(): Promise<RecycledNote[]> {
  let dbNotes: RecycledNote[] = [];

  try {
    // 1. Purge notes older than 30 days
    await pool.query(
      'DELETE FROM handover_notes WHERE deleted_at IS NOT NULL AND deleted_at < DATE_SUB(NOW(), INTERVAL 30 DAY)'
    );

    // 2. Fetch soft-deleted notes with remaining days countdown
    const [rows] = await pool.query<RowDataPacket[]>(`
      SELECT id, author_name AS authorName, author_id AS authorId,
             title, content, category, is_pinned AS isPinned,
             created_at AS createdAt, updated_at AS updatedAt,
             deleted_at AS deletedAt,
             GREATEST(0, 30 - DATEDIFF(NOW(), deleted_at)) AS daysRemaining
      FROM handover_notes
      WHERE deleted_at IS NOT NULL
      ORDER BY deleted_at DESC
    `);

    if (rows) {
      dbNotes = rows.map((r: any) => ({
        id: r.id,
        authorName: r.authorName,
        authorId: r.authorId,
        title: r.title,
        content: r.content,
        category: r.category as HandoverCategory,
        isPinned: Boolean(r.isPinned),
        createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
        updatedAt: r.updatedAt instanceof Date ? r.updatedAt.toISOString() : String(r.updatedAt),
        deletedAt: r.deletedAt instanceof Date ? r.deletedAt.toISOString() : String(r.deletedAt),
        daysRemaining: Number(r.daysRemaining ?? 30),
      }));
    }
  } catch (err) {
    console.warn('[HandoverNotes] DB recycled notes read fallback to memory:', (err as Error).message);
  }

  // Merge with memory soft-deleted notes so nothing is omitted
  const dbNoteIds = new Set(dbNotes.map((n) => n.id));
  const memoryRecycled: RecycledNote[] = (global.__memoryHandoverNotes || [])
    .filter((n) => Boolean(n.deletedAt) && !dbNoteIds.has(n.id))
    .map((n) => {
      const elapsedDays = Math.floor(
        (Date.now() - new Date(n.deletedAt!).getTime()) / (1000 * 60 * 60 * 24)
      );
      return {
        ...n,
        deletedAt: n.deletedAt!,
        daysRemaining: Math.max(0, 30 - elapsedDays),
      };
    });

  return [...dbNotes, ...memoryRecycled];
}

// Restore a soft-deleted note from the Recycle Bin
export async function restoreHandoverNote(noteId: string, performedBy: string): Promise<boolean> {
  let noteTitle = noteId;

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT title, author_name FROM handover_notes WHERE id = ? LIMIT 1',
      [noteId]
    );
    if (rows.length > 0) noteTitle = rows[0].title || `Note by ${rows[0].author_name}`;

    await pool.query('UPDATE handover_notes SET deleted_at = NULL WHERE id = ?', [noteId]);
  } catch (err) {
    console.warn('[HandoverNotes] DB restore skipped:', (err as Error).message);
  }

  if (global.__memoryHandoverNotes) {
    const found = global.__memoryHandoverNotes.find((n) => n.id === noteId);
    if (found) {
      if (found.title) noteTitle = found.title;
      found.deletedAt = null;
    }
  }

  await recordAuditLog({
    action: 'HANDOVER_NOTE_RESTORED',
    entityType: 'HANDOVER_NOTE',
    entityId: noteId,
    entityName: noteTitle,
    performedBy,
    details: 'Restored handover note from Recycle Bin to active notice board',
  });

  return true;
}

// Permanently delete a note immediately
export async function permanentlyDeleteHandoverNote(noteId: string, performedBy: string): Promise<boolean> {
  let noteTitle = noteId;

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT title, author_name FROM handover_notes WHERE id = ? LIMIT 1',
      [noteId]
    );
    if (rows.length > 0) noteTitle = rows[0].title || `Note by ${rows[0].author_name}`;

    await pool.query('DELETE FROM handover_notes WHERE id = ?', [noteId]);
  } catch (err) {
    console.warn('[HandoverNotes] DB permanent delete skipped:', (err as Error).message);
  }

  if (global.__memoryHandoverNotes) {
    const found = global.__memoryHandoverNotes.find((n) => n.id === noteId);
    if (found?.title) noteTitle = found.title;
    global.__memoryHandoverNotes = global.__memoryHandoverNotes.filter((n) => n.id !== noteId);
  }

  await recordAuditLog({
    action: 'HANDOVER_NOTE_PERMANENTLY_DELETED',
    entityType: 'HANDOVER_NOTE',
    entityId: noteId,
    entityName: noteTitle,
    performedBy,
    details: 'Permanently purged handover note from system',
  });

  return true;
}

// Empty all quarantined notes from the Recycle Bin
export async function emptyRecycledNotes(performedBy: string): Promise<number> {
  let count = 0;

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM handover_notes WHERE deleted_at IS NOT NULL'
    );
    count = rows.length;
    await pool.query('DELETE FROM handover_notes WHERE deleted_at IS NOT NULL');
  } catch (err) {
    console.warn('[HandoverNotes] DB empty skipped:', (err as Error).message);
  }

  if (global.__memoryHandoverNotes) {
    const memoryDeleted = global.__memoryHandoverNotes.filter((n) => Boolean(n.deletedAt));
    count = Math.max(count, memoryDeleted.length);
    global.__memoryHandoverNotes = global.__memoryHandoverNotes.filter((n) => !n.deletedAt);
  }

  await recordAuditLog({
    action: 'RECYCLE_BIN_EMPTIED',
    entityType: 'SYSTEM',
    entityId: 'recycle-bin-notes',
    entityName: 'Recycled Notes',
    performedBy,
    details: `Permanently purged all ${count} recycled handover notes`,
  });

  return count;
}

