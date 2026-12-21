import dynamic from 'next/dynamic';
import { Button } from '@/components/ui/Button';
import { ServiceAppointmentsQueryError } from '@/data/appointments/client';
import type { useStaffServiceAppointmentOptionsQuery } from '@/data/appointments/client';

const StaffServiceAppointmentForm = dynamic(() => import('./StaffServiceAppointmentForm').then((module) => module.StaffServiceAppointmentForm));

type OptionsQuery = ReturnType<typeof useStaffServiceAppointmentOptionsQuery>;
import type { StaffAppointmentsTab } from './StaffServiceAppointmentTabList';

export function StaffServiceAppointmentManagementTabs({
  userId,
  selectedTab,
  optionsQuery,
  visitedCreate,
}: {
  userId: string;
  selectedTab: StaffAppointmentsTab;
  optionsQuery: OptionsQuery;
  visitedCreate: boolean;
}) {
  return (
    <>
      <section
        id="appointments-create-panel"
        role="tabpanel"
        aria-labelledby="appointments-create-tab"
        tabIndex={0}
        hidden={selectedTab !== 'create'}
        className="rounded-xl border bg-card p-5 sm:p-6"
      >
        <header className="mb-5">
          <h2 className="text-xl font-semibold">Create Appointment</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Schedule and assign a confirmed service appointment.
          </p>
        </header>
        {optionsQuery.isPending ? (
          <div
            className="h-20 animate-pulse rounded-lg bg-muted"
            role="status"
            aria-label="Loading appointment setup"
          />
        ) : optionsQuery.data?.branches.length ? (
          visitedCreate && <StaffServiceAppointmentForm active={selectedTab === 'create'} userId={userId} branches={optionsQuery.data.branches} />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              {optionsQuery.error instanceof ServiceAppointmentsQueryError
                ? optionsQuery.error.message
                : 'No service branches are available to your account.'}
            </p>
            {optionsQuery.isError && (
              <Button type="button" variant="outline" onClick={() => { void optionsQuery.refetch(); }}>
                Retry branch options
              </Button>
            )}
          </div>
        )}
      </section>

    </>
  );
}
