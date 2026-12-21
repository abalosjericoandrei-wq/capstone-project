
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import sharp from 'sharp';
import { parseMessengerEvent } from '../lib/support-chat/messenger-event.ts';
import { downloadMessengerImage, messengerImageUrl, normalizeMessengerImage } from '../data/support-chat/messenger-image.ts';
import { MESSENGER_MAX_IMAGE_BYTES } from '../lib/support-chat/messenger-images.ts';

const page = '9001';
const psid = '1234';
const cdn = 'https://scontent.xx.fbcdn.net/photo.jpg';
const image = { type: 'image', payload: { url: cdn } };

test('Messenger webhook parses customer photos and Page echoes with the correct PSID', () => {
  const inbound = { sender: { id: psid }, recipient: { id: page } };
  const outbound = { sender: { id: page }, recipient: { id: psid } };
  assert.deepEqual(parseMessengerEvent({ ...inbound, message: { mid: 'in', attachments: [image] } }, page), {
    psid, mid: 'in', text: '', senderRole: 'customer', imageUrls: [cdn],
  });
  assert.deepEqual(parseMessengerEvent({
    ...outbound, message: { mid: 'echo', is_echo: true, text: ' Caption ', attachments: [{ type: 'video' }, image] },
  }, page), { psid, mid: 'echo', text: 'Caption', senderRole: 'staff', imageUrls: [cdn] });
  assert.equal(parseMessengerEvent({ ...inbound, message: { mid: 'bad', is_echo: true, text: 'bad echo' } }, page), null);
  assert.equal(parseMessengerEvent({ ...outbound, message: { mid: 'bad', text: 'Page sender without echo flag' } }, page), null);
  assert.equal(parseMessengerEvent({ ...inbound, delivery: { mids: ['in'] } }, page), null);
});

test('image downloads validate redirect hosts, byte limits, and actual image formats', async (t) => {
  for (const url of [
    'http://scontent.xx.fbcdn.net/photo.jpg',
    'https://scontent.xx.fbcdn.net.evil.example/photo.jpg',
    'https://172.16.0.1/private',
    'https://scontent.xx.fbcdn.net:8080/photo.jpg',
    'https://credentials@scontent.xx.fbcdn.net/photo.jpg',
  ]) assert.equal(messengerImageUrl(url), null);

  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, {
    status: 302, headers: { Location: 'https://169.254.169.254/latest/meta-data/' },
  }));
  assert.equal(await downloadMessengerImage(cdn), null);
  assert.equal(fetch.mock.callCount(), 1);

  const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#beef42' } }).png().toBuffer();
  const jpg = await normalizeMessengerImage(png);
  assert.equal((await sharp(jpg).metadata()).format, 'jpeg');
  assert.equal(await normalizeMessengerImage(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);

  fetch.mock.mockImplementation(async () => new Response(new Uint8Array(MESSENGER_MAX_IMAGE_BYTES + 1)));
  assert.equal(await downloadMessengerImage(cdn), null);
  fetch.mock.mockImplementation(async () => new Response(png));
  const calls = fetch.mock.callCount();
  const [first, second] = await Promise.all([downloadMessengerImage(cdn), downloadMessengerImage(cdn)]);
  assert.equal((await sharp(first).metadata()).format, 'jpeg');
  assert.equal(first, second);
  assert.equal(fetch.mock.callCount(), calls + 1);
  await downloadMessengerImage(cdn);
  assert.equal(fetch.mock.callCount(), calls + 2);
});

