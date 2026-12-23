# UI guidelines

All paths below start at `admin-app/`. The [module index](MODULES.md) points to working examples. Match adjacent views before inventing a new component. These conventions describe existing examples and the preferred direction for future work. They are not a claim that every older page has been converted.

## Tokens and primitives

- `app/globals.css` defines the dark variant, surface, border, muted, text, primary, destructive, focus and radius tokens. Background light/dark `#f4ede4` / `#14242b`, card `#fffdf9` / `#1c323b`, foreground `#264653` / `#f4ede4`, primary `#e76f51`, base radius 0.75rem. Reference tokens such as `bg-card`, `text-muted-foreground` and `border-border` rather than copying hex values. Use established action foregrounds and verify contrast.
- `app/layout.tsx` loads Geist Sans and Mono. Use existing page heading, small section title, `text-sm` body and `text-xs` metadata patterns. Prefer compact gaps of 2–4 spacing steps, subtle dividers and padding consistent with siblings. Reserve color for meaning.
- `components/ui/` includes `Input.tsx`, `Textarea.tsx`, `Select.tsx`, `SearchableSelect.tsx`, `DatePicker.tsx`, `PhilippineMobileInput.tsx`, `Button.tsx`, `ConfirmDialog.tsx`, `SmartLink.tsx`, `Toast.tsx` and `TablePagination.tsx`. Match text and select surfaces. Keep visible labels, linked help/error text, keyboard selection, clear disabled and loading states. Preserve numeric precision and string identifiers.
- Use `components/admin/AdminTable.tsx` and existing product/order rows. Keep filters separate from results, one toolbar primary action, results/count and pagination inside the table region. Use compact mobile representations when a wide row becomes unreadable. Show a lone Edit action directly. Avoid decorative icons, gradients, needless badges, repeated summaries and nested cards.
- Use semantic status text plus existing badge components, never color alone. Preserve the distinction between payment, order, fulfillment and coverage status. Use `formatPhp` in `lib/commerce.ts` and one timezone caption for grouped Manila timestamps.

## Orders responsive layout

In `components/admin/commerce/OrderResults.tsx`, measure the results container after sidebar and main padding. Below 40rem, stack labeled details. From 40rem, align customer, branch and total in three columns. Show the shared table only at 60rem of content and viewport lg or wider, since AdminTable uses lg internally. Keep the same status, source, required action and details callback across layouts. Allow header actions to wrap. Keep status navigation on one row. Check expanded and collapsed navigation, including the 1024px transition.

Use `components/admin/StatusNavigation.tsx` for single-select status filters with counts. Supply a group label, ordered tabs, counts, selected ID and change handler. Below `xl`, use `text-xs` for labels and counts with `px-2.5 py-1.5` and a 32px minimum height. At `xl` and above retain `text-sm`, `px-3` and 36px height. Use 44px minimum touch targets on coarse pointers at all widths. Keep `gap-1.5`, `rounded-md` and inset keyboard focus. Use native horizontal overflow and `scrollbar-hidden` only on the row. Reveal the selected button horizontally on selection and resize without moving the page. Orders keeps search full-width above branch and Filters below 36rem of filter content, then combines controls. The root width exception is scoped to the Orders filter and appointment workspace markers.

### Service appointments responsive layout

Keep the three workspace tabs separate from the nine queue filters in `StatusNavigation`. Wrap header actions as space narrows. Use the short search prompt below 23rem of input width and always name all searchable fields for assistive technology. Use labeled appointment cards through lg. Switch from one to two columns at 17rem and three at 40rem of results width. Show the shared table only at xl with at least 60rem of results width. Both layouts open the same drawer. Show only actual user-scoped cached warranty decisions. The queue indicates assessment presence only, so direct staff to details when the outcome is unavailable.

### Products & stock responsive layout (Non-sellable stocks and Discounts)

