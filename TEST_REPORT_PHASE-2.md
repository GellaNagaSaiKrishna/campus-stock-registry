# Test Phase 2 Report — Stock Registry with Low-Stock Alert System

**Project 28 · Campus Infra Management System · Group 27**
Run date: 5 Nov 2026 · Node.js v24.20.0 · MySQL 8.0.46 · Next.js 14.2.29 · Microsoft Edge 156 (headless)
Command: `npm run test:all` (from `stock-registry/`), which runs `node testing/run-tests.mjs --coverage`

All numbers in this report come from that run. The raw outputs are in `stock-registry/testing/reports/`.

---

## 1. Changes since the Phase 1 report

**New tests.** The SuperApp Global Calendar integration added **21 unit tests**: a new file, `superapp-calendar.test.ts`, and additions to `calendar-events.test.ts`. The unit suite went from 7 files / 191 tests to **8 files / 212 tests**.

**Corrections to the Phase 1 report.** Review feedback and a recount found these errors in Phase 1:

| Phase 1 report said | Correct |
|---|---|
| Mutation-based fuzzing of **11** write endpoints, **1,320** requests (11 × 120) | **12** write endpoints, **1,440** requests (12 × 120). The 12 endpoints are listed in Section 2. |
| Integration tests cover "all **25** API route handlers" | The app has **24** API route files. Integration tests cover **23** of them; `/api/calendar/campus` has no test (see Section 7). |
| Random fuzzing uses "5,000 inputs per property" | It uses **500 to 5,000** inputs depending on the property (see Section 2). |
| Mutants are "relational, arithmetic, logical, constant and statement" | There are **8** operator classes (see Section 2). |
| D3 is caused by the in-memory store keeping purged entries | The cause is more specific (see D3 in Section 4). |
| Component tests listed as frontend testing, with no caveat | They check **rendering only**, not interaction (see Section 7). |

## 2. Test categories included

| # | Category | What it tests | Folder |
|---|---|---|---|
| 1 | **Unit tests** | Smallest parts in isolation: ledger rules (validate / apply / replay), low-stock alert classification, department hierarchy, the users directory, acting-user and SuperApp identity resolution, calendar feed and date helpers, the SuperApp calendar client and sync, the calendar event recycle bin, offline (in-memory) audit / notes / recycle-bin stores, and the UI components StatusBadge, MetricCard, EmptyState, DataTable and StockHealthDonut. Where a module uses MySQL or `fetch`, the test replaces it with a stub. | `testing/unit/` |
| 2 | **Integration tests** | Units working together against a real MySQL 8.0 database: schema, seed data, constraints and migrations; ledger edit / recycle / restore / purge; audit, notes and recycle-bin persistence; and the route handlers of **23 of the 24** API route files, including a concurrency test (10 parallel ISSUE requests must never oversell). | `testing/integration/` |
| 3 | **End-to-end (system) tests** | The fully running application (`next dev` against a seeded test database). **21 HTTP workflow tests:** item lifecycle with alerts, asset servicing, multi-user notes with cookie sessions, calendar events, HTTP robustness. **12 browser tests** (Playwright driving Edge). 5 of them click and type like a user: sidebar navigation, adding a consumable through the form, recording an ISSUE, the over-issue error, and restoring from the Recycle Bin. 6 load a page and check what it shows: dashboard, consumables table, item ledger, audit log, asset page, calendar page. The last checks that no page threw an uncaught JavaScript error. | `testing/e2e/` |
| 4 | **Fuzz testing** | **Random fuzzing** of the business logic, checked against invariants (seed `20261029`, reproducible): 5,000 transaction requests, 5,000 ledgers, 500 inventories, 5,000 header sets, 1,000 acting-user requests, 1,000 department graphs, and random dates for the calendar date arithmetic. **Mutation-based fuzzing** of **12 write endpoints**, 120 mutated requests each. Each request takes a valid body and either replaces one field with an edge-case value (e.g. 0, -1, 4294967296, NaN, very long strings, `null`, arrays), drops a field, adds extra fields, replaces the whole body with a non-object (`null`, array, string, number, boolean, `{}`), or flips one bit in the raw JSON. Endpoints: POST `/api/stock`, PATCH `/api/stock/[itemId]`, POST `/api/stock/[itemId]/transactions`, PATCH `/api/transactions/[id]`, POST `/api/assets`, PUT `/api/assets/[id]/schedule`, POST `/api/assets/[id]/maintenance`, POST `/api/notes`, POST `/api/modules`, POST `/api/audit`, POST `/api/calendar`, PATCH `/api/calendar/[id]`. The oracle is "never crash, never return 5xx". | `testing/fuzz/` |
| 5 | **Mutation testing** | Measures how good the unit tests are. 35 deliberate bugs in `src/lib/` modules are injected one at a time, and the unit suite (8 files) must fail for each one. Operator classes: relational (14), arithmetic (5), statement (4), logical (3), constant (3), negated condition (3), conditional (2), return value (1). | `testing/mutation/` |

