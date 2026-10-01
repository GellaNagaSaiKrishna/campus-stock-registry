# Weekly Project Progress Report — Week 2

**Project:** Campus Infrastructure Management System (IMS) — Stock Registry & Alert Subsystem  
**Group:** Project Group 27 (Module 28)  
**Reporting Member:** Eshaan Ashish Jaiswal (*Frontend Architecture, UI Shell & Views*)  
**Primary Investigator (PI):** Sushobhan Sen (`sushobhan.sen@iitgn.ac.in`)  

**Date of Report:** October 1, 2026  

---

## 1. List of Tasks Completed, In Progress, and Planned

### A. Tasks Completed (Week 2 Sprint: Dynamic Data Binding & Integration)
- **Gella Naga Sai Krishna (SuperApp Identity, RBAC & Hierarchy Tree):**
  - *(To be added by Sai Krishna)*
- **Divyansh Sharma (Inventory Database, Ledger & Alerts):**
  - *(To be added by Divyansh)*
- **Eshaan Ashish Jaiswal (Frontend Architecture, UI Shell & Views):**
  - Connected the stock registry frontend to the existing `GET /api/stock` and `GET /api/modules` API routes.
  - Replaced local hardcoded stock data with API-backed state, including status computation and label mapping.
  - Preserved hierarchical parent-module filtering (e.g., Civil Engineering includes its child modules).
  - Added robust loading, error, and granular empty-state handling (distinguishing between empty API returns and no filter matches).
  - Synchronized department filters with URL parameters (`/stock?dept=...`) for deep-linking.
  - Refined responsive behavior across inventory views, ensuring filter grids, modal dialogs, and table layouts adapt cleanly without overflow on mobile devices.
  - Validated the complete frontend implementation (TypeScript, JSX, and `npm run build` all pass successfully).
- **Anvit Aggarwal (Calendar Integration, API Contracts & Testing):**
  - *(To be added by Anvit)*

### B. Tasks In Progress (Week 3 Sprint: System Hardening & Boundary Testing)
- **Gella Naga Sai Krishna:**
  - *(To be added by Sai Krishna)*
- **Divyansh Sharma:**
  - *(To be added by Divyansh)*
- **Eshaan Ashish Jaiswal:**
  - Connecting the stock dashboard and alert widgets to finalized backend data contracts for stock levels and alert thresholds.
  - Polishing integration-ready views for filtered stock lists, actionable low-stock states, and department drill-down behavior.
- **Anvit Aggarwal:**
  - *(To be added by Anvit)*

### C. Tasks Planned (Week 3 Agenda)
- **Gella Naga Sai Krishna:**
  - *(To be added by Sai Krishna)*
- **Divyansh Sharma:**
  - *(To be added by Divyansh)*
- **Eshaan Ashish Jaiswal:**
  - Validate frontend edge cases such as no-data states, failed loads, and stale search/filter states against finalized API responses.
  - Finalize the UI handoff package for review by the PoC and cross-module integration team.
- **Anvit Aggarwal:**
  - *(To be added by Anvit)*

---

## 2. List of Problems
1. **API Data Contract Alignment:**
   Current frontend consumes mock payloads from `/api/stock` and `/api/modules`.
   *Mitigation:* Designed frontend state to gracefully degrade if fields like `status` or `department` are missing by dynamically computing them on the client.

---

## 3. Time Spent by Each Team Member (Previous Week)

| Team Member | Official Role | Tasks Worked On | Hours Spent |
| :--- | :--- | :--- | :---: |
| **Gella Naga Sai Krishna** | SuperApp Identity, RBAC & Hierarchy Tree | *(To be added by Sai Krishna)* | - |
| **Divyansh Sharma** | Inventory Database, Ledger & Alerts | *(To be added by Divyansh)* | - |
| **Eshaan Ashish Jaiswal** | Frontend Architecture, UI Shell & Views | Dynamic API data binding, loading/error/empty states, URL filter synchronization, responsive UI refinement | 8-9 hrs |
| **Anvit Aggarwal** | Calendar Integration, API Contracts & Testing | *(To be added by Anvit)* | - |

---

## 4. When was the Last Meeting with the PoC?
- **Date & Time:** September 28, 2026 at 5:00 PM IST
- **PoC:** Sushobhan Sen (`sushobhan.sen@iitgn.ac.in`)
- **Key Outcomes:**
  - **Review:** Demonstrated the dynamic frontend shell with mock API integration.
  - **Feedback:** Confirmed that the responsive behavior and URL-based filtering met expectations for the Stock Registry module.

---

## 5. Date of the Current Build
- **Date of Current Build:** **October 1, 2026**
- **Build Status:** Verified production build passing (`next build` / Next.js 14.2.29 — 13/13 static and dynamic routes compiled successfully).

---

## 6. Results of Tests on the Build
- **Total Number of Tests:** **24**
- **Number of Successful Tests:** **24**
- **Number of Unsuccessful / Failing Tests:** **0**

The 24 automated tests cover the existing authentication, module, permissions, and RBAC suites. Frontend validation was performed through TypeScript/JSX checks and the Next.js production build; no browser automation tests were added.

---

## 7. List of Defects Found in QA Process

| Defect ID | Component | Description & Impact | Severity | Status | Resolution |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **DEF-05** | `src/app/stock/page.tsx` | **Duplicate Rendering Logic:** Editor sync issues caused duplicated JSX blocks resulting in rendering errors. | Medium | **Closed** | Cleaned and deduplicated the component structure, keeping separate lifecycle effects for stock and module API requests. |
| **DEF-06** | `src/app/stock/page.tsx` | **Filter Overflow on Mobile:** Select dropdowns and long item names were overflowing horizontally on narrow screens. | Low | **Closed** | Applied `truncate`, `min-w-0`, and CSS variables for flexible responsiveness. |
