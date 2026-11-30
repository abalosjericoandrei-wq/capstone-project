begin;

create table public.password_login_attempts (
  id uuid primary key default gen_random_uuid(),
  email text,
  ip inet,
  failed boolean not null default false,
  created_at timestamptz not null default now()
);

create index password_login_attempts_email_idx on public.password_login_attempts (email, created_at);
create index password_login_attempts_ip_idx on public.password_login_attempts (ip, created_at);
create index password_login_attempts_created_idx on public.password_login_attempts (created_at);

create table public.password_reset_cooldowns (
  email text primary key,
  requested_at timestamptz not null
);
create index password_reset_cooldowns_requested_idx on public.password_reset_cooldowns (requested_at);

alter table public.password_login_attempts enable row level security;
alter table public.password_reset_cooldowns enable row level security;
revoke all on public.password_login_attempts, public.password_reset_cooldowns from public, anon, authenticated;

-- Count in-flight attempts so concurrent requests cannot bypass either limit.
create function public.begin_password_login(p_email text, p_ip inet)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(p_email));
  v_since timestamptz;
  v_id uuid;
begin
  if v_email is null or v_email = '' or char_length(v_email) > 254 then
    raise exception 'Invalid login identifier.';
  end if;
  perform pg_advisory_xact_lock(156, hashtext(v_email));
  if p_ip is not null then
    p_ip := host(p_ip)::inet;
    perform pg_advisory_xact_lock(157, hashtext(host(p_ip)));
  end if;
  v_since := clock_timestamp() - interval '15 minutes';

  if (select count(*) from public.password_login_attempts where email = v_email and created_at > v_since) >= 5
    or (p_ip is not null and
      (select count(*) from public.password_login_attempts where ip = p_ip and created_at > v_since) >= 15) then
    return null;
  end if;

  insert into public.password_login_attempts (email, ip, created_at)
  values (v_email, p_ip, clock_timestamp()) returning id into v_id;
  return v_id;
end;
$$;

create function public.finish_password_login(p_attempt_id uuid, p_outcome text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
begin
  if p_outcome is null or p_outcome not in ('success', 'failed', 'ignored') then
    raise exception 'Invalid login outcome.';
  end if;
  select email into v_email from public.password_login_attempts where id = p_attempt_id;
  if not found or v_email is null then return; end if;
  perform pg_advisory_xact_lock(156, hashtext(v_email));

  if p_outcome = 'failed' then
    update public.password_login_attempts set failed = true where id = p_attempt_id;
  else
    delete from public.password_login_attempts where id = p_attempt_id and not failed;
    if found and p_outcome = 'success' then
      delete from public.password_login_attempts where email = v_email and failed and ip is null;
      -- A correct login clears account failures without forgiving IP abuse.
      update public.password_login_attempts set email = null where email = v_email and failed;
    end if;
  end if;
end;
$$;

create function public.reserve_password_reset(p_email text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(p_email));
begin
  if v_email is null or v_email = '' or char_length(v_email) > 254 then
    raise exception 'Invalid reset identifier.';
  end if;
  insert into public.password_reset_cooldowns as cooldown (email, requested_at)
  values (v_email, clock_timestamp())
  on conflict (email) do update set requested_at = clock_timestamp()
    where cooldown.requested_at <= clock_timestamp() - interval '60 seconds';
  return found;
end;
$$;

revoke all on function public.begin_password_login(text, inet), public.finish_password_login(uuid, text),
  public.reserve_password_reset(text) from public, anon, authenticated;
grant execute on function public.begin_password_login(text, inet), public.finish_password_login(uuid, text),
  public.reserve_password_reset(text) to service_role;

select cron.schedule('prune-password-auth-attempts', '*/15 * * * *', $job$
  delete from public.password_login_attempts where created_at <= now() - interval '15 minutes';
  delete from public.password_reset_cooldowns where requested_at <= now() - interval '60 seconds';
$job$);

notify pgrst, 'reload schema';
commit;
