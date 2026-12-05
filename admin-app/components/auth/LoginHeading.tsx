'use client';

import { useCallback, useEffect, useRef } from 'react';
import { LOGIN_PATHS, loginPathForDestination, type LoginPortal } from '@/lib/customer-routes';

export function LoginHeading({ portal, redirect }: { portal: LoginPortal; redirect: string | null }) {
  const clicks = useRef({ count: 0, startedAt: 0 });
  const revealed = useRef(false);

  const openStaffPortal = useCallback(() => {
    if (revealed.current) return;
    revealed.current = true;
    const query = redirect && loginPathForDestination(redirect) === LOGIN_PATHS.staff
      ? '?' + new URLSearchParams({ redirect })
      : '';
    window.location.assign(LOGIN_PATHS.staff + query);
  }, [redirect]);

  useEffect(() => {
    if (portal !== 'customer') return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.repeat || event.isComposing ||
          !event.ctrlKey || !event.shiftKey || event.altKey || event.metaKey ||
          event.key.toLowerCase() !== 'a') return;
      if (event.target instanceof Element &&
          event.target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"]')) return;
      event.preventDefault();
      openStaffPortal();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openStaffPortal, portal]);

  function onHeadingClick() {
    const now = performance.now();
    if (!clicks.current.count || now - clicks.current.startedAt > 3000) {
      clicks.current = { count: 0, startedAt: now };
    }
    if (++clicks.current.count === 5) openStaffPortal();
  }

  return (
    <div className="mb-8 text-center">
      <h1
        className="text-2xl font-bold tracking-tight sm:text-3xl"
        onClick={portal === 'customer' ? onHeadingClick : undefined}
      >
        {portal === 'staff' ? 'Admin & Staff Portal' : 'Customer Login'}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {portal === 'staff' ? 'Sign in with your staff account' : 'Sign in to your customer account'}
      </p>
    </div>
  );
}
