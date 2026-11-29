# GAHub Multi-Location Inventory Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a GAHub Inventory module with master items, multiple locations, atomic stock movements and transfers, per-location balances, immutable history, low-stock warnings, RLS/audit protection, and backup v3 compatibility.

**Architecture:** Keep inventory as four related tables: `inventory_items`, `inventory_locations`, `inventory_stock_levels`, and `inventory_stock_transactions`. Direct table DML manages items and locations; internal `security definer` RPCs behind public `security invoker` wrappers are the only path for changing balances or writing stock transactions. The existing `WorkspaceProvider` loads all four tables and exposes mutations, while a lazy-loaded Inventory page follows the current Tasks/Legal UI patterns.

**Tech Stack:** React 19, Vite 8, TypeScript 7, Supabase JS 2.119.2, PostgreSQL/RLS/pgTAP, Vitest 5, existing Astryx provider and CSS tokens.

**Spec:** Approved in conversation on 2026-11-28; no standalone spec file. The approved scope is reproduced below.

## Approved Scope

- Master barang with code, name, category, unit, minimum stock, notes, and archive status.
- Multiple active locations.
- Stock in, stock out, adjustment with required reason, and atomic transfer between locations.
- Balance per item and location, calculated from immutable transactions.
- Item list with total stock, low-stock status, per-location detail, and transaction history.
- Active workspace members can read; `owner`, `ga_operator`, and `supervisor` can mutate.
- Items and locations with history are archived, not hard-deleted.
- Full backup becomes v3, exports inventory, and still accepts v2 backups.
- No asset-per-unit tracking, purchasing/vendor module, barcode scanning, valuation, depreciation, inventory import, or push notification for low stock in this phase.

## Global Constraints

- Modify only `C:\Users\rhaki\GAHub`; do not touch other projects.
- Use TDD: write and run a failing test before production code for every task.
- Do not apply hosted migrations or modify shared Supabase state without explicit user authorization; verify locally first.
- Never expose service-role keys or put secrets in frontend environment variables.
- Follow existing RLS helpers and role names exactly: `owner`, `ga_operator`, `supervisor`, `finance`, `read_only`.
- Stock transactions and stock levels must not be directly mutable through the Data API.
- UI copy and user-facing errors are Indonesian.
- Preserve existing backup v2 restore compatibility; new exports use v3.
- This plan owns the strict backup v3 contract. The pending document-import design now targets v4 so it cannot introduce a second incompatible v3 format.
- No git commits unless the user explicitly requests them.
- Do not add CSV/XLSX import or new parser dependencies in this phase.

## File Structure

### Create

- `src/domain/inventory.ts` — inventory form validation, totals, low-stock rules, and labels.
- `src/domain/inventory.test.ts` — pure inventory behavior tests.
- `src/app/inventoryMapping.ts` — database-row to domain-model mapping.
- `src/app/inventoryMapping.test.ts` — mapping tests, including numeric and nullable fields.
- `src/features/inventory/InventoryPage.tsx` — tabs, summaries, lists, filters, and page state.
- `src/features/inventory/InventoryForms.tsx` — item, location, movement, adjustment, and transfer dialogs.
- `src/features/inventory/InventoryItemDetail.tsx` — per-location balances and item transaction history.
- `src/features/inventory/InventoryPage.test.tsx` — server-rendered page contract tests without adding a DOM test dependency.
- `supabase/tests/inventory.test.sql` — schema, RLS, RPC, atomicity, and immutability tests.
- `supabase/tests/inventory_restore.test.sql` — inventory backup/restore integrity tests.
- One new Supabase migration for inventory schema/RPCs, generated at execution time.
- One new Supabase migration for backup v3 restore, generated at execution time.

### Modify

