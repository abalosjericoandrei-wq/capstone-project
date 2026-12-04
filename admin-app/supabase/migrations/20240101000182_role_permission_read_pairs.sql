-- Only cataloged read permissions on the same surface form a pair.
create or replace function public.validate_role_permission_set(
  p_scope text,
  p_permission_keys text[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_keys text[] := coalesce(p_permission_keys, '{}'::text[]);
begin
  if p_scope not in ('staff', 'customer') then
    raise exception 'Invalid role scope.';
  end if;

  if exists (
    select 1
    from unnest(v_keys) as k(permission_key)
    where not exists (
      select 1 from public.permissions p where p.key = k.permission_key
    )
  ) then
    raise exception 'One or more permissions do not exist.';
  end if;

  if exists (
    select 1
    from unnest(v_keys) as k(permission_key)
    join public.permissions p on p.key = k.permission_key
    where (p_scope = 'staff' and p.surface <> 'admin')
       or (p_scope = 'customer' and p.surface <> 'storefront')
  ) then
    raise exception 'Permissions must match the role scope.';
  end if;

  if p_scope = 'staff' and not ('admin.access' = any(v_keys)) then
    raise exception 'Staff roles must include admin.access.';
  end if;

  if p_scope = 'customer' and not ('storefront.access' = any(v_keys)) then
    raise exception 'Customer roles must include storefront.access.';
  end if;

  if exists (
    select 1
    from public.permissions manage
    join public.permissions read
      on read.key = regexp_replace(manage.key, '\.manage$', '.read')
     and read.surface = manage.surface
    where manage.key = any(v_keys)
      and manage.key like '%.manage'
      and not (read.key = any(v_keys))
  ) then
    raise exception 'Manage permissions require the matching read permission.';
  end if;
end;
$$;