Techniques used:
- **Equivalence partitioning:** one case per input class for the transaction validator.
- **Boundary-value analysis:** quantity vs. stock on hand, stock vs. threshold, and an event due yesterday / today / tomorrow.
- **Combination grid:** the two alert classifiers must agree for every stock 0–30 × threshold 0–20.
- **Specification-based expectations:** written from the module specifications quoted at the top of the test files.
- **Fuzzing** (random and mutation-based) and **mutation testing**.

## 3. Number of tests

| Category | Test files | Tests | Passed | Failed |
|---|---:|---:|---:|---:|
| Unit | 8 | 212 | 212 | 0 |
| Integration | 6 | 186 | 183 | 3 |
| End-to-end | 2 | 33 | 33 | 0 |
| Fuzz | 2 | 22 | 10 | 12 |
| **Total** | **18** | **453** | **438 (96.7 %)** | **15** |
| Mutation testing | 1 runner | 35 mutants | 35 killed (score **100 %**) | 0 survived |

0 tests were skipped.

## 4. Failed tests and defects found

All 15 failures were investigated. Each one is a real defect in the application, not a mistake in a test. These are the same 15 failures as in Phase 1: the defects are **not fixed yet**. The failing tests stay in the suite as regression tests and will pass once the defects are fixed.

| ID | Defect | Found by | Failing tests |
|---|---|---|---:|
| D1 | Deleting an asset that has a service history returns **HTTP 500** (`"Database error deleting asset"`). The foreign key on `asset_maintenance_records` is `ON DELETE RESTRICT`, and the route does not handle the resulting error. | Integration (`api-assets`) | 1 |
| D2 | Restoring a stock item id that does not exist returns **200** `"Item successfully restored to inventory"` instead of 404. `restoreStockItem()` always returns `true`, without checking whether anything was restored. | Integration (`api-collaboration`) | 1 |
| D3 | "Empty Recycle Bin" returns the **wrong count** while MySQL is online (4 instead of 2). The count is `Math.max(dbCount, inMemoryList.length)`. The in-memory list is updated even when MySQL is online, and it contains entries that are not in the database's bin: a built-in demo item, and an item the database already auto-purged after 30 days. | Integration (`persistence`) | 1 |
| D4 | A malformed `sr-acting-user` cookie (for example `%E0%A4`) makes `getActorId()` **throw `URIError: URI malformed`**, because `decodeURIComponent` is not wrapped in try/catch. | Fuzz (`logic.fuzz`) | 1 |
| D5 | A JSON body of `null` makes **9** write endpoints throw an unhandled `TypeError` or return 500 instead of 400: stock transactions POST, transactions PATCH, assets POST, schedule PUT, maintenance POST, notes POST, audit POST, calendar POST and calendar PATCH. | Fuzz (`api.fuzz`) | see below |
| D6 | Integers above the range of the MySQL `INT UNSIGNED` columns pass validation and then fail in the database with **500**: `reorderQty` on stock POST and PATCH, and `quantity` on stock transactions POST. | Fuzz (`api.fuzz`) | see below |
| D7 | Fields of the wrong type crash handlers: a numeric `department` on assets POST, and a non-string `recurrence` on calendar POST (`toLowerCase is not a function`). | Fuzz (`api.fuzz`) | see below |
| D8 | An impossible date (`2027-41-01`) passes the `^\d{4}-\d{2}-\d{2}$` check on the service-schedule PUT and is rejected by MySQL with **500**. | Fuzz (`api.fuzz`) | see below |
| | D5–D8 together: **11 of the 12** fuzzed endpoints fail (only POST `/api/modules` passes) | Fuzz (`api.fuzz`) | **11** |
| | | **All failures** | **15** |

Suggested fixes: return 409 (or cascade) for D1; return 404 when no row was restored for D2; use only the database count when MySQL is online for D3; wrap `decodeURIComponent` in try/catch for D4; add one shared body validator that checks for a plain object, field types, an integer range of at most 4,294,967,295, and a real calendar date (D5–D8).

