# Permissions and Actions Audit

## Scope

This inventory covers the application routes and API controllers, the seeded roles, and the actions exposed by the application screens. The original findings below describe the state before the permission implementation in the final section. The permission catalog and access-level defaults are now implemented as application permissions.

## Executive findings

### Implemented branch-context behavior

The active branch context scopes orders and kitchen queues, inventory and GRNs, branch-assigned menu items/menus/categories, recipes, raw materials, relevant units and variants, users, customers, suppliers, reports, and restaurant tables. Customer branch links are backfilled from historical orders and added when a customer is created or used by an order in a branch. New tables receive the active branch; legacy tables without a branch remain shared. Occupied-seat counts use orders in the active context.

When an Admin selects **All branches**, branch-specific workflows are read-only in the frontend: order creation, editing, status changes and payment actions are unavailable; POS ordering and billing routes explain that a branch must be selected; kitchen order transitions, stock adjustments, GRN creation, and creation of branch-specific tables are disabled. Cross-branch views aggregate or list records where supported. Admins must select one branch before performing those writes. Users without branch-context switching continue to work in their assigned branch even if the local browser has the selector's default `all` value.

- The application currently has **role levels**, not a complete permission system. A role has a name and one integer `access_level` from 1 to 100. There is no role-to-permission table, permission assignment screen, policy layer, or route permission middleware in use. The Spatie permission package is listed in Composer, but the application models and controllers do not use it.
- The API groups most business endpoints behind `auth:api`. That means a logged-in account is sufficient for most create, view, update, and delete operations. A few controllers add role-level checks; many do not.
- The frontend’s `ProtectedRoute` checks whether a session is valid, not whether the user has permission for the page. Navigation is not filtered by role. The one prominent UI permission check is the order unit-price/charge control; the API repeats some price checks.
- The sidebar currently has no branch context selector. A bottom-of-sidebar selector for **All branches** and individual branches is a requested future feature and should be available only to Admin by default.
- Several checks disagree: table management uses role IDs, not role access levels; order charge checks use `> 70` when creating and `>= 60` when updating; branch details are available to any authenticated user while branch list/create/update/delete require level 80.
- Branch scope is inconsistently enforced. Some endpoints force the user’s assigned branch, some accept a requested branch, and some return all branches’ data. Scope must be enforced on the server for every read and write.

## Current roles

The role seeder creates these roles and levels:

| Seeded role | Access level | Current code meaning |
|---|---:|---|
| Admin | 100 | Passes checks that explicitly require level 100; otherwise receives the same access as any authenticated user. |
| Manager | 80 | Passes branch-management threshold checks. It is not a complete manager permission set. |
| Cashier | 60 | No cashier-specific API permission set. The order-update charge check allows level 60 and above. |
| Kitchen | 50 | No kitchen-only API permission set. |
| Waiter | 40 | Can read table list. No waiter-only order or table action policy exists. |

The Roles screen allows admins to create and edit roles with any access level 1–100. The seeded role names are capitalized. PIN login compares role names against lowercase `waiter` and `cashier` with a case-sensitive comparison, so the seeded names do not match that check as written.

## Permissions enforced today

