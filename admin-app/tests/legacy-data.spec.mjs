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
  await db.exec(`
    alter table order_invoices add order_id uuid unique;
    create unique index invoices_unique on order_invoices(lower(invoice_no));
    alter table products add category_id uuid default auth.uid(), add subcategory_id uuid default auth.uid();
    create table product_subcategories(id uuid,category_id uuid,name text);
    insert into product_subcategories values(auth.uid(),auth.uid(),'2 Wheels');
    create function is_on_call_technician(uuid) returns boolean language sql as 'select false';
    create function order_warranty_units(uuid) returns int language sql as 'select 1';
    alter table orders add handed_over_at timestamptz,add handed_over_by uuid;
  `);
  await migration(14,'create table public.ebike_units','create index ebike_units_stock_idx');
  await db.exec('alter table ebike_units add transfer_id uuid,add receipt_item_id uuid,add unit_cost_minor integer');
  await migration(65,'create or replace function public.guard_new_ebike_receipt_cost');
  await migration(121,null,'create function public.order_warranty_units');
  const [one,two]=['001041','000116'];
  const line={...data.items[0],quantity:'1',serial:'SN-041'};
  const historical={...data,notes:'Original receipt\nSecond line',method:'cash',deposit:'0',paid:'0',reference:one,items:[line]};
  const original=(await save(historical)).rows[0].id;
  await migration(221);
  await migration(222);
  await db.exec("insert into roles values(auth.uid(),'staff','sales'); update users set role_id=auth.uid() where id=auth.uid()");
  await migration(27,'create table public.order_certificates','alter table public.order_invoices');
  await migration(27,'create or replace function public.save_order_invoice','create trigger audit_order_invoices');
  await migration(74);
  const previewDocuments=await readFile('supabase/order-certificate-preview.sql','utf8');
  assert.ok((await db.query(previewDocuments)).rows.some(r=>r.order_number==='HIST-001041' && r.missing_number));
  // Exercise the upgrade with an existing duplicate, then roll back the
  // fixture and exercise the clean database path below.
  await db.exec('begin');
  await db.query(`insert into order_certificates
    (order_id,certificate_number,object_path,file_size,template_version)
    select id,case when legacy_id=$1 then '100101' else ' 100101 ' end,id::text,100,'v1'
    from orders where legacy_id in ($1,$2)`,[id,original]);
  await migration(225);
  const conflicts=(await db.query(previewDocuments)).rows.filter(r=>r.duplicate_number);
  assert.deepEqual(conflicts.map(r=>r.certificate_number).sort(),[' 100101 ','100101']);
  const corrected={...historical,id:original,revision:1,items:[{...line,units:[{serial:'SN-041',motor:'M-041'}]}]};
  await save(corrected);
  const changeNumber=(value,expected)=>db.query(
    'select save_order_certificate_number(id,$1,$2) from orders where legacy_id=$3',[value,expected,original]);
  await changeNumber('001-NEW',' 100101 ');
  assert.equal((await db.query(previewDocuments)).rows.filter(r=>r.duplicate_number).length,0);
  await assert.rejects(changeNumber(' 100101 ','001-NEW'),/already assigned/);
  await db.exec('rollback');
  await migration(225);
  const record = (ref,value,expected=null) => db.query(
    "select save_order_certificate_number(id,$2,$3) from orders where order_number='HIST-'||$1",[ref,value,expected]);
  await assert.rejects(record(one,'001'),/serial and motor/);
  const units=async ref=>(await db.query("select w.*, w.deadline::text as deadline_text from orders o cross join lateral order_warranty_units(o.id) w where o.order_number='HIST-'||$1",[ref])).rows;
  assert.equal((await units(one))[0].pending,'Incomplete unit identifiers');
  const pair={serial:line.serial,motor:'M-041',handover:'2020-05-03'};
  const correction={...historical,certificate:"  001-A  ",id:original,receipt:true,revision:1,items:[{...line,units:[pair]}]};
  await save(correction);
  await save({...correction,revision:2});
  assert.equal((await units(one))[0].deadline_text,'2020-05-10');
  assert.equal((await db.query('select count(*)::int n from ebike_warranty_handovers')).rows[0].n,1);
  await db.exec("update product_subcategories set name='3 Wheels'");
  const sale={...historical,reference:two,receipt:true,items:[{...line,quantity:'2',serial:'',units:[
    {...pair,serial:'A',motor:'MA'}, {...pair,serial:'B',motor:'MB',handover:''}]}]};
  await save({...sale,certificate:'0002/B'});
  const documents=async ()=>(await db.query("select invoice_no,certificate_number from order_invoices join order_certificates using(order_id) order by invoice_no")).rows;
  assert.deepEqual(await documents(),[{invoice_no:two,certificate_number:'0002/B'},{invoice_no:one,certificate_number:'001-A'}]);
  await assert.rejects(record(one,'0002/b','001-A'),/already assigned/);
  await assert.rejects(record(one,'changed'),/changed/);
  await record(one,'00-C','001-A');
  assert.equal((await documents())[1].invoice_no,one);
  const ledger=(await db.query('select legacy_ledger($1) as data',[{...filters,search:one,from:'',to:''}])).rows[0].data;
  assert.equal(ledger.rows[0].details.certificate,'00-C');
  const pdf = number => db.query("select save_order_certificate(id,id::text||'/'||auth.uid()::text||'.pdf',100,'v1',$1) from orders where legacy_id=$2",[number,original]);
  await assert.rejects(pdf(null),/recorded certificate/);
  await assert.rejects(pdf('other'),/changed/);
  await db.query("insert into storage.objects select 'njet-order-certificates',id::text||'/'||auth.uid()::text||'.pdf' from orders where legacy_id=$1",[original]);
  await pdf('00-C');
  const invoice = value => db.query('select save_order_invoice(id,$1) from orders where legacy_id=$2',[value,original]);
  await invoice('CORRECTED');
  assert.equal((await db.query("select certificate_number from order_certificates join order_invoices using(order_id) where invoice_no='CORRECTED'")).rows[0].certificate_number,'00-C');
  await invoice(one);
  assert.ok(!(await db.query(previewDocuments)).rows.some(r=>r.order_number==='HIST-001041'));
  assert.deepEqual((await units(two)).map(u=>[u.serial,u.motor,u.deadline_text]),[['A','MA','2020-08-03'],['B','MB',null]]);
  assert.deepEqual((await db.query("select invoice_no from order_invoices where order_id is not null order by invoice_no")).rows.map(r=>r.invoice_no),[two,one]);
  await assert.rejects(save({...sale,reference:'duplicate'}),/conflicts/);
  assert.equal((await db.query("select count(*)::int n from orders where order_number='HIST-duplicate'")).rows[0].n,0);
  await db.exec("update product_subcategories set name='4 Wheels'");
  await save({...sale,reference:'A-09',items:[{...line,serial:'',units:[{...pair,serial:'C',motor:'MC'}]}]});
  assert.equal((await units('A-09'))[0].deadline_text,'2020-08-03');
  assert.equal((await db.query('select stock from branch_inventory')).rows[0].stock,5);
  await assert.rejects(db.exec("insert into ebike_units(variant_id,branch_id) values(auth.uid(),auth.uid())"),/stock receipt/);
  const accessory=crypto.randomUUID();
  await db.query("insert into products(id,slug,name,product_type) values($1,'bell','Bell','accessory')",[accessory]);
  await db.query("insert into product_variants(id,product_id,sku,name,price_minor) values($1,$1,'BELL','Bell',900)",[accessory]);
  const part={...line,variant:accessory,serial:''};
  await save({...sale,reference:'PART',items:[part]});
  await assert.rejects(record('PART','01'),/e-bike/);
  assert.equal((await units('PART')).length,0);
  await save({...sale,reference:'MIX',items:[part,{...line,serial:'',units:[{...pair,serial:'D',motor:'MD'}]}]});
  assert.equal((await units('MIX')).length,1);
  await assert.rejects(save({...sale,reference:'MOTOR',items:[{...line,units:[{...pair,serial:'NEW',motor:'md'}]}]}),/conflicts/);
  await db.exec(`
    create table audit_logs(actor_id uuid,action text,table_name text,record_id text,new_data jsonb);
    create function can_access_service_appointment(uuid,uuid) returns boolean language sql as 'select true';
    drop trigger service_appointments_validate on service_appointments;
    drop trigger service_appointments_broadcast_customer_update on service_appointments;
    drop trigger service_appointments_broadcast_availability on service_appointments;
    insert into service_appointments(customer_name,contact_number,branch_id,branch_name,service_mode,service_type,
      bike_make,bike_model,issue_description,preferred_start_at,scheduled_at,status,assigned_technician_id,created_by)
      values('Offline','09123456789',auth.uid(),'Test','branch_visit','repair','Test','Old','Chain',now(),now(),'confirmed',auth.uid(),auth.uid());
  `);
  await migration(124,'create table public.service_warranty_exchanges','create function public.guard_warranty_exchange_decision');
  await db.exec('alter table service_warranty_exchanges add reservation_token uuid');
  await migration(129,'create view public.completed_warranty_replacement_units','create or replace function public.crm_customers');
  await migration(130,'create function public.manage_service_warranty_exchange','revoke all on function public.manage_service_warranty_exchange');
  await migration(195,'create or replace function public.preview_staff_service_warranty','create or replace function public.review_service_warranty');
  await migration(215,'create table public.warranty_events','create function public.audit_warranty_event');
  await migration(216);
  await migration(223);
  const preview=await db.exec(await readFile('supabase/legacy-order-preview.sql','utf8'));
  assert.equal(preview[1].rows.find(r=>r.order_number==='HIST-001041').unit_review,'Recorded');
  assert.equal(preview[1].rows.find(r=>r.order_number==='HIST-000116' && r.serial==='B').unit_review,'Missing original handover date');
  const offlineJob=(await db.query('select id from service_appointments where legacy_id is null')).rows[0].id;
  const verify=(receipt,verified)=>db.query("select verify_offline_purchase($1,'sn-041',$2,$3)",[offlineJob,receipt,verified]);
  await assert.rejects(verify(one,false),/verification/);
  await assert.rejects(verify(two,true),/receipt/);
  await verify(one,true);
  assert.equal((await db.query('select order_number from preview_staff_service_warranty($1)',[offlineJob])).rows[0].order_number,'HIST-001041');
  const snapshot=async scope=>(await db.query("select warranty_snapshot($1,$2) as w",[scope,offlineJob])).rows[0].w;
  assert.deepEqual((await snapshot('appointment'))[0].coverages.map(w=>w.status),['Expired','Expired']);
  assert.deepEqual(await snapshot('customer'),[]);
  const recent=(await db.query("select (now() at time zone 'Asia/Manila')::date::text d")).rows[0].d;
  await save({...sale,reference:'RECENT',items:[{...line,serial:'',units:[{serial:'E',motor:'ME',handover:recent}]}]});
  const recentBike=(await units('RECENT'))[0];
  assert.deepEqual((await db.query("select status from unit_coverage($1,'replacement') union all select status from unit_coverage($1,'maintenance')",[recentBike.unit_id])).rows.map(r=>r.status),['Active','Active']);
  await db.exec("update product_subcategories set name='Unknown'");
  await save({...sale,reference:'UNKNOWN',items:[{...line,serial:'',units:[{...pair,serial:'F',motor:'MF'}]}]});
  assert.equal((await units('UNKNOWN'))[0].pending,'Product wheel count missing');
  const unknown=(await units('UNKNOWN'))[0];
  await assert.rejects(db.query("insert into ebike_warranty_handovers(unit_id,order_id,original_serial,handover_on,wheel_count) select $1,id,'F',current_date,2 from orders where order_number='HIST-UNKNOWN'",[unknown.unit_id]),/audited historical/);
  assert.equal((await db.query("select count(*)::int n from ebike_units where status<>'sold'")).rows[0].n,0);
  assert.equal((await db.query('select stock from branch_inventory')).rows[0].stock,5);
  const contacts=(await db.query("select legacy_contacts('M-041',1) as contacts")).rows[0].contacts;
  assert.equal(contacts.length,1);
  assert.equal(contacts[0].history[0].units[0].serial,'SN-041');
  await migration(224);
  const note = async () => (await db.query(
    'select staff_historical_order_note(id) as note from orders where legacy_id=$1',[original]
  )).rows[0].note;

  assert.equal(await note(), historical.notes);
  await db.exec("update roles set scope='customer' where id=auth.uid()");
  await assert.rejects(record(one,'02','00-C'),/order managers/);
  assert.equal(await note(), null);
  await db.exec("update roles set scope='staff' where id=auth.uid(); create or replace function current_user_can_access_branch(uuid) returns boolean language sql as 'select false'");
  assert.equal(await note(), null);
  await assert.rejects(record(one,'02','00-C'),/branch/);
  await db.exec("set test.admin='no'");
  await assert.rejects(save({...sale,reference:'Denied'}),/administrator/);
});
