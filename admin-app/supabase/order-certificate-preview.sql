-- Read only. Run as an authorized database administrator before migration 225.
-- Also safe after migration 225. Verify duplicates against original documents.
-- Never infer missing numbers. Include order IDs to distinguish affected records.
with review as (
  select o.id as order_id, o.order_number, c.certificate_number,
    coalesce(nullif(l.details->>'certificate',''),nullif(l.details->>'certificate_number','')) as legacy_number,
    count(c.id) over (partition by lower(btrim(c.certificate_number))) as uses
  from public.orders o
  left join public.order_certificates c on c.order_id=o.id
  left join public.legacy_entries l on l.id=o.legacy_id
  where c.id is not null or (o.legacy_id is not null and o.status='completed'
    and exists(select 1 from public.order_items i where i.order_id=o.id and i.product_type='ebike'))
)
select order_id,order_number,certificate_number,legacy_number,
  uses>1 as duplicate_number,
  certificate_number is null as missing_number,
  certificate_number='CO-'||order_number as possible_generated_number,
  legacy_number is not null and legacy_number is distinct from certificate_number as review_metadata
from review
where uses>1 or certificate_number is null or certificate_number='CO-'||order_number
   or (legacy_number is not null and legacy_number is distinct from certificate_number)
order by lower(btrim(certificate_number)),order_number;
