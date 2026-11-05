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
2. **Identity for Audit & Attribution:** Upstream user identity (`x-user-id` header or gateway identity context) is consumed exclusively for tamper-evident activity attribution in the Audit Log and authorship attribution on item notes. Requests are never rejected with `403 Forbidden` for insufficient module roles. The single identity check is that a note's text can only be edited by its author.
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
Edits an existing ledger entry's quantity, work order / PO reference, and/or notes.

* **URL Parameter:** `transactionId` (*string, required*)
* **Request Body** (at least one field):
  ```json
  {
    "quantity": 45,
    "referenceId": "PO-2026-0891",
    "notes": "Updated remark: Dispatched to Block 4 walkway repairs under Contractor Sharma",
    "performedBy": "Anvit Agarwal"
  }
  ```
* **Validation & Rules:**
  * `quantity` must be an integer; `> 0` for `RESTOCK` / `ISSUE` / `SCRAP`, `>= 0` for `ADJUST` (absolute count).
  * A quantity change replays every later entry for the item, recomputing `balanceBefore` / `balanceAfter`, and moves the item's `currentStock` by the net change. Later `ADJUST` entries absorb the change, because they set an absolute count.
  * `422 Unprocessable Entity` if any later `ISSUE` / `SCRAP` would go negative; nothing is changed.
  * `409 Conflict` if the entry or its item is in the Recycle Bin.
  * Audit: `TRANSACTION_UPDATED` (with old -> new values and stock impact), or `TRANSACTION_NOTE_EDITED` for a notes-only edit.
* **Response `200 OK`:** the updated `StockTransaction`.

#### `DELETE /api/transactions/{transactionId}`
Moves a ledger entry to the 30-Day Recycle Bin, reversing its effect on stock on hand and replaying later entries.

