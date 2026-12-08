'use client';

import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { getAdminUsersAction } from '@/data/actions/admin-users';

export const adminUsersQueryKey = ['rbac', 'admin-users'] as const;

export class AdminUsersQueryError extends Error {}

export function useAdminUsersQuery(
  userId: string,
  canManage: boolean,
  search: string | undefined,
  roleId: string | undefined,
  page: number,
  branchId?: string,
) {
  return useQuery({
    queryKey: [...adminUsersQueryKey, userId, canManage, search, roleId, page, branchId],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const result = await getAdminUsersAction({ search, roleId, page, branchId });
      if (!result.success) throw new AdminUsersQueryError(result.error);
      return result.data;
    },
    retry: false,
    refetchOnMount: 'always',
    staleTime: 30_000,
    gcTime: 30 * 60_000,
  });
}

export function useInvalidateAdminUsersQuery() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: adminUsersQueryKey });
}
