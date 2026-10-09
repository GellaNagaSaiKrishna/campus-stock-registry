# Weekly Project Progress Report — Week 3

**Project:** Campus Infrastructure Management System (IMS) — Stock Registry & Alert Subsystem  
**Group:** Project Group 27 (Module 28)  
**Primary Investigator (PI):** Sushobhan Sen (`sushobhan.sen@iitgn.ac.in`)  
**Point of Contact (PoC):** Hemant Yadav (`hemant.yadav@iitgn.ac.in`)  
**Date of Report:** October 8, 2026

---

## 1. Summary

Week 3 focused on aligning the implementation with the REST API specification and replacing mock-backed API paths with MySQL persistence. The stock catalog, transactions, alerts, modules, and permissions now use the database-backed path.

The SuperApp authentication/authorization protocol and Central Calendar payload remain externally owned dependencies. Asset APIs, maintenance workflows, and their database schema are planned for Week 4.

## 2. Work Completed

### A. API contract review and documentation

- Reviewed `contracts/api-specification.md` against the route handlers, shared libraries, schema, and seed data.
- Created and maintained `contracts/api-specification-gaps.md` to record discrepancies, implementation status, unresolved decisions, and estimates.
- Documented `ADJUST` semantics: `quantity` is the absolute physical stock count, so `ADJUST` may use `quantity: 0` and sets `balanceAfter = quantity`.
- Distinguished movement quantities from adjustment counts: `RESTOCK`, `ISSUE`, and `SCRAP` require positive quantities.

### B. Transaction model and persistence

- Extended transaction types to include `RESTOCK`, `ISSUE`, `ADJUST`, and `SCRAP`.
- Added `balanceBefore`, `referenceId`, and `notes` to transaction records.
- Added validation for `ADJUST` and `SCRAP`, including negative-inventory protection for `ISSUE` and `SCRAP`.
- Replaced the mock transaction route with MySQL-backed operations.
- Implemented `SELECT ... FOR UPDATE` row locking.
- Wrapped the stock update and immutable ledger insertion in one transaction with commit and rollback handling.
- Updated the schema constraint so zero quantity is valid only for `ADJUST`.
- Verified an end-to-end `ADJUST` request that changed `item-cement` from 120 to 0 and created a persisted ledger record.

### C. Stock catalog API alignment

- Updated `POST /api/stock` to validate required strings and numeric fields.
- Preserved explicit zero values using nullish defaults instead of truthiness defaults.
- Returned the complete created item with `201 Created`.
- Updated `PATCH /api/stock/{itemId}` to accept documented camelCase fields and map them to database columns internally.
- Added validation, missing-item handling, duplicate-SKU handling, and full updated-item responses.

### D. Alerts, modules, and permissions database migration

- Migrated `GET /api/alerts` from mock stock data to a parameterized MySQL query.
- Preserved module filtering, critical/warning classification, and critical-first ordering.
- Migrated `GET /api/modules` to read from the `modules` table.
- Migrated `POST /api/modules` to persist new modules and validate parent-module existence.
- Fixed generated module IDs to use 36-character UUIDs compatible with the database schema.
- Migrated permissions `GET`, `GRANT`, and `REVOKE` operations to the `user_permissions` table.
- Preserved user and module filters and made permission mutations visible to subsequent reads.
- Recorded the granting identity from `x-user-id` when present, with a local-development fallback.

## 3. Task Status

### Completed

- Aligned the stock catalog `POST` and `PATCH` request validation and response shapes with the API specification.
- Implemented MySQL-backed transaction history and atomic stock mutations with row-level locking.
- Added `ADJUST` and `SCRAP` transaction support with the documented audit fields.
- Migrated alerts, modules, and permissions API paths from mock data to MySQL persistence.
- Documented the external ownership of SuperApp security and Central Calendar contracts.
- Configured and verified the existing consumable database path against Dockerized MySQL.

### In Progress

- Route-level RBAC enforcement remains open because the SuperApp identity and authorization integration boundary is not finalized.
- Endpoint-level database integration tests and transaction concurrency tests are not yet complete.
- Standardized error envelopes are not yet implemented across all routes.
- Calendar persistence and outbound integration are awaiting the authoritative Central Calendar contract.

### Planned

- Add separate asset and maintenance schema in Week 4.
- Add asset CRUD and maintenance schedule APIs, seed data, and UI.
- Decide and enforce canonical, unique module area codes.
- Correct stale contract examples and align them with seed data where appropriate.
- Add CI, migrations, health checks, structured logging, and deployment documentation.

## 4. Current Status

