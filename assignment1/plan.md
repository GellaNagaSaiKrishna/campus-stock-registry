# **Functional Requirements Specification & Team Distribution**

## **Campus Infrastructure Management System (IMS) – Stock Registry & Alert Subsystem**

**Course:** Software Engineering / Course Project  
**Client:** Institute Works Department (IWD) / College Faculty  
**Subsystem Scope:** Stock Registry, Low-Stock Alert System, Hierarchical Role-Based Access Control (RBAC), and Shared Calendar Integration  
**Target Database Engine:** MySQL 8.0+

## **1\. Executive Summary & System Overview**

This document specifies the functional requirements, architectural boundaries, behavioural event loops, and internal team responsibility allocation for the **Stock Registry and Low-Stock Alert Module**.  
The module is delivered as an independent, secured single-page application (SPA) implemented in React with a backend persistence layer backed by **MySQL**. It enforces hierarchical RBAC, tracks physical material movements through an immutable audit ledger, surfaces real-time threshold notifications, and synchronises task schedules with the Central Campus Calendar.

## **2\. System Architecture & Integration Boundaries**

To comply with academic course mandates prohibiting inter-team code sharing, this module operates under a **decoupled micro-service/client boundary**. No source code, database migration files, or UI component packages are shared with the Central System Team. All boundary crossing is achieved via standard REST API contracts and cryptographically signed JWT tokens.

| Boundary Layer | Stock Registry Subsystem Responsibility | Central System Team Responsibility   |
| :---- | :---- | :---- |
| **UI / Hosting** | React application hosted on standalone port/domain, embeddable via secure iframe or routed shell. | Parent portal shell, master navigation bar, deep-link routing container. |
| **Authentication & Identity** | Validates inbound JWTs using the issuer’s public key/JWKS (no shared signing secret); verifies iss/aud/exp/nbf; extracts userId and base role. | Issues JWTs upon college SSO/credentials verification; maintains master user directory and publishes public keys/JWKS for verification. |
| **Authorization (RBAC)** | Fully owns module hierarchy tree, privilege assignments (VIEW, EDIT, ASSIGN), and inheritance rules. | Recognizes Super Admin (Chief Engineer) flag; delegates department-level scoping to modules. |
| **Database Storage** | **Dedicated MySQL Database:** Stores module trees, stock items, ledger audits, and local permissions using MySQL InnoDB tables with ACID transaction support. | Maintains central user directory and master calendar event tables. |
| **Calendar & Tasks** | Evaluates replenishment triggers and dispatches task records via outbound REST payloads. | Exposes REST endpoints to persist and query cross-departmental campus events. |

## **3\. Database Architecture (MySQL Engine Specification)**

The backend persistence layer must use **MySQL (version 8.0 or higher)** utilising the **InnoDB** storage engine to support row-level locking, foreign key integrity, and ACID transactional guarantees. Recursive module hierarchy and permission inheritance are resolved via MySQL 8.0 Recursive Common Table Expressions (CTEs).

| Table Name | Engine / Storage | Key Columns & Data Types | Constraints & Indexing Strategy   |
| :---- | :---- | :---- | :---- |
| modules | InnoDB / utf8mb4 | id (VARCHAR(36)), name (VARCHAR(100)), parent\_id (VARCHAR(36)), created\_at (TIMESTAMP) | Primary Key (id), Self-referencing FK (parent\_id references modules(id) ON DELETE RESTRICT), Index on parent\_id. |
| user\_permissions | InnoDB / utf8mb4 | id (BIGINT AUTO\_INCREMENT), user\_id (VARCHAR(64)), module\_id (VARCHAR(36)), privilege (ENUM('VIEW', 'EDIT', 'ASSIGN')), granted\_by (VARCHAR(64)) | Unique composite key (user\_id, module\_id, privilege), FK references modules(id) ON DELETE CASCADE. |
| stock\_items | InnoDB / utf8mb4 | id (VARCHAR(36)), module\_id (VARCHAR(36)), sku (VARCHAR(50)), name (VARCHAR(150)), current\_stock (INT UNSIGNED), min\_threshold (INT UNSIGNED), unit (VARCHAR(20)), unit\_cost (DECIMAL(10,2)) | Primary Key (id), UNIQUE (sku), Index on (module\_id, current\_stock). Row-level locking (FOR UPDATE) during transactions. |
| stock\_transactions | InnoDB / utf8mb4 | id (VARCHAR(36)), item\_id (VARCHAR(36)), type (ENUM('RESTOCK', 'ISSUE', 'ADJUST', 'SCRAP')), quantity (INT UNSIGNED), performed\_by (VARCHAR(64)), reference\_id (VARCHAR(100)), notes (TEXT), created\_at (TIMESTAMP) | Append-only ledger. FK references stock\_items(id) ON DELETE RESTRICT, Index on (item\_id, created\_at). |

