'use server';

import { toUserFriendlyError } from '@/data/supabase/user-friendly-errors';

import type { ActionResult } from '@/data/actions/auth';
import { requireCustomer, requirePermission } from '@/data/auth/guards';
import { queueAppointmentStatusEmail } from '@/data/email/appointment-status-email';
import { updateStaffServiceAppointment } from '@/data/appointments/update-schedule';
import { updateServiceAppointmentNote } from '@/data/appointments/update-note';
import {
  getCustomerServiceAppointments,
  getStaffServiceAppointments,
  type AppointmentPagination,
  type StaffServiceAppointment,
} from '@/data/appointments/queries';
import { getAppointmentStatusCounts } from '@/data/appointments/status-counts';
import {
  appointmentQueueFiltersSchema,
  assignedServiceAppointmentStatusSchema,
  customerServiceAppointmentRequestSchema,
  serviceAppointmentFiltersSchema,
  serviceAppointmentIdSchema,
  staffServiceAppointmentCreateSchema,
} from '@/lib/validations/service-appointments';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';

export async function getCustomerServiceAppointmentBranchesAction(): Promise<
  ActionResult<{ branches: { id: string; name: string }[] }>
> {
  const { supabase } = await requireCustomer('/appointments/new');
  const { data, error } = await supabase.rpc('storefront_branch_options');
  if (error) {
    console.error('Could not load service appointment branches.', error);
    return { success: false, error: 'Service locations could not be loaded.' };
  }
  return { success: true, data: { branches: data } };
}

export async function getCustomerServiceAppointmentsAction(customerId: string): Promise<
  ActionResult<NonNullable<Awaited<ReturnType<typeof getCustomerServiceAppointments>>['data']>>
> {
  const { supabase, user } = await requireCustomer('/appointments');
  if (user.id !== customerId) return { success: false, error: 'Your session has changed.' };
  const result = await getCustomerServiceAppointments(supabase);
  if (!result.data) return { success: false, error: result.error ?? 'Appointments are unavailable.' };
  return { success: true, data: result.data };
}

export async function requestServiceAppointmentAction(
  payload: unknown
): Promise<ActionResult<{ id: string }>> {
  const { supabase } = await requireCustomer('/appointments/new');
  const parsed = customerServiceAppointmentRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Please correct the appointment details.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const appointment = parsed.data;
  const { data, error } = await supabase.rpc('request_service_appointment', {
    p_branch_id: appointment.branchId,
    p_service_mode: appointment.serviceMode,
    p_service_type: appointment.serviceType,
    p_bike_make: appointment.bikeMake,
    p_bike_model: appointment.bikeModel,
    p_bike_serial_number: appointment.bikeSerialNumber || null,
    p_issue_description: appointment.issueDescription,
    p_address_line1: appointment.addressLine1 || null,
    p_barangay: appointment.barangay || null,
    p_city: appointment.city || null,
    p_province: appointment.province || null,
    p_postal_code: appointment.postalCode || null,
    p_contact_number: appointment.contactNumber,
    p_preferred_start_at: appointment.preferredStartAt,
  });
  if (error) {
    console.error('Could not create service appointment request.', error);
    return { success: false, error: toUserFriendlyError(error, 'Could not request a service appointment.') };
  }
  return { success: true, data: { id: data } };
}

export async function getStaffServiceAppointmentsAction(
  payload: unknown
): Promise<ActionResult<{ appointments: StaffServiceAppointment[]; pagination: AppointmentPagination }>> {
  const { supabase, profile } = await requirePermission(
    PERMISSIONS.serviceAppointmentsRead,
    '/admin/appointments'
  );
  const parsed = appointmentQueueFiltersSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Appointment filters are invalid.' };
  const result = await getStaffServiceAppointments(
    supabase,
    parsed.data,
    hasPermission(profile, PERMISSIONS.serviceAppointmentsManage)
  );
  if (!result.data || !result.pagination) {
    return { success: false, error: result.error ?? 'Appointment data is unavailable.' };
  }
  return { success: true, data: { appointments: result.data, pagination: result.pagination } };
}

export async function getMyAssignedServiceAppointmentsAction(): Promise<
  ActionResult<NonNullable<Awaited<ReturnType<typeof getStaffServiceAppointments>>['data']>>
> {
  const { supabase, profile } = await requirePermission(
    PERMISSIONS.serviceAppointmentsRead,
    '/admin/my-tasks'
  );
  await requirePermission(PERMISSIONS.serviceAppointmentsWork, '/admin/my-tasks');
  const filters = { status: '', branchId: '', date: '', search: '' } as const;
  const [active, completed] = await Promise.all([
    getStaffServiceAppointments(supabase, filters, false, { technicianId: profile.id, group: 'active' }),
    getStaffServiceAppointments(supabase, filters, false, { technicianId: profile.id, group: 'completed' }),
  ]);
  if (!active.data || !completed.data) {
    return { success: false, error: active.error ?? completed.error ?? 'Assigned tasks are unavailable.' };
  }
  const tasksById = new Map([...active.data, ...completed.data].map((task) => [task.id, task]));
  return { success: true, data: [...tasksById.values()] };
}

export async function getStaffServiceAppointmentOptionsAction(): Promise<
  ActionResult<{
    branches: { id: string; name: string }[];
    canManage: boolean;
    canWork: boolean;
    userId: string;
  }>
> {
  const { supabase, profile } = await requirePermission(
    PERMISSIONS.serviceAppointmentsRead,
    '/admin/appointments'
  );
  const { data, error } = await supabase.rpc('service_appointment_branch_options');
  if (error) {
    console.error('Could not load appointment branch options.', error);
    return { success: false, error: 'Appointment filters could not be loaded.' };
  }
  return {
    success: true,
    data: {
      branches: data,
      canManage: hasPermission(profile, PERMISSIONS.serviceAppointmentsManage),
      canWork: hasPermission(profile, PERMISSIONS.serviceAppointmentsWork),
      userId: profile.id,
    },
  };
}

