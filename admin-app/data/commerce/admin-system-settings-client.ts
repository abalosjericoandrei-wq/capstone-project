'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getAdminSystemSettingsAction } from '@/data/actions/admin-system-settings';

export const adminSystemSettingsQueryKey = [
  'commerce',
  'admin-system-settings',
] as const;

export class AdminSystemSettingsQueryError extends Error {}

export function useAdminSystemSettingsQuery(userId: string, category: "business"|"checkout"|"payments"|"policies") {
  return useQuery({
    queryKey: [...adminSystemSettingsQueryKey, userId,category],
    queryFn: async () => {
      const result = await getAdminSystemSettingsAction(category);
      if (!result.success) throw new AdminSystemSettingsQueryError(result.error);
      return result.data;
    },
    retry: false,
    refetchOnMount: true,
    staleTime: 5 * 60_000,
    gcTime: Infinity,
  });
}

export function useInvalidateAdminSystemSettingsQuery() {
  const queryClient = useQueryClient();
  return () =>
    queryClient.invalidateQueries({ queryKey: adminSystemSettingsQueryKey });
}
