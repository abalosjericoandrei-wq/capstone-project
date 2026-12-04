begin;

-- A unit may appear on many historical transfers. The composite primary key
-- still prevents duplicates within one transfer item.
alter table public.branch_transfer_units
  drop constraint branch_transfer_units_unit_id_key;
create index branch_transfer_units_unit_idx on public.branch_transfer_units (unit_id);

-- The unit row is the active assignment. This conditional UPDATE takes the
-- row lock before inserting a history row and rejects stale or competing claims.
do $$
declare
  v_function text := pg_get_functiondef(
    'public.dispatch_branch_transfer(uuid,uuid,jsonb,text)'::regprocedure
  );
  v_old text := 'and order_item_id is null;';
begin
  if position(v_old in v_function) = 0 then
    raise exception 'Could not safely update the serialized transfer availability check.';
  end if;
  execute replace(v_function, v_old, 'and order_item_id is null and transfer_id is null;');
end;
$$;

notify pgrst, 'reload schema';
commit;