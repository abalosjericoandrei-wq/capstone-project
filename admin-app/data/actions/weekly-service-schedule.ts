'use server';

import { z } from 'zod';
import { requirePermission } from '@/data/auth/guards';
import { getStaffServiceAppointments } from '@/data/appointments/queries';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import type { StaffServiceAppointment } from '@/data/appointments/queries';

const scheduleInput = z.object({ branchId: z.uuid(), weekStart: z.iso.date() });

export async function getWeeklyServiceScheduleAction(input: unknown) {
  const { supabase, profile } = await requirePermission(PERMISSIONS.serviceAppointmentsRead, '/admin/appointments');
  const parsed = scheduleInput.safeParse(input);
  if (!parsed.success) return { success: false as const, error: 'Choose a valid branch and week.' };
  const { branchId, weekStart } = parsed.data;
  const start = new Date(weekStart + 'T00:00:00+08:00');
  const end = new Date(start.getTime() + 7 * 86400000).toISOString();
  const { data: availability, error } = await supabase.rpc('staff_service_schedule_availability', {
    p_branch_id: branchId, p_week_start: weekStart,
  });
  if (error) return { success: false as const, error: 'Could not load operating hours for this branch.' };

  const appointments: StaffServiceAppointment[] = [];
  const canManage = hasPermission(profile, PERMISSIONS.serviceAppointmentsManage);
  for (let offset = 0; ; offset += 100) {
    const result = await getStaffServiceAppointments(
      supabase, { view: 'history', branchId, search: '', status: '', date: '' }, canManage,
      undefined, { start: start.toISOString(), end, offset },
    );
    if (!result.data) return { success: false as const, error: result.error ?? 'Could not load the weekly schedule.' };
    appointments.push(...result.data);
    if (result.data.length < 100) return { success: true as const, data: { ...availability, appointments } };
  }
}
