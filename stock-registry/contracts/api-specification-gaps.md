# API Specification Gaps and Completion Plan

**Related contract:** [api-specification.md](./api-specification.md)
**Reviewed:** 2026-10-06
**Scope:** Comparison of the documented API contract with the current implementation.
**Status:** Updated after database-backed transaction, alert, module, and permission migrations.

## Executive Summary

The specification should remain the target contract. The stock catalog, transactions, alerts, modules, and permissions now use MySQL. Remaining work is concentrated in external SuperApp integrations, asset modeling, authorization policy enforcement, error consistency, testing, and delivery hardening.

## Confirmed Discrepancies

### 1. SuperApp authentication and authorization contract is external

The SuperApp owns the authentication mechanism and the format of the identity and authorization context supplied to this module. The Stock Registry must not invent header names, token formats, or claims before the authoritative SuperApp security contract is provided.

The local implementation still needs an integration adapter and must apply the agreed authorization decision to Stock Registry resources. Permission mutation also currently uses a hard-coded `grantedBy` value and does not verify the caller's authority.

**Required work:**

- Obtain the authoritative SuperApp security contract.
- Implement the agreed identity and authorization adapter.
- Reject missing or invalid identity according to the agreed integration status.
- Enforce `VIEW`, `EDIT`, and `ASSIGN` according to the approved ownership model.
- Implement parent-module privilege cascading.
- Ensure `performedBy` and `grantedBy` come from the authenticated identity rather than an untrusted request body or hard-coded value.

### 2. Transaction types and fields do not match [COMPLETED]

The contract supports `RESTOCK`, `ISSUE`, `ADJUST`, and `SCRAP`. The TypeScript transaction model, validator, route, and database schema now support all four types.

The contract and database schema include:

- `balanceBefore`
- `balanceAfter`
- `referenceId`
- `notes`
- `ADJUST`
- `SCRAP`

The implementation now returns `balanceBefore`, `balanceAfter`, `referenceId`, and `notes`. `ADJUST` treats `quantity` as the absolute stock count, including zero; `ISSUE` and `SCRAP` decrement stock; and `RESTOCK` increments stock.

**Required work:**

- Add endpoint-level and concurrency tests.
- Confirm whether `performedBy` must come exclusively from the authenticated gateway identity.

### 3. Transaction persistence and concurrency are not implemented [COMPLETED IN IMPLEMENTATION]

The transaction routes now use MySQL. Stock mutation and ledger insertion run in one transaction, and the stock row is locked with `SELECT ... FOR UPDATE`.

**Required work:**

- Decide whether transaction history is paginated instead of always returning the complete history.
- Add automated integration and concurrent-mutation tests.

### 4. `POST /api/stock` response and validation are incomplete [COMPLETED IN IMPLEMENTATION]

The route now validates documented string and numeric fields, preserves explicit zero values, and returns the complete created item with `201 Created`.

**Required work:**

- Define and implement duplicate SKU behavior in the contract, including its status code.
- Add endpoint-level tests against a test database.

### 5. `PATCH /api/stock/{itemId}` request and response do not match [COMPLETED IN IMPLEMENTATION]

The route now accepts documented camelCase fields, maps them to database columns internally, validates supplied values, handles missing items and duplicate SKUs, and returns the complete updated item.

**Required work:**

- Add endpoint-level tests against a test database.

### 6. Central calendar contract is externally owned

The Central Calendar Service owns the endpoint, authentication, request and response schemas, recurrence values, and event identifier rules. The Stock Registry should reference that authoritative contract rather than define a separate payload locally. The current `/api/calendar` route creates a local mock event and does not call the central calendar service.

**Required work:**

- Obtain the authoritative Central Calendar Service contract.
- Configure the integration using the endpoint and authentication mechanism specified there.
- Send the approved request format and map the approved response.
- Trigger event creation from the appropriate low-stock or maintenance workflow.
- Handle timeouts, non-2xx responses, retries, and duplicate event IDs.
- Define behavior when the central calendar is unavailable.
- Persist the local event and central event identifier consistently.

### 7. Error envelopes are inconsistent

The specification says all errors use:

```json
{
  "error": "Human-readable explanation",
  "code": "ERROR_CODE_IDENTIFIER",
  "details": null
}
```

The current handlers generally return only an `error` property. Error codes, details, and endpoint-wide consistency are missing.

**Required work:**

- Define a shared error response type and helper.
- Add stable error codes for validation, authentication, authorization, not found, conflict, business rule, and server errors.
- Ensure every API route uses the same envelope.
- Document exceptions such as `204 No Content` responses.

