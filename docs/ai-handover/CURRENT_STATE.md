# Current state and next session

**Audit 2026-12-23 · branch `staging` · HEAD `fd97c5b088d0dcd445b17c75ec10fc20ef4e3d17`.** Working tree clean before handover. The order drawer, note and revised certificate migration are tracked at this commit. This task adds documentation only. Check `git status --short` and `git log -1` before using this snapshot.

### Local UI follow-up · 2026-12-23

Uncommitted Orders layout changes use content width and single-row scrollable status filters. Report screen charts wait for measurable dimensions. See [responsive conventions](UI_GUIDELINES.md#orders-responsive-layout). Isolated Chromium fixtures cover responsive states. Authenticated navigation and live cross-session delivery still need environment verification.

The uncommitted [appointment queue layout](UI_GUIDELINES.md#service-appointments-responsive-layout) reuses Orders status navigation. Local checks on fd97c5b plus working changes passed TypeScript, ESLint and 18 relevant tests. Chromium fixtures covered 320–1536px, simulated sidebar widths, both themes, status selection, search, filters, pagination and drawer focus. Verify authenticated data, live updates and uncached assessments separately.

## How to interpret status

Implemented means code, SQL or tests are present. Partial means a specific gap exists. Unverified means environment or end-to-end evidence is missing. No feature is classified as deployed or definitely undeployed from Git alone. No separate active feature branch, approved backlog or live issue tracker was established by this audit.

## Recent implementation review

Paths relative to `admin-app/`. Use [modules](MODULES.md) to resolve short component names and [decisions](CHANGELOG.md) for context.

| Area | Evidence and status |
| --- | --- |
| Original handover | Implemented in 199 and 214, `lib/validations/order-handover.ts` and release forms. Validate assigned units and wheel subcategory, record original coverage during completion. Review older missing records separately |
| Coverage and history | Implemented in 215–217, `WarrantyUnitPanel`, `OrderWarrantyHandover` and `WarrantyManagement`. Separate replacement/battery and maintenance status. History and approval depend on permission and record scope |
| Technician assessment | Implemented in `TechnicianMyTasks`, `StaffWarrantyPanel`, `WarrantyAssessmentFields`, `data/actions/service-warranty.ts`, 212 and 218–219. Routine vs detailed decisions, cross-branch assignments, decision gate and recommendation workflow |
| Warranty traffic | Mitigations in `data/appointments/task-warranty.ts` and `data/appointments/warranty-coverage.ts`. Error retry controls, targeted signals and subscription cleanup exist. Production request volume and access errors unverified |
| Settlement | Both service modes require staff release (202). Partial automatic default in `StaffAppointmentReleaseForm`. SQL 219 rejects incompatible covered outcomes |
| Missed visits | `MissedAppointmentNotice`, `data/actions/service-appointments.ts` and 220. Prior-day confirmed bookings only. Distinct from unfinished work |
| Historical sale | `components/admin/legacy/EntryForm.tsx` and 207–211,221–223. Original terms, optional invoice synchronization, paired serial/motor, historical handover, unresolved units and offline verification. Existing live data quality unknown |
| Order details | `OrderManager`, `OrderOverviewSections`, `HomeCreditOrderSummary`, `OrderPhoneVerification`. Full-width items and scoped historical notes via 224. No regular checkout customer-note field established |
| Certificate | `CompletedOrderDocuments`, `data/actions/order-documents.ts`, 225. Entry and corrections implemented for completed serialized sales. Existing schema uses one certificate per order. PDF storage supported, generation/printing incomplete |

## Deployment checkpoint

Tracked SQL runs through 225. The latest cluster under `admin-app/` is listed for comparison with the target, **not** as a list of unapplied migrations.

- `supabase/migrations/20240101000214_automatic_original_handovers.sql`
- `supabase/migrations/20240101000215_warranty_decisions.sql`
- `supabase/migrations/20240101000216_warranty_visibility.sql`
- `supabase/migrations/20240101000217_warranty_updates.sql`
- `supabase/migrations/20240101000218_on_call_warranty_gate.sql`
- `supabase/migrations/20240101000219_routine_warranty_assessments.sql`
- `supabase/migrations/20240101000220_missed_appointments.sql`
- `supabase/migrations/20240101000221_legacy_unit_records.sql`
- `supabase/migrations/20240101000222_sync_legacy_sales.sql`
- `supabase/migrations/20240101000223_offline_purchase_verification.sql`
- `supabase/migrations/20240101000224_staff_historical_order_note.sql`
- `supabase/migrations/20240101000225_order_certificate_management.sql`

Check 207–213 first for legacy, role and integration prerequisites. Verify roles/grants, function definitions and deployment ledger in each target, including any manually run SQL. No production schema inspection, migration or backfill was performed. A prior attempt at 225 reported SQLSTATE 23505 during unique index creation. Success of a subsequent deployment is unknown.

## Prioritized handoff

| Priority and problem | Next investigation and dependencies | Acceptance and blocker |
| --- | --- | --- |
| P0 · Schema drift and pre-existing duplicate certificate numbers | Check current 224–225 against target, run approved read-only certificate preview, inspect index and renamed helpers. See [database](DATABASE.md). Resolve only from original evidence | Existing conflicts preserved, new claims rejected, legitimate corrections possible, invoice unchanged. Requires authorized database visibility and approval before changes |
| P1 · Historical gaps | Inspect the three previews in [development](DEVELOPMENT.md). Compare linked order, legacy entry, documents, unit and handover. Verify saved notes automatically appear only for authorized staff | Produce counts and manual-review queue first. No fabricated numbers, stock effects or changed dates. No approved production repair batch established |
| P1 · Certificate changes may not invalidate another session | `data/commerce/admin-orders-client.ts` includes `order_certificates` in detail tables and `types/realtime.ts` permits it. `components/realtime/useRealtimeChanges.ts` filters through a runtime list that omits it. Check 048 and target publication | Test a save in one staff session and refresh in another without global polling. Confirm RLS. Runtime end-to-end behavior unverified |
| P1 · Settlement default ambiguity | Compare `components/admin/appointments/StaffAppointmentReleaseForm.tsx` and 219. Only covered repair selects warranty by default. Verify maintenance with and without extra charges, replacement, revocation and no-issues cases | Obtain approved mapping. Default only eligible cases, preserve explicit staff choice, pass paid/zero and revoked checks. No change requested by this documentation task |
| P1 · Live authorization and performance | Test assigned technician, other technician, branch seller and customer against 212,215–220,223. Inspect query failures, event bursts and reconnect in the browser | Correct access, no repeated failure loop or stale decisions. Needs isolated accounts, actual Realtime and telemetry. Task query has a 100-row limit in `data/appointments/queries.ts`. Validate large queues before claiming exhaustive counts |
| P2 · Certificate PDF and old files | Confirm whether a renderer is needed. Inspect 027–028,074,225 and document settings. A corrected number detaches outdated metadata. No automatic file deletion established | If approved, use the verified stored number and correct unit/customer data, protect files and reject missing identifiers. No confirmed renderer or approved cleanup policy |
| P2 · Very narrow layouts | `app/globals.css` sets a 360px minimum. Compare the historical form and storefront navigation at 320px and the 768px boundary | Previously observed 320px form overflow. Verify full-page overflow and chat clearance in Chromium before proposing any scoped fix |

## Test evidence and gaps

Earlier local work reported successful TypeScript, lint, 18 relevant Node tests and isolated Chromium drawer/form fixtures. The duplicate upgrade path was subsequently exercised in `tests/legacy-data.spec.mjs`. On 2026-12-23, responsive UI refinements for `/admin/products` (`ProductManager`, `ProductResults`, `WarrantyReturnsTab`, `WarrantyReturnCard`, `ProductDiscountsTab`) and `/admin/inventory` (`AdminInventoryView`, `InventoryValuationReport`, `globals.css`) passed isolated Chromium verification across 320px, 375px, 425px, 640px, 768px, 820px, 1024px (expanded/collapsed sidebar), 1280px (expanded/collapsed sidebar), and 1536px (expanded/collapsed sidebar) in light and dark modes with zero page overflow, zero table scroll overflow, zero wrapped currency values, and zero clipped actions. CDP `Audits.enable` reported 0 issues on the isolated rendered components; the user's reported DevTools issues were not reproducible without screenshots or an authenticated live runtime. These are local checks, not a fresh full build, authenticated browser run or production record check. The documentation audit checked tracked routes, symbols, package resolutions, SQL and test references, Markdown structure and links. No release operations. Before release repeat [development checks](DEVELOPMENT.md) at the candidate revision.
