# Test Phase 2 Report — Stock Registry with Low-Stock Alert System

**Project 28 · Campus Infra Management System · Group 27**
Run date: 5 Nov 2026 · Node.js v24.20.0 · MySQL 8.0.46 · Next.js 14.2.29 · Microsoft Edge (headless; version 156 installed on the test machine)
Command: `npm run test:all` (from `stock-registry/`), which runs `node testing/run-tests.mjs --coverage`

All test counts, coverage figures and durations in this report come from that run. The raw outputs are in `stock-registry/testing/reports/`.

---

## 1. Changes since the Phase 1 report

**Code under test.** Two integrations were added after Phase 1:
- **SuperApp Global Calendar integration.** Custom calendar events are mirrored to the SuperApp calendar, and a new route, `GET /api/calendar/campus`, shows other modules' events.
- **Persistent calendar events.** Calendar events now live in a MySQL table, `calendar_events` (migration `005_add_calendar_events.sql`, plus 2 seeded events). Before, they were kept only in the server's memory. A strict date check, `isValidDateKey`, was also added; at the moment only the campus route uses it.

**New tests.** The unit suite went from 7 files / 191 tests to **8 files / 218 tests**. The integration suite went from 6 files / 186 tests to **7 files / 207 tests**.

| Added for | Tests | Where |
|---|---:|---|
| SuperApp calendar client and sync | 18 + net 3 | new file `unit/superapp-calendar.test.ts`; `unit/calendar-events.test.ts` |
| Strict date check `isValidDateKey` | 1 | `unit/superapp-calendar.test.ts` |
| Calendar store (offline fallback) and the 30-day bin boundary | 5 | `unit/offline-stores.test.ts` |
| Calendar events in MySQL, and the campus proxy | 20 | new file `integration/calendar-persistence.test.ts` |
| Migration 005 | 1 | `integration/database-schema.test.ts` |

Seven existing tests were updated for the new code (none of them was removed):
- "GET lists active events by date" (`integration/api-collaboration.test.ts`) now expects the 2 seeded calendar events.
- Three schema tests (`integration/database-schema.test.ts`): "creates every table the application queries" now checks the `calendar_events` table; "seeds the expected fixture volumes" checks its seed count of 2; and "all migrations apply cleanly on top of the current schema, twice (idempotent)" now includes migration 005, because 005 was added to the shared migration list.
- "queries the four source endpoints" (`unit/calendar-events.test.ts`) became "queries the five source endpoints", because the calendar feed now also calls `/api/calendar/campus`. It is part of the "net 3" in the table above.
- Two calendar recycle-bin tests in `unit/offline-stores.test.ts` now `await` `getRecycledCalendarEvents()`, which became asynchronous when the store moved to MySQL.

One mutant ("expired events kept in the bin") was moved from `calendar-bin.ts` to `calendar-store.ts`, because that code moved there.

**Corrections to the Phase 1 report.** Review feedback and a recount found these errors in Phase 1:

| Phase 1 report said | Correct |
|---|---|
| Mutation-based fuzzing of **11** write endpoints, **1,320** requests (11 × 120) | **12** write endpoints, **1,440** requests (12 × 120). The 12 endpoints are listed in Section 2. |
| Integration tests cover "all **25** API route handlers" | At Phase 1 the app had **23** API route files, and the integration tests covered all 23. (It now has 24; see Section 2.) |
| Random fuzzing uses "5,000 inputs per property" | It uses **500 to 5,000** inputs depending on the property (see Section 2). |
| Mutants are "relational, arithmetic, logical, constant and statement" | There are **8** operator classes (see Section 2). |
| D3 is caused by the in-memory store keeping purged entries | The cause is more specific (see D3 in Section 4). |
| Component tests listed as frontend testing, with no caveat | They check **rendering only**, not interaction (see Section 7). |

## 2. Test categories included

