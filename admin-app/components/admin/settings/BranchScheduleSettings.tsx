'use client';

import Link from 'next/link';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { AppointmentClosureCalendar } from '@/components/admin/appointments/AppointmentClosureCalendar';
import { Button } from '@/components/ui/Button';
import { useStaffServiceAppointmentOptionsQuery } from '@/data/appointments/client';

export function BranchScheduleSettings({ userId }: { userId: string }) {
  const branches = useStaffServiceAppointmentOptionsQuery(userId);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <AdminPageHeader eyebrow="Settings" title="Branch hours & closures"
          subtitle="Set weekly operating hours and manage one-off branch closures." />
        <Button asChild variant="outline"><Link href="/admin/appointments">Back to appointments</Link></Button>
      </header>
      {branches.isPending && <p role="status" className="text-sm text-muted-foreground">Loading service branches...</p>}
      {branches.isError && (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-destructive">Could not load service branches.</p>
          <Button type="button" variant="outline" onClick={() => void branches.refetch()}>Retry</Button>
        </div>
      )}
      {branches.data && <AppointmentClosureCalendar userId={userId} branches={branches.data.branches} />}
    </div>
  );
}
