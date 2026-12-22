import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

export async function checkCoverage(db, act, id, branch, order, unit, appointment) {
  await db.exec(`
    create schema realtime;
    create table realtime.messages(extension text);
    create function realtime.topic() returns text language sql as $$ select ''::text $$;
    create function realtime.send(jsonb,text,text,boolean) returns void language plpgsql as $$ begin return; end $$;
    alter table service_appointments add column payment_outcome text;
    alter table roles add column slug text, add column is_full_access boolean default false;
    create table permissions(key text,name text,description text,group_name text,surface text,sort_order int);
    create table role_permissions(role_id uuid, permission_key text);
    create table audit_logs(actor_id uuid,action text,table_name text,record_id text,new_data jsonb);
    alter table service_appointments add column issue_description text default 'Inspection',
      add column assigned_technician_id uuid;
    create function can_access_service_appointment(uuid,uuid) returns boolean language sql as $$
      select public.current_user_can_access_branch($1) or $2=auth.uid()
    $$;
  `);
  for (const file of ['195_warranty_decision_permissions','215_warranty_decisions','216_warranty_visibility','217_warranty_updates','219_routine_warranty_assessments']) {
    const sql = await readFile(new URL('../supabase/migrations/20240101000' + file + '.sql', import.meta.url), 'utf8');
    await db.exec(file.startsWith('195') ? sql.replaceAll('public.current_user_can_access_branch(a.branch_id)',
      'public.can_access_service_appointment(a.branch_id,a.assigned_technician_id)') : sql);
  }
  await db.query("update service_warranty_cases set decision='further_review', decided_at=now(), decision_note='Prior record' where appointment_id=$1",[appointment]);
  await db.query('update service_appointments set assigned_technician_id=$1 where id=$2',[id(3),appointment]);
  const snapshot = async (scope='appointment', key=appointment) =>
    (await db.query('select warranty_snapshot($1,$2) as units',[scope,key])).rows[0].units;
  const assess = (decision, recommend, types=['maintenance'], details={ findings:'Documented finding',
    ...(recommend ? { violation:'Policy reference', evidence:'Photo 42' } : {}) }, note='Inspection outcome') => db.query(
    'select assess_warranty($1,$2,$3,$4,$5,$6,null)',
    [appointment, decision, note, types, JSON.stringify(details), recommend]);
  const decide = (ids, action) => db.query('select decide_warranty($1,$2,$3,true)',[ids,action,'Checked policy']);
  const manager = 'service_appointments.manage,warranty.history,warranty.review,warranty.revoke,warranty.reinstate';
  const tech = 'service_appointments.work,warranty.recommend,warranty.history';
  const events = async action => (await snapshot())[0].events.filter(e=>e.action===action && e.reviewable).map(e=>e.id);
  const states = async () => (await snapshot())[0].coverages.map(w=>w.status);
  for (const wheels of [2,3,4]) {
    await db.query("update ebike_warranty_handovers set wheel_count=$1,handover_on=date '2024-02-29' where unit_id=$2",[wheels,unit]);
    assert.equal((await db.query("select deadline::text d from unit_coverage($1,'maintenance')",[unit])).rows[0].d,'2026-02-28');
  }
  await db.query("update ebike_warranty_handovers set handover_on=(now() at time zone 'Asia/Manila')::date-20,wheel_count=2 where unit_id=$1",[unit]);
  await db.query("insert into ebike_units(id,order_item_id,serial_number,status) select $1,order_item_id,'SECOND-UNIT','sold' from ebike_units where id=$2",[id(920),unit]);
  await db.query("insert into ebike_warranty_handovers(unit_id,order_id,handover_on,wheel_count,original_serial) values($1,$2,(now() at time zone 'Asia/Manila')::date,4,'SECOND-UNIT')",[id(920),order]);
  await act(id(2),tech,id(8));
  assert.deepEqual(await snapshot(),[]);
  await assert.rejects(assess('no_issues',false,['none'],{},''),/Unauthorized/);
  await act(id(3),tech,id(8));
  assert.deepEqual(await states(),['Expired','Active']);
  assert.equal((await snapshot())[0].events[0].reason,'Prior record');
  await db.exec('begin');
  try {
    await db.query("update service_warranty_cases set unit_id=$1,original_serial='SECOND-UNIT',submitted_at=now() where appointment_id=$2",[id(920),appointment]);
    await assess('replacement_approved',false,['replacement']);
    assert.equal((await db.query('select decision from service_warranty_cases where appointment_id=$1',[appointment])).rows[0].decision,'replacement_approved');
  } finally {
    await db.exec('rollback');
  }
  await assess('covered_repair',false);
  assert.equal((await snapshot())[0].events.filter(event=>event.reason==='Prior record').length,1);
  await assert.rejects(assess('replacement_approved',false),/requires replacement/);
  const required = async () => (await db.query('select service_appointment_requires_warranty_decision($1) needed',[appointment])).rows[0].needed;
  for (const decision of ['no_issues','covered_maintenance']) {
    const types = [decision==='no_issues'?'none':'maintenance'];
    await assess(decision,false,types,{},'');
    assert.equal(await required(),false);
    const event=(await snapshot())[0].events.find(e=>e.action===decision);
    assert.match(event.reason,decision==='no_issues'?/No issues were found/:/eligible under the maintenance warranty/);
    assert.deepEqual(await states(),['Expired','Active']);
  }
  await assess('no_issues',false,['none'],{findings:'Optional observation'},'');
  const findings={findings:'Chain needs attention'};
  await assert.rejects(assess('covered_maintenance',false,['maintenance'],{additional:'issues'}),/findings/);
  await assert.rejects(assess('covered_maintenance',false,['maintenance'],{additional:'charges',...findings}),/charge/);
  await assess('covered_maintenance',false,['maintenance'],{additional:'charges',charge:'100',...findings});
  await assert.rejects(assess('covered_repair',false,['maintenance'],{}),/findings/);
  await assert.rejects(assess('replacement_approved',false,['replacement'],{}),/findings/);
  await assert.rejects(assess('paid_repair',false,['none'],findings),/charge/);
  await assert.rejects(assess('paid_repair',false,['none'],{...findings,charge:'10'},''),/customer/);
  await assert.rejects(assess('further_review',false,['none'],{}),/findings/);
  await assess('further_review',false,['none'],findings);
  await assert.rejects(assess('further_review',true,['maintenance'],findings),/evidence/);
  await assess('paid_repair',false,['none'],{...findings,charge:'100.50'});
  await assert.rejects(assess('further_review',true,['maintenance'],{...findings,evidence:'Photo'}),/violation/);
  await assess('further_review',true);
  assert.deepEqual(await states(),['Expired','Active']);
  await assert.rejects(decide([1],'revoke'),/permissions/);
  await act(id(3),manager,branch);
  const self = (await snapshot())[0].events.find(e => e.action==='recommend');
  await assert.rejects(decide([self.id],'revoke'),/unavailable/);
  await act(id(1),manager,id(8));
  assert.deepEqual(await snapshot(),[]);
  await act(id(1),manager,branch);
  await decide(await events('recommend'),'reject');
  assert.deepEqual(await states(),['Expired','Active']);
  await db.query("update ebike_warranty_handovers set handover_on=(now() at time zone 'Asia/Manila')::date where unit_id=$1",[unit]);
  await act(id(3),tech,id(8));
  await assess('further_review',true,['maintenance','replacement']);
  await act(id(1),manager,branch);
  const ids=await events('recommend');
  assert.equal(ids.length,2);
  const race=await Promise.allSettled([decide(ids,'revoke'),decide(ids,'reject')]);
  assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
  assert.deepEqual(await states(),['Revoked','Revoked']);
  await assert.rejects(assess('covered_maintenance',false,['maintenance'],{},''),/Coverage unavailable/);
  await act(id(1),'orders.manage,warranty.history',branch);
  const orders = await snapshot('order', order);
  assert.deepEqual(orders.find(b=>b.id===unit).coverages.map(w=>w.status), ['Revoked','Revoked']);
  assert.deepEqual(orders.find(b=>b.id===id(920)).coverages.map(w=>w.status), ['Active','Active']);
  await act(id(1),manager,branch);
  const revokes=await events('revoke');
  await decide([revokes[0]],'reinstate');
  assert.equal((await states()).filter(s=>s==='Revoked').length,1);
  await db.query("update ebike_warranty_handovers set handover_on=date '2020-01-01' where unit_id=$1",[unit]);
  await decide([revokes[1]],'reinstate');
  assert.deepEqual(await states(),['Expired','Expired']);
  await act(id(2),'storefront.access','');
  assert.deepEqual(await snapshot('customer',order),[]);
  const signal = async () => (await db.query('select can_receive_warranty_change($1) ok',['warranty:'+unit])).rows[0].ok;
  assert.equal(await signal(),false);
  await act(id(1),'storefront.access','');
  assert.equal(await signal(),true);
  assert.deepEqual((await snapshot('customer',order))[0].events,[]);
  assert.ok((await db.query('select * from audit_logs')).rows.length>8);
}