| # | Category | What it tests | Folder |
|---|---|---|---|
| 1 | **Unit tests** | Smallest parts in isolation: ledger rules (validate / apply / replay), low-stock alert classification, department hierarchy, the users directory, acting-user and SuperApp identity resolution, calendar feed and date helpers, the SuperApp calendar client, sync and date validation, the calendar event store and recycle bin, offline (in-memory) audit / notes / recycle-bin stores, and the UI components StatusBadge, MetricCard, EmptyState, DataTable and StockHealthDonut. Where a module uses MySQL or `fetch`, the test replaces it with a stub. | `testing/unit/` |
| 2 | **Integration tests** | Units working together against a real MySQL 8.0 database: schema, seed data, constraints and migrations 001–005; ledger edit / recycle / restore / purge; audit, notes and recycle-bin persistence; calendar events stored in MySQL (they survive a simulated server restart; edits, the 30-day bin, permanent delete and empty-bin); and the route handlers of **all 24** API route files, including a concurrency test (10 parallel ISSUE requests must never oversell). The SuperApp service is replaced by a stubbed `fetch`. | `testing/integration/` |
| 3 | **End-to-end (system) tests** | The fully running application (`next dev` against a seeded test database). **21 HTTP workflow tests:** item lifecycle with alerts, asset servicing, multi-user notes with cookie sessions, calendar events, HTTP robustness. **12 browser tests** (Playwright driving Edge). 5 of them click and type like a user: sidebar navigation, adding a consumable through the form, recording an ISSUE, the over-issue error, and restoring from the Recycle Bin. 6 load a page and check what it shows: dashboard, consumables table, item ledger, audit log, asset page, calendar page. The last checks that no page threw an uncaught JavaScript error. | `testing/e2e/` |
| 4 | **Fuzz testing** | **Random fuzzing** of the business logic, checked against invariants (seed `20261029`, reproducible): 5,000 transaction requests, 5,000 ledgers, 500 inventories, 5,000 stock / threshold pairs, 5,000 header sets, 1,000 acting-user requests, 1,000 department graphs, and 5,000 random dates for the calendar date arithmetic. **Mutation-based fuzzing** of **12 write endpoints**, 120 mutated requests each. Each request takes a valid body and does one of the following: replaces one field with an edge-case value (e.g. 0, -1, 4294967296, 1e308, very long strings, `null`, arrays, objects); drops a field; adds extra fields; replaces the whole body (`null`, `[]`, an array, a string, a number, `true` or `{}`); or flips one bit in the raw JSON. Endpoints: POST `/api/stock`, PATCH `/api/stock/[itemId]`, POST `/api/stock/[itemId]/transactions`, PATCH `/api/transactions/[id]`, POST `/api/assets`, PUT `/api/assets/[id]/schedule`, POST `/api/assets/[id]/maintenance`, POST `/api/notes`, POST `/api/modules`, POST `/api/audit`, POST `/api/calendar`, PATCH `/api/calendar/[id]`. The oracle is "never crash, never return 5xx". | `testing/fuzz/` |
| 5 | **Mutation testing** | Measures how good the unit tests are. 35 deliberate bugs in `src/lib/` modules are injected one at a time, and the unit suite (8 files) must fail for each one. Operator classes: relational (14), arithmetic (5), statement (4), logical (3), constant (3), negated condition (3), conditional (2), return value (1). | `testing/mutation/` |

Techniques used:
- **Equivalence partitioning:** one case per input class for the transaction validator.
- **Boundary-value analysis:**
  - quantity vs. stock on hand, and stock vs. threshold;
  - an event due yesterday / today / tomorrow;
  - a calendar event 29 vs. 30 days in the Recycle Bin;
  - impossible dates such as 2026-02-31.
- **Combination grid:** the two alert classifiers must agree for every stock 0–30 × threshold 0–20.
- **Specification-based expectations:** the alert and transaction tests are written from the specifications quoted at the top of their test files.
- **Fuzzing** (random and mutation-based) and **mutation testing**.

## 3. Number of tests

| Category | Test files | Tests | Passed | Failed |
|---|---:|---:|---:|---:|
| Unit | 8 | 218 | 218 | 0 |
| Integration | 7 | 207 | 200 | 7 |
| End-to-end | 2 | 33 | 33 | 0 |
| Fuzz | 2 | 22 | 10 | 12 |
| **Total** | **19** | **480** | **461 (96.0 %)** | **19** |
| Mutation testing | 1 runner | 35 mutants | 35 killed (score **100 %**) | 0 survived |

0 tests were skipped.

## 4. Failed tests and defects found

All 19 failures were investigated. Each one is a real defect in the application, not a mistake in a test. The failing tests stay in the suite as regression tests and will pass once the defects are fixed.

- **15 failures (D1–D8)** are the same ones as in Phase 1. These defects are **not fixed yet**.
- **4 failures (D9 and D10)** are **new**. They were found by the new calendar-persistence integration tests.