- `src/domain/models.ts` — inventory types, form/input/result types, and `WorkspaceData` arrays.
- `src/app/WorkspaceContext.ts` — inventory mutation interface.
- `src/app/WorkspaceProvider.tsx` — load/map inventory, expose mutations, include inventory in backup.
- `src/shared/lib/backup.ts` — v3 types, v2 normalization, validation, summary, and restore payload.
- `src/shared/lib/backup.test.ts` — v2/v3 compatibility and inventory integrity tests.
- `src/App.tsx` — Inventory navigation, lazy page, global search, and rendering.
- `src/App.css` — inventory-specific layout using existing design tokens and components.
- `docs/superpowers/specs/2026-11-28-document-import-design.md` — backup sequencing note updated to v4 to avoid a v3 contract collision.
- `docs/superpowers/plans/2026-11-28-inventory-multi-location.md` — this plan.

## Review Focus

- Decimal quantities and the exact low-stock boundary must behave consistently; pinned by `src/domain/inventory.test.ts` in Task 1.
- Cross-workspace item/location IDs and direct balance tampering must fail; pinned by `supabase/tests/inventory.test.sql` in Task 2.
- Insufficient stock and failed transfers must leave balances, transactions, and audit logs unchanged; pinned by `supabase/tests/inventory.test.sql` in Task 2.
- Duplicate item codes or location names that differ only by case must be rejected; pinned by `supabase/tests/inventory.test.sql` in Task 2.
- Backup inventory references, transfer pairs, and balance totals must be internally consistent; pinned by `backup.test.ts` in Task 3 and `inventory_restore.test.sql` in Task 4.

---

### Task 1: Inventory domain contract and stock rules

**Files:**

- Modify: `src/domain/models.ts:1-155`
- Create: `src/domain/inventory.ts`
- Test: `src/domain/inventory.test.ts`

**Interfaces:**

- Produces:
  - `InventoryMovementType = "in" | "out" | "adjustment"`
  - `InventoryItem`, `InventoryLocation`, `InventoryStockLevel`, `InventoryTransaction`
  - `InventoryItemFormValues`, `InventoryLocationFormValues`, `InventoryMovementFormValues`, `InventoryTransferFormValues`
  - `InventoryMovementInput`, `InventoryTransferInput`, `InventoryMovementResult`, `InventoryTransferResult`
  - `getTotalStock(itemId: string, levels: readonly InventoryStockLevel[]): number`
  - `getLocationQuantity(itemId: string, locationId: string, levels: readonly InventoryStockLevel[]): number`
  - `getStockStatus(item: InventoryItem, levels: readonly InventoryStockLevel[]): "Kosong" | "Menipis" | "Aman"`
  - `validateInventoryItemForm(values: InventoryItemFormValues): string | null`
  - `validateInventoryLocationForm(values: InventoryLocationFormValues): string | null`
  - `validateInventoryMovementForm(values: InventoryMovementFormValues, availableQuantity?: number): string | null`
  - `validateInventoryTransferForm(values: InventoryTransferFormValues, availableQuantity?: number): string | null`
  - `getMovementLabel(type: InventoryMovementType): string`

- [ ] **Step 1: Write failing domain tests**

Create `src/domain/inventory.test.ts` with these assertions:

- Levels `2` and `3` for one item return total `5`; missing levels return `0`.
- `getLocationQuantity` returns only the requested location quantity.
- Minimum stock `5` and total `5` returns `Menipis`; total `6` returns `Aman`; total `0` returns `Kosong`.
- An archived item returns `Aman` regardless of quantity.
- Decimal levels `0.5` plus `1.25` return `1.75`, and `0.1` plus `0.2` return exactly `0.3`.
- Item form rejects blank code/name/unit, negative minimum stock, and non-finite minimum stock.
- Location form rejects blank name.
- Movement form rejects blank item/location, non-positive quantity, future date, and adjustment without notes.
- Stock out greater than `availableQuantity` returns a specific insufficient-stock message.
- Transfer form rejects identical source/destination, non-positive quantity, and insufficient source stock.
- Movement labels are exactly `Masuk`, `Keluar`, and `Penyesuaian`.

- [ ] **Step 2: Run the test and verify RED**

Run: `npm test -- src/domain/inventory.test.ts`

Expected: FAIL because the inventory module and types do not exist.

- [ ] **Step 3: Add inventory types to `src/domain/models.ts`**

Use the interfaces listed above. Add these arrays to `WorkspaceData`:

```ts
inventoryItems: InventoryItem[];
inventoryLocations: InventoryLocation[];
inventoryStockLevels: InventoryStockLevel[];
inventoryTransactions: InventoryTransaction[];
```

`InventoryMovementInput.quantity` is positive for `in`/`out` and signed for `adjustment`. The UI form keeps a positive quantity plus `adjustmentDirection: "increase" | "decrease"`.

- [ ] **Step 4: Implement `src/domain/inventory.ts`**

Sum decimal quantities as integer thousandths (`Math.round(value * 1000)`) and divide once at the end to avoid floating-point drift. Compare low stock as `minimumStock > 0 && total <= minimumStock`. Return Indonesian validation messages and `null` when valid.

- [ ] **Step 5: Run the domain test and verify GREEN**

Run: `npm test -- src/domain/inventory.test.ts`

Expected: PASS with no warnings.

- [ ] **Step 6: Run type checking**

Run: `npm run typecheck`

Expected: PASS.

### Task 2: Inventory schema, RLS, audit, and atomic stock RPCs

**Files:**

- Create: new migration generated with `supabase migration new inventory_multi_location`
- Test: `supabase/tests/inventory.test.sql`

**Interfaces:**

- Consumes: Task 1 inventory domain types and validation rules.
- Produces tables:
  - `public.inventory_items`
  - `public.inventory_locations`
  - `public.inventory_stock_levels`
  - `public.inventory_stock_transactions`
- Produces internal implementations:
  - `gahub_internal.record_inventory_movement(p_workspace_id uuid, p_item_id uuid, p_location_id uuid, p_movement_type text, p_quantity numeric, p_reference text, p_notes text, p_occurred_at timestamptz) returns jsonb`
  - `gahub_internal.transfer_inventory_stock(p_workspace_id uuid, p_item_id uuid, p_from_location_id uuid, p_to_location_id uuid, p_quantity numeric, p_reference text, p_notes text, p_occurred_at timestamptz) returns jsonb`
- Produces public PostgREST wrappers with the same signatures:
  - `public.record_inventory_movement(...) returns jsonb`
  - `public.transfer_inventory_stock(...) returns jsonb`
- RPC result keys:
  - Movement: `transactionId`, `itemId`, `locationId`, `movementType`, `quantityDelta`, `balanceAfter`
  - Transfer: `transferId`, `itemId`, `fromLocationId`, `toLocationId`, `quantity`, `fromBalanceAfter`, `toBalanceAfter`

- [ ] **Step 1: Write failing pgTAP tests**

Create `supabase/tests/inventory.test.sql` inside a transaction and cover:

1. All four tables exist and have RLS enabled.
2. `anon` has no table privileges; `authenticated` can select all four.
3. `authenticated` cannot insert/update/delete `inventory_stock_levels` or `inventory_stock_transactions` directly.
4. Item code and location name uniqueness is case-insensitive within a workspace.
5. Composite foreign keys reject an item/location from another workspace.
6. Stock in creates one transaction, one audit row, and the expected balance.
7. Stock out greater than balance raises an error and changes no balance, transaction, or audit row.
8. Adjustment rejects zero quantity and blank notes.
9. Transfer creates exactly two transactions sharing one `transfer_id`, updates both balances, and creates one audit row.
10. Transfer rejects identical locations and insufficient source balance without partial writes.
11. Archived items/locations cannot receive new stock.
12. Public wrapper execute is granted to `authenticated` and revoked from `PUBLIC`, `anon`, and `service_role`; internal implementations are not executable by `anon`.
13. `finance`, `read_only`, and nonmember users cannot call movement/transfer RPCs or mutate items/locations.
14. RPCs reject item/location IDs from another workspace without partial writes.

- [ ] **Step 2: Run database tests and verify RED**

Run: `npm run supabase:test`

Expected: FAIL because inventory tables/functions do not exist.

- [ ] **Step 3: Generate the migration**

Run: `supabase migration new inventory_multi_location`

Use the generated filename; do not invent a timestamp.

- [ ] **Step 4: Implement tables, constraints, indexes, and RLS**

Schema decisions:

- `inventory_items`: `id`, `workspace_id`, `code`, `name`, `category` default `Umum`, `unit`, `minimum_stock numeric(18,3) default 0`, `notes`, `archived_at`, `created_by`, `created_at`, `updated_by`, `updated_at`.
- `inventory_locations`: `id`, `workspace_id`, `name`, `notes`, `archived_at`, `created_by`, `created_at`, `updated_by`, `updated_at`.
- `inventory_stock_levels`: `id`, `workspace_id`, `item_id`, `location_id`, `quantity numeric(18,3) default 0`, `updated_at`; unique `(workspace_id, item_id, location_id)`.
- `inventory_stock_transactions`: `id`, `workspace_id`, `item_id`, `location_id`, `movement_type`, `quantity_delta numeric(18,3)`, `reference`, `notes`, `occurred_at`, `transfer_id`, `created_by`, `created_at`.
- Add `(id, workspace_id)` unique constraints to items/locations and composite foreign keys from levels/transactions.
- Check nonblank trimmed code/name/unit, `quantity >= 0`, `quantity_delta <> 0`, `in > 0`, `out < 0`, and `occurred_at <= now()`.
- Add case-insensitive unique indexes for `(workspace_id, lower(btrim(code)))` and `(workspace_id, lower(btrim(name)))`.
- Add indexes for workspace/item/location lookups and transaction history.
- Select policies target `authenticated` and use `public.is_workspace_member(workspace_id)`.
- Item/location insert/update policies target `authenticated` and use `public.has_workspace_role(workspace_id, array['owner','ga_operator','supervisor'])`, actor checks, and immutable `workspace_id`.
- Revoke all table privileges from `anon`; explicitly revoke direct write privileges on levels/transactions from `authenticated` and grant only `select`. Grant `select,insert,update` on items/locations and no delete/truncate.
- Provide no delete policies for items/locations and no direct DML policies for levels/transactions.

- [ ] **Step 5: Implement atomic RPCs**

Implement privileged logic in `gahub_internal` with `security definer`, `set search_path = ''`, fully qualified object names, and explicit `auth.uid()` plus active-membership/role checks. Add public `security invoker` wrappers with the same signatures that call the internal functions. Create the schema if needed; revoke it from `PUBLIC`/`anon`, grant `usage` to `authenticated`, and keep it outside the exposed Data API schema.

Lock balance rows with `FOR UPDATE`; use `insert ... on conflict do nothing` before locking missing zero-balance rows. Reject negative resulting balances. Insert transaction and audit rows in the same function transaction. Transfer locks both locations in deterministic UUID order and inserts two opposite rows with one shared `transfer_id`. Require notes for adjustment. Return the result keys defined above.

Revoke execute on internal functions and public wrappers from `PUBLIC`, `anon`, and `service_role`; grant execute to `authenticated` only as needed for the invoker wrappers.

- [ ] **Step 6: Run database tests and verify GREEN**

Run: `npm run supabase:test`

Expected: PASS, including the existing data API/schedule tests.

- [ ] **Step 7: Run type checking and lint**

Run: `npm run typecheck && npm run lint`

Expected: PASS.

### Task 3: Backup v3 client contract with v2 normalization

**Files:**

- Modify: `src/shared/lib/backup.ts:1-882`
- Test: `src/shared/lib/backup.test.ts:34-354`

**Interfaces:**

- Consumes: existing v2 backup fixture and Task 2 inventory table shapes.
- Produces:
  - `BACKUP_FORMAT_VERSION = 3`
  - `WorkspaceBackup` as normalized/exported v3 with required inventory arrays
  - `WorkspaceBackupV2` as the legacy v2 input shape without inventory arrays
  - `WorkspaceBackupInput = WorkspaceBackupV2 | WorkspaceBackup`
  - `inventoryItems`, `inventoryLocations`, `inventoryStockLevels`, `inventoryTransactions` arrays on `WorkspaceBackup`
  - `validateWorkspaceBackup(value: unknown): WorkspaceBackup` always returns normalized v3
  - `createRestorePayload(input: WorkspaceBackupInput, workspaceId: string, restoreId: string): WorkspaceRestorePayload`
  - `summarizeWorkspaceBackup(input: WorkspaceBackupInput): WorkspaceBackupSummary` includes all four inventory counts

