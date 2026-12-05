"use client";

import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { SmartLink } from "@/components/ui/SmartLink";
import { Menu, Moon, Sun, X } from "lucide-react";
import { UserNav } from "@/components/auth/UserNav";
import { AdminNotificationBell } from "@/components/admin/notifications/AdminNotificationBell";
import { useCrmFollowUpRealtime } from "@/data/crm/client";
import { Sidebar } from "@/components/layout/Sidebar";
import {
  getAdminThemeSnapshot,
  getServerAdminThemeSnapshot,
  saveAdminThemePreference,
  subscribeToAdminTheme,
} from "@/data/admin-theme";
import type { UserProfile } from "@/types/database";

interface DashboardShellProps {
  user: UserProfile | null;
  children: ReactNode;
}

export function DashboardShell({ user, children }: DashboardShellProps) {
  useCrmFollowUpRealtime(user);
  const [mobileOpen, setMobileOpen] = useState(false);
  const themeSnapshot = useSyncExternalStore(
    subscribeToAdminTheme,
    getAdminThemeSnapshot,
    getServerAdminThemeSnapshot,
  );
  const themePreference = themeSnapshot.startsWith("system")
    ? "system"
    : themeSnapshot;
  const isDark = themeSnapshot.endsWith("dark");

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.adminTheme = themePreference;
    root.classList.toggle("dark", isDark);
  }, [themePreference, isDark]);

  useEffect(() => {
    const root = document.documentElement;
    return () => {
      delete root.dataset.adminTheme;
      root.classList.remove("dark");
    };
  }, []);

  const toggleTheme = () => {
    const nextPreference =
      themePreference === "system" ? (isDark ? "light" : "dark") : "system";
    saveAdminThemePreference(nextPreference);
  };
  const themeAction =
    themePreference === "system"
      ? `Switch to ${isDark ? "light" : "dark"} mode`
      : "Use system theme";

  return (
    <div className="min-h-dvh bg-background">
      <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 print:hidden">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
          <button
            type="button"
            className="rounded-md p-2 transition-colors hover:bg-accent lg:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          <SmartLink
            prefetch={true}
            href="/admin"
            className="text-lg font-bold"
          >
            {user?.role_name || "Admin"} Portal
          </SmartLink>

          <div className="ml-auto flex items-center gap-3">
            <button
              type="button"
              onClick={toggleTheme}
              className="rounded-md p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={themeAction}
              aria-pressed={isDark}
              title={themeAction}
            >
              {isDark ? (
                <Sun className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Moon className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
            {user && <AdminNotificationBell userId={user.id} />}
            <UserNav user={user} />
          </div>
        </div>
      </header>

      <div className="flex">
        <Sidebar
          user={user}
          className="sticky top-16 hidden h-[calc(100vh-4rem)] lg:flex print:hidden"
        />

        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden print:hidden">
            <button
              type="button"
              className="absolute inset-0 bg-black/50"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
            />
            <div className="absolute inset-y-0 left-0 flex w-64 flex-col overflow-hidden bg-background shadow-xl">
              <div className="flex h-16 shrink-0 items-center justify-between border-b px-4">
                <span className="text-lg font-bold">Admin App</span>
                <button
                  type="button"
                  className="rounded-md p-2 hover:bg-accent"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close navigation menu"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <Sidebar
                user={user}
                className="flex min-h-0 w-full flex-1 border-r-0"
                onNavigate={() => setMobileOpen(false)}
              />
            </div>
          </div>
        )}

        <main className="min-w-0 flex-1 p-4 pb-16 sm:p-6 sm:pb-6 lg:p-8 lg:pb-8 print:p-0">
          {children}
        </main>
      </div>
    </div>
  );
}