| ID | Defect | Found by | Failing tests |
|---|---|---|---:|
| D1 | Deleting an asset that has a service history returns **HTTP 500** (`"Database error deleting asset"`). The foreign key on `asset_maintenance_records` is `ON DELETE RESTRICT`. The route has no specific handling for that error, so its generic `catch` returns 500. | Integration (`api-assets`) | 1 |
| D2 | Restoring a stock item id that does not exist returns **200** `"Item successfully restored to inventory"` instead of 404. `restoreStockItem()` always returns `true` without checking whether anything was restored, and the route ignores its return value anyway. | Integration (`api-collaboration`) | 1 |
| D3 | "Empty Recycle Bin" returns the **wrong count** while MySQL is online (4 instead of 2). The count is `Math.max(count, global.__memoryRecycleBin.length)`. The in-memory list is updated even when MySQL is online, and it contains entries that are not in the database's bin: a built-in demo item, and an item the database already auto-purged after 30 days. | Integration (`persistence`) | 1 |
| D4 | A malformed `sr-acting-user` cookie (for example `%E0%A4`) makes `getActorId()` **throw `URIError: URI malformed`**, because `decodeURIComponent` is not wrapped in try/catch. | Fuzz (`logic.fuzz`) | 1 |
| D5 | A JSON body of `null` makes **9** write endpoints throw an unhandled `TypeError` or return 500 instead of 400: stock transactions POST, transactions PATCH, assets POST, schedule PUT, maintenance POST, notes POST, audit POST, calendar POST and calendar PATCH. | Fuzz (`api.fuzz`) | see below |
| D6 | Integers above the range of the MySQL `INT UNSIGNED` columns pass validation and then fail in the database with **500**: `reorderQty` on stock POST and PATCH, and `quantity` on stock transactions POST. | Fuzz (`api.fuzz`) | see below |
| D7 | Fields of the wrong type crash handlers: a numeric `department` on assets POST, and a non-string `recurrence` on calendar POST (`toLowerCase is not a function`). | Fuzz (`api.fuzz`) | see below |
| D8 | An impossible date (`2027-41-01`) passes the `^\d{4}-\d{2}-\d{2}$` check on the service-schedule PUT and is rejected by MySQL with **500**. | Fuzz (`api.fuzz`) | see below |
| | D5–D8 together: **11 of the 12** fuzzed endpoints fail (only POST `/api/modules` passes) | Fuzz (`api.fuzz`) | **11** |
| D9 | **New. A calendar write that MySQL refuses is reported as a success, and the data is lost.** `calendar-store.ts` falls back to session memory on *any* database error, not only when MySQL is unreachable. POST `/api/calendar` returns **201** for an impossible date (`2026-02-31`) or a 201-character title (the column is `VARCHAR(200)`), but no row is written. PATCH returns **200** for a move to `2026-04-31`, but MySQL keeps the old date. The calendar list is read from MySQL, so the new event never appears in it, and the edited event still shows its old date. POST and PATCH still use the plain `^\d{4}-\d{2}-\d{2}$` check, not the new `isValidDateKey`. | Integration (`calendar-persistence`) | 3 |
| D10 | **New. Calendar events created in the same millisecond get the same id, and later ones overwrite earlier ones.** The id is `cal-evt-${Date.now()}`, and the store saves with `INSERT … ON DUPLICATE KEY UPDATE`. In the test, 5 parallel POSTs all received `cal-evt-1793887881158` and all returned 201, but only one row can exist under that id. | Integration (`calendar-persistence`) | 1 |
| | | **All failures** | **19** |

Suggested fixes:
- **D1:** return 409 (or cascade).
- **D2:** return 404 when no row was restored, and check the result in the route.
- **D3:** use only the database count when MySQL is online.
- **D4:** wrap `decodeURIComponent` in try/catch.
- **D5–D8:** add one shared body validator. It should check for a plain object, field types, an integer range of at most 4,294,967,295, and a real calendar date.
- **D9:**
  - use `isValidDateKey` and a 200-character title limit in calendar POST and PATCH;
  - fall back to memory only on connection errors, and return an error for anything else.
- **D10:**
  - generate ids with `randomUUID()`. The `id` column is `VARCHAR(36)` and a UUID alone is 36 characters, so keeping the `cal-evt-` prefix means shortening the UUID part to 28 characters or widening the column;
  - use a plain `INSERT` when creating an event, so a clash fails loudly.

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
| **Stubbed `fetch`** | Stands in for the SuperApp Global Calendar service in the unit and integration tests |
| **Custom fuzzers** (`testing/fuzz/`, seeded PRNG) | Random and mutation-based input generation |
| **Custom mutation runner** (`testing/mutation/`) | Changes the compiled code as each module loads (source files on disk are never modified) and re-runs the unit suite |

