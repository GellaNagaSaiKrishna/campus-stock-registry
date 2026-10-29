#!/usr/bin/env node
/**
 * Mutation testing for the unit suite.
 *
 * Each mutant is a small, deliberate bug of the kind developers actually make
 * (off-by-one comparison, flipped sign, wrong branch, dropped guard). For every
 * mutant the unit tests are re-run with the bug injected in memory:
 *   - tests fail  -> mutant KILLED   (the suite detects that bug)
 *   - tests pass  -> mutant SURVIVED (a gap in the suite)
 * Mutation score = killed / total.
 *
 *   node testing/mutation/run-mutation.mjs
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = path.resolve(HERE, '../..');
const REPORTS = path.resolve(HERE, '../reports');
const require = createRequire(import.meta.url);
const { transform } = require('sucrase');

const src = (f) => path.join(APP, 'src', 'lib', f);

/** [file, operator class, description, find, replace] — `find` is matched in the compiled JS */
const MUTANTS = [
  // transactions.ts — ledger rules
  ['transactions.ts', 'relational', 'ADJUST rejects a zero count', "req.quantity < 0 : req.quantity <= 0", "req.quantity <= 0 : req.quantity <= 0"],
  ['transactions.ts', 'relational', 'zero quantity accepted for RESTOCK/ISSUE', "req.quantity < 0 : req.quantity <= 0", "req.quantity < 0 : req.quantity < 0"],
  ['transactions.ts', 'relational', 'issuing the exact stock on hand is refused', 'req.quantity > currentStock', 'req.quantity >= currentStock'],
  ['transactions.ts', 'logical', 'SCRAP skips the negative-stock guard', "(req.type === 'ISSUE' || req.type === 'SCRAP') && req.quantity > currentStock", "(req.type === 'ISSUE') && req.quantity > currentStock"],
  ['transactions.ts', 'negated condition', 'fractional quantities accepted', '!Number.isInteger(req.quantity)', 'false'],
  ['transactions.ts', 'negated condition', 'blank performedBy accepted', '!req.performedBy.trim()', 'false'],
  ['transactions.ts', 'arithmetic', 'RESTOCK subtracts', 'return currentStock + quantity;', 'return currentStock - quantity;'],
  ['transactions.ts', 'arithmetic', 'ISSUE/SCRAP adds', 'return currentStock - quantity;', 'return currentStock + quantity;'],
  ['transactions.ts', 'return value', 'ADJUST adds instead of setting', 'return quantity;', 'return currentStock + quantity;'],
  ['transactions.ts', 'relational', 'replay refuses an issue that empties stock', 'entry.quantity > balance', 'entry.quantity >= balance'],
  // alerts.ts / types.ts — low-stock classification
  ['alerts.ts', 'relational', 'empty shelf not CRITICAL', 'currentStock <= 0', 'currentStock < 0'],
  ['alerts.ts', 'relational', 'stock == threshold not WARNING', 'currentStock <= minThreshold', 'currentStock < minThreshold'],
  ['alerts.ts', 'conditional', 'WARNING sorted before CRITICAL', "a.severity === 'CRITICAL' ? -1 : 1", "a.severity === 'CRITICAL' ? 1 : -1"],
  ['alerts.ts', 'arithmetic', 'alerts sorted by descending stock', 'return a.currentStock - b.currentStock;', 'return b.currentStock - a.currentStock;'],
  ['alerts.ts', 'relational', 'module filter inverted', 'i.moduleId === moduleId', 'i.moduleId !== moduleId'],
  ['types.ts', 'relational', 'status: stock == threshold shown as in-stock', 'currentStock <= minThreshold', 'currentStock < minThreshold'],
  ['types.ts', 'relational', 'status: zero stock shown as low-stock', 'currentStock <= 0', 'currentStock < 0'],
  // departments.ts — hierarchy
  ['departments.ts', 'logical', 'dangling parent id crashes tree build', 'dept.parentId && map.has(dept.parentId)', 'dept.parentId'],
  ['departments.ts', 'arithmetic', 'flattened depth not incremented', 'depth + 1', 'depth'],
  ['departments.ts', 'statement', 'breadcrumb built in reverse', 'parts.unshift(', 'parts.push('],
  ['departments.ts', 'logical', 'ancestor walk loses cycle guard', 'current && !visited.has(current)', 'current && visited.size < 50'],
  // users.ts / identity.ts — actor resolution
  ['users.ts', 'relational', 'two-word names use first two letters', 'parts.length >= 2', 'parts.length > 2'],
  ['users.ts', 'constant', 'single-word initials truncated to one letter', 'name.slice(0, 2)', 'name.slice(0, 1)'],
  ['identity.ts', 'statement', 'x-user-id header ignored', "request.headers.get('x-user-id')", 'null'],
  ['identity.ts', 'statement', 'cookie value not URL-decoded', 'decodeURIComponent(match[1])', 'match[1]'],
  ['identity.ts', 'negated condition', 'unknown header id trusted', 'if (_users.findUser.call(void 0, trimmed))', 'if (true)'],
  // calendar-events.ts / calendar-bin.ts — scheduling
  ['calendar-events.ts', 'relational', 'event due today shown as overdue', 'date < today', 'date <= today'],
  ['calendar-events.ts', 'constant', 'four restock reminders instead of three', '.slice(0, 3)', '.slice(0, 4)'],
  ['calendar-events.ts', 'conditional', 'completed custom events shown as pending', "e.status === 'COMPLETED' ? 'completed'", "e.status === 'COMPLETED' ? 'pending'"],
  ['calendar-events.ts', 'arithmetic', 'month off by one in date keys', 'date.getMonth() + 1', 'date.getMonth()'],
  ['calendar-bin.ts', 'relational', 'expired events kept in the bin', 'daysRemaining(e.deletedAt) > 0', 'daysRemaining(e.deletedAt) >= 0'],
  // audit.ts / entity-notes.ts — in-memory fallbacks
  ['audit.ts', 'relational', 'action filter inverted (offline)', 'logs.filter((l) => l.action === options.action)', 'logs.filter((l) => l.action !== options.action)'],
  ['audit.ts', 'constant', 'entries appended instead of newest-first', '.unshift(entry)', '.push(entry)'],
  ['entity-notes.ts', 'statement', 'note content not trimmed', 'const content = data.content.trim();', 'const content = data.content;'],
  ['entity-notes.ts', 'relational', 'audit excerpt never truncated', 'text.length > max', 'text.length > max * 2'],
];