## **4\. Functional Requirements Specification**

### **4.1. System Inputs**

| ID | Source | Input Description | Validation Constraints & Rules   |
| :---- | :---- | :---- | :---- |
| **IN-01** | User / SSO | Bearer JWT (userId, email, role, exp). | Cryptographically verified; non-expired; invalid tokens reject with HTTP 401\. |
| **IN-02** | User (Assigner) | Privilege Delegation Request (targetUserId, moduleId, privilege: \[VIEW, EDIT, ASSIGN\], action: \[GRANT, REVOKE\]). | Assigner must possess ASSIGN privilege on the target node or an ancestor. Users cannot grant privileges higher than their own. |
| **IN-03** | User (Editor) | Item Definition (name, sku, moduleId, unit, minThreshold, reorderQty, unitCost). | sku must be unique in MySQL; minThreshold \>= 0; reorderQty \> 0; user must hold EDIT. |
| **IN-04** | User (Editor) | Stock Transaction (itemId, type: \[RESTOCK, ISSUE, ADJUST, SCRAP\], quantity, referenceId, notes). | quantity \> 0\. For ISSUE/SCRAP, quantity \<= current\_stock (enforced by MySQL check constraints and atomic transactions). |
| **IN-05** | User (Editor) | Calendar Task / Reminder (title, targetDate, recurrence, moduleId, assignedTo). | targetDate \>= current date; moduleId must belong to user's authorized scope. |

### **4.2. System Outputs**

| ID | Destination | Output Description | Delivery Mechanism & Timing   |
| :---- | :---- | :---- | :---- |
| **OUT-01** | User Interface | Filtered Stock Registry Grid: Displays inventory rows authorised under user scope. | Synchronous JSON payload rendered upon route navigation or search query. |
| **OUT-02** | Dashboard Banner | Low-Stock Alert: Visual indicators with badge (WARNING when stock \<= minThreshold; CRITICAL when stock \= 0). | Computed and surfaced within \<= 500ms of any stock deduction. |
| **OUT-03** | Central Calendar API | Dispatched Event: Outbound HTTP POST containing task metadata, due date, and module tag. | Asynchronous HTTP dispatch on task creation or completion prompt confirmation. |
| **OUT-04** | MySQL Audit Ledger | Immutable Transaction Entry: Persists transactionId, itemId, userId, delta, and balance before/after. | Atomic write committed synchronously within the MySQL database transaction. |
| **OUT-05** | User Interface | Permission Rejection: HTTP 403 Forbidden alert with access denied banner. | Immediate client-side interception when unprivileged actions are attempted. |

### **4.3. Interfaces**

> * **Hierarchy Tree Navigator:** Collapsible multi-tier navigation representing the organisational tree (e.g., Civil \> Masonry \> Bricks). Unpermitted subtrees are visually dimmed or omitted.  
> * **Consolidated Stock Ledger:** Interactive data table with sorting, search, category filters, and status indicators.  
> * **Action Modals:** Role-gated forms for Issue, Restock, Scrap, and Add Item. Buttons render conditionally based on active user privileges.  
> * **Team & Permissions Tab:** Contextual delegation manager exposed only to holders of the ASSIGN privilege on the current node.  
> * **Shared Calendar View:** Scoped calendar component rendering task milestones, recurring replenishment intervals, and audit inspection dates.

