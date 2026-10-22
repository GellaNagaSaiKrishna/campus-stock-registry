# REST API Specification & Data Contracts

**System:** Campus Infrastructure Management System (IMS)  
**Module:** Stock Registry & Low-Stock Alert Subsystem (Module 28 / Group 27)  
**Contract Version:** `1.1.0` (Updated following POC review on October 16, 2026)  
**Primary Investigator (PI):** Sushobhan Sen (`sushobhan.sen@iitgn.ac.in`)  
**Point of Contact (PoC):** Hemant Yadav (`hemant.yadav@iitgn.ac.in`)  
**Lead Author:** Anvit Aggarwal (*Calendar Integration & API Contracts*)  
**Contributing Members:** Gella Naga Sai Krishna, Divyansh Sharma, Eshaan Ashish Jaiswal  

---

## 1. Architectural Overview & Boundary Standards

### 1.1 Communication Protocol
* **Transport:** HTTPS / HTTP 1.1 REST
* **Content-Type:** `application/json` (UTF-8 encoding) for all request and response bodies.
* **Date-Time Format:** ISO 8601 extended format (`YYYY-MM-DDTHH:mm:ss.sssZ`).

### 1.2 Authentication & Authorization Boundary
Authentication is provided upstream by the SuperApp gateway. In accordance with POC directives from Prof. Sushobhan Sen (October 16, 2026), **all module-level role-based authorization (RBAC) and local permission gating have been eliminated**:

1. **Unrestricted Operational Access:** Any user authenticated and directed to this module has full operational permissions to record transactions, modify catalog thresholds, register assets, and post notes.
2. **Identity for Audit & Attribution:** Upstream user identity (`x-user-id` header or gateway identity context) is consumed exclusively for tamper-evident activity attribution in the Audit Log and authorship attribution in the Handover Notes log. Requests are never rejected with `403 Forbidden` for insufficient module roles.
3. **No Dual-Master Permission Stores:** Local permission tables have been decommissioned. If institutional access control is managed upstream by the SuperApp gateway, the gateway enforces route entry prior to directing traffic to this subsystem.

### 1.3 Standard Error Response Structure
All error responses return a standardized JSON envelope:

```json
{
  "error": "Human-readable explanation of the error",
  "code": "ERROR_CODE_IDENTIFIER",
  "details": null
}
```

Common HTTP Status Codes:
* `200 OK`: Request succeeded (used for queries and updates).
* `201 Created`: Resource successfully created or transaction committed.
* `400 Bad Request`: Mandatory fields missing or invalid data types.
* `401 Unauthorized`: Missing or invalid upstream identity or authentication context.
* `403 Forbidden`: User lacks sufficient privilege level (`VIEW`, `EDIT`, or `ASSIGN`).
* `404 Not Found`: Targeted resource (item, module, or user) does not exist.
* `409 Conflict`: Resource identity or lifecycle conflict, such as a duplicate asset tag or serial number.
* `422 Unprocessable Entity`: Business logic violation (e.g. attempting to issue more stock than currently available).
* `500 Internal Server Error`: Unexpected server or database exception.
* `502 Bad Gateway`: An external service returned an invalid or unsuccessful response.
* `503 Service Unavailable`: A required external service is unavailable.

All endpoint-specific errors use the standard envelope above. For example:

```json
{
  "error": "Asset tag already exists",
  "code": "DUPLICATE_ASSET_TAG",
  "details": null
}
```

---

## 2. Inbound REST Contracts (SuperApp ──► Stock Registry)

### 2.1 Inventory Catalog (`/api/stock`)

#### `GET /api/stock`
Retrieves a list of stock items. Supports optional filtering by department and low-stock status.

* **Query Parameters:**
  * `moduleId` (*string, optional*): Filter items by department ID (e.g., `mod-masonry`).
  * `lowStockOnly` (*boolean, optional*): When `true`, returns only items where `currentStock <= minThreshold`.

