import { NextRequest, NextResponse } from 'next/server';

export interface ModuleItem {
  id: string;
  name: string;
  parentId: string | null;
  areaCode: string;
}

/**
 * Flat array of mock modules representing the campus infrastructure hierarchy:
 * - Civil (parent null)
 *   ├── Masonry
 *   └── Painting
 * - Electrical (parent null)
 *   ├── Wiring
 *   └── Fixtures
 * - Plumbing (parent null)
 */
const MOCK_MODULES: ModuleItem[] = [
  // Root: Civil
  {
    id: 'mod-civil',
    name: 'Civil Engineering & Infrastructure',
    parentId: null,
    areaCode: 'CIV',
  },
  // Civil Children
  {
    id: 'mod-masonry',
    name: 'Masonry & Concrete Works',
    parentId: 'mod-civil',
    areaCode: 'CIV-MAS',
  },
  {
    id: 'mod-painting',
    name: 'Painting & Surface Finishing',
    parentId: 'mod-civil',
    areaCode: 'CIV-PNT',
  },
  // Root: Electrical
  {
    id: 'mod-electrical',
    name: 'Electrical Systems & Maintenance',
    parentId: null,
    areaCode: 'ELE',
  },
  // Electrical Children
  {
    id: 'mod-wiring',
    name: 'Wiring & Power Distribution',
    parentId: 'mod-electrical',
    areaCode: 'ELE-WIR',
  },
  {
    id: 'mod-fixtures',
    name: 'Lighting & Fixtures',
    parentId: 'mod-electrical',
    areaCode: 'ELE-FIX',
  },
  // Root: Plumbing
  {
    id: 'mod-plumbing',
    name: 'Plumbing & Water Sanitation',
    parentId: null,
    areaCode: 'PLB',
  },
];

/**
 * GET /api/modules
 * Returns a flat array of mock modules with parentId references representing the hierarchy.
 */
export async function GET(_request: NextRequest) {
  // TODO: Real DB Integration (MySQL 8.0 + InnoDB):
  // 1. Fetch modules with hierarchical sorting or scoping:
  //    SELECT id, name, parent_id AS parentId, area_code AS areaCode
  //    FROM modules
  //    ORDER BY COALESCE(parent_id, id), name ASC;
  // 2. MySQL 8.0 Recursive CTE to construct nested tree or query complete subtrees:
  //    WITH RECURSIVE module_tree AS (
  //      SELECT id, name, parent_id, area_code, 0 AS depth, CAST(name AS CHAR(1000)) AS path
  //      FROM modules
  //      WHERE parent_id IS NULL
  //      UNION ALL
  //      SELECT m.id, m.name, m.parent_id, m.area_code, mt.depth + 1, CONCAT(mt.path, ' > ', m.name)
  //      FROM modules m
  //      INNER JOIN module_tree mt ON m.parent_id = mt.id
  //    )
  //    SELECT * FROM module_tree ORDER BY path;

  return NextResponse.json(MOCK_MODULES, { status: 200 });
}

/**
 * POST /api/modules
 * Reads body: { name, parentId, areaCode }
 * Returns 201 with mock created module.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { name, parentId, areaCode } = body;

    // Validate required fields
    if (!name || typeof name !== 'string' || !name.trim()) {
      return NextResponse.json(
        { error: 'Module name is required.' },
        { status: 400 }
      );
    }

    if (!areaCode || typeof areaCode !== 'string' || !areaCode.trim()) {
      return NextResponse.json(
        { error: 'Module areaCode is required.' },
        { status: 400 }
      );
    }

    // TODO: Real DB Integration (MySQL 8.0 + InnoDB):
    // 1. Verify caller holds ASSIGN / admin privileges on the parent module if parentId is provided.
    // 2. If parentId provided, verify that parent exists:
    //    SELECT id FROM modules WHERE id = ?;
    // 3. Insert new module:
    //    INSERT INTO modules (id, name, parent_id, area_code, created_at)
    //    VALUES (UUID(), ?, ?, ?, NOW());

    const newModule: ModuleItem = {
      id: `mod-${Date.now()}`,
      name: name.trim(),
      parentId: parentId || null,
      areaCode: areaCode.trim().toUpperCase(),
    };

    return NextResponse.json(newModule, { status: 201 });
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON body provided' },
      { status: 400 }
    );
  }
}
