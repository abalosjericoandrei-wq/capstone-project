create function public.is_on_call_technician(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.users u join public.roles r on r.id=u.role_id
    where u.id=p_user and r.slug='technician' and r.scope='staff');
$$;
create function public.can_access_service_appointment(p_branch uuid,p_assignee uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.current_user_can_access_branch(p_branch) or (
    p_assignee=auth.uid() and public.is_on_call_technician(auth.uid())
    and public.current_user_has_permission('service_appointments.work'));
$$;
revoke all on function public.is_on_call_technician(uuid),public.can_access_service_appointment(uuid,uuid) from public,anon;
grant execute on function public.is_on_call_technician(uuid),public.can_access_service_appointment(uuid,uuid) to authenticated;

-- Normalize both existing accounts and future role/branch changes. A technician
-- changing to a branch-specific role starts unassigned and has no branch access.
create function public.normalize_technician_branch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.is_on_call_technician(new.id) or exists(
    select 1 from public.roles where id=new.role_id and slug='technician' and scope='staff'
  ) then
    new.branch_id:=null;
  end if;
  return new;
end;
$$;
create trigger users_00_normalize_technician_branch before insert or update of role_id,branch_id on public.users
  for each row execute function public.normalize_technician_branch();
update public.users u set branch_id=null from public.roles r
where u.role_id=r.id and r.slug='technician' and r.scope='staff' and u.branch_id is not null;

-- Preserve installed validation and RPC signatures, modifying only appointment
-- branch predicates. Permissions, assignment ownership and state gates remain.
do $$
declare f record; body text;
begin
  for f in select oid from pg_proc where pronamespace='public'::regnamespace and
    proname in ('validate_service_appointment','guard_service_appointment_completion',
      'set_assigned_service_appointment_status','preview_staff_service_warranty',
      'service_warranty_details','start_service_warranty_review','review_service_warranty',
      'verify_service_warranty_purchase','link_service_warranty_unit',
      'service_appointment_technician_options','service_appointment_technician_names')
  loop
    body:=pg_get_functiondef(f.oid);
    if body like '%v_technician_branch is distinct from new.branch_id%' then
      body:=replace(body,'v_technician_branch is distinct from new.branch_id',
        '(v_technician_branch is distinct from new.branch_id and not public.is_on_call_technician(new.assigned_technician_id))');
    end if;
    body:=replace(body,'public.current_user_can_access_branch(a.branch_id)',
      'public.can_access_service_appointment(a.branch_id,a.assigned_technician_id)');
    body:=replace(body,'public.current_user_can_access_branch(old.branch_id)',
      'public.can_access_service_appointment(old.branch_id,old.assigned_technician_id)');
    if body like '%assigned_technician_id = auth.uid()%' then
      body:=replace(body,'public.current_user_can_access_branch(branch_id)',
        'public.can_access_service_appointment(branch_id,assigned_technician_id)');
    end if;
    body:=replace(body,'u.branch_id = p_branch_id',
      '(u.branch_id = p_branch_id or public.is_on_call_technician(u.id))');
    body:=replace(body,'public.current_user_can_access_branch(u.branch_id)',
      '(public.current_user_can_access_branch(u.branch_id) or public.is_on_call_technician(u.id))');
    execute body;
  end loop;
end;
$$;

do $$
declare p record; predicate text; check_predicate text;
begin
  for p in select polname,polrelid::regclass as relation,
      pg_get_expr(polqual,polrelid) as qual,pg_get_expr(polwithcheck,polrelid) as checks
    from pg_policy where polrelid in ('public.service_appointments'::regclass,
      'public.service_appointment_internal_notes'::regclass,'public.service_warranty_cases'::regclass)
  loop
    predicate:=replace(p.qual,'current_user_can_access_branch(a.branch_id)',
      'can_access_service_appointment(a.branch_id,a.assigned_technician_id)');
    check_predicate:=replace(p.checks,'current_user_can_access_branch(a.branch_id)',
      'can_access_service_appointment(a.branch_id,a.assigned_technician_id)');
    if p.relation='public.service_appointments'::regclass then
      predicate:=replace(predicate,'current_user_can_access_branch(branch_id)',
        'can_access_service_appointment(branch_id,assigned_technician_id)');
      check_predicate:=replace(check_predicate,'current_user_can_access_branch(branch_id)',
        'can_access_service_appointment(branch_id,assigned_technician_id)');
    end if;
    execute format('alter policy %I on %s %s %s',p.polname,p.relation,
      case when predicate is not null then 'using ('||predicate||')' else '' end,
      case when check_predicate is not null then 'with check ('||check_predicate||')' else '' end);
  end loop;
end;
$$;
-- Historical assignment options identify on-call staff explicitly.
do $$
declare body text;
begin
  body:=pg_get_functiondef('public.legacy_options()'::regprocedure);
  body:=replace(body,'''branch'',u.branch_id,''technician''',
    '''onCall'',public.is_on_call_technician(u.id),''branch'',u.branch_id,''technician''');
  execute body;
end;
$$;
notify pgrst,'reload schema';
