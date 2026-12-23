# Business rules

Unless labeled policy, gap or unverified, rules describe repository behavior. They do not attest to deployment. Paths start at `admin-app/`. SQL references point to [database](DATABASE.md). Match component names through [modules](MODULES.md). See [permissions](PERMISSIONS.md) before exposing any operation.

## Orders

- Online checkout uses `data/actions/commerce-checkout.ts`, `data/commerce/checkout-pricing.ts` and SQL 089,098–101,169–176. Validate buyer, branch, stock, quote, required privacy/terms/return acceptance, payment, proof and submission identity again on the server. Preserve retries and the selected branch. An online source and an online payment method are different dimensions.
- Counter sales use `data/actions/walk-in-sales.ts` with separate cash/online and Home Credit paths. Record the original tender, agreement, discounts and chosen physical units. Check the RPC result before retrying an uncertain submission. A recorded walk-in phone is not proof of ownership.
- Queue semantics in `lib/order-queue.ts` and `data/commerce/admin-orders.ts` use Pending for `awaiting_confirmation` and `awaiting_payment`. Waiting on the buyer differs from staff review. Confirmed and For Pickup / Delivery both use `confirmed`, split by `fulfillment_status`. Completed uses `completed`, Cancelled includes `cancelled` and `expired`. All keeps other filters. Preserve older view aliases and date semantics. Default 25, maximum 50 per page. Counts cover the filtered set.
- Awaiting payment can proceed to review with payment evidence or expire. Awaiting confirmation can be confirmed after checks. Cancellable open orders can be cancelled with a reason. Review reservation release and branch transfer separately in 164. Never reopen terminal orders by a generic update. 198 removes the manual start-processing gate. Older processing timestamps must not block work.
- Check required ID and proof approvals, pending manual phone verification and physical bike assignments before confirmation. Selfies are advisory comparisons and may remain pending. Rejection and reupload must refer to the correct file version. See `data/actions/order-documents.ts`, `data/actions/order-physical-units.ts`, 154,161–164,183–186. Never bypass a gate by changing the next-step hint.
- Confirmation reserves inventory. Changing a confirmed unit uses the reassignment operation. `pickup` can become `ready_for_pickup`, `delivery` can become `out_for_delivery`. A permitted counter shortcut can combine release with completion. Preserve rider/tracking fields. Completed is `fulfilled`. Require settlement and handover through 199 and 214, including stale assignment checks. Fulfillment labels are not order statuses.
- `cash`, `online` and `home_credit` are checkout methods. Preserve provider, reference, reservation, downpayment, collections, refund and remaining balance independently. Pre-confirmation collections do not complete a sale. Home Credit uses pickup, agreement number, actual downpayment, term and monthly payment. Financed balance is not a cash receipt. See `data/actions/commerce-order-completion.ts`, `data/actions/commerce-admin.ts`, 038,146,199.
- Customer cancellation reasons and status emails differ from private staff notes. Releasing reservations, cancelling and replacing a sold unit have different inventory consequences. Use the dedicated workflows, including terminal document cleanup (155).

### Sales documents

`components/admin/commerce/CompletedOrderDocuments.tsx`, `data/actions/order-documents.ts`, 027,074,224–225. Completed orders show one receipt print action. An invoice and an ownership certificate are independent text identifiers. Trim surrounding whitespace, preserve zeros and letters, enforce 1–80 printable characters. Saving one must not overwrite the other.

The schema issues **one certificate per order**, even with several bikes. No accessory-only control. All e-bike quantities must match sold units with serial and motor numbers before saving. A stale expected number must fail. Correcting a number invalidates old PDF metadata without deleting the Storage file. The audit trigger remains. The app has no working certificate renderer or print route. Never substitute the order number or invoice.

## Inventory