* **Response `200 OK`:**
  ```json
  [
    {
      "id": "item-001",
      "name": "Portland Cement (50kg)",
      "sku": "CIV-CEM-001",
      "moduleId": "mod-masonry",
      "currentStock": 45,
      "minThreshold": 50,
      "unit": "bags",
      "unitCost": 350.00
    },
    {
      "id": "item-003",
      "name": "Copper Wire 2.5mm",
      "sku": "ELE-WIR-001",
      "moduleId": "mod-wiring",
      "currentStock": 0,
      "minThreshold": 20,
      "unit": "meters",
      "unitCost": 45.00
    }
  ]
  ```

---

#### `POST /api/stock`
Registers a new consumable item in the central catalog.

* **Request Body:**
  ```json
  {
    "name": "PVC Conduit Pipe 25mm",
    "sku": "ELE-CND-005",
    "moduleId": "mod-wiring",
    "currentStock": 100,
    "minThreshold": 25,
    "unit": "meters",
    "unitCost": 35.50
  }
  ```
* **Validation Rules:**
  * `name`, `sku`, `moduleId`, and `unit` are strictly required non-empty strings.
  * `currentStock` and `minThreshold` must be non-negative integers ($\ge 0$).
  * `unitCost` must be a non-negative number ($\ge 0$).

* **Response `201 Created`:**
  ```json
  {
    "id": "item-1728153000",
    "name": "PVC Conduit Pipe 25mm",
    "sku": "ELE-CND-005",
    "moduleId": "mod-wiring",
    "currentStock": 100,
    "minThreshold": 25,
    "unit": "meters",
    "unitCost": 35.50
  }
  ```

---

#### `GET /api/stock/{itemId}`
Fetches the detailed metadata for a single item by its ID.

* **URL Parameter:** `itemId` (*string, required*)
* **Response `200 OK`:**
  ```json
  {
    "id": "item-001",
    "name": "Portland Cement (50kg)",
    "sku": "CIV-CEM-001",
    "moduleId": "mod-masonry",
    "currentStock": 45,
    "minThreshold": 50,
    "unit": "bags",
    "unitCost": 350.00
  }
  ```
* **Response `404 Not Found`:** `{ "error": "Item not found" }`

---

#### `PATCH /api/stock/{itemId}`
Updates specific fields of an existing item (e.g. updating thresholds or unit costs).

* **URL Parameter:** `itemId` (*string, required*)
* **Request Body:**
  ```json
  {
    "name": "Portland Pozzolana Cement (50kg)",
    "minThreshold": 60,
    "unitCost": 360.00
  }
  ```
* **Response `200 OK`:** Returns the full updated item object.

---

#### `DELETE /api/stock/{itemId}`
Moves a consumable stock item to the **30-Day Recycle Bin** (soft-delete). The item is hidden from active stock listings and low-stock alerts, but preserved for recovery and historical ledger integrity.

* **URL Parameter:** `itemId` (*string, required*)
* **Query Parameters:**
  * `performedBy` (*string, optional*): Name or ID of the user executing the deletion (defaults to caller identity).
* **Behavior:**
  * Sets `deleted_at = NOW()`.
  * Preserves existing transaction history.
  * Automatically records a `STOCK_RECYCLED` entry in the Audit Log.
  * Held in the Recycle Bin for 30 calendar days before automated permanent deletion.
* **Response `200 OK`:**
  ```json
  {
    "message": "Item moved to Recycle Bin. It will be permanently removed after 30 days.",
    "id": "item-001"
  }
  ```
* **Response `404 Not Found`:** If item does not exist or is already recycled.

---

### 2.2 Inventory Transactions & Audit Ledger (`/api/stock/{itemId}/transactions`)

#### `GET /api/stock/{itemId}/transactions`
Retrieves the complete immutable audit trail of stock movements for an item.

The initial version returns the history as an array. Pagination, such as cursor-based `limit` and `cursor` parameters, is a future enhancement and is not required for the current contract.

