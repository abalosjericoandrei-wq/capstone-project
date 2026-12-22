'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { ActionResult } from '@/data/actions/auth';
import { getAuthContext, requirePermission } from '@/data/auth/guards';
import { toUserFriendlyError } from '@/data/supabase/user-friendly-errors';
import { assessmentDecisions, assessmentRequirements } from '@/lib/service-warranty';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import type { WarrantyDetails, WarrantyUnit } from '@/types/service-warranty';

const serial = z.string().trim().min(1).max(100);
const failure = (error: unknown, message: string) => ({
  success: false as const, error: toUserFriendlyError(error, message),
});

export async function getOrderWarrantyUnitsAction(orderId: string): Promise<ActionResult<WarrantyUnit[]>> {
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  if (!z.uuid().safeParse(orderId).success) return { success: false, error: 'Choose a valid order.' };
  const { data, error } = await supabase.rpc('order_warranty_units', { p_order_id: orderId });
  return error ? failure(error, 'Could not load bikes from this order.') : { success: true, data };
}

export async function recordWarrantyHandoverAction(input: unknown): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  const parsed = z.object({
    orderId: z.uuid(), unitId: z.uuid(), handoverOn: z.iso.date(),
    wheelCount: z.enum(['2', '3', '4']),
  }).strict().safeParse(input);
  if (!parsed.success) return { success: false, error: 'Enter a handover date and choose the wheel count.' };
  const { orderId, unitId, handoverOn, wheelCount } = parsed.data;
  const { error } = await supabase.rpc('record_ebike_warranty_handover', {
    p_order_id: orderId, p_unit_id: unitId, p_handover_on: handoverOn, p_wheel_count: Number(wheelCount),
  });
  if (error) return failure(error, 'Could not record the handover. Check the date and whether it was already recorded.');
  revalidatePath('/appointments/new');
  return { success: true, data: undefined };
}

async function getWarrantyStaffContext() {
  const context = await getAuthContext();
  if (!context?.profile || (!hasPermission(context.profile, PERMISSIONS.serviceAppointmentsManage) &&
      !hasPermission(context.profile, PERMISSIONS.serviceAppointmentsWork))) return null;
  return context;
}

export async function getStaffWarrantyDetailsAction(appointmentId: string): Promise<ActionResult<WarrantyDetails | null>> {
  const context = await getWarrantyStaffContext();
  if (!context) return { success: false as const, error: 'You do not have permission to access service warranties.' };
  const { supabase } = context;
  if (!z.uuid().safeParse(appointmentId).success) return { success: false, error: 'Choose a valid appointment.' };
  const { data, error } = await supabase.rpc('service_warranty_details', { p_appointment_id: appointmentId }).maybeSingle();
  return error ? failure(error, 'Could not load the warranty assessment.') : { success: true, data };
}

const review = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('link'), appointmentId: z.uuid(), serial, receipt:z.string().trim().max(80).optional(), verified:z.literal('on').optional() }),
  z.object({
    kind: z.literal('review'), appointmentId: z.uuid(),
    decision: z.enum(assessmentDecisions),
    note: z.string().trim().max(1500).optional(),
    matchedSerial: serial.optional(),
    unitId: z.uuid().optional(),
    coverage: z.enum(['replacement', 'maintenance', 'both']).optional(),
    additional: z.enum(['', 'issues', 'charges', 'exception', 'charged_exception']).optional(),
    charge: z.string().regex(/^\d{1,9}(\.\d{1,2})?$/).refine(v => Number(v) > 0).optional(),
    findings: z.string().trim().max(1500).optional(),
    violation: z.string().trim().max(1500).optional(),
    policy: z.string().trim().max(300).optional(),
    evidence: z.string().trim().max(1500).optional(),
  }),
]);

