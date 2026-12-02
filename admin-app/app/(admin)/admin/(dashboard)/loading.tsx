"use client";

import { StaffLandingPage } from "@/components/dashboard/StaffLandingPage";
import { useVerifiedAdminProfile } from "@/components/providers/AdminProvider";

export default function AdminLoading() {
  const profile = useVerifiedAdminProfile();
  if (!profile) return null;
  return <StaffLandingPage />;
}