* **URL Parameter:** `itemId` (*string, required*)
* **Response `200 OK`:**
  ```json
  [
    {
      "id": "tx-1728153100",
      "itemId": "item-001",
      "type": "ISSUE",
      "quantity": 10,
      "balanceBefore": 55,
      "balanceAfter": 45,
      "performedBy": "usr-civil-sup-01",
      "referenceId": "WO-CIV-2026-09",
      "notes": "Issued for Hostel 4 walkway maintenance",
      "createdAt": "2026-10-05T14:30:00.000Z"
    }
  ]
  ```

---

#### `POST /api/stock/{itemId}/transactions`
Executes an atomic inventory mutation (`RESTOCK`, `ISSUE`, `ADJUST`, or `SCRAP`).

* **URL Parameter:** `itemId` (*string, required*)
* **Request Body:**
  ```json
  {
    "type": "ISSUE",
    "quantity": 10,
    "performedBy": "usr-civil-sup-01",
    "referenceId": "WO-CIV-2026-09",
    "notes": "Issued for Hostel 4 walkway maintenance"
  }
  ```
* **Validation & Concurrency Safeguards:**
  * `type` must be one of: `'RESTOCK'`, `'ISSUE'`, `'ADJUST'`, `'SCRAP'`.
  * For `'RESTOCK'`, `'ISSUE'`, and `'SCRAP'`, `quantity` is the movement amount and must be a strictly positive integer ($> 0$).
  * For `'ADJUST'`, `quantity` is the absolute physical stock count and must be a non-negative integer ($\ge 0$). An adjustment to zero is valid.
  * Balance calculation is type-specific: `'RESTOCK'` adds `quantity` to `balanceBefore`; `'ISSUE'` and `'SCRAP'` subtract `quantity`; `'ADJUST'` sets `balanceAfter` to `quantity`.
  * **Negative Inventory Protection:** For `'ISSUE'` and `'SCRAP'` types, if `quantity > currentStock`, the operation is aborted and returns **`422 Unprocessable Entity`**.
  * Executes under MySQL InnoDB row-level locking (`SELECT ... FOR UPDATE`) to prevent race conditions during simultaneous issuance.

* **Response `201 Created`:**
  ```json
  {
    "id": "tx-1728153100",
    "itemId": "item-001",
    "type": "ISSUE",
    "quantity": 10,
    "balanceBefore": 55,
    "balanceAfter": 45,
    "performedBy": "usr-civil-sup-01",
    "referenceId": "WO-CIV-2026-09",
    "notes": "Issued for Hostel 4 walkway maintenance",
    "createdAt": "2026-10-05T14:30:00.000Z"
  }
  ```
* **Response `422 Unprocessable Entity`:**
  ```json
  {
    "error": "Insufficient stock: requested 10, current balance 5"
  }
  ```

---

#### `PATCH /api/transactions/{transactionId}`
Updates the mutable remark / note of an existing historical transaction. Addresses the requirement that operational notes attached to stock adjustments must remain editable for clarifications, invoice tagging, and audit corrections.

* **URL Parameter:** `transactionId` (*string, required*)
* **Request Body:**
  ```json
  {
    "notes": "Updated remark: Dispatched to Block 4 walkway repairs under Contractor Sharma",
    "performedBy": "Anvit Agarwal"
  }
  ```
* **Validation Rules:**
  * `notes` is required (*string*).
  * Quantities and balance snapshots (`balanceBefore`, `balanceAfter`) remain immutable.
  * An automated `TRANSACTION_NOTE_EDITED` trace is recorded in the Audit Log containing the previous note and updated note.
* **Response `200 OK`:**
  ```json
  {
    "id": "txn-001",
    "notes": "Updated remark: Dispatched to Block 4 walkway repairs under Contractor Sharma",
    "updatedAt": "2026-10-22T19:30:00.000Z",
    "message": "Transaction note successfully updated"
  }
  ```

---

### 2.3 Low-Stock Alert System (`/api/alerts`)

#### `GET /api/alerts`
Scans the catalog and returns all items currently breaching their configured minimum threshold.

* **Query Parameters:**
  * `moduleId` (*string, optional*): Restrict alert scan to a specific department.

