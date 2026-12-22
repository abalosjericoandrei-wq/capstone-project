begin;
-- An empty signal only. Read authorization is checked again by warranty_snapshot.
create function public.can_receive_warranty_change(topic text)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists (
   select from public.ebike_warranty_handovers h join public.orders o on o.id=h.order_id
   where h.unit_id=case when topic ~ '^warranty:[0-9a-f-]{36}$' and substring(topic from 10)
     ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then substring(topic from 10)::uuid end
   and o.status='completed' and (
     (public.current_user_has_permission('storefront.access') and o.customer_id=auth.uid()) or
     (public.current_user_has_permission('orders.manage') and public.current_user_can_access_branch(o.branch_id)) or
     exists(select from public.service_warranty_cases c join public.service_appointments a on a.id=c.appointment_id
       where c.original_order_id=o.id and public.original_warranty_unit(c.unit_id)=h.unit_id
       and public.can_access_service_appointment(a.branch_id,a.assigned_technician_id)
       and (public.current_user_has_permission('service_appointments.manage')
         or (a.assigned_technician_id=auth.uid() and public.current_user_has_permission('service_appointments.work'))))
   )
 )
$$;
revoke all on function public.can_receive_warranty_change(text) from public,anon;
grant execute on function public.can_receive_warranty_change(text) to authenticated;
create policy "Authorized warranty updates" on realtime.messages for select to authenticated
 using(extension='broadcast' and public.can_receive_warranty_change(realtime.topic()));

create function public.signal_warranty_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform realtime.send('{}','changed','warranty:'||new.unit_id,true);
 return new;
end;
$$;
revoke all on function public.signal_warranty_change() from public,anon,authenticated;
create trigger signal_warranty_change after insert on public.warranty_events
 for each row execute function public.signal_warranty_change();

-- Check the latest assessment again at release. Historical decisions without
-- an event retain the original release rules.
create function public.check_assessed_release() returns trigger language plpgsql security definer set search_path='' as $$
declare
 u uuid;
 latest uuid;
begin
 select public.original_warranty_unit(c.unit_id) into u from public.service_warranty_cases c where c.appointment_id=new.id;
 if u is null then return new; end if;
 perform 1 from public.ebike_units where id=u for update;
 select assessment into latest from public.warranty_events where unit_id=u and appointment_id=new.id
    and action in ('covered_repair','replacement_approved','paid_repair','further_review') order by id desc limit 1;
 if latest is not null and exists(
    select from public.warranty_events e cross join lateral public.unit_coverage(u,e.coverage) w
    where e.assessment=latest and (e.action in ('paid_repair','further_review') or w.status='Revoked')
 ) then raise exception 'Review the warranty decision before settling as covered.'; end if;
 return new;
end;
$$;
revoke all on function public.check_assessed_release() from public,anon,authenticated;
create trigger check_assessed_release before update of status on public.service_appointments
 for each row when (new.status='completed' and old.status='ready_for_pickup' and new.payment_outcome='warranty_covered')
 execute function public.check_assessed_release();
commit;
