begin;

-- Viewing and assessing inherit existing order/appointment rights.
insert into public.permissions(key,name,description,group_name,surface,sort_order) values
 ('warranty.history','View warranty history','Read authorized assessments and decisions.','Warranty','admin',130),
 ('warranty.recommend','Recommend revocation','Document a suspected policy violation during service.','Warranty','admin',131),
 ('warranty.review','Review recommendations','Review and reject recommendations. Approval also requires revocation rights.','Warranty','admin',132),
 ('warranty.revoke','Revoke warranty','Approve a documented violation and revoke the selected coverage.','Warranty','admin',133),
 ('warranty.reinstate','Reinstate warranty','Reverse a revocation without changing coverage dates.','Warranty','admin',134);
insert into public.role_permissions(role_id,permission_key)
select distinct r.id,p.key from public.roles r cross join public.permissions p
where r.scope='staff' and not r.is_full_access and p.group_name='Warranty' and (
 r.slug='admin' or (p.key='warranty.recommend' and r.slug='technician')
 or (p.key='warranty.history' and exists(select from public.role_permissions rp where rp.role_id=r.id
 and rp.permission_key in ('orders.manage','service_appointments.work','service_appointments.manage'))))
on conflict do nothing;

create table public.warranty_events(
 id bigint generated always as identity primary key,
 unit_id uuid not null references public.ebike_units,
 appointment_id uuid not null references public.service_appointments,
 coverage text not null check(coverage in ('replacement','maintenance')),
 action text not null check(action in ('covered_repair','replacement_approved','paid_repair','further_review','recommend','reject','revoke','reinstate')),
 parent_id bigint unique references public.warranty_events,
 assessment uuid,
 actor uuid, -- A historical decision may have lost its author to account deletion.
 happened_at timestamptz not null default clock_timestamp(),
 reason text not null check(length(btrim(reason)) between 1 and 1500),
 details jsonb not null default '{}',
 previous text not null, resulting text not null
);
create index warranty_events_unit on public.warranty_events(unit_id,coverage,id desc);
alter table public.warranty_events enable row level security;
revoke all on public.warranty_events from public,anon,authenticated;

create function public.original_warranty_unit(u uuid) returns uuid language sql stable set search_path='' as $$
 select coalesce((select original_unit_id from public.service_warranty_exchanges
 where replacement_unit_id=u and completed_at is not null),u)
$$;

create function public.unit_coverage(u uuid,k text)
returns table(start_on date,deadline date,status text,revocation bigint,revoked_at timestamptz)
language sql stable set search_path='' as $$
 select h.handover_on,d.ends,
 case when last.action='revoke' then 'Revoked'
      when (now() at time zone 'Asia/Manila')::date>d.ends then 'Expired' else 'Active' end,
 case when last.action='revoke' then last.id end,
 case when last.action='revoke' then last.happened_at end
 from public.ebike_warranty_handovers h
 cross join lateral (select case when k='maintenance' then (h.handover_on+interval '2 years')::date
 else public.service_warranty_deadline(h.handover_on,h.wheel_count) end ends) d
 left join lateral (select e.* from public.warranty_events e where e.unit_id=h.unit_id
 and e.coverage=k and e.action in ('revoke','reinstate') order by e.id desc limit 1) last on true
 where h.unit_id=u
$$;

create function public.audit_warranty_event() returns trigger language plpgsql set search_path='' as $$
begin
 insert into public.audit_logs(actor_id,action,table_name,record_id,new_data)
 values(auth.uid(),'insert',tg_table_name,new.id::text,to_jsonb(new)-'details'-'reason');
 return new;
end;
$$;
create trigger warranty_event_audit after insert on public.warranty_events
for each row execute function public.audit_warranty_event();

