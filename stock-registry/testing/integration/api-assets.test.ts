/**
 * Integration tests — durable asset, service schedule and maintenance API routes
 *
 *   /api/assets                         GET, POST
 *   /api/assets/[assetId]               GET, PATCH, DELETE
 *   /api/assets/[assetId]/schedule      PUT, DELETE
 *   /api/assets/[assetId]/maintenance   GET, POST
 *   /api/maintenance                    GET
 *   /api/maintenance/[maintenanceId]    PATCH
 */
import { SKIP_REASON, setupTestDatabase, teardownTestDatabase, sql } from '../support/test-db';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { call, as } from '../support/http';
import * as assetsRoute from '../../src/app/api/assets/route';
import * as assetRoute from '../../src/app/api/assets/[assetId]/route';
import * as scheduleRoute from '../../src/app/api/assets/[assetId]/schedule/route';
import * as assetMaintRoute from '../../src/app/api/assets/[assetId]/maintenance/route';
import * as maintenanceRoute from '../../src/app/api/maintenance/route';
import * as maintenanceItemRoute from '../../src/app/api/maintenance/[maintenanceId]/route';

const auditActions = async (id: string) =>
  (await sql('SELECT action FROM audit_logs WHERE entity_id = ? ORDER BY created_at, id', [id])).map((r) => r.action);
const scheduled = (assetId: string) =>
  sql("SELECT id, DATE_FORMAT(next_maintenance_date, '%Y-%m-%d') AS d FROM asset_maintenance_schedules WHERE asset_id = ? AND status = 'SCHEDULED'", [assetId]);

