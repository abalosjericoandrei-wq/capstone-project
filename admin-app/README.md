# Admin App

Secured authentication and dashboard built with Next.js 16 (App Router), TypeScript, Tailwind CSS v4, and Supabase.

## Setup

1. Copy the environment template and fill in your Supabase values:

   ```bash
   cp .env.example .env.local
   ```

   `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are both supported.

2. Apply the database migrations in `supabase/migrations/` in order (oldest first).
   Either paste each file into the Supabase SQL editor, or use the Supabase CLI:

   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```

   Apply every migration in filename order, from `20240101000001_create_users_table.sql`
   through `20240101000136_checkout_policy_discount_path.sql`. Apply migration `00101`
   before deploying the checkout code that uses submission IDs. Migrations `0004`–`0006` replace
   the legacy capability-based roles with granular permissions; `0007` adds
   controlled audit-log clearing and `0008` disables audit entries for that action.
   Migrations `0009`–`0012` add the commerce schema, access policies, checkout
   and staff order RPCs; `0013` inserts clearly labeled sample commerce data.
   Migrations `0014`–`0018` add product images and subcategories, serial-tracked
   e-bike units, inventory movements, branch transfers, and serial-aware orders.
   Migration `0019` adds optional map coordinates for branches.
   They create:

   - `public.roles` — system and custom roles with immutable slugs, a surface
     (`staff` or `customer`), and an optional full-access flag.
   - `public.users` — profiles linked to `auth.users` and to `public.roles` via `role_id`.
   - `public.permissions` and `public.role_permissions` — the permission catalog
     and each role's grants.
   - `public.user_profiles` — profiles with their role surface, full-access flag,
     and effective permissions.
   - `public.audit_logs` — records of user, role, and role-permission changes,
     including before/after snapshots.
   - Security-definer RPCs and database guards for role changes, assignment, and
     the last full-access admin.
   - Product variants, branch inventory, delivery zones, orders, and private
     order-document storage for the storefront prototype.

Commerce routes are `/shop`, `/shop/view-product/[slug]`, and `/checkout`.
Terms, Return & Refund, and Privacy pages are available at `/terms`,
`/return-policy`, and `/privacy`; have the policy text reviewed before live use.
Their content is editable under Admin Settings > Policies, with each save
retained as a new version.
Staff configuration and order review are under `/admin/products`,
`/admin/branches`, `/admin/delivery-zones`, and `/admin/orders`. Stock is not
held until staff confirms an order. Online payment is a manual proof-of-payment
flow and Home Credit applications are completed in-store. Replace all `is_demo`
sample records before using the flow with real customers.

Product types are the fixed main categories; staff create subcategories under
each type from `/admin/products`. Product images are public storefront images;
variant images override the general product image. E-bike inventory is sold and
transferred by serial/motor-numbered unit. Existing e-bike quantities are
preserved as units needing identification and are not available for sale until
staff enters both numbers. Parts and accessories remain quantity-based.
Transfers reduce source stock at dispatch and add it to destination stock at
receipt. Inventory movements are visible under `/admin/products`.

3. Set `NEXT_PUBLIC_SITE_URL` to your public HTTPS origin in production, with no path, query, or fragment. On Vercel, `NEXT_PUBLIC_VERCEL_URL` can supply the origin when `NEXT_PUBLIC_SITE_URL` is unset. Keep the localhost origin for local development only. To send customer emails from local development, set CUSTOMER_EMAIL_SITE_URL to the deployed storefront HTTPS origin. Customer emails are skipped when no public HTTPS origin is configured.

   In the Supabase dashboard, set **Authentication → URL Configuration**:

   - Site URL: `https://njet.vercel.app` for production. Use the corresponding
     origin for a separate staging or local Supabase project.
   - Redirect URLs for a project shared by these three storefront origins:

     ```text
     http://localhost:3000/auth/callback
     http://localhost:3000/auth/confirm
     https://njet-staging.vercel.app/auth/callback
     https://njet-staging.vercel.app/auth/confirm
     https://njet.vercel.app/auth/callback
     https://njet.vercel.app/auth/confirm
     ```

   Set `NEXT_PUBLIC_SITE_URL` to the matching environment origin. Signup and
   resend emails can show `{{ .Token }}` for entry at `/verify-email`. If the reset
   email uses a direct token-hash link, use
   `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery`. The callback
   exchanges the token or PKCE code before opening `/reset-password`.

4. Create an account, then promote the first admin in the SQL editor:

   ```sql
   update public.users
   set role_id = (select id from public.roles where slug = 'admin')
   where email = 'you@example.com';
   ```

5. Start the app:

   ```bash
   npm run dev
   ```

## Route groups

Routes are organized with App Router groups, which do not affect URLs:

| Group | Folder | Contains |
| --- | --- | --- |
| Global | `app/(global)` | Home page, login, register, forgot/reset password, auth callbacks |
| Customer | `app/(customer)` | Authenticated dashboard and its group-level guard/shell |
| Admin | `app/(admin)` | Admin panel and its group-level guard/shell |

## Routes

| Route | Access |
| --- | --- |
| `/` | Public |
| `/login`, `/register`, `/forgot-password` | Public (redirects signed-in users) |
| `/reset-password` | Requires a recovery session |
| /appointments, /cart, /notifications, /orders, /profile, /settings, /checkout | Storefront permission; customer role by default |
| `/admin/*` | Admin-panel permission; staff roles only |
| `/no-access` | Signed-in users without access to their assigned surface |

## Roles and users

The system roles are `admin`, `sales`, `technician`, and `customer`. New
sign-ups receive `customer`. The `admin` role is the only full-access role and
can use both the admin panel and storefront. Sales and technician roles are
staff-only; the customer role is storefront-only.

