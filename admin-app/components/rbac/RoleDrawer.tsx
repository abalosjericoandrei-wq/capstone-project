'use client';

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';

const Drawer = createContext<{
  footer: HTMLDivElement | null;
  close: () => void;
} | null>(null);

export function useRoleDrawer() {
  return useContext(Drawer);
}

export function RoleDrawer({ title, onClose, children }: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    root.style.overflow = 'hidden';
    return () => { root.style.overflow = previous; };
  }, []);

  return (
    <Modal open placement="right" title={title} bodyRef={body}
      onClose={() => {
        if (!body.current?.querySelector('form[aria-busy="true"]')) onClose();
      }}
      footer={<div ref={setFooter} className="flex flex-wrap justify-end gap-2 pb-3" />}>
      <Drawer.Provider value={{ footer, close: onClose }}>{children}</Drawer.Provider>
    </Modal>
  );
}

export function RoleActions({ formId, label, busy, disabled }: {
  formId: string;
  label?: string;
  busy: boolean;
  disabled?: boolean;
}) {
  const drawer = useRoleDrawer();
  const actions = <>
    {drawer && <Button type="button" variant="outline" data-admin-cancel disabled={busy} onClick={drawer.close}>
      {label ? 'Cancel' : 'Close'}
    </Button>}
    {label && <Button type="submit" form={formId} loading={busy} disabled={disabled}>{label}</Button>}
  </>;
  if (drawer) return drawer.footer ? createPortal(actions, drawer.footer) : null;
  return label ? <div className="flex justify-end">{actions}</div> : null;
}
