#!/usr/bin/env node
/**
 * Test runner for the Stock Registry module.
 *
 *   node testing/run-tests.mjs                 # every suite
 *   node testing/run-tests.mjs unit fuzz       # selected suites
 *   node testing/run-tests.mjs --coverage      # + V8 code coverage for unit/integration
 *
 * Suites: unit | integration | e2e | fuzz | mutation
 *
 * - Starts one throwaway MySQL 8.0 server for the suites that need a database
 *   (each test file then creates and drops its own database on it).
 * - For e2e, also starts the Next.js app (`next dev`) against a seeded database.
 * - Writes per-suite logs + JUnit XML and a summary to testing/reports/.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { startMySQL } from './support/mysql-server.mjs';

const TESTING_DIR = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(TESTING_DIR, '..');
const REPORTS = path.join(TESTING_DIR, 'reports');
const REGISTER = path.join(TESTING_DIR, 'support', 'register.cjs');

const SUITES = {
  unit: { dir: 'unit', db: false, label: 'Unit tests' },
  integration: { dir: 'integration', db: true, label: 'Integration tests' },
  e2e: { dir: 'e2e', db: true, server: true, label: 'End-to-end (system) tests', concurrency: 1 },
  fuzz: { dir: 'fuzz', db: true, label: 'Fuzz tests' },
  mutation: { script: 'mutation/run-mutation.mjs', db: false, label: 'Mutation testing' },
};

const args = process.argv.slice(2);
const coverage = args.includes('--coverage');
const selected = args.filter((a) => !a.startsWith('--'));
const suites = selected.length ? selected : Object.keys(SUITES);
for (const s of suites) if (!SUITES[s]) throw new Error(`Unknown suite "${s}". Use: ${Object.keys(SUITES).join(', ')}`);

fs.mkdirSync(REPORTS, { recursive: true });

function listTests(dir) {
  const root = path.join(TESTING_DIR, dir);
  const out = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.test\.tsx?$/.test(e.name)) out.push(path.relative(APP_DIR, full));
    }
  };
  if (fs.existsSync(root)) walk(root);
  return out.sort();
}

function run(cmd, cmdArgs, { env, logFile }) {
  return new Promise((resolve) => {
    const child = spawn(cmd, cmdArgs, { cwd: APP_DIR, env, stdio: ['ignore', 'pipe', 'pipe'] });
    const log = fs.createWriteStream(logFile);
    let output = '';
    const onData = (d) => {
      process.stdout.write(d);
      log.write(d);
      output += d;
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('close', (code) => {
      log.end();
      resolve({ code, output });
    });
  });
}

/** Totals from the spec reporter's closing summary block. */
function parseSummary(output) {
  const n = (key) => Number(output.match(new RegExp(`ℹ ${key} (\\d+)`))?.[1] ?? 0);
  const coverageLine = output.match(/ℹ all files\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)\s*\|\s*([\d.]+)/);
  return {
    tests: n('tests'),
    passed: n('pass'),
    failed: n('fail'),
    skipped: n('skipped'),
    cancelled: n('cancelled'),
    durationMs: Number(output.match(/ℹ duration_ms ([\d.]+)/)?.[1] ?? 0),
    coverage: coverageLine
      ? { lines: Number(coverageLine[1]), branches: Number(coverageLine[2]), functions: Number(coverageLine[3]) }
      : undefined,
  };
}

