'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CalendarPlus, ShoppingBag } from 'lucide-react';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { SmartLink } from '@/components/ui/SmartLink';
import { toast } from '@/components/ui/Toast';
import { useInvalidateServiceAppointmentsQuery } from '@/data/appointments/client';
import { adminOrdersQueryKey } from '@/data/commerce/admin-orders-client';
import { createClient } from '@/data/supabase/client';
import { postgresRealtimeTopic } from '@/data/supabase/postgres-realtime-topic';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';

export function AdminLiveAlerts() {
  const profile = useVerifiedAdminProfile();
  const queryClient = useQueryClient();
  const invalidateAppointments = useInvalidateServiceAppointmentsQuery();
  const seen = useRef(new Set<string>());
  const userId = profile?.id;
  const fullAccess = Boolean(profile?.is_full_access);
  const branchId = profile?.branch_id;
  const canReadOrders = Boolean(profile && hasPermission(profile, PERMISSIONS.ordersRead));
  const canReadAppointments = Boolean(profile && profile.role !== 'technician' &&
    hasPermission(profile, PERMISSIONS.serviceAppointmentsRead));

  useEffect(() => {
    if (!userId || (!fullAccess && !branchId) || (!canReadOrders && !canReadAppointments)) return;

    const supabase = createClient();
    const channel = supabase.channel(postgresRealtimeTopic('admin-live-alerts-' + userId));
    const filter = fullAccess ? {} : { filter: 'branch_id=eq.' + branchId };
    const seenIds = seen.current;
    const visible = new Set<string>();
    let active = true;

    function watch(table: 'orders' | 'service_appointments') {
      const order = table === 'orders';
      const Icon = order ? ShoppingBag : CalendarPlus;
      channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table, ...filter }, ({ new: row }) => {
        if (!active || (!fullAccess && row.branch_id !== branchId)) return;
        const reference = order ? row.order_number : row.appointment_number;
        if (typeof row.id !== 'string' || typeof reference !== 'string' ||
            typeof row.customer_name !== 'string' || typeof row.branch_name !== 'string') return;

        const id = userId + ':' + table + ':' + row.id;
        if (seenIds.has(id)) return;
        seenIds.add(id);
        visible.add(id);
        if (document.visibilityState === 'visible') {
          if (order) void queryClient.invalidateQueries({ queryKey: [...adminOrdersQueryKey, userId] }, { cancelRefetch: false });
          else void invalidateAppointments();
        }

        const href = (order ? '/admin/orders' : '/admin/appointments') +
          '?view=history&q=' + encodeURIComponent(reference);
        toast(order ? 'New Order' : 'New Service Appointment', {
          id,
          position: 'bottom-right',
          duration: 9000,
          closeButton: true,
          icon: <Icon className="size-4 text-primary" aria-hidden="true" />,
          description: (
            <>
              <span className="block font-medium">{reference}</span>
              <span className="block break-words">{row.customer_name} · {row.branch_name}</span>
            </>
          ),
          action: (
            <SmartLink href={href} className="shrink-0 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground"
              onNavigate={() => toast.dismiss(id)}>
              View
            </SmartLink>
          ),
          onDismiss: () => { visible.delete(id); },
          onAutoClose: () => { visible.delete(id); },
        });
      });
    }

    if (canReadOrders) watch('orders');
    if (canReadAppointments) watch('service_appointments');
    channel.subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
      for (const id of visible) toast.dismiss(id);
    };
  }, [userId, fullAccess, branchId, canReadOrders, canReadAppointments, queryClient, invalidateAppointments]);

  return null;
}