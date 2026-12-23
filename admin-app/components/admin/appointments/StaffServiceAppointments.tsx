"use client";

import Link from 'next/link';
import { AppointmentSummary } from './AppointmentSummary';
import { AdminTable } from '../AdminTable';
import { TablePagination } from '@/components/ui/TablePagination';
import { navigateAppointmentPage, useAppointmentQueueUrl } from './useAppointmentQueueUrl';
import { WeeklyServiceSchedule } from './WeeklyServiceSchedule';
import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import {
  ServiceAppointmentsQueryError,
  useInvalidateServiceAppointmentsQuery,
  useStaffServiceAppointmentOptionsQuery,
  useStaffServiceAppointmentsQuery,
} from "@/data/appointments/client";
import { LiveUpdatesStatus } from "@/components/realtime/LiveUpdatesStatus";
import { useRealtimeChanges } from "@/components/realtime/useRealtimeChanges";
import { StaffAppointmentFilters } from './StaffAppointmentFilters';
import { StaffAppointmentQueueFilters } from "./StaffAppointmentQueueFilters";
import { StaffServiceAppointmentCard } from "@/components/admin/appointments/StaffServiceAppointmentCard";
import { StaffServiceAppointmentsSkeleton } from "@/components/admin/appointments/StaffServiceAppointmentsSkeleton";
import { StaffServiceAppointmentManagementTabs } from "@/components/admin/appointments/StaffServiceAppointmentManagementTabs";
import {
  StaffServiceAppointmentTabList,
  type StaffAppointmentsTab,
} from "@/components/admin/appointments/StaffServiceAppointmentTabList";
import type { RealtimeTable } from "@/types/realtime";

const APPOINTMENT_REALTIME_TABLES: RealtimeTable[] = [
  "service_appointments",
  "service_appointment_internal_notes",
];
const MANAGED_APPOINTMENT_REALTIME_TABLES: RealtimeTable[] = [
  ...APPOINTMENT_REALTIME_TABLES,
  "service_appointment_cancellation_requests",
  "service_appointment_closures",
];

