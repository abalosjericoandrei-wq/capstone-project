import type { createClient } from '@/data/supabase/server';
import { buildOrdersHref } from '@/lib/commerce';
import { auditSnapshot, formatAuditDate, isAuditReference } from '@/lib/audit';
import type { AuditLog } from '@/types/database';

export type AuditReference = { label: string; href?: string };
export type AuditReferences = Record<string, AuditReference>;

export async function getAuditReferences(
  supabase: Awaited<ReturnType<typeof createClient>>,
  log: AuditLog,
): Promise<AuditReferences> {
  const snapshots = [auditSnapshot(log.old_data), auditSnapshot(log.new_data), auditSnapshot(log.metadata)];
  const ids = (...fields: string[]) => [...new Set(snapshots.flatMap((snapshot) =>
    fields.map((field) => snapshot[field]).filter(isAuditReference),
  ))];
  const recordId = isAuditReference(log.record_id) ? [log.record_id] : [];
  const userIds = ids('actor_id', 'user_id', 'staff_id', 'customer_id', 'created_by', 'updated_by', 'confirmed_by', 'cancelled_by', 'dispatched_by', 'received_by');
  if (isAuditReference(log.actor_id)) userIds.push(log.actor_id);
  const branchIds = ids('branch_id', 'source_branch_id', 'target_branch_id', 'destination_branch_id');
  const variantIds = ids('variant_id');
  const productIds = ids('product_id');
  const orderIds = ids('order_id', 'reference_id');
  const serviceIds = ids('appointment_id', 'reference_id');
  const transferIds = ids('transfer_id', 'reference_id');
  const unitIds = ids('unit_id', 'ebike_unit_id');

  if (log.table_name === 'orders') orderIds.push(...recordId);
  if (log.table_name === 'service_appointments') serviceIds.push(...recordId);
  if (log.table_name === 'branch_transfers') transferIds.push(...recordId);
  if (log.table_name === 'branches') branchIds.push(...recordId);
  if (log.table_name === 'products') productIds.push(...recordId);
  if (log.table_name === 'product_variants') variantIds.push(...recordId);
  if (log.table_name === 'ebike_units') unitIds.push(...recordId);

  const [users, branches, variants, orders, appointments, transfers, units] = await Promise.all([
    userIds.length ? supabase.from('users').select('id, full_name, email').in('id', userIds) : null,
    branchIds.length ? supabase.from('branches').select('id, name').in('id', branchIds) : null,
    variantIds.length ? supabase.from('product_variants').select('id, product_id, name').in('id', variantIds) : null,
    orderIds.length ? supabase.from('orders').select('id, order_number').in('id', orderIds) : null,
    serviceIds.length ? supabase.from('service_appointments').select('id, appointment_number').in('id', serviceIds) : null,
    transferIds.length ? supabase.from('branch_transfers').select('id, dispatched_at').in('id', transferIds) : null,
    unitIds.length ? supabase.from('ebike_units').select('id, serial_number, motor_number').in('id', unitIds) : null,
  ]);
  const relatedProducts = [...new Set([...productIds, ...(variants?.data ?? []).map((variant) => variant.product_id)])];
  const products = relatedProducts.length
    ? await supabase.from('products').select('id, name').in('id', relatedProducts)
    : null;
  const productNames = new Map(products?.data?.map(({ id, name }) => [id, name]));

  const references: AuditReferences = {};
  for (const user of users?.data ?? []) references[user.id] = { label: user.full_name || user.email };
  for (const branch of branches?.data ?? []) references[branch.id] = { label: branch.name };
  for (const [id, name] of productNames) references[id] = { label: name };
  for (const variant of variants?.data ?? []) {
    references[variant.id] = { label: [productNames.get(variant.product_id), variant.name].filter(Boolean).join(' · ') };
  }
  for (const order of orders?.data ?? []) {
    references[order.id] = { label: order.order_number, href: buildOrdersHref({ view: 'history', search: order.order_number }) };
  }
  for (const appointment of appointments?.data ?? []) {
    references[appointment.id] = {
      label: appointment.appointment_number,
      href: '/admin/appointments?' + new URLSearchParams({ view: 'history', q: appointment.appointment_number }),
    };
  }
  for (const transfer of transfers?.data ?? []) {
    references[transfer.id] = { label: 'Stock transfer dispatched ' + formatAuditDate(transfer.dispatched_at) };
  }
  for (const unit of units?.data ?? []) {
    references[unit.id] = { label: [
      unit.serial_number && 'SN: ' + unit.serial_number,
      unit.motor_number && 'Motor: ' + unit.motor_number,
    ].filter(Boolean).join(' · ') || 'Physical unit' };
  }
  return references;
}
