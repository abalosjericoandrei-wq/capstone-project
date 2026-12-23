import { StatusNavigation } from '@/components/admin/StatusNavigation';
import { ORDER_TABS, type OrderCounts, type OrderView } from '@/lib/order-queue';

export function OrderQueueViews({ view, counts, onChange }: {
  view: OrderView;
  counts?: OrderCounts;
  onChange: (view: OrderView) => void;
}) {
  return (
    <StatusNavigation label="Order views" tabs={ORDER_TABS} counts={counts} selected={view} onChange={onChange} />
  );
}
