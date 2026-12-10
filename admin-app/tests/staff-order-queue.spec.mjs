import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import test from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { resolveWheelCountFromSubcategory } from '../lib/order-wheel-count.ts';
import { getOrderConfirmationBlocker, getOrderNextStep, getOrderView, ORDER_TABS } from '../lib/order-queue.ts';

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
      urls.push({ request, prefer: new Headers(init?.headers).get('Prefer') });
      return Response.json(request.pathname.endsWith('/branches') ? [{ id: 'branch-a', name: 'Main' }] : [], {
        headers: request.pathname.endsWith('/orders') ? { 'Content-Range': '*/7' } : undefined,
      });
    } },
  });

  const result = await getCommerceOrders(client, {
    q: 'NJET-000012', branch: 'branch-b', status: '', startDate: '2026-12-01', endDate: '2026-12-02',
  }, true, 'branch-a');
  assert.deepEqual(result.data, []);
  const orderRequest = urls.find(({ request }) => request?.pathname.endsWith('/orders'));
  const orders = orderRequest.request.searchParams;
  assert.match(orderRequest.prefer, /count=exact/);
  assert.deepEqual(result.pagination, { page: 1, pageSize: 25, totalCount: 7, totalPages: 1 });
  assert.deepEqual(result.counts, { pending: 7, confirmed: 7, for_pickup_delivery: 7, completed: 7, cancelled: 7, all: 7 });
  const counters = urls.flatMap(({ countQuery }) => countQuery ? [countQuery] : []);
  assert.equal(counters.length, 5);
  assert.ok(counters.every((query) => query.get('branch_id') === 'eq.branch-a'));
  assert.ok(counters.every((query) => query.getAll('or').some((filter) => filter.includes('2026-12-01'))));
  assert.deepEqual(counters.map((query) => query.get('status')), [
    'in.(confirmed)', 'in.(confirmed)', 'in.(completed)', 'in.(cancelled,expired)', null,
  ]);
  assert.deepEqual(counters.map((query) => query.get('fulfillment_status')), [
    'eq.unfulfilled', 'in.(ready_for_pickup,out_for_delivery)', null, null, null,
  ]);
  assert.equal(orders.get('status'), 'in.(awaiting_confirmation,awaiting_payment)');
  assert.equal(orders.get('order'), 'status.asc,created_at.asc,id.asc');
  assert.equal(orders.has('processing_started_at'), false);
  assert.equal(orders.get('branch_id'), 'eq.branch-a');
  assert.match(orders.get('or'), /contact_number\.ilike/);
  assert.equal(orders.get('offset'), '0');
  assert.equal(orders.get('limit'), '25');
});

const bikeOrder = {
  status: 'awaiting_confirmation',
  order_source: 'online',
  payment_method: 'online',
  home_credit_downpayment_due_minor: 0,
  phone_verification_status: 'manual_pending',
  items: [{ product_type: 'ebike' }],
  documents: [],
};

test('legacy URLs resolve to the new views and All clears status filters', () => {
  assert.deepEqual(ORDER_TABS.map(({ id }) => id), ['pending', 'confirmed', 'for_pickup_delivery', 'completed', 'cancelled', 'all']);
  assert.equal(getOrderView({ status: '' }), 'pending');
  assert.equal(orderFiltersSchema.parse({ view: 'in_progress' }).view, 'pending');
  assert.equal(orderFiltersSchema.parse({ view: 'history' }).view, 'all');
  assert.equal(orderFiltersSchema.parse({ view: 'all', status: 'expired' }).status, '');
  assert.equal(orderFiltersSchema.parse({ status: 'expired' }).view, 'cancelled');
  assert.equal(orderFiltersSchema.parse({ view: 'upcoming', status: 'expired' }).status, '');
});

test('confirmation hints use the same required documents, phone, and unit checks as the action', () => {
  const order = { ...bikeOrder, documents: [
    { kind: 'identity', verification_status: 'pending' },
    { kind: 'selfie', verification_status: 'pending', reuploaded_at: '2026-12-04T12:00:00Z' },
    { kind: 'payment_proof', verification_status: 'pending' },
  ] };
  assert.equal(getOrderNextStep(order), 'Review ID');
  order.documents[0].verification_status = 'approved';
  assert.equal(getOrderNextStep(order), 'Review payment');
  order.documents[2].verification_status = 'approved';
  assert.equal(getOrderNextStep(order), 'Verify phone');
  order.phone_verification_status = 'manual_verified';
  assert.equal(getOrderNextStep(order), 'Assign physical E-bike units');
  assert.equal(getOrderConfirmationBlocker(order, { complete: true, isError: true }), 'Retry loading physical units');
  assert.equal(getOrderConfirmationBlocker(order, { complete: true, isError: false }), null);
  assert.equal(getOrderNextStep(order, { complete: true, isError: false }), 'Ready to confirm');
  assert.equal(getOrderNextStep({ ...order, status: 'awaiting_payment' }), 'Waiting on customer');
  assert.equal(getOrderNextStep({ ...order, status: 'confirmed' }), null);
  assert.equal(getOrderNextStep({ ...order, order_source: 'walk_in', documents: [] }), 'Assign physical E-bike units');
  assert.equal(getOrderNextStep({ ...order, payment_method: 'cash', items: [], documents: [] }), 'Ready to confirm');
  assert.equal(getOrderNextStep({
    ...order, payment_method: 'home_credit', home_credit_downpayment_due_minor: 100, items: [], documents: [],
  }), 'Waiting on customer');
});

