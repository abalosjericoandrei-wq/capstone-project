import type { createClient } from '@/data/supabase/server';
import type { ServiceAppointmentFilters } from '@/lib/validations/service-appointments';
import { normalizeAppointmentSearch } from './queries.ts';

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

export async function getAppointmentStatusCounts(supabase: SupabaseClient, filters: ServiceAppointmentFilters) {
  const { data, error } = await supabase.rpc('admin_appointment_queue_counts', {
    p_branch_id: filters.branchId || null,
    p_search: normalizeAppointmentSearch(filters.search),
    p_date: filters.date || null,
  });
  if (error) throw error;
  return data;
}