* **Response `200 OK`:**
  ```json
  [
    {
      "itemId": "item-003",
      "itemName": "Copper Wire 2.5mm",
      "currentStock": 0,
      "minThreshold": 20,
      "severity": "CRITICAL"
    },
    {
      "itemId": "item-001",
      "itemName": "Portland Cement (50kg)",
      "currentStock": 45,
      "minThreshold": 50,
      "severity": "WARNING"
    }
  ]
  ```
* **Severity Classification Rules:**
  * `CRITICAL`: Stock depleted (`currentStock <= 0`).
  * `WARNING`: Low stock (`0 < currentStock <= minThreshold`).
  * Output is pre-sorted: `CRITICAL` first, then `WARNING`, ordered ascending by remaining stock.

---

### 2.4 Department Hierarchy Tree (`/api/modules`)

#### `GET /api/modules`
Returns the flat list of campus infrastructure departments.

* **Response `200 OK`:**
  ```json
  [
    {
      "id": "mod-civil",
      "name": "Civil Engineering & Infrastructure",
      "parentId": null,
      "areaCode": "CIV"
    },
    {
      "id": "mod-masonry",
      "name": "Masonry & Concrete Works",
      "parentId": "mod-civil",
      "areaCode": "CIV-MAS"
    }
  ]
  ```

---

#### `POST /api/modules`
Creates a new department or sub-unit in the hierarchy tree.

* **Request Body:**
  ```json
  {
    "name": "Plumbing Maintenance",
    "areaCode": "PLB-MAIN",
    "parentId": "mod-plumbing"
  }
  ```
* **Response `201 Created`:** Returns created module object with assigned `id`.

---

### 2.5 Role-Based Access Control Decommissioning Notice (`/api/permissions`)
> **Status: DECOMMISSIONED & REMOVED (POC Review Oct 16, 2026)**  
> In accordance with guidance from Prof. Sushobhan Sen, the local RBAC system, department-level permission hierarchies, and `/api/permissions` endpoints were completely removed. All authenticated operators arriving at the module have equal, unrestricted write/edit/delete authority. User identity headers (`x-user-id`) are retained solely for operator attribution in the tamper-evident Audit Log and author attribution in Handover Notes.

---

### 2.6 30-Day Recycle Bin (`/api/recycle-bin`)

#### `GET /api/recycle-bin`
Retrieves quarantined items or handover notes currently soft-deleted in the Recycle Bin. Automatically purges records older than 30 calendar days.

* **Query Parameters:**
  * `type` (*string, optional, default: "items"*): Quarantined entity type: `items` (stock items), `notes` (handover notes), or `all` (`{ items: [...], notes: [...] }`).
* **Response `200 OK` (when `type=items` or omitted):**
  ```json
  [
    {
      "id": "item-001",
      "name": "Portland Cement (50kg)",
      "sku": "CIV-CEM-001",
      "moduleId": "mod-masonry",
      "currentStock": 45,
      "minThreshold": 50,
      "unit": "bags",
      "deletedAt": "2026-10-18T10:00:00.000Z",
      "daysRemaining": 26
    }
  ]
  ```
* **Response `200 OK` (when `type=notes`):**
  ```json
  [
    {
      "id": "note-001",
      "authorName": "Prof. Sushobhan Sen",
      "title": "IMS Module Handover & Operational Policy",
      "content": "All authenticated staff have full operational rights...",
      "category": "HANDOVER",
      "isPinned": true,
      "deletedAt": "2026-10-18T10:00:00.000Z",
      "daysRemaining": 26
    }
  ]
  ```

#### `DELETE /api/recycle-bin`
Permanently empties quarantined records currently in the Recycle Bin without waiting for the 30-day automatic expiration.

* **Query Parameters:**
  * `performedBy` (*string, optional*): Operator identity.
  * `type` (*string, optional, default: "items"*): `items`, `notes`, or `all`.
* **Response `200 OK`:**
  ```json
  {
    "message": "Recycle bin emptied",
    "count": 3
  }
  ```

