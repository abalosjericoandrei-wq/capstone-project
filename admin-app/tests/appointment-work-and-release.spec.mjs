import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('migration enforces pickup and release gates and permits pending warranty review', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$
      select nullif(current_setting('test.uid', true), '')::uuid
    $$;
    create function public.current_user_has_permission(text) returns boolean language sql as $$
      select $1 = any(string_to_array(current_setting('test.permission', true), ','))
    $$;
    create function public.current_user_can_access_branch(uuid) returns boolean language sql as $$
      select coalesce($1::text = current_setting('test.branch', true), false)
    $$;
    create table public.users (id uuid primary key, full_name text);
    create table public.service_appointments (
      id uuid primary key, customer_id uuid, branch_id uuid, assigned_technician_id uuid,
      service_mode text, status text, bike_serial_number text, created_at timestamptz,
      scheduled_at timestamptz, estimate_minor integer, final_total_minor integer
    );
    create table public.service_warranty_cases (
      appointment_id uuid primary key, submitted_at timestamptz, unit_id uuid, replacement_serial text,
      original_order_id uuid, original_serial text,
      decision text, decision_note text, decided_at timestamptz, decided_by uuid, replacement_handover_on date
    );
    create table public.service_warranty_exchanges (appointment_id uuid primary key);
    create table public.orders (id uuid, customer_id uuid, status text, order_number text);
    create table public.order_items (id uuid, order_id uuid, product_type text, product_name text);
    create table public.ebike_units (id uuid, order_item_id uuid, status text, serial_number text);
    create table public.ebike_warranty_handovers (unit_id uuid, order_id uuid, handover_on date, wheel_count smallint);
    create table public.completed_warranty_replacement_units (unit_id uuid, order_id uuid, serial_number text, product_name text, customer_id uuid);
    create function public.service_warranty_deadline(date, smallint) returns date language sql as $$ select $1 + 7 $$;
    create function public.link_service_warranty_unit(uuid, text) returns void language plpgsql as $$ begin return; end; $$;
    create function public.set_assigned_service_appointment_status(uuid, text) returns boolean language sql as $$ select true $$;
  `);
  const migration = new URL('../supabase/migrations/20240101000193_service_appointment_work_and_release.sql', import.meta.url);
  await db.exec(await readFile(migration, 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000194_allow_warranty_serial_corrections.sql', import.meta.url), 'utf8'));
  const grants = await db.query(`select
    has_function_privilege('anon', 'public.preview_staff_service_warranty(uuid)', 'execute') as anon_preview,
    has_function_privilege('authenticated', 'public.set_assigned_service_appointment_status(uuid,text,text,text)', 'execute') as staff_work`);
  assert.deepEqual(grants.rows, [{ anon_preview: false, staff_work: true }]);

  const ids = Array.from({ length: 7 }, (_, i) => '00000000-0000-4000-8000-00000000000' + (i + 1));
  const [tech, staff, branch, job, order, item, unit] = ids;
  const actor = async (id, permission, accessBranch = branch) => db.query(
    "select set_config('test.uid', $1, false), set_config('test.permission', $2, false), set_config('test.branch', $3, false)",
    [id, permission, accessBranch],
  );
  await db.query('insert into users (id) values ($1), ($2)', [tech, staff]);
  await db.query("insert into service_appointments (id, customer_id, branch_id, service_mode, status, created_at, bike_serial_number) values ($1, $2, $3, 'branch_visit', 'requested', '2026-12-04', 'MATCH')", [job, staff, branch]);
  await db.query("insert into orders values ($1, $2, 'completed', 'NJET-1')", [order, staff]);
  await db.query("insert into order_items values ($1, $2, 'ebike', 'Cruiser')", [item, order]);
  await db.query("insert into ebike_units values ($1, $2, 'sold', 'MATCH')", [unit, item]);
  await db.query("insert into ebike_warranty_handovers values ($1, $2, '2026-12-01', 2)", [unit, order]);

  await actor(staff, 'service_appointments.manage', job);
  assert.deepEqual((await db.query('select * from preview_staff_service_warranty($1)', [job])).rows, []);
  await actor(staff, 'service_appointments.manage');
  assert.equal((await db.query('select timing from preview_staff_service_warranty($1)', [job])).rows[0].timing, 'within_window');
  assert.equal((await db.query('select appointment_id from service_warranty_cases')).rows.length, 0);
  await db.query('select start_service_warranty_review($1)', [job]);
  await db.query("select review_service_warranty($1, 'covered_repair', 'Confirmed coverage')", [job]);
  const link = (serial) => db.query('select link_service_warranty_unit($1, $2)', [job, serial]);
  await link('MATCH');
  await link('MATCH');
  assert.equal((await db.query('select decision from service_warranty_cases')).rows[0].decision, 'covered_repair');
  await db.query("insert into ebike_units values ($1, $2, 'sold', 'CORRECT')", [tech, item]);
  await assert.rejects(db.query("select link_service_warranty_unit($1, 'CORRECT', false)", [job]), /already verified/);
  await link('CORRECT');
  assert.deepEqual((await db.query('select decision, decision_note, original_serial from service_warranty_cases')).rows, [
    { decision: 'under_review', decision_note: null, original_serial: 'CORRECT' },
  ]);
  await db.query('insert into service_warranty_exchanges values ($1)', [job]);
  await assert.rejects(link('MATCH'), /locked after a warranty exchange/);
  await db.query("update service_appointments set status = 'in_service', assigned_technician_id = $2 where id = $1", [job, tech]);

  const change = (id, status, summary) => db.query('select set_assigned_service_appointment_status($1, $2, $3)', [id, status, summary]);
  await assert.rejects(change(job, 'ready_for_pickup', 'Adjusted brakes'), /permission/);
  await actor(tech, 'service_appointments.work');
  await assert.rejects(change(job, 'ready_for_pickup', '\n\t '), /work summary/);
  await assert.rejects(change(job, 'completed', 'Adjusted brakes'), /ready for pickup/);
  await change(job, 'ready_for_pickup', '  Adjusted brakes  ');
  const report = (await db.query('select work_summary, work_completed_at, work_completed_by from service_appointments where id = $1', [job])).rows[0];
  assert.equal(report.work_summary, 'Adjusted brakes');
  assert.ok(report.work_completed_at);
  assert.equal(report.work_completed_by, tech);
  await assert.rejects(change(job, 'completed', 'Adjusted brakes'), /cashier/);
  await assert.rejects(db.query("update service_appointments set status = 'completed' where id = $1", [job]), /authorized branch staff/);

  await actor(staff, 'service_appointments.manage');
  await assert.rejects(db.query('update service_appointments set assigned_technician_id = $2 where id = $1', [job, staff]), /assignment is locked/);
  await assert.rejects(db.query("update service_appointments set status = 'completed' where id = $1", [job]), /settlement outcome/);
  await assert.rejects(db.query("update service_appointments set status = 'completed', final_total_minor = 10000, payment_outcome = 'paid', paid_amount_minor = 10000 where id = $1", [job]), /payment method/);
  await db.query("update service_appointments set status = 'completed', final_total_minor = 0, payment_outcome = 'warranty_covered', paid_amount_minor = 0 where id = $1", [job]);
  const release = (await db.query('select released_at, released_by from service_appointments where id = $1', [job])).rows[0];
  assert.ok(release.released_at);
  assert.equal(release.released_by, staff);

  await db.query("insert into service_appointments (id, branch_id, assigned_technician_id, service_mode, status) values ($1, $2, $3, 'home_service', 'confirmed')", [unit, branch, tech]);
  await db.query("update service_appointments set status = 'in_service' where id = $1", [unit]);
  await actor(tech, 'service_appointments.work');
  await change(unit, 'completed', 'Completed at customer address');
  assert.equal((await db.query('select status from service_appointments where id = $1', [unit])).rows[0].status, 'completed');

  await db.exec(await readFile(new URL('../supabase/migrations/20240101000195_warranty_decision_permissions.sql', import.meta.url), 'utf8'));
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000196_appointment_warranty_completion_gate.sql', import.meta.url), 'utf8'));
  const reviewJob = '00000000-0000-4000-8000-000000000008';
  await db.query("insert into service_appointments (id, branch_id, service_mode, status, created_at) values ($1, $2, 'branch_visit', 'requested', now())", [reviewJob, branch]);
  await actor(staff, 'service_appointments.manage');
  await db.query('select start_service_warranty_review($1)', [reviewJob]);
  const decide = () => db.query("select review_service_warranty($1, 'covered_repair', 'Repair covered by warranty.')", [reviewJob]);
  await assert.rejects(decide(), /in service or ready for pickup/);
  await db.query("update service_appointments set status = 'in_service', assigned_technician_id = $2 where id = $1", [reviewJob, tech]);
  await actor(staff, 'service_appointments.work');
  await assert.rejects(decide(), /accessible appointment/);
  await actor(tech, 'service_appointments.work', job);
  await assert.rejects(decide(), /accessible appointment/);
  await actor(tech, 'service_appointments.work');
  const gate = async (id) => (await db.query('select service_appointment_requires_warranty_decision($1) as blocked', [id])).rows[0].blocked;
  await db.query("update service_warranty_cases set decision = 'under_review' where appointment_id = $1", [reviewJob]);
  assert.equal(await gate(reviewJob), true);
  await assert.rejects(change(reviewJob, 'ready_for_pickup', 'Adjusted brakes'), /Record a warranty decision/);
  await decide();
  assert.equal(await gate(reviewJob), false);
  assert.equal((await db.query('select decision from service_warranty_details($1)', [reviewJob])).rows[0].decision, 'covered_repair');
  await change(reviewJob, 'ready_for_pickup', 'Adjusted brakes');
  await decide();
  await actor(staff, 'service_appointments.manage');
  await db.query("update service_appointments set status = 'completed', final_total_minor = 0, paid_amount_minor = 0, payment_outcome = 'warranty_covered' where id = $1", [reviewJob]);
  await assert.rejects(decide(), /in service or ready for pickup/);

  // Install the original status trigger before replacing its function in the new migration.
  await db.exec(`
    alter table public.service_appointments
      add column appointment_number text, add column customer_name text, add column contact_number text,
      add column branch_name text, add column service_type text, add column bike_make text, add column bike_model text,
      add column issue_description text, add column address_line1 text, add column barangay text, add column city text,
      add column province text, add column postal_code text, add column preferred_start_at timestamptz,
      add column created_by uuid, add column updated_by uuid;
    create table public.roles (id uuid primary key, scope text, is_full_access boolean);
    create table public.role_permissions (role_id uuid, permission_key text);
    alter table public.users add column branch_id uuid, add column role_id uuid;
  `);
  await db.query("insert into roles values ($1, 'staff', true)", [branch]);
  await db.query('update users set branch_id = $1, role_id = $1 where id = $2', [branch, tech]);
  const schema = await readFile(new URL('../supabase/migrations/20240101000040_service_appointments.sql', import.meta.url), 'utf8');
  const [missed, late, today, rescheduled] = Array.from({length:4}, () => crypto.randomUUID());
  await db.query(`insert into service_appointments(id,branch_id,assigned_technician_id,status,scheduled_at,service_mode,appointment_number)
    select visit,$1,$2,'confirmed',date_trunc('day',now(),'Asia/Manila') -
      case when visit=$3 then interval '0' else interval '1 minute' end,'branch_visit',
      case when visit=$4 then 'SVC-000016' else 'Fixture' end
      from unnest($5::uuid[]) visit`,[branch,tech,today,late,[missed,late,today,rescheduled]]);
  const validatorStart = schema.indexOf('create or replace function public.validate_service_appointment()');
  const validatorEnd = schema.indexOf('create trigger service_appointments_updated_at', validatorStart);
  assert.ok(validatorStart >= 0 && validatorEnd > validatorStart);
  await db.exec(schema.slice(validatorStart, validatorEnd));

  const unifiedRelease = new URL('../supabase/migrations/20240101000202_unify_service_appointment_release.sql', import.meta.url);
  const releaseState = async (id) => (await db.query(`
    select status, payment_outcome, paid_amount_minor, released_at, released_by, work_completed_by
    from service_appointments where id = $1
  `, [id])).rows[0];
  const historicalHome = await releaseState(unit);
  await db.exec(await readFile(unifiedRelease, 'utf8'));
  assert.deepEqual(await releaseState(unit), historicalHome);

  const matchedHome = '00000000-0000-4000-8000-000000000009';
  const unlinkedHome = '00000000-0000-4000-8000-000000000010';
  await db.query("insert into service_appointments (id, customer_id, branch_id, assigned_technician_id, service_mode, status, created_at, bike_serial_number) values ($1, $2, $3, $4, 'home_service', 'confirmed', '2026-12-04', 'MATCH'), ($5, null, $3, $4, 'home_service', 'confirmed', '2026-12-04', null)", [matchedHome, staff, branch, tech, unlinkedHome]);
  await db.query("update service_appointments set status = 'in_service' where id in ($1, $2)", [matchedHome, unlinkedHome]);
  await actor(tech, 'service_appointments.work');
  // Reproduce the old branch-only gate before applying the on-call correction.
  await actor(tech, 'service_appointments.work', '');
  await assert.rejects(gate(matchedHome), { code: 'P0001', message: 'This appointment is unavailable or outside your warranty access.' });
  await db.exec(`
    create schema realtime;
    create table realtime.messages(extension text, payload jsonb, topic text);
    create function realtime.topic() returns text language sql as $$ select ''::text $$;
    create function realtime.send(jsonb,text,text,boolean) returns void language sql as $$
      insert into realtime.messages values('broadcast',$1,$3)
    $$;
    alter table roles add column slug text;
    update roles set slug='technician';
    update users set branch_id=null;
  `);
  const onCall = await readFile(new URL('../supabase/migrations/20240101000212_on_call_technicians.sql', import.meta.url), 'utf8');
  await db.exec(onCall.slice(0,onCall.indexOf('-- Normalize')));
  const functionsStart = onCall.indexOf('do $$');
  await db.exec(onCall.slice(functionsStart, onCall.indexOf('do $$', functionsStart + 1)));
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000218_on_call_warranty_gate.sql', import.meta.url), 'utf8'));
  await db.exec(`
    create table permissions(key text,name text,description text,group_name text,surface text,sort_order int);
    create table service_appointment_cancellation_requests(appointment_id uuid,status text);
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000220_missed_appointments.sql', import.meta.url),'utf8'));
  const mark = id => db.query("update service_appointments set status='no_show' where id=$1",[id]);
  const counts = async () => (await db.query("select admin_appointment_queue_counts(null,'Fixture',null) as c")).rows[0].c;
  assert.equal((await counts()).missed,2);
  assert.equal((await counts()).all,3);
  await actor(staff,'service_appointments.manage',job);
  await assert.rejects(mark(missed), /cannot mark/);
  await actor(staff,'service_appointments.manage');
  await assert.rejects(mark(today), /missed confirmed/);
  await db.exec('begin');
  await db.query("insert into service_appointment_cancellation_requests values ($1,'pending')",[missed]);
  await assert.rejects(mark(missed), /pending cancellation/);
  await db.exec('rollback');
  await db.exec('begin');
  await mark(missed);
  assert.equal((await counts()).no_show,1);
  assert.equal((await db.query('select updated_by from service_appointments where id=$1',[missed])).rows[0].updated_by,staff);
  await db.exec('rollback');
  await db.query("update service_appointments set scheduled_at=now()+interval '2 days' where id=$1",[rescheduled]);
  await assert.rejects(mark(rescheduled), /missed confirmed/);
  assert.equal((await counts()).missed,1);
  await actor(tech,'service_appointments.work','');
  await assert.rejects(change(missed,'no_show'), /cannot mark/);
  await change(late,'in_service');
  await actor(tech,'service_appointments.work,service_appointments.no_show','');
  await assert.rejects(change(late,'no_show'), /missed confirmed/);
  await change(late,'ready_for_pickup','Checked brakes');
  assert.equal((await releaseState(late)).status,'ready_for_pickup');
  const before = (await db.query('select scheduled_at from service_appointments where id=$1',[missed])).rows[0];
  await change(missed,'no_show');
  assert.equal((await counts()).no_show,1);
  assert.equal((await counts()).missed,0);
  assert.deepEqual((await db.query('select scheduled_at,updated_by from service_appointments where id=$1',[missed])).rows[0],
    {...before,updated_by:tech});
  assert.equal((await releaseState(missed)).payment_outcome,null);
  assert.equal((await releaseState(missed)).work_completed_by,null);
  await assert.rejects(change(missed,'in_service'), /status cannot/);
  await actor(staff,'service_appointments.manage');
  await assert.rejects(mark(late), /missed confirmed/);
  await actor(staff, 'service_appointments.work', '');
  await assert.rejects(gate(matchedHome), /outside your warranty access/);
  await actor(tech, 'service_appointments.work', '');
  assert.equal(await gate(matchedHome), true);
  assert.equal(await gate(unlinkedHome), false);
  await assert.rejects(change(matchedHome, 'completed', 'Adjusted brakes'), /permission/);
  await assert.rejects(change(unlinkedHome, 'completed', 'Adjusted brakes'), /permission/);
  await assert.rejects(db.query("update service_appointments set status = 'completed', work_summary = 'Adjusted brakes' where id = $1", [unlinkedHome]), /ready for pickup/);
  await assert.rejects(change(matchedHome, 'ready_for_pickup', 'Adjusted brakes'), /Record a warranty decision/);
  await db.query('select start_service_warranty_review($1)', [matchedHome]);
  await db.query("select review_service_warranty($1, 'covered_repair', 'Repair covered by warranty.')", [matchedHome]);
  assert.equal((await db.query("select count(*)::int n from realtime.messages where topic=$1 and payload->>'appointmentId'=$2",
    ['task-warranty:' + tech, matchedHome])).rows[0].n, 2);
  for (const id of [matchedHome, unlinkedHome]) {
    await change(id, 'ready_for_pickup', 'Adjusted brakes');
    assert.equal((await releaseState(id)).status, 'ready_for_pickup');
    assert.equal((await releaseState(id)).work_completed_by, tech);
    assert.equal((await releaseState(id)).released_at, null);
  }

  const settlePaid = (amount) => db.query(`
    update service_appointments
    set status = 'completed', final_total_minor = 10000, payment_outcome = 'paid',
      payment_method = 'cash', paid_amount_minor = $2
    where id = $1
  `, [unlinkedHome, amount]);
  await assert.rejects(settlePaid(10000), /authorized branch staff/);
  await actor(staff, 'service_appointments.manage', job);
  await assert.rejects(settlePaid(10000), /authorized branch staff/);
  await actor(staff, 'service_appointments.manage');
  await assert.rejects(settlePaid(5000), /positive final total and payment method/);
  assert.equal((await releaseState(unlinkedHome)).status, 'ready_for_pickup');
  await settlePaid(10000);
  await db.query(`
    update service_appointments
    set status = 'completed', final_total_minor = 0, payment_outcome = 'warranty_covered', paid_amount_minor = 0
    where id = $1
  `, [matchedHome]);
  for (const [id, outcome, amount] of [[unlinkedHome, 'paid', 10000], [matchedHome, 'warranty_covered', 0]]) {
    const released = await releaseState(id);
    assert.equal(released.status, 'completed');
    assert.equal(released.payment_outcome, outcome);
    assert.equal(released.paid_amount_minor, amount);
    assert.equal(released.released_by, staff);
    assert.ok(released.released_at);
  }
});