export async function getTechnicianOptionsAction(
  branchId: unknown
): Promise<ActionResult<{ technicians: { id: string; name: string }[] }>> {
  const { supabase } = await requirePermission(
    PERMISSIONS.serviceAppointmentsManage,
    '/admin/appointments'
  );
  const parsed = serviceAppointmentIdSchema.safeParse(branchId);
  if (!parsed.success) return { success: false, error: 'Choose a valid branch.' };
  const { data, error } = await supabase.rpc('service_appointment_technician_options', {
    p_branch_id: parsed.data,
  });
  if (error) {
    console.error('Could not load appointment technicians.', error);
    return { success: false, error: 'Technician options could not be loaded.' };
  }
  return { success: true, data: { technicians: data } };
}

export async function createStaffServiceAppointmentAction(
  payload: unknown
): Promise<ActionResult<{ id: string }>> {
  const { supabase, profile } = await requirePermission(
    PERMISSIONS.serviceAppointmentsManage,
    '/admin/appointments'
  );
  const parsed = staffServiceAppointmentCreateSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Please correct the appointment details.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }
  const appointment = parsed.data;
  const { data: branches, error: branchError } = await supabase.rpc(
    'service_appointment_branch_options'
  );
  if (branchError) {
    console.error('Could not verify appointment branch.', branchError);
    return { success: false, error: 'Branch access could not be verified.' };
  }
  const branch = branches.find((entry) => entry.id === appointment.branchId);
  if (!branch) return { success: false, error: 'Choose a branch you can access.' };

  const scheduledAt = new Date(appointment.scheduledAt);
  const manilaDate = scheduledAt.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  const { data: slots, error: slotsError } = await supabase.rpc('customer_service_appointment_slots', {
    p_branch_id: branch.id,
    p_date: manilaDate,
    p_technician_id: appointment.assignedTechnicianId,
  });
  if (slotsError) {
    console.error('Could not verify service time before creating an appointment.', slotsError);
    return { success: false, error: 'The selected service time could not be verified. Please try again.' };
  }
  if (!slots?.some(({ slot_time }) =>
    slot_time && Date.parse(`${manilaDate}T${slot_time}:00+08:00`) === scheduledAt.getTime()
  )) {
    return { success: false, error: 'This time is no longer available. Choose an available service time.' };
  }

  const { data, error } = await supabase
    .from('service_appointments')
    .insert({
      customer_id: null,
      customer_name: appointment.customerName,
      contact_number: appointment.contactNumber,
      branch_id: branch.id,
      branch_name: branch.name,
      service_mode: appointment.serviceMode,
      service_type: appointment.serviceType,
      bike_make: appointment.bikeMake,
      bike_model: appointment.bikeModel,
      bike_serial_number: appointment.bikeSerialNumber || null,
      issue_description: appointment.issueDescription,
      address_line1: appointment.addressLine1 || null,
      barangay: appointment.barangay || null,
      city: appointment.city || null,
      province: appointment.province || null,
      postal_code: appointment.postalCode || null,
      preferred_start_at: appointment.scheduledAt,
      scheduled_at: appointment.scheduledAt,
      status: 'confirmed',
      assigned_technician_id: appointment.assignedTechnicianId,
      estimate_minor: appointment.estimateMinor,
      created_by: profile.id,
    })
    .select('id')
    .single();
  if (error) {
    console.error('Could not create staff service appointment.', error);
    return { success: false, error: toUserFriendlyError(error, 'Could not create the service appointment.') };
  }
  return { success: true, data: { id: data.id } };
}

export async function updateStaffServiceAppointmentAction(payload: unknown): Promise<ActionResult> {
  return updateStaffServiceAppointment(payload);
}

export async function updateAssignedServiceAppointmentStatusAction(
  payload: unknown
): Promise<ActionResult> {
  const { supabase } = await requirePermission(
    PERMISSIONS.serviceAppointmentsWork,
    '/admin/appointments'
  );
  const parsed = assignedServiceAppointmentStatusSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? 'Choose a valid appointment status.' };
  const { data: changed, error } = await supabase.rpc('set_assigned_service_appointment_status', {
    p_appointment_id: parsed.data.appointmentId,
    p_status: parsed.data.status,
    p_work_summary: parsed.data.workSummary,
    p_parts_replaced: parsed.data.partsReplaced,
  });
  if (error) {
    if (error.message === 'Record a warranty decision before finishing this service appointment.') {
      return { success: false, error: error.message };
    }
    console.error('Could not update assigned service appointment.', error);
    return { success: false, error: toUserFriendlyError(error, 'Could not update your assigned appointment.') };
  }
  if (changed && parsed.data.status === 'completed') {
    queueAppointmentStatusEmail({ id: parsed.data.appointmentId, event: 'completed' });
  }
  return { success: true, data: undefined };
}

export async function updateServiceAppointmentNoteAction(payload: unknown): Promise<ActionResult> {
  return updateServiceAppointmentNote(payload);
}

export async function getAppointmentStatusCountsAction(payload: unknown): Promise<ActionResult<Record<string, number>>> {
  const { supabase } = await requirePermission(PERMISSIONS.serviceAppointmentsRead, '/admin/appointments');
  const parsed = serviceAppointmentFiltersSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Appointment filters are invalid.' };
  try {
    return { success: true, data: await getAppointmentStatusCounts(supabase, parsed.data) };
  } catch {
    return { success: false, error: 'Appointment counts are unavailable.' };
  }
}
