# Development and release runbook

Start at [root instructions](../../AGENTS.md). Commands below assume the repository root initially. See `admin-app/README.md` for integration setup. Cross-check route paths in [modules](MODULES.md) and migration names on disk. Some older README references omit digits, including the cleanup migration. Use `admin-app/supabase/migrations/20240101000155_purge_terminal_order_documents.sql`.

## Local setup

Use Git, Node 22 matching CI, npm, a browser and an isolated Supabase project or compatible local Supabase stack. PGlite tests provide fixtures for selected functions, not a complete deployment.

```powershell
Set-Location admin-app
npm ci
npx playwright install chromium
npm run dev
```

Before starting the app, create a private `admin-app/.env.local` using `admin-app/.env.example` as a names-only checklist and authorized development values. Do not overwrite an existing file. Configure Auth callback and confirmation redirects for localhost and each deployed origin. Never put real credentials, personal records or private documents in Git. Do not log the environment.

## Environment names

| Names | Use |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Project endpoint and public browser key. Inspect config precedence and test setup. Public keys still require RLS |
| `NEXT_PUBLIC_SITE_URL`, `CUSTOMER_EMAIL_SITE_URL`, `NEXT_PUBLIC_VERCEL_URL`, `VERCEL_URL`, `VERCEL` | Site origins, email links and platform detection. Verify HTTPS callback/redirect origins separately |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only privileged operations including maintenance. Never expose through public variables |
| `ORDER_DOCUMENT_CLEANUP_SECRET`, `SUPPORT_CHAT_RECOVERY_SECRET` | Internal cleanup authorization and chat recovery. Configure corresponding external jobs securely |
| `BREVO_API_KEY`, `BREVO_SENDER_EMAIL` | Transactional mail and approved sender |
| `SMS_GATEWAY_USERNAME`, `SMS_GATEWAY_PASSWORD`, `PHONE_VERIFICATION_HMAC_SECRET` | SMS and verification integrity |
| `META_VERIFY_TOKEN`, `META_PAGE_ACCESS_TOKEN`, `META_PAGE_ID`, `META_APP_SECRET` | Messenger webhook, page API and signature verification |
| `NEXT_PUBLIC_META_PAGE_USERNAME`, `NEXT_PUBLIC_META_PAGE_ID` | Public page identity |
| `DELIVERY_OSRM_URL`, `ALLOWED_DEV_ORIGINS` | Routing override and local dev origins |
| `E2E_USER_EMAIL`, `E2E_USER_PASSWORD`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` | Dedicated test accounts only |
| `E2E_RELEASE`, `E2E_RELEASE_APPOINTMENT_ID`, `E2E_RELEASE_CUSTOMER_ID`, `E2E_STANDARD_APPOINTMENT_REFERENCE`, `E2E_WARRANTY_APPOINTMENT_ID`, `E2E_WARRANTY_APPOINTMENT_REFERENCE`, `E2E_WARRANTY_ORDER_NUMBER` | Optional isolated release/browser fixtures. Check test guards and CI before enabling |

Some names are optional or platform-provided. Never prefix a secret with `NEXT_PUBLIC_`. Review the actual consumer if a name is absent from the example.

## Verification commands

Run inside `admin-app/`. Pick the relevant test files from the module index. Running the full script may contact the configured backend. Confirm target and test identities first.

```powershell
npx tsc --noEmit
npm run lint
node --test tests/legacy-data.spec.mjs
node --test tests/appointment-work-and-release.spec.mjs tests/service-warranty.spec.mjs
node --test tests/*.spec.mjs
npx playwright test --list
npx playwright test tests/smoke.spec.ts
npm test
npm run build
npm start
```

`npm test` chains Node tests then Playwright. `npm start` serves an already built production bundle. Playwright uses one worker, localhost port 3000 and the dev server. Check `playwright.config.ts` for release-mode loopback protection. Run authenticated release checks only with the designated isolated fixture setup in `.github/workflows/ci.yml`. Do not bypass the guard. Report skipped tests. CI on main/staging uses npm ci, Chromium with dependencies, lint, TypeScript, tests, browser summary and build. The separate verification job runs on staging push or manual dispatch. Check actual CI results before claiming a green build.

## Database and deployment

1. Identify the target project and schema state without printing secrets. Inspect migration history, actual function signatures, privileges, RLS, publication membership and bucket policies. An existing deployed database can differ from both Git and a local fixture.
2. Read dependencies in order, especially function renames and dynamic patches. Use a disposable local database with the required Supabase schemas, extensions and roles. Avoid indiscriminately running demo seeds, cleanup, role normalization or data repair scripts. Use the team's approved SQL workflow. No one-command production migration is assumed.
3. Run the scoped tests against an isolated upgrade and clean initial state. Inspect `admin-app/supabase/legacy-order-preview.sql`, `admin-app/supabase/warranty-preview.sql` and `admin-app/supabase/order-certificate-preview.sql` before any repair. Use authorized read-only access. Report counts and conflicts without copying customer rows. A preview never authorizes a write.
4. Staging requires separate credentials, a reviewed schema rollout and matching web revision. Check `admin-app/next.config.ts`, `admin-app/proxy.ts` and Vercel project settings. Confirm root directory, Node runtime, public build variables, server secrets, callback URLs, external webhooks, cleanup origin and scheduled jobs. No tracked vercel.json or production promotion automation was established.
5. **Get explicit approval for production migrations, destructive work and historical backfills.** Confirm backup/recovery plan, compatible old clients, schema cache and rollback path. Apply only reviewed outstanding changes in order. Never replay a committed migration solely because a UI request failed.
6. Verify customer and staff login, branch denial, public pages, order details, permissions, task scope, live reconnection and reports. Use approved test records. Check errors, cache headers, route classification, request frequency and Active CPU separately. Avoid live transactions as smoke tests.

## Troubleshooting

| Symptom | Investigation |
| --- | --- |
| Missing RPC or PGRST202 | Compare named parameters, overloads, role grants, target project, SQL version and PostgREST schema cache. Refresh schema metadata after a verified deploy. Never fix with blanket grants |
| Migration 225 duplicate index | Check for normalized duplicates with certificate preview. Inspect partial application first. Current SQL preserves conflicts, see [database](DATABASE.md). Never assign a guessed replacement |
| Warranty lookup repeats | Check query keys, retry settings, active task, channel disposal, error state and private topic authorization. Test idle, hidden, reconnect and manual retry |
| Access denied | Compare effective scope, permission, branch and ownership with route guard, query, RLS and RPC. A branchless technician is expected. Check refreshed session after role changes |
| Historical note or unit missing | Verify legacy linkage, eligibility, actual stored note, pair, handover and 221–225. Do not search by name only |
| Double scroll or global loader | Inspect modal footer mode, nested overflow, root lock and router calls. Retain local selection, avoid nested forms |
| Stale details | Compare RPC return with query-key scope, invalidation, runtime table list and publication. Test two sessions. Do not substitute unconditional router refresh |
| Build or browser failure | Check working directory, lockfile, Node version, public environment, font/network access, installed browser and existing port use. Separate infrastructure failures from regressions |
