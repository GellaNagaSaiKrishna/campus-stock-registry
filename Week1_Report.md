# Weekly Project Progress Report — Week 1

**Project:** Campus Infrastructure Management System (IMS) — Stock Registry & Alert Subsystem  
**Group:** Project Group 27 (Module 28)  
**Team Members:** 
- Gella Naga Sai Krishna (*SuperApp Identity, RBAC & Hierarchy Tree*)
- Divyansh Sharma (*Inventory Database, Ledger & Alerts*)
- Eshaan Ashish Jaiswal (*Frontend Architecture, UI Shell & Views*)
- Anvit Aggarwal (*Calendar Integration, API Contracts & Testing*)  
**Primary Investigator (PI):** Sushobhan Sen (`sushobhan.sen@iitgn.ac.in`)  

**Date of Report:** September 25, 2026  

---

## 1. List of Tasks Completed, In Progress, and Planned

### A. Tasks Completed (Week 1: Scaffolding, Core Models & Foundation)
- **Gella Naga Sai Krishna (SuperApp Identity, RBAC & Hierarchy Tree):**
  - **SuperApp Identity Consumer (`src/lib/auth.ts`):** Implemented identity extraction helper (`extractUserFromHeaders`) supporting SuperApp gateway headers (`x-user-id`, `x-user-email`, `x-user-name`, `x-user-role`) as well as Bearer JWT payload decoding, alongside a development fallback session.
  - **RBAC Permission Engine (`src/lib/rbac.ts`):** Designed and implemented the permission ranking engine (`ASSIGN` > `EDIT` > `VIEW`) with privilege sufficiency checking (`hasSufficientPrivilege`), module ancestor path resolution (`getAncestorModuleIds`), and downward privilege cascading (`getUserPermissions`, `checkPermission`).
  - **MySQL 8.0 Recursive CTE Specification:** Formulated and documented the upward recursive CTE query logic traversing `modules` and joining `user_permissions` to resolve effective privileges across campus hierarchy.
  - **Hierarchy API (`src/app/api/modules/route.ts`):** Implemented `GET` and `POST` handlers returning campus department tree nodes with input validation for module names and area codes.
  - **Delegation API (`src/app/api/permissions/route.ts`):** Implemented `GET` and `POST` endpoints with query filtering (`moduleId`, `userId`) and strict payload validation for `GRANT` and `REVOKE` operations.
  - **Hierarchy & Permissions Views:** Built the collapsible tree view (`src/app/modules/page.tsx`) and the delegation manager table (`src/app/permissions/page.tsx`).
  - **Automated Test Suite:** Created unit and integration tests across 4 test suites (`tests/auth.test.ts`, `tests/rbac.test.ts`, `tests/modules.test.ts`, `tests/permissions.test.ts`) and configured the native test script in `package.json`.

- **Divyansh Sharma (Inventory Database, Ledger & Alerts):**
  - **Atomic Transaction Engine (`src/app/api/stock/[itemId]/transactions/route.ts`):** Implemented stock mutation endpoints (`RESTOCK`, `ISSUE`, `ADJUST`, `SCRAP`) utilizing MySQL InnoDB row-level locking (`SELECT ... FOR UPDATE`) to prevent concurrency race conditions and negative inventory balances.
  - **Inventory CRUD Integration (`src/app/api/stock/route.ts`, `src/app/api/stock/[itemId]/route.ts`):** Integrated standard REST routes with the `mysql2` connection pool to persist catalog items, evaluate constraints, handle item deletion validation, and remove legacy mock data payloads.
  - **Immutable Audit Ledger (`src/app/api/stock/[itemId]/transactions/route.ts`):** Established transaction history tracking by enforcing automatic `stock_transactions` record insertion alongside any successful inventory balance mutation to maintain ACID compliance.
  - **Alert Engine & Threshold Monitoring (`src/lib/alerts.ts`):** Developed the real-time threshold monitoring query (`evaluateAlerts`) to dynamically classify stock severity (`WARNING`/`CRITICAL`) based on current stock levels versus minimum thresholds, enabling Calendar replenishment dispatches.
  - **Database Connection Pool (`src/lib/db.ts`):** Configured the global `mysql2/promise` connection pool utilizing environment variables for local development testing against the provided MySQL schema and seeds.

