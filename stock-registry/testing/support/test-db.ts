/**
 * Per-test-file MySQL database.
 *
 * Import this module FIRST in a test file (before anything from src/): it points
 * the app's connection pool (src/lib/db.ts reads DB_* at import time) at a
 * database private to this test process. `setupTestDatabase()` then creates it
 * from database/schema.sql + database/seeds.sql, and `teardownTestDatabase()`
 * drops it and closes the pool.
 *
 * The runner (testing/run-tests.mjs) exports TEST_DB_HOST/PORT/USER/PASSWORD.
 * When they are absent the DB-backed suites are skipped instead of failing.
 */
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';

export const DB_AVAILABLE = Boolean(process.env.TEST_DB_PORT);
export const SKIP_REASON = DB_AVAILABLE ? false : 'MySQL test server not configured (run via testing/run-tests.mjs)';

export const TEST_DB_NAME = `sr_test_${process.pid}`;

process.env.DB_HOST = process.env.TEST_DB_HOST || '127.0.0.1';
process.env.DB_PORT = process.env.TEST_DB_PORT || '1';
process.env.DB_USER = process.env.TEST_DB_USER || 'root';
process.env.DB_PASSWORD = process.env.TEST_DB_PASSWORD || '';
process.env.DB_NAME = TEST_DB_NAME;

const DATABASE_DIR = path.resolve(__dirname, '../../database');

/** Read a .sql file, dropping CREATE DATABASE / USE so it applies to the test database. */
export function readSql(relativePath: string): string {
  return fs
    .readFileSync(path.join(DATABASE_DIR, relativePath), 'utf8')
    .replace(/^\s*CREATE DATABASE[\s\S]*?;\s*$/gim, '')
    .replace(/^\s*USE\s+\w+\s*;\s*$/gim, '');
}

function adminConfig() {
  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    multipleStatements: true,
  };
}

/** Open a raw connection to the test database (for assertions and fixtures). */
export async function rawConnection(database: string | null = TEST_DB_NAME) {
  return mysql.createConnection({ ...adminConfig(), ...(database ? { database } : {}) });
}

export async function setupTestDatabase(options: { seed?: boolean } = {}) {
  const conn = await rawConnection(null);
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${TEST_DB_NAME}\``);
    await conn.query(`CREATE DATABASE \`${TEST_DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await conn.query(`USE \`${TEST_DB_NAME}\``);
    await conn.query(readSql('schema.sql'));
    if (options.seed !== false) await conn.query(readSql('seeds.sql'));
  } finally {
    await conn.end();
  }
}

export async function teardownTestDatabase() {
  const { default: pool } = await import('../../src/lib/db');
  await pool.end().catch(() => {});
  if (!DB_AVAILABLE) return;
  const conn = await rawConnection(null);
  try {
    await conn.query(`DROP DATABASE IF EXISTS \`${TEST_DB_NAME}\``);
  } finally {
    await conn.end();
  }
}

/** Run one query against the test database and return its rows. */
export async function sql<T = any>(statement: string, params: unknown[] = []): Promise<T[]> {
  const conn = await rawConnection();
  try {
    const [rows] = await conn.query(statement, params);
    return rows as T[];
  } finally {
    await conn.end();
  }
}