#### `POST /api/recycle-bin/{itemId}`
Restores a quarantined stock item or handover note from the Recycle Bin back to active use (`deleted_at = NULL`).

* **URL Parameter:** `itemId` (*string, required*): The ID of the stock item or handover note.
* **Query Parameters:**
  * `type` (*string, optional*): Explicit entity type (`item` or `note`). Auto-detected if ID starts with `note-`.
* **Request Body:**
  ```json
  {
    "performedBy": "Divyansh Sharma",
    "type": "note"
  }
  ```
* **Response `200 OK`:**
  ```json
  {
    "message": "Item successfully restored to inventory"
  }
  ```

#### `DELETE /api/recycle-bin/{itemId}`
Permanently deletes a specific stock item or handover note immediately from the database.

* **URL Parameter:** `itemId` (*string, required*)
* **Query Parameters:**
  * `performedBy` (*string, optional*): Operator identity.
  * `type` (*string, optional*): `item` or `note`. Auto-detected if ID starts with `note-`.
* **Response `204 No Content`**

---

### 2.7 Tamper-Evident Audit Log (`/api/audit`)

Stores an append-only event trace of all operational movements, note edits, item deletions/restorations, and handover posts.

#### `GET /api/audit`
Queries the module audit ledger with filtering and pagination.

* **Query Parameters:**
  * `action` (*string, optional*): Filter by action code (e.g. `STOCK_RESTOCK`, `TRANSACTION_NOTE_EDITED`, `STOCK_RECYCLED`, `HANDOVER_NOTE_POSTED`).
  * `entityType` (*string, optional*): Filter by entity (`STOCK_ITEM`, `TRANSACTION`, `ASSET`, `HANDOVER_NOTE`, `SYSTEM`).
  * `search` (*string, optional*): Case-insensitive search across entity name, details, or actor.
  * `limit` (*integer, optional, default: 100*): Maximum entries to return.
* **Response `200 OK`:**
  ```json
  [
    {
      "id": "aud-1729600000",
      "action": "TRANSACTION_NOTE_EDITED",
      "entityType": "TRANSACTION",
      "entityId": "txn-001",
      "entityName": "Portland Pozzolana Cement",
      "performedBy": "Anvit Agarwal",
      "details": "Note updated from 'PO-09' to 'PO-09 verified by site supervisor'",
      "createdAt": "2026-10-22T14:30:00.000Z"
    }
  ]
  ```

#### `POST /api/audit`
Records a custom operational event in the audit trail.

* **Request Body:**
  ```json
  {
    "action": "STOCK_AUDIT_VERIFIED",
    "entityType": "STOCK_ITEM",
    "entityId": "item-001",
    "entityName": "Portland Cement (50kg)",
    "performedBy": "Audit Committee",
    "details": "Physical cycle count completed and verified against ledger"
  }
  ```
* **Response `201 Created`**

---

### 2.8 Institutional Handover Notes Log (`/api/notes`)

Provides a chat/bulletin-style institutional knowledge board for staff transitions, vendor contacts, urgent notices, and recurring equipment advice.

#### `GET /api/notes`
Fetches the handover notice feed, sorted with pinned notes first (`isPinned DESC, createdAt DESC`).

* **Query Parameters:**
  * `category` (*string, optional*): Filter by `HANDOVER`, `URGENT`, `FACILITY_TIP`, `PROCUREMENT`, or `GENERAL`.
  * `search` (*string, optional*): Keyword search.
* **Response `200 OK`:**
  ```json
  [
    {
      "id": "note-001",
      "authorName": "Prof. Sushobhan Sen",
      "authorId": "usr-sushobhan",
      "title": "IMS Module Handover & Operational Policy",
      "content": "All authenticated staff have full operational rights. Maintain detailed transaction notes...",
      "category": "HANDOVER",
      "isPinned": true,
      "createdAt": "2026-10-16T10:00:00.000Z",
      "updatedAt": "2026-10-16T10:00:00.000Z"
    }
  ]
  ```

#### `POST /api/notes`
Posts a new handover note or institutional tip.

