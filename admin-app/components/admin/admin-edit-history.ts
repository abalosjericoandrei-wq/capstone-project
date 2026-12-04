const positionKey = '__njetAdminHistoryPosition';

function position(state: unknown): number | undefined {
  const value = (state as Record<string, unknown> | null)?.[positionKey];
  return typeof value === 'number' ? value : undefined;
}

export function guardAdminHistory(
  onTraverse: (resume: () => void) => boolean,
  isDirty: () => boolean,
) {
  const push = history.pushState;
  const replace = history.replaceState;
  const navigation = (window as Window & { navigation?: { currentEntry?: { index: number } } }).navigation;
  let index = navigation?.currentEntry?.index ?? position(history.state) ?? 0;
  let active = true;
  let restoring = false;
  let continuing = false;
  let queuedDelta = 0;

  function pushState(this: History, state: unknown, unused: string, url?: string | URL | null) {
    if (!active) return push.call(this, state, unused, url);
    push.call(this, { ...state as object, [positionKey]: index + 1 }, unused, url);
    index += 1;
  }

  function replaceState(this: History, state: unknown, unused: string, url?: string | URL | null) {
    return replace.call(this, active ? { ...state as object, [positionKey]: index } : state, unused, url);
  }

  history.pushState = pushState;
  history.replaceState = replaceState;
  history.replaceState(history.state, '');

  function pop(event: PopStateEvent) {
    if (restoring) {
      restoring = false;
      event.stopImmediatePropagation();
      if (queuedDelta) {
        const delta = queuedDelta;
        queuedDelta = 0;
        continuing = true;
        history.go(delta);
      }
      return;
    }
    const target = navigation?.currentEntry?.index ?? position(event.state) ?? index - 1;
    const delta = target - index;
    if (continuing || !delta || !isDirty()) {
      continuing = false;
      index = target;
      return;
    }

    if (!onTraverse(() => {
      if (restoring) queuedDelta = delta;
      else {
        continuing = true;
        history.go(delta);
      }
    })) return;

    event.stopImmediatePropagation();
    restoring = true;
    history.go(-delta);
  }

  window.addEventListener('popstate', pop, true);
  return () => {
    active = false;
    window.removeEventListener('popstate', pop, true);
    if (history.pushState === pushState) history.pushState = push;
    if (history.replaceState === replaceState) history.replaceState = replace;
  };
}