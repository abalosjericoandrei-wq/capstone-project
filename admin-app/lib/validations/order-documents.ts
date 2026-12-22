import { z } from 'zod';

export const orderDocumentIdSchema = z.object({
  orderId: z.string().uuid(),
});

export const documentNumber = z.string().trim().min(1).max(80).refine(
  (value) => !/[\u0000-\u001f\u007f]/.test(value)
);

export const orderInvoiceSchema = orderDocumentIdSchema.extend({
  invoiceNo: documentNumber,
});
