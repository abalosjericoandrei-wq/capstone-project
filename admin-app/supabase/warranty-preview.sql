-- Owner-only preview. This script does not apply the repair.
-- For existing handovers the original handover date wins, even if a
-- completion timestamp is absent. Only Ready rows are repair candidates.
begin transaction read only;
with candidates as (
 select r.*, h.handover_on, h.wheel_count
 from public.review_original_handovers() r
 left join public.ebike_warranty_handovers h on h.order_id=r.order_id and h.unit_id=r.unit_id
), dates as (
 select c.*, coalesce(handover_on,case when result='Ready' then start_on end) as original_date
 from candidates c
)
select o.order_number,d.order_id,d.item_id,d.unit_id,d.serial,d.result,
 d.original_date, public.service_warranty_deadline(d.original_date, coalesce(d.wheel_count,d.wheels)) replacement_deadline,
 (d.original_date + interval '2 years')::date maintenance_deadline
from dates d join public.orders o on o.id=d.order_id
order by o.order_number,d.item_id,d.unit_id;
commit;

-- After approval only, verify the historical catalog and original receipt
-- against the selected order. Use migration 214's owner-only repair RPC with
-- an explicit array of reviewed order IDs. Re-run this preview afterwards.
-- Legacy entries without physical assignments require manual reconciliation.
