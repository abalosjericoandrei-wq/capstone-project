import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { parseOrderUnitCost } from '../lib/validations/order-item-costs.ts';

test('pesos are parsed to integer cents and invalid amounts are rejected', () => {
  assert.equal(parseOrderUnitCost('0'), 0);
  assert.equal(parseOrderUnitCost(' 12.50 '), 1250);
  assert.equal(parseOrderUnitCost('21474836.47'), 2147483647);
  for (const value of ['', ' ', '-1', '0.001', '1e2', 'Infinity', '21474836.48']) {
    assert.equal(parseOrderUnitCost(value), null, value);
  }
});

test('completed order costs are authorized, atomic, audited and cannot be overwritten', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const id = (n) => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as 'select ''${id(99)}''::uuid';
    create function current_user_has_permission(text) returns boolean language sql as
      'select current_setting(''test.can_manage'', true) = ''on'' and $1 = ''orders.manage''';
    create function current_user_can_access_branch(uuid) returns boolean language sql as
      'select $1 = ''${id(10)}''::uuid';
    create table users(id uuid, email text);
    create table audit_logs (
      actor_id uuid, actor_email text, action text, table_name text, record_id text,
      old_data jsonb, new_data jsonb, created_at timestamptz default now()
    );
    create table orders(id uuid primary key, branch_id uuid, status text, total_minor integer);
    create table order_items (
      id uuid primary key, order_id uuid, product_name text default 'Bike', sku text default 'B01',
      unit_price_minor integer default 100, quantity integer default 2,
      unit_cost_minor integer check (unit_cost_minor >= 0), cost_total_minor bigint,
      created_at timestamptz default now()
    );
    create table ebike_units(status text);
    insert into orders values
      ('${id(1)}','${id(10)}','completed',600),
      ('${id(2)}','${id(10)}','completed',200),
      ('${id(3)}','${id(11)}','completed',200),
      ('${id(4)}','${id(10)}','confirmed',200);
    insert into order_items(id,order_id,unit_cost_minor,cost_total_minor) values
      ('${id(11)}','${id(1)}',null,null),('${id(12)}','${id(1)}',null,null),
      ('${id(13)}','${id(1)}',50,100),('${id(21)}','${id(2)}',null,null);
  `);
  const migration = async (name) => readFile('supabase/migrations/' + name + '.sql', 'utf8');
  await db.exec(await migration('20240101000068_order_item_inventory_cost_snapshots'));
  const audit = await migration('20240101000002_create_audit_logs');
  await db.exec(audit.match(/create or replace function public\.log_audit_event\(\)[\s\S]+?\$\$;/)[0]);
  await db.exec('create trigger audit_order_items_changes after update on order_items for each row execute function log_audit_event()');
  await db.exec(await migration('20240101000206_enter_missing_order_item_costs'));

  const save = (order, values, confirmZero = false) => db.query(
    'select record_missing_order_item_costs($1, $2, $3)',
    [id(order), JSON.stringify(values.map(([item, cost]) => ({ item_id: id(item), unit_cost_minor: cost }))), confirmZero],
  );
  await db.exec(`
    alter table orders add completed_at timestamptz default '2026-01-05',
      add updated_at timestamptz, add created_at timestamptz, add sales_agent_id uuid,
      add payment_method text;
    alter table order_items add product_type text default 'ebike', add variant_name text;
    create table order_payment_transactions (
      order_id uuid, transaction_type text, payment_method text, payment_provider text,
      is_downpayment boolean, amount_minor integer, created_at timestamptz default '2026-01-05'
    );
  `);
  const reportMigration = '20240101000062_sales_report_completion_dates';
  await db.exec(await migration(reportMigration));
  await db.exec(await migration('20240101000203_sales_report_status_summary'));
  const currentMetrics = async () => (await db.query(`
    select admin_order_sales_report(
      '2026-01-01','2026-02-01','2025-12-01','2026-01-01',null,null,'day','completed'
    )->'current' as metrics
  `)).rows[0].metrics;
  assert.equal((await currentMetrics()).missing_cost_items, 3);
  assert.equal((await currentMetrics()).gross_profit_minor, null);

  await db.exec('set role authenticated');
  await assert.rejects(save(1, [[11, 120], [12, 80]]), /not allowed to enter/);
  await db.exec("set test.can_manage = 'on'");
  await assert.rejects(save(3, [[11, 120]]), /not allowed to access/);
  await assert.rejects(save(4, [[11, 120]]), /Only completed/);
  await assert.rejects(save(1, [[11, -1], [12, 80]]), /valid unit cost/);
  await assert.rejects(save(1, [[11, 0], [12, 80]]), /explicitly confirm/);
  await assert.rejects(save(1, [[11, 120], [13, 80]]), /incomplete/);
  await assert.rejects(save(1, [[11, 120], [21, 80]]), /incomplete/);
  await assert.rejects(save(1, [[11, 120]]), /incomplete/);
  await db.exec('reset role');
  assert.equal((await db.query('select count(*)::int as n from audit_logs')).rows[0].n, 0);

  await db.exec('set role authenticated');
  const attempts = await Promise.allSettled([
    save(1, [[11, 120], [12, 0]], true),
    save(1, [[11, 125], [12, 0]], true),
  ]);
  assert.equal(attempts.filter(({ status }) => status === 'fulfilled').length, 1);
  const expectedCost = attempts[0].status === 'fulfilled' ? 120 : 125;
  await save(2, [[21, 10]]);
  const read = await db.query('select get_completed_order_item_costs($1) as items', [id(1)]);
  assert.deepEqual(read.rows[0].items.map((item) => [item.unit_cost_minor, item.cost_total_minor]), [
    [expectedCost, expectedCost * 2], [0, 0], [50, 100],
  ]);
  await db.exec('reset role');
  const metrics = await currentMetrics();
  assert.equal(metrics.missing_cost_items, 0);
  assert.equal(metrics.gross_profit_minor, 800 - expectedCost * 2 - 100 - 20);
  assert.equal(metrics.net_sales_minor, 800);
  assert.equal((await db.query('select count(*)::int as n from order_payment_transactions')).rows[0].n, 0);
  await db.query("insert into order_payment_transactions(order_id,transaction_type,amount_minor) values ($1,'refund',10)", [id(1)]);
  assert.equal((await currentMetrics()).gross_profit_minor, null);

  const logs = await db.query('select actor_id, created_at from audit_logs');
  assert.equal(logs.rows.length, 3);
  assert.ok(logs.rows.every((row) => row.actor_id === id(99) && row.created_at));
  const order = await db.query('select status,total_minor from orders where id = $1', [id(1)]);
  assert.deepEqual(order.rows[0], { status: 'completed', total_minor: 600 });
});
