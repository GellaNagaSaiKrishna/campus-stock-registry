# REST API Specification & Data Contracts

**System:** Campus Infrastructure Management System (IMS)  
**Module:** Stock Registry & Low-Stock Alert Subsystem (Module 28 / Group 27)  
**Contract Version:** `1.0.0`  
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

### 1.2 Authentication & Gateway Headers
In accordance with SuperApp specifications, this module does not issue custom authentication tokens. It acts as a trusted microservice behind the SuperApp Reverse Proxy Gateway and reads pre-validated user identity headers:

| Header Name | Type | Description | Example |
| :--- | :--- | :--- | :--- |
| `x-user-id` | `string` | Unique identifier of the authenticated user | `usr-civil-sup-01` |
| `x-user-name` | `string` | Display name of the user | `Ramesh Kumar` |
| `x-user-role` | `string` | Functional role or department affiliation | `Civil Supervisor` |
| `x-user-email`| `string` | Institute email address | `ramesh@iitgn.ac.in` |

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
* `403 Forbidden`: User lacks sufficient privilege level (`VIEW`, `EDIT`, or `ASSIGN`).
* `404 Not Found`: Targeted resource (item, module, or user) does not exist.
* `422 Unprocessable Entity`: Business logic violation (e.g. attempting to issue more stock than currently available).
* `500 Internal Server Error`: Unexpected server or database exception.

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

### 2.2 Inventory Transactions & Audit Ledger (`/api/stock/{itemId}/transactions`)

#### `GET /api/stock/{itemId}/transactions`
Retrieves the complete immutable audit trail of stock movements for an item.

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

### 2.5 Role-Based Access Control (`/api/permissions`)

#### `GET /api/permissions`
Returns current user permission delegations. Supports query filtering by `userId` or `moduleId`.

#### `POST /api/permissions`
Grants or revokes a privilege for a user over a department subtree.

* **Request Body:**
  ```json
  {
    "userId": "usr-intern-02",
    "moduleId": "mod-masonry",
    "privilege": "EDIT",
    "action": "GRANT"
  }
  ```
* **Privilege Hierarchy:** `ASSIGN` (Level 3) > `EDIT` (Level 2) > `VIEW` (Level 1).
* **Cascading:** Privileges granted at a parent module automatically cascade downward to all child modules.

---

## 3. Outbound REST Contracts (Stock Registry ──► Central Services)

### 3.1 Central Campus Calendar Event Dispatch

When stock drops below threshold or an asset is due for periodic maintenance, our module dispatches an outbound event creation request to the **Central SuperApp Calendar Service**.

* **Target Endpoint:** `POST {CENTRAL_CALENDAR_API_URL}/events`
* **Headers:**
  * `Authorization`: `Bearer {CENTRAL_CALENDAR_API_KEY}`
  * `Content-Type`: `application/json`

* **Outbound JSON Schema:**
  ```json
  {
    "title": "Low Stock Replenishment: Portland Cement",
    "targetDate": "2026-10-12",
    "recurrence": "NONE",
    "created_by": "stock-registry-module",
    "event_id": "EVT-STK-CEM-1728153000",
    "metadata": {
      "itemId": "item-001",
      "moduleId": "mod-masonry",
      "severity": "WARNING",
      "currentStock": 45,
      "reorderQuantity": 50,
      "source": "stock-registry-alert"
    }
  }
  ```

* **Asset Maintenance Example (Recurring):**
  ```json
  {
    "title": "Quarterly Maintenance: Honda Lawn Mower (HRX217)",
    "targetDate": "2026-11-15",
    "recurrence": "QUARTERLY",
    "created_by": "stock-registry-module",
    "event_id": "EVT-AST-MOW-001",
    "metadata": {
      "assetId": "ast-mower-01",
      "assetTag": "LAND-MOW-001",
      "serviceIntervalDays": 90,
      "source": "asset-maintenance-schedule"
    }
  }
  ```

* **Expected SuperApp Response (`201 Created`):**
  ```json
  {
    "success": true,
    "centralEventId": "central-cal-evt-884920",
    "status": "SCHEDULED"
  }
  ```

---

## 4. Contract Sign-Off & Verification Checklist

- [x] Consumable vs. Asset models separated in accordance with POC feedback.
- [x] Negative inventory protection enforced with HTTP 422 standard.
- [x] SuperApp gateway headers (`x-user-*`) defined as the sole authentication mechanism.
- [x] Single central calendar outbound contract aligned with Central Team lead specifications (`created_by`, `event_id`).
- [x] Verified build compatibility against Next.js 14 App Router and MySQL 8.0 schema.
