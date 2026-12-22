import assert from 'node:assert/strict';
import test from 'node:test';
import './helpers/admin-action-test.mjs';
const { getAdminHelpTopics } = await import('../data/help/admin-help-topics.ts');
const { PERMISSIONS: P } = await import('../lib/permissions.ts');

function topics(permissions, branch_id = 'assigned', is_full_access = false) {
  return getAdminHelpTopics({ permissions: [P.adminAccess, ...permissions], branch_id, is_full_access });
}

test('full access includes settings, publishing and every category without a branch', () => {
  const all = topics([], null, true);
  assert.ok(all.every(topic => topic.guides.length));
  assert.match(JSON.stringify(all), /Approve & Publish Immediately/);
  assert.match(JSON.stringify(all), /Save checkout setting/);
  assert.match(JSON.stringify(all), /Receive or transfer stock/);
});

test('no permissions, chat-only access and unassigned sales staff', () => {
  assert.deepEqual(topics([]), []);
  assert.deepEqual(topics([P.supportChatManage], null).map(t => t.id), ['chats']);
  assert.deepEqual(topics([P.ordersRead, P.ordersManage], null), []);
});

test('read-only users receive no management steps, including hidden search text', () => {
  const data = JSON.stringify(topics([P.ordersRead, P.productsRead, P.serviceAppointmentsRead]));
  assert.match(data, /Print Receipt/);
  assert.match(data, /Find a product/);
  assert.doesNotMatch(data, /reserve stock|Enter cost|Create product|Record decision|Confirm & Assign|Publish Immediately/);
});

test('on-call work includes decisions but excludes linking, settlement and exchange', () => {
  const data = JSON.stringify(topics([P.serviceAppointmentsRead, P.serviceAppointmentsWork], null));
  assert.match(data, /Start service/);
  assert.match(data, /Record decision/);
  assert.doesNotMatch(data, /Link different serial|Record Payment|Reserve replacement/);
});

test('custom role workflows follow their combined permissions and branch scope', () => {
  const permissions = [P.ordersRead, P.ordersManage, P.serviceAppointmentsRead, P.serviceAppointmentsManage,
    P.branchesRead, P.branchesManage];
  const data = JSON.stringify(topics(permissions));
  assert.match(data, /Confirm and reserve stock/);
  assert.match(data, /Record Payment & Release Unit/);
  assert.doesNotMatch(data, /Reserve replacement|Add branch|Save checkout setting/);
  assert.match(JSON.stringify(topics([...permissions, P.productsRead, P.productsManage])), /Reserve replacement/);
});
