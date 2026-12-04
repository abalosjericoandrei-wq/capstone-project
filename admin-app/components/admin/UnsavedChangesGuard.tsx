'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { getDirtyAdminForms, markAdminFormSaved, rememberAdminEditForm } from './admin-edit-form-state';
import { guardAdminHistory } from './admin-edit-history';

type Confirmation = { proceed: () => void; forms: HTMLFormElement[] };

export function useUnsavedChangesGuard() {
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  useEffect(() => {
    let replaying = false;
    function confirm(proceed: () => void, forms = getDirtyAdminForms()) {
      if (forms.length === 0) return false;
      setConfirmation({ proceed, forms });
      return true;
    }

    function click(event: MouseEvent) {
      if (replaying || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!(event.target instanceof Element)) return;
      const cancel = event.target.closest<HTMLElement>('[data-admin-cancel]');
      const form = cancel?.closest('form') ?? cancel?.closest('dialog');
      const link = event.target.closest<HTMLAnchorElement>('a[href]');
      const target = cancel ?? link;
      if (!target) return;
      if (!cancel && link) {
        if (link.download || (link.target && link.target !== '_self')) return;
        const url = new URL(link.href);
        if (!['http:', 'https:'].includes(url.protocol) || url.href === window.location.href) return;
        if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search) return;
      }

      const proceed = () => {
        replaying = true;
        try { target.click(); }
        finally { replaying = false; }
      };
      if (confirm(proceed, getDirtyAdminForms(form ?? undefined))) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    }

    function closeDialog(event: Event) {
      if (!(event.target instanceof HTMLDialogElement)) return;
      const close = (event as CustomEvent<() => void>).detail;
      if (confirm(close, getDirtyAdminForms(event.target))) event.preventDefault();
    }

    function beforeUnload(event: BeforeUnloadEvent) {
      if (getDirtyAdminForms().length === 0) return;
      event.preventDefault();
      event.returnValue = true;
    }

    const cleanHistory = guardAdminHistory((resume) => confirm(resume), () => getDirtyAdminForms().length > 0);
    const remember = (event: Event) => rememberAdminEditForm(event.target);
    const editEvents = ['focusin', 'pointerdown', 'keydown', 'beforeinput', 'submit'];
    for (const name of editEvents) document.addEventListener(name, remember, true);
    document.addEventListener('click', click, true);
    document.addEventListener('admin-edit-close', closeDialog);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      cleanHistory();
      for (const name of editEvents) document.removeEventListener(name, remember, true);
      document.removeEventListener('click', click, true);
      document.removeEventListener('admin-edit-close', closeDialog);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, []);

  const keepEditing = useCallback(() => setConfirmation(null), []);
  function discardChanges() {
    if (!confirmation) return;
    for (const form of confirmation.forms) markAdminFormSaved(form);
    setConfirmation(null);
    confirmation.proceed();
  }

  return { confirmation, keepEditing, discardChanges };
}

export function UnsavedChangesGuard() {
  const { confirmation, keepEditing, discardChanges } = useUnsavedChangesGuard();
  return (
    <Modal open={Boolean(confirmation)} onClose={keepEditing} title="Discard unsaved changes?"
      footer={
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={keepEditing}>Keep editing</Button>
          <Button type="button" variant="destructive" onClick={discardChanges}>Discard changes</Button>
        </div>
      }>
      <p className="text-sm text-muted-foreground">Your changes will be lost if you leave without saving.</p>
    </Modal>
  );
}