| Area/action | Current enforcement |
|---|---|
| Login with username/email and password | Public endpoint. Rejects invalid credentials and locked users. It records attempts and locks after 10 failed attempts. It does not appear to reject an inactive account. |
| PIN login | Public endpoint. Intended for waiter and cashier roles; case-sensitive name comparison conflicts with seeded title-case names. Does not apply the password-login lock/attempt flow. |
| Logout, refresh, current-user lookup, change password | Authenticated. Password change requires the old password and a new password of at least 6 characters. |
| User list/create/show/update/delete | Admin only by `access_level == 100`. Delete marks inactive and soft-deletes; deleting Admin or level-5 accounts is blocked. |
| Role list/create/show/update/delete | Admin only by `access_level == 100`. Role access level is editable. |
| Branch list/create/update/delete | Level 80 or higher. Branch show is available to any authenticated user. Delete marks inactive and soft-deletes. |
| Table list | Access level 40 or higher. |
| Table show/create/update/delete | Role IDs 1 or 2 only, not access-level checks. Delete marks inactive then soft-deletes. |
| Order create | Any authenticated user, subject to request validation. Users at level 70 or below cannot change item prices. Users above 70 can set prices, include tax, and set charges at creation. Although totals are recalculated, request-provided payment status, paid total, and balance due are accepted. |
| Order update | Any authenticated user, subject to request validation. Users at level 60 or above can recalculate tax and charges. This differs from create’s `> 70` rule. Lower-level users can still submit validated `discount_total`, `grand_total`, `paid_total`, `balance_due`, and `payment_status` fields because they are not consistently stripped/recomputed. |
| Order list/show/delete and item list/show/add/update/remove/status | Any authenticated user. No consistent branch or role check is applied by these controllers. |
| Kitchen queue | Any authenticated user. It is filtered to the user’s assigned branch if they have one; otherwise it can return all branches or a requested branch. Item status accepts pending/preparing/ready, with order status updated when all items are ready. |
| Record order payment | Any authenticated user. The API validates payment method and amounts, blocks draft/cancelled/already-paid orders, and allows partial payment only for bulk orders. These are transaction rules, not role permissions. |
| Customers and suppliers | Any authenticated user can list, view, create, edit, and delete. Delete/deactivate behavior differs: customer delete deactivates and soft-deletes; supplier status can be changed through update and delete soft-deletes. |
| Categories, menu items, images, menus, variants, units, recipes, raw materials | Any authenticated user can use their resource endpoints. Validation and branch assignment rules constrain data but do not determine which role may act. |
| Menu branch assignment/availability and item assignment/order | Any authenticated user. Some operations require a branch ID and ensure selected items are active/available, but they do not authorize the role or ensure a caller-supplied branch is the user’s assigned branch. |
| Inventory and GRNs | Any authenticated user. Inventory listing requires the logged-in user to have a branch; its current helper does not use the requested query branch. Stock adjustment accepts a body `branch_id`, and restricts it to the assigned branch when present; a branchless user can adjust any existing branch. GRN list/create also require an assigned branch. GRN detail checks the assigned branch only when the user has one, so a branchless authenticated user can view any GRN by ID. No role-specific stock/receiving permission exists. |
| Reports | Any authenticated user. Users with an assigned branch are scoped to that branch; users without one can choose a branch or query all branches. No report-category restrictions exist. |
| Billing legacy endpoints | `OrderBillController` and several `PaymentController` methods exist but are not registered in `routes/api.php`. The active registered payment API is order payment recording. |

### Current high-risk access gaps

1. Authenticated users can use most catalog, customer, supplier, order, payment, report, and inventory actions without a role permission.
2. Order reads, detail reads, deletes, and order-item endpoints do not consistently restrict data/actions to a user’s branch. `OrderController::index()` returns orders without a branch filter.
3. Report branch scope is forced only when the user has an assigned branch; an unassigned user can request all-branch reports.
4. Table permissions are tied to role IDs 1 and 2. Role IDs can differ by database or environment, and custom roles cannot be granted the same ability through access level.
5. Order price and charge thresholds are inconsistent between create and update, and frontend-only checks must never be treated as security controls.
6. Order create/update trusts some client-supplied payment/accounting status and totals. The server should derive paid status only from payment records and recalculate all totals from approved prices/adjustments.
7. User status/active state handling needs one consistent rule at login and PIN login; inactive accounts should not authenticate.
8. PIN authentication needs the same account-lock, active-account, attempt logging, and rate-limit controls as password authentication.
9. There is no explicit permission for discount overrides, order cancellation/deletion, refunds/voids, stock adjustments, supplier deactivation, or viewing sensitive customer/user details.

## Complete action catalog for current application features

The entries below enumerate the actions that should be separately grantable. List and detail reads are split where they have different privacy/scope requirements. “Manage” must not silently mean all of view, create, update, deactivate, and delete.

### Authentication and personal account

- `auth.login.password` — sign in with username/email and password.
- `auth.login.pin` — sign in with PIN.
- `auth.logout` — end own session.
- `auth.refresh` — refresh own session token.
- `auth.me` — read own user, role, and branch context.
- `auth.password.change` — change own password.
- `account.profile.view` / `account.profile.update` — view/update own personal profile, image, and contact details.

### Dashboard and POS

- `dashboard.view` — open dashboard totals and widgets.
- `pos.open` — open POS terminal.
- `pos.order.create` — start an order from POS.
- `pos.order.resume` — resume a draft/order.
- `pos.order.submit` — submit/confirm the order to the service workflow.
- `pos.billing.open` — open billing for a selected order.
- `pos.kitchen.open` — open kitchen display.
- `pos.branch.select` — select a branch when a user is authorized for more than one branch.

