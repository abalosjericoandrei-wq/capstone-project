import type { StaffOrderSummary } from '@/data/commerce/admin-orders';
import { OrderStatusBadge } from '@/components/commerce/OrderStatusBadge';
import { Button } from '@/components/ui/Button';
import { formatPhp } from '@/lib/commerce';

const dateFormat = new Intl.DateTimeFormat('en-PH', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
});

export function getOrderDisplayStatus(order: StaffOrderSummary) {
  return order.status === 'confirmed' &&
    (order.fulfillment_status === 'ready_for_pickup' || order.fulfillment_status === 'out_for_delivery')
    ? order.fulfillment_status : order.status;
}

export function OrderResults({ orders, onView }: {
  orders: StaffOrderSummary[];
  onView: (order: StaffOrderSummary, trigger: HTMLButtonElement) => void;
}) {
  const reference = (order: StaffOrderSummary) => <>
    <p className="break-words font-semibold">{order.order_number}</p>
    {order.order_number.startsWith('HIST-') && <p className="text-xs text-muted-foreground">Historical</p>}
    <time dateTime={order.created_at} className="text-xs text-muted-foreground">{dateFormat.format(new Date(order.created_at))}</time>
  </>;
  const fulfillment = (order: StaffOrderSummary) => <>
    <p className="break-words">{order.branch_name || 'Unassigned'}</p>
    <p className="text-xs text-muted-foreground">
      {order.order_source === 'walk_in' ? 'Walk-in' : 'Online'} &middot; {order.fulfillment === 'pickup' ? 'Pickup' : 'Delivery'}
    </p>
  </>;
  const action = (order: StaffOrderSummary) => order.nextStep
    ? <p className={`break-words text-xs font-medium ${order.nextStep.startsWith('Waiting ') ? 'text-muted-foreground' : 'text-foreground'}`}>
        {order.nextStep}
      </p>
    : <span className="text-xs text-muted-foreground">None</span>;
  const details = (order: StaffOrderSummary) => <Button type="button" variant="outline" size="sm"
    aria-label={`View details for ${order.order_number}`} aria-haspopup="dialog"
    className="min-h-9 whitespace-nowrap" onClick={(event) => onView(order, event.currentTarget)}>View details</Button>;

  return <>
    <div className="hidden overflow-x-auto xl:block">
      <table className="w-full table-fixed border-collapse text-left text-sm">
        <caption className="sr-only">Orders</caption>
        <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="w-[17%] px-3 py-2 font-medium">Order / date</th>
            <th scope="col" className="w-[16%] px-3 py-2 font-medium">Customer</th>
            <th scope="col" className="w-[16%] px-3 py-2 font-medium">Branch / fulfillment</th>
            <th scope="col" className="w-[12%] px-3 py-2 text-right font-medium">Total</th>
            <th scope="col" className="w-[13%] px-3 py-2 font-medium">Status</th>
            <th scope="col" className="w-[14%] px-3 py-2 font-medium">Required action</th>
            <th scope="col" className="w-[12%] px-3 py-2 text-right font-medium">Details</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {orders.map(order => <tr key={order.id} className="align-middle hover:bg-muted/30">
            <th scope="row" className="px-3 py-2.5 font-normal">{reference(order)}</th>
            <td className="break-words px-3 py-2.5">{order.customer_name}</td>
            <td className="px-3 py-2.5">{fulfillment(order)}</td>
            <td className="px-3 py-2.5 text-right font-medium tabular-nums [overflow-wrap:anywhere]">{formatPhp(order.total_minor)}</td>
            <td className="px-3 py-2.5"><OrderStatusBadge status={getOrderDisplayStatus(order)} compact /></td>
            <td className="px-3 py-2.5">{action(order)}</td>
            <td className="px-3 py-2.5 text-right">{details(order)}</td>
          </tr>)}
        </tbody>
      </table>
    </div>
    <ul className="divide-y xl:hidden">
      {orders.map(order => <li key={order.id} className="space-y-2 px-3 py-3 text-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">{reference(order)}</div>
          <OrderStatusBadge status={getOrderDisplayStatus(order)} compact />
        </div>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="break-words font-medium">{order.customer_name}</p>
            {fulfillment(order)}
          </div>
          <p className="shrink-0 font-semibold tabular-nums">{formatPhp(order.total_minor)}</p>
        </div>
        <div className="flex items-center justify-between gap-3">{action(order)}{details(order)}</div>
      </li>)}
    </ul>
  </>;
}
