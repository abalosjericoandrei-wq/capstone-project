import { notFound } from 'next/navigation';
import { CustomerOrderDetailQuery, OrderDetailsLayout } from '@/components/dashboard/CustomerOrderDetailQuery';
import { customerOrderIdSchema } from '@/lib/validations/commerce';

export const metadata = { title: 'Order details' };

export default async function OrderDetailsPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  if (!customerOrderIdSchema.safeParse(orderId).success) notFound();

  return (
    <OrderDetailsLayout>
      <CustomerOrderDetailQuery orderId={orderId} />
    </OrderDetailsLayout>
  );
}
