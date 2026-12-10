import type { createClient } from '@/data/supabase/server';
import type { ServiceAppointmentFilters } from '@/lib/validations/service-appointments';
import { appointmentSearchCondition } from './queries.ts';

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

export async function getAppointmentStatusCounts(supabase: SupabaseClient, filters: ServiceAppointmentFilters) {
  const statuses = ['requested', 'confirmed', 'in_service', 'ready_for_pickup', 'completed', 'cancelled_group'] as const;
  const search = appointmentSearchCondition(filters.search);
  const pairs = await Promise.all(statuses.map(async (status) => {
    let query = supabase.from('service_appointments').select('id', { count: 'exact', head: true });
    query = status === 'cancelled_group' ? query.in('status', ['cancelled', 'no_show']) : query.eq('status', status);
    if (filters.branchId) query = query.eq('branch_id', filters.branchId);
    if (search) query = query.or(search);
    if (filters.date) {
      const start = new Date(filters.date + 'T00:00:00+08:00');
      query = query.gte('scheduled_at', start.toISOString())
        .lt('scheduled_at', new Date(start.getTime() + 86400000).toISOString());
    }
    const { count, error } = await query;
    if (error) throw error;
    return [status, count ?? 0] as const;
  }));
  return Object.fromEntries(pairs);
}