## 5. Tools used

| Tool | Purpose |
|---|---|
| **Node.js built-in test runner** (`node:test`, `node:assert`) | Test framework for every suite, with spec and JUnit reporters |
| **sucrase** | On-the-fly TypeScript/TSX compilation, so the tests import the real `src/` files |
| **Node V8 code coverage** (`--experimental-test-coverage`) | Line, branch and function coverage of `src/` |
| **MySQL 8.0.46** via `mysql-memory-server` | Throwaway real database. Each test file creates and drops its own database from `database/schema.sql` + `seeds.sql` |
| **Next.js dev server** (`next dev`) | The real app for the E2E tests |
| **Playwright** (`playwright-core`) + **Microsoft Edge** | Headless browser automation for the 12 browser tests |
| **react-dom/server** | Renders components to static HTML for the component unit tests |
| **Custom fuzzers** (`testing/fuzz/`, seeded PRNG) | Random and mutation-based input generation |
| **Custom mutation runner** (`testing/mutation/`) | Changes the compiled code as each module loads (source files on disk are never modified) and re-runs the unit suite |

## 6. Outputs

**Runner summary** (`testing/reports/full-run.log`):

```
━━━━━━━━ Summary ━━━━━━━━
Unit tests                   tests  212  pass  212  fail   0  skipped 0
Integration tests            tests  186  pass  183  fail   3  skipped 0
End-to-end (system) tests    tests   33  pass   33  fail   0  skipped 0
Fuzz tests                   tests   22  pass   10  fail  12  skipped 0
Mutation testing             mutants 35  killed 35  survived 0  score 100%
TOTAL                        tests  453  pass  438  fail  15  skipped 0
```

**Code coverage** (V8, `src/`):

| Suite | Lines | Branches | Functions |
|---|---:|---:|---:|
| Unit | 82.55 % | 90.77 % | 85.03 % |
| Integration | 87.16 % | 84.02 % | 75.15 % |

Unit coverage by module: `transactions.ts`, `departments.ts`, `calendar-events.ts`, `calendar-store.ts`, `calendar-sync.ts`, `identity.ts`, `auth.ts`, `users.ts` and `EmptyState.tsx` are at **100 % lines**; `calendar-bin.ts` 99.10 %, `alerts.ts` 96.46 %, `superapp-calendar.ts` 94.65 %. `ledger.ts` is at 26.13 % in unit tests because it needs MySQL; the integration suite brings it to 96.85 %.

**Mutation testing.** 35 / 35 mutants killed (100 %), 0 invalid.

**Fuzzing.** 1,440 mutated API requests in total (12 endpoints × 120). After fuzzing, the database still satisfied both ledger invariants: every entry's `before ± quantity = after`, and every item's stock equals its latest ledger balance.

**Duration** (as reported by the test runner; varies between runs): Unit 1.3 s · Integration 4.4 s · E2E 40.5 s · Fuzz 7.4 s.

**Raw outputs** in `testing/reports/`: `full-run.log`, `<suite>.log`, `<suite>.junit.xml`, `summary.json`, `mutation.json`, `e2e-next-server.log`.

## 7. Known limitations

- **Component tests do not test interaction.** The component unit tests (for StatusBadge, MetricCard, EmptyState, DataTable and StockHealthDonut) render to static HTML and check the markup: labels, colours, links and accessibility attributes. They do not click, type or check state changes. User interaction is tested only by 5 of the 12 Playwright browser tests, which drive whole pages rather than single components.
- **Some interactive components have no component tests:** `NotesDrawer`, `NotesButton`, `Sidebar` and `TopBar`. The sidebar is used in one browser test (navigation).
- **Fuzzing covers 12 of the 24 write handlers** (POST / PUT / PATCH / DELETE). The 12 not fuzzed are all 8 DELETE handlers, PATCH `/api/assets/[assetId]`, PATCH `/api/notes/[noteId]`, PATCH `/api/maintenance/[maintenanceId]` and POST `/api/recycle-bin/[itemId]` (restore).
- **The `/api/calendar/campus` route** (added with the SuperApp calendar integration) has no integration test.
- **The SuperApp calendar code has low integration coverage:** `superapp-calendar.ts` 49.50 % lines and `calendar-sync.ts` 67.16 % lines. Most of it is tested only by unit tests with a stubbed `fetch`, not against the real SuperApp service.
- **Defects D1–D8 are open.** They are reported here, not yet fixed.
