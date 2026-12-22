'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useRoleDrawer } from './RoleDrawer';
import Link from 'next/link';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { EmptyState } from '@/components/layout/EmptyState';
import { AdminDataFallback } from '@/components/admin/AdminDataFallback';
import { EditRoleForm } from '@/components/rbac/EditRoleForm';
import { Button } from '@/components/ui/Button';
import {
  AdminRolesQueryError,
  useAdminRoleDetailQuery,
} from '@/data/rbac/admin-roles-client';

export function RoleDetailQuery({
  userId,
  permissionSignature,
  roleId,
}: {
  userId: string;
  permissionSignature: string;
  roleId: string;
}) {
  const drawer = useRoleDrawer();
  const query = useAdminRoleDetailQuery(userId, permissionSignature, roleId);

  if (!query.data && query.isPending) {
    return <AdminDataFallback label="role details" />;
  }

  if (!query.data) {
    return (
      <div className="space-y-3">
        {!drawer && <BackLink />}
        <p
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
          role="alert"
        >
          {query.error instanceof AdminRolesQueryError
            ? query.error.message
            : 'We could not load this role. Please try again.'}
        </p>
        <Button type="button" variant="outline" onClick={() => { void query.refetch(); }}>
          Try again
        </Button>
      </div>
    );
  }

  const { role, error, catalogError } =
    query.data;

  if (error) {
    return (
      <div className="space-y-6">
        {!drawer && <BackLink />}
        <p
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
          role="alert"
        >
          We could not load this role. Please try again.
        </p>
      </div>
    );
  }

  if (!role) {
    return (
      <div className="space-y-6">
        {!drawer && <BackLink />}
        <EmptyState
          icon={ShieldCheck}
          title="Role not found"
          description="This role may have been deleted."
          actionHref="/admin/roles"
          actionLabel="Back to roles"
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!drawer && <BackLink />}
      {(query.isError || catalogError) && (
        <p
          className="rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
          role="alert"
        >
          {query.isError
            ? 'Role data could not be refreshed.'
            : 'We could not load the permission catalog. Refresh the page before editing permissions.'}
        </p>
      )}
      {!drawer && <AdminPageHeader eyebrow="Administration" title={role.name} subtitle={role.slug} />}
      <EditRoleForm key={role.id} {...query.data} role={role} />
    </div>
  );
}

function BackLink() {
  return (
    <Link prefetch={true}
      href="/admin/roles"
      className="inline-flex items-center gap-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      Back to roles
    </Link>
  );
}