- [ ] **Step 1: Write failing backup tests**

Extend `backup.test.ts` with:

- Existing complete v2 fixture, typed as `WorkspaceBackupV2`, validates and normalizes to v3 with four empty inventory arrays.
- A complete v3 fixture round-trips without dropping inventory fields.
- Inventory rows from another workspace are rejected.
- Duplicate inventory IDs, duplicate item codes, and duplicate location names are rejected.
- Negative stock levels, zero deltas, invalid movement signs, and future `occurred_at` are rejected.
- Dangling item/location references are rejected.
- A transfer group must contain exactly one `in` and one `out` row for the same item, equal opposite magnitude, different locations, and one shared `transfer_id`.
- Each stock level must equal the sum of transaction deltas for that item/location.
- `createRestorePayload` preserves inventory IDs, remaps workspace IDs, and keeps v3.
- Summary counts include inventory rows.

- [ ] **Step 2: Run backup tests and verify RED**

Run: `npm test -- src/shared/lib/backup.test.ts`

Expected: FAIL because v3 and inventory validation do not exist.

- [ ] **Step 3: Implement v3 types and validation**

Add snake-case backup interfaces matching the SQL columns. Accept exact v2 or v3 envelopes. For v2, inject empty inventory arrays and return `backupVersion: 3`. For v3, require the four inventory arrays. Reuse existing UUID/date/timestamp/text/enum/array helpers and 20,000-row limits.

- [ ] **Step 4: Implement inventory reference and balance validation**

Validate workspace equality, unique IDs/codes/names, item/location references, movement signs, transfer pairing, and final balance equality at three-decimal precision. Require a stock-level row for every item/location pair that has transactions. Keep binary validation unchanged.

- [ ] **Step 5: Update restore payload and summary**

Map all inventory arrays in `createRestorePayload`; add their lengths to `WorkspaceBackupSummary` and `summarizeWorkspaceBackup`.

- [ ] **Step 6: Run backup tests and verify GREEN**

Run: `npm test -- src/shared/lib/backup.test.ts`

Expected: PASS.

### Task 4: Backup v3 SQL restore

**Files:**

- Create: new migration generated with `supabase migration new backup_v3_inventory_restore`
- Test: `supabase/tests/inventory_restore.test.sql`

**Interfaces:**

- Consumes: Task 3 normalized v3 payload shape and Task 2 inventory tables.
- Replaces `public.restore_workspace_backup(payload jsonb)`.
- Accepts payload version 2 or 3; treats missing v2 inventory arrays as empty.
- Preserves owner-only, single-active-workspace, advisory-lock, staged-storage, and transactional behavior.

- [ ] **Step 1: Write failing restore tests**

Create `supabase/tests/inventory_restore.test.sql` covering:

- Valid v3 payload restores items, locations, levels, and transactions.
- Valid v2 payload restores with empty inventory.
- Dangling item/location references are rejected.
- Duplicate item/location IDs or codes/names are rejected.
- Negative levels and balance/transaction mismatches are rejected.
- Unpaired or mismatched transfer rows are rejected.
- Failed validation deletes no existing workspace data.

- [ ] **Step 2: Run database tests and verify RED**

Run: `npm run supabase:test`

Expected: FAIL because restore does not accept inventory payloads.

- [ ] **Step 3: Generate the migration**

Run: `supabase migration new backup_v3_inventory_restore`

- [ ] **Step 4: Replace the restore function**

Extend envelope/table key validation for version 2 or 3. Add exact inventory key lists and actor-key lists. Validate references, uniqueness, transfer pairs, and balance totals before deletion. Delete inventory in order: transactions, levels, locations, items. Insert in order: items, locations, levels, transactions. Remap actor columns to `caller_id` as existing restore does. Keep existing document/task/template behavior unchanged.

- [ ] **Step 5: Run database tests and verify GREEN**

Run: `npm run supabase:test`

Expected: PASS.

### Task 5: Workspace data mapping and mutations

**Files:**

