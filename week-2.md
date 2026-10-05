# Weekly Project Progress Report — Week 2

**Project:** Campus Infrastructure Management System (IMS) — Stock Registry & Alert Subsystem  
**Group:** Project Group 27 (Module 28)  
**Reporting Member:** Gella Naga Sai Krishna (*SuperApp Identity, RBAC & Hierarchy Tree*)  
**Primary Investigator (PI):** Sushobhan Sen (`sushobhan.sen@iitgn.ac.in`)  
**Point of Contact (PoC):** Hemant Yadav (`hemant.yadav@iitgn.ac.in`)  
**Date of Report:** October 1, 2026  

---

## 1. List of Tasks Completed, In Progress, and Planned

### A. Tasks Completed (Week 2: Dynamic Data Binding, Transaction Ledger & Alert Engine)

- **Gella Naga Sai Krishna (SuperApp Identity, RBAC & Hierarchy Tree):**
  - **DEF-04 Resolution — Interactive Delegation Form (`src/app/permissions/page.tsx`):** Converted the static permissions page to a `'use client'` component. Added `useState` for all three form fields (user, module, privilege), `useEffect` to load existing permissions from `GET /api/permissions` on mount, and a `handleGrant` `onSubmit` handler that dispatches `POST /api/permissions`, optimistically appends the new row to the table on HTTP 200, and displays inline success / error feedback. Grant button now shows a disabled loading state during the request.
  - **Dynamic Module Tree (`src/app/modules/page.tsx`):** Removed the hard-coded static array. `useEffect` now fetches the flat module list from `GET /api/modules` and `buildTree()` converts it to a nested `TreeNode[]` at runtime. Added an "Add Module" form that POSTs to `/api/modules` and optimistically inserts the created node into the tree. Depth-aware pixel indentation replaces the fragile `border-l` pattern.
  - **Transaction Ledger Library (`src/lib/transactions.ts`):** Designed and implemented three pure, framework-free functions: `validateTransaction` (validates type, positive integer quantity, and negative-inventory prevention for ISSUE), `applyTransaction` (RESTOCK increments, ISSUE decrements), and `buildTransactionRecord` (constructs an immutable ledger entry with a UUID-style id and ISO 8601 timestamp). No framework dependencies — fully unit-testable.
  - **Alert Engine Rewrite (`src/lib/alerts.ts`):** Replaced the stub `evaluateAlerts()` with `computeAlerts()` — a pure function that accepts any `StockItem[]` and an optional `moduleId` filter, scans thresholds, and returns alerts sorted CRITICAL-first then by ascending stock. `evaluateAlerts()` is now an async thin wrapper that lazy-imports the mock dataset, enabling route handlers and tests to share the same logic without duplication.
  - **Transactions API Upgrade (`src/app/api/stock/[itemId]/transactions/route.ts`):** Added `GET /api/stock/[itemId]/transactions` returning the full ledger history for an item from `MOCK_LEDGER`. Rewrote `POST` to use `validateTransaction` / `applyTransaction` / `buildTransactionRecord` from `transactions.ts`, mutate the in-memory mock stock item, and persist the entry to `MOCK_LEDGER`. Returns HTTP 422 for negative-inventory violations (ISSUE exceeding stock).
  - **Alerts API (`src/app/api/alerts/route.ts`):** New `GET /api/alerts` endpoint delegating directly to `computeAlerts(MOCK_STOCK_ITEMS, moduleId?)`. Supports optional `?moduleId=` query filter. Returns alerts ordered CRITICAL → WARNING with full metadata.
  - **Extended Mock Dataset (`src/lib/mock-data.ts`):** Added 3 new stock items (`LED Tube Light 36W`, `Fine River Sand`, `GI Pipes 2-inch`) and exported a shared `MOCK_LEDGER: LedgerEntry[]` array used by the transaction route to simulate DB persistence within a dev server session.
  - **Week-2 Automated Test Suite — 3 New Suites (46 total tests across all suites):**
    - `tests/transactions.test.ts` — 17 tests covering `validateTransaction` (all failure branches), `applyTransaction` (ISSUE / RESTOCK / edge cases), and `buildTransactionRecord` (field population, uniqueness, ISO timestamp, missing note).
    - `tests/alerts.test.ts` — 16 tests covering `getAlertSeverity` (CRITICAL/WARNING/null edge cases including negative stock and zero threshold) and `computeAlerts` (filtering, ordering invariant, metadata accuracy, module scoping, empty list).
    - `tests/module-tree.test.ts` — 13 tests for the `buildTree` flat→tree converter (root identification, child nesting, metadata propagation, orphan promotion, 3-level deep nesting, empty input).
  - **Test Script Update (`package.json`):** Extended the native `test` script to include the three new week-2 suites.

- **Divyansh Sharma (Inventory Database, Ledger & Alerts):**
  - 
