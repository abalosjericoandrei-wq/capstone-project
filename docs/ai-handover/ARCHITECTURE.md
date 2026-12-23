# Architecture

Paths start at `admin-app/`. See [module directory](MODULES.md) for the route inventory including all HTTP handlers, [database](DATABASE.md) for mutation signatures and [development](DEVELOPMENT.md) for service setup.

## Execution model

One App Router project. Parenthesized directories group layouts and do not appear in URLs. `(storefront)` covers public discovery and checkout, `(customer)` account operations, `(global)` authentication, `(admin)/admin` permission-scoped staff pages. Route group membership alone does not imply a route is public. Check `proxy.ts`, page guards and data access. `app/api` contains targeted handlers. Most business operations use Server Actions or direct authorized Supabase reads.

```mermaid
flowchart TD
  Page[Page and layout] --> Guard[Session and permissions]
  Page --> Public[Cached public catalog]
  Guard --> UI[Client views and query keys]
  UI --> Action[Server Action and validation]
  UI --> Browser[Supabase browser client]
  Action --> DB[Postgres policies and transactional RPCs]
  Browser --> DB
  DB --> Signal[Realtime signal]
  Signal --> UI
  Action --> UI
```

## Entry points and state

- `app/layout.tsx` composes Geist fonts, NextTopLoader, `components/auth/AuthProvider.tsx`, `components/cart/CartProvider.tsx`, `components/providers/QueryProvider.tsx` and toasts. Initial user is null. Let the browser resolve auth state before showing user-specific controls. `components/providers/AdminProvider.tsx` provides staff context. Compare `components/layout/DashboardShell.tsx` and `components/layout/StorefrontShell.tsx`.
- Server pages resolve access and initial data. Client views own interaction, form drafts, selected rows and queries. Keep reusable rules in `lib/` and schemas in `lib/validations/`. Use `types/` for database and view contracts. Check the installed Next docs before changing rendering, redirects or cache APIs.
- Public home, shop, catalog and product details declare 900-second revalidation. Terms, privacy and return policy declare force-static. `data/supabase/public.ts` configures public cached fetch. Review `data/commerce/revalidate-storefront.ts` on admin updates. Never cache a session-bearing response under a public key. Check the actual production build for final rendering classification.
- `proxy.ts` scopes protected navigation, selected auth paths and Next Action traffic. Ordinary login GETs bypass the proxy matcher. `data/supabase/middleware.ts` refreshes user state, propagates cookies across redirects and checks MFA. `lib/customer-routes.ts` maps login portals and destinations. `data/auth/guards.ts` caches request auth context and reads the profile. See [permissions](PERMISSIONS.md).
- `data/supabase/server.ts` handles request cookies. `data/supabase/client.ts` supplies the browser client and sign-out cookie handling. `data/supabase/service.ts` is privileged server-only infrastructure. Never substitute that client for a failing user-scoped query.
- `AuthProvider` uses an auth listener and a shared pending sign-out. Manual sign-out is local, forced revocation has a global path. Preserve deadline and cookie cleanup in `data/auth/session-lifecycle.ts` and hard navigation. Check MFA and redirect parameters, including expired sessions.

## Trace an order

1. `app/(admin)/admin/orders/page.tsx` requires read permission. `components/admin/commerce/AdminOrdersView.tsx` enters the staff queue. `lib/order-queue.ts` maps URL filters and next steps.
2. `data/commerce/admin-orders-client.ts` coordinates query keys and invalidation. `data/commerce/admin-orders.ts` selects the paginated order list and counts. Retain scope, dates, search and pagination on refresh.
3. `OrderManager` opens a local drawer. `data/commerce/admin-order-details.ts` loads the selected order's items, verification documents, invoice, eligible financing, recipient, historical note and completed certificate. Keep these extra reads off list rows.
4. A form calls `data/actions/order-documents.ts` or another scoped action. Validate again, call a user-scoped RPC, return a useful failure or success and invalidate the affected data. Use `data/supabase/user-friendly-errors.ts` where appropriate. Preserve stale-file and expected-number comparisons.
5. Tables render explicit loading, empty and retry states. Avoid interpreting a rejected request as a confirmed empty result. Keep unsaved drafts on validation failures. Inspect `app/` segment error boundaries when errors escape actions.

## Live updates and cost

- `components/realtime/useRealtimeChanges.ts` subscribes to allowed Postgres tables with a stable subscription key and event callback. `data/visible-refresh.ts` coalesces requested work at 200 ms, skips hidden tabs and avoids overlap. Its default fallback interval is 20 seconds **when enabled**. Polling starts false. Check each caller for actual fallback behavior.
- The shared hook updates connection state, requests refresh on reconnection and removes the channel on cleanup. Verify both `types/realtime.ts` and the runtime table allowlist, publication and subscriber RLS. A connected channel alone does not establish event delivery.
- `data/appointments/task-warranty.ts` disables automatic error retries and handles targeted task signals. `data/appointments/warranty-coverage.ts` fetches `warranty_snapshot` and listens on unit changes while enabled. SQL 217–219 authorizes signals. Preserve viewer-scoped keys and explicit recovery. `data/commerce/discount-realtime.ts` and `components/commerce/useDiscountRealtime.ts` handle storefront changes. `data/support-chat/staff-inbox-realtime.ts` handles the staff inbox.
- A browser-to-Supabase read avoids an app function. A refetched Server Action, page navigation or RSC refresh can invoke Vercel. Distinguish elapsed wait from Active CPU. Inspect request initiators, query invalidations and prefetch before changing caching. No zero-CPU guarantee.

## Documents, messages and external systems

- `data/commerce/checkout-id-ocr.ts` and `data/commerce/checkout-face-comparison.ts` support browser verification. Check asset routes and upload handling independently. Protect ID, proof and selfie paths. `app/api/admin/order-document/route.ts` is the staff preview boundary. `app/api/internal/order-document-cleanup/route.ts` processes cleanup per README.
- Staff and customer receipt routes share `data/commerce/printable-receipt.ts` and `components/commerce/PrintableSalesReceipt.tsx`. Certificate storage differs from receipt printing. Reports use `data/commerce/order-sales-report-client.ts` and report components.
- `notifications` supports in-app alerts. `data/email/` covers welcome, order and appointment messages, including Brevo. Verify deduplication, recipient visibility and side effects before replaying transitions.
- `app/api/webhooks/messenger/route.ts`, `app/api/support-chat/messenger-image/route.ts` and `data/support-chat/` integrate Meta. Preserve verification and media authorization. `data/commerce/delivery-routing.ts` selects routes using configured OSRM and estimated fallback. Treat external outages as recoverable where existing flows permit.
