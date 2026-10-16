import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { RowDataPacket } from 'mysql2';
import pool from '@/lib/db';

export interface ModuleItem {
  id: string;
  name: string;
  parentId: string | null;
  areaCode: string;
  description?: string | null;
}

/**
 * GET /api/modules
 * Returns a flat array of departments with parentId references representing the hierarchy.
 */
export async function GET(_request: NextRequest) {
  try {
    const [modules] = await pool.query<RowDataPacket[]>(
      `SELECT id, name, parent_id AS parentId, area_code AS areaCode, description
       FROM modules
       ORDER BY COALESCE(parent_id, id), name ASC`
    );

    return NextResponse.json(modules, { status: 200 });
  } catch (error) {
    console.error('Module query error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}

/**
 * POST /api/modules
 * Reads body: { name, parentId, areaCode, description }
 * Returns 201 with the created module.
 */
export async function POST(request: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }

  if (!body || typeof body !== 'object') {
    return NextResponse.json(
      { error: 'Request body must be a JSON object' },
      { status: 400 }
    );
  }

  const name = body.name;
  const parentId = body.parentId;
  const areaCode = body.areaCode;
  const description = typeof body.description === 'string' ? body.description.trim() : null;

  if (typeof name !== 'string' || !name.trim()) {
    return NextResponse.json(
      { error: 'Module name is required.' },
      { status: 400 }
    );
  }

  if (typeof areaCode !== 'string' || !areaCode.trim()) {
    return NextResponse.json(
      { error: 'Module areaCode is required.' },
      { status: 400 }
    );
  }

  if (parentId !== undefined && parentId !== null &&
      (typeof parentId !== 'string' || !parentId.trim())) {
    return NextResponse.json(
      { error: 'parentId must be a non-empty string or null' },
      { status: 400 }
    );
  }

  try {
    const normalizedParentId = typeof parentId === 'string' ? parentId.trim() : null;
    if (normalizedParentId) {
      const [parentRows] = await pool.query<RowDataPacket[]>(
        'SELECT id FROM modules WHERE id = ? LIMIT 1',
        [normalizedParentId]
      );

      if (!parentRows.length) {
        return NextResponse.json(
          { error: 'Parent module not found' },
          { status: 404 }
        );
      }
    }

    const id = randomUUID();
    await pool.query(
      `INSERT INTO modules (id, name, parent_id, area_code, description)
       VALUES (?, ?, ?, ?, ?)`,
      [id, name.trim(), normalizedParentId, areaCode.trim().toUpperCase(), description]
    );

    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT id, name, parent_id AS parentId, area_code AS areaCode, description
       FROM modules WHERE id = ? LIMIT 1`,
      [id]
    );

    return NextResponse.json(rows[0], { status: 201 });
  } catch (error: any) {
    if (error.code === 'ER_DUP_ENTRY') {
      return NextResponse.json({ error: 'Module already exists' }, { status: 409 });
    }
    console.error('Module creation error:', error);
    return NextResponse.json({ error: 'Database error' }, { status: 500 });
  }
}