- **Eshaan Ashish Jaiswal (Frontend Architecture, UI Shell & Views):**
  - **Next.js App Router Shell:** Set up the Next.js App Router shell and baseline layout for the stock registry application.
  - **SuperApp Navigation Shell:** Implemented the shared sidebar and top bar to establish the campus IMS navigation structure and user context.
  - **Stock Registry Master View:** Created the stock registry page with search, department filtering, status filtering, sorting, and low-stock/critical state presentation.
  - **Department Hierarchy View:** Built the department/module hierarchy view and linked selected module states to filtered stock results.
  - **Design Tokens & Theme:** Added UI tokens, responsive spacing, IIT Gandhinagar branding, and neutral enterprise styling for inventory screens.
  - **Interaction Prototypes:** Created presentational add-item and alert interactions consistent with frontend-only implementation boundaries.

- **Anvit Aggarwal (Calendar Integration, API Contracts & Testing):**
  - **Calendar Event Dispatch API (`src/app/api/calendar/route.ts`):** Implemented `POST /api/calendar` route handler with strict input validation (rejects missing `title` or `targetDate` with HTTP 400), typed request/response interfaces (`CalendarEventInput`, `CalendarEventRecord`), and structured mock event generation with `status: 'SCHEDULED'` and placeholder `centralEventId` for future Central Calendar dispatch.
  - **Shared Calendar View (`src/app/calendar/page.tsx`):** Built the calendar interface with a 35-cell monthly grid (day headers, current-date highlight on the 16th), an upcoming tasks sidebar rendering 3 task cards with `StatusBadge` chips (`pending`, `overdue`), and a styled "Create Reminder" action button.
  - **Asset vs. Consumable Data Model (`database/schema.sql`):** Separated the original unified `stock_items` table into two distinct models based on POC feedback: `consumables` (bulk quantity tracking with `current_stock`, `min_threshold`, `reorder_qty` for low-stock alerts) and `assets` (individually tagged equipment with `asset_tag`, `serial_number`, `status`, `maintenance_interval_days`, `last_service_date`, `next_service_date` for recurring maintenance scheduling). Added `asset_maintenance_records` ledger and backward-compatible SQL views (`stock_items`, `stock_transactions`).
  - **Seed Data for Both Item Types (`database/seeds.sql`):** Populated sample consumables (handwash, cement, paint, copper wire, PVC pipes) and assets (Honda lawn mower, Husqvarna zero-turn mower, Kirloskar submersible pump, Cummins diesel generator) with realistic purchase costs, maintenance intervals, and service history records.
  - **Mock Data Provider (`src/lib/mock-data.ts`):** Created shared mock stock item definitions decoupled from API route files to comply with Next.js route handler export constraints (route files may only export HTTP method handlers).
  - **Environment Configuration (`.env.example`):** Defined placeholder environment variables for Central Calendar API URL and API key (`CENTRAL_CALENDAR_API_URL`, `CENTRAL_CALENDAR_API_KEY`) to document the future integration boundary.

---

### B. Tasks In Progress (Week 2 Sprint: Dynamic Data Binding & Integration)
- **Gella Naga Sai Krishna:**
  - Connecting `src/app/modules/page.tsx` to dynamically consume tree data from `/api/modules` instead of static arrays.
  - Making the "Grant Permission" form on `src/app/permissions/page.tsx` interactive with real `POST` API mutations and live table updates.
  - Validating the MySQL 8.0 Recursive CTE queries against an active MySQL instance.
- **Divyansh Sharma:**
  - Connecting `/api/stock` endpoints to a live local MySQL database connection pool (`src/lib/db.ts`).
  - Implementing row-level locking (`SELECT ... FOR UPDATE`) in raw SQL transaction handlers.
  - Verifying atomic rollbacks on negative stock balance conditions with database check constraints.
- **Eshaan Ashish Jaiswal:**
  - Binding the frontend stock registry and department views to live API payloads from `/api/stock` and `/api/modules` while preserving the current UI shell.
  - Finalizing state synchronization between selected department filters and URL parameters for the stock page.
  - Hardening empty-state, loading-state, and error-state handling for inventory tables and module trees.
  - Refining responsive behavior, visual polish, and consistency across the dashboard, stock registry, and module navigator.
  - Validating the current frontend implementation against build and type checks before integration handoff.
- **Anvit Aggarwal:**
  - Authoring the formal REST API specification and JSON Schemas in a `contracts/` directory to deliver to the Central System Team POC (Hemant Yadav).
  - Designing the automated maintenance recurrence calculator that computes `next_service_date` from `last_service_date + maintenance_interval_days` when a service record is logged.
  - Connecting the "Create Reminder" button on `src/app/calendar/page.tsx` to dispatch live `POST` requests to `/api/calendar`.

---

### C. Tasks Planned (Week 3 Sprint: System Hardening & Boundary Testing)
- **Gella Naga Sai Krishna:**
  - Enforce RBAC permission route guards across all mutation endpoints (rejecting unprivileged callers with HTTP 403).
  - Implement visual dimming/filtering of unpermitted subtrees in the department hierarchy tree based on caller identity.
  - Perform live SuperApp SSO token validation with Central Team public keys.
