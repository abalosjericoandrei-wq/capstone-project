import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {PGlite} from '@electric-sql/pglite';
test('technicians access assigned appointments across branches without general branch access',async t=>{
const db=new PGlite();t.after(()=>db.close());
await db.exec(`
create role anon; create role authenticated; create schema auth;
create function auth.uid() returns uuid language sql as 'select current_setting(''test.actor'')::uuid';
create table roles(id uuid,slug text,scope text,is_full_access boolean);
create table users(id uuid,role_id uuid,branch_id uuid);
create table role_permissions(role_id uuid,permission_key text);
create table service_appointments(id uuid,branch_id uuid,assigned_technician_id uuid,status text,scheduled_at timestamptz,preferred_start_at timestamptz);
create table service_appointment_internal_notes(appointment_id uuid);
create table service_warranty_cases(appointment_id uuid);
create function current_user_can_access_branch(uuid) returns boolean language sql stable security definer as
'select exists(select 1 from public.users where id=auth.uid() and branch_id=$1)';
create function current_user_has_permission(text) returns boolean language sql stable security definer as
'select exists(select 1 from public.users u join public.role_permissions p on p.role_id=u.role_id where u.id=auth.uid() and p.permission_key=$1)';
create function legacy_options() returns jsonb language sql as 'select ''{}''::jsonb';
alter table service_appointments enable row level security;
grant select on service_appointments to authenticated;
create policy assigned on service_appointments for select to authenticated using (
public.current_user_can_access_branch(branch_id) and assigned_technician_id=auth.uid());
insert into roles values('00000000-0000-4000-8000-000000000001','technician','staff',false),('00000000-0000-4000-8000-000000000002','sales','staff',false);
insert into users values('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000010'),('00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000010');
insert into role_permissions values('00000000-0000-4000-8000-000000000001','service_appointments.work');
insert into service_appointments values
('00000000-0000-4000-8000-000000000020','00000000-0000-4000-8000-000000000010','00000000-0000-4000-8000-000000000003','confirmed','2026-12-20T02:00Z',null),
('00000000-0000-4000-8000-000000000021','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000003','confirmed','2026-12-20T02:00Z',null),
('00000000-0000-4000-8000-000000000022','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000004','confirmed','2026-12-20T03:00Z',null);
select set_config('test.actor','00000000-0000-4000-8000-000000000003',false);
`);
await db.exec(await readFile('supabase/migrations/20240101000212_on_call_technicians.sql','utf8'));
assert.equal((await db.query("select branch_id from public.users where id='00000000-0000-4000-8000-000000000003'")).rows[0].branch_id,null);
await db.exec('set role authenticated');
assert.equal((await db.query('select count(*)::int n from service_appointments')).rows[0].n,2);
assert.equal((await db.query("select current_user_can_access_branch('00000000-0000-4000-8000-000000000011') ok")).rows[0].ok,false);
await db.exec('reset role');
const source=await readFile('supabase/migrations/20240101000171_service_appointment_slot_capacity.sql','utf8');
await db.exec(source.slice(source.indexOf('create function public.service_appointment_slot_is_booked'),source.indexOf('drop function')));
assert.equal((await db.query("select service_appointment_slot_is_booked('2026-12-20T02:15Z','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000003',null) ok")).rows[0].ok,true);
await db.exec("update users set role_id='00000000-0000-4000-8000-000000000002' where id='00000000-0000-4000-8000-000000000003'");
assert.equal((await db.query("select can_access_service_appointment('00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000003') ok")).rows[0].ok,false);
await db.exec("select set_config('test.actor','00000000-0000-4000-8000-000000000004',false)");
assert.equal((await db.query("select current_user_can_access_branch('00000000-0000-4000-8000-000000000010') ok")).rows[0].ok,true);
assert.equal((await db.query("select current_user_can_access_branch('00000000-0000-4000-8000-000000000011') ok")).rows[0].ok,false);
});
