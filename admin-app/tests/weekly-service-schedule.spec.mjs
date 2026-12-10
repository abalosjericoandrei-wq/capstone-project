import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { isScheduleSlotClosed, manilaScheduleSlot, mondayOfScheduleWeek, shiftScheduleDate } from '../lib/weekly-service-schedule.ts';

test('weekly navigation and slot placement follow Manila calendar days', () => {
  const week = mondayOfScheduleWeek(new Date('2026-12-13T00:00:00Z'));
  assert.equal(week.toISOString().slice(0, 10), '2026-12-07');
  assert.equal(shiftScheduleDate(week, 7).toISOString().slice(0, 10), '2026-12-14');
  assert.deepEqual(manilaScheduleSlot('2026-12-07T16:05:00Z'), { day: '2026-12-08', minute: 0 });
  assert.deepEqual(manilaScheduleSlot('2026-12-08T00:44:00Z'), { day: '2026-12-08', minute: 510 });
});

test('closed cells respect weekly hours and intersecting closures', () => {
  const hours = { is_open: true, opens_at: '08:00:00', closes_at: '18:00:00' };
  const closures = [{ starts_at: '2026-12-08T08:15:00+08:00', ends_at: '2026-12-08T09:00:00+08:00' }];
  assert.equal(isScheduleSlotClosed('2026-12-08', 450, hours, closures), true);
  assert.equal(isScheduleSlotClosed('2026-12-08', 480, hours, closures), true);
  assert.equal(isScheduleSlotClosed('2026-12-08', 510, hours, closures), true);
  assert.equal(isScheduleSlotClosed('2026-12-08', 540, hours, closures), false);
  assert.equal(isScheduleSlotClosed('2026-12-08', 1080, hours, closures), true);
  assert.equal(isScheduleSlotClosed('2026-12-08', 540, undefined, closures), true);
});

test('weekly availability filters intersecting closures and keeps branch access', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role authenticated; create role anon; create schema auth;
    create function auth.uid() returns uuid language sql as $$ select '00000000-0000-4000-8000-000000000001'::uuid $$;
    create function public.current_user_has_permission(text) returns boolean language sql as $$ select $1 = 'service_appointments.read' $$;
    create function public.current_user_can_access_branch(uuid) returns boolean language sql as $$ select $1 = auth.uid() $$;
    create function public.service_appointment_branch_options() returns table (id uuid) language sql as $$ select auth.uid() $$;
    create table public.branch_service_hours (
      branch_id uuid, day_of_week int, is_open boolean, opens_at time, closes_at time
    );
    create table public.service_appointment_closures (branch_id uuid, starts_at timestamptz, ends_at timestamptz);
    insert into public.branch_service_hours values (auth.uid(), 1, true, '08:00', '18:00');
    insert into public.service_appointment_closures values
      (auth.uid(), '2026-12-06T23:30:00+08:00', '2026-12-07T08:30:00+08:00'),
      (auth.uid(), '2026-12-14T00:00:00+08:00', '2026-12-14T01:00:00+08:00');
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000197_staff_weekly_service_schedule.sql', import.meta.url), 'utf8'));
  await db.exec('set role authenticated');
  const { rows } = await db.query("select public.staff_service_schedule_availability('00000000-0000-4000-8000-000000000001', '2026-12-07') as schedule");
  assert.equal(rows[0].schedule.closures.length, 1);
  assert.equal(rows[0].schedule.hours[0].opens_at, '08:00:00');
  await assert.rejects(
    db.query("select public.staff_service_schedule_availability('00000000-0000-4000-8000-000000000002', '2026-12-07')"),
    /cannot view the schedule/,
  );
});
