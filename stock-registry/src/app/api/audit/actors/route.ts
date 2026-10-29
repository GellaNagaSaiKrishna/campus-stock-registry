import { NextResponse } from 'next/server';
import { getAuditActors } from '@/lib/audit';
import { userDisplayName } from '@/lib/users';

export const dynamic = 'force-dynamic';

/**
 * GET /api/audit/actors
 * Distinct people who appear in the audit log, as display names (user ids are
 * mapped to names and merged), for the Audit Log user filter.
 */
export async function GET() {
  try {
    const actors = await getAuditActors();
    const names = Array.from(new Set(actors.map((a) => userDisplayName(a)))).sort((a, b) =>
      a.localeCompare(b)
    );
    return NextResponse.json(names, { status: 200 });
  } catch (error) {
    console.error('Audit Actors Fetch Error:', error);
    return NextResponse.json({ error: 'Failed to retrieve audit actors' }, { status: 500 });
  }
}
