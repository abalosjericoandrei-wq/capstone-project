import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';

test('historical entry preserves dates, financial events, snapshots and live guards', async t => {
  const db = new PGlite();
  t.after(()=>db.close());
  const dir='supabase/migrations/';
  const files=await readdir(dir);
  async function migration(number,start,end) {
    const name=files.find(f=>f.startsWith('202401010'+String(number).padStart(5,'0')+'_'));
    const sql=(await readFile(dir+name,'utf8')).replaceAll('\r','');
    const from=start?sql.indexOf(start):0;
    const to=end?sql.indexOf(end,from):sql.length;
    assert.ok(from>=0 && to>from,name);
    await db.exec(sql.slice(from,to));
  }
  const actor='00000000-0000-4000-8000-000000000001';
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema storage;
    create table storage.buckets(id text,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text);
    create table order_invoices(invoice_no text);
    create function auth.uid() returns uuid language sql as 'select ''${actor}''::uuid';
    create function current_user_is_full_access() returns boolean language sql as
      'select current_setting(''test.admin'',true)=''yes''';
    create function current_user_can_access_branch(uuid) returns boolean language sql as 'select $1=auth.uid()';
    create function current_user_has_permission(text) returns boolean language sql as 'select true';
    create table users(id uuid primary key,role_id uuid,branch_id uuid,full_name text,email text,phone_number text,street_address text);
    create table roles(id uuid,scope text,slug text);
    create table role_permissions(role_id uuid,permission_key text);
    insert into users(id) values(auth.uid());
    create function log_audit_event() returns trigger language plpgsql as $$begin return new; end;$$;
    create function service_appointment_technician_options(uuid) returns table(id uuid) language sql as 'select auth.uid()';
    create function block_live() returns trigger language plpgsql as $$begin raise exception 'live trigger fired'; end;$$;
    create function broadcast_customer_service_appointment_change() returns trigger language plpgsql as $$begin raise exception 'customer broadcast'; end;$$;
    create function broadcast_service_availability_change() returns trigger language plpgsql as $$begin raise exception 'availability broadcast'; end;$$;
  `);
  await migration(9,'create table public.branches','create table public.order_documents');
  await migration(31,'alter table public.orders','create or replace function');
  await db.exec('alter table orders add payment_recipient_id uuid, add completed_at timestamptz, add fulfillment_status text, add discount_total_minor integer');
  await migration(35,null,'create function public.storefront_catalog');
  await migration(39,null,'do $$\ndeclare\n  v_function');
  await migration(40,'create sequence public.service_appointment_number_seq','create table public.service_appointment_internal_notes');
  await migration(55,null,'create index order_payment_transactions_order_created_idx');
  await migration(193,'alter table public.service_appointments','create function public.guard_service_appointment_completion');
  await db.exec(`
    alter table order_items add cost_total_minor bigint,add regular_unit_price_minor integer,add discount_unit_minor integer;
    create trigger order_item_ebike_stock_guard before insert on order_items for each row execute function block_live();
    create trigger service_appointments_validate before insert or update on service_appointments for each row execute function block_live();
    create trigger service_appointments_broadcast_availability after insert on service_appointments for each row execute function block_live();
    create trigger service_appointments_broadcast_customer_update after insert on service_appointments for each row execute function block_live();
    insert into branches(id,slug,name,address) values(auth.uid(),'test','Test','Address');
    insert into products(id,slug,name,product_type) values(auth.uid(),'test','Test','ebike');
    insert into product_variants(id,product_id,sku,name,price_minor,active) values(auth.uid(),auth.uid(),'OLD','Old',900,false);
    insert into branch_inventory values(auth.uid(),auth.uid(),5,now());
  `);
  await migration(38,'create table if not exists public.order_home_credit_details','alter table public.order_home_credit_details enable');
  for(const n of [207,208,209,210,211]) await migration(n);
  const save=d=>db.query('select save_legacy_entry($1) as id',[JSON.stringify(d)]);
  const data={kind:'order',mode:'pickup',reference:'R1',branch:actor,name:'Customer',phone:'09123456789',status:'completed',
    date:'2020-05-01T10:00',finished:'2020-05-02T10:00',method:'home_credit',paid:'2',deposit:'1',
    paidDate:'2020-06-01T10:00',depositDate:'2020-05-01T10:00',financeDate:'2020-05-02T10:00',
    accountNo:'HC-2020-001',termsMonths:'12',monthlyPayment:'2.50',depositMethod:'cash',confirmed:'yes',items:[{variant:actor,price:'10',quantity:'2',cost:'',discount:'1'}]};
  await assert.rejects(save(data),/administrator/);
  await db.exec("set test.admin='yes'");
  await assert.rejects(save(data),/disabled/);
  await db.exec("update legacy_settings set cutoff='2021-01-01'");
  await assert.rejects(save({...data,date:'2021-01-01T10:00'}),/historical period/);
  await assert.rejects(save({...data,paid:'500'}),/Invalid collections/);
  await assert.rejects(save({...data,branch:'00000000-0000-4000-8000-000000000002'}),/branch/);
  await assert.rejects(save({...data,accountNo:''}),/Home Credit account/);
  await assert.rejects(save({...data,termsMonths:'121'}),/Home Credit term/);
  await assert.rejects(save({...data,monthlyPayment:'-1'}),/Invalid peso/);
  await assert.rejects(save({...data,monthlyPayment:'0'}),/monthly payment/);
  assert.equal((await db.query('select count(*)::int as n from orders')).rows[0].n,0);
  assert.equal((await db.query('select count(*)::int as n from order_payment_transactions')).rows[0].n,0);
  const id=(await save(data)).rows[0].id;
  const agreement=(await db.query('select * from order_home_credit_details')).rows[0];
  assert.equal(agreement.home_credit_acc_no,'HC-2020-001');
  assert.equal(agreement.downpayment_minor,100);
  assert.equal(agreement.terms_months,12);
  assert.equal(agreement.monthly_payment_minor,250);
  assert.equal(agreement.recorded_by,actor);
  await assert.rejects(save(data),/duplicate/);
  await db.exec("insert into order_invoices values ('live-1')");
  await assert.rejects(save({...data,reference:'LIVE-1'}),/already exists/);
  assert.equal((await db.query('select legacy_receipt_allowed($1,true) as ok',[id])).rows[0].ok,true);
  await save({...data,id,revision:1,name:'Corrected'});
  assert.deepEqual((await db.query('select customer_name,total_minor,balance_due_minor,sales_agent_id from orders')).rows,
    [{customer_name:'Corrected',total_minor:1800,balance_due_minor:1500,sales_agent_id:null}]);
  assert.equal((await db.query('select unit_cost_minor from order_items')).rows[0].unit_cost_minor,null);
  assert.equal((await db.query('select stock from branch_inventory')).rows[0].stock,5);
  assert.deepEqual((await db.query('select amount_minor from order_payment_transactions order by created_at')).rows.map(x=>x.amount_minor),[100,1700,200]);
  for (const n of [62,146,203]) await migration(n);
  const metrics = async () => (await db.query(`
    select admin_order_sales_report('2020-05-01','2020-06-01','2020-04-01','2020-05-01',
      null,null,'day','completed') as report
  `)).rows[0].report.current;
  const before = await metrics();
  assert.equal(before.net_sales_minor,1800);
  assert.equal(before.missing_cost_items,1);
  assert.equal(before.collected_downpayments_minor,100);
  assert.equal(before.pending_receivables_minor,1500);
  await db.query(`
    select record_order_payment_transaction(id,'collection','home_credit',null,1500,null,null,false)
    from orders
  `);
  const after = await metrics();
  assert.equal(after.net_sales_minor,1800);
  assert.equal(after.pending_receivables_minor,0);
  const job={...data,kind:'service',mode:'home_service',address:'Street',barangay:'Village',city:'City',province:'Province',staff:actor,serviceType:'repair',issue:'Loose cable',make:'Bike',model:'Red',
    labor:'10',partsCost:'5',outcome:'paid',method:'cash'};
  const offline = (await db.query('select legacy_options() as data')).rows[0].data.customers[0].offline;
  await save({...job,offline});
  const history = (await db.query("select legacy_contacts('',1) as contacts")).rows[0].contacts;
  assert.equal(history.length,1);
  assert.equal(history[0].history.length,2);
  assert.equal((await db.query('select final_total_minor from service_appointments')).rows[0].final_total_minor,1500);
  await assert.rejects(db.exec('insert into service_appointments default values'),/live trigger/);
  await db.query('select legacy_options()');
  const filters={kind:'order',branch:'',from:'2020-05-01',to:'2020-05-01',status:'',search:'corrected',page:1};
  assert.equal((await db.query('select legacy_ledger($1) as data',[JSON.stringify(filters)])).rows[0].data.total,1);
});
