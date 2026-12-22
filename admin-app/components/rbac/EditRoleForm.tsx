'use client';

import { prepareAdminFormSave } from '@/components/admin/admin-edit-form-state';
import { useId, useState } from 'react';
import { RoleActions, useRoleDrawer } from './RoleDrawer';
import { RoleBadges } from './RoleBadges';
import { RolePermissionsForm } from './RolePermissionsForm';
import { formatRbacDate } from '@/lib/rbac';
import { updateRolePermissionsAction } from '@/data/actions/permissions';
import type { AdminRoleDetailData } from '@/data/actions/admin-roles';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Tag } from 'lucide-react';
import { toast } from 'sonner';
import type { Role } from '@/types/database';
import { updateRoleAction } from '@/data/actions/roles';
import { useInvalidateAdminRolesQuery } from '@/data/rbac/admin-roles-client';
import { useInvalidateAdminUsersQuery } from '@/data/rbac/admin-users-client';
import {
  updateRoleSchema,
  type UpdateRoleInput,
} from '@/lib/validations/rbac';
import { Textarea } from '@/components/ui/Textarea';
import { Input } from '@/components/ui/Input';

function normalized(keys: string[]) {
  return [...keys].sort().join('|');
}

export function EditRoleForm({ role, permissions, catalog, catalogError, userCount, canManage }: AdminRoleDetailData & { role: Role }) {
  const drawer = useRoleDrawer();
  const formId = useId();
  const canEditDetails = canManage && !role.is_system && !role.is_full_access;
  const canEditPermissions = canManage && !catalogError && !role.is_full_access;
  const [keys, setKeys] = useState(permissions);
  const [originalKeys, setOriginalKeys] = useState(permissions);
  const invalidateRoles = useInvalidateAdminRolesQuery();
  const invalidateUsers = useInvalidateAdminUsersQuery();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    reset,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<UpdateRoleInput>({
    resolver: canEditDetails ? zodResolver(updateRoleSchema) : undefined,
    defaultValues: {
      name: role.name,
      description: role.description ?? '',
    },
  });

  const applyFieldErrors = (
    fieldErrors: Record<string, string[] | undefined> | undefined
  ) => {
    if (!fieldErrors) return;

    for (const [key, messages] of Object.entries(fieldErrors)) {
      if (messages?.[0]) {
        setError(key as keyof UpdateRoleInput, { message: messages[0] });
      }
    }
  };

  const detailsChanged = canEditDetails && isDirty;
  const permissionsChanged = canEditPermissions && normalized(keys) !== normalized(originalKeys);

  async function onSubmit(data: UpdateRoleInput, markSaved: () => void) {
    if (isSubmitting || (!detailsChanged && !permissionsChanged)) return;
    setServerError(null);
    let savedDetails = false;
    let savedPermissions = false;
    try {
      if (detailsChanged) {
        const formData = new FormData();
        formData.set('name', data.name);
        formData.set('description', data.description ?? '');
        const result = await updateRoleAction(role.id, formData);
        if (!result.success) {
          applyFieldErrors(result.fieldErrors);
          setServerError(result.error);
          toast.error(result.error);
          return;
        }
        savedDetails = true;
        reset(data);
      }
      if (permissionsChanged) {
        const result = await updateRolePermissionsAction(role.id, keys);
        if (!result.success) {
          const message = savedDetails ? 'Role details saved. ' + result.error : result.error;
          setServerError(message);
          toast.error(message);
          return;
        }
        savedPermissions = true;
        setOriginalKeys(keys);
      }
      markSaved();
      toast.success('Role updated.');
    } catch {
      const message = (savedDetails ? 'Role details saved. ' : '') + 'Could not confirm all changes. Please try again.';
      setServerError(message);
      toast.error(message);
      return;
    } finally {
      if (savedDetails || savedPermissions) await Promise.all([invalidateRoles(), invalidateUsers()]);
    }
    drawer?.close();
  }

  return (
    <form data-admin-edit id={formId} aria-busy={isSubmitting}
      onSubmit={event => {
        const markSaved = prepareAdminFormSave(event.currentTarget);
        void handleSubmit(data => onSubmit(data, markSaved))(event);
      }}
      className="space-y-4" noValidate>
      <span hidden data-admin-edit-value={normalized(keys)} />
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">{role.is_system ? 'System role' : 'Role information'}</h2>
          <RoleBadges scope={role.scope} isFullAccess={role.is_full_access} isSystem={role.is_system} />
        </div>
        {role.is_system && <p className="text-sm text-muted-foreground">System role information is read-only.</p>}
        {canEditDetails ? <>
          <div className="grid gap-3 sm:grid-cols-2">
            <Input label="Role name" leadingIcon={<Tag className="size-4" />} error={errors.name?.message}
              disabled={isSubmitting} {...register('name')} />
            <Input label="Slug" value={role.slug} readOnly />
          </div>
          <Textarea label="Description" rows={3} disabled={isSubmitting}
            error={errors.description?.message} {...register('description')} />
        </> : <>
          <p className="font-mono text-sm">{role.slug}</p>
          <p className="text-sm">{role.description || 'No description.'}</p>
        </>}
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">Scope</dt><dd className="capitalize">{role.scope}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Assigned users</dt><dd>{userCount}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Created</dt><dd>{formatRbacDate(role.created_at)}</dd></div>
          <div><dt className="text-xs text-muted-foreground">Updated</dt><dd>{formatRbacDate(role.updated_at)}</dd></div>
        </dl>
      </section>
      {role.is_full_access ? (
        <p className="border-t pt-4 text-sm">Full access includes all current and future permissions, including storefront preview. This role cannot be edited.</p>
      ) : !catalogError && (
        <RolePermissionsForm permissions={catalog} scope={role.scope} keys={keys} onChange={setKeys}
          canManage={canEditPermissions} busy={isSubmitting} />
      )}
      {serverError && <p role="alert" className="text-sm text-destructive">{serverError}</p>}
      <RoleActions formId={formId} busy={isSubmitting}
        label={canEditDetails || canEditPermissions ? 'Save changes' : undefined}
        disabled={!detailsChanged && !permissionsChanged} />
    </form>
  );
}
