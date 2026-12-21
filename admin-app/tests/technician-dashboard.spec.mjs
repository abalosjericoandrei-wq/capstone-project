import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import vm from 'node:vm';
import test from 'node:test';
import ts from 'typescript';

const require = createRequire(import.meta.url);
async function moduleFrom(path, dependencies = {}) {
  const source = await readFile(path,'utf8');
  const compiled = ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  const exports = {};
  vm.runInNewContext(compiled.outputText,{
    exports,require:name=>dependencies[name] ?? require(name),console,Date,Intl,
  },{filename:path});
  return exports;
}

test('technician dashboard counts and schedules use assigned owner and Manila boundaries',async()=>{
  const dates = await moduleFrom('lib/reports/order-sales-dates.ts');
  const {loadTechnicianDashboard} = await moduleFrom('data/dashboard/technician-queries.ts',{
    '@/lib/reports/order-sales-dates':dates,
  });
  const start = new Date(dates.getManilaToday()+'T00:00:00+08:00').toISOString();
  const tomorrow = new Date(Date.parse(start)+86400000).toISOString();
  const rows = [
    {id:'1',assigned_technician_id:'tech',status:'confirmed',scheduled_at:start,branch_name:'A'},
    {id:'2',assigned_technician_id:'tech',status:'in_service',scheduled_at:start,branch_name:'B'},
    {id:'3',assigned_technician_id:'tech',status:'completed',scheduled_at:start,released_at:start,branch_name:'B'},
    {id:'4',assigned_technician_id:'tech',status:'confirmed',scheduled_at:tomorrow,branch_name:'A'},
    {id:'5',assigned_technician_id:'other',status:'in_service',scheduled_at:start,branch_name:'B'},
    {id:'6',assigned_technician_id:'tech',status:'cancelled',scheduled_at:start,branch_name:'B'},
  ];
  const requests = [];
  const client = {from(table){
    assert.equal(table,'service_appointments');
    let matches = [...rows];
    const filters = [];
    let head = false;
    let limit = Infinity;
    const query = {
      select(_fields, options){head=!!options?.head;return query;},
      eq(key,value){filters.push([key,value]);matches=matches.filter(row=>row[key]===value);return query;},
      in(key,values){matches=matches.filter(row=>values.includes(row[key]));return query;},
      gte(key,value){matches=matches.filter(row=>row[key]>=value);return query;},
      lt(key,value){matches=matches.filter(row=>row[key]<value);return query;},
      order(){return query;},
      limit(value){limit=value;return query;},
      then(resolve){requests.push(filters);return Promise.resolve({
        error:null,count:head?matches.length:null,data:head?null:matches.slice(0,limit),
      }).then(resolve);},
    };
    return query;
  }};
  const result = await loadTechnicianDashboard(client,'tech');
  assert.equal(result.todayCount,3);
  assert.equal(result.upcomingCount,1);
  assert.equal(result.inProgressCount,1);
  assert.equal(result.completedCount,1);
  assert.deepEqual(Array.from(result.today,row=>row.branch_name),['A','B','B']);
  assert.deepEqual(Array.from(result.upcoming,row=>row.id),['4']);
  assert.equal(requests.length,6);
  for (const filters of requests) {
    assert.ok(filters.some(([key,value])=>key==='assigned_technician_id' && value==='tech'));
    assert.ok(filters.every(([key])=>key!=='branch_id'));
  }
});
