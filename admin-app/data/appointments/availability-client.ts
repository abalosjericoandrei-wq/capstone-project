'use client';

import { useQuery } from '@tanstack/react-query';
import {
  getCustomerServiceAppointmentAvailabilityAction,
  getCustomerServiceAppointmentSlotsAction,
  getStaffServiceAppointmentSlotsAction,
} from '@/data/actions/service-availability';
import { ServiceAppointmentsQueryError } from '@/data/appointments/client';
import { customerServiceAvailabilityQueryKey } from '@/data/appointments/query-keys';

const availabilityRefreshMs = 60_000;

export function useCustomerServiceAppointmentSlotsQuery(
  userId: string,
  branchId: string,
  date: string,
  liveConnected: boolean,
) {
  return useQuery({
    queryKey: [
      ...customerServiceAvailabilityQueryKey,
      'slots',
      userId,
      branchId,
      date,
    ],
    queryFn: async () => {
      const result = await getCustomerServiceAppointmentSlotsAction({ branchId, date });
      if (!result.success) throw new ServiceAppointmentsQueryError(result.error);
      return result.data;
    },
    enabled: Boolean(userId && branchId && date),
    retry: false,
    staleTime: 15_000,
    refetchInterval: liveConnected ? false : availabilityRefreshMs,
    refetchIntervalInBackground: false,
  });
}

export function useStaffServiceAppointmentSlotsQuery(
  userId: string,
  branchId: string,
  date: string,
  options?: { technicianId?: string; excludeAppointmentId?: string },
) {
  return useQuery({
    queryKey: [
      ...customerServiceAvailabilityQueryKey,
      'staff-slots',
      userId,
      branchId,
      date,
      options,
    ],
    queryFn: async () => {
      const result = await getStaffServiceAppointmentSlotsAction({ branchId, date, ...options });
      if (!result.success) throw new ServiceAppointmentsQueryError(result.error);
      return result.data;
    },
    enabled: Boolean(userId && branchId && date),
    retry: false,
    staleTime: 15_000,
    refetchInterval: availabilityRefreshMs,
    refetchIntervalInBackground: false,
  });
}

export function useCustomerServiceAppointmentAvailabilityQuery(
  userId: string,
  branchId: string,
  slotStart: string,
  liveConnected: boolean,
) {
  return useQuery({
    queryKey: [
      ...customerServiceAvailabilityQueryKey,
      userId,
      branchId,
      slotStart,
    ],
    queryFn: async () => {
      const result = await getCustomerServiceAppointmentAvailabilityAction({
        branchId,
        slotStart,
      });
      if (!result.success) throw new ServiceAppointmentsQueryError(result.error);
      return result.data;
    },
    enabled: Boolean(userId && branchId && slotStart),
    retry: false,
    staleTime: 10_000,
    refetchInterval: liveConnected ? false : availabilityRefreshMs,
    refetchIntervalInBackground: false,
  });
}
