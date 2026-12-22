'use client';

import { useRef, useState, type MouseEvent } from 'react';
import { RoleDrawer } from './RoleDrawer';
import { RoleDetailView } from './RoleDetailView';
import { NewRoleQuery } from './NewRoleQuery';
import { Plus, ShieldCheck } from 'lucide-react';
import { EmptyState } from '@/components/layout/EmptyState';
import { RolesLoadingSkeleton } from '@/components/rbac/RolesLoadingSkeleton';
import { RolesTable } from '@/components/rbac/RolesTable';
import { Button } from '@/components/ui/Button';
import {
  AdminRolesQueryError,
  useAdminRolesQuery,
} from '@/data/rbac/admin-roles-client';

export function RolesQuery({
  userId,
  canManage,
}: {
  userId: string;
  canManage: boolean;
}) {
  const [selection, setSelection] = useState<{ id?: string; title: string }>();
  const trigger = useRef<HTMLButtonElement>(null);
  function open(event: MouseEvent<HTMLButtonElement>, title: string, id?: string) {
    trigger.current = event.currentTarget;
    setSelection({ title, id });
  }
  const query = useAdminRolesQuery(userId, canManage);

  if (!query.data && query.isPending) {
    return <RolesLoadingSkeleton canManage={canManage} />;
  }

  if (!query.data) {
    return (
      <div className="space-y-3">
        <p
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
          role="alert"
        >
          {query.error instanceof AdminRolesQueryError
            ? query.error.message
            : 'We could not load roles. Please try again.'}
        </p>
        <Button type="button" variant="outline" onClick={() => { void query.refetch(); }}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {query.data.canManage && (
        <div className="flex justify-end">
          <button type="button" aria-haspopup="dialog" onClick={event => open(event, "New role")}
            className="cursor-pointer inline-flex h-10 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            New role
          </button>
        </div>
      )}

      {(query.isError || query.data.error) && (
        <p
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
          role="alert"
        >
          We could not load roles. Please try again.
        </p>
      )}

      {query.data.error ? null : query.data.roles.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="No roles yet"
          description="Create a role to define what a group of users can access."
          actionHref={query.data.canManage ? '/admin/roles/new' : undefined}
          actionLabel={query.data.canManage ? 'Create a role' : undefined}
        />
      ) : (
        <RolesTable
          roles={query.data.roles}
          onOpen={open}
          canManage={query.data.canManage}
        />
      )}
      {selection && (selection.id || (canManage && query.data.canManage)) && (
        <RoleDrawer title={selection.title} onClose={() => {
          setSelection(undefined);
          requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
        }}>
          {selection.id ? <RoleDetailView roleId={selection.id} /> : <NewRoleQuery userId={userId} />}
        </RoleDrawer>
      )}
    </div>
  );
}
