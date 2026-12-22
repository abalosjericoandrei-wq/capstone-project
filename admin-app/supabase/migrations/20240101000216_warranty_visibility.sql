begin;
-- No event rows, staff names or private evidence in the customer projection.
create function public.warranty_snapshot(p_scope text,p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare
 a public.service_appointments;
 target uuid;
 matched record;
 history boolean:=false;
 manager boolean:=false;
begin
 if auth.uid() is null then return '[]'; end if;
 if p_scope='appointment' then
   select * into a from public.service_appointments where id=p_id and
     public.can_access_service_appointment(branch_id,assigned_technician_id)
     and (public.current_user_has_permission('service_appointments.manage') or
      (assigned_technician_id=auth.uid() and public.current_user_has_permission('service_appointments.work')));
   if not found then return '[]'; end if;
   manager:=public.current_user_has_permission('service_appointments.manage') and public.current_user_can_access_branch(a.branch_id);
   select public.original_warranty_unit(unit_id) into target from public.service_warranty_cases where appointment_id=a.id;
   if target is null then
     select * into matched from public.preview_staff_service_warranty(a.id);
     if matched.serial is null then return '[]'; end if;
     select h.unit_id into target from public.ebike_warranty_handovers h join public.orders o on o.id=h.order_id
      where o.customer_id=a.customer_id and o.order_number=matched.order_number and
        (h.original_serial=matched.serial or exists(select from public.completed_warranty_replacement_units r
        where public.original_warranty_unit(r.unit_id)=h.unit_id and r.serial_number=matched.serial));
   end if;
 elsif p_scope='order' then
   manager:=true;
   if not coalesce(public.current_user_has_permission('orders.manage'),false) then return '[]'; end if;
 elsif p_scope='customer' then
   if not coalesce(public.current_user_has_permission('storefront.access'),false) then return '[]'; end if;
 else return '[]';
 end if;
 history:=p_scope<>'customer' and public.current_user_has_permission('warranty.history');
 return coalesce((
 select jsonb_agg(jsonb_build_object(
   'id',h.unit_id,'model',i.product_name,'variant',i.variant_name,'serial',h.original_serial,
   'start',h.handover_on,'wheels',h.wheel_count,'order',o.order_number,
   'automatic',h.recorded_at=o.completed_at and h.handover_on=(o.completed_at at time zone 'Asia/Manila')::date,
   'coverages',(select jsonb_agg(jsonb_build_object('type',k,'deadline',w.deadline,'status',w.status,'revoked',w.revoked_at))
      from unnest(array['replacement','maintenance']) k cross join lateral public.unit_coverage(h.unit_id,k) w),
   'events',case when history then coalesce((
     select jsonb_agg(jsonb_build_object(
       'id',e.id,'type',e.coverage,'action',e.action,'reason',e.reason,'details',e.details,
       'appointment',s.appointment_number,'actor',usr.full_name,'at',e.happened_at,
       'previous',e.previous,'result',e.resulting,'parent',e.parent_id,
       'reviewable',e.id>0 and manager and public.current_user_can_access_branch(s.branch_id)
          and (e.action='revoke' or e.actor<>auth.uid()) and not exists(select from public.warranty_events r where r.parent_id=e.id)
     ) order by e.id desc) from (
       select * from public.warranty_events where unit_id=h.unit_id
       union all
       select 0::bigint,h.unit_id,c.appointment_id,'replacement',c.decision,null::bigint,null::uuid,
         c.decided_by,c.decided_at,coalesce(c.decision_note,'Prior assessment'),'{}'::jsonb,'Unknown','Unknown'
       from public.service_warranty_cases c where c.original_order_id=o.id
         and public.original_warranty_unit(c.unit_id)=h.unit_id and c.decision<>'under_review'
         and c.decided_at is not null and not exists(select from public.warranty_events old where old.appointment_id=c.appointment_id)
     ) e
     join public.service_appointments s on s.id=e.appointment_id
     left join public.users usr on usr.id=e.actor
     where e.unit_id=h.unit_id and ((manager and public.current_user_can_access_branch(s.branch_id))
       or (p_scope='appointment' and s.id=a.id))
   ),'[]') else '[]'::jsonb end,
   'exchange',case when history then (select jsonb_build_object('received',x.received_at,'reserved',x.reserved_at,
      'completed',x.completed_at,'serial',b.serial_number)
      from public.service_warranty_exchanges x left join public.ebike_units b on b.id=x.replacement_unit_id
      where x.original_unit_id=h.unit_id and ((manager and public.current_user_can_access_branch(x.branch_id))
        or (p_scope='appointment' and x.appointment_id=a.id))) end
 ) order by h.original_serial)
 from public.ebike_warranty_handovers h join public.orders o on o.id=h.order_id
 join public.ebike_units b on b.id=h.unit_id join public.order_items i on i.id=b.order_item_id and i.order_id=o.id
 where o.status='completed' and i.product_type='ebike' and (
   (p_scope='appointment' and h.unit_id=target and o.customer_id=a.customer_id)
   or (p_scope='customer' and o.id=p_id and o.customer_id=auth.uid())
   or (p_scope='order' and o.id=p_id and public.current_user_can_access_branch(o.branch_id))
 )), '[]'::jsonb);
end;
$$;
revoke all on function public.warranty_snapshot(text,uuid) from public,anon;
grant execute on function public.warranty_snapshot(text,uuid) to authenticated;
notify pgrst,'reload schema';
commit;
