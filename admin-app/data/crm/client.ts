'use client';

import { useEffect } from 'react';
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { getAdminCrmCustomer, getAdminCrmCustomers, getAdminCrmFollowUpCount, getAdminCrmFollowUps } from '@/data/crm/browser-queries';
import type { getCrmQueueFilters } from '@/lib/crm-view';
import type { UserProfile } from '@/types/database';
import { createClient } from '@/data/supabase/client';
import { createVisibleRefresh } from '@/data/visible-refresh';
import { hasPermission, isStaff, PERMISSIONS } from '@/lib/permissions';
import type { CrmCustomer } from '@/types/crm';

const crmKey = ['admin-crm'] as const;
function scope(profile: UserProfile) {
  return [...crmKey, profile.id, profile.branch_id, profile.is_full_access, [...profile.permissions].sort()];
}

export function useCrmCustomers(profile: UserProfile, search: string, page: number) {
  return useQuery({
    queryKey: [...scope(profile), 'directory', search, page],
    placeholderData: keepPreviousData,
    queryFn: () => getAdminCrmCustomers(profile, search, page),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useCrmFollowUps(profile: UserProfile, filters: ReturnType<typeof getCrmQueueFilters>) {
  return useQuery({
    queryKey: [...scope(profile), 'follow-ups', filters],
    placeholderData: keepPreviousData,
    queryFn: () => getAdminCrmFollowUps(profile, filters),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useCrmCustomer(profile: UserProfile, customerId: string) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [...scope(profile), 'customer', customerId],
    queryFn: () => getAdminCrmCustomer(profile, customerId),
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const preview = query.isPending
    ? client.getQueriesData<CrmCustomer[]>({ queryKey: [...scope(profile), 'directory'] })
        .flatMap(([, customers]) => customers ?? []).find((customer) => customer.id === customerId)
    : undefined;
  return { query, preview };
}

export function useCrmFollowUpCount(profile: UserProfile) {
  return useQuery({
    queryKey: [...scope(profile), 'open-count'],
    queryFn: () => getAdminCrmFollowUpCount(profile),
    staleTime: 30_000,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export function useCrmFollowUpRealtime(profile: UserProfile | null) {
  const queryClient = useQueryClient();
  const userId = profile?.id;
  const canRead = isStaff(profile) && hasPermission(profile, PERMISSIONS.adminAccess)
    && hasPermission(profile, PERMISSIONS.crmRead);

  useEffect(() => {
    if (!canRead || !userId) return;
    const supabase = createClient();
    const refresh = createVisibleRefresh(
      () => queryClient.invalidateQueries({ queryKey: crmKey }, { cancelRefetch: false }),
      { pollIntervalMs: 60_000, refreshOnVisible: true },
    );
    let active = true;
    const channel = supabase.channel('crm:follow-ups:' + userId, { config: { private: true } })
      .on('broadcast', { event: 'follow_ups_changed' }, () => refresh.request())
      .subscribe((status) => {
        if (!active) return;
        if (status === 'SUBSCRIBED') {
          refresh.setPolling(false);
          refresh.request();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          refresh.setPolling(true);
        }
      });

    return () => {
      active = false;
      refresh.dispose();
      void supabase.removeChannel(channel);
    };
  }, [canRead, queryClient, userId]);
}

export function useInvalidateCrm() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: crmKey });
}
