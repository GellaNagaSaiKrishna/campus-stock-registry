/**
 * Ephemeral MySQL 8.0 server for the integration, fuzz and E2E suites.
 *
 * 1. If TEST_DB_HOST is set, that existing server is used as-is
 *    (TEST_DB_PORT / TEST_DB_USER / TEST_DB_PASSWORD).
 * 2. Otherwise a throwaway mysqld is started from the binary cached by the
 *    `mysql-memory-server` package (downloaded on first use), with a fresh
 *    data directory in the OS temp folder and a small memory footprint.
 *
 * Each test file then creates and drops its own database on this server
 * (see test-db.ts), so suites never touch a developer's real data.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import mysql from 'mysql2/promise';

const BIN_ROOT = path.join(os.tmpdir(), 'mysqlmsn', 'binaries');
const MYSQLD = process.platform === 'win32' ? 'mysqld.exe' : 'mysqld';

function findMysqld(dir = BIN_ROOT, depth = 0) {
  if (!fs.existsSync(dir) || depth > 4) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isFile() && entry.name === MYSQLD) return full;
    if (entry.isDirectory()) {
      const found = findMysqld(full, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

async function downloadMysqld() {
  // createDB downloads + caches the binary, then starts a server we immediately stop.
  const { createDB } = await import('mysql-memory-server');
  try {
    const db = await createDB({ version: '8.0.x', logLevel: 'ERROR' });
    await db.stop();
  } catch {
    // The download is what we need; the server itself may fail to start in
    // memory-constrained sandboxes, which is why we start our own below.
  }
  return findMysqld();
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(config, child, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`mysqld exited early with code ${child.exitCode}`);
    try {
      const conn = await mysql.createConnection(config);
      await conn.end();
      return;
    } catch (err) {
      lastError = err;
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  throw new Error(`mysqld did not accept connections in time: ${lastError?.message}`);
}

/** @returns {Promise<{host:string,port:number,user:string,password:string,version:string,stop:()=>Promise<void>}>} */
export async function startMySQL() {
  if (process.env.TEST_DB_HOST) {
    const config = {
      host: process.env.TEST_DB_HOST,
      port: Number(process.env.TEST_DB_PORT || 3306),
      user: process.env.TEST_DB_USER || 'root',
      password: process.env.TEST_DB_PASSWORD || '',
    };
    const conn = await mysql.createConnection(config);
    const [[{ v }]] = await conn.query('SELECT VERSION() AS v');
    await conn.end();
    return { ...config, version: v, stop: async () => {} };
  }

  const mysqld = findMysqld() ?? (await downloadMysqld());
  if (!mysqld) throw new Error('Could not locate or download a mysqld binary');

  const baseDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sr-test-mysql-'));
  const dataDir = path.join(baseDir, 'data');
  const lowMemory = ['--innodb-buffer-pool-size=16M', '--performance-schema=OFF'];

  const init = spawnSync(mysqld, ['--no-defaults', '--initialize-insecure', `--datadir=${dataDir}`, ...lowMemory], {
    encoding: 'utf8',
  });
  if (init.status !== 0) {
    throw new Error(`mysqld --initialize failed (${init.status}): ${(init.stderr || '').slice(-800)}`);
  }

  const port = await freePort();
  const child = spawn(
    mysqld,
    [
      '--no-defaults',
      `--datadir=${dataDir}`,
      `--port=${port}`,
      '--bind-address=127.0.0.1',
      '--mysqlx=OFF',
      `--socket=${path.join(baseDir, 'mysql.sock')}`,
      // Defaults otherwise match a developer's local MySQL 8.0: SYSTEM time zone, strict SQL mode
      ...lowMemory,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
  );
  let stderr = '';
  child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-4000)));

  const config = { host: '127.0.0.1', port, user: 'root', password: '' };
  try {
    await waitForServer(config, child);
  } catch (err) {
    child.kill();
    throw new Error(`${err.message}\n${stderr}`);
  }

  const conn = await mysql.createConnection(config);
  const [[{ v }]] = await conn.query('SELECT VERSION() AS v');
  await conn.end();

  return {
    ...config,
    version: v,
    stop: async () => {
      const exited = new Promise((r) => (child.exitCode !== null ? r() : child.once('exit', r)));
      if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
      else child.kill();
      await exited;
      try {
        // Windows releases mysqld's file handles shortly after exit
        fs.rmSync(baseDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
      } catch (err) {
        console.warn(`Could not remove temporary MySQL data dir ${baseDir}: ${err.message}`);
      }
    },
  };
}
