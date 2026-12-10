import { z } from 'zod';

export const orderHandoverSchema = z.object({
  confirmed: z.literal(true, 'Confirm the physical handover before completing the sale.'),
  date: z.iso.date().optional(),
  units: z.array(z.object({
    unit_id: z.uuid(),
    wheel_count: z.union([z.literal(2), z.literal(3), z.literal(4)]),
  }).strict()).max(2970),
}).strict();

export const orderFulfillmentSchema = z.discriminatedUnion('status', [
  z.object({ orderId: z.uuid(), status: z.literal('ready_for_pickup') }).strict(),
  z.object({
    orderId: z.uuid(),
    status: z.literal('out_for_delivery'),
    riderName: z.string().trim().max(120).optional(),
    trackingRef: z.string().trim().max(120).optional(),
  }).strict(),
]);

export function orderHandoverRpcArgs(handover: z.infer<typeof orderHandoverSchema>) {
  return {
    p_handed_over: handover.confirmed,
    p_unit_handovers: handover.units,
    ...(handover.date ? { p_handover_on: handover.date } : {}),
  };
}

export const completeOrderWithPaymentSchema = z.object({
  orderId: z.uuid(),
  amountMinor: z.number().int().min(0).max(2147483647),
  paymentMethod: z.enum(['cash', 'online', 'other']).nullable(),
  paymentProvider: z.enum(['gcash', 'bank_transfer', 'card']).nullable(),
  reference: z.string().trim().max(120).nullable(),
  handover: orderHandoverSchema,
}).strict().superRefine(({ amountMinor, paymentMethod, paymentProvider, reference }, context) => {
  if (amountMinor === 0 && (paymentMethod !== null || paymentProvider !== null || reference !== null)) {
    context.addIssue({ code: 'custom', message: 'Payment details must be empty when no amount was collected.' });
  }
  if (amountMinor > 0 && paymentMethod === null) {
    context.addIssue({ code: 'custom', path: ['paymentMethod'], message: 'Choose a payment method.' });
  }
  if (paymentMethod === 'online' && paymentProvider === null) {
    context.addIssue({ code: 'custom', path: ['paymentProvider'], message: 'Choose an online payment provider.' });
  }
  if (paymentMethod !== 'online' && paymentProvider !== null) {
    context.addIssue({ code: 'custom', path: ['paymentProvider'], message: 'A provider is only valid for online payments.' });
  }
});
