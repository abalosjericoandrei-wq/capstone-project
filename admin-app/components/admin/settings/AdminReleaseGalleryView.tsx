"use client";

import { AdminPageHeader } from "@/components/admin/AdminPageHeader";
import { CustomerReleasesSkeleton } from "./CustomerReleasesSkeleton";
import { useQuery } from "@tanstack/react-query";
import { redirect } from "next/navigation";
import { useVerifiedAdminProfile } from "@/components/providers/AdminProvider";
import { Button } from "@/components/ui/Button";
import { CustomerReleaseManager } from "@/components/admin/settings/CustomerReleaseManager";
import { getAdminReleaseGallery } from "@/data/actions/admin-release-gallery";
import { hasPermission, PERMISSIONS } from "@/lib/permissions";
import type { UserProfile } from "@/types/database";

function Gallery({ profile }: { profile: UserProfile }) {
  const query = useQuery({
    queryKey: [
      "admin-release-gallery",
      profile.id,
      profile.branch_id,
      profile.role_id,
      profile.is_full_access,
      profile.permissions,
    ],
    queryFn: () => getAdminReleaseGallery(profile.id),
    retry: false,
    staleTime: 30_000,
    gcTime: Infinity,
  });
  if (!query.data && query.isPending)
    return <CustomerReleasesSkeleton canApprove={profile.is_full_access} />;
  if (!query.data)
    return (
      <div role="alert" className="space-y-2">
        <p>Customer releases are temporarily unavailable.</p>
        <Button variant="outline" onClick={() => void query.refetch()}>
          Try again
        </Button>
      </div>
    );
  return (
    <>
      {query.data.ordersUnavailable && (
        <p role="alert" className="text-sm text-muted-foreground">
          Completed orders are temporarily unavailable. You can still submit a
          standalone photo.
        </p>
      )}
      <CustomerReleaseManager
        {...query.data}
        userId={profile.id}
        canApprove={profile.is_full_access}
        onDataChanged={() => void query.refetch()}
      />
    </>
  );
}

export function AdminReleaseGalleryView() {
  const profile = useVerifiedAdminProfile();
  if (!profile) return null;
  if (
    profile.scope !== "staff" ||
    !hasPermission(profile, PERMISSIONS.adminAccess) ||
    (!profile.is_full_access && !hasPermission(profile, PERMISSIONS.ordersRead))
  )
    redirect("/no-access");
  return (
    <div className="space-y-6">
      <header>
        <AdminPageHeader
          eyebrow="Customers & Support"
          title="Customer releases"
          subtitle="Upload customer handover photos, link completed orders, and manage public gallery approvals."
        />
      </header>
      <Gallery profile={profile} />
    </div>
  );
}
