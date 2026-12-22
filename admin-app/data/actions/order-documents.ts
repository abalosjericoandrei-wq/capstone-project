'use server';

import { z } from 'zod';
import { queueOrderDocumentRejectionEmail } from '@/data/email/order-document-rejection-email';
import { revalidatePath } from 'next/cache';
import type { ActionResult } from '@/data/actions/auth';
import { requirePermission } from '@/data/auth/guards';
import { isStaff, PERMISSIONS } from '@/lib/permissions';
import {
  documentNumber, orderInvoiceSchema, orderDocumentIdSchema,
} from '@/lib/validations/order-documents';


function rpcError(
  error: { code?: string; message: string },
  fallback: string,
  migration = '20240101000027_completed_order_documents.sql'
): string {
  if (error.code === 'PGRST202') {
    return `The required order-document migration is missing. Run supabase/migrations/${migration}, then refresh this page.`;
  }
  if (error.code === 'P0001') return error.message;
  console.error(fallback, error.message);
  return fallback;
}

export async function saveOrderInvoiceAction(
  payload: unknown
): Promise<ActionResult> {
  const { supabase } = await requirePermission(
    PERMISSIONS.ordersManage,
    '/admin/orders'
  );
  const parsed = orderInvoiceSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Enter a valid invoice number.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  try {
    const { error } = await supabase.rpc('save_order_invoice', {
      p_order_id: parsed.data.orderId,
      p_invoice_no: parsed.data.invoiceNo,
    });
    if (error) {
      if (error.code === '23505') {
        return { success: false, error: 'That invoice number is already in use.' };
      }
      return {
        success: false,
        error: rpcError(error, 'Could not save the invoice number.'),
      };
    }
    revalidatePath('/admin/orders');
    revalidatePath('/orders');
    return { success: true, data: undefined };
  } catch (error) {
    console.error('Could not save the invoice number.', error);
    return { success: false, error: 'Could not save the invoice number.' };
  }
}

export async function saveOrderCertificateAction(payload: unknown): Promise<ActionResult> {
  const { supabase, profile } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  if (!isStaff(profile)) return { success: false, error: 'Staff access required.' };
  const parsed = orderDocumentIdSchema.extend({
    certificateNo: documentNumber, expected: z.string().nullable(),
  }).safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Enter a certificate number of 1 to 80 printable characters.' };
  const { orderId, certificateNo, expected } = parsed.data;
  const { error } = await supabase.rpc('save_order_certificate_number', {
    p_order_id: orderId, p_number: certificateNo, p_expected: expected,
  });
  if (error) return { success: false, error: rpcError(error, 'Could not save the certificate number.',
    '20240101000225_order_certificate_management.sql') };
  return { success: true, data: undefined };
}

export async function getOrderDocumentPreviewAction(documentId: string, uploadedAt: string): Promise<ActionResult<string>> {
  const { supabase, profile } = await requirePermission(PERMISSIONS.ordersRead, '/admin/orders');
  const parsed = z.string().uuid().safeParse(documentId);
  const unavailable = { success: false as const, error: 'This private document is unavailable.' };
  if (!parsed.success || !isStaff(profile)) return unavailable;

  const { data: document, error } = await supabase
    .from('order_documents')
    .select('object_path')
    .eq('id', parsed.data)
    .eq('created_at', uploadedAt)
    .maybeSingle();
  if (error || !document) return unavailable;

  const params = new URLSearchParams({ id: parsed.data, uploadedAt });
  return { success: true, data: '/api/admin/order-document?' + params };
}

const documentReviewSchema = z.object({
  documentId: z.string().uuid(),
  uploadedAt: z.iso.datetime({ offset: true }),
  decision: z.discriminatedUnion('status', [
    z.object({ status: z.literal('approved') }),
    z.object({ status: z.literal('rejected'), reason: z.string().trim().min(3).max(1500) }),
  ]),
});

export async function reviewOrderDocumentAction(payload: unknown): Promise<ActionResult & { status?: 400 }> {
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  const parsed = documentReviewSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Enter a valid document decision and rejection reason.' };
  const { documentId, uploadedAt, decision } = parsed.data;
  const reason = decision.status === 'rejected' ? decision.reason : null;
  const { data, error } = await supabase.rpc('review_order_document', {
    p_document_id: documentId, p_uploaded_at: uploadedAt, p_status: decision.status, p_reason: reason,
  }).single();
  if (error?.code === 'PT400') return { success: false, status: 400, error: error.message };
  if (error || !data) return { success: false, error: error?.code === 'P0001' ? error.message : 'Could not review this document.' };
  if (reason) queueOrderDocumentRejectionEmail(documentId, uploadedAt, reason);
  revalidatePath('/admin/orders');
  revalidatePath('/orders/' + data.order_id);
  return { success: true, data: undefined };
}
