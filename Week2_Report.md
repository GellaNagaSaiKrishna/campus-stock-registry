# Weekly Project Progress Report — Week 2

**Project:** Campus Infrastructure Management System (IMS) — Stock Registry & Alert Subsystem  
**Group:** Project Group 27 (Module 28)  
**Primary Investigator (PI):** Sushobhan Sen (`sushobhan.sen@iitgn.ac.in`)  
**Point of Contact (PoC):** Hemant Yadav (`hemant.yadav@iitgn.ac.in`)  
**Date of Report:** October 1, 2026  

---

## 1. List of Tasks Completed, In Progress, and Planned

### A. Tasks Completed (Week 2: Dynamic Data Binding, UI Integration & Testing)

- **Gella Naga Sai Krishna (SuperApp Identity, RBAC & Hierarchy Tree):**
  - **DEF-04 Resolution — Interactive Delegation Form (`src/app/permissions/page.tsx`):** Converted the static permissions page to a `'use client'` component. Added `useState` for form fields, `useEffect` to load existing permissions from `GET /api/permissions`, and a `handleGrant` handler that dispatches `POST /api/permissions` with loading state and feedback.
  - **Dynamic Module Tree (`src/app/modules/page.tsx`):** Replaced hard-coded arrays with `GET /api/modules` fetching and runtime `buildTree()` conversion. Added an "Add Module" form with optimistic insertion and depth-aware indentation.
  - **Transaction Ledger Library (`src/lib/transactions.ts`):** Implemented pure, framework-free functions: `validateTransaction`, `applyTransaction`, and `buildTransactionRecord`.
  - **Alert Engine Rewrite (`src/lib/alerts.ts`):** Replaced stub logic with `computeAlerts()` for threshold scanning and severity sorting, backed by an async wrapper `evaluateAlerts()`.
  - **Transactions & Alerts APIs:** Upgraded `/api/stock/[itemId]/transactions` to support full ledger history and validation rules, and added `/api/alerts` supporting optional `?moduleId=` filtering.
  - **Extended Mock Dataset (`src/lib/mock-data.ts`):** Added 3 new stock items and exported a shared `MOCK_LEDGER` array.
  - **Automated Test Suites:** Added 3 new test suites (`tests/transactions.test.ts`, `tests/alerts.test.ts`, `tests/module-tree.test.ts`), bringing total unit tests to 71.

- **Eshaan Ashish Jaiswal (Frontend Architecture, UI Shell & Views):**
  - Connected the stock registry frontend to `GET /api/stock` and `GET /api/modules` API routes.
  - Replaced local hardcoded stock data with API-backed state, status computation, and label mapping.
  - Preserved hierarchical parent-module filtering (e.g., Civil Engineering includes its child modules).
  - Added robust loading, error, and granular empty-state handling, along with URL filter synchronization (`/stock?dept=...`).
  - Refined responsive behavior across inventory views and successfully validated the complete frontend build (`npm run build`).

- **Anvit Aggarwal (Calendar Integration, API Contracts & Testing):**
  - **Next.js API & Route Handler Architecture Study:** Analyzed Next.js App Router server patterns (Web Standard Request/Response APIs, HTTP method handlers, dynamic route parameters, and outbound request forwarding) to prepare production-ready calendar endpoints and integration contracts.

### B. Tasks In Progress (Week 3 Sprint: Production DB Wiring & System Hardening)

- **Gella Naga Sai Krishna:**
  - Replacing mock stores with live MySQL 8.0 InnoDB queries using `pool.query()`.
  - Implementing real `SELECT ... FOR UPDATE` transaction locks and low-stock email alert dispatch mechanisms.
- **Eshaan Ashish Jaiswal:**
  - Connecting the stock dashboard and alert widgets to finalized backend data contracts.
  - Polishing integration-ready views for filtered stock lists and department drill-down behaviors.
- **Divyansh Sharma:**
  - Connecting `src/app/api/stock/` routes and transaction endpoints to the live MySQL connection pool (`src/lib/db.ts`).
  - Implementing atomic transaction controls (`START TRANSACTION`, `COMMIT`, `ROLLBACK`) with row-level locks (`SELECT ... FOR UPDATE`) in raw SQL transaction handlers.
- **Anvit Aggarwal:**
  - Structuring outbound task dispatch payloads in `src/app/api/calendar/route.ts` to match the Central Team's single-calendar specifications (`created_by`, `event_id`).
  - Connecting `src/app/calendar/page.tsx` client-side modal state to trigger `POST /api/calendar`.

### C. Tasks Planned for Week 3 (Finalization & Production Readiness)

- **Gella Naga Sai Krishna:**
  - Execute live MySQL CTE validation for RBAC and SuperApp JWKS verification.
  - Write end-to-end (E2E) integration tests and verify production builds (`next build`).
- **Eshaan Ashish Jaiswal:**
  - Validate frontend edge cases (no-data states, failed loads, stale filters) against finalized API responses.
  - Finalize the UI handoff package for review by the PoC and cross-module integration team.
- **Divyansh Sharma:**
  - Perform high-concurrency race condition testing simulating simultaneous stock issues against low-stock inventory.
  - Validate threshold alert queries (`evaluateAlerts`) against real MySQL table data to ensure proper `WARNING`/`CRITICAL` classification.
  - Verify database migration and seed scripts on local and staging MySQL instances.
