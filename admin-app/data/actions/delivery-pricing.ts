'use server';

import { z } from 'zod';
import { requirePermission } from '@/data/auth/guards';
import { PERMISSIONS } from '@/lib/permissions';
import { toUserFriendlyError } from '@/data/supabase/user-friendly-errors';

const fee = z.number().int().min(0).max(2147483647);
const pricingSchema = z.object({
  cavite_ebike_fee_minor: fee,
  cavite_parts_fee_minor: fee,
  outside_ebike_base_fee_minor: fee,
  outside_ebike_per_km_minor: fee,
  outside_parts_base_fee_minor: fee,
  outside_parts_per_km_minor: fee,
});
const gatewaySchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(2).max(120),
  latitude: z.number().min(4.5).max(21.5),
  longitude: z.number().min(116).max(127),
  is_active: z.boolean(),
});

export async function getDeliveryPricingAction() {
  const { supabase } = await requirePermission(PERMISSIONS.deliveryZonesRead, '/admin/delivery-zones');
  const [pricing, gateways] = await Promise.all([
    supabase.from('delivery_pricing').select('*').eq('id', 1).single(),
    supabase.from('delivery_gateways').select('*').order('name'),
  ]);
  if (pricing.error || gateways.error) {
    return { success: false as const, error: 'Delivery settings could not be loaded.' };
  }
  return { success: true as const, pricing: pricing.data, gateways: gateways.data };
}

export async function saveDeliveryPricingAction(payload: unknown) {
  const { supabase } = await requirePermission(PERMISSIONS.deliveryZonesManage, '/admin/delivery-zones');
  const parsed = pricingSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Enter valid, non-negative delivery rates.' };
  const { error } = await supabase.from('delivery_pricing').update(parsed.data).eq('id', 1).select('id').single();
  return error ? { success: false, error: toUserFriendlyError(error, 'Delivery rates could not be saved.') } : { success: true };
}

export async function saveDeliveryGatewayAction(payload: unknown) {
  const { supabase } = await requirePermission(PERMISSIONS.deliveryZonesManage, '/admin/delivery-zones');
  const parsed = gatewaySchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Enter a gateway name and choose a valid pin in the Philippines.' };
  const { id, ...fields } = parsed.data;
  const result = id
    ? await supabase.from('delivery_gateways').update(fields).eq('id', id).select('id').single()
    : await supabase.from('delivery_gateways').insert(fields).select('id').single();
  return result.error ? { success: false, error: toUserFriendlyError(result.error, 'The gateway could not be saved.') } : { success: true };
}
