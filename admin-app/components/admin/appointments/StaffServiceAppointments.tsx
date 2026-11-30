"use client";

import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import {
  ServiceAppointmentsQueryError,
  useInvalidateServiceAppointmentsQuery,
  useStaffServiceAppointmentOptionsQuery,
  useStaffServiceAppointmentsQuery,
} from "@/data/appointments/client";
import { RealtimeStatus } from "@/components/realtime/RealtimeStatus";
import { useRealtimeChanges } from "@/components/realtime/useRealtimeChanges";
import { StaffAppointmentQueueFilters } from "./StaffAppointmentQueueFilters";
import { StaffServiceAppointmentCard } from "@/components/admin/appointments/StaffServiceAppointmentCard";
import { StaffServiceAppointmentsSkeleton } from "@/components/admin/appointments/StaffServiceAppointmentsSkeleton";
import { StaffServiceAppointmentManagementTabs } from "@/components/admin/appointments/StaffServiceAppointmentManagementTabs";
import {
  StaffServiceAppointmentTabList,
  type StaffAppointmentsTab,
} from "@/components/admin/appointments/StaffServiceAppointmentTabList";
import {
  SERVICE_APPOINTMENT_STATUSES,
  type ServiceAppointmentFilters,
  type StaffAppointmentView,
} from "@/lib/validations/service-appointments";
import type { RealtimeTable } from "@/types/realtime";
const EMPTY_FILTERS: ServiceAppointmentFilters = {
  view: "attention",
  status: "",
  branchId: "",
  date: "",
  search: "",
};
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
  initialSearch = "",
  initialView = "attention",
  canManage,
  canWork,
}: {
  userId: string;
  initialSearch?: string;
  initialView?: StaffAppointmentView;
  canManage: boolean;
  canWork: boolean;
}) {
  const [activeTab, setActiveTab] =
    useState<StaffAppointmentsTab>("appointments");
  const [visitedManagementTabs, setVisitedManagementTabs] = useState<StaffAppointmentsTab[]>([]);
  const [filters, setFilters] = useState(() => ({ ...EMPTY_FILTERS, view: initialView, search: initialSearch }));
  const [searchValue, setSearchValue] = useState(initialSearch);
  const [openAppointmentId, setOpenAppointmentId] = useState<string | null>(
    null,
  );
  const optionsQuery = useStaffServiceAppointmentOptionsQuery(userId);
  const appointmentsQuery = useStaffServiceAppointmentsQuery(userId, filters);
  const invalidateAppointmentQueries = useInvalidateServiceAppointmentsQuery();
  const invalidateOnRealtimeChange = useCallback(() => {
    void invalidateAppointmentQueries();
  }, [invalidateAppointmentQueries]);
  const realtimeState = useRealtimeChanges(
    `staff-service-appointments-${userId}`,
    canManage ? MANAGED_APPOINTMENT_REALTIME_TABLES : APPOINTMENT_REALTIME_TABLES,
    invalidateOnRealtimeChange
  );
  const branches = optionsQuery.data?.branches ?? [];
  const selectedTab = canManage ? activeTab : "appointments";
  const isInitialAppointmentsLoad =
    selectedTab === "appointments" &&
    !appointmentsQuery.data &&
    appointmentsQuery.isPending;
  function updateFilter(field: Exclude<keyof ServiceAppointmentFilters, "view">, value: string) {
    setOpenAppointmentId(null);
    setFilters((current) => ({ ...current, [field]: value }));
  }
  useEffect(() => {
    const search = searchValue.trim();
    if (search === filters.search) return;
    const timeout = window.setTimeout(() => {
      setOpenAppointmentId(null);
      setFilters((current) => ({ ...current, search }));
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [filters.search, searchValue]);
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">
            Workshop operations
          </p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight">
            Service appointments
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Review customer requests, confirm schedules, and track service work.
          </p>
        </div>
        {!isInitialAppointmentsLoad && (
          <RealtimeStatus state={realtimeState} />
        )}
      </header>
      <StaffServiceAppointmentTabList
        canManage={canManage}
        selectedTab={selectedTab}
        onSelect={(tab) => {
          setActiveTab(tab);
          if (tab !== "appointments") {
            setVisitedManagementTabs((current) => current.includes(tab) ? current : [...current, tab]);
          }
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
          <StaffAppointmentQueueFilters
            view={filters.view ?? "attention"}
            onChange={(view) => {
              if (filters.view === view) return;
              setOpenAppointmentId(null);
              setFilters((current) => ({ ...current, view, status: "", date: "" }));
            }}
          />
          <div className="grid gap-3 rounded-xl border bg-card p-4 sm:grid-cols-2">
            <Input
              label="Search appointments"
              helperText="Search by appointment number, customer, contact, bike, or branch."
              type="search"
              placeholder="Appointment, customer, phone, or bike"
              value={searchValue}
              maxLength={100}
              leadingIcon={<Search className="h-4 w-4" />}
              onChange={(event) => setSearchValue(event.currentTarget.value)}
            />
            {filters.view !== "upcoming" && (
              <Select
                label="Status"
                helperText="Show appointments in a specific status."
                value={filters.status}
                onValueChange={(value) => {
                  const status =
                    SERVICE_APPOINTMENT_STATUSES.find(
                      (item) => item === value,
                    ) ?? "";
                  updateFilter("status", status);
                }}
              >
                <option value="">All statuses</option>
                {SERVICE_APPOINTMENT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status.replaceAll("_", " ")}
                  </option>
                ))}
              </Select>
            )}
            <Select
              label="Branch"
              helperText="Limit results to a branch you can access."
              value={filters.branchId}
              onValueChange={(value) =>
                updateFilter("branchId", value)
              }
            >
              <option value="">All accessible branches</option>
              {branches.map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </Select>
            <DatePicker
              label="Scheduled date"
              name="scheduledDateFilter"
              helperText="Filter by scheduled date in Philippine time."
              value={filters.date}
              onChange={(date) => {
                setOpenAppointmentId(null);
                setFilters((current) => ({ ...current, date, view: date ? "history" : current.view }));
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
          {appointmentsQuery.data && (
            <>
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
              {appointmentsQuery.data.length ? (
                <div className="space-y-4">
                  {appointmentsQuery.data.map((appointment) => (
                    <StaffServiceAppointmentCard
                      key={appointment.id}
                      appointment={appointment}
                      referenceTime={appointmentsQuery.dataUpdatedAt}
                      userId={userId}
                      canManage={canManage}
                      canWork={canWork}
                      cardOpen={openAppointmentId === appointment.id}
                      onCardOpenChange={(open) =>
                        setOpenAppointmentId(open && !appointmentsQuery.isPlaceholderData ? appointment.id : null)
                      }
                    />
                  ))}
                  <p className="text-center text-xs text-muted-foreground">
                    Showing up to 100 appointments per filter.
                  </p>
                </div>
              ) : !appointmentsQuery.isPlaceholderData && (
                <div className="rounded-xl border bg-card p-8 text-center">
                  <h2 className="font-semibold">
                    {filters.view === "attention" && !filters.search && !filters.branchId && !filters.status
                      ? "No appointments need attention"
                      : "No appointments match these filters"}
                  </h2>
                  <p className="mt-2 text-sm text-muted-foreground">
                    Try changing the filters or check again later.
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      </section>
      {canManage && (
        <StaffServiceAppointmentManagementTabs
          visitedTabs={visitedManagementTabs}
          userId={userId}
          branches={branches}
          selectedTab={selectedTab}
          optionsQuery={optionsQuery}
        />
      )}
    </div>
  );
}
