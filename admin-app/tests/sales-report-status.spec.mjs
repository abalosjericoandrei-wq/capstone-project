import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('report status scopes sales, payments, ledger and cost flags before pagination', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create function auth.uid() returns uuid language sql as 'select gen_random_uuid()';
    create function current_user_has_permission(text) returns boolean language sql as 'select true';
    create function current_user_can_access_branch(uuid) returns boolean language sql as 'select $1 is not null';
    create table orders (
      id int, branch_id uuid default gen_random_uuid(), branch_name text, sales_agent_id uuid,
      order_number text, customer_name text, contact_number text, order_source text, fulfillment text,
      status text, total_minor int, payment_method text, payment_provider text,
      completed_at timestamptz, updated_at timestamptz, created_at timestamptz default '2026-01-05'
    );
    create table order_items (
      id int, order_id int, product_name text, product_type text, variant_name text, sku text,
      quantity int default 1, unit_price_minor int default 100, unit_cost_minor int, cost_total_minor int,
      created_at timestamptz
    );
    create table order_payment_transactions (
      id int, order_id int, transaction_type text, payment_method text, payment_provider text,
      created_at timestamptz default '2026-01-05', amount_minor int, is_downpayment boolean, reference text, note text
    );
    create table users (id uuid, full_name text);
    create table order_invoices (order_id int, invoice_no text, created_at timestamptz);
    create table ebike_units (order_item_id int, serial_number text);
    insert into orders(id,status,total_minor,completed_at) values
      (1,'completed',100,'2026-01-02'), (2,'confirmed',200,null), (3,'completed',100,'2025-12-20');
    insert into order_items(order_id, unit_cost_minor, cost_total_minor) values
      (1,null,null),(2,null,null),(3,45,46);
    insert into order_payment_transactions(order_id,transaction_type,amount_minor,is_downpayment)
      values (1,'collection',10,true),(2,'collection',20,true);
  `);
  const dir = 'supabase/migrations';
  const names = await readdir(dir);
  for (const number of ['00062','00063','00064','00203','00204','00205']) {
    const file = names.find((name) => name.startsWith('202401010' + number + '_'));
    await db.exec(await readFile(dir + '/' + file, 'utf8'));
  }
  const dates = "'2026-01-01','2026-02-01'";
  const read = async (call) => (await db.query('select admin_order_sales_report' + call + ' as result')).rows[0].result;
  const summary = await read(`(${dates},'2025-12-01','2026-01-01',null,null,'day','completed')`);
  assert.equal(summary.current.missing_cost_items, 1);
  assert.equal(summary.current.gross_profit_minor, null);
  assert.equal(summary.current.collected_downpayments_minor, 10);
  assert.equal(summary.comparison.gross_profit_minor, 54);
  assert.equal((await read(`_rows(${dates},null,null,null,1,25)`)).total, 2);
  for (const status of ['confirmed', 'completed', 'expired']) {
    const ledger = await read(`_rows(${dates},null,null,null,1,25,'${status}')`);
    const csv = await read(`_export(${dates},null,null,null,'${status}')`);
    assert.equal(ledger.total, status === 'expired' ? 0 : 1);
    assert.equal(csv.total, ledger.total);
    if (ledger.total) {
      assert.equal(ledger.rows[0].status, status);
      assert.equal(csv.rows[0].incomplete_cost, status === 'completed');
    }
  }
});
