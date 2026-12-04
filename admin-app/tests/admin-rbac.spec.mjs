import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { actionContext } from './helpers/admin-action-test.mjs';

const { createRoleAction, deleteRoleAction } = await import('../data/actions/roles.ts');
const { clearAuditLogsAction } = await import('../data/actions/audit.ts');
const { getAdminAuditLogsAction } = await import('../data/actions/admin-audit-logs.ts');

function roleForm(values = {}) {
  const form = new FormData();
  for (const [name, value] of Object.entries({ slug: 'test_role', name: 'Test role', scope: 'staff', ...values })) {
    form.set(name, value);
  }
  return form;
}

test('signed-out and unauthorized callers cannot create or delete roles', async () => {
  for (const [profile, error] of [
    [null, 'You must be signed in.'],
    [{ scope: 'staff', permissions: ['admin.access', 'roles.read'] }, 'You do not have permission to manage roles.'],
  ]) {
    const context = actionContext(profile);
    await context.run(async () => {
      assert.deepEqual(await createRoleAction(roleForm()), { success: false, error });
      assert.deepEqual(await deleteRoleAction(randomUUID()), { success: false, error });
    });
    assert.deepEqual(context.calls, []);
  }
});

test('role management returns field errors and rejects an invalid deletion ID before DB access', async () => {
  const context = actionContext({ scope: 'staff', permissions: ['admin.access', 'roles.manage'] });
  await context.run(async () => {
    const form = roleForm({ slug: 'INVALID ROLE', name: '', scope: 'unknown' });
    form.append('permissions', 'invalid key');
    const result = await createRoleAction(form);
    assert.equal(result.success, false);
    assert.equal(result.error, 'Please fix the highlighted fields.');
    assert.deepEqual(Object.keys(result.fieldErrors).sort(), ['name', 'permissionKeys', 'scope', 'slug']);
    assert.deepEqual(await deleteRoleAction('invalid'), { success: false, error: 'Invalid role.' });
  });
  assert.deepEqual(context.calls, []);
});

test('audit readers cannot clear any or all logs, and customers cannot list audit logs', async () => {
  const reader = actionContext({
    scope: 'staff', permissions: ['admin.access', 'audit_logs.read'], is_full_access: false,
  });
  await reader.run(async () => {
    for (const selection of [null, [randomUUID()]]) {
      assert.deepEqual(await clearAuditLogsAction(selection), {
        success: false, error: 'Only full-access admins can clear audit logs.',
      });
    }
  });
  assert.deepEqual(reader.calls, []);

  const customer = actionContext({ scope: 'customer', permissions: ['storefront.access'] });
  await assert.rejects(() => customer.run(() => getAdminAuditLogsAction({ page: 1 })), {
    destination: '/?error=insufficient_permissions',
  });
  assert.deepEqual(customer.calls, []);
});

test('full access does not bypass audit selection validation', async () => {
  const admin = actionContext({ scope: 'staff', permissions: ['admin.access'], is_full_access: true });
  await admin.run(async () => {
    for (const selection of [[], ['invalid']]) {
      assert.deepEqual(await clearAuditLogsAction(selection), {
        success: false, error: 'Choose between 1 and 100 valid audit records.',
      });
    }
  });
  assert.deepEqual(admin.calls, []);
});

test('role permission updates remove Users read and retain standalone chat access', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const migrations = new URL('../supabase/migrations/', import.meta.url);
  const original = await readFile(new URL('20240101000005_permissions_functions.sql', migrations), 'utf8');
  const chat = await readFile(new URL('20240101000077_support_chat_schema.sql', migrations), 'utf8');

  await db.exec(`
    create table public.roles (id uuid primary key, scope text, is_full_access boolean);
    create table public.permissions (
      key text primary key, name text, description text, group_name text, surface text, sort_order integer
    );
    create table public.role_permissions (
      role_id uuid references public.roles, permission_key text references public.permissions,
      primary key (role_id, permission_key)
    );
    create function public.current_user_has_permission(text) returns boolean language sql as
      $$ select $1 = 'roles.manage' $$;
    create function public.current_user_is_full_access() returns boolean language sql as $$ select true $$;
    insert into public.permissions (key, surface)
    values ('admin.access', 'admin'), ('users.read', 'admin'), ('users.manage', 'admin'),
      ('products.read', 'admin'), ('products.manage', 'admin');
  `);
  for (const name of ['validate_role_permission_set', 'assert_can_grant_permissions', 'set_role_permissions']) {
    const definition = original.match(new RegExp(
      `create or replace function public\\.${name}\\([\\s\\S]+?\\$\\$;`,
    ));
    assert.ok(definition, `Missing existing function ${name}`);
    await db.exec(definition[0]);
  }
  const roleId = randomUUID();
  await db.query("insert into public.roles values ($1, 'staff', false)", [roleId]);
  await db.exec(chat.slice(0, chat.indexOf('create or replace function')));
  await db.query(`
    insert into public.role_permissions
    values ($1, 'admin.access'), ($1, 'users.read'), ($1, 'products.read'), ($1, 'products.manage')
  `, [roleId]);

  const updatePermissions = (keys) => db.query('select public.set_role_permissions($1, $2)', [roleId, keys]);
  const remainingKeys = ['admin.access', 'products.manage', 'products.read', 'support.chat.manage'];
  const missingRead = /Manage permissions require the matching read permission/;
  await assert.rejects(updatePermissions(remainingKeys), missingRead);

  await db.exec(await readFile(new URL('20240101000182_role_permission_read_pairs.sql', migrations), 'utf8'));
  await updatePermissions(remainingKeys);
  const { rows } = await db.query(`
    select permission_key from public.role_permissions where role_id = $1 order by permission_key
  `, [roleId]);
  assert.deepEqual(rows.map((row) => row.permission_key), remainingKeys);

  await assert.rejects(updatePermissions([...remainingKeys, 'users.manage']), missingRead);
  await assert.rejects(updatePermissions(remainingKeys.filter((key) => key !== 'products.read')), missingRead);
  await assert.rejects(updatePermissions([...remainingKeys, 'support.chat.read']), /permissions do not exist/);
});