### Users, roles, and access administration

- `users.list`, `users.view`, `users.create`, `users.update`.
- `users.assign_role` — assign/change a user’s role.
- `users.assign_branch` — assign/change the user’s branch.
- `users.set_status` — activate/deactivate a user.
- `users.unlock` — clear lock state/reset failed attempts.
- `users.reset_password` and `users.reset_pin` — issue new credentials.
- `users.view_sensitive` — view sensitive profile/credential-adjacent data, excluding password hashes and PIN values.
- `roles.list`, `roles.view`, `roles.create`, `roles.update`, `roles.delete`.
- `roles.permissions.view`, `roles.permissions.assign` — view and grant individual permissions to roles.
- `roles.access_level.update` — only retain if the numeric access level remains part of a migration/compatibility strategy.

### Branches and tables

- `branches.list`, `branches.view`, `branches.create`, `branches.update`, `branches.deactivate`, `branches.reactivate`.
- `branch_context.switch` — show/use the bottom-of-sidebar branch selector. Grant to Admin only by default.
- `branch_context.view_all` — select **All branches** and view permitted cross-branch data. Grant to Admin only by default; this does not by itself grant cross-branch writes.
- `branch_context.select_branch` — select one branch as the active working context. Grant to Admin for any branch. A normal user is restricted to their assigned branch and does not need a selector.
- `branch_context.view_assigned` — use the authenticated user's assigned branch context.
- `branch_context.audit` — record/view who switched context, from/to branch, time, and reason where required.
- `tables.list`, `tables.view`, `tables.create`, `tables.update`, `tables.deactivate`, `tables.reactivate`.
- `tables.view_occupancy` — read occupied/free seats and assigned orders.
- `tables.assign_to_order`, `tables.combine_for_order`, `tables.release_from_order`.

### Customers

- `customers.list`, `customers.view`, `customers.create`, `customers.update`.
- `customers.view_contact` — phone/address/contact data.
- `customers.view_purchase_history` — order/purchase history.
- `customers.deactivate`, `customers.reactivate`, `customers.delete`.
- `customers.export` — bulk customer data export.
- `delivery.customer.auto_create` — create a customer record from delivery details when placing a delivery order.
- `delivery.details.view` — see the per-order delivery and billing addresses/phone numbers.

### Suppliers and purchasing

- `suppliers.list`, `suppliers.view`, `suppliers.create`, `suppliers.update`.
- `suppliers.view_contact` — supplier phone, WhatsApp, address, and tax data.
- `suppliers.deactivate`, `suppliers.reactivate`, `suppliers.delete`.
- `suppliers.payment_terms.update` — maintain supplier payment terms.
- `purchasing.grn.create` — receive a supplier delivery and increase stock.
- `purchasing.grn.list`, `purchasing.grn.view`.
- `purchasing.grn.discount.apply` — enter amount/percentage invoice discount.
- `purchasing.grn.tax.enter` — enter supplier invoice tax.
- `purchasing.grn.charges.enter` — enter freight/other landed charges.
- `purchasing.grn.cost_override` — alter item unit costs from the material’s suggested cost.
- `purchasing.grn.void` — reverse an erroneous receipt with compensating stock movements and audit trail.
- `purchasing.grn.export`.

### Raw materials, units, recipes, and inventory

- `materials.list`, `materials.view`, `materials.create`, `materials.update`, `materials.deactivate`, `materials.delete`.
- `materials.assign_branches` — assign a material to one or more branches; if policy remains “all branches by default”, restrict exceptions to authorized admins.
- `materials.cost.update` — update default or branch-specific material cost.
- `materials.reorder_level.update` — change low-stock thresholds.
- `units.list`, `units.view`, `units.create`, `units.update`, `units.delete`.
- `recipes.list`, `recipes.view`, `recipes.create`, `recipes.update`, `recipes.delete`.
- `inventory.view` — stock balances, stock value, and low-stock state at assigned branch.
- `inventory.view_all_branches` — cross-branch inventory.
- `inventory.adjustment.create` — stock count/correction with required reason.
- `inventory.adjustment.view` — adjustment history.
- `inventory.reorder_level.update` — branch-specific threshold change, if separated from material defaults.
- `inventory.movement.list`, `inventory.movement.view` — receipt, count adjustment, transfer, and future consumption ledger.
- `inventory.transfer.create`, `inventory.transfer.receive`, `inventory.transfer.cancel` — future inter-branch transfers.
- `inventory.write_off.create`, `inventory.write_off.approve` — future wastage/spoilage recording with reason and approval.
- `inventory.recipe_consumption.view`, `inventory.recipe_consumption.post` — future consumption generated from completed sales/recipes.
- `inventory.value.view` — stock valuation and unit-cost visibility.