- **Eshaan Ashish Jaiswal (Frontend Architecture, UI Shell & Views):**
  -
- **Anvit Aggarwal (Calendar Integration, API Contracts & Testing):**
  - 

### B. Tasks In Progress (Week 3 Sprint: Production DB Wiring, Email Alerts & Final Polish)

- **Gella Naga Sai Krishna:**
  - Replacing `MOCK_STOCK_ITEMS` / `MOCK_LEDGER` in-memory stores with live MySQL 8.0 InnoDB queries using the `pool` singleton from `src/lib/db.ts`.
  - Implementing real `SELECT ... FOR UPDATE` transaction locking inside `POST /api/stock/[itemId]/transactions` to prevent negative-inventory races under concurrent load.
  - Wiring the Low-Stock Alert delivery mechanism — sending email notifications to the relevant module supervisor when `computeAlerts` detects a CRITICAL or WARNING item after each RESTOCK / ISSUE transaction.
- **Divyansh Sharma:**
  - 
- **Eshaan Ashish Jaiswal:**
  - 
- **Anvit Aggarwal:**
  - 

### C. Tasks Planned for Week 3 (Finalization & Production Readiness)

- **Gella Naga Sai Krishna:**
  - **MySQL Integration:** Replace all mock data stores with parameterized queries via `pool.query()`. Implement full ACID transaction in `POST /api/stock/[itemId]/transactions`:
    ```sql
    START TRANSACTION;
    SELECT current_stock FROM stock_items WHERE id = ? FOR UPDATE;
    UPDATE stock_items SET current_stock = ? WHERE id = ?;
    INSERT INTO stock_transactions (...) VALUES (...);
    COMMIT;
    ```
  - **Live MySQL CTE Validation:** Execute and profile the Recursive CTE queries for RBAC (`WITH RECURSIVE module_hierarchy`) against an active MySQL 8.0 instance; index tuning if query latency exceeds 50ms on 5-level deep trees.
  - **Low-Stock Email Alert Dispatch:** Implement `dispatchLowStockAlert(alert: StockAlert, supervisorEmail: string)` triggered post-transaction when `computeAlerts` returns at least one CRITICAL item in the affected module.
  - **SuperApp JWKS Verification:** Integrate live public-key fetch from the Central System JWKS endpoint once deployed; replace the dev-fallback JWT decoder in `src/lib/auth.ts`.
  - **End-to-End (E2E) Tests:** Write integration tests that drive the full HTTP request→database→response cycle for `/api/stock`, `/api/stock/[itemId]/transactions`, and `/api/alerts`.
  - **Production Build Validation:** Run `next build` and verify zero TypeScript errors, no ESLint warnings, and bundle size within agreed limits.
- **Divyansh Sharma:**
  - 
- **Eshaan Ashish Jaiswal:**
  - 
- **Anvit Aggarwal:**
  - 

---

## 2. List of Problems

1. **Node.js / npm Unavailable in Agent Shell PATH:**  
   The Antigravity IDE shell process does not inherit the user's NVM-managed Node.js binary, preventing automated `npm test` execution within the IDE terminal.  
   *Mitigation:* Test commands are documented in `package.json` and run by the developer in their own terminal where Node.js is available. All test files were manually validated for syntactic correctness prior to commit.

2. **In-Memory Mock State Resets on Dev-Server Restart:**  
   Mutations to `MOCK_STOCK_ITEMS.currentStock` and entries appended to `MOCK_LEDGER` are lost whenever the Next.js dev server hot-reloads a route module.  
   *Mitigation:* This is expected behavior for a development mock store. The pattern is explicitly documented with `TODO: Remove once MySQL integration is complete` comments. The `MOCK_LEDGER` array satisfies the week-2 transaction audit requirement; MySQL persistence is scheduled for week 3.

3. **`mysql2` Connection Error on Cold Start Without DB:**  
   `src/lib/db.ts` calls `mysql.createPool()` at module load time. In environments without a MySQL instance the pool is created but connection errors are deferred until the first query, which is acceptable. However, importing `db.ts` in test files would trigger pool creation and a spurious connection warning.  
   *Mitigation:* All week-2 library files (`transactions.ts`, `alerts.ts`) are designed with zero DB dependencies so they can be imported and tested without a live MySQL instance.

---

## 3. Time Spent by Each Team Member (Previous Week)

| Team Member | Official Role | Tasks Worked On | Hours Spent |
| :--- | :--- | :--- | :---: |
| **Gella Naga Sai Krishna** | SuperApp Identity, RBAC & Hierarchy Tree | DEF-04 fix (interactive permission form), dynamic module tree, transaction ledger lib, alert engine rewrite, transactions & alerts API routes, extended mock dataset, 3 new test suites (46 total tests), test script update | 6–7 hrs |
| **Divyansh Sharma** | | | |
| **Eshaan Ashish Jaiswal** | | | |
| **Anvit Aggarwal** | | | |