function freePort() {
  return new Promise((resolve) => {
    const srv = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function readSql(file) {
  return fs
    .readFileSync(path.join(APP_DIR, 'database', file), 'utf8')
    .replace(/^\s*CREATE DATABASE[\s\S]*?;\s*$/gim, '')
    .replace(/^\s*USE\s+\w+\s*;\s*$/gim, '');
}

async function createSeededDatabase(db, name) {
  const conn = await mysql.createConnection({ host: db.host, port: db.port, user: db.user, password: db.password, multipleStatements: true });
  await conn.query(`DROP DATABASE IF EXISTS \`${name}\``);
  await conn.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await conn.query(`USE \`${name}\``);
  await conn.query(readSql('schema.sql'));
  await conn.query(readSql('seeds.sql'));
  await conn.end();
}

function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
  else child.kill('SIGTERM');
}

async function startNextServer(db) {
  const dbName = 'sr_e2e';
  await createSeededDatabase(db, dbName);
  const port = await freePort();
  const nextBin = path.join(APP_DIR, 'node_modules', 'next', 'dist', 'bin', 'next');
  const env = {
    ...process.env,
    DB_HOST: db.host,
    DB_PORT: String(db.port),
    DB_USER: db.user,
    DB_PASSWORD: db.password,
    DB_NAME: dbName,
    NEXT_TELEMETRY_DISABLED: '1',
    // Separate build dir: never collide with a developer's running `npm run dev`
    NEXT_DIST_DIR: '.next-test',
    // A bounded heap keeps webpack within memory-capped CI/sandbox environments
    NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --max-old-space-size=1024`.trim(),
  };
  const child = spawn(process.execPath, [nextBin, 'dev', '-p', String(port), '-H', '127.0.0.1'], {
    cwd: APP_DIR,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const log = fs.createWriteStream(path.join(REPORTS, 'e2e-next-server.log'));
  child.stdout.pipe(log);
  child.stderr.pipe(log);

  const baseUrl = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 180_000;
  let ready = false;
  while (!ready && Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error('next dev exited early; see testing/reports/e2e-next-server.log');
    try {
      ready = (await fetch(`${baseUrl}/api/users`, { signal: AbortSignal.timeout(60_000) })).ok;
    } catch {
      // not up yet
    }
    if (!ready) await new Promise((r) => setTimeout(r, 1000));
  }
  if (!ready) {
    killTree(child);
    throw new Error('next dev did not become ready within 3 minutes; see testing/reports/e2e-next-server.log');
  }
  // Compile the pages once so the first UI test is not penalised by on-demand compilation
  for (const p of ['/', '/stock', '/stock/item-cement', '/stock/assets/ast-001', '/audit', '/recycle-bin', '/calendar']) {
    await fetch(baseUrl + p, { signal: AbortSignal.timeout(180_000) }).catch(() => {});
  }
  return { baseUrl, dbName, stop: () => killTree(child) };
}

const results = {};
let db = null;
let server = null;

try {
  if (suites.some((s) => SUITES[s].db)) {
    process.stdout.write('\n▶ Starting MySQL test server... ');
    db = await startMySQL();
    console.log(`MySQL ${db.version} on ${db.host}:${db.port}`);
  }

  for (const name of suites) {
    const suite = SUITES[name];
    console.log(`\n━━━━━━━━ ${suite.label} ━━━━━━━━`);
    const env = { ...process.env, FORCE_COLOR: '0' };
    if (db) Object.assign(env, { TEST_DB_HOST: db.host, TEST_DB_PORT: String(db.port), TEST_DB_USER: db.user, TEST_DB_PASSWORD: db.password });

    if (suite.script) {
      const { code, output } = await run(process.execPath, [path.join(TESTING_DIR, suite.script)], {
        env,
        logFile: path.join(REPORTS, `${name}.log`),
      });
      const json = path.join(REPORTS, `${name}.json`);
      results[name] = { label: suite.label, exitCode: code, ...(fs.existsSync(json) ? JSON.parse(fs.readFileSync(json, 'utf8')) : {}), output: undefined };
      void output;
      continue;
    }

    if (suite.server) {
      try {
        server = await startNextServer(db);
        env.E2E_BASE_URL = server.baseUrl;
        console.log(`Next.js app running at ${server.baseUrl}`);
      } catch (err) {
        console.error(`Could not start the app for E2E tests: ${err.message}`);
        results[name] = { label: suite.label, files: 0, exitCode: 1, error: err.message, tests: 0, passed: 0, failed: 0, skipped: 0 };
        continue;
      }
    }

    const files = listTests(suite.dir);
    const nodeArgs = [
      '-r', REGISTER,
      '--test',
      `--test-concurrency=${suite.concurrency ?? 4}`,
      `--test-timeout=${suite.server ? 300_000 : 120_000}`,
      '--test-reporter=spec', '--test-reporter-destination=stdout',
      '--test-reporter=junit', `--test-reporter-destination=${path.join(REPORTS, `${name}.junit.xml`)}`,
    ];
    if (coverage && (name === 'unit' || name === 'integration')) {
      nodeArgs.push('--experimental-test-coverage', '--test-coverage-include=src/**');
    }
    const { code, output } = await run(process.execPath, [...nodeArgs, ...files], { env, logFile: path.join(REPORTS, `${name}.log`) });
    results[name] = { label: suite.label, files: files.length, exitCode: code, ...parseSummary(output) };

    if (server) {
      server.stop();
      server = null;
    }
  }
} finally {
  if (server) server.stop();
  if (db) await db.stop();
}

const tested = Object.values(results).filter((r) => typeof r.tests === 'number');
const totals = tested.reduce(
  (t, r) => ({ tests: t.tests + r.tests, passed: t.passed + r.passed, failed: t.failed + r.failed, skipped: t.skipped + r.skipped }),
  { tests: 0, passed: 0, failed: 0, skipped: 0 }
);
const summary = { generatedAt: new Date().toISOString(), node: process.version, mysql: db?.version, suites: results, totals };
fs.writeFileSync(path.join(REPORTS, 'summary.json'), JSON.stringify(summary, null, 2));

console.log('\n━━━━━━━━ Summary ━━━━━━━━');
for (const [name, r] of Object.entries(results)) {
  if (typeof r.tests === 'number') {
    console.log(`${r.label.padEnd(28)} tests ${String(r.tests).padStart(4)}  pass ${String(r.passed).padStart(4)}  fail ${String(r.failed).padStart(3)}  skipped ${r.skipped}`);
  } else if (r.mutants) {
    console.log(`${r.label.padEnd(28)} mutants ${r.mutants}  killed ${r.killed}  survived ${r.survived}  score ${r.score}%`);
  } else {
    console.log(`${name}: exit ${r.exitCode}`);
  }
}
console.log(`${'TOTAL'.padEnd(28)} tests ${String(totals.tests).padStart(4)}  pass ${String(totals.passed).padStart(4)}  fail ${String(totals.failed).padStart(3)}  skipped ${totals.skipped}`);
console.log(`\nReports written to ${path.relative(process.cwd(), REPORTS)}`);

process.exitCode = Object.values(results).some((r) => r.exitCode) ? 1 : 0;
