/**
 * Integration tests — MySQL schema, seed data and migrations (database/*.sql)
 *
 * Runs the real DDL against MySQL 8.0 and checks that the constraints the
 * application relies on are actually enforced by the database.
 */
import { DB_AVAILABLE, SKIP_REASON, TEST_DB_NAME, setupTestDatabase, teardownTestDatabase, rawConnection, readSql, sql } from '../support/test-db';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { applyTransaction } from '../../src/lib/transactions';

async function rejectsWith(statement: string, code: string, params: unknown[] = []) {
  await assert.rejects(sql(statement, params), (err: any) => {
    assert.equal(err.code, code, err.message);
    return true;
  });
}

describe('database schema & seeds', { skip: SKIP_REASON }, () => {
  before(() => setupTestDatabase());
  after(() => teardownTestDatabase());

  it('creates every table the application queries', async () => {
    const rows = await sql<{ t: string }>('SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ?', [TEST_DB_NAME]);
    const tables = rows.map((r) => r.t).sort();
    for (const t of ['modules', 'stock_items', 'stock_transactions', 'assets', 'asset_maintenance_records', 'asset_maintenance_schedules', 'audit_logs', 'entity_notes', 'calendar_events']) {
      assert.ok(tables.includes(t), `missing table ${t}`);
    }
  });

  it('seeds the expected fixture volumes', async () => {
    const count = async (t: string) => Number((await sql(`SELECT COUNT(*) AS n FROM ${t}`))[0].n);
    assert.deepEqual(
      {
        modules: await count('modules'),
        stock_items: await count('stock_items'),
        stock_transactions: await count('stock_transactions'),
        assets: await count('assets'),
        audit_logs: await count('audit_logs'),
        entity_notes: await count('entity_notes'),
        calendar_events: await count('calendar_events'),
      },
      { modules: 10, stock_items: 8, stock_transactions: 5, assets: 4, audit_logs: 6, entity_notes: 6, calendar_events: 2 }
    );
  });

  it('seeded ledger entries are arithmetically consistent', async () => {
    const rows = await sql('SELECT id, type, quantity, balance_before AS b, balance_after AS a FROM stock_transactions');
    for (const r of rows) assert.equal(applyTransaction(r.type, r.b, r.quantity), r.a, r.id);
  });

  it("each seeded item's stock on hand equals its latest ledger balance", async () => {
    const rows = await sql(`
      SELECT s.id, s.current_stock AS stock,
             (SELECT t.balance_after FROM stock_transactions t WHERE t.item_id = s.id ORDER BY t.created_at DESC LIMIT 1) AS lastBalance
      FROM stock_items s HAVING lastBalance IS NOT NULL`);
    assert.ok(rows.length > 0);
    for (const r of rows) assert.equal(r.stock, r.lastBalance, r.id);
  });

  it('every child module points at an existing parent', async () => {
    const orphans = await sql('SELECT c.id FROM modules c LEFT JOIN modules p ON p.id = c.parent_id WHERE c.parent_id IS NOT NULL AND p.id IS NULL');
    assert.deepEqual(orphans, []);
  });

  describe('constraints', () => {
    const insertItem = (id: string, sku: string, extra = '', values = '') =>
      `INSERT INTO stock_items (id, module_id, sku, name, unit${extra}) VALUES ('${id}', 'mod-civil', '${sku}', 'Test', 'Units'${values})`;

    it('SKU is unique', () => rejectsWith(insertItem('dup-1', 'CIV-MAS-001'), 'ER_DUP_ENTRY'));
    it('stock cannot be negative (UNSIGNED, strict mode)', () =>
      rejectsWith(insertItem('neg-1', 'NEG-1', ', current_stock', ', -1'), 'ER_WARN_DATA_OUT_OF_RANGE'));
    it('reorder quantity must be positive', () =>
      rejectsWith(insertItem('ro-1', 'RO-1', ', reorder_qty', ', 0'), 'ER_CHECK_CONSTRAINT_VIOLATED'));
    it('item must belong to an existing module', () =>
      rejectsWith("INSERT INTO stock_items (id, module_id, sku, name, unit) VALUES ('fk-1', 'mod-nope', 'FK-1', 'X', 'U')", 'ER_NO_REFERENCED_ROW_2'));
    it('a module with children or items cannot be deleted', () => rejectsWith("DELETE FROM modules WHERE id = 'mod-civil'", 'ER_ROW_IS_REFERENCED_2'));
    it('an item with ledger history cannot be hard-deleted directly', () =>
      rejectsWith("DELETE FROM stock_items WHERE id = 'item-cement'", 'ER_ROW_IS_REFERENCED_2'));

    it('ledger quantity must be positive except for ADJUST', async () => {
      const tx = (id: string, type: string, qty: number) =>
        `INSERT INTO stock_transactions (id, item_id, type, quantity, balance_before, balance_after, performed_by)
         VALUES ('${id}', 'item-tiles', '${type}', ${qty}, 60, 60, 'test')`;
      await rejectsWith(tx('q0-issue', 'ISSUE', 0), 'ER_CHECK_CONSTRAINT_VIOLATED');
      await sql(tx('q0-adjust', 'ADJUST', 0));
    });

    it('ledger type is restricted to the four movement types', () =>
      rejectsWith(
        `INSERT INTO stock_transactions (id, item_id, type, quantity, balance_before, balance_after, performed_by)
         VALUES ('bad-type', 'item-tiles', 'TRANSFER', 1, 1, 1, 'x')`,
        'WARN_DATA_TRUNCATED'
      ));

    it('an asset has at most one SCHEDULED service, but any number of CANCELLED ones', async () => {
      const sched = (id: string, status: string) =>
        `INSERT INTO asset_maintenance_schedules (id, asset_id, next_maintenance_date, status, updated_by)
         VALUES ('${id}', 'ast-002', '2027-01-01', '${status}', 'test')`;
      await sql(sched('s-1', 'SCHEDULED'));
      await rejectsWith(sched('s-2', 'SCHEDULED'), 'ER_DUP_ENTRY');
      await sql(sched('c-1', 'CANCELLED'));
      await sql(sched('c-2', 'CANCELLED'));
    });

    it('asset tag and serial number are unique', async () => {
      const asset = (id: string, tag: string, serial: string) =>
        `INSERT INTO assets (id, module_id, name, asset_tag, serial_number) VALUES ('${id}', 'mod-civil', 'X', '${tag}', '${serial}')`;
      await rejectsWith(asset('a-dup-tag', 'AST-LAND-001', 'NEW-SN'), 'ER_DUP_ENTRY');
      await rejectsWith(asset('a-dup-sn', 'NEW-TAG', 'HRU-882910'), 'ER_DUP_ENTRY');
    });
  });
});