### Menus, menu items, categories, images, and variants

- `categories.list`, `categories.view`, `categories.create`, `categories.update`, `categories.delete`.
- `categories.reassign_items` — move menu items when deleting/replacing a category.
- `menu_items.list`, `menu_items.view`, `menu_items.create`, `menu_items.update`, `menu_items.delete`.
- `menu_items.price.update` — global/base price.
- `menu_items.branch_price.update` — branch selling price.
- `menu_items.availability.view`, `menu_items.availability.update` — branch item/variant availability.
- `menu_items.images.list`, `menu_items.images.upload`, `menu_items.images.update`, `menu_items.images.delete`, `menu_items.images.set_primary`.
- `variants.list`, `variants.view`, `variants.create`, `variants.update`, `variants.delete`.
- `menus.list`, `menus.view`, `menus.create`, `menus.update`, `menus.delete`.
- `menus.assign_branches` — choose branches where a menu exists.
- `menus.availability.update` — activate/deactivate a menu for a branch.
- `menus.items.view`, `menus.items.assign`, `menus.items.remove`, `menus.items.reorder`.
- `menus.items.sync_all_branches` — synchronize item membership across all assigned branches.
- `menus.schedule.update` — update menu availability schedule.

### Orders and service lifecycle

- `orders.list`, `orders.view` — separately scoped to assigned branch; `orders.view_all_branches` is a separate grant.
- `orders.create` — create draft or confirmed dine-in/takeaway/delivery/bulk order.
- `orders.create.delivery`, `orders.create.bulk` — optional order-type restrictions.
- `orders.update` — edit customer, order notes, delivery/billing details, table/seat assignment, or other order metadata.
- `orders.items.add`, `orders.items.update`, `orders.items.remove`, `orders.items.replace`, `orders.items.append`.
- `orders.price.override` — set item unit price outside authorized catalog price.
- `orders.discount.apply` — apply item/order discount.
- `orders.discount.override` — exceed configured discount limits.
- `orders.tax.override` — choose/override tax inclusion/rate.
- `orders.charges.override` — set service/delivery/other order charges.
- `orders.status.confirm`, `orders.status.cancel`, `orders.status.complete`.
- `orders.cancel` — cancel with required reason.
- `orders.delete` — hard/soft delete; should be restricted separately from cancel.
- `orders.reopen` — return a completed/cancelled order to an active state, if supported later.
- `orders.delivery.dispatch` — mark out for delivery.
- `orders.delivery.complete` — mark delivered.
- `orders.view_delivery_details` — access delivery and billing PII.
- `orders.print` — print order/ticket/customer receipt.

### Kitchen workflow

- `kitchen.view_queue` — view kitchen queue for assigned branch.
- `kitchen.view_order_details` — see menu items and kitchen notes.
- `kitchen.item.start`, `kitchen.item.ready` — update per-item preparation status.
- `kitchen.order.start`, `kitchen.order.ready` — update order status where item-level workflow is not used.
- `kitchen.order.recall` — future reopen/recall from ready state.
- `kitchen.print_ticket`.

### Billing and payments

- `billing.view`, `billing.calculate`, `billing.print`.
- `billing.discount.apply`, `billing.discount.override`.
- `billing.tax.include`, `billing.tax.override`.
- `billing.service_charge.set`, `billing.delivery_charge.set`, `billing.other_charge.set`.
- `payments.list`, `payments.view`.
- `payments.record` — accept cash/card/online payment.
- `payments.split` — record multiple methods on one transaction.
- `payments.partial` — accept partial payment only where business policy allows.
- `payments.cash_change.view` — see tender/change information.
- `payments.update` — correct method/reference/notes before settlement close.
- `payments.void`, `payments.refund` — separate sensitive actions with reason and audit trail.
- `payments.reconcile` — future cash/card settlement closeout.
- `bills.generate`, `bills.view`, `bills.delete_unpaid` — only if the legacy bill endpoints are brought back into routing.

### Reports and exports