- **Anvit Aggarwal:**
  - Finalize the formal REST API contract in `contracts/` once the Central Team publishes the calendar endpoint and fields.
  - Implement automated test suites for the calendar dispatch route using mock handlers simulating the Central Calendar API.
  - Build the automated maintenance recurrence calculator (`next_service_date = last_service_date + interval`).

---

## 2. List of Problems

1. **Node.js / npm Unavailable in Agent Shell PATH:** The Antigravity IDE shell does not inherit NVM-managed Node binaries. *Mitigation:* Handled via terminal documentation and manual pre-commit syntax validation.
2. **In-Memory Mock State Resets:** Dev-server hot-reloads clear mock mutations. *Mitigation:* Documented with `TODO` flags pending MySQL integration.
3. **`mysql2` Connection Error on Cold Start:** Importing `db.ts` triggers pool creation warnings without a live DB. *Mitigation:* Library files are built with zero DB dependencies for standalone testing.
4. **API Data Contract Alignment:** Frontend relies on mock payloads from `/api/stock` and `/api/modules`. *Mitigation:* State gracefully degrades by dynamically computing missing fields on the client.

---

## 3. Time Spent by Each Team Member (Previous Week)

| Team Member | Official Role | Tasks Worked On | Hours Spent |
| :--- | :--- | :--- | :---: |
| **Gella Naga Sai Krishna** | SuperApp Identity, RBAC & Hierarchy Tree | DEF-04 fix, dynamic module tree, transaction ledger, alert engine, API routes, mock data, 3 test suites | 6–7 hrs |
| **Eshaan Ashish Jaiswal** | Frontend Architecture, UI Shell & Views | Dynamic API binding, loading/error/empty states, URL filter sync, responsive UI refinement | 8–9 hrs |
| **Divyansh Sharma** | Inventory Database, Ledger & Alerts | MySQL transaction wiring, connection pool setup, and row-locking research | 4–5 hrs |
| **Anvit Aggarwal** | Calendar Integration, API Contracts & Testing | Next.js API architecture study, SuperApp single-calendar boundary alignment, outbound payload design | 4–5 hrs |

---

## 4. When was the Last Meeting with the PoC?

- **Date & Time:** August 30, 2026
- **PoC:** Sushobhan Sen (`sushobhan.sen@iitgn.ac.in`) / Hemant Yadav (`hemant.yadav@iitgn.ac.in`)
- **Key Outcomes:** Confirmed core scope for Stock Registry and Low-Stock Alert System; demonstrated dynamic frontend shell with mock API integration meeting expected standards.

---

## 5. Date of the Current Build

- **Date of Current Build:** **October 1, 2026**
- **Build Status:** Verified production build passing successfully (`next build` / Next.js 14.2.29 — all static and dynamic routes compiled).

---

## 6. Results of Tests on the Build

- **Total Number of Unit Tests:** **71**
- **Number of Successful Tests:** **71**
- **Number of Unsuccessful / Failing Tests:** **0**

### Test Breakdown by Suite

| Suite | Week | Tests | Passed |
| :--- | :---: | :---: | :---: |
| `auth.test.ts` (SuperApp Identity) | 1 | 5 | 5 |
| `modules.test.ts` (Module Hierarchy) | 1 | 4 | 4 |
| `permissions.test.ts` (Permissions API) | 1 | 5 | 5 |
| `rbac.test.ts` (RBAC Permission Engine) | 1 | 10 | 10 |
| `transactions.test.ts` (Stock Ledger) | 2 | 19 | 19 |
| `alerts.test.ts` (Low-Stock Alerts) | 2 | 16 | 16 |
| `module-tree.test.ts` (Tree Builder) | 2 | 12 | 12 |
| **Total** | | **71** | **71** |

---

## 7. List of Defects Found in QA Process

| Defect ID | Component | Description & Impact | Severity | Status | Resolution |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **DEF-01** | `src/app/api/permissions/route.ts` | Privilege whitelist validation gap. | High | **Closed (Week 1)** | Added strict array membership validation. |
| **DEF-02** | `src/lib/rbac.ts` | RBAC stub always returned `true`. | Critical | **Closed (Week 1)** | Implemented weight-based hierarchy check. |
| **DEF-03** | `tests/rbac.test.ts` | Type import syntax error. | Medium | **Closed (Week 1)** | Converted to `import type`. |
| **DEF-04** | `src/app/permissions/page.tsx` | Unwired delegation form submission. | High | **Closed (Week 2)** | Converted to client component with state and handlers. |
| **DEF-05** | `src/lib/alerts.ts` / `src/app/stock/page.tsx` | Alert evaluator returned empty array / duplicate rendering logic in stock page. | High/Med | **Closed (Week 2)** | Implemented `computeAlerts()` pure function / deduplicated component structure. |
| **DEF-06** | `src/app/api/stock/[itemId]/transactions/route.ts` / `src/app/stock/page.tsx` | Transactions route not integrated with ledger / Filter overflow on mobile. | High/Low | **Closed (Week 2)** | Rewrote route with validation rules / applied responsive styling (`truncate`, `min-w-0`). |