## 6. Outputs

**Runner summary** (`testing/reports/full-run.log`):

```
━━━━━━━━ Summary ━━━━━━━━
Unit tests                   tests  218  pass  218  fail   0  skipped 0
Integration tests            tests  207  pass  200  fail   7  skipped 0
End-to-end (system) tests    tests   33  pass   33  fail   0  skipped 0
Fuzz tests                   tests   22  pass   10  fail  12  skipped 0
Mutation testing             mutants 35  killed 35  survived 0  score 100%
TOTAL                        tests  480  pass  461  fail  19  skipped 0
```

**Code coverage** (V8, `src/`):

| Suite | Lines | Branches | Functions |
|---|---:|---:|---:|
| Unit | 81.79 % | 89.49 % | 84.18 % |
| Integration | 90.92 % | 84.59 % | 82.10 % |

Unit coverage by module:
- **100 % lines:** `transactions.ts`, `departments.ts`, `calendar-events.ts`, `calendar-sync.ts`, `identity.ts`, `auth.ts`, `users.ts`, `mock-data.ts`, `EmptyState.tsx`, `MetricCard.tsx` and `StatusBadge.tsx`.
- **Below 100 %:** `alerts.ts` 96.46 %, `superapp-calendar.ts` 94.94 %, `db.ts` 93.88 %, `StockHealthDonut.tsx` 92.94 %, `DataTable.tsx` 83.02 % and `types.ts` 62.89 %.
- **Need MySQL, so lower in unit tests:** `calendar-store.ts` 81.76 %, `calendar-bin.ts` 79.75 % and `ledger.ts` 26.13 %. The integration suite brings them to 99.02 %, 94.48 % and 96.85 %. The same applies to `recycle-bin.ts` (68.75 %, 91.02 % in integration). `audit.ts` (87.10 %) and `entity-notes.ts` (85.81 %) also use MySQL, but the integration suite does not raise them (80.29 % and 85.36 %).
- **The `/api/calendar/campus` route:** 100 % lines in the integration suite (it had no tests before).

**Mutation testing.** 35 / 35 mutants killed (100 %), 0 invalid.

**Fuzzing.** 1,440 mutated API requests in total (12 endpoints × 120). After fuzzing, the database still satisfied both ledger invariants: every entry's `before ± quantity = after`, and every item's stock equals its latest ledger balance.

**Duration** (as reported by the test runner; varies between runs): Unit 1.2 s · Integration 4.9 s · E2E 35.1 s · Fuzz 5.3 s.

**Raw outputs** in `testing/reports/`: `full-run.log`, `<suite>.log`, `<suite>.junit.xml`, `summary.json`, `mutation.json`, `e2e-next-server.log`.

## 7. Known limitations

- **Component tests do not test interaction.** The component unit tests (for StatusBadge, MetricCard, EmptyState, DataTable and StockHealthDonut) render to static HTML and check the markup: labels, colours, links and accessibility attributes. They do not click, type or check state changes. User interaction is tested only by 5 of the 12 Playwright browser tests, which drive whole pages rather than single components.
- **Some interactive components have no component tests:** `NotesDrawer`, `NotesButton`, `Sidebar` and `TopBar`. The sidebar is used in one browser test (navigation).
- **Fuzzing covers 12 of the 24 write handlers** (POST / PUT / PATCH / DELETE). The 12 not fuzzed are all 8 DELETE handlers, PATCH `/api/assets/[assetId]`, PATCH `/api/notes/[noteId]`, PATCH `/api/maintenance/[maintenanceId]` and POST `/api/recycle-bin/[itemId]` (restore).
- **The fuzz oracle only catches crashes and 5xx responses.** It cannot see a request that returns 2xx but loses data. The fuzzer's edge-case values include a 5,000-character string, but D9 was found only by the targeted integration tests, which check that a 2xx answer really reached MySQL.
- **SuperApp is never contacted for real.** All SuperApp calls are answered by a stubbed `fetch`. `calendar-sync.ts` has 67.16 % line coverage in the integration suite: its publish / update / withdraw paths run only in unit tests, because the integration tests turn SuperApp on only for the campus-proxy tests.
- **Defects D1–D10 are open.** They are reported here, not yet fixed.