const unitTests = fs
  .readdirSync(path.join(HERE, '..', 'unit'))
  .filter((f) => /\.test\.tsx?$/.test(f))
  .map((f) => path.join('testing', 'unit', f));

function runUnitTests(env) {
  const r = spawnSync(
    process.execPath,
    ['-r', './testing/support/register.cjs', '-r', './testing/mutation/mutant-hook.cjs', '--test', '--test-timeout=20000', '--test-reporter=spec', ...unitTests],
    { cwd: APP, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 180_000 }
  );
  return r;
}

console.log(`Mutation testing: ${MUTANTS.length} mutants against ${unitTests.length} unit test files\n`);

const baseline = runUnitTests({});
if (baseline.status !== 0) {
  console.error('Baseline unit tests fail — fix them before mutation testing.\n', baseline.stdout.slice(-2000));
  process.exit(1);
}

/** Offset of the first occurrence of `find` that sits on a code line (not inside a comment). */
function codeOffset(code, find) {
  for (let i = code.indexOf(find); i !== -1; i = code.indexOf(find, i + 1)) {
    const lineStart = code.lastIndexOf('\n', i) + 1;
    const line = code.slice(lineStart, i).trim();
    if (!/^(\*|\/\*|\/\/)/.test(line)) return i;
  }
  return -1;
}

const results = [];
for (const [file, operator, description, find, replace] of MUTANTS) {
  const compiled = transform(fs.readFileSync(src(file), 'utf8'), { transforms: ['typescript', 'imports'], filePath: src(file) }).code;
  const offset = codeOffset(compiled, find);
  if (offset === -1) {
    results.push({ file, operator, description, status: 'INVALID' });
    console.log(`  ?  ${file.padEnd(20)} ${description}  (pattern not found in code)`);
    continue;
  }
  const t0 = Date.now();
  const r = runUnitTests({ MUTANT_FILE: src(file), MUTANT_FIND: find, MUTANT_REPLACE: replace, MUTANT_OFFSET: String(offset) });
  if (`${r.stdout}${r.stderr}`.includes('Mutant not applicable')) {
    results.push({ file, operator, description, status: 'INVALID' });
    console.log(`  ?  ${file.padEnd(20)} ${description}  (could not be injected)`);
    continue;
  }
  const failing = Number(r.stdout.match(/ℹ fail (\d+)/)?.[1] ?? 0);
  const status = r.status === 0 ? 'SURVIVED' : 'KILLED';
  results.push({ file, operator, description, status, failingTests: failing, ms: Date.now() - t0 });
  console.log(`  ${status === 'KILLED' ? '✔' : '✖'}  ${status.padEnd(8)} ${file.padEnd(20)} ${description}${status === 'KILLED' ? `  (${failing} tests failed)` : ''}`);
}

const valid = results.filter((r) => r.status !== 'INVALID');
const killed = valid.filter((r) => r.status === 'KILLED').length;
const summary = {
  tool: 'custom mutation runner (testing/mutation/run-mutation.mjs)',
  mutants: valid.length,
  killed,
  survived: valid.length - killed,
  invalid: results.length - valid.length,
  score: Math.round((killed / valid.length) * 1000) / 10,
  results,
};
fs.mkdirSync(REPORTS, { recursive: true });
fs.writeFileSync(path.join(REPORTS, 'mutation.json'), JSON.stringify(summary, null, 2));
console.log(`\nMutation score: ${killed}/${valid.length} killed = ${summary.score}%  (${summary.invalid} invalid)`);