test('Messenger migration deduplicates echoes, retains staff attribution, and preserves unread rules', async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create schema storage; create schema realtime;
    create function auth.uid() returns uuid language sql as
      $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    create function public.current_user_has_permission(text) returns boolean language sql as
      $$ select coalesce(current_setting('test.manage', true) = 'on', false) $$;
    create function public.handle_updated_at() returns trigger language plpgsql as
      $$ begin new.updated_at := now(); return new; end; $$;
    create table public.permissions (key text primary key, name text, description text, group_name text, surface text, sort_order integer);
    create table public.roles (id uuid primary key, scope text, is_full_access boolean);
    create table public.role_permissions (role_id uuid, permission_key text, unique(role_id, permission_key));
    create table public.users (id uuid primary key);
    create table realtime.messages (topic text);
    create table realtime.sent (event text, topic text, private boolean);
    create function realtime.topic() returns text language sql as $$ select ''::text $$;
    create function realtime.send(payload jsonb, event text, topic text, private boolean) returns void language sql as
      $$ insert into realtime.sent values ($2,$3,$4) $$;
    create table storage.buckets (id text primary key, name text, public boolean, file_size_limit integer, allowed_mime_types text[]);
    create table storage.objects (bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(text) returns text[] language sql as
      $$ select string_to_array(regexp_replace($1, '/[^/]+$', ''), '/') $$;
    grant usage on schema storage, auth to authenticated;
    grant select, insert, delete on storage.objects to authenticated;
  `);
  const migrations = new URL('../supabase/migrations/', import.meta.url);
  for (const file of [
    '20240101000077_support_chat_schema.sql',
    '20240101000079_support_chat_messages.sql',
    '20240101000081_support_chat_realtime.sql',
    '20240101000083_support_chat_unread_count.sql',
    '20240101000117_support_chat_started_conversations.sql',
    '20240101000137_messenger_support_chat.sql',
    '20240101000138_support_chat_read_tracking.sql',
    '20240101000157_messenger_echoes_and_images.sql',
    '20240101000158_support_chat_visible_previews.sql',
  ]) {
    await db.exec(await readFile(new URL(file, migrations), 'utf8'));
  }

  const staff = '00000000-0000-4000-8000-000000000001';
  await db.query('insert into public.users values ($1)', [staff]);
  await db.query("select set_config('test.uid', $1, false)", [staff]);
  await db.exec("set test.manage = 'on'; set role authenticated");
  const store = (mid, role, paths = [], actor = null, customer = psid) => db.query(
    'select * from public.support_chat_store_messenger_message($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [customer, mid, paths.length ? 'Sent a photo' : 'Page reply', 'Messenger customer', null, role, paths, actor, 'Sam'],
  );
  await assert.rejects(store('deny', 'staff'), { code: '42501' });
  await db.query("insert into storage.objects values ('messenger-chat-images', $1)", ['uploads/' + staff + '/test']);
  await assert.rejects(db.query("insert into storage.objects values ('messenger-chat-images', 'sent/injected.jpg')"), { code: '42501' });
  await db.exec("set test.manage = 'off'");
  assert.deepEqual((await db.query('select name from storage.objects')).rows, []);
  await db.exec("set test.manage = 'on'; set role service_role");

  const echo = (await store('image-echo-first', 'staff', ['received/first.jpg'])).rows[0];
  const local = (await store('image-echo-first', 'staff', ['sent/local.jpg'], staff)).rows[0];
  assert.deepEqual(local, echo);
  await store('local-first', 'staff', ['sent/second.jpg'], staff);
  assert.deepEqual((await store('local-first', 'staff', ['received/second.jpg'])).rows[0].image_paths, ['sent/second.jpg']);
  const rows = (await db.query('select sender_role, sender_user_id, sender_name, image_paths from support_chat_messages order by external_message_id')).rows;
  assert.equal(rows.length, 2);
  assert.ok(rows.every((row) => row.sender_role === 'staff' && row.sender_name === 'Sam' && row.sender_user_id === staff));
  await assert.rejects(store('image-echo-first', 'staff', [], null, '4567'), /identity does not match/);

  await db.exec('set role authenticated');
  const list = () => db.query('select id, status, last_message_body, is_unread from public.support_chat_list_threads()');
  const thread = (await list()).rows[0];
  assert.equal(thread.is_unread, false);
  assert.equal(thread.last_message_body, 'Sent a photo');
  await db.query("select public.support_chat_set_status($1, 'resolved')", [thread.id]);
  await db.exec('set role service_role');
  await store('page-after-resolution', 'staff');
  await db.exec('set role authenticated');
  assert.equal((await list()).rows[0].status, 'resolved');
  await db.exec('set role service_role');
  await store('customer-photo', 'customer', ['received/customer.jpg']);
  await db.exec('set role authenticated');
  const reopened = (await list()).rows[0];
  assert.equal(reopened.status, 'open');
  assert.equal(reopened.is_unread, true);
  assert.equal(reopened.last_message_body, 'Sent a photo');

  const customerPhoto = (await db.query("select id from support_chat_messages where external_message_id = 'customer-photo'")).rows[0].id;
  await db.query("select public.support_chat_delete_message($1, 'for_you')", [customerPhoto]);
  assert.equal((await list()).rows[0].last_message_body, 'Page reply');
  await db.exec('reset role');
  const localReply = (await db.query(
    "insert into support_chat_messages (thread_id, sender_role, sender_user_id, sender_name, body) values ($1, 'staff', $2, 'Sam', 'Local reply') returning id",
    [thread.id, staff],
  )).rows[0];
  await db.exec('set role authenticated');
  assert.equal((await list()).rows[0].last_message_body, 'Local reply');
  await db.query("select public.support_chat_delete_message($1, 'for_everyone')", [localReply.id]);
  assert.equal((await list()).rows[0].last_message_body, 'Page reply');
  await db.exec('reset role');
  await db.exec("delete from support_chat_messages where external_message_id = 'page-after-resolution'");
  const removal = await db.query("select count(*)::int as count from realtime.sent where event = 'chat_removed' and topic = $1 and private", ['support-chat:thread:' + thread.id]);
  assert.equal(removal.rows[0].count, 3);
  await db.exec('set role authenticated');
  assert.equal((await list()).rows[0].last_message_body, 'Sent a photo');

  await db.exec('set role service_role');
  await db.query("select public.support_chat_receive_messenger('7777', 'legacy-mid', 'Old ingress', 'Messenger customer', null)");
  await db.exec('reset role');
  const topics = (await db.query("select distinct topic from realtime.sent where event = 'chat_changed' and private")).rows;
  assert.ok(topics.some(({ topic }) => topic === 'support-chat:staff-inbox'));
  assert.ok(topics.some(({ topic }) => topic === 'support-chat:thread:' + thread.id));
  assert.deepEqual((await db.query("select public, file_size_limit from storage.buckets where id = 'messenger-chat-images'")).rows,
    [{ public: false, file_size_limit: MESSENGER_MAX_IMAGE_BYTES }]);

  await db.exec(await readFile(new URL('20240101000159_support_chat_deleted_placeholders.sql', migrations), 'utf8'));
  await db.exec('set role service_role');
  const removedImage = (await store('removed-attachment', 'staff', ['sent/remove.jpg'], staff)).rows[0];
  await db.exec('set role authenticated');
  await assert.rejects(db.query('select public.support_chat_staff_delete($1, $2)', [removedImage.message_id, staff]), { code: '42501' });
  const history = () => db.query('select * from public.support_chat_staff_history($1, null, null)', [thread.id]);
  assert.equal((await history()).rows.find((message) => message.id === customerPhoto).body, null);
  assert.ok((await history()).rows.find((message) => message.id === customerPhoto).deleted_at);
  await db.exec('set role service_role');
  const removed = await db.query('select public.support_chat_staff_delete($1, $2) as paths', [removedImage.message_id, staff]);
  assert.deepEqual(removed.rows[0].paths, ['sent/remove.jpg']);
  assert.deepEqual((await store('removed-attachment', 'staff', ['received/retry.jpg'])).rows[0].image_paths, []);
  await db.exec('set role authenticated');
  const placeholder = (await history()).rows[0];
  assert.equal(placeholder.id, removedImage.message_id);
  assert.ok(placeholder.deleted_at);
  assert.equal(placeholder.body, null);
  assert.deepEqual(placeholder.image_paths, []);
  const preview = await db.query('select last_message_deleted, last_sender_role from public.support_chat_list_threads() where id = $1', [thread.id]);
  assert.deepEqual(preview.rows, [{ last_message_deleted: true, last_sender_role: 'staff' }]);

  await db.exec(`
    reset role;
    alter table public.users add column role_id uuid, add column avatar_url text, add column full_name text;
    insert into public.roles values ('00000000-0000-4000-8000-000000000002', 'staff', false);
    update public.users set role_id = '00000000-0000-4000-8000-000000000002', full_name = 'Sam', avatar_url = 'https://example.com/avatar.jpg';
    create or replace function public.current_user_has_permission(text) returns boolean language sql as
      $$ select coalesce(current_setting('test.manage', true) = 'on', false)
        and ($1 <> 'admin.access' or coalesce(current_setting('test.admin', true) = 'on', false)) $$;
  `);
  await db.exec(await readFile(new URL('20240101000160_staff_group_chat.sql', migrations), 'utf8'));
  await db.exec("set test.admin = 'on'; set role authenticated");
  const pinned = () => db.query("select * from public.support_chat_list_threads('staff_group')");
  const staffThread = (await pinned()).rows[0];
  assert.equal(staffThread.channel, 'staff_group');
  assert.equal(staffThread.last_message_body, null);
  assert.ok((await list()).rows.every((row) => row.id !== staffThread.id));
  const sendStaff = () => db.query("select public.support_chat_send_message($1, 'Internal message')", [staffThread.id]);
  await sendStaff();
  const groupHistory = () => db.query('select * from public.support_chat_staff_history($1, null, null)', [staffThread.id]);
  const staffMessage = (await groupHistory()).rows[0];
  assert.equal(staffMessage.sender_name, 'Sam');
  assert.equal(staffMessage.sender_avatar_url, 'https://example.com/avatar.jpg');
  assert.equal((await pinned()).rows[0].last_message_body, 'Internal message');
  await db.exec("set test.admin = 'off'");
  assert.deepEqual((await pinned()).rows, []);
  assert.deepEqual((await groupHistory()).rows, []);
  assert.deepEqual((await db.query('select id from public.support_chat_messages where thread_id = $1', [staffThread.id])).rows, []);
  await assert.rejects(sendStaff(), /permission to use Staff Group Chat/);
  await db.exec('reset role');
  const groupBroadcast = await db.query("select 1 from realtime.sent where topic = $1 and event = 'chat_changed' and private", ['support-chat:thread:' + staffThread.id]);
  assert.ok(groupBroadcast.rows.length > 0);
});