* **Request Body:**
  ```json
  {
    "authorName": "Eshaan Jaiswal",
    "authorId": "usr-eshaan",
    "title": "Substation 3 Spare Wire Protocol",
    "content": "Only FR cabling may be routed through high-voltage utility trenches.",
    "category": "URGENT",
    "isPinned": false
  }
  ```
* **Response `201 Created`**

#### `PATCH /api/notes/{noteId}`
Edits an existing note's content or toggles sticky pin status.

* **URL Parameter:** `noteId` (*string, required*)
* **Request Body:**
  ```json
  {
    "content": "Updated notice instructions...",
    "isPinned": true,
    "performedBy": "Eshaan Jaiswal"
  }
  ```
* **Response `200 OK`**

#### `DELETE /api/notes/{noteId}`
Soft-deletes a note and moves it into the 30-Day Recycle Bin (`deleted_at = NOW()`), safely quarantining it for 30 calendar days before automated purge.

* **URL Parameter:** `noteId` (*string, required*)
* **Query Parameters:**
  * `performedBy` (*string, optional*): Operator identity.
* **Response `204 No Content`**

---

### 2.9 Durable Asset Registry (`/api/assets`)

Assets are durable, individually identifiable equipment such as lawn mowers, water pumps, and generators. They are separate from consumable stock items and do not use bulk stock quantities, low-stock thresholds, or consumable stock transactions.

#### `GET /api/assets`
Returns durable assets. Supports optional filtering by module and lifecycle status.

* **Query Parameters:**
  * `moduleId` (*string, optional*): Restrict results to a module.
  * `status` (*string, optional*): Filter by `ACTIVE`, `IN_REPAIR`, `RETIRED`, or `LOST`.

* **Response `200 OK`:** An array of asset objects.

#### `POST /api/assets`
Registers a durable asset.

* **Request Body:**
  ```json
  {
    "name": "Honda Lawn Mower",
    "assetTag": "LAND-MOW-001",
    "serialNumber": "HRX217-2026-001",
    "moduleId": "mod-landscaping",
    "status": "ACTIVE",
    "purchaseDate": "2026-01-15",
    "purchaseCost": 85000.00
  }
  ```
* **Validation Rules:**
  * `name`, `assetTag`, `serialNumber`, and `moduleId` are required non-empty strings.
  * `assetTag` and `serialNumber` must be unique.
  * `status`, when supplied, must be `ACTIVE`, `IN_REPAIR`, `RETIRED`, or `LOST`; the default is `ACTIVE`.
  * `purchaseDate` must be an ISO 8601 calendar date when supplied.
  * `purchaseCost` must be a finite non-negative number when supplied.
  * Assets do not accept `currentStock`, `minThreshold`, or `reorderQty`.

* **Response `201 Created`:** Returns the created asset object.

#### `GET /api/assets/{assetId}`
Returns one asset by ID.

* **Response `200 OK`:** Returns the asset object.
* **Response `404 Not Found`:** Uses the standard error envelope with code `ASSET_NOT_FOUND`.

#### `PATCH /api/assets/{assetId}`
Updates the lifecycle status of an asset. Asset identity and purchase fields are immutable after creation in the initial API version.

* **Request Body:**
  ```json
  {
    "status": "RETIRED"
  }
  ```
* **Validation Rules:**
  * Only `status` is mutable in the initial version.
  * Deletion is not supported; assets remain stored for audit history.
  * Invalid lifecycle transitions return `422 Unprocessable Entity`.
* **Response `200 OK`:** Returns the full updated asset object.

---

### 2.10 Asset Maintenance (`/api/assets/{assetId}/maintenance`)

Maintenance is recorded manually. The Stock Registry does not calculate the next maintenance date from an interval. When maintenance is completed, the caller may provide the next date explicitly.

Completed maintenance history and future maintenance schedules are separate persistence concerns. Completed history is append-only; the future schedule may be rescheduled or cancelled without rewriting historical records. The API may return both views together for convenience.