describe('database migrations', { skip: SKIP_REASON }, () => {
  const MIGRATION_DB = `${TEST_DB_NAME}_mig`;
  const MIGRATIONS = [
    'migrations/001_add_assets_and_maintenance.sql',
    'migrations/002_add_audit_recycle_handover_notes.sql',
    'migrations/003_entity_notes_and_ledger_recycle.sql',
    'migrations/004_one_active_schedule_per_asset.sql',
    'migrations/005_add_calendar_events.sql',
  ];
  let conn: Awaited<ReturnType<typeof rawConnection>>;

  before(async () => {
    if (!DB_AVAILABLE) return;
    conn = await rawConnection(null);
    await conn.query(`DROP DATABASE IF EXISTS \`${MIGRATION_DB}\``);
    await conn.query(`CREATE DATABASE \`${MIGRATION_DB}\``);
    await conn.query(`USE \`${MIGRATION_DB}\``);
    await conn.query(readSql('schema.sql'));
  });

  after(async () => {
    if (!conn) return;
    await conn.query(`DROP DATABASE IF EXISTS \`${MIGRATION_DB}\``);
    await conn.end();
  });

  it('all migrations apply cleanly on top of the current schema, twice (idempotent)', async () => {
    for (let pass = 0; pass < 2; pass++) {
      for (const m of MIGRATIONS) await conn.query(readSql(m));
    }
  });

  it('migration 004 repairs the legacy one-cancelled-row-per-asset bug', async () => {
    // Recreate the pre-004 index layout
    await conn.query(`ALTER TABLE asset_maintenance_schedules
      DROP INDEX uq_one_scheduled_per_asset, DROP COLUMN active_asset_id,
      ADD UNIQUE KEY uq_active_asset_schedule (asset_id, status)`);
    await conn.query("INSERT INTO modules (id, name) VALUES ('m', 'M')");
    await conn.query("INSERT INTO assets (id, module_id, name, asset_tag, serial_number) VALUES ('a', 'm', 'A', 'T', 'S')");
    const cancelled = (id: string) =>
      conn.query(`INSERT INTO asset_maintenance_schedules (id, asset_id, next_maintenance_date, status, updated_by)
                  VALUES ('${id}', 'a', '2027-01-01', 'CANCELLED', 'x')`);
    await cancelled('c1');
    await assert.rejects(cancelled('c2'), /Duplicate entry/, 'legacy layout rejects a second cancelled row');

    await conn.query(readSql(MIGRATIONS[3]));
    await cancelled('c2');
    const [keys]: any = await conn.query(
      "SELECT index_name AS k FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'asset_maintenance_schedules'"
    );
    const names = keys.map((r: any) => r.k);
    assert.ok(names.includes('uq_one_scheduled_per_asset'));
    assert.ok(!names.includes('uq_active_asset_schedule'));
  });

  it('migration 005 adds calendar_events to a database created before it', async () => {
    await conn.query('DROP TABLE calendar_events');
    await conn.query(readSql(MIGRATIONS[4]));
    const [cols]: any = await conn.query(
      "SELECT column_name AS c FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'calendar_events'"
    );
    const names = cols.map((r: any) => r.c);
    for (const c of ['id', 'title', 'target_date', 'recurrence', 'status', 'central_event_id', 'deleted_at']) {
      assert.ok(names.includes(c), `missing column ${c}`);
    }
    // deleting a module keeps its events, unlinked
    await conn.query("INSERT INTO modules (id, name) VALUES ('m5', 'M5')");
    await conn.query("INSERT INTO calendar_events (id, title, target_date, module_id, created_by) VALUES ('e5', 'E', '2027-01-01', 'm5', 'x')");
    await conn.query("DELETE FROM modules WHERE id = 'm5'");
    const [[event]]: any = await conn.query("SELECT module_id FROM calendar_events WHERE id = 'e5'");
    assert.equal(event.module_id, null);
  });
});
