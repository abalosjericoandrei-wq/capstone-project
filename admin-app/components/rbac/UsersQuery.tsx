'use client';

import { useEffect } from 'react';
import { Users } from 'lucide-react';
import { EmptyState } from '@/components/layout/EmptyState';
import { UsersLoadingSkeleton } from '@/components/rbac/UsersLoadingSkeleton';
import { UsersFilters } from '@/components/rbac/UsersFilters';
import { UsersTable } from '@/components/rbac/UsersTable';
import { TablePagination } from '@/components/ui/TablePagination';
import { Button } from '@/components/ui/Button';
import {
  AdminUsersQueryError,
  useAdminUsersQuery,
} from '@/data/rbac/admin-users-client';
import { buildUsersHref } from '@/lib/rbac';

export function UsersQuery({
  userId,
  canManage,
  search,
  roleId,
  branchId,
  page,
}: {
  userId: string;
  canManage: boolean;
  search?: string;
  roleId?: string;
  branchId?: string;
  page: number;
}) {
  const query = useAdminUsersQuery(userId, canManage, search, roleId, page, branchId);
  const totalPages = query.data
    ? Math.max(1, Math.ceil(query.data.total / query.data.pageSize))
    : 1;
  const outOfRange = Boolean(
    !query.isPlaceholderData && query.data && query.data.total > 0 && page > totalPages
  );

  useEffect(() => {
    if (outOfRange) {
      window.history.replaceState(null, '', buildUsersHref({ page: totalPages, search, roleId, branchId }));
    }
  }, [outOfRange, page, roleId, search, totalPages, branchId]);

  if (!query.data && query.isPending) {
    return (
      <UsersLoadingSkeleton
        canManage={canManage}
        hasFilters={Boolean(search || roleId || branchId)}
      />
    );
  }

  if (!query.data) {
    const message = query.error instanceof AdminUsersQueryError
      ? query.error.message
      : 'Users could not be loaded. Please try again later.';
    return (
      <div className="space-y-3">
        <p
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
          role="alert"
        >
          {message}
        </p>
        <Button type="button" variant="outline" onClick={() => { void query.refetch(); }}>
          Try again
        </Button>
      </div>
    );
  }

  if (outOfRange) {
    return (
      <UsersLoadingSkeleton
        canManage={canManage}
        hasFilters={Boolean(search || roleId || branchId)}
      />
    );
  }

  const { users, roles, branches, actor, errors, total, pageSize } = query.data;

  return (
    <div className="space-y-6">
      <UsersFilters roles={roles} branchId={branchId} search={search} roleId={roleId} />

      {branchId && <p className="text-sm text-muted-foreground">Staff branch: {branches?.find((branch) => branch.id === branchId)?.name ?? users[0]?.branch_name ?? "Selected branch"}</p>}

      {query.isPlaceholderData && <p className="text-sm text-muted-foreground" role="status">Updating users…</p>}

      {(query.isError || errors.users || errors.roles || errors.branches) && (
        <div
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
          role="alert"
        >
          {query.isError
            ? query.error instanceof AdminUsersQueryError
              ? query.error.message
              : 'User data could not be refreshed.'
            : errors.users
              ? 'We could not load users. Please try again.'
              : errors.roles
                ? 'We could not load the role list. Refresh the page before changing a role.'
                : 'We could not load the branch list. Refresh the page before assigning a branch.'}
        </div>
      )}

      {users.length === 0 ? !query.isPlaceholderData && (
        <EmptyState
          icon={Users}
          title="No users found"
          description={
            search || roleId || branchId
              ? 'No accounts match the current filters.'
              : 'Accounts will appear here after people sign up.'
          }
        />
      ) : (
        <>
          <UsersTable
            users={users}
            roles={roles}
            branches={branches}
            actor={actor}
            canManage={query.data.canManage && !query.isPlaceholderData}
          />
          {!query.isPlaceholderData && <TablePagination
            page={page}
            pageSize={pageSize}
            total={total}
            onPageChange={(nextPage) => window.history.pushState(null, '', buildUsersHref({ page: nextPage, search, roleId, branchId }))}
          />}
        </>
      )}
    </div>
  );
}
