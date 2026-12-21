import { useEffect, useLayoutEffect, useRef, useState } from 'react';

export function useMessageScroll(firstId: string | undefined, latestId: string | undefined, loadingOlder: boolean) {
  const list = useRef<HTMLDivElement>(null);
  const history = useRef<HTMLOListElement>(null);
  const nearBottom = useRef(true);
  const previousLatest = useRef<string | undefined>(undefined);
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const [awayFromBottom, setAwayFromBottom] = useState(false);
  const hasMessages = Boolean(latestId);
  const [seenLatest, setSeenLatest] = useState(latestId);

  function onScroll() {
    const element = list.current;
    if (!element) return;
    nearBottom.current = element.scrollHeight - element.clientHeight - element.scrollTop <= 96;
    setAwayFromBottom(!nearBottom.current);
    if (nearBottom.current) setSeenLatest(latestId);
  }

  function rememberAnchor() {
    const element = list.current;
    const top = element?.getBoundingClientRect().top;
    if (top === undefined || !history.current) return;
    const row = Array.from(history.current.children).find(item => item.getBoundingClientRect().bottom > top);
    if (row instanceof HTMLElement && row.dataset.messageId) {
      anchor.current = { id: row.dataset.messageId, top: row.getBoundingClientRect().top };
    }
  }

  useLayoutEffect(() => {
    const element = list.current;
    if (!element) return;
    if (anchor.current) {
      const saved = anchor.current;
      const row = Array.from(history.current?.children ?? []).find(item => (item as HTMLElement).dataset.messageId === saved.id);
      if (row && loadingOlder === false) element.scrollTop += row.getBoundingClientRect().top - saved.top;
      if (!loadingOlder) anchor.current = null;
    } else if (!previousLatest.current || (latestId !== previousLatest.current && nearBottom.current)) {
      element.scrollTop = element.scrollHeight;
    }
    previousLatest.current = latestId;
  }, [firstId, latestId, loadingOlder]);

  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      if (nearBottom.current && !anchor.current) element.scrollTop = element.scrollHeight;
    });
    observer.observe(element);
    const content = history.current;
    if (content) observer.observe(content);
    return () => observer.disconnect();
  }, [hasMessages]);

  return {
    list, history, onScroll, rememberAnchor,
    hasNewMessages: Boolean(latestId && latestId !== seenLatest && awayFromBottom),
    scrollToLatest() {
      if (list.current) list.current.scrollTop = list.current.scrollHeight;
      nearBottom.current = true;
      setAwayFromBottom(false);
      setSeenLatest(latestId);
    },
  };
}
