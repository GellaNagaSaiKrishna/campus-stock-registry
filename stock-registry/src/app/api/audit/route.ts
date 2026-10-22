import { NextRequest, NextResponse } from 'next/server';
import { getAuditLogs, recordAuditLog } from '@/lib/audit';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action') || undefined;
    const entityType = searchParams.get('entityType') || undefined;
    const search = searchParams.get('search') || undefined;
    const limit = searchParams.get('limit') ? parseInt(searchParams.get('limit')!, 10) : 100;

    const logs = await getAuditLogs({ action, entityType, search, limit });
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

