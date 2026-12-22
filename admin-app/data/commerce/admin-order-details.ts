import type { createClient } from '@/data/supabase/server';
import type { OrderListRow, StaffOrder } from './admin-orders';

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

export async function loadOrderDetails(
  supabase: SupabaseClient,
  order: OrderListRow,
  canManage: boolean,
): Promise<StaffOrder> {
  const homeCreditDetailsQuery = canManage
    ? supabase
        .from('order_home_credit_details')
        .select('home_credit_acc_no, downpayment_minor, terms_months, monthly_payment_minor')
        .eq('order_id', order.id)
        .maybeSingle()
    : { data: null, error: null };
  const recipientQuery = order.payment_recipient_id
    ? supabase.from('payment_recipients').select('recipient_name').eq('id', order.payment_recipient_id).maybeSingle()
    : { data: null, error: null };
  const [itemsResult, documentsResult, invoiceResult, homeCreditDetailsResult, recipientResult, noteResult, certificateResult] =
    await Promise.all([
      supabase
        .from('order_items')
        .select('id, order_id, product_name, product_type, variant_name, sku, quantity, unit_price_minor, regular_unit_price_minor, discount_unit_minor, discount_name_snapshot, variant:product_variants!order_items_variant_id_fkey(image_path, product:products!product_variants_product_id_fkey(image_path, subcategory:product_subcategories!products_category_subcategory_fkey(name)))')
        .eq('order_id', order.id)
        .order('created_at')
        .limit(1500),
      supabase
        .from('order_documents')
        .select('id, order_id, kind, content_type, file_size, created_at, verification_status, rejection_reason, reuploaded_at, face_match_score, face_match_status')
        .eq('order_id', order.id)
        .order('created_at')
        .limit(300),
      supabase
        .from('order_invoices')
        .select('invoice_no')
        .eq('order_id', order.id)
        .maybeSingle(),
      homeCreditDetailsQuery,
      recipientQuery,
      order.order_number.startsWith('HIST-')
        ? supabase.rpc('staff_historical_order_note', { p_order_id: order.id })
        : { data: null, error: null },
      order.status === 'completed'
        ? supabase.from('order_certificates').select('certificate_number').eq('order_id', order.id).maybeSingle()
        : { data: null, error: null },
    ]);
  if (itemsResult.error) throw itemsResult.error;
  if (documentsResult.error) throw documentsResult.error;
  if (invoiceResult.error) throw invoiceResult.error;
  if (homeCreditDetailsResult.error) throw homeCreditDetailsResult.error;
  const releaseSubcategories = new Map<string, string>();
  if (canManage && order.status === 'confirmed' && itemsResult.data.some(
    (item) => item.product_type === 'ebike' && !item.variant?.product?.subcategory,
  )) {
    const { data, error } = await supabase.rpc('list_order_release_subcategories', { p_order_ids: [order.id] });
    if (error) console.error('Could not load order release subcategories.', error);
    for (const item of data ?? []) releaseSubcategories.set(item.order_item_id, item.subcategory);
  }
  if (recipientResult.error) throw recipientResult.error;
  if (certificateResult.error) throw certificateResult.error;
  if (noteResult.error) throw noteResult.error;
  const credit = homeCreditDetailsResult.data;
  return {
    ...order,
    certificateNo: certificateResult.data?.certificate_number ?? null,
    historicalNote: noteResult.data,
    paymentRecipientName: recipientResult.data?.recipient_name ?? null,
    items: itemsResult.data.map(({ variant, ...item }) => {
      const subcategory = variant?.product?.subcategory?.name ?? releaseSubcategories.get(item.id) ?? null;
      return {
        ...item,
        imagePath: variant?.image_path ?? variant?.product?.image_path ?? null,
        product: variant?.product || subcategory ? { subcategory } : null,
      };
    }),
    invoiceNo: invoiceResult.data?.invoice_no ?? null,
    homeCreditDetails: credit ? {
      accountNo: credit.home_credit_acc_no,
      downpaymentMinor: credit.downpayment_minor,
      termsMonths: credit.terms_months,
      monthlyPaymentMinor: credit.monthly_payment_minor,
    } : null,
    documents: documentsResult.data,
  };
}
