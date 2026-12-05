export const REALTIME_FALLBACK_MS = 20_000;

// Realtime events that arrive in a hidden tab are refreshed once on return.
export function createVisibleRefresh(
  refresh: () => void | Promise<unknown>,
  { pollIntervalMs = REALTIME_FALLBACK_MS, refreshOnVisible = false } = {},
) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let pending = false;
  let polling = false;
  let disposed = false;

  function schedule() {
    clearTimeout(timer);
    if (disposed || running || document.visibilityState !== 'visible' || (!pending && !polling)) return;
    timer = setTimeout(async () => {
      if (disposed || document.visibilityState !== 'visible') return;
      pending = false;
      running = true;
      try {
        await refresh();
      } catch (error) {
        console.error('Could not refresh live data.', error);
      } finally {
        running = false;
        schedule();
      }
    }, pending ? 200 : pollIntervalMs);
  }

  let visible = document.visibilityState === 'visible';
  function onVisibilityChange() {
    const nowVisible = document.visibilityState === 'visible';
    if (nowVisible && !visible && (polling || refreshOnVisible)) pending = true;
    visible = nowVisible;
    schedule();
  }

  document.addEventListener('visibilitychange', onVisibilityChange);
  return {
    request() { pending = true; schedule(); },
    setPolling(enabled: boolean) { polling = enabled; schedule(); },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    },
  };
}