### 8. Data sources are inconsistent across endpoints [MOSTLY COMPLETED]

The stock catalog, alerts, transactions, modules, and permissions now use MySQL. The calendar route still creates a mock local event, pending the authoritative Central Calendar Service contract.

**Required work:**

- Persist calendar task data and central event IDs.
- Remove or clearly isolate mock data from production route paths.
- Add cross-endpoint integration tests proving that persisted changes are visible to related reads.

### 9. Module creation is not persistent or fully validated [PARTIALLY COMPLETED]

`POST /api/modules` now persists modules, validates `parentId`, and returns the created database record. Authorization and uniqueness policy remain undecided.

**Required work:**

- Confirm whether module creation authorization is delegated to SuperApp.
- Decide whether `area_code` must be unique and define its canonical format.
- Prevent invalid hierarchy relationships if module moves or updates are added later.

### 10. Permission mutation is not persistent or fully authorized [PARTIALLY COMPLETED]

Permission `GET`, `GRANT`, and `REVOKE` operations now use `user_permissions`, and mutations are visible to subsequent reads. Caller authorization and inherited-permission evaluation remain pending the agreed SuperApp ownership model.

**Required work:**

- Verify the caller's `ASSIGN` scope according to the agreed SuperApp authorization model.
- Enforce privilege hierarchy limits.
- Implement ancestor/subtree evaluation consistently.
- Define whether `GET` returns explicit grants only or effective inherited permissions.
- Invalidate any permission cache after changes.

### 11. Asset and consumable models are not separated [NEW]

The current `stock_items` table models bulk quantities and reorder thresholds, which is appropriate for consumables such as cement and handwash. It does not model serialised durable assets such as lawn mowers and water pumps, which require asset tags, serial numbers, and maintenance schedules rather than stock movements.

**Required work:**

- Treat `stock_items` as consumables only.
- Design separate `assets` and `asset_maintenance_schedules` tables.
- Add asset and maintenance API contracts when this scope is approved.
- Connect maintenance reminders to the externally owned Calendar Service contract.
- Update the contract sign-off checklist so consumable and asset models are not claimed to be separated prematurely.

### 12. Contract examples and implementation fixtures differ

Some example names and SKUs in the specification differ from the current mock data. This is not necessarily a functional defect, but examples should be identified as illustrative or aligned with seed data to avoid misleading tests and consumers.

**Required work:**

- Decide whether examples are normative fixtures.
- Align `seeds.sql`, mock data, tests, and contract examples where examples are intended to be executable.

## Remaining Completion Work

After the implementation gaps above are addressed, the project still needs the following delivery work:

- Add endpoint-level contract tests for success, validation, authorization, not-found, conflict, and business-rule responses.
- Add concurrency tests for simultaneous stock mutations.
- Add integration tests against MySQL and the central calendar service, using test doubles where necessary.
- Add structured logging and request correlation IDs.
- Add database and outbound-service failure handling.
- Add rate limiting and request/input size limits where required by deployment policy.
- Add health and readiness checks.
- Document environment variables, migrations, seed data, and deployment prerequisites.
- Add or generate an OpenAPI representation of the contract.
- Update frontend API consumers to use the finalized response shapes.
- Add CI checks for linting, typechecking, tests, and production builds.

## Decisions Still Required

The following points should be settled before implementation is considered final:

- Whether `area_code` is unique and what canonical area-code format is required.
- Whether request-body `performedBy` is removed entirely in favor of gateway identity.
- Whether `SCRAP` requires a reason or other mandatory metadata.
- Whether transaction history is complete or paginated, and the maximum page size.
- Idempotency requirements for transaction requests.
- Idempotency and retry behavior for calendar events.
- Whether SuperApp supplies only identity or also the authorization decision.
- Whether inherited permissions are materialized or calculated at read time.
- Whether asset and maintenance modeling is in current scope or deferred.

## Effort Estimate

These are planning estimates for one developer and assume the external authentication and calendar contracts are available.

| Scope | Estimated effort |
| --- | ---: |
| Align current routes and payloads with the contract | 30-50 hours |
| Complete contract-compliant implementation | 160-240 total hours |
| Production-ready implementation and delivery | 240-350 total hours |
| Estimated remaining work in the current repository | 45-75 hours for demo scope; 70-120 hours for full contract scope |
| Possible additional external integration uncertainty | 20-40 hours |

The largest uncertainties are the final SuperApp authentication behavior, the central calendar API, database environment availability, and the required depth of frontend and deployment work.

## Validation Note

The repository test command was not runnable in the reviewed environment because the installed Node.js version rejected `--experimental-strip-types`. The test environment should be corrected before using the suite as a completion gate.