- **Divyansh Sharma:**
  - Perform high-concurrency stress testing to verify race-condition prevention during simultaneous stock deductions.
  - Integrate threshold evaluation output with outbound triggers dispatching low-stock warnings $\le 500\text{ms}$ after mutations.
- **Eshaan Ashish Jaiswal:**
  - Connect the stock dashboard and alert widgets to finalized backend data contracts for stock levels and alert thresholds.
  - Polish integration-ready views for filtered stock lists, actionable low-stock states, and department drill-down behavior.
  - Validate frontend edge cases such as no-data states, failed loads, and stale search/filter states.
  - Finalize the UI handoff package for review by the PoC and cross-module integration team.
- **Anvit Aggarwal:**
  - Implement Mock Service Worker (MSW) or stub adapters to simulate the Central Campus Calendar REST endpoint for integration testing without depending on the Central Team's live server.
  - Add error handling and retry logic in the calendar dispatch flow for when the Central Calendar API is unreachable (HTTP 5xx / network timeout).
  - Write automated end-to-end boundary test suites validating cross-module HTTP request/response contracts.

---

## 2. List of Problems
1. **Central SuperApp Auth Public Key Endpoint Availability:**  
   The Central System Team has not yet deployed their final JWKS public-key endpoint for live signature verification.  
   *Mitigation:* Designed `extractUserFromHeaders` to consume standard gateway headers (`x-user-id`, `x-user-email`, `x-user-role`) passed by the upstream reverse proxy, supplemented with a JWT decoder fallback for local development.
2. **Recursive CTE Performance on Deep Hierarchies:**  
   Unbounded upward traversal in arbitrary module trees could lead to high query latency under heavy concurrency.  
   *Mitigation:* Bound CTE recursion strictly to parent ancestor resolution using indexed `parent_id` foreign keys, ensuring predictable logarithmic lookup times.
3. **Type-Only Import Conflict in Node Strip-Types Mode:**  
   Importing TypeScript types as value identifiers triggered a runtime instantiate error when executing tests via `node --experimental-strip-types`.  
   *Mitigation:* Separated type declarations using explicit `import type` syntax across all test files.
4. **Central Calendar External Endpoint Contract Undefined:**  
   The Central System Team has not yet published the exact URL endpoint or required payload structure for accepting cross-departmental campus calendar events.  
   *Mitigation:* Defined a flexible outbound payload structure in `src/app/api/calendar/route.ts` with typed interfaces (`CalendarEventInput`, `CalendarEventRecord`) and documented placeholder environment variables (`CENTRAL_CALENDAR_API_URL`, `CENTRAL_CALENDAR_API_KEY`) in `.env.example`, enabling immediate local development and testing while the Central Team finalizes their contract.

---

## 3. Time Spent by Each Team Member (Previous Week)

| Team Member | Official Role | Tasks Worked On | Hours Spent |
| :--- | :--- | :--- | :---: |
| **Gella Naga Sai Krishna** | SuperApp Identity, RBAC & Hierarchy Tree | Auth identity consumer, RBAC hierarchy engine, module & permission APIs, and test suite implementation | 5-6 hrs |
| **Divyansh Sharma** | Inventory Database, Ledger & Alerts | Atomic transaction engine, inventory CRUD integration, audit ledger tracking, alerts threshold query, and DB pool | 5-6 hrs |
| **Eshaan Ashish Jaiswal** | Frontend Architecture, UI Shell & Views | App shell layout, sidebar/top bar, stock registry page, department tree, UI styling, responsive shell setup | 10-11 hrs |
| **Anvit Aggarwal** | Calendar Integration, API Contracts & Testing | Calendar dispatch API, calendar UI view, asset/consumable schema separation, seed data, mock data provider, environment configuration | 5-6 hrs |

---

## 4. When was the Last Meeting with the PoC?
- **Date & Time:** August 30, 2026 at 4:30 PM IST
- **PoC:** Sushobhan Sen (`sushobhan.sen@iitgn.ac.in`)
- **Key Outcomes:**
  - **Problem Statement:** Defined the core scope for a centralized Stock Registry and automated Low-Stock Alert System for campus infrastructure materials and consumables.
  - **Structure & Implementation Stack:** Decided on **React / Next.js (App Router)** with Tailwind CSS for the user interface, backed by **MySQL 8.0 (InnoDB)** using ACID transactions, row-level locks to prevent negative inventory, and Recursive CTEs for permission inheritance.
  - **Way Forward & Boundaries:** Established a decoupled microservice architecture communicating via SuperApp identity headers (`x-user-*`) and REST contracts, executed over a 3-week phased delivery schedule.