export async function saveStaffWarrantyAction(input: unknown): Promise<ActionResult> {
  const context = await getWarrantyStaffContext();
  if (!context) return { success: false as const, error: 'You do not have permission to access service warranties.' };
  const { supabase } = context;
  const parsed = review.safeParse(input);
  if (!parsed.success) return { success: false, error: 'Complete the required warranty fields and try again.' };
  const value = parsed.data;
  const p_appointment_id = value.appointmentId;
  if (value.kind === 'link' && !hasPermission(context.profile, PERMISSIONS.serviceAppointmentsManage)) {
    return { success: false, error: 'Only appointment managers can manually link a serial.' };
  }
  if (value.kind === 'link' && value.receipt) {
    if (!value.verified) return { success:false, error:'Verify receipt ownership before linking the unit.' };
    const {error} = await supabase.rpc('verify_offline_purchase', {
      p_appointment_id, p_serial:value.serial, p_receipt:value.receipt, p_verified:true,
    });
    if (error) return failure(error,'Check the original receipt, customer, branch and physical serial.');
    return {success:true, data:undefined};
  }
  if (value.kind === 'review') {
    const rules = assessmentRequirements(value.decision, value.additional);
    if ((value.additional && value.decision !== 'covered_maintenance') ||
        rules.selectCoverage !== Boolean(value.coverage) || rules.charge !== Boolean(value.charge) ||
        (rules.evidence && !value.evidence) || (!rules.routine && (!value.findings || !value.note))) {
      return { success: false, error: 'Complete the required assessment fields, including any applicable charges and evidence.' };
    }
    if (value.decision === 'recommend' && (!hasPermission(context.profile, PERMISSIONS.warrantyRecommend) ||
        (value.findings?.length ?? 0) < 10 || (value.violation?.length ?? 0) < 5)) {
      return { success: false, error: 'Check recommendation permissions, detailed findings and violation reason.' };
    }
  }
  if (value.kind === 'review' && value.matchedSerial) {
    const { error } = await supabase.rpc('link_service_warranty_unit', { p_appointment_id, p_serial: value.matchedSerial, p_allow_override: false });
    if (error) return failure(error, 'Could not verify the automatically matched serial. Refresh the assessment and try again.');
  }
  const result = value.kind === 'link'
    ? await supabase.rpc('link_service_warranty_unit', { p_appointment_id, p_serial: value.serial })
    : await supabase.rpc('assess_warranty', {
        p_appointment_id, p_decision: value.decision === 'recommend' ? 'further_review' : value.decision, p_unit: value.unitId ?? null,
        p_note: value.note ?? '',
        p_types: value.decision === 'covered_maintenance' ? ['maintenance']
          : value.decision === 'replacement_approved' ? ['replacement']
          : value.coverage === 'both' ? ['replacement', 'maintenance'] : [value.coverage ?? 'none'],
        p_recommend: value.decision === 'recommend',
        p_details: {
          findings: value.findings ?? '',
          ...(value.decision === 'recommend' ? { violation: value.violation!, policy: value.policy ?? '' } : {}),
          ...(value.decision !== 'no_issues' ? { evidence: value.evidence ?? '' } : {}),
          ...(value.additional ? { additional: value.additional } : {}),
          ...(value.charge ? { charge: value.charge } : {}),
        },
      });
  if (result.error) {
    if (result.error.code === 'P0001' && [
      'Coverage unavailable for this claim date or revoked.', 'Verify the purchased unit first.',
      'Coverage is unavailable or a recommendation is already pending.', 'Refresh the verified unit.',
    ].includes(result.error.message)) return { success: false, error: result.error.message };
    const message = {
      link: 'Could not verify the serial against this customer\u0027s completed purchases.',
      review: 'Could not save the decision. Check the appointment status and verified bike.',
    }[value.kind];
    return failure(result.error, message);
  }
  revalidatePath('/appointments/' + value.appointmentId);
  return { success: true, data: undefined };
}

export async function startStaffWarrantyReviewAction(appointmentId: string): Promise<ActionResult> {
  const context = await getWarrantyStaffContext();
  if (!context) return { success: false as const, error: 'You do not have permission to access service warranties.' };
  const { supabase } = context;
  if (!z.uuid().safeParse(appointmentId).success) return { success: false, error: 'Choose a valid appointment.' };
  const { error } = await supabase.rpc('start_service_warranty_review', { p_appointment_id: appointmentId });
  if (error) return failure(error, 'Could not start warranty review. Check the appointment status and branch access.');
  revalidatePath('/appointments/' + appointmentId);
  return { success: true, data: undefined };
}

export async function previewStaffWarrantyAction(appointmentId: string) {
  const context = await getWarrantyStaffContext();
  if (!context) return { success: false as const, error: 'You do not have permission to access service warranties.' };
  const { supabase } = context;
  if (!z.uuid().safeParse(appointmentId).success) return { success: false as const, error: 'Choose a valid appointment.' };
  const { data, error } = await supabase.rpc('preview_staff_service_warranty', { p_appointment_id: appointmentId }).maybeSingle();
  return error
    ? { success: false as const, error: 'Could not check the linked E-bike purchase.' }
    : { success: true as const, data };
}
