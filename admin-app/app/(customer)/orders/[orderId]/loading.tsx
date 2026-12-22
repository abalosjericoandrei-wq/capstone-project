'use client';

import { useParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { CustomerOrderDetailQuery, OrderDetailsLayout } from '@/components/dashboard/CustomerOrderDetailQuery';
import { useCustomerSessionId } from '@/components/dashboard/CustomerSession';
import { useCustomerOrderDetailsOptions } from '@/data/commerce/customer-orders-client';

export default function OrderDetailsLoading() {
  const { orderId } = useParams<{ orderId?: string }>();
  const userId = useCustomerSessionId();
  const options = useCustomerOrderDetailsOptions(userId, orderId ?? '');
  const client = useQueryClient();
  const ready = userId && orderId && (client.getQueryData(options.queryKey) ?? options.initialData());

  return (
    <OrderDetailsLayout>
      {ready && orderId && <CustomerOrderDetailQuery orderId={orderId} />}
    </OrderDetailsLayout>
  );
}