#### `GET /api/assets/{assetId}/maintenance`
Returns maintenance history and the current next scheduled date.

* **Response `200 OK`:**
  ```json
  {
    "assetId": "asset-001",
    "nextMaintenanceDate": "2027-04-12",
    "history": [
      {
        "id": "maint-001",
        "assetId": "asset-001",
        "completedAt": "2026-10-12",
        "notes": "Engine oil and blades serviced",
        "nextMaintenanceDate": "2027-04-12",
        "status": "COMPLETED",
        "createdBy": "usr-maintenance-01",
        "createdAt": "2026-10-12T10:30:00.000Z"
      }
    ]
  }
  ```
  If no future date is scheduled, `nextMaintenanceDate` is `null`.

#### `POST /api/assets/{assetId}/maintenance`
Records completed maintenance and optionally schedules the next maintenance date.

* **Request Body:**
  ```json
  {
    "completedAt": "2026-10-12",
    "notes": "Engine oil and blades serviced",
    "nextMaintenanceDate": "2027-04-12"
  }
  ```
* **Validation Rules:**
  * `completedAt` is a required ISO 8601 calendar date.
  * `notes` is optional text.
  * `nextMaintenanceDate` is optional; when present it is a manually selected ISO 8601 calendar date.
  * `createdBy` is obtained from the trusted SuperApp identity context and is not accepted in the request body.
  * Completed maintenance history is append-only.
* **Response `201 Created`:** Returns the completed maintenance record.

#### `PATCH /api/maintenance/{maintenanceId}`
Updates or cancels a future maintenance schedule associated with a maintenance record. It does not rewrite completed historical work.

* **Request Body:** One or more supported fields:
  ```json
  {
    "nextMaintenanceDate": "2027-05-01",
    "status": "CANCELLED"
  }
  ```
* **Validation Rules:**
  * A future schedule may be rescheduled or cancelled.
  * Completed maintenance details cannot be changed through this endpoint.
  * Supported statuses are `COMPLETED`, `SCHEDULED`, and `CANCELLED`.
* **Response `200 OK`:** Returns the updated maintenance record.

---

## 3. External Service Dependencies

### 3.1 Central Campus Calendar Service

When stock drops below threshold or an asset is due for periodic maintenance, the Stock Registry may request event creation from the Central Campus Calendar Service.

The Calendar Service contract is the source of truth for the target endpoint, authentication method, request and response schemas, supported recurrence values, event identifiers, retry behavior, and idempotency rules. Those details are intentionally not duplicated in this document because they are owned and versioned by the SuperApp or Central Calendar team.

The Stock Registry integration must:

* Use the currently approved version of the Calendar Service contract.
* When a maintenance record contains `nextMaintenanceDate`, request a calendar event through the approved Calendar Service integration. The caller does not call the Calendar Service directly.
* Translate low-stock and maintenance events into that contract's request format.
* Persist any local scheduling state and returned central event identifier required by the integration.
* Define local behavior for timeouts, non-success responses, and unavailable calendar service in the implementation plan.

**Integration status:** Pending confirmation of the authoritative SuperApp Calendar Service contract.

---

## 4. Contract Sign-Off & Verification Checklist

- [x] Consumable vs. Asset models separated in accordance with POC feedback.
- [x] Negative inventory protection enforced with HTTP 422 standard.
- [x] Module RBAC and local permission gating stripped per PI/POC instruction (October 16, 2026).
- [x] Mutable transaction notes contract implemented (`PATCH /api/transactions/{transactionId}`).
- [x] 30-Day Recycle Bin soft-delete and purge lifecycle contract implemented (`/api/recycle-bin`).
- [x] Tamper-evident Audit Log contract specified and implemented (`/api/audit`).
- [x] Institutional Handover Notes Log contract specified and implemented (`/api/notes`).
- [ ] SuperApp authentication and gateway entry boundary confirmed against the authoritative security contract.
- [ ] Central Calendar Service integration aligned with its authoritative outbound contract.
- [x] Verified build compatibility against Next.js 14 App Router and MySQL 8.0 schema.