The initial permission catalog is `admin.access`, `users.read`, `users.manage`,
`roles.read`, `roles.manage`, `audit_logs.read`, and `storefront.access`.
`manage` grants also imply `read`. Default grants:

| Role | Default permissions |
| --- | --- |
| Admin | Full access to every permission |
| Sales | `admin.access`, `users.read` |
| Technician | `admin.access` |
| Customer | `storefront.access` |

The storefront homepage and help center are public. Legacy /dashboard links redirect permanently to their clean URLs.
Customer roles cannot enter
the admin panel; staff roles cannot access protected customer routes unless explicitly
granted access. Future storefront features can add their own permissions.

Roles are data, not code. Users with `roles.read` can view roles; users with
`roles.manage` can manage roles. This permission is granted only to the
full-access admin by default. A role manager can grant only permissions they
already hold, preventing delegated role management from escalating privileges.
System roles cannot be renamed or deleted, but their permissions are editable.
Custom role slugs are immutable, and a custom role can only be deleted when no
users are assigned to it.

Users with `users.read` can view accounts; `users.manage` allows role
assignment. Nobody can change their own role, and role assignments cannot
cross staff/storefront surfaces. Only a full-access admin can assign or remove
full access. The database prevents removing the last full-access admin.
Assignments go through the `assign_user_role()` security-definer RPC, so
clients never update `role_id` directly. To bootstrap the first admin after
signing up:

```sql
update public.users
set role_id = (select id from public.roles where slug = 'admin')
where email = 'you@example.com';
```

## Audit logs

User, role, and role-permission changes are written to `public.audit_logs` by
the `log_audit_event()` trigger. Each entry stores:

- `actor_id` and `actor_email` — who made the change (`System` when no user is signed in)
- `action` — `insert`, `update`, or `delete`
- `table_name` and `record_id` — what changed
- `old_data` and `new_data` — full JSON snapshots before and after the write
- `created_at` — when it happened

Users with `audit_logs.read` can review the log at `/admin/audit-logs`, filter
by action or entity, and open an entry to see the field-level diff and raw
snapshots. Full-access admins can delete selected entries or clear all entries.
Clear and delete actions are not themselves recorded; direct client table writes
remain disabled. Migration `0008` updates the clearing RPC to enforce a `WHERE`
clause while allowing a full clear.

To audit another table, attach the same trigger (the table needs an `id` column,
and its rows must be safe to store in the log):

```sql
create trigger audit_my_table_changes
  after insert or update or delete on public.my_table
  for each row execute procedure public.log_audit_event();
```

## Security model

- Sessions are stored in HttpOnly cookies by `@supabase/ssr`; nothing auth-related is written to `localStorage`.
- `proxy.ts` refreshes the session and blocks unauthenticated access to protected paths.
- Server layouts re-check the user (`supabase.auth.getUser()`) so guards hold even without the proxy.
- Server layouts, actions, and database policies independently enforce the required permissions.
- Row Level Security is enabled on users, roles, permissions, and role-permission data. Users can read/update their own profile; `users.read` and `users.manage` govern broader account access.
- Column-level grants let users edit only `full_name` and `avatar_url`; `role_id` changes go through `assign_user_role()`.
- Role creation, permission changes, and assignment use security-definer RPCs with permission and escalation checks.
- Database triggers prevent removing the last full-access admin, renaming or deleting system roles, and granting permissions outside a role's surface.
- `user_profiles` uses `security_invoker = true`, so the view respects the caller's RLS.
- `public.audit_logs` is readable only by users with `audit_logs.read`; clients have no direct insert, update, or delete grants. Full-access admins use the `clear_audit_logs()` RPC; clear/delete operations are not recorded.
- All form input is validated with Zod before reaching Supabase.

### Authenticated release verification

The GitHub CI workflow reports skipped credentialed Playwright tests on normal PRs and pushes.
On staging pushes or a manual workflow run, the authenticated release job starts disposable Supabase, replays the migration chain, and seeds separate customer, staff, and admin accounts.
It exercises the warranty exchange, return disposition, and access checks, and fails if the release scenario skips.

## Private order document cleanup

Apply migration `202401000155_purge_terminal_order_documents.sql`. Order cancellation and expiry remove document links in the same transaction. The cleanup worker uses the existing server-only Supabase service role to delete the underlying files through the Storage API. Failed deletions remain queued for retry.

- Set a strong, random `ORDER_DOCUMENT_CLEANUP_SECRET` in the app's server environment.
- In Supabase Vault, set `order_document_cleanup_secret` to the same value and `order_document_cleanup_origin` to the deployed app's reachable HTTPS origin. Use deployment-specific values for each Supabase project.
- The migration schedules the `purge-terminal-order-documents` job every minute. It calls the authenticated worker when there are pending files, including documents from orders that were already cancelled or expired before the migration.

## Password auth rate limits

Apply migration `20240101000156_password_auth_rate_limits.sql` before deploying the password auth actions. They use the existing server-only Supabase service role for attempt tracking. On self-hosted deployments, the reverse proxy must overwrite `X-Real-IP` and sanitize `X-Forwarded-For`, with direct access to the app blocked. On Vercel the app prefers the platform-supplied `X-Vercel-Forwarded-For` header.

## Messenger echo and photo sync

Apply `20240101000157_messenger_echoes_and_images.sql` before deploying the chat code. Keep the Page ID and access token pointed at the same Page and configure the webhook app secret. In the Meta Developer App's Messenger webhook settings, verify the Page is subscribed to `messages` and `message_echoes`.

Images are stored in the private `messenger-chat-images` bucket. The app accepts JPG, PNG, and WebP up to 5 MB and re-encodes supported images for delivery and previews. Staff can send one photo per message. Text drafts stay in the composer when sending a photo.