---

## 5. Date of the Current Build
- **Date of Current Build:** **September 25, 2026**  
- **Build Status:** Verified production build passing (`next build` / Next.js 14.2.29 — 13/13 static and dynamic routes compiled successfully).

---

## 6. Results of Tests on the Build
- **Total Number of Tests:** **24**
- **Number of Successful Tests:** **24**
- **Number of Unsuccessful / Failing Tests:** **0**

### Test Breakdown by Suite
1. **`tests/auth.test.ts` (SuperApp Identity & Session Consumer):**
   - `✔ should extract user profile when valid SuperApp headers are present`
   - `✔ should default role to viewer when x-user-role is omitted`
   - `✔ should return null when required identity headers (id or email) are missing`
   - `✔ should extract user claims from Authorization Bearer token header`
   - `✔ should fallback to development mock user when calling getCurrentUser()`
   *(5/5 passed)*

2. **`tests/modules.test.ts` (Campus Module Hierarchy Tree):**
   - `✔ should have distinct root modules with null parentId`
   - `✔ all child modules must reference an existing parent module id`
   - `✔ all module IDs must be unique`
   - `✔ area codes should follow standard departmental acronym format`
   *(4/4 passed)*

3. **`tests/permissions.test.ts` (Permissions API & Delegation Validation):**
   - `✔ should accept valid GRANT request payload`
   - `✔ should accept valid REVOKE request payload`
   - `✔ should reject request missing mandatory fields`
   - `✔ should reject invalid action verb (e.g. UPDATE or DELETE)`
   - `✔ should reject invalid privilege type (e.g. SUPERUSER or ADMIN)`
   *(5/5 passed)*

4. **`tests/rbac.test.ts` (RBAC Permission Engine & Hierarchy Resolution):**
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

---

## 7. List of Defects Found in QA Process

| Defect ID | Component | Description & Impact | Severity | Status | Resolution |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **DEF-01** | `src/app/api/permissions/route.ts` | **Privilege Whitelist Validation Gap:** The route verified required fields and action type, but did not assert that `privilege` was one of `'VIEW' \| 'EDIT' \| 'ASSIGN'`. Invalid values could be accepted. | High | **Closed** | Added strict array membership validation rejecting unsupported privilege strings with HTTP 400. Verified via `tests/permissions.test.ts`. |
| **DEF-02** | `src/lib/rbac.ts` | **RBAC Stub Always Permitted:** `checkPermission` was hardcoded to return `true` unconditionally, circumventing role enforcement during initial layout prototyping. | Critical | **Closed** | Implemented weight-based hierarchy check (`hasSufficientPrivilege`) with ancestor module traversal and permission cascading. |
| **DEF-03** | `tests/rbac.test.ts` | **Type Import Syntax Error in Native Runner:** `Permission` was imported as a runtime object in TypeScript, throwing `SyntaxError: The requested module does not provide an export named 'Permission'` under Node 24 `--experimental-strip-types`. | Medium | **Closed** | Converted import to `import type { Permission }`. |
| **DEF-04** | `src/app/permissions/page.tsx` | **Unwired Delegation Form Submission:** The "Grant" button on the Team & Permissions delegation manager lacks an `onClick` / `onSubmit` event handler. Selecting inputs and clicking "Grant" performs no action and fails to dispatch a `POST` request to `/api/permissions` or update the local table view. | High | **Open (Unresolved — Scheduled Week 2)** | Connect form state with React hooks (`useState`), attach an `onSubmit` handler to dispatch `fetch('/api/permissions', { method: 'POST', ... })`, and append the created privilege record to the table upon HTTP 200 response. |
| **DEF-05** | `src/app/calendar/page.tsx` | **Static Calendar Date:** The calendar grid hardcodes September 2026 with `isToday = day === 16`. The highlighted "today" marker does not dynamically reflect the actual current date. | Low | **Open (Scheduled Week 2)** | Replace static check with `new Date().getDate()` comparison and dynamically compute the month grid from `new Date().getMonth()` / `getFullYear()`. |
| **DEF-06** | `src/app/calendar/page.tsx` | **Unwired "Create Reminder" Button:** The button is visually rendered but has no `onClick` handler. Clicking it performs no action and does not open a form or dispatch a `POST` to `/api/calendar`. | High | **Open (Scheduled Week 2)** | Add a modal form collecting `title`, `targetDate`, `recurrence`, `moduleId`, and `assignedTo`, wired to `fetch('/api/calendar', { method: 'POST', ... })` with success/error feedback. |
