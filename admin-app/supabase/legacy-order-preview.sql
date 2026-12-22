-- Database owner only. Works before and after migrations 221–223.
-- Check the original paperwork before saving corrections in Historical data.
-- A reference alone does not prove an invoice or handover date.
begin transaction read only;
with docs as (
  select o.id,o.order_number,o.branch_id,l.reference,inv.invoice_no,i.id item_id,
    i.product_name,i.variant_name,i.product_type,i.quantity,i.variant_id,s.name subcategory,
    line->>'serial' original_identifiers,n,
    coalesce(nullif(trim(line->'units'->(n-1)->>'serial'),''),
      case when not (line ? 'units') and i.quantity=1 and trim(line->>'serial') ~ '^[a-zA-Z0-9._/-]{1,100}$'
      then trim(line->>'serial') end) serial,
    nullif(trim(line->'units'->(n-1)->>'motor'),'') motor,
    nullif(line->'units'->(n-1)->>'handover','') handover
  from public.legacy_entries l join public.orders o on o.legacy_id=l.id
  join public.order_items i on i.order_id=o.id
  left join public.order_invoices inv on inv.order_id=o.id
  left join public.product_variants v on v.id=i.variant_id
  left join public.products p on p.id=v.product_id
  left join public.product_subcategories s on s.id=p.subcategory_id and s.category_id=p.category_id
  cross join lateral jsonb_array_elements(l.details->'items') line
  cross join lateral generate_series(1,case when i.product_type='ebike' then i.quantity else 1 end) n
  where o.status='completed' and l.kind='order' and line->>'variant'=i.variant_id::text
), report as (
 select d.*,
   case when invoice_no=reference then 'Recorded'
     when invoice_no is not null or exists(select from public.order_invoices r where lower(r.invoice_no)=lower(reference))
       then 'Conflicting invoice — manual review'
     else 'Confirm reference is a receipt' end invoice_review,
   case when product_type<>'ebike' then 'Non-serialized'
     when exists(select from public.ebike_units b where
         (upper(b.serial_number)=upper(serial) or upper(b.motor_number)=upper(motor))
         and (b.order_item_id is distinct from item_id or b.branch_id<>d.branch_id or b.variant_id<>d.variant_id
           or b.status<>'sold' or upper(b.serial_number) is distinct from upper(serial)
           or upper(b.motor_number) is distinct from upper(motor))) then 'Identifier conflict — manual review'
     when serial is null then 'Verify serial and pairing'
     when motor is null then 'Missing motor'
     when handover is null then 'Missing original handover date'
     when coalesce(subcategory,'') !~* '^\s*[234]\s*wheels?\s*$' then 'Verify wheel category'
     when exists(select from public.ebike_units b join public.ebike_warranty_handovers h on h.unit_id=b.id
       where b.order_item_id=item_id and upper(b.serial_number)=upper(serial)
       and h.order_id=d.id and h.handover_on::text=handover) then 'Recorded'
     else 'Review association and handover' end unit_review
 from docs d
)
select *,count(*) over(partition by invoice_review,unit_review) as lines_in_group
from report order by (order_number in ('HIST-001041','HIST-000116')) desc,order_number,item_id,n;
commit;
