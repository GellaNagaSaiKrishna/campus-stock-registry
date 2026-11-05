import { NextResponse } from 'next/server';
import { CentralCalendarError } from './superapp-calendar';

/**
 * Maps a failed SuperApp Global Calendar call to this API's error shape.
 * SuperApp 4xx errors on our own requests are reported as 502 (a bad upstream
 * exchange, not a bad client request) except 403/404, which keep their meaning.
 * The SuperApp request id is passed through for issue reports.
 */
export function centralFailure(err: unknown): NextResponse {
  if (err instanceof CentralCalendarError) {
    console.error('[superapp-calendar]', err.status, err.code, err.message, err.requestId ?? '');
    const status = err.status === 403 || err.status === 404 || err.status === 504 ? err.status : 502;
    return NextResponse.json(
      { error: err.toUserMessage(), code: err.code, requestId: err.requestId },
      { status }
    );
  }
  throw err;
}
