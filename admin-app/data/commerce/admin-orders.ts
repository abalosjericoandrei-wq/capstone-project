import { getOrderView, ORDER_VIEW_STATUSES } from '@/lib/order-queue';
import { addCalendarDays, getManilaToday } from '@/lib/reports/order-sales-dates';
import type { createClient } from '@/data/supabase/server';
import type { Database } from '@/types/database';
import type { OrderFilters } from '@/lib/validations/order-filters';

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
type OrderRow = Database['public']['Tables']['orders']['Row'];
type OrderItemRow = Database['public']['Tables']['order_items']['Row'];
type OrderDocumentRow = Database['public']['Tables']['order_documents']['Row'];

export type StaffOrder = Pick<
  OrderRow,
  | 'id' | 'order_number' | 'customer_name' | 'contact_number' | 'fulfillment'
  | 'phone_verification_status' | 'phone_verified_at' | 'phone_verified_by'
  | 'order_source' | 'cash_tendered_minor'
  | 'delivery_gateway_name' | 'delivery_distance_km' | 'delivery_latitude' | 'delivery_longitude' | 'delivery_distance_estimated'
  | 'branch_id' | 'branch_name' | 'delivery_zone_name' | 'address_line1' | 'barangay'
  | 'city' | 'province' | 'postal_code' | 'payment_method' | 'payment_provider'
  | 'payment_recipient_id' | 'pickup_card_payment_name'
  | 'payment_reference' | 'status' | 'cancellation_reason' | 'total_minor' | 'discount_total_minor'
  | 'applied_coupon_code' | 'delivery_fee_minor'
  | 'reservation_due_minor' | 'balance_due_minor' | 'online_due_minor'
  | 'home_credit_downpayment_due_minor' | 'created_at' | 'completed_at' | 'cancelled_at' | 'updated_at'
> & {
  paymentRecipientName: string | null;
  items: Pick<
    OrderItemRow,
    | 'id' | 'order_id' | 'product_name' | 'product_type' | 'variant_name'
    | 'sku' | 'quantity' | 'unit_price_minor' | 'regular_unit_price_minor'
    | 'discount_unit_minor' | 'discount_name_snapshot'
  >[];
  homeCreditDetails: {
    accountNo: string;
    downpaymentMinor: number;
    termsMonths: number;
    monthlyPaymentMinor: number;
  } | null;
  documents: Pick<OrderDocumentRow, 'id' | 'order_id' | 'kind' | 'content_type' | 'file_size' | 'created_at' | 'verification_status' | 'rejection_reason'>[];
  invoiceNo: string | null;
};

export type OrderBranchOption = Pick<
  Database['public']['Tables']['branches']['Row'],
  'id' | 'name'
>;