describe('assets & maintenance API', { skip: SKIP_REASON }, () => {
  before(() => setupTestDatabase());
  after(() => teardownTestDatabase());

  describe('/api/assets', () => {
    it('GET lists assets alphabetically with department and formatted purchase date', async () => {
      const res = await call(assetsRoute.GET, 'GET', '/api/assets');
      assert.equal(res.status, 200);
      assert.equal(res.body.length, 4);
      const mower = res.body.find((a: any) => a.id === 'ast-001');
      assert.deepEqual([mower.departmentName, mower.purchaseDate, mower.nextMaintenanceDate], ['Landscaping', '2025-03-15', null]);
    });

    it('GET filters by status and by module', async () => {
      const repair = await call(assetsRoute.GET, 'GET', '/api/assets', { query: { status: 'IN_REPAIR' } });
      assert.deepEqual(repair.body.map((a: any) => a.id), ['ast-003']);
      const plumbing = await call(assetsRoute.GET, 'GET', '/api/assets', { query: { moduleId: 'mod-plumbing' } });
      assert.deepEqual(plumbing.body.map((a: any) => a.id), ['ast-002']);
    });

    it('GET with an unknown status -> 400', async () => {
      assert.equal((await call(assetsRoute.GET, 'GET', '/api/assets', { query: { status: 'BROKEN' } })).status, 400);
    });

    const valid = { name: 'Pressure Washer', assetTag: 'AST-CLN-010', serialNumber: 'PW-1', department: 'Housekeeping', purchaseDate: '2026-01-15' };

    it('POST registers an asset (201) as ACTIVE by default and audits it', async () => {
      const res = await call(assetsRoute.POST, 'POST', '/api/assets', { body: valid, headers: as('usr-sai') });
      assert.equal(res.status, 201);
      assert.deepEqual([res.body.status, res.body.departmentName, res.body.purchaseDate], ['ACTIVE', 'Housekeeping', '2026-01-15']);
      assert.deepEqual(await auditActions(res.body.id), ['ASSET_CREATED']);
    });

    it('POST duplicate tag or serial -> 409', async () => {
      assert.equal((await call(assetsRoute.POST, 'POST', '/api/assets', { body: { ...valid, serialNumber: 'PW-2' } })).status, 409);
      assert.equal((await call(assetsRoute.POST, 'POST', '/api/assets', { body: { ...valid, assetTag: 'AST-NEW' } })).status, 409);
    });

    for (const [name, patch] of [
      ['missing name', { name: undefined }],
      ['blank tag', { assetTag: '  ' }],
      ['no department', { department: undefined }],
      ['unknown status', { status: 'STOLEN' }],
      ['non-ISO purchase date', { purchaseDate: '15/01/2026' }],
    ] as const) {
      it(`POST with ${name} -> 400`, async () => {
        const res = await call(assetsRoute.POST, 'POST', '/api/assets', { body: { ...valid, assetTag: `T-${name}`, serialNumber: `S-${name}`, ...patch } });
        assert.equal(res.status, 400);
      });
    }
  });

  describe('/api/assets/[assetId]', () => {
    const patch = (body: unknown) => call(assetRoute.PATCH, 'PATCH', '/api/assets/ast-003', { params: { assetId: 'ast-003' }, body });

    it('GET one asset; unknown -> 404', async () => {
      assert.equal((await call(assetRoute.GET, 'GET', '/api/assets/ast-004', { params: { assetId: 'ast-004' } })).body.assetTag, 'AST-ELE-004');
      assert.equal((await call(assetRoute.GET, 'GET', '/api/assets/x', { params: { assetId: 'x' } })).status, 404);
    });

    it('a status-only change is audited as ASSET_STATUS_CHANGED', async () => {
      const res = await patch({ status: 'ACTIVE' });
      assert.equal(res.status, 200);
      assert.equal(res.body.status, 'ACTIVE');
      const [row] = await sql("SELECT action, details FROM audit_logs WHERE entity_id = 'ast-003' ORDER BY created_at DESC, id DESC LIMIT 1");
      assert.deepEqual({ ...row }, { action: 'ASSET_STATUS_CHANGED', details: 'Status changed from IN_REPAIR to ACTIVE' });
    });

    it('a rename plus department move is audited as ASSET_UPDATED with both changes', async () => {
      const res = await patch({ name: 'Bosch Hammer', department: 'Masonry' });
      assert.equal(res.body.moduleId, 'mod-masonry');
      const [row] = await sql("SELECT action, details FROM audit_logs WHERE entity_id = 'ast-003' ORDER BY created_at DESC, id DESC LIMIT 1");
      assert.equal(row.action, 'ASSET_UPDATED');
      assert.match(row.details, /Renamed from ".*" to "Bosch Hammer"; Department changed from "Civil Engineering" to "Masonry"/);
    });

    it('invalid status / no fields / malformed JSON -> 400; unknown asset -> 404', async () => {
      assert.equal((await patch({ status: 'DISPOSED' })).status, 400);
      assert.equal((await patch({})).status, 400);
      assert.equal((await call(assetRoute.PATCH, 'PATCH', '/api/assets/ast-003', { params: { assetId: 'ast-003' }, rawBody: '[' })).status, 400);
      assert.equal((await call(assetRoute.PATCH, 'PATCH', '/api/assets/x', { params: { assetId: 'x' }, body: { status: 'LOST' } })).status, 404);
    });

    it('changing the tag to one already in use -> 409', async () => {
      assert.equal((await patch({ assetTag: 'AST-LAND-001' })).status, 409);
    });

    it('DELETE removes an asset without history, along with its notes', async () => {
      await sql("INSERT INTO entity_notes (id, entity_type, entity_id, author_id, author_name, content) VALUES ('note-del', 'ASSET', 'ast-003', 'u', 'U', 'x')");
      const res = await call(assetRoute.DELETE, 'DELETE', '/api/assets/ast-003', { params: { assetId: 'ast-003' } });
      assert.equal(res.status, 200);
      assert.equal((await sql("SELECT id FROM assets WHERE id = 'ast-003'")).length, 0);
      assert.equal((await sql("SELECT id FROM entity_notes WHERE id = 'note-del'")).length, 0);
      assert.equal((await call(assetRoute.DELETE, 'DELETE', '/api/assets/ast-003', { params: { assetId: 'ast-003' } })).status, 404);
    });

    it('DELETE of an asset that has service history does not fail with a server error', async () => {
      // ast-002 has a completed maintenance record (seed mr-002). The API must either
      // delete it or refuse with a client error explaining why — never a 500.
      const res = await call(assetRoute.DELETE, 'DELETE', '/api/assets/ast-002', { params: { assetId: 'ast-002' } });
      assert.ok(res.status < 500, `got ${res.status}: ${JSON.stringify(res.body)}`);
    });
  });

  describe('service schedule — PUT/DELETE /api/assets/[assetId]/schedule', () => {
    const put = (assetId: string, body: unknown) => call(scheduleRoute.PUT, 'PUT', `/api/assets/${assetId}/schedule`, { params: { assetId }, body, headers: as('usr-eshaan') });

    it('schedules the next service and shows it on the asset', async () => {
      const res = await put('ast-004', { nextMaintenanceDate: '2026-12-01' });
      assert.equal(res.status, 200);
      const asset = await call(assetRoute.GET, 'GET', '/api/assets/ast-004', { params: { assetId: 'ast-004' } });
      assert.equal(asset.body.nextMaintenanceDate, '2026-12-01');
    });

    it('re-sending the same date is a no-op', async () => {
      const before = (await auditActions('ast-004')).length;
      assert.equal((await put('ast-004', { nextMaintenanceDate: '2026-12-01' })).status, 200);
      assert.equal((await auditActions('ast-004')).length, before);
    });

    it('a new date reschedules in place (still one active schedule)', async () => {
      await put('ast-004', { nextMaintenanceDate: '2026-12-15' });
      assert.deepEqual((await scheduled('ast-004')).map((r) => r.d), ['2026-12-15']);
      assert.deepEqual((await auditActions('ast-004')).slice(-2), ['ASSET_SERVICE_SCHEDULED', 'ASSET_SERVICE_RESCHEDULED']);
      const [row] = await sql("SELECT performed_by AS p FROM audit_logs WHERE entity_id = 'ast-004' ORDER BY created_at DESC, id DESC LIMIT 1");
      assert.equal(row.p, 'Eshaan Jaiswal');
    });

    it('invalid date -> 400; unknown asset -> 404', async () => {
      assert.equal((await put('ast-004', { nextMaintenanceDate: '2026-13' })).status, 400);
      assert.equal((await put('ast-004', {})).status, 400);
      assert.equal((await put('ghost', { nextMaintenanceDate: '2026-12-01' })).status, 404);
    });

    it('DELETE cancels the scheduled service; a second DELETE -> 404', async () => {
      const del = () => call(scheduleRoute.DELETE, 'DELETE', '/api/assets/ast-004/schedule', { params: { assetId: 'ast-004' } });
      assert.equal((await del()).status, 200);
      assert.deepEqual(await scheduled('ast-004'), []);
      assert.equal((await del()).status, 404);
      assert.equal((await auditActions('ast-004')).at(-1), 'ASSET_SERVICE_CANCELLED');
    });

    it('an asset can be scheduled again after cancellation (no duplicate-key error)', async () => {
      assert.equal((await put('ast-004', { nextMaintenanceDate: '2027-01-10' })).status, 200);
      await call(scheduleRoute.DELETE, 'DELETE', '/api/assets/ast-004/schedule', { params: { assetId: 'ast-004' } });
      assert.equal((await put('ast-004', { nextMaintenanceDate: '2027-02-10' })).status, 200);
    });
  });

  describe('maintenance log — /api/assets/[assetId]/maintenance', () => {
    const log = (body: unknown, assetId = 'ast-001') =>
      call(assetMaintRoute.POST, 'POST', `/api/assets/${assetId}/maintenance`, { params: { assetId }, body, headers: as('usr-anvit') });
    let recordId: string;

    it('logging a service with a next date records history and schedules the next one', async () => {
      const res = await log({ completedAt: '2026-10-20', notes: 'Blade sharpened', nextMaintenanceDate: '2027-01-20' });
      assert.equal(res.status, 201);
      recordId = res.body.id;
      assert.deepEqual([res.body.completedAt, res.body.nextMaintenanceDate, res.body.status, res.body.createdBy], ['2026-10-20', '2027-01-20', 'SCHEDULED', 'usr-anvit']);
      assert.deepEqual((await scheduled('ast-001')).map((r) => r.d), ['2027-01-20']);
    });

    it('a second log replaces the active schedule', async () => {
      await log({ completedAt: '2026-10-25', nextMaintenanceDate: '2027-02-01' });
      assert.deepEqual((await scheduled('ast-001')).map((r) => r.d), ['2027-02-01']);
    });

    it('a log without a next date cancels the active schedule', async () => {
      await log({ completedAt: '2026-10-28' });
      assert.deepEqual(await scheduled('ast-001'), []);
    });

    it('GET returns history newest first and the current schedule', async () => {
      const res = await call(assetMaintRoute.GET, 'GET', '/api/assets/ast-001/maintenance', { params: { assetId: 'ast-001' } });
      assert.equal(res.status, 200);
      assert.equal(res.body.nextMaintenanceDate, null);
      assert.deepEqual(res.body.history.map((h: any) => h.completedAt), ['2026-10-28', '2026-10-25', '2026-10-20', '2026-09-01']);
    });

    for (const [name, body] of [
      ['missing completedAt', {}],
      ['timestamp instead of date', { completedAt: '2026-10-20T10:00:00Z' }],
      ['bad next date', { completedAt: '2026-10-20', nextMaintenanceDate: 'soon' }],
      ['numeric notes', { completedAt: '2026-10-20', notes: 7 }],
    ] as const) {
      it(`POST with ${name} -> 400`, async () => assert.equal((await log(body)).status, 400));
    }

    it('unknown asset -> 404 (GET and POST)', async () => {
      assert.equal((await log({ completedAt: '2026-10-20' }, 'ghost')).status, 404);
      assert.equal((await call(assetMaintRoute.GET, 'GET', '/api/assets/ghost/maintenance', { params: { assetId: 'ghost' } })).status, 404);
    });

    describe('PATCH /api/maintenance/[maintenanceId]', () => {
      const patchRecord = (id: string, body: unknown) => call(maintenanceItemRoute.PATCH, 'PATCH', `/api/maintenance/${id}`, { params: { maintenanceId: id }, body });

      it('re-activates a cancelled schedule with a new date', async () => {
        const res = await patchRecord(recordId, { status: 'SCHEDULED', nextMaintenanceDate: '2027-03-03' });
        assert.equal(res.status, 200);
        assert.deepEqual([res.body.status, res.body.nextMaintenanceDate], ['SCHEDULED', '2027-03-03']);
      });

      it('cancels it again', async () => {
        assert.equal((await patchRecord(recordId, { status: 'CANCELLED' })).body.status, 'CANCELLED');
      });

      for (const [name, body] of [
        ['empty body', {}],
        ['unsupported field', { notes: 'x' }],
        ['bad status', { status: 'DONE' }],
        ['SCHEDULED without a date', { status: 'SCHEDULED' }],
      ] as const) {
        it(`${name} -> 400`, async () => assert.equal((await patchRecord(recordId, body)).status, 400));
      }

      it('unknown schedule -> 404', async () => assert.equal((await patchRecord('nope', { status: 'CANCELLED' })).status, 404));
    });
  });

  describe('GET /api/maintenance', () => {
    it('lists completed services across assets with names, newest first', async () => {
      const res = await call(maintenanceRoute.GET, 'GET', '/api/maintenance');
      assert.equal(res.status, 200);
      assert.equal(res.body[0].completedAt, '2026-10-28');
      assert.ok(res.body.every((r: any) => r.assetName));
    });

    it('filters by an inclusive date range', async () => {
      const res = await call(maintenanceRoute.GET, 'GET', '/api/maintenance', { query: { from: '2026-08-15', to: '2026-09-01' } });
      assert.deepEqual(res.body.map((r: any) => r.completedAt), ['2026-09-01', '2026-08-15']);
    });

    it('rejects non-ISO dates', async () => {
      assert.equal((await call(maintenanceRoute.GET, 'GET', '/api/maintenance', { query: { from: 'yesterday' } })).status, 400);
    });
  });
});