* **Query Parameters:** `performedBy` (*string, optional*)
* **Rules:** `422` if a later `ISSUE` / `SCRAP` depends on the entry; `409` if it is already binned. Audit: `TRANSACTION_RECYCLED`.
* **Response `200 OK`:**
  ```json
  {
    "message": "Ledger entry moved to Recycle Bin. It will be permanently removed after 30 days.",
    "id": "txn-003",
    "currentStock": 15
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
> In accordance with guidance from Prof. Sushobhan Sen, the local RBAC system, department-level permission hierarchies, and `/api/permissions` endpoints were completely removed. All authenticated operators arriving at the module have equal, unrestricted write/edit/delete authority. User identity headers (`x-user-id`) are retained solely for operator attribution in the tamper-evident Audit Log and author attribution on item notes.

---

### 2.6 30-Day Recycle Bin (`/api/recycle-bin`)

#### `GET /api/recycle-bin`
Retrieves quarantined stock items, ledger entries, or item notes currently soft-deleted in the Recycle Bin. Automatically purges records older than 30 calendar days.

* **Query Parameters:**
  * `type` (*string, optional, default: "items"*): `items` (stock items), `transactions` (ledger entries), `notes` (item notes), `events` (custom calendar events), or `all` (`{ items, transactions, notes, events }`).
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
* **Response `200 OK` (when `type=transactions`):**
  ```json
  [
    {
      "id": "txn-003",
      "itemId": "item-paint-white",
      "itemName": "Exterior Weathercoat Paint White 20L",
      "unit": "Buckets",
      "itemDeleted": false,
      "type": "ISSUE",
      "quantity": 7,
      "performedBy": "Anvit Agarwal",
      "deletedAt": "2026-10-18T10:00:00.000Z",
      "daysRemaining": 26
    }
  ]
  ```
* **Response `200 OK` (when `type=notes`):**
  ```json
  [
    {
      "id": "note-004",
      "entityType": "STOCK_ITEM",
      "entityId": "item-paint-white",
      "entityName": "Exterior Weathercoat Paint White 20L",
      "authorName": "Anvit Agarwal",
      "content": "Stock up by June before the monsoon...",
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
  * `type` (*string, optional, default: "items"*): `items`, `transactions`, `notes`, `events`, or `all`.
* **Response `200 OK`:**
  ```json
  {
    "message": "Recycle bin emptied",
    "count": 3
  }
  ```

#### `POST /api/recycle-bin/{itemId}`
Restores a quarantined stock item, ledger entry, or item note back to active use (`deleted_at = NULL`). Restoring a ledger entry re-applies it to the item's balance chain.

* **URL Parameter:** `itemId` (*string, required*): The ID of the stock item, ledger entry, or note.
* **Query Parameters:**
  * `type` (*string, optional*): `item`, `transaction`, `note`, or `event`. Inferred from a `txn-` / `note-` / `cal-evt-` id prefix when omitted.
* **Request Body:**
  ```json
  {
    "performedBy": "Divyansh Sharma",
    "type": "transaction"
  }
  ```
* **Errors (ledger entries):** `422` if a later `ISSUE` / `SCRAP` would go negative; `409` if the parent stock item is itself in the Recycle Bin (restore the item first).
* **Response `200 OK`:**
  ```json
  {
    "message": "Ledger entry restored",
    "currentStock": 22
  }
  ```

#### `DELETE /api/recycle-bin/{itemId}`
Permanently deletes a specific stock item, ledger entry, or item note immediately. Permanently deleting a stock item also removes its ledger entries and notes. Ledger entries must already be in the Recycle Bin (`409` otherwise).

* **URL Parameter:** `itemId` (*string, required*)
* **Query Parameters:**
  * `performedBy` (*string, optional*): Operator identity.
  * `type` (*string, optional*): `item`, `transaction`, `note`, or `event`.
* **Response `204 No Content`**

---

### 2.7 Tamper-Evident Audit Log (`/api/audit`)

Stores an append-only event trace of stock movements, ledger edits, item notes, deletions/restorations, and calendar activity.

#### `GET /api/audit`
Queries the module audit ledger with filtering and pagination.

* **Query Parameters:**
  * `action` (*string, optional*): Filter by action code (e.g. `STOCK_RESTOCK`, `TRANSACTION_UPDATED`, `TRANSACTION_RECYCLED`, `ITEM_NOTE_POSTED`, `CALENDAR_EVENT_COMPLETED`).
  * `entityType` (*string, optional*): Filter by entity (`STOCK_ITEM`, `TRANSACTION`, `ASSET`, `NOTE`, `CALENDAR_EVENT`, `SYSTEM`; historical entries may use `HANDOVER_NOTE`).
  * `entityId` (*string, optional*): Only entries about one entity (used for an asset's activity ledger).
  * `search` (*string, optional*): Case-insensitive search across entity name/id, details, actor, or action code.
  * `user` (*string, optional*): Actor display name or user id. Matches entries recorded under either form (e.g. `Divyansh Sharma` also matches `usr-divyansh`).
  * `from` (*ISO 8601 date-time, optional*): Only entries at or after this instant.
  * `to` (*ISO 8601 date-time, optional*): Only entries at or before this instant. `400` if earlier than `from`.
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

#### `GET /api/audit/actors`
Returns the distinct people who appear in the audit log as sorted display names (known user ids are mapped to names), for the user filter.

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

### 2.8 Item Notes (`/api/notes`)

Discussion threads attached to a single consumable (`STOCK_ITEM`) or durable asset (`ASSET`), e.g. "Why was this restocked?" followed by the answer. Notes can be pinned to the top of the thread. This replaces the retired global Handover Notes board; historical `handover_notes` rows are left in the database but are no longer read.

#### `GET /api/notes?entityType={STOCK_ITEM|ASSET}&entityId={id}`
Returns the active thread for one entity, oldest first.

* **Response `200 OK`:**
  ```json
  [
    {
      "id": "note-002",
      "entityType": "STOCK_ITEM",
      "entityId": "item-cement",
      "authorId": "usr-anvit",
      "authorName": "Anvit Agarwal",
      "content": "Why was this restocked by 50 bags in September?",
      "isPinned": false,
      "createdAt": "2026-10-18T04:35:00.000Z",
      "updatedAt": "2026-10-18T04:35:00.000Z"
    }
  ]
  ```

#### `GET /api/notes/counts?entityType={STOCK_ITEM|ASSET}`
Returns `{ "<entityId>": <activeNoteCount> }` for inventory table indicators.

#### `POST /api/notes`
Posts a note. The author is the acting user (`x-user-id` header or `sr-acting-user` cookie). `404` if the consumable or asset does not exist. Audit: `ITEM_NOTE_POSTED`.

* **Request Body:**
  ```json
  {
    "entityType": "STOCK_ITEM",
    "entityId": "item-cement",
    "content": "The Academic Complex renovation needed ~45 bags the following week."
  }
  ```
* **Response `201 Created`:** the created note.

#### `PATCH /api/notes/{noteId}`
Edits a note's text (author only, otherwise `403`) and/or pins / unpins it (anyone). Audit: `ITEM_NOTE_EDITED`, `ITEM_NOTE_PINNED`, `ITEM_NOTE_UNPINNED`.

* **Request Body:**
  ```json
  {
    "content": "Updated note text...",
    "isPinned": true
  }
  ```
* **Response `200 OK`:** the updated note. `404` if the note is missing or in the Recycle Bin.

#### `DELETE /api/notes/{noteId}`
Soft-deletes a note into the 30-Day Recycle Bin. Audit: `ITEM_NOTE_RECYCLED`.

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
  * Invalid lifecycle transitions return `422 Unprocessable Entity`.
* **Response `200 OK`:** Returns the full updated asset object.

#### `DELETE /api/assets/{assetId}`
Deletes an asset and permanently purges all associated entity notes.

* **URL Parameter:** `assetId` (*string, required*)
* **Query Parameters:**
  * `performedBy` (*string, optional*): Operator name.
* **Constraints:**
  * If the asset has recorded maintenance history, deletion is blocked by the database foreign key constraint (`ON DELETE RESTRICT`) to protect historical audit integrity.
* **Response `200 OK`:**
  ```json
  {
    "message": "Asset deleted",
    "id": "asset-001"
  }
  ```
* **Response `404 Not Found`**
* **Response `500 Database Error`:** When foreign key constraint fails due to existing maintenance records.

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

#### `PUT /api/assets/{assetId}/schedule`
Schedules the asset's next service, or reschedules the active one in place (at most one scheduled service per asset; enforced by migration 004). Body: `{ "nextMaintenanceDate": "YYYY-MM-DD" }`. The service appears on the calendar. Audit: `ASSET_SERVICE_SCHEDULED` / `ASSET_SERVICE_RESCHEDULED`.

#### `DELETE /api/assets/{assetId}/schedule`
Cancels the scheduled service (`404` if none). Audit: `ASSET_SERVICE_CANCELLED`.

#### `GET /api/maintenance?from=YYYY-MM-DD&to=YYYY-MM-DD`
Completed maintenance records across all assets (newest first, max 500), with `assetName` and `departmentName`. Used by the calendar to show completed service events.

---

### 2.11 Calendar Events (`/api/calendar`)

Custom events are managed locally and mirrored to the SuperApp Global Calendar (API v1) whenever configured (`SUPERAPP_CALENDAR_BASE_URL`, `SUPERAPP_MODULE_KEY`, `SUPERAPP_MODULE_TOKEN`). If the SuperApp service rejects an update or is unreachable, the write operation is aborted and returns `502`/`504` with the upstream `requestId`, guaranteeing zero drift between local and central stores.

#### `GET /api/calendar`
Lists custom events created from this module, ordered by `targetDate`.

#### `GET /api/calendar/campus`
Server-side proxy fetching read-only events from other modules on the SuperApp Global Calendar.

* **Query Parameters:**
  * `from` (*string, optional*): Inclusive start date (`YYYY-MM-DD`).
  * `to` (*string, optional*): Inclusive end date (`YYYY-MM-DD`).
* **Behavior:**
  * Deduplicates and filters out mirrored events owned by this module.
  * Always returns `200 OK` with `{ "configured": false, "events": [] }` when unconfigured or failing, allowing the calendar UI to degrade gracefully.
* **Response `200 OK`:**
  ```json
  {
    "configured": true,
    "events": [
      {
        "centralId": "central-evt-101",
        "title": "Campus Electrical Substation Maintenance",
        "date": "2026-11-15",
        "startTime": "09:00",
        "endTime": "13:00",
        "allDay": false,
        "location": "Substation 3",
        "description": "Annual transformer test",
        "sourceModule": "electrical"
      }
    ]
  }
  ```

#### `POST /api/calendar`
Creates an event. `title` and `targetDate` (`YYYY-MM-DD`) are required; `recurrence` is one of `NONE`, `DAILY`, `WEEKLY`, `MONTHLY`, `QUARTERLY`. Mirrored to the SuperApp Global Calendar as an all-day event in `Asia/Kolkata` (`+05:30`). Audit: `CALENDAR_EVENT_CREATED`.

#### `PATCH /api/calendar/{eventId}`
Edits a custom event and/or marks it completed or reopens it. Body (at least one): `{ "title"?, "targetDate"?, "recurrence"?, "status"?: "COMPLETED" | "SCHEDULED", "performedBy"? }`. Changes are synced upstream to SuperApp before updating local state. Audit: `CALENDAR_EVENT_UPDATED`, `CALENDAR_EVENT_COMPLETED` / `CALENDAR_EVENT_REOPENED`.

#### `DELETE /api/calendar/{eventId}`
Moves a custom event to the 30-Day Recycle Bin and cancels the central copy in SuperApp. Restore via `POST /api/recycle-bin/{eventId}?type=event` republishes a fresh central event. Audit: `CALENDAR_EVENT_RECYCLED`.

Scheduled asset services shown on the calendar are rescheduled or cancelled through `PUT` / `DELETE /api/assets/{assetId}/schedule`.

Other calendar events are completed through their source record, so completion is reflected everywhere and audited:
* **Asset maintenance:** `POST /api/assets/{assetId}/maintenance` (optionally with a `nextMaintenanceDate` to reschedule).
* **Stock replenishment:** `POST /api/stock/{itemId}/transactions` with `type: "RESTOCK"`; the reminder clears once the item is above its threshold.

---

## 3. External Service Dependencies

### 3.1 Central Campus Calendar Service (SuperApp Global Calendar API v1)

The Stock Registry integrates with the central SuperApp Global Calendar via REST API v1.

**Authentication & Security:**
* Authenticated server-side using `X-Module-Key` and `X-Module-Token`. Client browsers never receive these credentials.
* Requests do not send ownership or module identification fields in bodies; ownership is inferred from authentication headers.
* Descriptions sent upstream contain only non-confidential operational summaries.

**Timestamps & Timezones:**
* All events use `Asia/Kolkata` (`+05:30`) fixed offsets with full ISO 8601 formatting (`YYYY-MM-DDTHH:mm:ss+05:30`).
* Custom tasks span full IST calendar days (`startAt` at 00:00:00, `endAt` at 00:00:00 next day, `allDay: true`).

**Lifecycle & Error Resilience:**
* Two-phase sync: Upstream SuperApp calls happen before local state mutation. If SuperApp fails, the API aborts with `502 Bad Gateway` or `504 Gateway Timeout` and relays the upstream `requestId`.
* Recycle Bin lifecycle: Moving an event to the Recycle Bin issues `DELETE /api/v1/calendar/events/{id}` (SuperApp soft-delete). Restoring the event from the Recycle Bin publishes a new central event.
* Fallback: If `SUPERAPP_CALENDAR_BASE_URL` is omitted, all integration endpoints fall back to local-only mode, enabling zero-config offline runs and unit testing.

**Integration status:** Integrated and covered by automated test suite (`testing/unit/superapp-calendar.test.ts`).

---

## 4. Contract Sign-Off & Verification Checklist

- [x] Consumable vs. Asset models separated in accordance with POC feedback.
- [x] Negative inventory protection enforced with HTTP 422 standard.
- [x] Module RBAC and local permission gating stripped per PI/POC instruction (October 16, 2026).
- [x] Editable and deletable ledger entries with balance-chain replay (`PATCH` / `DELETE /api/transactions/{transactionId}`).
- [x] 30-Day Recycle Bin soft-delete and purge lifecycle contract implemented (`/api/recycle-bin`).
- [x] Tamper-evident Audit Log contract specified and implemented (`/api/audit`).
- [x] Per-item notes with pinning, replacing the global Handover Notes Log (`/api/notes`).
- [x] Audit Log date-time range and user filters (`/api/audit?from=&to=&user=`).
- [x] Calendar events can be marked complete (`PATCH /api/calendar/{eventId}`).
- [ ] SuperApp authentication and gateway entry boundary confirmed against the authoritative security contract.
- [ ] Central Calendar Service integration aligned with its authoritative outbound contract.
- [x] Verified build compatibility against Next.js 14 App Router and MySQL 8.0 schema.