- Create: `src/app/inventoryMapping.ts`
- Test: `src/app/inventoryMapping.test.ts`
- Modify: `src/domain/models.ts:121-130`
- Modify: `src/app/WorkspaceContext.ts:15-39`
- Modify: `src/app/WorkspaceProvider.tsx:37-232,239-309,311-438,480-805`

**Interfaces:**

- Consumes: Task 1 domain types and Task 2 table/RPC signatures.
- Produces mapping functions:
  - `mapInventoryItem(row: Record<string, unknown>): InventoryItem`
  - `mapInventoryLocation(row: Record<string, unknown>): InventoryLocation`
  - `mapInventoryStockLevel(row: Record<string, unknown>): InventoryStockLevel`
  - `mapInventoryTransaction(row: Record<string, unknown>): InventoryTransaction`
- Extends `WorkspaceContextValue`:
  - `createInventoryItem(values: InventoryItemFormValues): Promise<InventoryItem>`
  - `updateInventoryItem(item: InventoryItem): Promise<void>`
  - `archiveInventoryItem(item: InventoryItem): Promise<void>`
  - `createInventoryLocation(values: InventoryLocationFormValues): Promise<InventoryLocation>`
  - `updateInventoryLocation(location: InventoryLocation): Promise<void>`
  - `archiveInventoryLocation(location: InventoryLocation): Promise<void>`
  - `recordInventoryMovement(input: InventoryMovementInput): Promise<InventoryMovementResult>`
  - `transferInventoryStock(input: InventoryTransferInput): Promise<InventoryTransferResult>`

- [ ] **Step 1: Write failing mapping tests**

Cover numeric strings/numbers, null `archived_at`, null `transfer_id`, movement type, timestamps, and unknown extra fields being ignored.

- [ ] **Step 2: Run mapping tests and verify RED**

Run: `npm test -- src/app/inventoryMapping.test.ts`

Expected: FAIL because mapping module does not exist.

- [ ] **Step 3: Implement mapping module and context types**

Add the four mapping functions and the context signatures. `InventoryTransferInput` has positive `quantity`, item/location IDs, reference, notes, and ISO `occurredAt`; `InventoryMovementInput` uses signed quantity only for adjustment.

- [ ] **Step 4: Extend `WorkspaceProvider.refresh` and backup export**

Add the four tables to `WorkspaceTable`, add `updated_at` and `occurred_at` ordering, load them in the existing `Promise.all`, map them into `WorkspaceData`, and include raw rows in `exportFullBackup`.

- [ ] **Step 5: Implement provider mutations**

Item/location create/update/archive use direct Supabase DML, `addActivity`, then one `refresh`. Movement/transfer call the RPCs and then one `refresh`; the RPC already writes audit. Convert UI dates to ISO and adjustment direction to signed `quantity`. Throw Supabase errors unchanged for the UI to display.

- [ ] **Step 6: Run mapping tests, type checking, and existing tests**

Run: `npm test -- src/app/inventoryMapping.test.ts && npm run typecheck && npm test`

Expected: PASS.

### Task 6: Inventory page, forms, detail view, and navigation

**Files:**

- Create: `src/features/inventory/InventoryPage.tsx`
- Create: `src/features/inventory/InventoryForms.tsx`
- Create: `src/features/inventory/InventoryItemDetail.tsx`
- Test: `src/features/inventory/InventoryPage.test.tsx`
- Modify: `src/App.tsx:1-45,82-97,173-186,281-285`
- Modify: `src/App.css`

**Interfaces:**

- Consumes: Task 1 stock helpers/validators and Task 5 context methods/data.
- `InventoryPage({ searchQuery, focusItemId, focusRequestId }: { searchQuery?: string; focusItemId?: string; focusRequestId?: number })`
- Reuses `useWorkspace()` and the Task 5 mutations.
- Uses Task 1 validators and stock helpers.
- Opens the item detail when `focusItemId` changes, matching the Legal/Tasks focus pattern.

- [ ] **Step 1: Write failing page contract test**

Use `renderToStaticMarkup` from `react-dom/server` with a stubbed `WorkspaceContext.Provider`. Assert that a page with one item at `5` and minimum `5` renders the item name and `Menipis`, and that empty inventory renders the Indonesian empty state. Do not add a DOM testing dependency.

