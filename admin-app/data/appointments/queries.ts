import { ACTIVE_TASK_STATUSES } from '@/lib/technician-task-order';
import type { createClient } from '@/data/supabase/server';
import type { Database } from '@/types/database';
import type { AppointmentQueueFilters, ServiceAppointmentFilters } from '@/lib/validations/service-appointments';

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;
type ServiceAppointment =
  Database['public']['Tables']['service_appointments']['Row'];
type CustomerAppointment =
  Database['public']['Functions']['customer_service_appointments']['Returns'][number];

export type StaffServiceAppointment = Pick<
  ServiceAppointment,
  | 'id'
  | 'appointment_number'
  | 'customer_name'
  | 'contact_number'
  | 'branch_id'
  | 'branch_name'
  | 'service_mode'
  | 'service_type'
  | 'bike_make'
  | 'bike_model'
  | 'bike_serial_number'
  | 'issue_description'
  | 'address_line1'
  | 'barangay'
  | 'city'
  | 'province'
  | 'postal_code'
  | 'preferred_start_at'
  | 'scheduled_at'
  | 'status'
  | 'cancellation_reason'
  | 'created_at'
  | 'updated_at'
  | 'assigned_technician_id'
  | 'estimate_minor'
  | 'final_total_minor'
  | 'work_summary' | 'parts_replaced' | 'work_completed_at' | 'work_completed_by'
  | 'payment_outcome' | 'payment_method' | 'payment_reference' | 'paid_amount_minor'
  | 'released_at' | 'released_by'
> & {
  internal_note: string;
  assigned_technician_name: string | null;
  warranty_assessment?: boolean;
  cancellation_request: {
    id: string;
    subject: string;
    reason: string;
    created_at: string;
  } | null;
};

export async function getCustomerServiceAppointments(
  supabase: SupabaseClient
): Promise<{
  data: (CustomerAppointment & {
    cancellation_request: {
      subject: string;
      reason: string;
      status: 'pending' | 'approved' | 'rejected';
      created_at: string;
    } | null;
  })[] | null;
  error: string | null;
}> {
  try {
    const [appointmentsResult, requestsResult] = await Promise.all([
      supabase.rpc('customer_service_appointments'),
      supabase.rpc('customer_service_appointment_cancellation_requests'),
    ]);
    if (appointmentsResult.error) throw appointmentsResult.error;
    if (requestsResult.error) throw requestsResult.error;
    const requestsByAppointment = new Map(
      requestsResult.data.map((request) => [request.appointment_id, request])
    );
    return {
      data: appointmentsResult.data.map((appointment) => {
        const request = requestsByAppointment.get(appointment.id);
        return {
          ...appointment,
          cancellation_request: request
            ? {
                subject: request.subject,
                reason: request.reason,
                status: request.status,
                created_at: request.created_at,
              }
            : null,
        };
      }),
      error: null,
    };
  } catch (error) {
    console.error('Could not load customer service appointments.', error);
    return {
      data: null,
      error: 'Your service appointments could not be loaded. Please try again later.',
    };
  }
}

export type AppointmentPagination = { page: number; pageSize: number; totalCount: number; totalPages: number };

