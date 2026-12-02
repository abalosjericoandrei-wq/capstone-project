import type { createClient } from '@/data/supabase/server';
import type { Database } from '@/types/database';

export type OrderPhysicalUnit = Database['public']['Functions']['list_order_physical_units']['Returns'][number];
export type OrderUnitAssignment = { item_id: string; unit_id: string };
export type OrderUnitReassignment = OrderUnitAssignment & { previous_unit_id: string };

export async function listOrderPhysicalUnits(
  supabase: Awaited<ReturnType<typeof createClient>>,
  orderIds: string[],
  includeAvailable: boolean,
): Promise<OrderPhysicalUnit[]> {
  const rows: OrderPhysicalUnit[] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .rpc('list_order_physical_units', { p_order_ids: orderIds, p_include_available: includeAvailable })
      .order('order_item_id').order('id').range(offset, offset + pageSize - 1);
    if (error) throw error;
    rows.push(...data);
    if (data.length < pageSize) return rows;
  }
}