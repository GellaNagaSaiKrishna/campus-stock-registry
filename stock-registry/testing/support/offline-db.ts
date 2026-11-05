/**
 * Isolate a unit test from MySQL.
 *
 * Several library modules (audit, entity-notes, recycle-bin) are designed to
 * fall back to an in-memory store when the database is unreachable. Unit tests
 * exercise that logic in isolation: this module replaces the pool's query
 * methods with stubs that fail immediately, exactly as an unreachable server
 * would, and silences the expected fallback warnings.
 *
 * Import it before the module under test.
 */
import pool from '../../src/lib/db';

function unreachable(): Promise<never> {
  const err: NodeJS.ErrnoException = new Error('connect ECONNREFUSED (stubbed for unit test)');
  err.code = 'ECONNREFUSED';
  return Promise.reject(err);
}

(pool as any).query = unreachable;
(pool as any).execute = unreachable;
(pool as any).getConnection = unreachable;

const warn = console.warn;
console.warn = (...args: unknown[]) => {
  if (typeof args[0] === 'string' && /^\[(AuditLog|EntityNotes|RecycleBin|Departments|CalendarStore)\]/.test(args[0])) return;
  warn(...args);
};

export const OFFLINE = true;