- `ProductCatalogTab`, `ProductVariantsTab` and SQL 014,020–021,102. Product groups variants. SKU, price, active state, image and specifications can vary. Counts include inactive variants. Use variant image then product fallback. Current catalog prices cannot replace historical snapshots.
- `InventoryReceiptForm`, `BranchInventorySection`, `data/actions/commerce-stock-admin.ts`, SQL 065–069,189–190. Record supplier price above zero and allocate shared costs through receipt logic. Positive nonserialized adjustments require cost of at least one centavo. Known cost can prefill. Deductions consume existing batches. Unknown old cost differs from explicit zero.
- Track each physical e-bike by paired serial and motor. Check duplicate identifiers independently. Branch, active reservation and transfer state affect sellable quantity. A branch transfer goes from `in_transit` to `received` at the authorized destination. Preserve the transfer lines, unit links and movement history (015–017,165).
- Availability, sale-time cost allocation and sold status have distinct timing. Don't decrement twice at confirmation and release. Valuation uses remaining inventory, not retail prices. Neither document corrections nor historical encoding are stock receipts.
- `WarrantyReturnsTab`, `lib/warranty-returns.ts`, 124–132. Original returned units follow non-sellable disposition history. Reserve eligible replacement inventory under the exchange token. Reject stale selections. Preserve original ownership and handover relationships.

## Warranty

### Start and duration

`lib/service-warranty.ts`, `lib/validations/order-handover.ts`, SQL 121,199,214–216,221–223.

| Coverage | Start | Deadline |
| --- | --- | --- |
| Replacement and battery, 2 wheels | Original handover | +7 days |
| Replacement and battery, 3 or 4 wheels | Original handover | +3 calendar months |
| Maintenance, all eligible wheels | Original handover | +2 years |

Derive wheel count from the linked product subcategory, never model-name guesses. Live release validates units and wheel counts, using the Manila completion day. Historical recognition needs the original documented handover. Missing evidence remains pending. Replacement lineage uses `original_warranty_unit`. Neither an exchange, document edit, reinstatement nor later import restarts the clock.

`unit_coverage` computes Active, Expired or Revoked independently. The window includes the deadline. The claim date uses the case submission date in Manila. Current status alone cannot decide a past claim. Check the verified purchase, selected coverage, claim date, present revocation and inspection findings.

### Assessment and approval

- `StaffWarrantyPanel`, `WarrantyAssessmentFields`, `data/actions/service-warranty.ts`, 218–219. Keep purchase verification separate from a claim decision. Allow assessment while `in_service` or `ready_for_pickup`. Completed history is for reference. Purchased-unit eligibility or an existing unresolved case can block finishing. Do not block unrelated jobs solely because a model looks like an e-bike.
- `no_issues` means inspection without a claim. `covered_maintenance` selects maintenance. Both are routine when maintenance has no additional condition. Default customer explanation is allowed for routine work. `covered_repair` needs eligible coverage. `replacement_approved` requires replacement coverage. `paid_repair` needs a positive proposed charge. `further_review` records an unresolved outcome. The latter counts as a recorded decision, not free coverage.
- Nonroutine decisions need findings and a customer explanation. Additional charges require positive amounts. Exceptions and revocation recommendations require supporting evidence. Keep detailed event data and policy violation rationale separate from the customer decision note. Use viewer-specific `warranty_snapshot` projections.
- **A rejected claim does not revoke coverage.** `decide_warranty` reviews a recommendation from another actor. Check history access, scoped record, current event, required confirmation, reason and permissions. Reject leaves coverage unchanged. Approval explicitly revokes selected active coverage. Reinstatement targets the current revocation and reevaluates the original deadline. Preserve the event trail. Review gates in 215 and [permissions](PERMISSIONS.md).
- `StaffWarrantyExchange` and `data/actions/warranty-exchange.ts` require a separate authorized physical transaction. Approval alone does not transfer ownership or dispose of stock. Recheck revoked replacement coverage before exchange.

## Service appointments

`data/actions/service-appointments.ts`, `lib/validations/service-appointments.ts`, `data/appointments/queries.ts`, SQL 040–046,171,193,197,202,212,218–220.

