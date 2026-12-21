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
  const details = (order: StaffOrderSummary) => <TableAction
    aria-label={`View details for ${order.order_number}`} aria-haspopup="dialog"
    onClick={(event) => onView(order, event.currentTarget)}>View details</TableAction>;

  return (
    <AdminTable label="Orders" columns={["Order / date", "Customer", "Branch / fulfillment", "Total", "Status", "Required action", "Actions"]}>
      {orders.map(order => (
        <AdminTableRow key={order.id}>
          <th scope="row" className="text-left font-normal">{reference(order)}</th>
          <td className="break-words">{order.customer_name}</td>
          <td>{fulfillment(order)}</td>
          <td className="text-right font-medium tabular-nums">{formatPhp(order.total_minor)}</td>
          <td><OrderStatusBadge status={getOrderDisplayStatus(order)} compact /></td>
          <td>{action(order)}</td>
          <td className="col-span-full text-right">{details(order)}</td>
        </AdminTableRow>
      ))}
    </AdminTable>
  );
}
