import assert from 'node:assert/strict';
import test from 'node:test';
import { attendanceIndicator, compareTechnicianTasks, isPastConfirmedTask, technicianTaskStage } from '../lib/technician-task-order.ts';

function task(id, status, day, updatedDay = day) {
  return {
    id, status,
    scheduled_at: '2026-11-' + day + 'T03:00:00Z',
    preferred_start_at: '2026-11-' + day + 'T03:00:00Z',
    updated_at: '2026-11-' + updatedDay + 'T04:00:00Z',
  };
}

test('in-service work comes first, confirmed slots sort chronologically, and recent completions come last', () => {
  const tasks = [
    task('new-completion', 'completed', 16, 25),
    task('late-confirmed', 'confirmed', 27),
    task('old-completion', 'completed', 20, 23),
    task('early-confirmed', 'confirmed', 25),
    task('started', 'in_service', 26),
  ];
  assert.deepEqual(tasks.sort(compareTechnicianTasks).map(({ id }) => id), [
    'started', 'early-confirmed', 'late-confirmed', 'new-completion', 'old-completion',
  ]);
});

test('missed visits start at the next Manila midnight and exclude work already started', () => {
  const confirmed = task('confirmed', 'confirmed', 25);
  const start = Date.parse(confirmed.scheduled_at);
  assert.equal(isPastConfirmedTask(confirmed, start), false);
  const midnight = Date.parse('2026-11-25T16:00:00Z');
  assert.equal(isPastConfirmedTask(confirmed, start - 1), false);
  assert.equal(isPastConfirmedTask(confirmed, start + 1), false);
  assert.equal(attendanceIndicator(confirmed, midnight - 1), null);
  assert.equal(attendanceIndicator(confirmed, midnight), 'Missed appointment');
  assert.equal(attendanceIndicator({...confirmed, status:'requested'}, midnight), 'Past requested date');
  for (const status of ['in_service','ready_for_pickup','completed','cancelled','no_show']) {
    assert.equal(attendanceIndicator({...confirmed, status}, midnight), null);
  }
  assert.equal(attendanceIndicator({...confirmed,scheduled_at:'2026-11-27T01:00:00Z'}, midnight), null);
  assert.equal(isPastConfirmedTask({ ...confirmed, scheduled_at: null }, start + 1), false);
  assert.equal(isPastConfirmedTask({ ...confirmed, status: 'in_service' }, start + 1), false);
});

test('each loaded technician status belongs to exactly one stage', () => {
  assert.deepEqual(
    ['confirmed', 'in_service', 'ready_for_pickup', 'completed'].map(technicianTaskStage),
    ['to_do', 'to_do', 'ready_for_pickup', 'completed'],
  );
  assert.deepEqual(['requested', 'cancelled', 'no_show'].map(technicianTaskStage), [null, null, null]);
});