- [ ] **Step 2: Run the page test and verify RED**

Run: `npm test -- src/features/inventory/InventoryPage.test.tsx`

Expected: FAIL because the page does not exist.

- [ ] **Step 3: Implement the page shell and lists**

Add tabs `Barang`, `Lokasi`, and `Transaksi`; summary cards for active item count, active location count, low-stock count, and today's transaction count. Item list shows code, name, unit, total stock, minimum, status, and detail action. Location list shows name, notes, status, and item count with stock. Transaction list shows date, item, type, location, signed quantity, reference, and notes. Add search, category filter, location filter that scopes balances/transactions, and archived filter.

- [ ] **Step 4: Implement forms and item detail**

Reuse `Modal`, `Field`, buttons, badges, and existing CSS tokens. Forms cover item create/edit/archive, location create/edit/archive, stock in, stock out, adjustment, and transfer. Item detail shows every location balance and the item's transaction history. Archive uses confirmation; no hard-delete action is shown.

- [ ] **Step 5: Wire navigation and global search**

Add `inventory` to `PageId`, navigation under `OPERASIONAL` with label `Inventaris` and `Package` icon, lazy import, page title, and render branch with `searchQuery`, `focusItemId`, and `focusRequestId`. Add inventory item code/name to global search and `EMPTY_SEARCH_DATA`; global results navigate to `inventory` and use the existing focus-target mechanism.

- [ ] **Step 6: Add scoped styles**

Extend `src/App.css` for inventory tables, balance chips, movement badges, transfer form grid, and detail layout while reusing existing responsive/panel/modal patterns.

- [ ] **Step 7: Run page test, type checking, lint, and build**

Run: `npm test -- src/features/inventory/InventoryPage.test.tsx && npm run typecheck && npm run lint && npm run build`

Expected: PASS.

### Task 7: Full verification and release readiness

**Files:**

- No production file changes expected; fix only failures found.

- [ ] **Step 1: Run the complete automated suite**

Run: `npm test && npm run supabase:test && npm run typecheck && npm run lint && npm run build`

Expected: all commands PASS with no unresolved warnings or errors.

- [ ] **Step 2: Start the local app**

Run: `npm run dev`

Expected: Vite serves the local app and the Inventory navigation item appears.

- [ ] **Step 3: Verify the golden path in a browser**

Using a local test workspace:

1. Create `Gudang` and `Kantor`.
2. Create `Kertas A4`, unit `Rim`, minimum `5`.
3. Record stock in `10` at Gudang and `3` at Kantor.
4. Open item detail and confirm balances `10` and `3`, total `13`, status `Aman`.
5. Transfer `4` from Gudang to Kantor; confirm `6` and `7`, total remains `13`, and two linked transactions plus one audit entry exist.
6. Record stock out `8`; confirm rejection and unchanged balances.
7. Record adjustment `-1` at Gudang with a reason; confirm balances `5` and `7` and retained history.
8. Record stock out `7` at Kantor, then stock out `5` at Gudang; confirm total `5` shows `Menipis`, then total `0` shows `Kosong`.
9. Archive the item and confirm it leaves the active list but remains in archived view/history.

- [ ] **Step 4: Verify backup and restore locally**

Export a v3 backup containing inventory, inspect counts, restore into the same local test workspace, and confirm items, locations, balances, transactions, and transfer links are unchanged. Also restore an existing v2 fixture and confirm inventory is empty while prior documents/tasks remain intact.

- [ ] **Step 5: Report release status**

Report automated results and browser results separately. Do not apply the hosted migration or claim production completion until the user authorizes the remote release.

## Self-Review

- Every approved module requirement maps to Task 1 through Task 6.
- Multi-location stock integrity is owned by Task 2; UI only displays provider data.
- Backup v3 is split into client validation and SQL restore so each can be tested independently.
- No inventory import, asset module, purchasing, barcode, valuation, or notification work is included.
- Existing v2 backups normalize client-side to v3; SQL also accepts v2 for old-client safety.
- All new production functions have a preceding failing test or a database test; UI interactions receive explicit browser verification.
- Type and property names are consistent across domain models, provider, backup, and UI tasks.
