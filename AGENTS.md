<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Rules for this app

Keep this app organized so a beginner can read it.

- Stack: Next.js (App Router), TypeScript, Tailwind CSS. _(Update if using different tools)_
- Route paths and entry points go in `app/`. Valid public paths MUST contain a `page.tsx`.
- Shared visual pieces go in `components/`.
- Always use reusable components if applicable.
- Data fetching, `localStorage`, and external APIs go in `data/`.
- One job per file; no file over 300 lines.
- Before writing anything new, check `components/` and `data/` to see if it already exists.
- UI elements MUST be responsive; mobile-first layouts are mandatory.
- Apply caching on modules if needed.
- Keep edits minimal and scoped only to requested files.

#### Engineering Discipline & Simplicity Rules

- **Prefer simple, direct solutions**: Solve the stated requirement with the smallest, clearest code change possible. Do not introduce speculative abstractions, unused interfaces, wrapper layers, or premature generalization.
- **Keep existing patterns**: Match the repository's established conventions, file layout, naming, and validation patterns rather than inventing new frameworks or helpers.
- **Preserve safety and correctness**: Never skip input validation, authorization/RLS checks, row locks, transaction safety, or error handling for the sake of brevity.
- **Delete dead or redundant code**: When replacing behavior or fixing a bug, remove obsolete code paths rather than leaving unused fallbacks behind.
- **Minimal diff footprint**: Touch only the files required for the task and keep edits focused, readable, and easy to verify.

## NJET agent entry point

Noel & Jane E-bike Trading is a business capstone. One Next.js App Router app serves shoppers, sales, workshop, support and administration. Paths above are relative to `admin-app/`. Check `admin-app/AGENTS.md` there too. React, TypeScript, Tailwind, TanStack Query and Supabase Auth/Postgres/Storage/Realtime share one set of business records.

### Start small

1. Read this file before work. Identify the module, actor, route, data boundary and expected result.
2. Read only the relevant sections in [the module directory](docs/ai-handover/MODULES.md) and the guide below.
3. Check `git status --short`, HEAD and [current state](docs/ai-handover/CURRENT_STATE.md). Preserve existing local changes.
4. Open the named entry points, callers, validations, SQL and tests. Verify behavior against current code. Documentation describes a snapshot.
5. Expand to dependencies as needed. Avoid a repository-wide scan unless the task genuinely requires it.
6. Implement the smallest safe change. Verify affected workflows including failure paths. Update the handover in the same change.

### Task reading guide

| Task | Read after the module entry |
| --- | --- |
| First session | [Project](docs/ai-handover/PROJECT_OVERVIEW.md) and [architecture](docs/ai-handover/ARCHITECTURE.md) |
| Orders, inventory, receipts, legacy | [Rules](docs/ai-handover/BUSINESS_RULES.md) under Orders, Inventory and Historical data, then [database](docs/ai-handover/DATABASE.md) |
| Warranty, appointments, release | Warranty and Service appointments in the rules, RPCs in the database guide and [permissions](docs/ai-handover/PERMISSIONS.md) |
| UI | [UI guidelines](docs/ai-handover/UI_GUIDELINES.md) and neighboring implementation |
| Auth, roles, visibility | Permissions, architecture, route guard and corresponding RLS |
| Schema changes | Database, applicable rules, current migration status |
| Deploy, test, troubleshoot | [Development](docs/ai-handover/DEVELOPMENT.md) and current state |
| Understand a past decision | [Changelog](docs/ai-handover/CHANGELOG.md) and targeted Git history |

### Architecture and safe change boundaries

- `admin-app/app` holds route groups and handlers. Keep presentation in `components`, integrations and Server Actions in `data`, validation and calculations in `lib`, contracts in `types`.
- Check `supabase/migrations` in order. Later functions, policy changes, renamed helpers and dynamic SQL can supersede earlier definitions. Confirm the target environment separately.
- Prefer existing operations and shared components. Never introduce two authoritative copies of the same information. Preserve existing URLs, signatures and old rows where practical.
- Authorize the actual operation. Resolve effective permissions, staff/customer scope, branch and ownership server-side and in Postgres. Avoid role-name checks except established role-specific semantics such as on-call technicians.
- Client state, hidden routes, disabled controls and sidebar filtering cannot secure data. Keep service credentials server-only. Never paste secrets, session cookies, private identifiers, customer notes, identity documents or private URLs into documentation, fixtures or logs.
- Require explicit approval for production migrations, historical backfills and destructive operations. Preview and check conflicts first. Never invent missing history or silently reconcile records.
- Keep transactions atomic. Preserve audit, locks, idempotency, private Storage policies and old API compatibility. Review grants and search paths on privileged functions.
- Preserve static public reads where safe. Scope caches by viewer and branch. Clean up subscriptions. Avoid idle server refreshes and unnecessary prefetches.

### Domain guardrails

- Money uses PHP minor units in storage where named `_minor`. Preserve sale snapshots, payment transactions, refunds, financing and unresolved costs. Use Manila business dates.
- Confirm inventory through existing RPCs. Respect physical serial/motor pairs, batch costs and reservations. Never manipulate stock for document edits.
- Distinguish order status from fulfillment, payment and service status. Customer Releases is a gallery. Workshop settlement happens on the appointment.
- Both service modes go through ready for pickup. Assigned workers finish work. Authorized branch staff settle and confirm release.
- An on-call technician may work assigned jobs across branches. A missing branch never grants general access.
- Preserve original handover dates, independent coverage types and claim-date checks. An adverse assessment does not revoke coverage.
- Historical orders reuse existing orders, physical units and documents. No new live stock movements, duplicate revenue, automatic identity matches or restarted warranties.
- Respect the current single certificate per order and independent invoice. Preserve leading zeros.
- Prefer shared tables, right drawers, theme tokens, accessible controls, responsive layouts and visible single actions. Keep local drawer toggles off the global navigation progress bar.

### Verification and closeout

From `admin-app/` use `npm ci` for setup, `npm run dev` for local work, `npx tsc --noEmit`, `npm run lint`, relevant `node --test tests/legacy-data.spec.mjs`, `npm test` and `npm run build` as appropriate. Select the actual spec for the affected module. Check environment and browser prerequisites in Development. Use isolated test data. For UI check keyboard, narrow screens, dark/light themes and error states. For data changes test unauthorized, cross-branch, concurrent, stale and retry cases.

Report what changed, defect cause when applicable, important files, migrations and rollout requirements, checks actually run, remaining issues or assumptions and docs updated. Never imply an environment was migrated or verified from a local test.

### Keep this map useful

Update MODULES for entry points, BUSINESS_RULES for policy, DATABASE and PERMISSIONS for contracts and grants, UI_GUIDELINES for shared patterns, DEVELOPMENT for setup. Record significant changes once in CHANGELOG. Refresh CURRENT_STATE with date, tested revision, local differences and open verification. Keep the index short and link to sections. Verify paths, names, links and privacy before handing off.
