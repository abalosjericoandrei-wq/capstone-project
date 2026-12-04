export const REALTIME_FALLBACK_MS = 20_000;

// Realtime events that arrive in a hidden tab are refreshed once on return.
export function createVisibleRefresh(refresh: () => void | Promise<unknown>) {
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
    }, pending ? 200 : REALTIME_FALLBACK_MS);
  }

  function onVisibilityChange() {
    if (document.visibilityState === 'visible' && polling) pending = true;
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