- `reports.overview.view`.
- `reports.orders.view`, `reports.sales.view`, `reports.payments.view`.
- `reports.menu_performance.view`, `reports.customers.view`, `reports.inventory_usage.view`.
- `reports.operations.view`, `reports.branches.view`, `reports.staff_activity.view`, `reports.suppliers.view`.
- `reports.financial.view` — totals, payments, discounts, tax, charges, and balances.
- `reports.all_branches.view` — cross-branch report scope.
- `reports.export` — export only the report rows the user can already view.

### Branch context selector requirements

The implemented selector is at the bottom of the sidebar and has **All branches** plus one option per branch. Admin alone can switch context. Selecting a branch changes the request context; **All branches** permits cross-branch reads. For orders, inventory, and GRNs, writes require a concrete branch. The API validates branch selection and records each switch in the branch context history.

Branch-context permissions stay separate from branch administration: `branch_context.switch` controls the selector; `branches.create/update/delete` controls branch records. The active context is visible in the sidebar and dashboard top bar.

## Implemented permission behavior

The role and user permission system is now implemented across the API and interface:

- Roles in `level` mode receive catalog permissions whose minimum access level is at or below the role's access level. The available defaults follow the existing role tiers: 40, 50, 60, 80, and 100.
- Roles can select **Custom** and store an explicit permission key list. The role action menu also provides **Customize permission**, which opens the grouped checkbox dialog.
- Users inherit the current permission set of their assigned role by default. **Customize permission** opens a checkbox dialog; the user can keep a user-specific permission set or check **Inherit permissions from the assigned role** to return to role-based access.
- Admin roles always resolve to every permission. Admin users cannot be restricted by a user-specific custom list.
- API routes use a permission middleware that maps each registered API action to a catalog key. Unmapped actions are denied for non-admin users. Admin bypasses the permission check while still passing branch-context validation.
- The frontend filters sidebar links and blocks protected pages based on the session's effective permissions. API checks remain authoritative. Order update endpoints separately check price/charge override, cancellation, delivery, and kitchen status permissions. Delivery and billing contact fields are redacted unless `orders.view_delivery_details` is granted.
- The branch selector is shown at the bottom of the sidebar only to users with `branch_context.switch` (Admin by default). It supports **All branches** and individual branches. The selected context is sent in `X-Branch-Context`; APIs reject forged branch switches, filter order reads to the active branch, prevent cross-branch order access, and require one branch for order, inventory, and GRN writes.

Permission definitions, labels, groups, and default access levels are maintained in `backend/app/Support/PermissionCatalog.php`. Custom role and user selections are stored in JSON columns added by the permission migration. `PERMISSIONS_AND_ACTIONS_AUDIT.md` should be updated alongside that catalog when new API actions are added.

## Recommended role matrix

This is a sensible starting policy, not current behavior. Apply each role only within its assigned branch unless explicitly given cross-branch access.

| Feature group | Admin | Manager | Cashier | Waiter | Kitchen | Stock/Receiving (new) | Auditor (new) |
|---|---|---|---|---|---|---|---|
| Role/permission administration | Full, all branches | None | None | None | None | None | Read-only only if assigned |
| User administration | Full, all branches | Branch staff list/status; no role grants by default | None | None | None | None | Read-only staff report |
| Branch/table setup | Full | Assigned branch | View tables | View/assign tables | View queue context | Assigned branch read | Read-only |
| Customer records | Full | Branch customers | View/create/update for checkout | View/create with order; minimal PII | None | None | Read-only reports |
| Supplier records | Full | Branch view/update or purchasing lead | Read-only supplier name where needed | None | None | Create/update/deactivate as purchasing scope | Read-only |
| Catalog/menu/recipes | Full | Branch catalog management | Read-only | Read-only | Read-only menu names | Read-only material catalog; no sale price edits | Read-only |
| Orders | Full | Branch all actions except exceptional price/discount override | Create/update checkout; no price override | Create/update service orders; no pricing/payment override | Queue and preparation actions only | None | Read-only branch/all as granted |
| Billing/payments | Full; refunds/voids audited | View and corrections; approval for refunds | View, record, split, permitted partial payment | View payment state; no collection by default | None | None | Read-only |
| Kitchen | Full | View/recall | Read-only status | Read-only status | Queue, item/order preparation status | None | Read-only |
| Inventory/GRN | Full, all branches | Branch view/adjust/receive or approve | View availability only | View availability only | None | Branch stock view, adjustment, GRN, supplier invoice costs | Read-only and valuation as granted |
| Reports | All | Assigned branch | Sales/payment reports for assigned branch | Own activity or no reports | Operations queue metrics only | Inventory/supplier reports | Read-only reports, granted branch scope |

