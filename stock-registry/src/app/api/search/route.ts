import { NextRequest, NextResponse } from 'next/server';
import pool from '@/lib/db';
import { RowDataPacket } from 'mysql2';
import { DIRECTORY_USERS, isSuperAdmin } from '@/lib/users';
import { getActorId } from '@/lib/identity';
import { loadServerRbac } from '@/lib/rbac-server';
import { getEffectiveAccess } from '@/lib/rbac';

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
  const actorId = getActorId(request);
  const superAdmin = isSuperAdmin(actorId);

  try {
    let accessibleDeptIds: string[] | null = null;
    if (!superAdmin) {
      const { departments, grants, parentMap } = await loadServerRbac(actorId);
      accessibleDeptIds = departments
        .filter((d) => getEffectiveAccess(actorId, d.id, grants, parentMap) !== null)
        .map((d) => d.id);
    }

    // 1. Search consumables
    let consumablesQuery = `
      SELECT s.id, s.name, s.sku, s.current_stock AS currentStock, s.min_threshold AS minThreshold,
             s.unit, s.module_id AS moduleId, m.name AS departmentName
      FROM stock_items s
      LEFT JOIN modules m ON m.id = s.module_id
      WHERE (s.name LIKE ? OR s.sku LIKE ? OR m.name LIKE ?)
    `;
    const consumablesParams: any[] = [like, like, like];

    if (accessibleDeptIds !== null) {
      if (accessibleDeptIds.length === 0) {
        consumablesQuery += ' AND 1=0';
      } else {
        consumablesQuery += ` AND s.module_id IN (${accessibleDeptIds.map(() => '?').join(',')})`;
        consumablesParams.push(...accessibleDeptIds);
      }
    }
    consumablesQuery += ' ORDER BY s.name ASC LIMIT 10';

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
    let assetsQuery = `
      SELECT a.id, a.name, a.asset_tag AS assetTag, a.serial_number AS serialNumber,
             a.status, a.module_id AS moduleId, m.name AS departmentName
      FROM assets a
      LEFT JOIN modules m ON m.id = a.module_id
      WHERE (a.name LIKE ? OR a.asset_tag LIKE ? OR a.serial_number LIKE ? OR m.name LIKE ?)
    `;
    const assetsParams: any[] = [like, like, like, like];

    if (accessibleDeptIds !== null) {
      if (accessibleDeptIds.length === 0) {
        assetsQuery += ' AND 1=0';
      } else {
        assetsQuery += ` AND a.module_id IN (${accessibleDeptIds.map(() => '?').join(',')})`;
        assetsParams.push(...accessibleDeptIds);
      }
    }
    assetsQuery += ' ORDER BY a.name ASC LIMIT 10';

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

    // 3. Search departments
    let deptQuery = `
      SELECT id, name, area_code AS areaCode, parent_id AS parentId, description
      FROM modules
      WHERE (name LIKE ? OR area_code LIKE ? OR description LIKE ?)
    `;
    const deptParams: any[] = [like, like, like];
    if (accessibleDeptIds !== null) {
      if (accessibleDeptIds.length === 0) {
        deptQuery += ' AND 1=0';
      } else {
        deptQuery += ` AND id IN (${accessibleDeptIds.map(() => '?').join(',')})`;
        deptParams.push(...accessibleDeptIds);
      }
    }
    deptQuery += ' ORDER BY name ASC LIMIT 10';

    const [deptRows] = await pool.query<RowDataPacket[]>(deptQuery, deptParams);

    const departments: SearchResultItem[] = (deptRows as any[]).map((r) => ({
      id: r.id,
      title: r.name,
      subtitle: `Area Code: ${r.areaCode}${r.description ? ` · ${r.description}` : ''}`,
      category: 'department',
      href: `/modules?dept=${r.id}`,
      badge: r.parentId ? 'Sub-department' : 'Department',
      badgeVariant: 'info',
    }));

    // 4. Search people (4 team members)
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
      href: `/permissions?user=${u.id}`,
      badge: u.role === 'super_admin' ? 'Admin' : 'Staff',
      badgeVariant: u.role === 'super_admin' ? 'danger' : 'default',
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