export function StaffServiceAppointments({
  userId,
  canManage,
  canWork,
}: {
  userId: string;
  canManage: boolean;
  canWork: boolean;
}) {
  const { tabParam, filters, searchValue, setSearchValue, changeFilters } = useAppointmentQueueUrl();
  const [visitedCreate, setVisitedCreate] = useState(tabParam === 'create');
  const [openAppointmentId, setOpenAppointmentId] = useState<string | null>(
    null,
  );
  const optionsQuery = useStaffServiceAppointmentOptionsQuery(userId);
  const invalidateAppointmentQueries = useInvalidateServiceAppointmentsQuery();
  const invalidateOnRealtimeChange = useCallback(() => {
    void invalidateAppointmentQueries();
  }, [invalidateAppointmentQueries]);
  const realtimeState = useRealtimeChanges(
    `staff-service-appointments-${userId}`,
    canManage ? MANAGED_APPOINTMENT_REALTIME_TABLES : APPOINTMENT_REALTIME_TABLES,
    invalidateOnRealtimeChange
  );
  const selectedTab: StaffAppointmentsTab = tabParam === 'schedule' || (tabParam === 'create' && canManage)
    ? tabParam : 'appointments';
  const appointmentsQuery = useStaffServiceAppointmentsQuery(
    userId, filters, realtimeState === "connected", selectedTab === "appointments",
  );
  const trigger = useRef<HTMLButtonElement>(null);
  const selected = appointmentsQuery.data?.appointments.find(item => item.id === openAppointmentId);
  const summaries = (mobile: boolean) => appointmentsQuery.data?.appointments.map(appointment => (
    <AppointmentSummary key={appointment.id} appointment={appointment} mobile={mobile}
      referenceTime={appointmentsQuery.dataUpdatedAt} userId={userId}
      onView={button => {
        if (appointmentsQuery.isPlaceholderData) return;
        trigger.current = button;
        setOpenAppointmentId(appointment.id);
      }} />
  ));
  const pagination = appointmentsQuery.data?.pagination;
  const loadedPage = pagination?.page;
  useEffect(() => {
    if (!appointmentsQuery.isPlaceholderData && loadedPage !== undefined && loadedPage !== filters.page) {
      navigateAppointmentPage(loadedPage, true);
    }
  }, [appointmentsQuery.isPlaceholderData, filters.page, loadedPage]);
  const branches = optionsQuery.data?.branches ?? [];
  const isInitialAppointmentsLoad =
    selectedTab === "appointments" &&
    !appointmentsQuery.data &&
    appointmentsQuery.isPending;
  return (
    <div data-appointment-workspace className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-[1_1_28rem]">
          <AdminPageHeader eyebrow="Workshop" title="Service appointments" subtitle="Review customer requests, confirm schedules, and track service work." />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {canManage && <Button asChild variant="outline" size="sm">
            <Link prefetch={false} href="/admin/settings/branch-schedule">Branch hours &amp; closures</Link>
          </Button>}
          <LiveUpdatesStatus connected={realtimeState === "connected"} />
        </div>
      </header>
      <StaffServiceAppointmentTabList
        canManage={canManage}
        selectedTab={selectedTab}
        onSelect={(tab) => {
          if (tab === selectedTab) return;
          if (tab === 'create') setVisitedCreate(true);
          const url = new URL(window.location.href);
          if (tab === 'appointments') url.searchParams.delete('tab');
          else url.searchParams.set('tab', tab);
          window.history.pushState(null, '', url);
        }}
      />
      <section
        id="appointments-appointments-panel"
        role="tabpanel"
        aria-labelledby="appointments-appointments-tab"
        tabIndex={0}
        hidden={selectedTab !== "appointments"}
      >
        <div className="space-y-4">
          <div className="space-y-3 rounded-xl border bg-card p-3">
            <StaffAppointmentQueueFilters
              status={filters.status}
              counts={appointmentsQuery.data?.counts}
              onChange={(status) => {
                setOpenAppointmentId(null);
                changeFilters({ status });
              }}
            />
            <StaffAppointmentFilters
              filters={filters}
              branches={branches}
              search={searchValue}
              onSearchChange={(value) => {
                setOpenAppointmentId(null);
                setSearchValue(value);
              }}
              onChange={(field, value) => {
                setOpenAppointmentId(null);
                changeFilters({ [field]: value });
              }}
              onClear={() => {
                setOpenAppointmentId(null);
                changeFilters({ status: '', branchId: '', date: '' });
              }}
            />
          </div>
          {optionsQuery.isError && (
            <div className="space-y-2" role="alert">
              <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                Branch filters could not be loaded. Existing appointments remain
                available.
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void optionsQuery.refetch();
                }}
              >
                Retry branch options
              </Button>
            </div>
          )}
          {isInitialAppointmentsLoad && <StaffServiceAppointmentsSkeleton />}
          {!appointmentsQuery.data && appointmentsQuery.isError && (
            <div className="space-y-3">
              <p
                className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive"
                role="alert"
              >
                {appointmentsQuery.error instanceof
                ServiceAppointmentsQueryError
                  ? appointmentsQuery.error.message
                  : "Appointments could not be loaded."}
              </p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  void appointmentsQuery.refetch();
                }}
              >
                Try again
              </Button>
            </div>
          )}
          {selectedTab === "appointments" && appointmentsQuery.data && (
            <div className="@container min-w-0 space-y-4">
              {appointmentsQuery.isError && (
                <p
                  className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
                  role="alert"
                >
                  Appointment updates could not be refreshed. Showing the last
                  loaded data.
                </p>
              )}
              {appointmentsQuery.isPlaceholderData && <p className="text-sm text-muted-foreground" role="status">Updating appointments…</p>}
              {!!appointmentsQuery.data.appointments.length && (
                <ul aria-label="Appointments" className="space-y-3 xl:@min-[60rem]:hidden">{summaries(true)}</ul>
              )}
              <div className={appointmentsQuery.data.appointments.length
                ? "hidden xl:@min-[60rem]:block [&_tr>*]:px-3 [&_tr>*]:wrap-anywhere" : undefined}>
                <AdminTable label="Service appointments in Philippine time"
                  columns={["Appointment / Customer", "Schedule (PHT)", "Branch / Location", "Bike / Service", "Technician", "Status", "Actions"]}
                  loading={appointmentsQuery.isPlaceholderData && !appointmentsQuery.data.appointments.length}
                  empty={!appointmentsQuery.data.appointments.length ? "No appointments match these filters. Try changing the filters or check again later." : undefined}>
                  {summaries(false)}
                </AdminTable>
              </div>
              {selected && (
                <StaffServiceAppointmentCard key={selected.id} appointment={selected} trigger={trigger}
                  referenceTime={appointmentsQuery.dataUpdatedAt} userId={userId}
                  canManage={canManage} canWork={canWork} cardOpen
                  onCardOpenChange={() => setOpenAppointmentId(null)} />
              )}
              {pagination && pagination.totalCount > 0 && (
                <nav aria-label="Appointments pagination" aria-busy={appointmentsQuery.isPlaceholderData}>
                  <TablePagination page={pagination.page} pageSize={pagination.pageSize}
                    total={pagination.totalCount} itemName="appointment"
                    disabled={appointmentsQuery.isPlaceholderData || pagination.page !== filters.page}
                    onPageChange={(page) => {
                      setOpenAppointmentId(null);
                      navigateAppointmentPage(page);
                    }} />
                </nav>
              )}
            </div>
          )}
        </div>
      </section>
      <section id="appointments-schedule-panel" role="tabpanel" aria-labelledby="appointments-schedule-tab"
        tabIndex={0} hidden={selectedTab !== 'schedule'}>
        {selectedTab === 'schedule' && (branches.length ? (
          <WeeklyServiceSchedule userId={userId} branches={branches} initialBranchId={filters.branchId}
            canManage={canManage} canWork={canWork} />
        ) : (
          <div className="space-y-2 rounded-xl border bg-card p-4">
            <p role={optionsQuery.isError ? 'alert' : 'status'} className="text-sm text-muted-foreground">
              {optionsQuery.isPending ? 'Loading service branches...' : optionsQuery.isError
                ? 'Could not load service branches.' : 'No service branches are available.'}
            </p>
            {optionsQuery.isError && <Button type="button" variant="outline" onClick={() => void optionsQuery.refetch()}>Retry</Button>}
          </div>
        ))}
      </section>
      {canManage && (
        <StaffServiceAppointmentManagementTabs
          visitedCreate={visitedCreate || selectedTab === "create"}
          userId={userId}
          selectedTab={selectedTab}
          optionsQuery={optionsQuery}
        />
      )}
    </div>
  );
}
