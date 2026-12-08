const DAY_MS = 86400000;
export const SCHEDULE_SLOT_MINUTES = 30;

export function shiftScheduleDate(date: Date, days: number) {
  return new Date(date.getTime() + days * DAY_MS);
}

export function mondayOfScheduleWeek(date: Date) {
  return shiftScheduleDate(date, -((date.getUTCDay() + 6) % 7));
}

export function manilaScheduleSlot(timestamp: string) {
  const local = new Date(Date.parse(timestamp) + 8 * 60 * 60000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  return {
    day: local.toISOString().slice(0, 10),
    minute: minutes - (minutes % SCHEDULE_SLOT_MINUTES),
  };
}

export function scheduleClockMinutes(time: string) {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function isScheduleSlotClosed(
  day: string,
  minute: number,
  hours: { is_open: boolean; opens_at: string | null; closes_at: string | null } | undefined,
  closures: { starts_at: string; ends_at: string }[],
) {
  if (!hours?.is_open || !hours.opens_at || !hours.closes_at ||
      minute < scheduleClockMinutes(hours.opens_at) ||
      minute + SCHEDULE_SLOT_MINUTES > scheduleClockMinutes(hours.closes_at)) return true;
  const start = Date.parse(day + 'T00:00:00+08:00') + minute * 60000;
  const end = start + SCHEDULE_SLOT_MINUTES * 60000;
  return closures.some(({ starts_at, ends_at }) => Date.parse(starts_at) < end && Date.parse(ends_at) > start);
}
