# Test Phase 1 Report — Stock Registry with Low-Stock Alert System

**Project 28 · Campus Infra Management System · Group 27**
Run date: 29 Oct 2026 · Node.js v24.20.0 · MySQL 8.0.46 · Next.js 14.2.29 · Microsoft Edge 156 (headless)
Command: `npm run test:all` (from `stock-registry/`), which runs `node testing/run-tests.mjs --coverage`

---

## 1. Test categories included

| # | Category | What it tests | Folder |
|---|---|---|---|
| 1 | **Unit tests** | Smallest parts in isolation: ledger rules (validate / apply / replay), low-stock alert classification and ordering, department hierarchy, acting-user and SuperApp identity resolution, calendar feed and date helpers, offline (in-memory) audit / notes / recycle-bin stores, and the UI components (StatusBadge, MetricCard, EmptyState, DataTable, StockHealthDonut). The database and `fetch` are replaced by stubs. | `testing/unit/` |
| 2 | **Integration tests** | Units working together against a real MySQL 8.0 database: schema, seed data, constraints and migrations; ledger edit / recycle / restore with balance-chain replay; audit, notes and recycle-bin persistence; and all 25 API route handlers (stock, transactions, alerts, modules, assets, service schedule, maintenance, notes, recycle bin, audit, calendar, users / me), including a concurrency test for overselling. | `testing/integration/` |
| 3 | **End-to-end (system) tests** | The fully running application, as a user sees it. **HTTP workflows:** item lifecycle with alerts, asset servicing, multi-user notes with cookie sessions, calendar events, HTTP robustness. **Browser journeys** (Playwright driving Edge): dashboard, navigation, adding a consumable through the form, recording a stock movement, the over-issue error, the audit log, restoring from the Recycle Bin, and the asset and calendar pages. | `testing/e2e/` |
| 4 | **Fuzz testing** | **Random fuzzing** of the business logic, checked against invariants (5,000 inputs per property, seeded and reproducible). **Mutation-based fuzzing** of 11 write endpoints: 120 mutated requests each, using interesting values, dropped fields, wrong types, null bodies and byte flips. The oracle is "never crash, never return 5xx". | `testing/fuzz/` |
| 5 | **Mutation testing** | Measures how good the unit tests are. 35 deliberate bugs (relational, arithmetic, logical, constant and statement mutants) are injected one at a time, and the unit suite must fail for each one. | `testing/mutation/` |

Techniques from the lecture, applied throughout: **equivalence partitioning** (one case per input class for every validator), **boundary-value analysis** (quantity vs. stock on hand at min-1 / min / min+1 / max-1 / max / max+1; stock vs. threshold; event due yesterday / today / tomorrow), **pairwise testing** (stock × threshold grid; type × quantity × stock), **specification-based** expectations (the API contract and module docs, not the implementation), **fuzzing** (random and mutation-based) and **mutation testing**.

## 2. Number of tests added

| Category | Test files | Tests |
|---|---:|---:|
| Unit | 7 | 191 |
| Integration | 6 | 186 |
| End-to-end | 2 | 33 |
| Fuzz | 2 | 22 |
| **Total test cases** | **17** | **432** |
| Mutation testing | 1 runner | 35 mutants |

## 3. Number of tests passed

| Category | Passed |
|---|---:|
| Unit | 191 / 191 |
| Integration | 183 / 186 |
| End-to-end | 33 / 33 |
| Fuzz | 10 / 22 |
| **Total** | **417 / 432 (96.5 %)** |
| Mutation testing | 35 / 35 mutants killed (score **100 %**) |

## 4. Number of tests failed

**15 failed, 0 skipped.** Every failure was investigated, and each one is a real defect in the application, not a mistake in a test. The failing tests stay in the suite as regression tests: they will pass once the defects are fixed.

