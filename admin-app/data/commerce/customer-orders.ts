import { createServiceClient } from '@/data/supabase/service';
import { getProductImageUrl } from '@/lib/commerce';
import type { createClient } from '@/data/supabase/server';
import type { Database } from '@/types/database';

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
type OrderRow = Database['public']['Tables']['orders']['Row'];
type OrderDocument = Database['public']['Tables']['order_documents']['Row'];
type OrderItemRow = Database['public']['Tables']['order_items']['Row'];

export type CustomerOrder = Pick<
  OrderRow,
  | 'id' | 'order_number' | 'customer_name' | 'fulfillment' | 'branch_name'
  | 'delivery_zone_name' | 'payment_method' | 'pickup_card_payment_name' | 'status' | 'cancellation_reason' | 'total_minor'
  | 'address_line1' | 'barangay' | 'postal_code' | 'fulfillment_status'
  | 'confirmed_at' | 'ready_for_pickup_at' | 'dispatched_at' | 'completed_at'
  | 'order_source' | 'payment_provider' | 'delivery_fee_minor' | 'city' | 'province'
  | 'discount_total_minor' | 'applied_coupon_code'
  | 'reservation_due_minor' | 'balance_due_minor' | 'online_due_minor'
  | 'home_credit_downpayment_due_minor' | 'created_at'
> & {
  items: (
    Pick<
      OrderItemRow,
      | 'order_id' | 'product_name' | 'variant_name' | 'product_type'
      | 'id'
      | 'quantity' | 'unit_price_minor' | 'regular_unit_price_minor'
      | 'discount_unit_minor' | 'discount_name_snapshot'
    > & { productId: string | null; imageUrl: string | null }
  )[];
  branchAddress?: string | null;
  payments?: PaymentTotals;
  approvedPaymentProof?: boolean;
  invoiceNo: string | null;
  documents?: Pick<OrderDocument, 'id' | 'kind' | 'verification_status' | 'rejection_reason' | 'created_at'>[];
};

export type CustomerOrdersCursor = {
  createdAt: string;
  id: string;
};

export type CustomerOrdersPage = {
  orders: CustomerOrder[];
  nextCursor: CustomerOrdersCursor | null;
};

const ORDER_PAGE_SIZE = 20;
const ORDER_ITEM_BATCH_SIZE = 250;

type PaymentTotals = {
  collected: number;
  refunded: number;
  financed: number;
  downpayment: number;
  verifiedOnline: number;
};

// Payment rows are staff-only. As in printable receipts, only read IDs returned
// by the authenticated customer's ownership-filtered query. Never send raw rows.
async function loadPaymentTotals(orderIds: string[]) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  const totals = new Map<string, PaymentTotals>();
  const client = createServiceClient();
  const pageSize = 250;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error, count } = await client.from('order_payment_transactions')
      .select('order_id, transaction_type, amount_minor, is_downpayment, source_event', { count: 'exact' })
      .in('order_id', orderIds).order('id').range(offset, offset + pageSize - 1);
    if (error || count === null || (!data.length && offset < count)) return null;
    for (const row of data) {
      const value = totals.get(row.order_id) ?? { collected: 0, refunded: 0, financed: 0, downpayment: 0, verifiedOnline: 0 };
      if (row.transaction_type === 'collection') {
        value.collected += row.amount_minor;
        if (row.is_downpayment) value.downpayment += row.amount_minor;
        if (row.source_event === 'verified_order_payment') value.verifiedOnline += row.amount_minor;
      } else if (row.transaction_type === 'refund') {
        value.refunded += row.amount_minor;
      } else if (row.transaction_type === 'financing') {
        value.financed += row.amount_minor;
      }
      totals.set(row.order_id, value);
    }
    if (offset + data.length >= count) return totals;
    if (data.length < pageSize) return null;
  }
}

async function loadOrderItems(supabase: SupabaseClient, orderIds: string[]) {
  const byOrder = new Map<string, (CustomerOrder['items'][number] & { created_at: string })[]>();
  let lastId: string | undefined;

  while (true) {
    let query = supabase
      .from('order_items')
      .select(`
        id, order_id, created_at, product_name, variant_name, product_type, quantity,
        unit_price_minor, regular_unit_price_minor, discount_unit_minor,
        discount_name_snapshot,
        variant:product_variants!order_items_variant_id_fkey(
          image_path,
          product:products!product_variants_product_id_fkey(id, image_path)
        )
      `)
      .in('order_id', orderIds)
      .order('id')
      .limit(ORDER_ITEM_BATCH_SIZE);
    if (lastId) query = query.gt('id', lastId);

    const { data, error } = await query;
    if (error) throw error;

    for (const { variant, ...item } of data) {
      const items = byOrder.get(item.order_id) ?? [];
      items.push({
        ...item,
        productId: variant?.product?.id ?? null,
        imageUrl: getProductImageUrl(variant?.image_path || variant?.product?.image_path || null),
      });
      byOrder.set(item.order_id, items);
    }
    // A server-side row cap can make a nonfinal batch shorter than requested.
    if (!data.length) break;
    lastId = data[data.length - 1].id;
  }

  for (const items of byOrder.values()) {
    items.sort((first, second) => first.created_at.localeCompare(second.created_at));
  }
  return byOrder;
}

