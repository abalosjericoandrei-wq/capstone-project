'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { releasesPath } from '@/lib/customer-releases';
import { SystemSettingsQuery } from '@/components/admin/settings/SystemSettingsQuery';

export function AdminSettingsView() {
  const profile = useVerifiedAdminProfile();
  if (!profile || !(profile.is_full_access)) return null;

  return (
    <div className="space-y-6">
      <header>
        <AdminPageHeader eyebrow="Administration" title="Settings" subtitle="Manage business information, service hours, payment accounts, and storefront policies." />
      </header>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="text-lg font-semibold">Customer Releases / Purchase Gallery</h2>
        <p className="mt-1 text-sm text-muted-foreground">Upload release photos and manage what appears on the storefront.</p>
        <Button asChild variant="outline" className="mt-3"><Link prefetch={true} href={releasesPath}>Manage Customer Releases</Link></Button>
      </section>
      <section className="rounded-xl border bg-card p-5">
        <h2 className="text-lg font-semibold">Branch hours &amp; closures</h2>
        <p className="mt-1 text-sm text-muted-foreground">Manage the service timetable and one-off closures by branch.</p>
        <Button asChild variant="outline" className="mt-3"><Link href="/admin/settings/branch-schedule">Manage branch schedule</Link></Button>
      </section>
      <SystemSettingsQuery userId={profile.id} />
    </div>
  );
}