- `components/admin/commerce/ProductManager.tsx` keeps the primary underline tablist (`Product Catalog`, `Variants`, `Stocks`, `Non-sellable stocks`, `Discounts`, `Reviews`) on one scrollable row with `scrollbar-hidden`, `min-h-11` targets, keyboard arrow/Home/End navigation, and `useLayoutEffect` + `ResizeObserver` horizontal active-tab reveal without moving the page.
- `components/admin/commerce/ProductResults.tsx` renders labeled cards through `lg` (`xl:@min-[60rem]:hidden`), switching from 1 column (under `20rem` results width, e.g. `320px`) to 2 columns at `@min-[20rem]` and 3 columns at `@min-[40rem]` (`md`/`lg`), and shows `AdminTable` only at `xl` with at least `60rem` of content width (accounting for expanded/collapsed sidebar). Card headers keep `shrink-0` status badges top-right with `flex-wrap` safety on narrow screens.
- `WarrantyReturnsTab.tsx` and `ProductDiscountsTab.tsx` align `Select` controls to `Input` (`min-h-11` and `[&_label]:mb-1.5` so labels and control boxes sit flush), show leading `Search` icons, use shorter search placeholders below `17.5rem` of input width with `aria-description` naming searchable fields, and reuse `components/admin/StatusNavigation.tsx` for Discount status filters (`All`, `Active`, `Scheduled`, `Expired`, `Disabled`, plus `Exhausted` when present). `ReturnStatus` uses `whitespace-nowrap`; condition labels trim leading whitespace and capitalize for display without changing stored values.
- In Discounts desktop tables (`xl:@min-[60rem]`), keep `Coupon code`, discount values, redemptions, and validity period lines (`min-w-40 [&>span]:whitespace-nowrap`) single-line and legible while allowing long coupon codes/names to wrap cleanly without horizontal table overflow.

### Inventory valuation responsive layout

- `components/admin/commerce/AdminInventoryView.tsx` marks `data-inventory-workspace` (allowing `< 360px` viewports in `app/globals.css`) and keeps `space-y-4` spacing consistent with adjacent admin pages.
- `components/admin/commerce/InventoryValuationReport.tsx` uses `@container` breakpoints so layout responds to actual content width across expanded and collapsed sidebars.
- Mobile stacks the `min-h-11` Branch selector prominently above the explanatory copy in a subtle `bg-muted/50` box; at `@min-[40rem]` both sit side-by-side (`order-1` copy, `order-2` selector). Summary cards stack below `24rem` and sit side-by-side at `@min-[24rem]` with equal height and `whitespace-nowrap tabular-nums` peso formatting.
- Breakdown cards appear through `lg` (`xl:@min-[60rem]:hidden`) with 1 column below `20rem`, 2 at `@min-[20rem]`, and 3 at `@min-[34rem]` (`On hand`, `Known value`, `Known-cost units`). Identical variant names (case-insensitive trimmed) are suppressed so product names are not duplicated, and `unknown_cost_quantity` is surfaced clearly without combining it into known value. Desktop table shows at `xl` with at least `60rem` of content width.

In `components/admin/reports/ReportCharts.tsx`, measure the screen frame before rendering a chart. A hidden frame can report zero dimensions. Keep the fixed print copy independent.

## Drawers and forms

- `components/ui/Modal.tsx` supports right placement, center and bottom. Prefer right placement for admin details and add/edit flows. Use the existing header, title, close behavior and footer. With a footer, scroll the body independently. Without it the wrapper scrolls with a sticky header. Avoid adding another overflow area. Test focus return, Escape and background scrolling.
- Follow `components/admin/commerce/OrderManager.tsx` for local selection, preserving filters, page, scroll and pending state. A local drawer does not need a route push or global loader. Preserve genuine deep links and navigation feedback. Use `components/admin/admin-edit-form-state.ts` for unsaved changes and mark success only after persistence. Avoid nested forms, including confirmation dialogs.
- Group payment, fulfillment, contact, notes and line items by purpose. Use actual drawer width for responsive grids. Show only relevant fields. Separate Save actions for distinct document numbers. Preserve original photos and fallback sizing.
- `components/ui/NoteBlock.tsx` supports multiline content. `components/appointments/AppointmentConcern.tsx` supplies What needs attention. Historical order notes reuse the same presentation. A future customer order note should share the styling only if an authorized customer field exists. Do not relabel staff text.
- `WarrantyUnitPanel` groups physical identity, coverage and history. Keep independent statuses. `WarrantyAssessmentFields` is the model for conditional findings, charges and evidence. Routine inspection should remain short. See [rules](BUSINESS_RULES.md#warranty).

## Customer UI and checks

`components/layout/StorefrontMobileNavigation.tsx` uses five equal columns fixed at the bottom through 768px and hides above 768px. Preserve safe-area padding, chat clearance and single-item active indication. Check 320, 375, 390, 425, 640, 767, 768 and 769px as applicable. Verify document width as well as individual element overflow. See [known limitations](CURRENT_STATE.md).

Keep catalog image frames, title area and purchase controls aligned for available and unavailable products. Preserve accessible out-of-stock text and disabled actions. Use existing product image URL resolution and avoid new speculative prefetch.

For new work verify loading skeleton, no results, permission denied, error retry and stale mutation states. Use inline feedback for correction and Sonner for action outcomes. Keep forms usable after failure. Test keyboard-only operation, focus visibility, long identifiers, touch sizes and both themes. For printing check print media, page boundaries, repeated table headings and hidden controls. Do not infer PDF output from the screen layout.
