import type { StaffOrderSummary } from '@/data/commerce/admin-orders';
import { OrderStatusBadge } from '@/components/commerce/OrderStatusBadge';
import { AdminTable, AdminTableRow, TableAction } from '../AdminTable';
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
    <p className="wrap-anywhere font-semibold">{order.order_number}</p>
    {order.order_number.startsWith('HIST-') && <p className="text-xs text-muted-foreground">Historical</p>}
    <time dateTime={order.created_at} className="text-xs text-muted-foreground">{dateFormat.format(new Date(order.created_at))}</time>
  </>;
  const fulfillment = (order: StaffOrderSummary) => <>
    <p className="wrap-anywhere">{order.branch_name || 'Unassigned'}</p>
    <p className="text-xs text-muted-foreground">
      {order.order_source === 'walk_in' ? 'Walk-in' : 'Online'} &middot; {order.fulfillment === 'pickup' ? 'Pickup' : 'Delivery'}
    </p>
  </>;
  const action = (order: StaffOrderSummary) => order.nextStep
    ? <p className={`break-words text-xs font-medium ${order.nextStep.startsWith('Waiting ') ? 'text-muted-foreground' : 'text-foreground'}`}>
        {order.nextStep}
      </p>
    : <span className="text-xs text-muted-foreground">No action required</span>;
  const details = (order: StaffOrderSummary) => <TableAction
    aria-label={`View details for ${order.order_number}`} aria-haspopup="dialog"
    onClick={(event) => onView(order, event.currentTarget)}>View details</TableAction>;

  return (
    <div className="@container">
      <ul aria-label="Orders" className="space-y-3 lg:@min-[60rem]:hidden">
        {orders.map(order => (
          <li key={order.id} className="space-y-3 rounded-xl border bg-card p-3 text-sm wrap-anywhere @min-[40rem]:p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">{reference(order)}</div>
              <div className="max-w-[48%] shrink-0 text-right">
                <OrderStatusBadge status={getOrderDisplayStatus(order)} compact />
              </div>
            </div>
            <dl className="grid gap-x-4 gap-y-2 @min-[40rem]:grid-cols-[1fr_1fr_auto]">
              <div>
                <dt className="text-xs text-muted-foreground">Customer</dt>
                <dd className="font-medium">{order.customer_name}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Branch / fulfillment</dt>
                <dd>{fulfillment(order)}</dd>
              </div>
              <div className="@min-[40rem]:text-right">
                <dt className="text-xs text-muted-foreground">Order total</dt>
                <dd className="font-semibold tabular-nums">{formatPhp(order.total_minor)}</dd>
              </div>
            </dl>
            <div className="flex items-center justify-between gap-2 border-t pt-2">
              <div className="min-w-0">
                {order.nextStep && <p className="text-xs text-muted-foreground">Required action</p>}
                {action(order)}
              </div>
              {details(order)}
            </div>
          </li>
        ))}
      </ul>
      <div className="hidden lg:@min-[60rem]:block [&_tr>*]:px-3 [&_tr>*]:wrap-anywhere">
        <AdminTable label="Orders" columns={["Order / date", "Customer", "Branch / fulfillment", "Total", "Status", "Required action", "Actions"]}>
          {orders.map(order => (
            <AdminTableRow key={order.id}>
              <th scope="row" className="min-w-36 text-left font-normal">{reference(order)}</th>
              <td className="break-words">{order.customer_name}</td>
              <td>{fulfillment(order)}</td>
              <td className="text-right font-medium whitespace-nowrap tabular-nums">{formatPhp(order.total_minor)}</td>
              <td className="whitespace-nowrap"><OrderStatusBadge status={getOrderDisplayStatus(order)} compact /></td>
              <td>{action(order)}</td>
              <td className="col-span-full text-right">{details(order)}</td>
            </AdminTableRow>
          ))}
        </AdminTable>
      </div>
    </div>
  );
}