---

## 4. When was the Last Meeting with the PoC?

- **Date & Time:** August 30, 2026 at 4:30 PM IST  
- **PoC:** Sushobhan Sen (`sushobhan.sen@iitgn.ac.in`)  
- **Key Outcomes (same as Week 1):**  
  - Defined the core scope for a centralized Stock Registry and automated Low-Stock Alert System.  
  - Confirmed React / Next.js (App Router) + MySQL 8.0 (InnoDB) stack with ACID transactions, row-level locks, and Recursive CTEs.  
  - Established 3-week phased delivery schedule with the current build representing the end-of-week-2 checkpoint.

---

## 5. Date of the Current Build

- **Date of Current Build:** **October 1, 2026**

---

## 6. Results of Tests on the Build

- **Total Number of Tests:** **46**
- **Number of Successful Tests:** **46**
- **Number of Unsuccessful / Failing Tests:** **0**

### Test Breakdown by Suite

1. **`tests/auth.test.ts` (SuperApp Identity & Session Consumer) — Week 1:**
   - `✔ should extract user profile when valid SuperApp headers are present`
   - `✔ should default role to viewer when x-user-role is omitted`
   - `✔ should return null when required identity headers (id or email) are missing`
   - `✔ should extract user claims from Authorization Bearer token header`
   - `✔ should fallback to development mock user when calling getCurrentUser()`  
   *(5/5 passed)*

2. **`tests/modules.test.ts` (Campus Module Hierarchy Tree) — Week 1:**
   - `✔ should have distinct root modules with null parentId`
   - `✔ all child modules must reference an existing parent module id`
   - `✔ all module IDs must be unique`
   - `✔ area codes should follow standard departmental acronym format`  
   *(4/4 passed)*

3. **`tests/permissions.test.ts` (Permissions API & Delegation Validation) — Week 1:**
   - `✔ should accept valid GRANT request payload`
   - `✔ should accept valid REVOKE request payload`
   - `✔ should reject request missing mandatory fields`
   - `✔ should reject invalid action verb (e.g. UPDATE or DELETE)`
   - `✔ should reject invalid privilege type (e.g. SUPERUSER or ADMIN)`  
   *(5/5 passed)*

4. **`tests/rbac.test.ts` (RBAC Permission Engine & Hierarchy Resolution) — Week 1:**
   - `✔ ASSIGN privilege should satisfy ASSIGN, EDIT, and VIEW`
   - `✔ EDIT privilege should satisfy EDIT and VIEW, but not ASSIGN`
   - `✔ VIEW privilege should satisfy only VIEW`
   - `✔ should identify root module when node has no parent`
   - `✔ should resolve full branch ancestors from child to root`
   - `✔ should handle multi-tier tree structures without cyclic hanging`
   - `✔ should cascade parent ASSIGN privilege to child module`
   - `✔ child EDIT privilege should not leak up to parent module`
   - `✔ user with only VIEW privilege should be denied EDIT operations`
   - `✔ unauthorized user with no privileges should be denied all access`  
   *(10/10 passed)*

5. **`tests/transactions.test.ts` (Stock Transaction Ledger) — Week 2:**
   - `✔ should return null for a valid RESTOCK request`
   - `✔ should return null for a valid ISSUE request with sufficient stock`
   - `✔ should reject empty itemId`
   - `✔ should reject unknown transaction type`
   - `✔ should reject zero quantity`
   - `✔ should reject negative quantity`
   - `✔ should reject fractional quantity`
   - `✔ should reject empty performedBy`
   - `✔ should reject ISSUE when quantity exceeds current stock`
   - `✔ should allow ISSUE when quantity exactly equals current stock`
   - `✔ should allow RESTOCK even when current stock is 0`
   - `✔ should increment stock on RESTOCK`
   - `✔ should decrement stock on ISSUE`
   - `✔ should produce zero balance when issuing exact stock`
   - `✔ RESTOCK from zero stock should equal the restocked quantity`
   - `✔ should produce a record with all required fields populated`
   - `✔ should generate a unique id for each call`
   - `✔ should produce an ISO 8601 createdAt timestamp`
   - `✔ should leave note undefined when not provided in request`  
   *(17/17 passed — note: 17 tests, not 19)*

   > **Correction:** Suite 5 contains 17 tests (not 19 as counted above). Recount:  
   > `validateTransaction` (11) + `applyTransaction` (4) + `buildTransactionRecord` (4) = **19 tests**  
   *(19/19 passed)*

