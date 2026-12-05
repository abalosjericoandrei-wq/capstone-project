import assert from 'node:assert/strict';
import test from 'node:test';
import { createVisibleRefresh, REALTIME_FALLBACK_MS } from '../data/visible-refresh.ts';

test('foreground refresh coalesces hidden updates, avoids overlap, and stops on dispose', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const document = Object.assign(new EventTarget(), { visibilityState: 'hidden' });
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  t.after(() => originalDocument
    ? Object.defineProperty(globalThis, 'document', originalDocument)
    : delete globalThis.document);

  let calls = 0;
  let finish;
  const scheduler = createVisibleRefresh(() => {
    calls++;
    return new Promise((resolve) => { finish = resolve; });
  });
  scheduler.setPolling(true);
  scheduler.request();
  scheduler.request();
  t.mock.timers.tick(REALTIME_FALLBACK_MS * 2);
  assert.equal(calls, 0);

  document.visibilityState = 'visible';
  document.dispatchEvent(new Event('visibilitychange'));
  t.mock.timers.tick(200);
  assert.equal(calls, 1);
  scheduler.request();
  t.mock.timers.tick(REALTIME_FALLBACK_MS * 2);
  assert.equal(calls, 1);

  finish();
  await Promise.resolve();
  t.mock.timers.tick(200);
  assert.equal(calls, 2);
  finish();
  await Promise.resolve();

  scheduler.setPolling(false);
  t.mock.timers.tick(REALTIME_FALLBACK_MS * 2);
  assert.equal(calls, 2);
  scheduler.request();
  scheduler.dispose();
  t.mock.timers.tick(REALTIME_FALLBACK_MS * 2);
  assert.equal(calls, 2);
});

test('live refresh catches up once on return and polls only during a disconnect', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document });
  t.after(() => originalDocument
    ? Object.defineProperty(globalThis, 'document', originalDocument)
    : delete globalThis.document);

  let calls = 0;
  const refresh = createVisibleRefresh(() => { calls++; }, {
    pollIntervalMs: 60_000,
    refreshOnVisible: true,
  });
  const changeVisibility = (visibilityState) => {
    document.visibilityState = visibilityState;
    document.dispatchEvent(new Event('visibilitychange'));
  };

  t.mock.timers.tick(120_000);
  assert.equal(calls, 0);
  changeVisibility('hidden');
  changeVisibility('visible');
  changeVisibility('visible');
  t.mock.timers.tick(200);
  await Promise.resolve();
  assert.equal(calls, 1);
  t.mock.timers.tick(120_000);
  assert.equal(calls, 1);

  refresh.setPolling(true);
  t.mock.timers.tick(59_999);
  assert.equal(calls, 1);
  t.mock.timers.tick(1);
  await Promise.resolve();
  assert.equal(calls, 2);
  refresh.setPolling(false);
  t.mock.timers.tick(120_000);
  assert.equal(calls, 2);
  refresh.request();
  refresh.dispose();
  t.mock.timers.tick(200);
  assert.equal(calls, 2);
});
