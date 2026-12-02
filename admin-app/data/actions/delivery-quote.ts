'use server';

import { z } from 'zod';
import { getAuthContext } from '@/data/auth/guards';
import { createServiceClient } from '@/data/supabase/service';
import { nearestDeliveryGateway } from '@/data/commerce/delivery-routing';
import { getPhilippineBarangaysAction, getPhilippineCitiesAction, getPhilippineProvincesAction } from '@/data/actions/philippine-locations';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';

const code = z.string().regex(/^\d{9}$/);
const addressText = z.string().trim().max(200).default('');
const quoteSchema = z.object({
  addressLine1: addressText, province: addressText, city: addressText, barangay: addressText,
  postalCode: z.string().trim().max(20).default(''),
  provinceCode: code.optional(), cityCode: code.optional(), barangayCode: code.optional(),
  destination: z.object({
    latitude: z.number().min(4.5).max(21.5),
    longitude: z.number().min(116).max(127),
  }).nullable(),
  variantIds: z.array(z.string().uuid()).min(1).max(30),
});

export type DeliveryQuote = {
  id: string | null; expiresAt: string | null; feeMinor: number; baseMinor: number; distanceMinor: number;
  gatewayName: string | null; distanceKm: number | null; estimated: boolean;
};

export async function quoteDeliveryAction(payload: unknown): Promise<
  { success: true; data: DeliveryQuote } | { success: false; error: string }
> {
  const context = await getAuthContext();
  if (!context || !hasPermission(context.profile, PERMISSIONS.storefrontAccess)) {
    return { success: false, error: 'Sign in to calculate your delivery fee.' };
  }
  const parsed = quoteSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Complete the delivery address and confirm the destination pin.' };
  const input = parsed.data;
  const inside = input.provinceCode === '042100000';
  if (!inside && !input.destination) return { success: false, error: 'Choose a delivery pin to calculate distance.' };
  const orderReady = Boolean(input.addressLine1 && input.provinceCode && input.cityCode && input.barangayCode && input.destination);
  const ids = [...new Set(input.variantIds)];
  try {
    const supabase = createServiceClient();
    const [provinces, cities, barangays, variants, pricing, gateways] = await Promise.all([
      orderReady ? getPhilippineProvincesAction() : null,
      orderReady ? getPhilippineCitiesAction(input.provinceCode) : null,
      orderReady ? getPhilippineBarangaysAction(input.cityCode) : null,
      supabase.from('product_variants').select('id, products!inner(product_type, active)').eq('active', true).eq('products.active', true).in('id', ids),
      supabase.from('delivery_pricing').select('*').eq('id', 1).single(),
      inside ? null : supabase.from('delivery_gateways').select('name, latitude, longitude').eq('is_active', true),
    ]);
    if (orderReady && (!provinces?.success || !cities?.success || !barangays?.success)) {
      return { success: false, error: 'The delivery address could not be verified. Please retry.' };
    }
    if (provinces?.success && cities?.success && barangays?.success && (!provinces.data.some((item) => item.code === input.provinceCode && item.name === input.province) ||
      !cities.data.some((item) => item.code === input.cityCode && item.name === input.city) ||
      !barangays.data.some((item) => item.code === input.barangayCode && item.name === input.barangay))) {
      return { success: false, error: 'Select a valid province, city, and barangay for delivery.' };
    }
    if (variants.error || pricing.error || gateways?.error) throw variants.error ?? pricing.error ?? gateways?.error;
    if (!pricing.data || variants.data?.length !== ids.length) {
      return { success: false, error: 'Delivery rates or some cart items are unavailable.' };
    }
    const hasEbike = variants.data.some(({ products }) => products.product_type === 'ebike');
    const rate = pricing.data;
    const route = !inside && input.destination && gateways?.data
      ? await nearestDeliveryGateway(gateways.data, input.destination) : null;
    if (!inside && !route) return { success: false, error: 'No delivery route is available for this pin. Check the pin or contact the store.' };
    const baseMinor = inside
      ? (hasEbike ? rate.cavite_ebike_fee_minor : rate.cavite_parts_fee_minor)
      : (hasEbike ? rate.outside_ebike_base_fee_minor : rate.outside_parts_base_fee_minor);
    const perKm = hasEbike ? rate.outside_ebike_per_km_minor : rate.outside_parts_per_km_minor;
    const distanceMinor = route ? Math.ceil(route.distanceKm) * perKm : 0;
    const feeMinor = baseMinor + distanceMinor;
    if (feeMinor > 2147483647) return { success: false, error: 'The delivery fee exceeds the supported amount.' };

    const breakdown = {
      feeMinor, baseMinor, distanceMinor,
      gatewayName: route?.gateway.name ?? null, distanceKm: route?.distanceKm ?? null,
      estimated: route?.estimated ?? false,
    };
    if (!orderReady || !input.destination) {
      return { success: true, data: { ...breakdown, id: null, expiresAt: null } };
    }

    await supabase.from('delivery_quotes').delete().lt('expires_at', new Date().toISOString()).eq('customer_id', context.user.id);
    const saved = await supabase.from('delivery_quotes').insert({
      customer_id: context.user.id,
      address: [input.addressLine1, input.province, input.city, input.barangay, input.postalCode],
      has_ebike: hasEbike, fee_minor: feeMinor,
      gateway_name: route?.gateway.name ?? null, distance_km: route?.distanceKm ?? null,
      latitude: input.destination.latitude,
      longitude: input.destination.longitude,
      estimated: route?.estimated ?? false,
    }).select('id, expires_at').single();
    if (saved.error) throw saved.error;
    return { success: true, data: {
      ...breakdown, id: saved.data.id, expiresAt: saved.data.expires_at,
    } };
  } catch (error) {
    console.error('Could not calculate delivery quote.', error);
    return { success: false, error: 'Delivery pricing could not be loaded. Please retry.' };
  }
}
