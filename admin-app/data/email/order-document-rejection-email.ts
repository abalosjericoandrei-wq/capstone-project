import 'server-only';

import { after } from 'next/server';
import { createServiceClient } from '@/data/supabase/service';
import { getCustomerEmailSiteUrl } from '@/lib/site-url';
import { deliverBrevoEmail, escapeEmailHtml } from './brevo-email.mjs';

export function queueOrderDocumentRejectionEmail(documentId: string, uploadedAt: string, reason: string) {
  try {
    after(() => deliverBrevoEmail({
      label: 'Order document rejection email',
      apiKey: process.env.BREVO_API_KEY?.trim(),
      senderEmail: process.env.BREVO_SENDER_EMAIL?.trim(),
      prepare: async (sender) => {
        const { data, error } = await createServiceClient().rpc('order_document_rejection_email', {
          p_document_id: documentId, p_uploaded_at: uploadedAt, p_reason: reason,
        }).maybeSingle();
        if (error) throw error;
        if (!data) return null;
        const label = data.document_kind === 'identity' ? 'Valid ID' : 'Payment proof';
        const subject = label + ' needs replacement - ' + data.order_number;
        const href = new URL('/orders/' + encodeURIComponent(data.order_id), getCustomerEmailSiteUrl()).href;
        const message = 'Please upload a replacement for your ' + label.toLowerCase() + '.';
        const rejection = 'Reason: ' + data.rejection_reason;
        return {
          sender: { email: sender, name: 'NJET' },
          to: [{ email: data.email }],
          subject,
          textContent: [subject, message, rejection, 'Open your order: ' + href].join('\n\n'),
          htmlContent: '<div style="max-width:520px;margin:auto;padding:20px;font:16px/1.6 Arial,sans-serif;color:#17242c">' +
            '<h1 style="font-size:26px;color:#07634e">' + escapeEmailHtml(subject) + '</h1><p>' +
            escapeEmailHtml(message) + '</p><p>' + escapeEmailHtml(rejection) +
            '</p><p><a href="' + escapeEmailHtml(href) + '">Open your order</a></p></div>',
        };
      },
    }));
  } catch {
    console.warn('Order document rejection email could not be scheduled.');
  }
}
