import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';

export function WalkInSaleShell({ children }: { children?: ReactNode }) {
  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <AdminPageHeader eyebrow="Sales & Inventory" title="New walk-in sale" subtitle="Select branch stock, record payment, and complete the sale." />
        </div>
        <Button type="button" variant="outline" asChild>
          <Link prefetch={false} href="/admin/orders">Back to orders</Link>
        </Button>
      </header>
      {children ?? <p role="status" className="rounded-xl border bg-card p-4">Loading selling branches…</p>}
    </div>
  );
}
