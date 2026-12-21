import type { createClient } from '@/data/supabase/server';
import { getManilaToday, addCalendarDays } from '@/lib/reports/order-sales-dates';

type Client = Awaited<ReturnType<typeof createClient>>;

export async function loadTechnicianDashboard(client: Client, technicianId: string) {
  const today = getManilaToday();
  const start = new Date(today+'T00:00:00+08:00').toISOString();
  const end = new Date(addCalendarDays(today,1)+'T00:00:00+08:00').toISOString();
  const now = new Date().toISOString();
  const assigned = () => client.from('service_appointments')
    .select('id', {count:'exact',head:true})
    .eq('assigned_technician_id',technicianId);
  const schedule = () => client.from('service_appointments')
    .select('id,appointment_number,customer_name,bike_make,bike_model,service_type,branch_name,status,scheduled_at')
    .eq('assigned_technician_id',technicianId)
    .order('scheduled_at',{ascending:true}).order('id');
  const [todayCount,upcomingCount,inProgress,completed,todayRows,upcomingRows] = await Promise.all([
    assigned().in('status',['confirmed','in_service','ready_for_pickup','completed']).gte('scheduled_at',start).lt('scheduled_at',end),
    assigned().eq('status','confirmed').gte('scheduled_at',now),
    assigned().eq('status','in_service'),
    assigned().eq('status','completed').gte('released_at',start).lt('released_at',end),
    schedule().in('status',['confirmed','in_service','ready_for_pickup','completed']).gte('scheduled_at',start).lt('scheduled_at',end).limit(50),
    schedule().eq('status','confirmed').gte('scheduled_at',now).limit(5),
  ]);
  const error = [todayCount,upcomingCount,inProgress,completed,todayRows,upcomingRows].find(result=>result.error)?.error;
  if (error) {
    console.error('Could not load assigned technician dashboard.',error);
    throw new Error('Your assigned appointments could not be loaded.');
  }
  return {
    todayCount:todayCount.count ?? 0,
    upcomingCount:upcomingCount.count ?? 0,
    inProgressCount:inProgress.count ?? 0,
    completedCount:completed.count ?? 0,
    today:todayRows.data ?? [],
    upcoming:upcomingRows.data ?? [],
  };
}
export type TechnicianDashboardData = Awaited<ReturnType<typeof loadTechnicianDashboard>>;