export async function getStaffServiceAppointments(
  supabase: SupabaseClient,
  filters: ServiceAppointmentFilters & Partial<Pick<AppointmentQueueFilters, 'page' | 'pageSize'>>,
  canManage: boolean,
  assignedTask?: { technicianId: string; group: 'active' | 'completed' },
  schedule?: { start: string; end: string; offset: number }
): Promise<{ data: StaffServiceAppointment[] | null; pagination?: AppointmentPagination; error: string | null }> {
  try {
    const paginated = !schedule && !assignedTask;
    let query = supabase
      .from('service_appointments')
      .select(`
        id, appointment_number, customer_name, contact_number, branch_id, branch_name,
        service_mode, service_type, bike_make, bike_model, bike_serial_number,
        issue_description, address_line1, barangay, city, province, postal_code,
        preferred_start_at, scheduled_at, status, cancellation_reason, created_at, updated_at, assigned_technician_id,
        estimate_minor, final_total_minor, work_summary, parts_replaced, work_completed_at, work_completed_by,
        payment_outcome, payment_method, payment_reference, paid_amount_minor, released_at, released_by,
        pending_cancellations:service_appointment_cancellation_requests()
      `, paginated ? { count: 'exact' } : undefined);
    if (schedule) {
      query = query.gte("scheduled_at", schedule.start).lt("scheduled_at", schedule.end)
        .in("status", ["confirmed", "in_service", "ready_for_pickup", "completed"])
        .range(schedule.offset, schedule.offset + 99);
    } else if (assignedTask) query = query.limit(100);

    if (assignedTask?.group === 'completed') {
      query = query
        .eq('assigned_technician_id', assignedTask.technicianId)
        .eq('status', 'completed')
        .gte('updated_at', new Date(Date.now() - 30 * 86_400_000).toISOString())
        .order('updated_at', { ascending: false });
    } else {
      if (assignedTask) {
        query = query
          .eq('assigned_technician_id', assignedTask.technicianId)
          .in('status', ACTIVE_TASK_STATUSES);
      }
      if (filters.view === 'today') {
        query = query.order('updated_at', { ascending: false });
      } else if (filters.view !== 'history') {
        query = query.order('scheduled_at', { ascending: true, nullsFirst: filters.view !== 'upcoming' });
      }
      query = query.order('created_at', { ascending: filters.view === 'upcoming' });
    }
    query = query.order('id');
    const now = new Date();
    const nowIso = now.toISOString();
    const conditions: string[] = [];
    if (filters.view === 'attention') {
      query = query.eq('pending_cancellations.status', 'pending');
      conditions.push(
        'status.eq.requested',
        'and(status.eq.confirmed,scheduled_at.lt.' + nowIso + ')',
        ...(canManage ? ['pending_cancellations.not.is.null'] : []),
      );
    } else if (filters.view === 'today') {
      const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Manila' }).format(now);
      const midnight = new Date(date + 'T00:00:00+08:00');
      const tomorrow = new Date(midnight.getTime() + 86_400_000).toISOString();
      query = query.gte('updated_at', midnight.toISOString()).lt('updated_at', tomorrow);
    }
    if (filters.view === 'upcoming') query = query.eq('status', 'confirmed');
    else if (filters.status === 'cancelled_group') query = query.in('status', ['cancelled', 'no_show']);
    else if (filters.status) query = query.eq('status', filters.status);
    if (filters.branchId) query = query.eq('branch_id', filters.branchId);
    const searchCondition = appointmentSearchCondition(filters.search);
    if (searchCondition) {
      if (conditions.length) {
        query = query.or('and(or(' + conditions.join(',') + '),or(' + searchCondition + '))');
      } else {
        query = query.or(searchCondition);
      }
    } else if (conditions.length) {
      query = query.or(conditions.join(','));
    }
    if (filters.date) {
      const start = new Date(`${filters.date}T00:00:00+08:00`);
      const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      query = query
        .gte('scheduled_at', start.toISOString())
        .lt('scheduled_at', end.toISOString());
    }

    const pageSize = filters.pageSize ?? 25;
    let page = Math.max(1, filters.page ?? 1);
    const readPage = (targetPage: number) => {
      const from = (targetPage - 1) * pageSize;
      return query.range(from, from + pageSize - 1);
    };
    let result = await (paginated ? readPage(page) : query);
    if (paginated && page > 1 && (result.error?.code === 'PGRST103' || result.data?.length === 0)) {
      // A live update may remove the final page. Use the current count to find the last valid page.
      result = await readPage(1);
      page = Math.max(1, Math.ceil((result.count ?? 0) / pageSize));
      if (!result.error && page > 1) result = await readPage(page);
    }
    const { data: appointments, error, count } = result;
    if (error) throw error;
    const totalCount = count ?? 0;
    const pagination = paginated ? { page, pageSize, totalCount, totalPages: Math.ceil(totalCount / pageSize) } : undefined;
    if (!appointments.length) return { data: [], ...(pagination && { pagination }), error: null };

    const ids = appointments.map((appointment) => appointment.id);
    const technicianIds = [
      ...new Set(
        appointments.flatMap((appointment) =>
          appointment.assigned_technician_id
            ? [appointment.assigned_technician_id]
            : []
        )
      ),
    ];
    const [notesResult, techniciansResult, cancellationRequestsResult, warrantyResult] = await Promise.all([
      supabase
        .from('service_appointment_internal_notes')
        .select('appointment_id, note')
        .in('appointment_id', ids),
      technicianIds.length
        ? supabase.rpc('service_appointment_technician_names', {
            p_technician_ids: technicianIds,
          })
        : Promise.resolve({ data: [], error: null }),
      canManage
        ? supabase
            .from('service_appointment_cancellation_requests')
            .select('id, appointment_id, subject, reason, created_at')
            .eq('status', 'pending')
            .in('appointment_id', ids)
        : Promise.resolve({ data: [], error: null }),
      canManage
        ? supabase.rpc('staff_warranty_appointment_ids', { p_appointment_ids: ids })
        : Promise.resolve({ data: [], error: null }),
    ]);
    if (notesResult.error) throw notesResult.error;
    if (techniciansResult.error) throw techniciansResult.error;
    if (cancellationRequestsResult.error) throw cancellationRequestsResult.error;

    const warrantyIds = new Set(warrantyResult.data?.map((entry) => entry.appointment_id) ?? []);
    const noteById = new Map(
      notesResult.data.map((entry) => [entry.appointment_id, entry.note])
    );
    const nameById = new Map(
      (techniciansResult.data ?? []).map((technician) => [
        technician.id,
        technician.name,
      ])
    );
    const cancellationRequestByAppointment = new Map(
      cancellationRequestsResult.data.map((request) => [
        request.appointment_id,
        request,
      ])
    );
    if (filters.view === 'attention') {
      const priority = (appointment: (typeof appointments)[number]) =>
        cancellationRequestByAppointment.has(appointment.id) ? 0 : appointment.status === 'requested' ? 1 : 2;
      appointments.sort((a, b) => priority(a) - priority(b));
    }
    return {
      data: appointments.map((appointment) => ({
        ...appointment,
        internal_note: noteById.get(appointment.id) ?? '',
        warranty_assessment: warrantyIds.has(appointment.id),
        assigned_technician_name: appointment.assigned_technician_id
          ? nameById.get(appointment.assigned_technician_id) ?? null
          : null,
        cancellation_request:
          cancellationRequestByAppointment.get(appointment.id) ?? null,
      })),
      ...(pagination && { pagination }),
      error: null,
    };
  } catch (error) {
    console.error('Could not load staff service appointments.', error);
    return {
      data: null,
      error: 'Service appointments could not be loaded. Please try again later.',
    };
  }
}

export function normalizeAppointmentSearch(search: string) {
  return search.replace(/[%,()_"\\]/g, ' ').trim();
}

function appointmentSearchCondition(search: string) {
  const term = normalizeAppointmentSearch(search);
  if (!term) return '';
  return ['appointment_number', 'customer_name', 'contact_number', 'bike_make', 'bike_model', 'bike_serial_number', 'branch_name']
    .map((column) => column + '.ilike.%' + term + '%').join(',');
}
