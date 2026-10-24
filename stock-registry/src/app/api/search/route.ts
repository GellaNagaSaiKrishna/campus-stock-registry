import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { RowDataPacket } from 'mysql2';
import { DIRECTORY_USERS } from '@/lib/users';

export interface SearchResultItem {
  id: string;
  title: string;
  subtitle: string;
  category: 'consumable' | 'asset' | 'department' | 'person';
  href: string;
  badge?: string;
  badgeVariant?: 'success' | 'warning' | 'danger' | 'info' | 'default';
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const q = searchParams.get('q')?.trim() ?? '';

  if (!q) {
    return NextResponse.json({
      query: '',
      total: 0,
      results: {
        consumables: [],
        assets: [],
        departments: [],
        people: [],
      },
    });
  }

  const like = `%${q}%`;

  try {
    // 1. Search consumables
    const consumablesQuery = `
      SELECT s.id, s.name, s.sku, s.current_stock AS currentStock, s.min_threshold AS minThreshold,
             s.unit, s.module_id AS moduleId, m.name AS departmentName
      FROM stock_items s
      LEFT JOIN modules m ON m.id = s.module_id
      WHERE (s.name LIKE ? OR s.sku LIKE ? OR m.name LIKE ?)
        AND s.deleted_at IS NULL
      ORDER BY s.name ASC LIMIT 10
    `;
    const consumablesParams = [like, like, like];
    const [consumablesRows] = await pool.query<RowDataPacket[]>(consumablesQuery, consumablesParams);

    const consumables: SearchResultItem[] = (consumablesRows as any[]).map((r) => {
      const isCritical = r.currentStock <= 0;
      const isLow = r.currentStock <= r.minThreshold;
      return {
        id: r.id,
        title: r.name,
        subtitle: `SKU: ${r.sku} · ${r.departmentName ?? 'Department'} · ${r.currentStock} ${r.unit}`,
        category: 'consumable',
        href: `/stock/${r.id}`,
        badge: isCritical ? 'Critical (0)' : isLow ? 'Low Stock' : 'In Stock',
        badgeVariant: isCritical ? 'danger' : isLow ? 'warning' : 'success',
      };
    });

    // 2. Search assets
    const assetsQuery = `
      SELECT a.id, a.name, a.asset_tag AS assetTag, a.serial_number AS serialNumber,
             a.status, a.module_id AS moduleId, m.name AS departmentName
      FROM assets a
      LEFT JOIN modules m ON m.id = a.module_id
      WHERE (a.name LIKE ? OR a.asset_tag LIKE ? OR a.serial_number LIKE ? OR m.name LIKE ?)
      ORDER BY a.name ASC LIMIT 10
    `;
    const assetsParams = [like, like, like, like];
    const [assetsRows] = await pool.query<RowDataPacket[]>(assetsQuery, assetsParams);

    const assets: SearchResultItem[] = (assetsRows as any[]).map((r) => ({
      id: r.id,
      title: r.name,
      subtitle: `Tag: ${r.assetTag} · SN: ${r.serialNumber} · ${r.departmentName ?? 'Department'}`,
      category: 'asset',
      href: `/stock?tab=assets&highlight=${r.id}`,
      badge: r.status,
      badgeVariant:
        r.status === 'ACTIVE'
          ? 'success'
          : r.status === 'IN_REPAIR'
          ? 'warning'
          : 'danger',
    }));

    // 3. Search departments (links to /stock?dept=...)
    const deptQuery = `
      SELECT id, name, area_code AS areaCode, parent_id AS parentId, description
      FROM modules
      WHERE (name LIKE ? OR area_code LIKE ? OR description LIKE ?)
      ORDER BY name ASC LIMIT 10
    `;
    const deptParams = [like, like, like];
    const [deptRows] = await pool.query<RowDataPacket[]>(deptQuery, deptParams);

    const departments: SearchResultItem[] = (deptRows as any[]).map((r) => ({
      id: r.id,
      title: r.name,
      subtitle: `Area Code: ${r.areaCode}${r.description ? ` · ${r.description}` : ''}`,
      category: 'department',
      href: `/stock?dept=${r.id}`,
      badge: r.parentId ? 'Sub-department' : 'Department',
      badgeVariant: 'info',
    }));

    // 4. Search people (team members)
    const qLower = q.toLowerCase();
    const matchedPeople = DIRECTORY_USERS.filter(
      (u) =>
        u.name.toLowerCase().includes(qLower) ||
        u.email.toLowerCase().includes(qLower) ||
        u.title.toLowerCase().includes(qLower) ||
        u.id.toLowerCase().includes(qLower)
    );

    const people: SearchResultItem[] = matchedPeople.slice(0, 10).map((u) => ({
      id: u.id,
      title: u.name,
      subtitle: `${u.title} · ${u.email}`,
      category: 'person',
      href: `/stock`,
      badge: 'Team',
      badgeVariant: 'default',
    }));

    const total = consumables.length + assets.length + departments.length + people.length;

    return NextResponse.json({
      query: q,
      total,
      results: {
        consumables,
        assets,
        departments,
        people,
      },
    });
  } catch (error) {
    console.error('Smart search error:', error);
    return NextResponse.json({ error: 'Search query failed' }, { status: 500 });
  }
}
