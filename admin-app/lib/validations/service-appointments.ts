import { z } from 'zod';
import { philippineMobileSchema } from './philippine-mobile.ts';
import type {
  ServiceAppointmentMode,
  ServiceAppointmentStatus,
  ServiceAppointmentType,
} from '@/types/commerce-tables';

export const SERVICE_APPOINTMENT_MODES = [
  'branch_visit',
  'home_service',
] as const satisfies readonly ServiceAppointmentMode[];

export const SERVICE_APPOINTMENT_TYPES = [
  'maintenance',
  'repair',
  'inspection',
  'other',
] as const satisfies readonly ServiceAppointmentType[];

export const SERVICE_APPOINTMENT_STATUSES = [
  'requested',
  'confirmed',
  'in_service',
  'ready_for_pickup',
  'completed',
  'cancelled',
  'no_show',
] as const satisfies readonly ServiceAppointmentStatus[];

const appointmentDetailsSchema = z.object({
  branchId: z.string().uuid(),
  serviceMode: z.enum(SERVICE_APPOINTMENT_MODES),
  serviceType: z.enum(SERVICE_APPOINTMENT_TYPES),
  bikeMake: z.string().trim().min(1).max(80).default('NJET'),
  bikeModel: z.string().trim().min(1, 'Enter the product or e-bike name.').max(100),
  bikeSerialNumber: z.string().trim().max(100).optional(),
  issueDescription: z.string().trim().min(5).max(2000),
  addressLine1: z.string().trim().max(200).optional(),
  barangay: z.string().trim().max(100).optional(),
  city: z.string().trim().max(100).optional(),
  province: z.string().trim().max(100).optional(),
  postalCode: z.string().trim().max(20).optional(),
});

function validateServiceAddress(
  value: z.infer<typeof appointmentDetailsSchema>,
  context: z.RefinementCtx
) {
  const addressFields = [
    ['addressLine1', value.addressLine1],
    ['barangay', value.barangay],
    ['city', value.city],
    ['province', value.province],
  ] as const;

  if (value.serviceMode === 'home_service') {
    for (const [field, address] of addressFields) {
      if (!address) {
        context.addIssue({
          code: 'custom',
          path: [field],
          message: 'This field is required for a home service.',
        });
      }
    }
  } else if (addressFields.some(([, address]) => address) || value.postalCode) {
    context.addIssue({
      code: 'custom',
      path: ['addressLine1'],
      message: 'Address details are only used for home service.',
    });
  }
}

function validateThirtyMinuteSlot(
  value: string,
  context: z.RefinementCtx,
  field: string
) {
  const date = new Date(value);
  if ([0, 30].includes(date.getUTCMinutes()) && date.getUTCSeconds() === 0) return;
  context.addIssue({
    code: 'custom',
    path: [field],
    message: 'Choose a time at the start of a 30-minute slot.',
  });
}

const staffContactNumberSchema = z.string().regex(
  /^[0-9]{7,11}$/,
  'Enter a contact number with 7 to 11 digits.'
);

export const customerServiceAppointmentRequestSchema =
  appointmentDetailsSchema.extend({
    contactNumber: philippineMobileSchema,
    preferredStartAt: z.string().datetime({ offset: true }),
  }).strict().superRefine((value, context) => {
    validateServiceAddress(value, context);
    validateThirtyMinuteSlot(value.preferredStartAt, context, 'preferredStartAt');
    if (Date.parse(value.preferredStartAt) <= Date.now()) {
      context.addIssue({
        code: 'custom',
        path: ['preferredStartAt'],
        message: 'Choose a future preferred appointment time.',
      });
    }
  });

export const staffServiceAppointmentCreateSchema =
  appointmentDetailsSchema.extend({
    customerName: z.string().trim().min(2).max(100),
    contactNumber: staffContactNumberSchema,
    scheduledAt: z.string().datetime({ offset: true }),
    assignedTechnicianId: z.string().uuid(),
    estimateMinor: z.number().int().min(0).nullable(),
  }).strict().superRefine((value, context) => {
    validateServiceAddress(value, context);
    validateThirtyMinuteSlot(value.scheduledAt, context, 'scheduledAt');
    if (Date.parse(value.scheduledAt) <= Date.now()) {
      context.addIssue({
        code: 'custom',
        path: ['scheduledAt'],
        message: 'Choose a future appointment time.',
      });
    }
  });

export const staffServiceAppointmentUpdateSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(SERVICE_APPOINTMENT_STATUSES),
  scheduledAt: z.string().datetime({ offset: true }).nullable(),
  assignedTechnicianId: z.string().uuid().nullable(),
  estimateMinor: z.number().int().min(0).nullable(),
  finalTotalMinor: z.number().int().min(0).max(2147483647).nullable(),
  settlement: z.object({
    outcome: z.enum(['paid', 'warranty_covered', 'no_charge']),
    method: z.enum(['cash', 'online', 'home_credit', 'other']).nullable(),
    reference: z.string().trim().max(120).nullable(),
  }).strict().optional(),
}).strict().superRefine((value, context) => {
  const settlement = value.settlement;
  if (settlement && (value.status !== 'completed' ||
    (settlement.outcome === 'paid'
      ? !settlement.method || !value.finalTotalMinor
      : value.finalTotalMinor !== 0 || settlement.method !== null || Boolean(settlement.reference)))) {
    context.addIssue({ code: 'custom', path: ['settlement'], message: 'Enter a payment method and positive total for paid service, or a zero total for a free release.' });
  }
  if (
    value.status === 'requested' &&
    (value.scheduledAt !== null || value.assignedTechnicianId !== null)
  ) {
    context.addIssue({
      code: 'custom',
      path: ['status'],
      message: 'A requested appointment cannot have a scheduled time or assigned technician.',
    });
  } else if (
    value.status !== 'requested' &&
    value.status !== 'cancelled' &&
    (!value.scheduledAt || !value.assignedTechnicianId)
  ) {
    context.addIssue({
      code: 'custom',
      path: ['assignedTechnicianId'],
      message: 'Choose a scheduled time and technician before confirming this appointment.',
    });
  }
});

export const STAFF_APPOINTMENT_VIEWS = ['attention', 'today', 'upcoming', 'history'] as const;
export type StaffAppointmentView = (typeof STAFF_APPOINTMENT_VIEWS)[number];

export const serviceAppointmentFiltersSchema = z.object({
  view: z.preprocess((view) => view === 'all' ? 'history' : view, z.enum(STAFF_APPOINTMENT_VIEWS).optional()),
  status: z.preprocess(value => value === 'cancelled_group' ? 'cancelled' : value,
    z.union([z.enum(SERVICE_APPOINTMENT_STATUSES), z.literal('missed'), z.literal('')]).catch('')),
  branchId: z.union([z.string().uuid(), z.literal('')]).catch(''),
  date: z.union([z.iso.date(), z.literal('')]).catch(''),
  search: z.string().trim().max(100).catch(''),
}).strict();
export type ServiceAppointmentFilters = z.infer<
  typeof serviceAppointmentFiltersSchema
>;

export const APPOINTMENT_PAGE_SIZE = 25;
export const appointmentQueueFiltersSchema = serviceAppointmentFiltersSchema.extend({
  page: z.preprocess(
    (value) => typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value,
    z.number().int().min(1).max(Math.floor(Number.MAX_SAFE_INTEGER / 50)).catch(1),
  ),
  pageSize: z.number().int().min(1).max(50).catch(APPOINTMENT_PAGE_SIZE),
});
export type AppointmentQueueFilters = z.infer<typeof appointmentQueueFiltersSchema>;

export const serviceAppointmentIdSchema = z.string().uuid();

export const assignedServiceAppointmentStatusSchema = z.object({
  workSummary: z.string().trim().min(3).max(2000).optional(),
  partsReplaced: z.string().trim().max(1000).optional(),
  appointmentId: z.string().uuid(),
  status: z.enum(['in_service', 'ready_for_pickup', 'no_show']),
}).strict().refine(({ status, workSummary }) =>
  status !== 'ready_for_pickup' || Boolean(workSummary),
  { path: ['workSummary'], message: 'Enter a service work summary before finishing.' },
);

export const serviceAppointmentNoteSchema = z.object({
  appointmentId: z.string().uuid(),
  note: z.string().trim().max(4000),
}).strict();

export const serviceAppointmentCancellationRequestSchema = z.object({
  appointmentId: z.string().uuid(),
  subject: z.string().trim().min(3).max(120),
  reason: z.string().trim().min(10).max(1500),
}).strict();

export const serviceAppointmentCancellationReviewSchema = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(['approve', 'reject']),
}).strict();