export async function getCommerceOrders(
  supabase: SupabaseClient,
  filters: OrderFilters,
  canManage: boolean,
  branchScope: string | null = null
): Promise<{
  data: StaffOrder[] | null;
  branches: OrderBranchOption[];
  error: string | null;
}> {
  try {
    let orderQuery = supabase
      .from('orders')
      .select(`
        id, order_number, customer_name, contact_number, phone_verification_status,
        phone_verified_at, phone_verified_by, fulfillment, order_source,
        cash_tendered_minor, branch_id, branch_name,
        delivery_gateway_name, delivery_distance_km, delivery_latitude, delivery_longitude, delivery_distance_estimated,
        delivery_zone_name, address_line1, barangay, city, province, postal_code,
        payment_method, payment_provider, payment_recipient_id, pickup_card_payment_name, payment_reference, status, cancellation_reason, total_minor,
        discount_total_minor, applied_coupon_code,
        delivery_fee_minor, reservation_due_minor, balance_due_minor, online_due_minor,
        home_credit_downpayment_due_minor,
        created_at, completed_at, cancelled_at, updated_at
      `);
    const searchTerm = filters.q.replace(/[%,()]/g, ' ').trim();
    if (searchTerm) {
      orderQuery = orderQuery.or(
        `order_number.ilike.%${searchTerm}%,customer_name.ilike.%${searchTerm}%,contact_number.ilike.%${searchTerm}%`
      );
    }
    const view = getOrderView(filters);
    const viewStatuses = ORDER_VIEW_STATUSES[view];
    if (viewStatuses.length) orderQuery = orderQuery.in('status', viewStatuses);
    if (view === 'attention') orderQuery = orderQuery.order('status').order('updated_at', { ascending: false });
    const today = view === 'today' ? getManilaToday() : undefined;
    const startDate = today ?? filters.startDate;
    const endDate = today ?? filters.endDate;
    if (startDate || endDate) {
      const start = startDate && startDate + 'T00:00:00+08:00';
      const end = endDate && addCalendarDays(endDate, 1) + 'T00:00:00+08:00';
      const dates = ['created_at', 'completed_at', 'cancelled_at', 'updated_at'];
      orderQuery = orderQuery.or(dates.map((column) => {
        if (start && end) return `and(${column}.gte.${start},${column}.lt.${end})`;
        return start ? `${column}.gte.${start}` : `${column}.lt.${end}`;
      }).join(','));
    }
    if (view === 'history' || view === 'today') {
      orderQuery = orderQuery.order('transaction_at', { ascending: false });
    }
    if (filters.status) orderQuery = orderQuery.eq('status', filters.status);
    const branchId = branchScope ?? filters.branch;
    if (branchId) orderQuery = orderQuery.eq('branch_id', branchId);

    let branchesQuery = supabase.from('branches').select('id, name');
    if (branchScope) branchesQuery = branchesQuery.eq('id', branchScope);
    const [orderResult, branchResult] = await Promise.all([
      orderQuery.order('created_at', { ascending: false }).order('id', { ascending: false }).limit(50),
      branchesQuery.order('name').limit(200),
    ]);
    if (orderResult.error) throw orderResult.error;
    if (branchResult.error) throw branchResult.error;

    let branches = branchResult.data.map(({ id, name }) => ({ id, name }));
    if (!branches.length) {
      // shortcut: fallback branch options cover the newest 500 visible orders.
      let visibleOrdersQuery = supabase
        .from('orders')
        .select('branch_id, branch_name')
        .not('branch_id', 'is', null);
      if (branchScope) {
        visibleOrdersQuery = visibleOrdersQuery.eq('branch_id', branchScope);
      }
      const { data: visibleOrders, error } = await visibleOrdersQuery
        .order('created_at', { ascending: false })
        .limit(500);
      if (error) throw error;
      branches = [...new Map(
        visibleOrders.flatMap(({ branch_id, branch_name }) =>
          branch_id ? [[branch_id, { id: branch_id, name: branch_name }]] : []
        )
      ).values()].sort((first, second) => first.name.localeCompare(second.name));
    }

    const orders = orderResult.data;
    if (!orders.length) return { data: [], branches, error: null };

    const orderIds = orders.map((order) => order.id);
    const homeCreditDetailsQuery = canManage
      ? supabase
          .from('order_home_credit_details')
          .select('order_id, home_credit_acc_no, downpayment_minor, terms_months, monthly_payment_minor')
          .in('order_id', orderIds)
          .limit(50)
      : Promise.resolve({ data: [], error: null });
    const [itemsResult, documentsResult, invoicesResult, homeCreditDetailsResult] =
      await Promise.all([
        supabase
          .from('order_items')
          .select('id, order_id, product_name, product_type, variant_name, sku, quantity, unit_price_minor, regular_unit_price_minor, discount_unit_minor, discount_name_snapshot')
          .in('order_id', orderIds)
          .order('created_at')
          .limit(1500),
        supabase
          .from('order_documents')
          .select('id, order_id, kind, content_type, file_size, created_at, verification_status, rejection_reason')
          .in('order_id', orderIds)
          .order('created_at')
          .limit(300),
        supabase
          .from('order_invoices')
          .select('id, order_id, invoice_no, created_at, updated_at')
          .in('order_id', orderIds)
          .limit(50),
        homeCreditDetailsQuery,
      ]);
    if (itemsResult.error) throw itemsResult.error;
    if (documentsResult.error) throw documentsResult.error;
    if (invoicesResult.error) throw invoicesResult.error;
    if (homeCreditDetailsResult.error) throw homeCreditDetailsResult.error;
    const recipientIds = [...new Set(
      orders.map((order) => order.payment_recipient_id).filter(
        (id): id is string => Boolean(id)
      )
    )];
    const recipientNameById = new Map<string, string>();
    const homeCreditDetailsByOrderId = new Map(
      homeCreditDetailsResult.data.map((details) => [details.order_id, details])
    );
    if (recipientIds.length) {
      const { data: recipients, error: recipientError } = await supabase
        .from('payment_recipients')
        .select('id, recipient_name')
        .in('id', recipientIds)
        .limit(50);
      if (recipientError) throw recipientError;
      for (const recipient of recipients) {
        recipientNameById.set(recipient.id, recipient.recipient_name);
      }
    }
    return {
      data: orders.map((order) => ({
        ...order,
        paymentRecipientName: order.payment_recipient_id
          ? recipientNameById.get(order.payment_recipient_id) ?? null
          : null,
        items: itemsResult.data.filter((item) => item.order_id === order.id),
        invoiceNo: invoicesResult.data.find((invoice) => invoice.order_id === order.id)?.invoice_no ?? null,
        homeCreditDetails: (() => {
          const details = homeCreditDetailsByOrderId.get(order.id);
          return details
            ? {
                accountNo: details.home_credit_acc_no,
                downpaymentMinor: details.downpayment_minor,
                termsMonths: details.terms_months,
                monthlyPaymentMinor: details.monthly_payment_minor,
              }
            : null;
        })(),
        documents: documentsResult.data
          .filter((document) => document.order_id === order.id),
      })),
      branches,
      error: null,
    };
  } catch (error) {
    console.error('Could not load commerce orders.', error);
    return {
      data: null,
      branches: [],
      error: 'Orders could not be loaded. Please try again later.',
    };
  }
}