test('Today uses Manila dates, Upcoming uses confirmed, and legacy History shows all dates', async () => {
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
    { view: 'for_pickup_delivery' },
    { view: 'history' },
    { view: 'history', q: 'NJET', startDate: '2026-12-01', endDate: '2026-12-02' },
  ]) {
    const result = await getCommerceOrders(client, orderFiltersSchema.parse(filters), true);
    assert.deepEqual(result.data, []);
  }
  const [today, upcoming, fulfillment, history, range] = requests;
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
  assert.equal(upcoming.get('fulfillment_status'), 'eq.unfulfilled');
  assert.equal(fulfillment.get('status'), 'in.(confirmed)');
  assert.equal(fulfillment.get('fulfillment_status'), 'in.(ready_for_pickup,out_for_delivery)');
  assert.equal(fulfillment.get('order'), 'fulfillment_queued_at.asc.nullslast,created_at.asc,id.asc');
  assert.equal(history.has('status'), false);
  assert.equal(history.has('created_at'), false);
});

test('prioritizes resubmitted documents in collapsed order summaries until review', () => {
  const order = {
    ...bikeOrder,
    documents: [{ kind: 'identity', verification_status: 'pending', reuploaded_at: '2026-12-04T12:00:00Z' }],
  };
  assert.equal(getOrderNextStep(order), 'Re-uploaded '+String.fromCharCode(183)+' Review');
  order.documents[0].verification_status = 'rejected';
  assert.equal(getOrderNextStep(order), 'Waiting on customer');
});

test('wheel counts come from recognized subcategory names', () => {
  assert.equal(resolveWheelCountFromSubcategory('2 Wheels'), '2');
  assert.equal(resolveWheelCountFromSubcategory(' 3 WHEELS '), '3');
  assert.equal(resolveWheelCountFromSubcategory('4 wheel'), '4');
  for (const unknown of [null, undefined, '', 'Crown', '5 wheels', '3 Wheels / 4 Wheels']) {
    assert.equal(resolveWheelCountFromSubcategory(unknown), '');
  }
});

test('both release queues load the product subcategory and leave legacy products without a default', async () => {
  const items = [
    { id: 'first', order_id: 'order', product_type: 'ebike', product_name: 'Crown', variant_name: 'Black',
      variant: { product: { subcategory: { name: '3 Wheels' } } } },
    { id: 'second', order_id: 'order', product_type: 'ebike', product_name: 'Mini Cargo', variant_name: 'XL',
      variant: { product: { subcategory: null } } },
    { id: 'third', order_id: 'order', product_type: 'ebike', variant: null },
  ];
  const client = createClient('https://example.test', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, init) => {
      if (init?.method === 'HEAD') return new Response(null, { headers: { 'Content-Range': '*/1' } });
      const request = new URL(url);
      if (request.pathname.endsWith('/orders')) return Response.json([{ id: 'order', status: 'confirmed' }]);
      if (request.pathname.endsWith('/rpc/list_order_release_subcategories')) {
        assert.deepEqual(JSON.parse(init.body), { p_order_ids: ['order'] });
        return Response.json([{ order_item_id: 'third', subcategory: '4 Wheels' }]);
      }
      if (request.pathname.endsWith('/branches')) return Response.json([{ id: 'branch', name: 'Main' }]);
      if (request.pathname.endsWith('/order_items')) {
        assert.match(request.searchParams.get('select'), /subcategory:product_subcategories!products_category_subcategory_fkey/);
        return Response.json(items);
      }
      return Response.json([]);
    } },
  });

  for (const view of ['confirmed', 'for_pickup_delivery']) {
    const { data, error } = await getCommerceOrders(client, { view, q: '', branch: '', status: '' }, true);
    assert.equal(error, null);
    assert.deepEqual(data[0].items.map((item) =>
      resolveWheelCountFromSubcategory(item.product?.subcategory)), ['3', '', '4']);
  }
});