| Area | Status | Notes |
| :--- | :--- | :--- |
| Stock catalog | Completed in implementation | `GET`, `POST`, `PATCH`, and `DELETE` use MySQL; endpoint tests remain. |
| Transactions | Completed in implementation | MySQL persistence, row locking, `ADJUST`, and `SCRAP` are implemented. |
| Alerts | Completed in implementation | Reads persisted stock data from MySQL. |
| Modules | Mostly completed | Persistent `GET`/`POST` and parent validation are implemented. |
| Permissions | Partially completed | Persistent `GET`/`GRANT`/`REVOKE` are implemented; caller authorization and inherited-permission enforcement are not yet demonstrated. |
| Authentication and authorization | Open / externally dependent | SuperApp integration boundary is documented but not finalized; route-level enforcement is not yet demonstrated. |
| Calendar | Blocked by external contract | Local route remains a mock; Central Calendar schema is not defined by this project. |
| Assets | Planned for Week 4 | Asset schema, APIs, maintenance schedules, and UI are not part of the Week 3 implementation. |
| Consumable/asset UI | Not started | UI should follow finalized asset and maintenance APIs. |

## 5. Problems and Decisions

1. **SuperApp security boundary:** The Stock Registry should not define the SuperApp’s authentication mechanism or authorization decision format. The remaining decision is whether the gateway sends only verified identity or an explicit authorization decision for each requested operation.
2. **Central Calendar contract unavailable:** The external endpoint and payload are owned by the SuperApp/Central Calendar team. The implementation must wait for that authoritative contract before finalizing outbound integration.
3. **Asset and consumable model scope:** The current `stock_items` model represents bulk quantities. Separate asset and maintenance tables, APIs, and workflows are planned for Week 4.
4. **Area-code conventions:** Contract examples and seed data use different formats, such as `CIV` versus `CIVIL`. A canonical format and uniqueness rule still need to be decided.
5. **Error envelope consistency:** The specification requires `error`, `code`, and `details`, but current handlers do not yet use a shared error-response helper.
6. **Test runner compatibility:** The configured test command could not run in the available environment because the installed Node.js version rejected `--experimental-strip-types`. Route diagnostics and diff checks passed for the edited slices, but the full test suite remains to be rerun after the environment is corrected.

## 6. Remaining Work

- Obtain the authoritative SuperApp security contract and implement the agreed integration adapter.
- Add endpoint-level database integration tests and transaction concurrency tests.
- Standardize API error envelopes across all routes.
- Decide and enforce canonical, unique module area codes.
- Decide whether transaction history should be paginated.
- Complete calendar persistence and Central Calendar integration after the external contract is available.
- Add the separate asset and maintenance schema in Week 4.
- Add asset CRUD APIs and maintenance schedule APIs.
- Add asset and maintenance seed data.
- Update the contract to reflect separate consumable and asset endpoints.
- Update the frontend after asset and maintenance API shapes are stable.
- Add migrations, CI checks, health checks, structured logging, and deployment documentation.

## 7. Time Tracking

| Team member | Task | Time spent in previous week |
| :--- | :--- | :---: |
| Gella Naga Sai Krishna | Backend Testing | 2-3 hours |
| Divyansh Sharma | Tested UI, found and documented mistakes, oversights, and implementation bugs | 2-3 hours |
| Eshaan Ashish Jaiswal | Code Review and Discussion with Divyansh on UI | 2-3 hours |
| Anvit Aggarwal | API contract review, gap tracking, and report documentation | 5-6 hours |

## 8. PoC Meeting

- **Last meeting:** August 30, 2026 at 4:30 PM IST.
- **PoC:** Sushobhan Sen / Hemant Yadav.
- **Week 3 note:** No new PoC meeting or direct SuperApp contract confirmation was recorded during Week 3. The team interpreted the integration assumptions already supplied in the project materials.

## 9. Build Date

- **Current build date:** October 8, 2026.

## 10. Test Results

- **Tests present in the repository:** 71 unit tests across seven test files.
- **Tests executed for this report:** 0.
- **Unsuccessful tests:** 0 executed tests; the test runner stopped before test execution.
- **Tests not run:** 71.
- **Reason:** The configured command uses `--experimental-strip-types`, which the available Node.js runtime rejected.

The report therefore does not claim that the 71 tests passed. The test environment must be corrected before test results can be used as a completion gate.

## 11. QA Defects

| Defect ID | Component | Description | Severity | Week 3 status |
| :--- | :--- | :--- | :---: | :--- |
| DEF-01 | Permissions validation | Invalid privilege values were accepted by the original route. | High | Validation implemented; endpoint test still needed. |
| DEF-02 | RBAC enforcement | RBAC helper logic exists, but API routes do not enforce authorization and permission mutation does not verify caller authority. | Critical | Open. |
| DEF-03 | Test import syntax | Type-only imports were required for the native TypeScript runner. | Medium | Code correction exists; runner compatibility remains unresolved. |
| DEF-04 | Permissions form | The current form submits to the permissions API, but uses static options and optimistic updates without end-to-end verification. | High | Partially resolved; verification open. |
| DEF-05 | Alerts and stock UI | Alert and stock views require database-backed integration and endpoint-level verification. | Medium | Database path implemented; integration tests open. |
| DEF-06 | Calendar workflow | Calendar creation remains a mock and the external Central Calendar contract is unavailable. | High | Open and externally blocked. |
| DEF-07 | Asset/consumable model | The original stock model did not represent serialised assets and maintenance schedules. | High | Deferred to Week 4. |