| ID | Defect | Found by | Failing tests |
|---|---|---|---:|
| D1 | Deleting an asset that has a service history returns **HTTP 500**. The foreign key `ON DELETE RESTRICT` on `asset_maintenance_records` blocks the delete, and the route does not handle this. | Integration (`api-assets`) | 1 |
| D2 | Restoring a stock item that is not in the Recycle Bin (or does not exist) returns **200 "restored"**. `restoreStockItem()` always returns `true`. Notes, events and ledger entries correctly return 404 in the same situation. | Integration (`api-collaboration`) | 1 |
| D3 | "Empty Recycle Bin" reports the **wrong count** while MySQL is online (4 instead of 2). The count is `Math.max(dbCount, inMemoryDemoStore.length)`, and the in-memory store keeps entries that were already purged. | Integration (`persistence`) | 1 |
| D4 | A malformed `sr-acting-user` cookie (for example `%E0%A4`) makes `getActorId()` **throw `URIError`**, because `decodeURIComponent` is not guarded. Every API route that resolves the acting user would crash. | Fuzz (`logic.fuzz`) | 1 |
| D5 | A JSON body that is not an object (`null`) makes 9 write endpoints **throw an unhandled `TypeError` or return 500** instead of 400: stock transactions POST, transactions PATCH, assets POST, schedule PUT, maintenance POST, notes POST, audit POST, calendar POST and calendar PATCH. | Fuzz (`api.fuzz`) | (in the 11 below) |
| D6 | Integers above the MySQL `INT UNSIGNED` range (≥ 4,294,967,296) pass validation and then fail in the database with **500**: `reorderQty` (create and edit item) and transaction `quantity`. | Fuzz (`api.fuzz`) | (in the 11 below) |
| D7 | Fields of the wrong type crash handlers: a numeric `department` on assets POST, and a non-string `recurrence` on calendar POST (`toLowerCase is not a function`). | Fuzz (`api.fuzz`) | (in the 11 below) |
| D8 | Impossible dates (for example `2027-41-01`) pass the `YYYY-MM-DD` regex and are rejected by MySQL with **500**. Seen on the service-schedule PUT; the same regex is used by maintenance, asset purchase dates and the calendar. | Fuzz (`api.fuzz`) | (in the 11 below) |
| | | **Fuzz `api.fuzz` total** | **11** |
| | | **All failures** | **15** |

Suggested fixes: return 409 (or cascade) for D1; check affected rows and return 404 for D2; use the database count when MySQL is online for D3; wrap `decodeURIComponent` in try/catch for D4; add one shared body/field validator that checks for a plain object, typed fields, an integer range of at most 4,294,967,295, and a real calendar date (D5–D8).

## 5. Tools used and their outputs

| Tool | Purpose |
|---|---|
| **Node.js built-in test runner** (`node:test`, `node:assert`) | Test framework for every suite, with spec and JUnit reporters |
| **sucrase** (already in the project) | On-the-fly TypeScript/TSX compilation, so the tests import the real `src/` files |
| **Node V8 code coverage** (`--experimental-test-coverage`) | Line, branch and function coverage of `src/` |
| **MySQL 8.0.46** via `mysql-memory-server` | Throwaway real database. Each test file creates and drops its own database from `database/schema.sql` + `seeds.sql` |
| **Next.js dev server** | The real app for the E2E tests, in an isolated `.next-test/` build directory |
| **Playwright** (`playwright-core`) + **Microsoft Edge** | Headless browser automation for the UI journeys |
| **react-dom/server** | Renders components to HTML for the component unit tests |
| **Custom fuzzers** (`testing/fuzz/`, seeded PRNG) | Random and mutation-based input generation (seed `20261029`) |
| **Custom mutation runner** (`testing/mutation/`) | Injects mutants into the compiled code in memory (source files are never modified) and re-runs the unit suite |

**Runner summary** (`testing/reports/full-run.log`):

```
━━━━━━━━ Summary ━━━━━━━━
Unit tests                   tests  191  pass  191  fail   0  skipped 0
Integration tests            tests  186  pass  183  fail   3  skipped 0
End-to-end (system) tests    tests   33  pass   33  fail   0  skipped 0
Fuzz tests                   tests   22  pass   10  fail  12  skipped 0
Mutation testing             mutants 35  killed 35  survived 0  score 100%
TOTAL                        tests  432  pass  417  fail  15  skipped 0
```

**Code coverage** (V8, `src/`):

| Suite | Lines | Branches | Functions |
|---|---:|---:|---:|
| Unit | 80.86 % | 90.49 % | 84.17 % |
| Integration | 90.34 % | 84.89 % | 81.03 % |

Unit coverage by module: `transactions.ts`, `departments.ts`, `calendar-events.ts`, `calendar-bin.ts`, `identity.ts`, `auth.ts`, `users.ts` and `EmptyState.tsx` are at **100 % lines**; `alerts.ts` is at 96.5 %. `ledger.ts` is only exercised meaningfully against MySQL, so its coverage comes from the integration suite.

**Mutation testing.** The first run killed 33 of 34 mutants (97.1 %). The survivor, "an event due *today* is shown as overdue", showed that no test covered that boundary. A boundary-value test (due yesterday / today / tomorrow) was added, and the re-run killed 35 / 35 (100 %).

**Fuzzing.** 5,000 random inputs per logic property and 1,320 mutated API requests in total (11 endpoints × 120). Afterwards the database still satisfied both ledger invariants: every entry's `before ± quantity = after`, and every item's stock equals its latest ledger balance.

**Duration.** Unit 0.7 s · Integration 2.1 s · E2E 20 s · Fuzz 3.3 s (excluding server start-up).

**Raw outputs** in `testing/reports/`: `full-run.log`, `<suite>.log`, `<suite>.junit.xml` (JUnit XML for CI), `summary.json`, `mutation.json`, `e2e-next-server.log`.