-- Preserve the last pre-migration assessment before any edit or serial correction.
-- Earlier decisions only had the replacement reporting window.
create function public.keep_prior_warranty_decision() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.unit_id is not null and old.decision<>'under_review' and old.decided_at is not null
   and not exists(select from public.warranty_events where appointment_id=old.appointment_id)
 then
   insert into public.warranty_events(unit_id,appointment_id,coverage,action,actor,happened_at,reason,previous,resulting)
   values(public.original_warranty_unit(old.unit_id),old.appointment_id,'replacement',old.decision,old.decided_by,
     old.decided_at,coalesce(nullif(btrim(old.decision_note),''),'Prior assessment'),'Unknown','Unknown');
 end if;
 return new;
end;
$$;
revoke all on function public.keep_prior_warranty_decision() from public,anon,authenticated;
create trigger keep_prior_warranty_decision before update of decision,unit_id on public.service_warranty_cases
 for each row execute function public.keep_prior_warranty_decision();

-- A case remains the source of truth for the current service decision.
alter function public.review_service_warranty(uuid,text,text) rename to apply_service_warranty_decision;
revoke all on function public.apply_service_warranty_decision(uuid,text,text) from public,anon,authenticated;

create function public.assess_warranty(p_appointment_id uuid,p_decision text,p_note text,
 p_types text[],p_details jsonb,p_recommend boolean,p_unit uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
 c public.service_warranty_cases;
 a public.service_appointments;
 u uuid;
 k text;
 w record;
 assessment_id uuid:=gen_random_uuid();
begin
 if p_types is null or cardinality(p_types) not between 1 and 2 or
    (select count(distinct x) from unnest(p_types) x where x in ('maintenance','replacement'))<>cardinality(p_types)
    or jsonb_typeof(p_details) is distinct from 'object' or octet_length(p_details::text)>12000 then
   raise exception 'Choose applicable coverage and check assessment details.';
 end if;
 if exists(select from jsonb_each(p_details) where jsonb_typeof(value)<>'string'
   or key not in ('policy','evidence','findings','violation') or length(value #>> '{}')>1500)
 then raise exception 'Invalid assessment details.'; end if;
 if p_decision='replacement_approved' and p_types<>array['replacement'] then
   raise exception 'Replacement requires replacement and battery coverage.';
 end if;
 if p_recommend and (not coalesce(public.current_user_has_permission('warranty.recommend'),false)
    or p_decision not in ('paid_repair','further_review')
    or coalesce(length(btrim(p_details->>'findings')),0)<10 or coalesce(length(btrim(p_details->>'violation')),0)<5) then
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
   if p_recommend or p_decision in ('covered_repair','replacement_approved') then raise exception 'Verify the purchased unit first.'; end if;
   return;
 end if;
 perform 1 from public.ebike_units where id=u for update;
 foreach k in array p_types loop
   select * into w from public.unit_coverage(u,k);
   if p_decision in ('covered_repair','replacement_approved') and (w.start_on is null or w.status='Revoked'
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
     p_details||jsonb_build_object('issue',a.issue_description),coalesce(w.status,'Unknown'),coalesce(w.status,'Unknown'),assessment_id
   from unnest(case when p_recommend then array[p_decision,'recommend'] else array[p_decision] end) x;
 end loop;
end;
$$;

create function public.review_service_warranty(p_appointment_id uuid,p_decision text,p_note text)
returns void language sql security definer set search_path='' as $$
 select public.assess_warranty(p_appointment_id,p_decision,p_note,array['replacement'],'{}',false,null)
$$;

-- Serialize against assessment, relinking, and other decisions. A recommendation
-- has exactly one terminal review. Approval and revocation are a single operation.
create function public.decide_warranty(p_ids bigint[],p_action text,p_reason text,p_confirm boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
 e public.warranty_events;
 a public.service_appointments;
 w record;
 u uuid;
 outcome text;
begin
 if auth.uid() is null or p_confirm is distinct from true or p_action is null or
  p_action not in ('revoke','reject','reinstate') or coalesce(length(btrim(p_reason)),0) not between 5 and 1500
  or coalesce(cardinality(p_ids),0) not between 1 and 2 or
  (select count(*) from public.warranty_events where id=any(p_ids))<>cardinality(p_ids)
  or not coalesce(public.current_user_has_permission('warranty.history') and
    case when p_action='reinstate' then public.current_user_has_permission('warranty.reinstate')
    else public.current_user_has_permission('warranty.review') and
    (p_action='reject' or public.current_user_has_permission('warranty.revoke')) end,false)
 then raise exception 'Check permissions, selected decisions and reason.'; end if;
 for e in select * from public.warranty_events where id=any(p_ids) order by appointment_id,id loop
   if u is not null and u<>e.unit_id then raise exception 'Choose one bike.'; end if;
   u:=e.unit_id;
   select * into a from public.service_appointments where id=e.appointment_id for update;
   if not coalesce(public.current_user_can_access_branch(a.branch_id) and
    (public.current_user_has_permission('service_appointments.manage') or exists(
     select from public.orders o join public.ebike_warranty_handovers h on o.id=h.order_id
     where h.unit_id=u and public.current_user_has_permission('orders.manage')
     and public.current_user_can_access_branch(o.branch_id))),false)
   then raise exception 'Unauthorized review.'; end if;
   perform 1 from public.ebike_units where id=u for update;
   select * into w from public.unit_coverage(u,e.coverage);
   if exists(select from public.warranty_events where parent_id=e.id) or
      (p_action='reinstate' and (e.action<>'revoke' or w.revocation is distinct from e.id)) or
      (p_action<>'reinstate' and (e.action<>'recommend' or e.actor=auth.uid())) or
      (p_action='revoke' and (w.status is distinct from 'Active' or exists(
        select from public.warranty_events later where later.appointment_id=e.appointment_id and later.id>e.id
         and later.assessment is not null and later.assessment<>e.assessment) or not exists(
        select from public.service_warranty_cases c where c.appointment_id=a.id
        and public.original_warranty_unit(c.unit_id)=u and c.decision in ('paid_repair','further_review'))))
   then raise exception 'Decision unavailable. Check the current assessment and reviewer.'; end if;
   outcome:=case when p_action='revoke' then 'Revoked' when p_action='reject' then w.status
    when (now() at time zone 'Asia/Manila')::date>w.deadline then 'Expired' else 'Active' end;
   insert into public.warranty_events(unit_id,appointment_id,coverage,action,parent_id,actor,reason,previous,resulting)
   values(u,e.appointment_id,e.coverage,p_action,e.id,auth.uid(),btrim(p_reason),w.status,outcome);
 end loop;
end;
$$;

-- Preserve original request date eligibility, but block a revoked replacement
-- at receipt, reservation and handover. Releasing a reservation stays possible.
create function public.guard_exchange_coverage() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and new.replacement_unit_id is null then return new; end if;
 perform 1 from public.ebike_units where id=new.original_unit_id for update;
 if exists(select from public.unit_coverage(new.original_unit_id,'replacement') where status='Revoked')
 then raise exception 'Replacement warranty revoked.'; end if;
 return new;
end;
$$;
create trigger guard_exchange_coverage before insert or update of replacement_unit_id,completed_at
 on public.service_warranty_exchanges for each row execute function public.guard_exchange_coverage();

revoke all on function public.original_warranty_unit(uuid),public.unit_coverage(uuid,text),
 public.guard_exchange_coverage(),public.audit_warranty_event(),public.assess_warranty(uuid,text,text,text[],jsonb,boolean,uuid),
 public.review_service_warranty(uuid,text,text),public.decide_warranty(bigint[],text,text,boolean) from public,anon,authenticated;
grant execute on function public.assess_warranty(uuid,text,text,text[],jsonb,boolean,uuid),
 public.review_service_warranty(uuid,text,text),public.decide_warranty(bigint[],text,text,boolean) to authenticated;
commit;