1. Customers request a branch visit or home service. Staff can create bookings. Capture branch, bike, concern, contact and applicable location. Preferred date is distinct from confirmed schedule. Internal notes are separate.
2. `requested → confirmed` requires a valid schedule and assignment as enforced by the current validator. Review branch hours, closures, capacity and technician conflicts across branches. Rescheduling must revalidate availability and preserve ownership. Requested or confirmed can cancel through allowed actions. Review pending customer cancellation requests.
3. Assigned worker starts `confirmed → in_service` and records work. On-call technicians need no permanent branch. They still need the actual assignment and work permission.
4. `in_service → ready_for_pickup` for **both** modes requires a 3–2000 character trimmed summary, optional replaced parts and applicable warranty decision. Stamp work completion and worker. A parts description does not authorize a new stock transaction.
5. Authorized branch staff move `ready_for_pickup → completed` after payment and release or on-site handover. Store final total, payment outcome, actor and release time. Paid requires positive matching amount and method. `warranty_covered` and `no_charge` require zero amounts and no payment details. Covered settlement rejects incompatible latest assessments, extra charges or revoked coverage. No-charge and warranty-covered differ.
6. `StaffAppointmentReleaseForm` currently defaults to covered only for `covered_repair`, otherwise paid unless staff select another outcome. **Needs confirmation** for routine maintenance and other outcomes. A proposed charge is not proof of collection.
7. `confirmed → no_show` is a deliberate action after the scheduled Manila day, subject to authority and no pending cancellation. Do not change schedule, assignee or amounts in that action. An overdue in-progress repair stays in service. Never infer absence from elapsed time alone.

## Historical data

`components/admin/legacy/EntryForm.tsx`, `data/actions/legacy.ts`, `lib/validations/legacy.ts`, SQL 207–211 and 221–225.

- Full-access users encode original dates before the configured cutoff. Preserve receipt/reference, actual completion, business date, branch, customer snapshot, quantities, price, per-item discount, nullable cost, payment dates and financing terms. Keep encoding timestamp separate.
- `legacy_entries` links to normal order or appointment records. Revenue belongs to the original period. Never insert a second sale to correct a document. Use revision checks. Existing invoice mismatches require review.
- Check the receipt option only for an actual invoice. A non-receipt reference can identify the entry. The original certificate is optional. Save through the same authoritative certificate operation. No second copy in historical JSON.
- Record serial and motor per unit. Incomplete identification or handover may leave unresolved warranty information. Valid pairs create linked sold history without live inventory intake. Preserve verified pairs. Review partial, conflicting and offline purchases against original documents.
- Never link offline customers solely by name or phone. Use authorized offline verification with serial, receipt and explicit confirmation. Keep `details.notes` staff-only through 224. Regular checkout customer-note storage was not established. Never substitute CRM, payment or assessment text.
- Use the previews in [development](DEVELOPMENT.md) before proposing any repair. Missing evidence stays missing.

## Other operations

| Domain | Implemented boundary and evidence |
| --- | --- |
| Discounts | Automatic and coupon targeting, dates, enabled state, limits and redemption lifecycle. Public updates signal changes without exposing order history. Recheck at checkout and walk-in. `data/actions/product-discounts.ts`, 085–091,145,192 |
| Branches and delivery | Maintain branch coordinates separately from workshop hours. Inside Cavite uses product-type flat rates. Outside uses base plus distance from an eligible crossing. Verify non-expressway gateways, preserve estimated distance flags and quote checks. `data/commerce/delivery-routing.ts`, 172–176 |
| CRM and chat | Scope customer notes and follow-ups by permission and branch. Guest recovery, account ownership and staff conversations differ. Preserve message visibility, unread state and Messenger toggle. `data/crm/client.ts`, `data/actions/support-chat.ts`, 077–084,118–120,137–138,157–160,179–181,213 |
| Customer releases | Gallery submissions and approval are separate from order completion and service settlement. Scope uploader and publication. `data/commerce/customer-releases.ts`, 142,148 |
| Reviews | Pending, published, rejected. Moderation preserves records. Public queries expose published reviews only. Respect anonymous display and verified purchase. `data/commerce/product-reviews-client.ts`, 092–097,143–144,191 |
| Reporting | Sales use completion dates, other orders use placement dates, collections/refunds use transaction dates. Preserve comparison filters, outstanding financing, snapshot cost completeness and refund restrictions. Only fill missing completed line costs under lock. Require explicit zero confirmation. Never rewrite inventory, payments or totals. `data/actions/order-sales-report.ts`, `data/actions/order-item-costs.ts`, 055–069,203–206 |
| Accounts and alerts | Preserve verified phone ownership, MFA and session invalidation. Keep in-app recipient visibility separate from transactional email. Avoid duplicate sends on retries. `data/actions/profile.ts`, `data/email/`, 071–072,113–116,149–150,152–153 |
