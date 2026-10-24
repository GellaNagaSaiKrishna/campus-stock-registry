import pool from './db';
import { RowDataPacket } from 'mysql2';

/**
 * Resolves or creates a department by name in the modules table so free-text departments
 * satisfy database foreign keys smoothly without requiring hierarchy.
 * ONLY import this in server-side API routes or Server Actions, never in client components.
 */
export async function ensureDepartment(nameOrId: string): Promise<string> {
  const clean = (nameOrId || 'General').trim();
  if (!clean) return 'mod-general';

  try {
    const [rows] = await pool.query<RowDataPacket[]>(
      'SELECT id FROM modules WHERE id = ? OR LOWER(name) = LOWER(?) LIMIT 1',
      [clean, clean]
    );
    if (rows && rows.length > 0) {
      return rows[0].id;
    }

    // Create a new module entry for this department name
    const slug = 'dept-' + clean.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const newId = (slug || `dept-${Date.now()}`).slice(0, 36);

    await pool.query(
      'INSERT INTO modules (id, name, parent_id, area_code, description) VALUES (?, ?, NULL, NULL, NULL)',
      [newId, clean]
    );
    return newId;
  } catch (err) {
    console.warn('[Departments] Fallback resolving department:', (err as Error).message);
    return clean;
  }
}
