import { NextRequest, NextResponse } from 'next/server';
import { getAuditLogs, recordAuditLog } from '@/lib/audit';
import { DIRECTORY_USERS } from '@/lib/users';

export const dynamic = 'force-dynamic';

function parseInstant(value: string | null): Date | undefined | null {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Expand a user filter into every actor string recorded for that person.
 * Older entries store the user id (usr-...) while newer ones store the display name.
 */
function actorAliases(user: string): string[] {
  const match = DIRECTORY_USERS.find((u) => u.name === user || u.id === user);
  return match ? [match.name, match.id] : [user];
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action') || undefined;
    const entityType = searchParams.get('entityType') || undefined;
    const entityId = searchParams.get('entityId') || undefined;
    const search = searchParams.get('search')?.trim() || undefined;
    const user = searchParams.get('user')?.trim() || undefined;
    const limit = searchParams.get('limit') ? parseInt(searchParams.get('limit')!, 10) : 100;

    const from = parseInstant(searchParams.get('from'));
    const to = parseInstant(searchParams.get('to'));
    if (from === null || to === null) {
      return NextResponse.json({ error: 'from and to must be valid ISO 8601 date-times' }, { status: 400 });
    }
    if (from && to && from > to) {
      return NextResponse.json({ error: '"from" must be earlier than "to"' }, { status: 400 });
    }

    const logs = await getAuditLogs({
      action,
      entityType,
      entityId,
      search,
      performedBy: user ? actorAliases(user) : undefined,
      from,
      to,
      limit,
    });
    return NextResponse.json(logs, { status: 200 });
  } catch (error) {
    console.error('Audit Log Fetch Error:', error);
    return NextResponse.json({ error: 'Failed to retrieve audit log entries' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!body.action || !body.entityType || !body.entityId) {
      return NextResponse.json(
        { error: 'action, entityType, and entityId are required' },
        { status: 400 }
      );
    }

    const entry = await recordAuditLog({
      action: body.action,
      entityType: body.entityType,
      entityId: body.entityId,
      entityName: body.entityName,
      performedBy: body.performedBy || 'Campus Staff',
      details: body.details,
    });

    return NextResponse.json(entry, { status: 201 });
  } catch (error) {
    console.error('Audit Log Record Error:', error);
    return NextResponse.json({ error: 'Failed to record audit log entry' }, { status: 500 });
  }
}

