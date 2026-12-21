"use client";

import Link from "next/link";
import { ClipboardList, MessageSquareText, CircleHelp } from "lucide-react";
import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { useAdminProfile } from "@/components/providers/AdminProvider";
import { Button } from "@/components/ui/Button";
import { ServiceAppointmentStatusBadge } from "@/components/appointments/ServiceAppointmentStatusBadge";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import { formatAppointmentBikeName } from "@/lib/appointment-bike-name";
import { useAdminDashboardQuery } from "@/data/dashboard/admin-dashboard-client";
import type { TechnicianDashboardData } from "@/data/dashboard/technician-queries";
import { DashboardRealtimeRefresh } from "./DashboardRealtimeRefresh";
import { dashboardLinkClass } from "./dashboard-links";

const dateFormat = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});
const serviceLabels = {
  maintenance: "Maintenance",
  repair: "Repair",
  inspection: "Inspection",
  other: "Other",
};

export function TechnicianDashboard() {
  const profile = useAdminProfile();
  const query = useAdminDashboardQuery(profile, null);
  const data = query.data?.data.technician;
  const canWork =
    hasPermission(profile, PERMISSIONS.serviceAppointmentsRead) &&
    hasPermission(profile, PERMISSIONS.serviceAppointmentsWork);
  const actions = [
    ...(canWork
      ? [{ href: "/admin/my-tasks", label: "My tasks", icon: ClipboardList }]
      : []),
    ...(hasPermission(profile, PERMISSIONS.supportChatManage)
      ? [
          {
            href: "/admin/chats",
            label: "Customer chats",
            icon: MessageSquareText,
          },
        ]
      : []),
    ...(hasPermission(profile, PERMISSIONS.adminAccess)
      ? [{ href: "/admin/help", label: "Staff Guide", icon: CircleHelp }]
      : []),
  ];
  const metrics = data
    ? ([
        ["Today's tasks", data.todayCount],
        ["Upcoming appointments", data.upcomingCount],
        ["Services in progress", data.inProgressCount],
        ["Completed services today", data.completedCount],
      ] as const)
    : [];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-col gap-4 border-b pb-6 lg:flex-row lg:items-end lg:justify-between">
        <AdminPageHeader
          eyebrow="Overview"
          title={`Welcome back, ${profile.full_name?.split(" ")[0] || "there"}.`}
          subtitle="Manage your assigned service appointments, tasks, and schedule across all branches."
        />
        <div className="space-y-1 lg:max-w-xs">
          <p className="font-semibold">All branches</p>
          <p className="text-xs text-muted-foreground">
            On-call technician assigned to service appointments across all
            branches.
          </p>
        </div>
      </header>
      {/* {canWork && (
        <DashboardRealtimeRefresh
          profile={profile}
          tables={["service_appointments"]}
        />
      )} */}
      {query.isPending && (
        <p role="status">Loading your assigned appointments?</p>
      )}
      {query.isError && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">
            Your dashboard could not be refreshed.
          </p>
          <Button variant="outline" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {data && (
        <>
          <section
            aria-label="Overview metrics"
            className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4"
          >
            {metrics.map(([label, value]) => (
              <Link
                key={label}
                href="/admin/my-tasks"
                prefetch={false}
                className={`rounded-lg border bg-card p-5 shadow-sm hover:border-primary/40 ${dashboardLinkClass}`}
              >
                <p className="text-sm text-muted-foreground">{label}</p>
                <p className="mt-3 text-3xl font-semibold">{value}</p>
              </Link>
            ))}
          </section>
          <Schedule
            title="Today's schedule"
            rows={data.today}
            empty="No appointments scheduled for today."
            note={
              data.todayCount > data.today.length
                ? "Showing the first 50 appointments. View all in My tasks."
                : undefined
            }
          />
          <Schedule
            title="Upcoming appointments"
            rows={data.upcoming}
            empty="No upcoming appointments."
            note="Next assigned appointments across all branches."
          />
        </>
      )}
      {actions.length > 0 && (
        <section aria-labelledby="technician-actions">
          <h2 id="technician-actions" className="mb-3 text-lg font-semibold">
            Quick actions
          </h2>
          <div className="flex flex-wrap gap-2">
            {actions.map(({ href, label, icon: Icon }) => (
              <Link
                key={href}
                href={href}
                prefetch={false}
                className={`flex min-h-12 items-center gap-2 rounded-md border bg-card px-4 hover:bg-accent ${dashboardLinkClass}`}
              >
                <Icon className="size-4 text-primary" aria-hidden="true" />
                {label}
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Schedule({
  title,
  rows,
  empty,
  note,
}: {
  title: string;
  rows: TechnicianDashboardData["today"];
  empty: string;
  note?: string;
}) {
  return (
    <section className="rounded-xl border bg-card">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b p-4">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Link
          href="/admin/my-tasks"
          prefetch={false}
          className="text-sm font-medium text-primary hover:underline"
        >
          My tasks
        </Link>
      </header>
      {note && (
        <p className="px-4 pt-3 text-xs text-muted-foreground">{note}</p>
      )}
      {!rows.length ? (
        <p className="p-5 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <ul className="divide-y">
          {rows.map((job) => (
            <li
              key={job.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1 text-sm">
                <p className="font-semibold">
                  {job.appointment_number} ? {job.customer_name}
                </p>
                <p>
                  {job.scheduled_at &&
                    dateFormat.format(new Date(job.scheduled_at))}{" "}
                  ? {job.branch_name}
                </p>
                <p className="text-muted-foreground">
                  {serviceLabels[job.service_type]} ?{" "}
                  {formatAppointmentBikeName(job.bike_make, job.bike_model)}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <ServiceAppointmentStatusBadge status={job.status} />
                <Link
                  href={
                    "/admin/my-tasks?q=" +
                    encodeURIComponent(job.appointment_number)
                  }
                  prefetch={false}
                  className={`rounded-md border px-3 py-2 text-sm hover:bg-accent ${dashboardLinkClass}`}
                >
                  View task
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
