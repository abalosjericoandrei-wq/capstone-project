'use server';

import { toUserFriendlyError } from '@/data/supabase/user-friendly-errors';

import type { ActionResult } from '@/data/actions/auth';
import { requirePermission } from '@/data/auth/guards';
import { PERMISSIONS } from '@/lib/permissions';
import {
  serviceAppointmentClosureCreateSchema,
  serviceAppointmentClosureIdSchema,
  serviceAppointmentClosuresFilterSchema,
} from '@/lib/validations/service-availability';
import type { createClient } from '@/data/supabase/server';
import type { Database } from '@/types/database';

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
type Closure = Pick<
  Database['public']['Tables']['service_appointment_closures']['Row'],
  'id' | 'branch_id' | 'starts_at' | 'ends_at' | 'reason'
>;

async function getAccessibleBranches(
  supabase: SupabaseClient
) {
  try {
    const { data, error } = await supabase.rpc('service_appointment_branch_options');
    if (error) throw error;
    return { branches: data, error: null };
  } catch (error) {
    console.error('Could not verify appointment closure branch access.', error);
    return { branches: null, error: 'Branch access could not be verified.' };
  }
}

export async function getServiceAppointmentClosuresAction(
  payload: unknown
): Promise<ActionResult<Closure[]>> {
  const { supabase } = await requirePermission(
    PERMISSIONS.serviceAppointmentsManage,
    '/admin/settings/branch-schedule'
  );
  const parsed = serviceAppointmentClosuresFilterSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Choose a valid branch and calendar month.' };

  const accessible = await getAccessibleBranches(supabase);
  if (!accessible.branches) return { success: false, error: accessible.error };
  if (!accessible.branches.some(({ id }) => id === parsed.data.branchId)) {
    return { success: false, error: 'You cannot manage closures for that branch.' };
  }
  const start = parsed.data.month + 'T00:00:00+08:00';
  const nextMonth = new Date(parsed.data.month + 'T00:00:00Z');
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1);
  const end = nextMonth.toISOString().slice(0, 10) + 'T00:00:00+08:00';

  try {
    const closures: Closure[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from('service_appointment_closures')
        .select('id, branch_id, starts_at, ends_at, reason')
        .eq('branch_id', parsed.data.branchId)
        .lt('starts_at', end)
        .gt('ends_at', start)
        .order('starts_at')
        .order('id')
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      closures.push(...data);
      if (data.length < pageSize) return { success: true, data: closures };
    }
  } catch (error) {
    console.error('Could not load service appointment closures.', error);
    return { success: false, error: 'Branch closures could not be loaded.' };
  }
}

export async function createServiceAppointmentClosureAction(
  payload: unknown
): Promise<ActionResult<{ savedBranchIds: string[]; errors: string[] }>> {
  const { supabase, profile } = await requirePermission(
    PERMISSIONS.serviceAppointmentsManage,
    '/admin/settings/branch-schedule'
  );
  const parsed = serviceAppointmentClosureCreateSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Review the closure details and try again.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const accessible = await getAccessibleBranches(supabase);
  if (!accessible.branches) return { success: false, error: accessible.error };
  const { branchIds, startsAt, endsAt, reason } = parsed.data;
  const branches = new Map(accessible.branches.map(({ id, name }) => [id, name]));
  const uniqueBranchIds = [...new Set(branchIds)];
  if (uniqueBranchIds.some((id) => !branches.has(id))) {
    return { success: false, error: 'You cannot manage closures for one or more selected branches.' };
  }

  const savedBranchIds: string[] = [];
  const errors: string[] = [];
  for (const branchId of uniqueBranchIds) {
    try {
      const { error } = await supabase.from('service_appointment_closures').insert({
        branch_id: branchId,
        starts_at: startsAt,
        ends_at: endsAt,
        reason,
        created_by: profile.id,
      });
      if (error) throw error;
      savedBranchIds.push(branchId);
    } catch (error) {
      console.error('Could not create service appointment closure.', error);
      const message = toUserFriendlyError(error, 'Branch closure could not be created.');
      errors.push(`${branches.get(branchId)}: ${message}`);
    }
  }
  return { success: true, data: { savedBranchIds, errors } };
}

export async function deleteServiceAppointmentClosureAction(
  payload: unknown
): Promise<ActionResult> {
  const { supabase } = await requirePermission(
    PERMISSIONS.serviceAppointmentsManage,
    '/admin/settings/branch-schedule'
  );
  const parsed = serviceAppointmentClosureIdSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Choose a valid closure.' };

  try {
    const { data, error } = await supabase
      .from('service_appointment_closures')
      .delete()
      .eq('id', parsed.data)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) {
      return {
        success: false,
        error: 'Closure was not found or is outside your branch access.',
      };
    }
    return { success: true, data: undefined };
  } catch (error) {
    console.error('Could not remove service appointment closure.', error);
    return {
      success: false,
      error: toUserFriendlyError(error, 'Branch closure could not be removed.'),
    };
  }
}
