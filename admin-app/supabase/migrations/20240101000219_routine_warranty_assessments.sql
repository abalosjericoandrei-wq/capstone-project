begin;

alter table public.service_warranty_cases drop constraint service_warranty_cases_decision_check,
 add constraint service_warranty_cases_decision_check check(decision in
 ('under_review','no_issues','covered_maintenance','covered_repair','replacement_approved','paid_repair','further_review'));

-- An inspection or quote need not claim a particular warranty.
-- Preserve private findings on unlinked cases without inventing a physical unit.
alter table public.warranty_events alter column unit_id drop not null,
 add constraint warranty_event_unit_required check(unit_id is not null or coverage='none'),
 drop constraint warranty_events_action_check,
 drop constraint warranty_events_coverage_check,
 add constraint warranty_events_action_check check(action in ('no_issues','covered_maintenance','covered_repair',
 'replacement_approved','paid_repair','further_review','recommend','reject','revoke','reinstate')),
 add constraint warranty_events_coverage_check check(coverage in ('replacement','maintenance')
 or (coverage='none' and action in ('no_issues','paid_repair','further_review')));

create or replace function public.apply_service_warranty_decision(p_appointment_id uuid, p_decision text, p_note text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'You do not have permission to review warranty assessments.';
  end if;
  if p_decision is null or p_decision not in ('no_issues','covered_maintenance','covered_repair', 'replacement_approved', 'paid_repair', 'further_review')
    or p_note is null or char_length(btrim(p_note)) not between 1 and 1500 then
    raise exception 'Choose a decision and explain the outcome.';
  end if;

  perform 1 from public.service_appointments a
  where a.id = p_appointment_id and public.can_access_service_appointment(a.branch_id,a.assigned_technician_id)
    and a.status in ('in_service', 'ready_for_pickup') and (public.current_user_has_permission('service_appointments.manage') or (a.assigned_technician_id = auth.uid() and public.current_user_has_permission('service_appointments.work'))) for update;
  if not found then raise exception 'Warranty decisions require an accessible appointment in service or ready for pickup.'; end if;

  update public.service_warranty_cases c
  set decision = p_decision, decision_note = btrim(p_note), decided_at = now(), decided_by = auth.uid()
  from public.service_appointments a
  where c.appointment_id = p_appointment_id and a.id = c.appointment_id
    and public.can_access_service_appointment(a.branch_id,a.assigned_technician_id) and a.status in ('in_service', 'ready_for_pickup')
    and c.replacement_serial is null and (p_decision <> 'replacement_approved' or exists (
      select 1 from public.ebike_units e where e.id = c.unit_id and e.status = 'sold'
    ));
  if not found then raise exception 'The appointment is not eligible for that decision.'; end if;
end;
$$;

create or replace function public.assess_warranty(p_appointment_id uuid,p_decision text,p_note text,
 p_types text[],p_details jsonb,p_recommend boolean,p_unit uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
 c public.service_warranty_cases;
 a public.service_appointments;
 u uuid;
 k text;
 w record;
 assessment_id uuid:=gen_random_uuid();
 routine boolean;
begin
 if p_recommend is null then raise exception 'Specify the recommendation state.'; end if;
 if p_types is null or cardinality(p_types) not between 1 and 2 or
    (select count(distinct x) from unnest(p_types) x where x in ('maintenance','replacement','none'))<>cardinality(p_types)
    or jsonb_typeof(p_details) is distinct from 'object' or octet_length(p_details::text)>12000 then
   raise exception 'Choose applicable coverage and check assessment details.';
 end if;
 if exists(select from jsonb_each(p_details) where jsonb_typeof(value)<>'string'
   or key not in ('policy','evidence','findings','violation','additional','charge') or length(value #>> '{}')>1500)
 then raise exception 'Invalid assessment details.'; end if;
 if p_decision='replacement_approved' and p_types<>array['replacement'] then
   raise exception 'Replacement requires replacement and battery coverage.';
 end if;
 if 'none'=any(p_types) and (cardinality(p_types)<>1 or p_recommend
    or p_decision not in ('no_issues','paid_repair','further_review')) then
   raise exception 'Choose applicable coverage.';
 end if;
 if p_decision='no_issues' and p_types<>array['none'] then raise exception 'Inspection is not a claim.'; end if;
 if p_decision='covered_maintenance' and p_types<>array['maintenance'] then
   raise exception 'Maintenance requires maintenance coverage.';
 end if;
 if p_details ? 'additional' and (p_decision<>'covered_maintenance' or p_details->>'additional' not in ('issues','charges','exception','charged_exception')) then
   raise exception 'Invalid maintenance details.';
 end if;
 if p_decision='paid_repair' or p_details->>'additional' in ('charges','charged_exception') then
   if coalesce(p_details->>'charge','') !~ '^[0-9]{1,9}([.][0-9]{1,2})?$' or (p_details->>'charge')::numeric<=0 then
     raise exception 'Enter the proposed charge in PHP.';
   end if;
 elsif p_details ? 'charge' then raise exception 'Unexpected charge.'; end if;
 if (p_details->>'additional' in ('exception','charged_exception') or p_recommend) and coalesce(p_details->>'evidence','') !~ '[^[:space:]]' then
   raise exception 'Provide supporting evidence.';
 end if;
 routine:=p_decision='no_issues' or (p_decision='covered_maintenance' and not (p_details ? 'additional'));
 if not routine and coalesce(p_details->>'findings','') !~ '[^[:space:]]' then raise exception 'Enter inspection findings.'; end if;
 if coalesce(p_note,'') !~ '[^[:space:]]' then
   if not routine then raise exception 'Explain the decision to the customer.'; end if;
   p_note:=case when p_decision='no_issues' then 'No issues were found during the inspection.'
    else 'The requested maintenance service is eligible under the maintenance warranty.' end;
 end if;
 if p_recommend and (not coalesce(public.current_user_has_permission('warranty.recommend'),false)
    or p_decision <> 'further_review'
    or coalesce(length(regexp_replace(p_details->>'findings','[[:space:]]+',' ','g')),0)<10 or coalesce(length(regexp_replace(p_details->>'violation','[[:space:]]+',' ','g')),0)<5) then
   raise exception 'A recommendation requires permission, detailed findings and a policy violation reason.';
 end if;
 select * into a from public.service_appointments where id=p_appointment_id
   and public.can_access_service_appointment(branch_id,assigned_technician_id)
   and (public.current_user_has_permission('service_appointments.manage')
     or (assigned_technician_id=auth.uid() and public.current_user_has_permission('service_appointments.work'))) for update;
 if not found then raise exception 'Unauthorized assessment.'; end if;
 select * into c from public.service_warranty_cases where appointment_id=a.id for update;
 u:=public.original_warranty_unit(c.unit_id);
 if p_unit is not null and c.unit_id is distinct from p_unit then raise exception 'Refresh the verified unit.'; end if;
 perform public.apply_service_warranty_decision(p_appointment_id,p_decision,p_note);
 if u is null then
   if p_recommend or p_decision in ('covered_maintenance','covered_repair','replacement_approved') then raise exception 'Verify the purchased unit first.'; end if;
   if p_types<>array['none'] then raise exception 'Verify the purchased unit first.'; end if;
 end if;
 perform 1 from public.ebike_units where id=u for update;
 foreach k in array p_types loop
   select * into w from public.unit_coverage(u,k) where k <> 'none';
   if p_decision in ('covered_maintenance','covered_repair','replacement_approved') and (w.start_on is null or w.status='Revoked'
      or (c.submitted_at at time zone 'Asia/Manila')::date not between w.start_on and w.deadline) then
      raise exception 'Coverage unavailable for this claim date or revoked.';
   end if;
   if p_recommend and (w.status is distinct from 'Active' or exists(
     select from public.warranty_events e where e.unit_id=u and e.coverage=k and e.action='recommend'
     and not exists(select from public.warranty_events r where r.parent_id=e.id))) then
     raise exception 'Coverage is unavailable or a recommendation is already pending.';
   end if;
   insert into public.warranty_events(unit_id,appointment_id,coverage,action,actor,reason,details,previous,resulting,assessment)
   select u,a.id,k,x,auth.uid(),case when x='recommend' then p_details->>'violation' else p_note end,
     p_details||jsonb_build_object('issue',a.issue_description),coalesce(w.status,'Unchanged'),coalesce(w.status,'Unchanged'),assessment_id
   from unnest(case when p_recommend then array[p_decision,'recommend'] else array[p_decision] end) x;
 end loop;
end;
$$;

create or replace function public.service_appointment_requires_warranty_decision(p_appointment_id uuid)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_decision text;
begin
  if not exists (
    select 1 from public.service_appointments a
    where a.id = p_appointment_id and auth.uid() is not null
      and public.can_access_service_appointment(a.branch_id, a.assigned_technician_id)
      and (public.current_user_has_permission('service_appointments.manage')
        or (a.assigned_technician_id = auth.uid()
          and public.current_user_has_permission('service_appointments.work')))
  ) then
    raise exception 'This appointment is unavailable or outside your warranty access.';
  end if;

  select c.decision into v_decision from public.service_warranty_cases c
  where c.appointment_id = p_appointment_id;
  if found then
    return v_decision is null or v_decision not in ('no_issues','covered_maintenance','covered_repair','paid_repair','replacement_approved','further_review');
  end if;

  return exists (
    select 1 from public.preview_staff_service_warranty(p_appointment_id) as candidate
    where candidate.serial is not null
  );
end;
$$;

create or replace function public.check_assessed_release() returns trigger language plpgsql security definer set search_path='' as $$
declare
 u uuid;
 latest uuid;
begin
 select public.original_warranty_unit(c.unit_id) into u from public.service_warranty_cases c where c.appointment_id=new.id;
 if u is null then return new; end if;
 perform 1 from public.ebike_units where id=u for update;
 select assessment into latest from public.warranty_events where unit_id=u and appointment_id=new.id
    and action in ('no_issues','covered_maintenance','covered_repair','replacement_approved','paid_repair','further_review') order by id desc limit 1;
 if latest is not null and exists(
    select from public.warranty_events e cross join lateral public.unit_coverage(u,e.coverage) w
    where e.assessment=latest and (e.action in ('no_issues','paid_repair','further_review') or e.details->>'additional' in ('charges','charged_exception') or w.status='Revoked')
 ) then raise exception 'Review the warranty decision before settling as covered.'; end if;
 return new;
end;
$$;
create or replace function public.signal_warranty_change() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.unit_id is not null then
   perform realtime.send('{}','changed','warranty:'||new.unit_id,true);
 end if;
 return new;
end;
$$;
commit;
