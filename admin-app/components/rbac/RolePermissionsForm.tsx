import type { Permission, RoleScope } from '@/types/database';
import { PermissionChecklist } from './PermissionChecklist';

export function RolePermissionsForm({ permissions, scope, keys, onChange, canManage, busy }: {
  permissions: Permission[];
  scope: RoleScope;
  keys: string[];
  onChange: (keys: string[]) => void;
  canManage: boolean;
  busy: boolean;
}) {
  return (
    <section className="space-y-3 border-t pt-4">
      <h2 className="font-semibold">Permissions</h2>
      <p className="text-sm text-muted-foreground">
        {canManage
          ? 'Manage includes read. Permission changes affect all assigned users immediately.'
          : 'You can view these permissions, but you do not have permission to change them.'}
      </p>
      <PermissionChecklist permissions={permissions} scope={scope} value={keys} onChange={onChange}
        disabled={!canManage || busy} />
    </section>
  );
}