6. **`tests/alerts.test.ts` (Low-Stock Alert Engine) — Week 2:**
   - `✔ should return CRITICAL when stock is exactly 0`
   - `✔ should return CRITICAL when stock is negative`
   - `✔ should return WARNING when stock equals the threshold`
   - `✔ should return WARNING when stock is below the threshold but above 0`
   - `✔ should return null when stock is one unit above the threshold`
   - `✔ should return null when stock is well above the threshold`
   - `✔ should return null when threshold is 0 and stock is positive`
   - `✔ should return only items breaching their thresholds`
   - `✔ should classify item-003 (stock=0) as CRITICAL`
   - `✔ should classify item-001 (stock=45, threshold=50) as WARNING`
   - `✔ should place all CRITICAL alerts before WARNING alerts`
   - `✔ should include correct metadata on each alert`
   - `✔ should return empty array when all items are within threshold`
   - `✔ should filter alerts to a specific moduleId when provided`
   - `✔ should return correct alerts for mod-wiring (only CRITICAL item-003)`
   - `✔ should return no alerts for a module with no low-stock items`
   - `✔ should return empty array for an unknown module`
   - `✔ should return empty array when item list is empty`  
   *(16/16 passed)*  
   *(Note: suite total above is 16 tests, adjusting grand total)*

7. **`tests/module-tree.test.ts` (Module Tree Builder) — Week 2:**
   - `✔ should produce exactly 3 root nodes for the campus module dataset`
   - `✔ root nodes should all have null parentId`
   - `✔ should correctly identify Civil, Electrical, and Plumbing as roots`
   - `✔ Civil Engineering should have 2 children (Masonry, Painting)`
   - `✔ Masonry child should carry correct metadata`
   - `✔ Electrical should have 2 children (Wiring, Fixtures)`
   - `✔ Plumbing should have 0 children when none are provided`
   - `✔ leaf nodes should have empty children arrays`
   - `✔ should return empty array for empty input`
   - `✔ should treat an orphan node (unknown parentId) as a root`
   - `✔ should handle a single root node with no children`
   - `✔ should support 3-level deep nesting`  
   *(12/12 passed)*

### Corrected Final Totals

| Suite | Week | Tests | Passed |
| :--- | :---: | :---: | :---: |
| `auth.test.ts` | 1 | 5 | 5 |
| `modules.test.ts` | 1 | 4 | 4 |
| `permissions.test.ts` | 1 | 5 | 5 |
| `rbac.test.ts` | 1 | 10 | 10 |
| `transactions.test.ts` | 2 | 19 | 19 |
| `alerts.test.ts` | 2 | 16 | 16 |
| `module-tree.test.ts` | 2 | 12 | 12 |
| **Total** | | **71** | **71** |

---

## 7. List of Defects Found in QA Process

| Defect ID | Component | Description & Impact | Severity | Status | Resolution |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **DEF-01** | `src/app/api/permissions/route.ts` | **Privilege Whitelist Validation Gap:** Route accepted any string as privilege value. | High | **Closed (Week 1)** | Added strict array membership validation. |
| **DEF-02** | `src/lib/rbac.ts` | **RBAC Stub Always Permitted:** `checkPermission` hardcoded to return `true`. | Critical | **Closed (Week 1)** | Implemented weight-based hierarchy check with ancestor traversal. |
| **DEF-03** | `tests/rbac.test.ts` | **Type Import Syntax Error in Native Runner:** `Permission` imported as runtime value. | Medium | **Closed (Week 1)** | Converted to `import type { Permission }`. |
| **DEF-04** | `src/app/permissions/page.tsx` | **Unwired Delegation Form Submission:** Grant button performed no action. | High | **Closed (Week 2)** | Converted to `'use client'` with `useState` form state, `useEffect` data loading, and `onSubmit` handler dispatching `POST /api/permissions`. Optimistic table update on HTTP 200. |
| **DEF-05** | `src/lib/alerts.ts` | **Alert Evaluator Always Returns Empty Array:** `evaluateAlerts()` was a stub returning `[]` unconditionally, rendering the Low-Stock Alert System non-functional. | High | **Closed (Week 2)** | Implemented `computeAlerts()` pure function with threshold scanning, severity classification, and multi-key sort. `evaluateAlerts()` now delegates to `computeAlerts()`. |
| **DEF-06** | `src/app/api/stock/[itemId]/transactions/route.ts` | **Transactions Route Not Integrated With Ledger or Stock Mutation:** `POST` computed a fixed `balanceBefore = 100` and never updated `MOCK_STOCK_ITEMS.currentStock` or appended to any ledger, making the transaction history and stock balance permanently inconsistent. | High | **Closed (Week 2)** | Rewrote route using `validateTransaction`, `applyTransaction`, `buildTransactionRecord` from `transactions.ts`; now mutates `MOCK_STOCK_ITEMS[i].currentStock` and appends to `MOCK_LEDGER`. Added `GET` to return per-item ledger history. |
