# Permissions and ownership

Paths start at `admin-app/`. This is an **operation matrix**, not a dump of a live tenant. Confirm the user's effective profile and current database grants. See [database](DATABASE.md) and [rules](BUSINESS_RULES.md).

## Resolve access

1. `lib/permissions.ts` defines `PERMISSIONS`, `hasPermission`, `isStaff` and `isCustomer`. Staff require staff scope and `admin.access`, customer access requires customer scope and `storefront.access`. A private login URL conveys no privilege.
2. `users.role_id` joins `roles`. SQL 004–006 defines system roles, scope, full access, permission catalog and role grants. `user_profiles` supplies effective permissions. Full access inherits the catalog. Custom roles use explicit `role_permissions`. Preserve dependencies and system protections in `lib/rbac.ts`, `lib/validations/rbac.ts`, `data/actions/roles.ts` and 182.
3. `components/layout/Sidebar.tsx` controls discoverability. `data/help/admin-help-topics.ts` builds permission-filtered guidance with `getAdminHelpTopics`. `data/auth/guards.ts` provides `requirePermission`, `requireStaff`, `requireCustomer` and `requireFullAccess`. Check route, action, RPC, RLS and Storage even if navigation hides a feature.
4. SQL `current_user_has_permission` and `current_user_can_access_branch` enforce capabilities and branch scope. Check table grants as well as policies. Privileged RPCs must validate actor, branch, owner, requested transition and input. Signed-in status alone is insufficient.

## Seeded roles

| Role slug | Intended surface and limits |
| --- | --- |
| `admin` | Staff full access. Check full-access restrictions for settings, approval and imports |
| `sales` | Staff, branch-scoped by default. Sales capabilities depend on current effective grants |
| `technician` | Staff assigned work, normalized null branch. Redirect from appointment management to My tasks. Check recommendation and no-show grants separately |
| `customer` | Storefront account, own orders and appointments. No staff entitlement |
| Custom | Use scope and permission dependencies. A worker permission alone does not grant the special on-call role exception |

SQL 009 initially grants sales read/manage for products, branches, delivery zones and orders. SQL 040 adds appointment read/manage for sales and read/work for technicians. SQL 077 seeds staff chat access. SQL 118 seeds sales CRM. SQL 182 validates same-surface permission pairs, requiring the matching read grant where defined. SQL 215 seeds technician recommendations. SQL 220 adds a separate opt-in no-show grant for workers. My tasks redirects other roles to the general queue. Never infer current assignments by replaying only 004. Inspect authorized role configuration before diagnosing a missing action.

## Capability matrix

| Area | Read or entry | Mutation or additional boundary |
| --- | --- | --- |
| Staff and customers | `admin.access` or `storefront.access` with matching scope | Use portal-specific login and verified identity. Neither bypasses row checks |
| Users | `users.read` | `users.manage` plus applicable role and branch restrictions. Preserve audit and session refresh |
| Roles | `roles.read` | `roles.manage`. Preserve immutable system fields, surface and permission dependencies |
| Audit | `audit_logs.read` | Viewing grants no general write or cleanup permission |
| Products | `products.read` | `products.manage` for catalog, variants, inventory, valuation access, returns and discount management |
| Reviews | Product tab where authorized, published public view | `product_reviews.moderate` checked by `data/actions/product-reviews.ts` |
| Locations | `branches.read`, `delivery_zones.read` | Corresponding `branches.manage`, `delivery_zones.manage`. Workshop closures have a separate management gate |
| CRM | `crm.read` and visible records | `crm.manage` and distinct `crm.follow_ups.create` capability. Check creator and branch policies |
| Orders | `orders.read` for authorized queues, receipt view, report and historical note projection | `orders.manage` plus branch access for walk-in, verification, confirmation, fulfillment, finance, missing costs, invoice and certificate changes. Completion and sold-unit restrictions still apply |
| Gallery | Full access or scoped order reader | `data/commerce/customer-releases.ts` restricts non-approvers to own uploads, approval requires full access |
| Workshop | `service_appointments.read` | `service_appointments.manage` plus branch for schedule, assignment, authorized missed bookings, settlement and release. `service_appointments.work` plus matching assignment for work |
| No-show | Appointment access | Branch manager path or assigned work plus `service_appointments.no_show`. SQL 220 additionally checks prior day and pending requests |
| Assessment | Accessible appointment, management or assigned work | `data/actions/service-warranty.ts` and 219 validate assessment, verified unit, decision and supporting details. Replacement decision is separate from physical exchange |
| Exchange | Workshop manager | `service_appointments.manage` and `products.manage` for processing, plus reservation and coverage checks |
| History | `warranty.history` within eligible scope | `warranty.recommend` for a documented recommendation with assessment authority |
| Decision | History and scoped management as enforced by 215 | `warranty.review` to reject. Also `warranty.revoke` to approve. No self-review. `warranty.reinstate` for current revocation with history. Confirm and explain |
| Support | `support.chat.manage` for staff | Guest/session and customer ownership checks on other paths. Preserve internal conversation boundaries |
| Historical data | `requireFullAccess` and `legacy_admin` | Same elevated checks on corrections, branch, cutoff and revision. Certificate assignment also calls the staff order manager RPC |
| Settings | Full access for main settings | Branch schedule separately accepts appointment managers. Check each setting action |

## Negative tests

- SQL 212 uses `is_on_call_technician` and `can_access_service_appointment`. A technician may see their assigned job at another branch. Another worker's job, inventory, collections and unrelated CRM remain restricted. On changing away from technician, ensure branch access waits for valid assignment. Null branch is never a general wildcard.
- Test a reader calling a write RPC directly, an order owner attempting staff note access, a wrong-branch manager, another customer requesting a private document and a recommender reviewing their own recommendation. Ensure failed attempts leave no partial state.
- Historical phone, contact name, serial or receipt alone never grants an online account ownership. Use the explicit offline verification workflow in 223. Public shop reads must not contain customer redemption data or unpublished reviews.
- Start with `tests/admin-rbac.spec.mjs`, `tests/on-call-technicians.spec.mjs`, `tests/legacy-data.spec.mjs` and the scoped tests in [modules](MODULES.md). Verify type of test file against that index if a test moves.
