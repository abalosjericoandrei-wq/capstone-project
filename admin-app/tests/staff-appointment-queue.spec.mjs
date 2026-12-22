import assert from 'node:assert/strict';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { registerHooks } from 'node:module';

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/lib/technician-task-order') {
      return nextResolve(new URL('../lib/technician-task-order.ts', import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});
const { getStaffServiceAppointments } = await import('../data/appointments/queries.ts');
const { getAppointmentStatusCounts } = await import('../data/appointments/status-counts.ts');
hooks.deregister();

async function captureQueueQuery(view, { canManage = true, search = '', status = '', branchId = '', date = '', assignedTask, schedule } = {}) {
  const urls = [];
  const client = createClient('https://example.test', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url) => {
      urls.push(new URL(url));
      return Response.json([]);
    } },
  });
  const result = await getStaffServiceAppointments(client, { view, status, branchId, date, search },
    canManage, assignedTask, schedule);
  assert.deepEqual(result, {
    data: [],
    ...(!assignedTask && !schedule && { pagination: { page: 1, pageSize: 25, totalCount: 0, totalPages: 0 } }),
    error: null,
  });
  assert.equal(urls.length, 1);
  return urls[0].searchParams;
}

test('attention combines the queue and search predicates before applying the page range', async () => {
  const params = await captureQueueQuery('attention', { search: 'SVC-000004' });
  assert.equal(params.get('limit'), '25');
  assert.equal(params.get('offset'), '0');
  assert.equal(params.get('pending_cancellations.status'), 'eq.pending');
  assert.match(params.get('select'), /pending_cancellations:service_appointment_cancellation_requests\(\)/);
  assert.match(params.get('or'), /and\(or\(status\.eq\.requested,and\(status\.eq\.confirmed,scheduled_at\.lt\./);
  assert.match(params.get('or'), /pending_cancellations\.not\.is\.null\),or\(appointment_number\.ilike\.%SVC-000004%/);
  const readOnly = await captureQueueQuery('attention', { canManage: false });
  assert.doesNotMatch(readOnly.get('or'), /pending_cancellations/);
});

test('missed is a confirmed subset and resolved no-shows are separate', async t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-29T16:00:00Z') });
  const params = await captureQueueQuery('history', {status:'missed',search:'Tiger',branchId:'branch'});
  assert.equal(params.get('status'),'eq.confirmed');
  assert.equal(params.get('scheduled_at'),'lt.2026-11-29T16:00:00.000Z');
  assert.equal(params.get('branch_id'),'eq.branch');
  assert.match(params.get('or'),/Tiger/);
  assert.equal(params.get('limit'),'25');
  for (const status of ['cancelled','no_show']) {
    assert.equal((await captureQueueQuery('history',{status})).get('status'),'eq.'+status);
  }
});

test('today filters only by update time within the Manila day', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2026-11-29T17:30:00Z') });
  const today = await captureQueueQuery('today');
  const start = '2026-11-29T16:00:00.000Z';
  const end = '2026-11-30T16:00:00.000Z';
  assert.deepEqual(today.getAll('updated_at'), ['gte.' + start, 'lt.' + end]);
  assert.equal(today.has('created_at'), false);
  assert.equal(today.has('scheduled_at'), false);
  assert.equal(today.has('or'), false);
  assert.equal(today.get('order'), 'updated_at.desc,created_at.desc,id.asc');
  assert.equal(today.has('status'), false);

  const branchId = '00000000-0000-4000-8000-000000000001';
  const filtered = await captureQueueQuery('today', { status: 'cancelled', branchId, date: '2026-12-01', search: 'SVC-001' });
  assert.equal(filtered.get('status'), 'eq.cancelled');
  assert.equal(filtered.get('branch_id'), 'eq.' + branchId);
  assert.deepEqual(filtered.getAll('scheduled_at'), ['gte.' + end, 'lt.2026-12-01T16:00:00.000Z']);
  assert.deepEqual(filtered.getAll('updated_at'), ['gte.' + start, 'lt.' + end]);
  assert.ok(filtered.get('or').startsWith('(appointment_number.ilike.%SVC-001%'));
});

test('upcoming shows all confirmed appointments in FIFO order and history uses newest created first', async () => {

  const upcoming = await captureQueueQuery('upcoming');
  assert.equal(upcoming.has('scheduled_at'), false);
  assert.equal(upcoming.get('status'), 'eq.confirmed');
  assert.match(upcoming.get('order'), /^scheduled_at\.asc\.nullslast,created_at\.asc,id\.asc$/);

  const history = await captureQueueQuery('history');
  assert.equal(history.has('status'), false);
  assert.equal(history.has('scheduled_at'), false);
  assert.equal(history.get('order'), 'created_at.desc,id.asc');
});

test('assigned active work and recent completions use separate bounded queries', async () => {
  const technicianId = '00000000-0000-4000-8000-000000000001';
  const active = await captureQueueQuery(undefined, { assignedTask: { technicianId, group: 'active' } });
  assert.equal(active.get('assigned_technician_id'), 'eq.' + technicianId);
  assert.equal(active.get('status'), 'in.(confirmed,in_service,ready_for_pickup)');
  assert.equal(active.get('limit'), '100');

  const completed = await captureQueueQuery(undefined, { assignedTask: { technicianId, group: 'completed' } });
  assert.equal(completed.get('assigned_technician_id'), 'eq.' + technicianId);
  assert.equal(completed.get('status'), 'eq.completed');
  assert.match(completed.get('updated_at'), /^gte\./);
  assert.match(completed.get('order'), /^updated_at.desc/);
  assert.equal(completed.get('limit'), '100');
});

test('weekly appointments use scheduled times, visible statuses, and branch pagination', async () => {
  const start = '2026-12-07T00:00:00+08:00';
  const end = '2026-12-14T00:00:00+08:00';
  const branchId = '00000000-0000-4000-8000-000000000001';
  const weekly = await captureQueueQuery('history', { branchId, schedule: { start, end, offset: 100 } });
  assert.deepEqual(weekly.getAll('scheduled_at'), ['gte.' + start, 'lt.' + end]);
  assert.equal(weekly.get('status'), 'in.(confirmed,in_service,ready_for_pickup,completed)');
  assert.equal(weekly.get('branch_id'), 'eq.' + branchId);
  assert.equal(weekly.get('offset'), '100');
  assert.equal(weekly.get('limit'), '100');
});

test('appointment pages retain filtered sort order and pill counts span every page', async () => {
  const requests = [];
  const countRequests = [];
  const branchId = '00000000-0000-4000-8000-000000000001';
  const client = createClient('https://example.test', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, init) => {
      const request = new URL(url);
      assert.notEqual(init?.method, 'HEAD');
      if (request.pathname.endsWith('/rpc/admin_appointment_queue_counts')) {
        countRequests.push(JSON.parse(init.body));
        return Response.json({ completed: 42 });
      }
      if (!request.pathname.endsWith('/service_appointments')) return Response.json([]);
      assert.match(new Headers(init?.headers).get('Prefer'), /count=exact/);
      requests.push(request.searchParams);
      const from = Number(request.searchParams.get('offset'));
      if (from >= 42) return Response.json({ code: 'PGRST103', message: 'Invalid range' }, { status: 416 });
      const end = Math.min(from + Number(request.searchParams.get('limit')), 42);
      return Response.json(Array.from({ length: end - from }, (_, index) => ({ id: from + index + 1 })), {
        headers: { 'Content-Range': from + '-' + (end - 1) + '/42' },
      });
    } },
  });
  const filters = { view: 'history', status: 'completed', branchId, date: '2026-12-01', search: 'Tiger 215' };
  const page = await getStaffServiceAppointments(client, { ...filters, page: 2 }, false);
  assert.deepEqual(page.pagination, { page: 2, pageSize: 25, totalCount: 42, totalPages: 2 });
  assert.equal(page.data.length, 17);
  assert.equal(page.data[0].id, 26);
  const recovered = await getStaffServiceAppointments(client, { ...filters, page: 3 }, false);
  assert.deepEqual(recovered.pagination, page.pagination);
  assert.deepEqual(requests.map((query) => query.get('offset')), ['25', '50', '0', '25']);
  for (const query of requests) {
    assert.equal(query.get('order'), 'created_at.desc,id.asc');
    assert.equal(query.get('status'), 'eq.completed');
  }

  const counts = await getAppointmentStatusCounts(client, filters);
  assert.equal(counts.completed, 42);
  assert.deepEqual(countRequests, [{ p_branch_id: branchId, p_search: 'Tiger 215', p_date: '2026-12-01' }]);
  for (const query of requests) {
    assert.equal(query.get('branch_id'), 'eq.' + branchId);
    assert.match(query.get('or'), /bike_model\.ilike\.%Tiger 215%/);
    assert.deepEqual(query.getAll('scheduled_at'), ['gte.2026-11-30T16:00:00.000Z', 'lt.2026-12-01T16:00:00.000Z']);
  }
});