export async function getCustomerOrders(
  supabase: SupabaseClient,
  userId: string,
  cursor: CustomerOrdersCursor | null = null,
  orderId?: string,
): Promise<{ data: CustomerOrdersPage | null; error: string | null }> {
  try {
    let query = supabase
      .from('orders')
      .select(`
        id, order_number, customer_name, fulfillment, branch_name, delivery_zone_name, city, province,
        branch_id, address_line1, barangay, postal_code, fulfillment_status,
        confirmed_at, ready_for_pickup_at, dispatched_at, completed_at,
        order_source, payment_provider, delivery_fee_minor,
        payment_method, pickup_card_payment_name, status, cancellation_reason, total_minor, discount_total_minor, applied_coupon_code,
        reservation_due_minor, balance_due_minor,
        online_due_minor, home_credit_downpayment_due_minor, created_at
      `)
      .eq('customer_id', userId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(orderId ? 1 : ORDER_PAGE_SIZE + 1);
    if (orderId) query = query.eq('id', orderId);
    if (cursor) {
      // Keep the database timestamp precision and use the ID to break ties.
      query = query.or(
        `created_at.lt.${cursor.createdAt},and(created_at.eq.${cursor.createdAt},id.lt.${cursor.id})`,
      );
    }

    const { data: rows, error: orderError } = await query;
    if (orderError) throw orderError;
    if (!rows.length) return { data: { orders: [], nextCursor: null }, error: null };

    const orders = rows.slice(0, ORDER_PAGE_SIZE);
    const lastOrder = orders[orders.length - 1];
    const nextCursor = rows.length > ORDER_PAGE_SIZE
      ? { createdAt: lastOrder.created_at, id: lastOrder.id }
      : null;
    const orderIds = orders.map((order) => order.id);
    const proofOrders = orders.filter(order => order.online_due_minor > 0 || order.home_credit_downpayment_due_minor > 0);
    const pickupBranchId = orderId && orders[0].fulfillment === 'pickup' ? orders[0].branch_id : null;
    const [itemsByOrder, invoicesResult, documentsResult, totals, approvedProofs, branch] = await Promise.all([
      loadOrderItems(supabase, orderIds),
      supabase
        .from('order_invoices')
        .select('order_id, invoice_no')
        .in('order_id', orderIds),
      orderId ? supabase.from('order_documents')
        .select('id, kind, verification_status, rejection_reason, created_at').eq('order_id', orderId)
        .order('created_at') : null,
      loadPaymentTotals(orderIds),
      orderId || !proofOrders.length ? null : supabase.from('order_documents')
        .select('order_id').in('order_id', proofOrders.map(order => order.id))
        .eq('kind', 'payment_proof').eq('verification_status', 'approved'),
      pickupBranchId ? supabase.from('branches').select('address').eq('id', pickupBranchId).maybeSingle() : null,
    ]);
    if (invoicesResult.error) throw invoicesResult.error;
    if (documentsResult?.error) throw documentsResult.error;

    return {
      data: {
        orders: orders.map((order) => ({
          ...order,
          payments: totals?.get(order.id),
          branchAddress: branch?.data?.address,
          approvedPaymentProof: documentsResult
            ? documentsResult.data?.some(doc => doc.kind === 'payment_proof' && doc.verification_status === 'approved')
            : approvedProofs?.data?.some(proof => proof.order_id === order.id),
          ...(documentsResult ? { documents: documentsResult.data } : {}),
          items: itemsByOrder.get(order.id) ?? [],
          invoiceNo: invoicesResult.data.find((invoice) => invoice.order_id === order.id)?.invoice_no ?? null,
        })),
        nextCursor,
      },
      error: null,
    };
  } catch (error) {
    console.error('Could not load customer orders.', error);
    return {
      data: null,
      error: 'Order history could not be loaded. Please try again later.',
    };
  }
}
