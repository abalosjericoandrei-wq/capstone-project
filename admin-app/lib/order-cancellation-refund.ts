export const cancellationRefundNote = 'If you have already paid a reservation fee or downpayment, contact your assigned branch or the store directly to process your refund.';

export function requiresCancellationRefundNote(order: {
  reservation_due_minor?: number | null;
  home_credit_downpayment_due_minor?: number | null;
}) {
  return (order.reservation_due_minor ?? 0) > 0 || (order.home_credit_downpayment_due_minor ?? 0) > 0;
}
