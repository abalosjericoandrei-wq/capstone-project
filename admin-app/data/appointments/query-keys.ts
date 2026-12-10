export const serviceAppointmentsQueryKey = ['service-appointments'] as const;
export const customerServiceAppointmentsQueryKey = [
  ...serviceAppointmentsQueryKey,
  'customer',
] as const;
export const staffServiceAppointmentsQueryKey = [
  ...serviceAppointmentsQueryKey,
  'staff',
] as const;
export const myAssignedServiceAppointmentsQueryKey = [
  ...staffServiceAppointmentsQueryKey,
  'my-tasks',
] as const;
export const customerServiceAvailabilityQueryKey = [
  ...customerServiceAppointmentsQueryKey,
  'availability',
] as const;

export const appointmentWarrantyGateKey = (userId: string, appointmentId: string) =>
  [...staffServiceAppointmentsQueryKey, 'warranty-gate', userId, appointmentId] as const;

export const customerAppointmentFormQueryKey = (userId: string) =>
  [...customerServiceAppointmentsQueryKey, 'form', userId] as const;