### **4.4. Response to Events**

> 1. **Low-Stock Breach Event:** When an issue transaction causes current stock to drop below or equal to the minimum threshold, the system flags the item as LOW\_STOCK, pins it to the alert drawer, and prompts the user with an option to create a replenishment task.  
> 2. **Task Completion & Reorder Recurrence:** When a user marks an inventory task as complete, the system marks the record finished, computes the next recurrence date based on the schedule, and prompts the user to post the new target date to the Central Calendar.  
> 3. **Negative Inventory Prevention:** When an issue quantity exceeds current balance, the system aborts the operation, rolls back the MySQL transaction, and returns an HTTP 422 error.  
> 4. **Privilege Revocation Propagation:** When an assigner revokes a privilege at a parent node, downstream API requests instantly evaluate the revised permission tree, terminating unauthorised access immediately.

## **5\. Specification Quality Criteria**

> * **Completeness:** Every operational phase—from cataloguing and stock mutation to delegation lifecycle and external calendar dispatch—is documented with concrete MySQL data contracts and failure pathways.  
> * **Consistency:** The single-floor inventory model prevents race conditions using MySQL InnoDB row-level locking. Permission inheritance strictly follows hierarchical path resolution: higher-level grants cascade down to all descendants unless explicitly overridden.  
> * **Precision:** All API payloads, MySQL column definitions, validation rules, HTTP status codes, and latency bounds (\<= 500ms for UI alerts) are specified without subjective or ambiguous qualifiers.

## **6\. Team Responsibility Distribution**

| Team Member | Domain & Role | Primary Deliverables & Responsibilities   |
| :---- | :---- | :---- |
| **Eshaan Ashish Jaiswal** | Frontend Architecture & UI Shell | Scaffold React application, state management, routing, and theme. Implement recursive Hierarchy Tree Navigator for arbitrary module depths. Build master stock ledger grid with multi-column filtering and search. Implement dynamic component rendering gated by active user permissions. |
| **Gella Naga Sai Krishna** | RBAC Engine, Auth & MySQL Tree Queries | Implement JWT validation, session persistence, and authorisation middleware. Design and optimise MySQL 8.0 Recursive Common Table Expressions (CTEs) for permission inheritance. Develop "Team & Permissions" delegation management UI for assigners. Implement route guards and backend API security layers. |
| **Divyansh Sharma** | MySQL Inventory Ledger & Alert Engine | Implement atomic stock mutation endpoints (Issue, Restock, Adjust, Scrap) using MySQL InnoDB transactions and row locks. Build concurrency safeguards preventing stock counts dropping below zero. Develop real-time threshold monitoring and low-stock alert notifications. Design and maintain the immutable MySQL audit ledger (stock\_transactions). |
| **Anvit Aggarwal** | Calendar Integration & API Contracts | Formulate and maintain formal REST contract with the Central System Team. Implement Central Calendar client view and reminder creation modal. Build automated task recurrence scheduler triggered on item restocking/service. Author end-to-end integration tests, mock service workers (MSW), and project documentation. |

## **7\. Project Delivery Schedule**

> 1. **Sprint 1 (Weeks 1-2):** Architectural setup, mock contracts definition, MySQL schema design & migrations, and auth token handshake verification.  
> 2. **Sprint 2 (Weeks 3-4):** Recursive module tree rendering, MySQL recursive CTE permission engine, and atomic inventory ledger CRUD.  
> 3. **Sprint 3 (Weeks 5-6):** Real-time low-stock threshold alert system, shared calendar REST integration, and modal workflows.  
> 4. **Sprint 4 (Week 7):** End-to-end testing with Central Team mock endpoints, permission boundary penetration testing, and client demo preparation.
