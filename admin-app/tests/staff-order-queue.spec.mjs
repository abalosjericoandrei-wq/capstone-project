import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { getOrderNextStep, getOrderTab, getOrderView } from '../lib/order-queue.ts';

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/lib/reports/order-sales-dates') {
      return nextResolve(new URL('../lib/reports/order-sales-dates.ts', import.meta.url).href, context);
    }
    if (specifier === '@/lib/order-queue') {
      return nextResolve(new URL('../lib/order-queue.ts', import.meta.url).href, context);
    }
    return nextResolve(specifier, context);
  },
});
const { getCommerceOrders } = await import('../data/commerce/admin-orders.ts');
const { orderFiltersSchema } = await import('../lib/validations/order-filters.ts');
hooks.deregister();

test('pending queue sorts FIFO before the row limit and counts every tab in branch scope', async () => {
  const urls = [];
  const client = createClient('https://example.test', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, init) => {
      const request = new URL(url);
      if (init?.method === 'HEAD') {
        urls.push({ countQuery: request.searchParams });
        return new Response(null, { headers: { 'Content-Range': '*/7' } });
      }
      urls.push(request);
      return Response.json(request.pathname.endsWith('/branches') ? [{ id: 'branch-a', name: 'Main' }] : []);
    } },
  });

  const result = await getCommerceOrders(client, { q: 'NJET-000012', branch: 'branch-b', status: '' }, true, 'branch-a');
  assert.deepEqual(result.data, []);
  const orders = urls.find((url) => url.pathname?.endsWith('/orders')).searchParams;
  assert.deepEqual(result.counts, { pending: 7, in_progress: 7, confirmed: 7, completed: 7, cancelled: 7 });
  const counters = urls.flatMap(({ countQuery }) => countQuery ? [countQuery] : []);
  assert.equal(counters.length, 5);
  assert.ok(counters.every((query) => query.get('branch_id') === 'eq.branch-a'));
  assert.equal(orders.get('status'), 'in.(awaiting_confirmation,awaiting_payment)');
  assert.equal(orders.get('order'), 'created_at.asc,id.asc');
  assert.equal(orders.get('processing_started_at'), 'is.null');
  assert.equal(orders.get('branch_id'), 'eq.branch-a');
  assert.match(orders.get('or'), /contact_number\.ilike/);
  assert.equal(orders.get('limit'), '50');
});

test('queue separates pending and in-progress orders from the order lifecycle', () => {
  const order = { status: 'awaiting_confirmation', processing_started_at: null, phone_verification_status: 'manual_pending', documents: [] };
  assert.equal(getOrderView({ status: '' }), 'pending');
  assert.equal(getOrderView({ status: 'cancelled' }), 'cancelled');
  assert.equal(getOrderView({ view: 'history', status: '' }), 'history');
  assert.equal(getOrderTab(order), 'pending');
  assert.equal(getOrderNextStep(order), null);
  order.processing_started_at = '2026-12-04T12:00:00Z';
  assert.equal(getOrderTab(order), 'in_progress');
  assert.equal(getOrderNextStep(order), 'Verify phone');
  assert.equal(getOrderNextStep({ ...order, phone_verification_status: 'otp_verified', documents: [
    { kind: 'payment_proof', verification_status: 'pending' },
  ] }), 'Review payment');
  assert.equal(getOrderTab({ ...order, status: 'expired' }), 'cancelled');
  assert.equal(getOrderNextStep({ ...order, status: 'confirmed' }), null);
});

test('legacy all selects History and incompatible statuses are cleared', () => {
  assert.equal(orderFiltersSchema.parse({ view: 'all', status: 'expired' }).view, 'history');
  assert.equal(orderFiltersSchema.parse({ view: 'all', status: 'expired' }).status, 'expired');
  assert.equal(orderFiltersSchema.parse({ status: 'expired' }).view, 'cancelled');
  assert.equal(orderFiltersSchema.parse({ view: 'upcoming', status: 'expired' }).status, '');
});

test('Today uses Manila dates, Upcoming uses confirmed, and History keeps all dates', async () => {
  const requests = [];
  const client = createClient('https://example.test', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, init) => {
      const request = new URL(url);
      if (request.pathname.endsWith('/orders') && init?.method !== 'HEAD') requests.push(request.searchParams);
      return Response.json(request.pathname.endsWith('/branches') ? [{ id: 'branch-a', name: 'Main' }] : []);
    } },
  });
  for (const filters of [
    { view: 'today' },
    { view: 'upcoming' },
    { view: 'history' },
    { view: 'history', q: 'NJET', startDate: '2026-12-01', endDate: '2026-12-02' },
  ]) {
    const result = await getCommerceOrders(client, orderFiltersSchema.parse(filters), true);
    assert.deepEqual(result.data, []);
  }
  const [today, upcoming, history, range] = requests;
  const activityFilter = today.get('or');
  const [, start, end] = activityFilter.match(/created_at\.gte\.([^,]+),created_at\.lt\.([^)]+)/);
  assert.ok(start.endsWith('T00:00:00+08:00'));
  assert.ok(end.endsWith('T00:00:00+08:00'));
  assert.equal(Date.parse(end) - Date.parse(start), 86_400_000);
  for (const column of ['created_at', 'completed_at', 'cancelled_at', 'updated_at']) {
    assert.ok(activityFilter.includes(`and(${column}.gte.${start},${column}.lt.${end})`));
    assert.ok(range.getAll('or')[1].includes(`and(${column}.gte.2026-12-01T00:00:00+08:00,${column}.lt.2026-12-03T00:00:00+08:00)`));
  }
  assert.match(range.getAll('or')[0], /order_number\.ilike/);
  assert.match(history.get('order'), /^transaction_at\.desc/);
  assert.equal(today.has('status'), false);
  assert.equal(upcoming.get('status'), 'in.(confirmed)');
  assert.match(upcoming.get('order'), /^confirmed_at\.asc/);
  assert.equal(history.has('status'), false);
  assert.equal(history.has('created_at'), false);
});

test('prioritizes resubmitted documents in collapsed order summaries until review', () => {
  const order = {
    status: 'awaiting_confirmation', phone_verification_status: 'manual_pending', processing_started_at: '2026-12-04T12:00:00Z',
    documents: [{ kind: 'identity', verification_status: 'pending', reuploaded_at: '2026-12-04T12:00:00Z' }],
  };
  assert.equal(getOrderNextStep(order), 'Re-uploaded '+String.fromCharCode(183)+' Review');
  order.documents[0].verification_status = 'rejected';
  assert.equal(getOrderNextStep(order), 'Waiting on customer');
});