test('subcategory fallback exposes only confirmed orders in the manager branch', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const order = '00000000-0000-4000-8000-000000000001';
  const otherBranchOrder = '00000000-0000-4000-8000-000000000002';
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$ select '${order}'::uuid $$;
    create function public.current_user_has_permission(text) returns boolean language sql as
      $$ select $1 = 'orders.manage' and current_setting('test.manage', true) = 'yes' $$;
    create function public.current_user_can_access_branch(integer) returns boolean language sql as $$ select $1 = 1 $$;
    create table orders (id uuid, branch_id integer, status text);
    create table order_items (id uuid, order_id uuid, product_type text, variant_id integer);
    create table product_variants (id integer, product_id integer);
    create table products (id integer, category_id integer, subcategory_id integer);
    create table product_subcategories (id integer, category_id integer, name text);
    insert into orders values ('${order}', 1, 'confirmed'), ('${otherBranchOrder}', 2, 'confirmed');
    insert into order_items select id, id, 'ebike', 1 from orders;
    insert into product_variants values (1, 1);
    insert into products values (1, 2, 3);
    insert into product_subcategories values (3, 2, '3 Wheels');
  `);
  await db.exec(await readFile(new URL('../supabase/migrations/20240101000200_order_release_subcategories.sql', import.meta.url), 'utf8'));
  await db.exec('set role authenticated');
  const lookup = () => db.query('select * from list_order_release_subcategories($1::uuid[])', [[order, otherBranchOrder]]);
  assert.deepEqual((await lookup()).rows, []);
  await db.exec("select set_config('test.manage', 'yes', false)");
  assert.deepEqual((await lookup()).rows, [{ order_item_id: order, subcategory: '3 Wheels' }]);
});

test('validates URL pages and defaults to 25 orders per page', () => {
  for (const page of [undefined, '', '0', '-3', 'abc', '2.5', '1e3', '999999999999999999999']) {
    assert.equal(orderFiltersSchema.parse({ page }).page, 1);
  }
  assert.equal(orderFiltersSchema.parse({ page: '2' }).page, 2);
  assert.equal(orderFiltersSchema.parse({ pageSize: 51 }).pageSize, 25);
  assert.equal(orderFiltersSchema.parse({ pageSize: 50 }).pageSize, 50);
});

test('reads successive filtered pages and recovers when a bookmark is out of range', async () => {
  const requests = [];
  const branch = '00000000-0000-4000-8000-000000000001';
  const client = createClient('https://example.test', 'test-key', {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async (url, init) => {
      if (init?.method === 'HEAD') return new Response(null, { headers: { 'Content-Range': '*/27' } });
      const request = new URL(url);
      if (request.pathname.endsWith('/branches')) return Response.json([{ id: branch, name: 'Main' }]);
      if (!request.pathname.endsWith('/orders')) return Response.json([]);
      requests.push(request.searchParams);
      const from = Number(request.searchParams.get('offset'));
      if (from >= 27) return Response.json({ code: 'PGRST103', message: 'Requested range not satisfiable' }, { status: 416 });
      const end = Math.min(from + Number(request.searchParams.get('limit')), 27);
      const orders = Array.from({ length: end - from }, (_, index) => ({ id: from + index + 1 }));
      return Response.json(orders, { headers: { 'Content-Range': from + '-' + (end - 1) + '/27' } });
    } },
  });
  const input = { view: 'completed', branch, startDate: '2026-12-01' };
  const load = (page, q) => getCommerceOrders(client, orderFiltersSchema.parse({ ...input, page, q }), false);

  const first = await load('1', 'NJET-000012');
  const second = await load('2', '+639361367411');
  const recovered = await load('3', '+639361367411');
  assert.equal(first.data.length, 25);
  assert.deepEqual(second.data.map(({ id }) => id), [26, 27]);
  assert.deepEqual(second.pagination, { page: 2, pageSize: 25, totalCount: 27, totalPages: 2 });
  assert.equal(recovered.pagination.page, 1);
  assert.equal(recovered.data.length, 25);
  assert.deepEqual(requests.map((query) => query.get('offset')), ['0', '25', '50', '0']);
  for (const query of requests) {
    assert.equal(query.get('branch_id'), 'eq.' + branch);
    assert.equal(query.get('status'), 'in.(completed)');
    assert.equal(query.get('order'), 'transaction_at.desc,created_at.desc,id.desc');
    assert.ok(query.getAll('or')[1].includes('2026-12-01'));
  }
  assert.ok(requests[0].getAll('or')[0].includes('order_number.ilike.%NJET-000012%'));
  assert.ok(requests[1].getAll('or')[0].includes('contact_number.ilike.%+639361367411%'));
});
