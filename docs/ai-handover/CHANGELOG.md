# Implementation and decision history

Selected Git anchors through [the audited revision](CURRENT_STATE.md). Dates indicate commits where shown. Migration filenames encode ordering, not deployment dates. Use `git show --stat HASH` and the [module directory](MODULES.md) for detail.

| Git anchor | Durable change and regression to avoid |
| --- | --- |
| `71308b1` | Costed stock entry and review tabs. Missing historical costs remain distinct from zero. SQL 189–191 |
| `7a3d00e` | Session and portal separation. Preserve local logout, protected destinations and customer/staff boundaries. Check current login paths rather than copying older URLs |
| `3308e61` | Guided workshop stages, assessment gate and weekly scheduling. Later 202 supersedes the old direct home-service completion branch |
| `1dfc657` | Order queue, fulfillment and pagination. SQL 198–201. Avoid reintroducing manual processing and model-name wheel guesses |
| `acff34c` | Appointment pagination and checkout face framing. Distinguish queue paging from assigned-task and schedule reads |
| `a6b996b`, `1d64a15` | Server CPU and rendering work. Verify request initiators before adding new refreshes |
| `ddaa770`, `88f80f8` · 2026-12-21 | Admin settings, chat toggle, order and workshop layout, product tables and drawers. Look for shared primitives first |
| `252a4f6`, `f0860de`, `da8b17f` · 2026-12-22 | Help, catalog, roles, customer order detail and product presentation |
| `0de7bca` · 2026-12-22 | Original handover and warranty presentation. Use release transaction and original-unit history rather than new manual activation controls |
| `e773359` · 2026-12-22 | Inspection requirements and warranty decisions. Check 215–219 for the latest conditional checks and role separation |
| `9f9694f` · 2026-12-22 | Missed bookings and historical encoding. SQL 220–223 distinguishes absence, offline identity and dated purchase evidence |
| `fd97c5b` · 2026-12-22 | Order details, staff-only notes and sales documents. SQL 224–225. Preserve pre-existing duplicate numbers for review and keep invoice and certificate independent |

## Superseded assumptions

- SQL 187 is historical context for start processing. Check 198 and current order actions before using old preconditions.
- SQL 193 alone is insufficient for current technician transitions. Read 202,212 and 220.
- `recordWarrantyHandoverAction` remains exported in `data/actions/service-warranty.ts` without a component caller found in the audit. Old manual handover and review helper names still appear in migrations and actions. Their presence is not evidence of a current UI step. Verify callers.
- SQL 074's generated fallback is unsuitable for new historical identifiers. Use the 225 wrapper. An existing storage bucket or template table does not prove certificate printing works.
- Prior prompts, branch names and Git commit subjects do not establish production state.

Add one row for a significant behavior change with a verified anchor, decision, dependency and affected contract. Track active risks only in CURRENT_STATE.
