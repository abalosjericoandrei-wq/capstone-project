import type { ServiceAppointmentStatus } from '@/types/commerce-tables';

const TO_DO_STATUSES: readonly ServiceAppointmentStatus[] = ['confirmed', 'in_service'];
export const ACTIVE_TASK_STATUSES: readonly ServiceAppointmentStatus[] = [...TO_DO_STATUSES, 'ready_for_pickup'];

export function technicianTaskStage(status: ServiceAppointmentStatus) {
  if (TO_DO_STATUSES.includes(status)) return 'to_do';
  if (status === 'ready_for_pickup' || status === 'completed') return status;
  return null;
}

type Task = {
  status: ServiceAppointmentStatus;
  scheduled_at: string | null;
  preferred_start_at: string;
  updated_at: string;
};

const priority: Record<ServiceAppointmentStatus, number> = {
  in_service: 0,
  confirmed: 1,
  ready_for_pickup: 2,
  requested: 3,
  completed: 4,
  cancelled: 5,
  no_show: 5,
};

export function compareTechnicianTasks(a: Task, b: Task) {
  const statusOrder = priority[a.status] - priority[b.status];
  if (statusOrder) return statusOrder;
  if (a.status === 'completed' && b.status === 'completed') {
    return Date.parse(b.updated_at) - Date.parse(a.updated_at);
  }
  return Date.parse(a.scheduled_at ?? a.preferred_start_at) - Date.parse(b.scheduled_at ?? b.preferred_start_at);
}

const manilaDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Manila' });

export function manilaDayStart(now: number) {
  return Date.parse(manilaDate.format(now) + 'T00:00:00+08:00');
}

export function isPastConfirmedTask(task: Pick<Task, 'status' | 'scheduled_at'>, now: number) {
  return task.status === 'confirmed' && !!task.scheduled_at && Date.parse(task.scheduled_at) < manilaDayStart(now);
}

export function attendanceIndicator(task: Pick<Task, 'status' | 'scheduled_at' | 'preferred_start_at'>, now: number) {
  if (isPastConfirmedTask(task, now)) return 'Missed appointment';
  if (task.status === 'requested' && Date.parse(task.preferred_start_at) < manilaDayStart(now)) return 'Past requested date';
  return null;
}
