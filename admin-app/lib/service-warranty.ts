import type { ServiceAppointmentStatus } from '@/types/commerce-tables';
import type { WarrantyDecision, WarrantyDetails } from '@/types/service-warranty';

export const warrantyDecisions: Record<WarrantyDecision, string> = {
  under_review: 'Under review',
  no_issues: 'No issues found',
  covered_maintenance: 'Covered maintenance',
  covered_repair: 'Covered repair',
  replacement_approved: 'Replacement approved',
  paid_repair: 'Paid repair offered',
  further_review: 'Needs further review',
};

export const warrantyTiming: Record<WarrantyDetails['timing'], string> = {
  needs_review: 'Handover or bike details need review',
  within_window: 'Reported within the replacement and battery window',
  after_window: 'Reported after the replacement and battery window',
};

const localDate = new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'UTC' });
const manilaDateTime = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
});

export function formatWarrantyDate(date: string) {
  return localDate.format(new Date(date + 'T00:00:00Z'));
}

export function formatWarrantyTimestamp(timestamp: string) {
  return manilaDateTime.format(new Date(timestamp));
}

export function canRecordWarrantyDecision(status: ServiceAppointmentStatus) {
  return status === 'in_service' || status === 'ready_for_pickup';
}

export const assessmentDecisions = ['no_issues', 'covered_maintenance', 'covered_repair',
  'replacement_approved', 'paid_repair', 'further_review', 'recommend'] as const;
export type AssessmentDecision = typeof assessmentDecisions[number];

export function assessmentRequirements(decision: AssessmentDecision, additional?: string) {
  return {
    routine: decision === 'no_issues' || (decision === 'covered_maintenance' && !additional),
    selectCoverage: decision === 'covered_repair' || decision === 'recommend',
    charge: decision === 'paid_repair' || additional === 'charges' || additional === 'charged_exception',
    evidence: decision === 'recommend' || additional === 'exception' || additional === 'charged_exception',
  };
}

export const warrantyReservationChanged = 'The replacement reservation changed. Reload the exchange and review the current serial before continuing.';