`Manager` should not automatically receive user/role administration or unrestricted financial overrides. Add a separate `Stock/Receiving` role if staff responsible for purchasing and inventory are distinct from managers. Add `Auditor` for read-only reporting and historical records.

## Permission-related process to implement

1. **Authenticate.** Reject inactive, soft-deleted, or locked accounts consistently for password and PIN login. Apply throttling, failed-attempt tracking, and lockout to both methods. Return role, branch scope, and assigned permissions in the authenticated session response.
2. **Resolve action permission on the server.** Every API route maps to a named permission (for example `purchasing.grn.create`). Use policies/abilities or permission middleware; do not rely on hidden buttons or a numeric access level.
3. **Resolve data scope.** Apply assigned-branch constraints inside the query and on the target model before reading or changing it. A client-supplied `branch_id` must never widen access. The sidebar context is a requested scope, not authorization by itself. Use explicit resource grants such as `*.view_all_branches` and `*.manage_all_branches` for cross-branch data and actions. When context is **All branches**, limit it to authorized aggregate/read operations; require a concrete branch for writes.
4. **Check the business transition.** After permission and scope, validate the action against the current state: for example only a valid order can be dispatched; paid bills cannot be deleted; a GRN reversal must create compensating inventory movements.
5. **Check sensitive overrides.** Price changes, discounts, tax/charge overrides, stock counts, supplier cost changes, payment voids/refunds, and branch-wide operations should have separate grants. Require a reason for irreversible/corrective actions and approval where the configured amount/threshold requires it.
6. **Record audit events.** Store actor, role, branch, action, target type/id, before/after values, timestamp, reason, and approval actor for changes to users/roles, prices/discounts, order status, payment, supplier/GRN, stock, and branch settings. Avoid logging passwords, PINs, payment credentials, or unnecessary full customer PII.
7. **Reflect grants in the UI.** Hide or disable buttons, menus, routes, and page sections when the user lacks a permission. This improves usability only; the API remains authoritative.
8. **Keep permission definitions controlled.** Maintain a canonical registry of permission keys and descriptions; assign keys to roles; avoid arbitrary string creation in the role editor. Prevent removal of the last active administrator’s access and avoid deleting roles still assigned to users without a reassignment step.
9. **Test each decision.** Add allow/deny tests per role and scope for each permission, including direct API calls, cross-branch IDs, inactive accounts, state transitions, and high-value overrides. Include UI tests for hidden actions separately from API authorization tests.

## Suggested implementation order

1. Fix branch scoping and the inconsistent current role-ID/access-level checks.
2. Define permission keys and the role matrix above; seed keys and default role grants, including Admin-only `branch_context.switch`, `branch_context.view_all`, and all-branch `branch_context.select_branch`.
3. Add server authorization policies/middleware and branch-scope helpers; protect all API endpoints, including nested order/item/payment endpoints.
4. Add the bottom-of-sidebar branch selector, visible only with `branch_context.switch`. Add **All branches** and the authorized branch list, preserve the active context, and reset/validate pages when context changes.
5. Add client permission helpers and filter all other sidebar/actions/routes.
6. Add audit events and explicit approval flows for refunds, voids, price/discount overrides, large stock adjustments, and GRN reversals.
7. Add allow/deny feature tests for each endpoint and role/scope pair; verify the UI matches API decisions and that a forged branch ID cannot bypass the selected/assigned context.

## Code references

- API route protection and resource routes: `backend/routes/api.php`.
- Seeded roles: `backend/database/seeders/RoleSeeder.php`.
- Session-only frontend gate: `frontend/src/components/ProtectedRoute.jsx`.
- Role navigation entries: `frontend/src/data/menuItems.js`.
- Current role checks: `backend/app/Http/Controllers/Api/RoleController.php`, `UserController.php`, `BranchController.php`, `RestaurantTableController.php`, `OrderController.php`.
- Branch-bound inventory and GRN behavior: `backend/app/Http/Controllers/Api/InventoryController.php`.
- Order payment transaction rules: `backend/app/Http/Controllers/Api/PaymentController.php`.
- Report branch filter: `backend/app/Http/Controllers/Api/ReportController.php`.
