import { NextRequest, NextResponse } from 'next/server';
import { getStoredCalendarEvents } from '@/lib/calendar-store';
import {
  CentralCalendarError,
  campusDayStart,
  isCentralCalendarConfigured,
  isValidDateKey,
  listAllCentralEvents,
  toCampusDateKey,
  toCampusTime,
} from '@/lib/superapp-calendar';

export const dynamic = 'force-dynamic';

export interface CampusCalendarEvent {
  centralId: string;
  title: string;
  /** Campus-time start date, YYYY-MM-DD */
  date: string;
  /** Campus-time start/end, HH:MM; null for all-day events */
  startTime: string | null;
  endTime: string | null;
  allDay: boolean;
  location: string | null;
  description: string | null;
  /** Owning SuperApp module, when the API reports it */
  sourceModule: string | null;
}

export interface CampusCalendarResponse {
  configured: boolean;
  events: CampusCalendarEvent[];
  error?: string;
  requestId?: string | null;
}

/**
 * GET /api/calendar/campus?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Server-side proxy to the SuperApp Global Calendar (module credentials never
 * reach the browser). Returns active campus events from every module, minus
 * the copies of this module's own events, which the calendar already shows
 * from the local store. `to` is inclusive.
 *
 * Always responds 200 so the calendar degrades gracefully: when SuperApp is
 * not configured or fails, `events` is empty and `configured`/`error` say why.
 */
export async function GET(request: NextRequest) {
  if (!isCentralCalendarConfigured()) {
    return NextResponse.json<CampusCalendarResponse>({ configured: false, events: [] });
  }

  const { searchParams } = new URL(request.url);
  const from = searchParams.get('from');
  const to = searchParams.get('to');
  if ((from && !isValidDateKey(from)) || (to && !isValidDateKey(to))) {
    return NextResponse.json({ error: 'from and to must be ISO dates (YYYY-MM-DD)' }, { status: 400 });
  }
  if (from && to && from > to) {
    return NextResponse.json({ error: 'from must be on or before to' }, { status: 400 });
  }

  // `to` is inclusive for callers, so query up to the start of the next day
  let toExclusive: string | undefined;
  if (to) {
    const [y, m, d] = to.split('-').map(Number);
    toExclusive = campusDayStart(new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10));
  }

  try {
    const central = await listAllCentralEvents({
      from: from ? campusDayStart(from) : undefined,
      to: toExclusive,
    });

    const storedEvents = await getStoredCalendarEvents();
    const ownCentralIds = new Set(
      storedEvents
        .map((e) => e.centralEventId)
        .filter((id): id is string => Boolean(id))
    );

    const events: CampusCalendarEvent[] = central
      .filter((e) => !ownCentralIds.has(e.id) && !e.cancelledAt && e.status?.toUpperCase() !== 'CANCELLED')
      .filter((e) => e.startAt && !Number.isNaN(Date.parse(e.startAt)))
      .map((e) => {
        const allDay = Boolean(e.allDay);
        return {
          centralId: e.id,
          title: e.title,
          date: toCampusDateKey(e.startAt),
          startTime: allDay ? null : toCampusTime(e.startAt),
          endTime: allDay || !e.endAt ? null : toCampusTime(e.endAt),
          allDay,
          location: e.location ?? null,
          description: e.description ?? null,
          sourceModule: e.ownerModuleKey ?? e.moduleKey ?? null,
        };
      });

    return NextResponse.json<CampusCalendarResponse>({ configured: true, events });
  } catch (err) {
    if (err instanceof CentralCalendarError) {
      console.error('[superapp-calendar] list failed', err.status, err.code, err.requestId ?? '');
      return NextResponse.json<CampusCalendarResponse>({
        configured: true,
        events: [],
        error: err.toUserMessage(),
        requestId: err.requestId,
      });
    }
    throw err;
  }
}
