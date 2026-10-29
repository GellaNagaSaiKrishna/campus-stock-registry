/**
 * Helpers for invoking Next.js App Router route handlers directly, the way the
 * framework does: build a NextRequest, call the exported GET/POST/... function
 * with `{ params }`, and decode the response.
 */
import { NextRequest } from 'next/server';

export interface RequestOptions {
  body?: unknown;
  /** Raw body text (sent as-is, for malformed-JSON tests) */
  rawBody?: string;
  headers?: Record<string, string>;
  query?: Record<string, string>;
}

export function makeRequest(method: string, path: string, options: RequestOptions = {}): NextRequest {
  const url = new URL(path, 'http://localhost:3000');
  for (const [k, v] of Object.entries(options.query ?? {})) url.searchParams.set(k, v);
  const headers = new Headers(options.headers);
  let body: string | undefined;
  if (options.rawBody !== undefined) body = options.rawBody;
  else if (options.body !== undefined) body = JSON.stringify(options.body);
  if (body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
  return new NextRequest(url, { method, headers, body });
}

export interface CallResult<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

type Handler = (request: NextRequest, context: { params: any }) => Promise<Response> | Response;

export async function call<T = any>(
  handler: Handler | ((...args: any[]) => any),
  method: string,
  path: string,
  options: RequestOptions & { params?: Record<string, string> } = {}
): Promise<CallResult<T>> {
  const response: Response = await (handler as Handler)(makeRequest(method, path, options), {
    params: options.params ?? {},
  });
  const text = await response.text();
  let body: any = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    // non-JSON response body
  }
  return { status: response.status, body, headers: response.headers };
}

/** Header that makes a request act as one of the directory users. */
export function as(userId: string): Record<string, string> {
  return { 'x-user-id': userId };
}
