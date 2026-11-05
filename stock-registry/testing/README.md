# Stock Registry — Test Suite

Automated tests for the Stock Registry & Low-Stock Alert module, organised as a
testing pyramid (many fast unit tests, fewer slow end-to-end tests) plus fuzz and
mutation testing.

```
testing/
├── unit/           Pure logic and UI components in isolation (DB stubbed out)
├── integration/    Route handlers + library code + a real MySQL 8.0 database
├── e2e/            The running Next.js app over HTTP, and in a real browser (Playwright + Edge)
├── fuzz/           Random / mutation-based inputs with invariant oracles
├── mutation/       Mutation-testing runner that measures how good the unit tests are
├── support/        Shared helpers: TS loader, throwaway MySQL server, request builders
├── reports/        Generated logs, JUnit XML, coverage and summaries
├── TEST_REPORT.md  Test Phase 1 report (categories, counts, failures, tool outputs)
└── run-tests.mjs   One command to run everything
```

## Running

From `stock-registry/`:

| Command | What it runs |
|---|---|
| `npm run test:all` | every suite, with code coverage for unit + integration |
| `npm run test:unit` | unit tests only (no database needed, < 1 s) |
| `npm run test:integration` | API + library + schema tests against MySQL |
| `npm run test:e2e` | starts the app and drives it over HTTP and in a browser |
| `npm run test:fuzz` | random-input and mutation-based API fuzzing |
| `npm run test:mutation` | mutation score of the unit suite |

Nothing needs to be installed or configured by hand:

- **Database.** Suites that need MySQL start a throwaway MySQL 8.0 server (binary
  downloaded once by the `mysql-memory-server` package and cached in the OS temp
  folder). Every test file creates and drops its own database from
  `database/schema.sql` + `database/seeds.sql`, so your development data is never
  touched. To use an existing server instead, set `TEST_DB_HOST`, `TEST_DB_PORT`,
  `TEST_DB_USER`, `TEST_DB_PASSWORD`.
- **App server.** The E2E suite runs `next dev` on a free port with its own build
  directory (`.next-test/`), so it can run while your own `npm run dev` is open.
- **Browser.** UI tests use the Microsoft Edge already installed on Windows via
  `playwright-core` (no browser download). Set `E2E_BROWSER_CHANNEL=chrome` to use Chrome.

Fuzzing is reproducible: re-run a failure with the same `FUZZ_SEED` (printed at the
start of the run). `FUZZ_ITERATIONS` and `FUZZ_API_ITERATIONS` scale the effort.

## What each suite covers

| Suite | Files | Techniques |
|---|---|---|
| Unit | `transactions`, `alerts`, `departments`, `identity-and-auth`, `calendar-events`, `offline-stores`, `components` | equivalence partitioning, boundary-value analysis, pairwise grid, test doubles (stubbed fetch / DB) |
| Integration | `database-schema`, `ledger-maintenance`, `persistence`, `api-stock`, `api-assets`, `api-collaboration` | real MySQL, constraint checks, migration upgrade path, concurrency (row locks), audit-trail verification |
| E2E | `api-workflows.e2e`, `ui.e2e` | black-box user journeys over HTTP; browser journeys with Playwright |
| Fuzz | `logic.fuzz`, `api.fuzz` | property-based random inputs; mutation-based fuzzing of 12 write endpoints (12 of the 24 write handlers) |
| Mutation | `mutation/run-mutation.mjs` | 35 hand-written mutants (relational, arithmetic, logical, constant, statement operators) |

The existing `tests/` folder (run by `npm test`) is left unchanged.
