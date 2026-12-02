'use server';

import { revalidatePath } from 'next/cache';
import { revalidateStorefrontCatalog } from '@/data/commerce/revalidate-storefront';
import type { ActionResult } from '@/data/actions/auth';
import { toUserFriendlyError } from '@/data/supabase/user-friendly-errors';
import { requirePermission, requireStaff } from '@/data/auth/guards';
import {
  getWalkInBranchOptions,
  getWalkInCatalog,
  type WalkInCatalogItem,
} from '@/data/commerce/walk-in-sales';
import { PERMISSIONS } from '@/lib/permissions';
import { walkInSaleSchema } from '@/lib/validations/walk-in-sale';
import { z } from 'zod';

export async function getWalkInBranchesAction(userId: string) {
  await requireStaff('/admin/orders/new');
  const { supabase, user } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders/new');
  if (user.id !== userId) throw new Error('Your admin session has changed.');
  const result = await getWalkInBranchOptions(supabase);
  if (result.error || !result.data) throw new Error('Branch data is unavailable.');
  return result.data;
}

export async function getWalkInCatalogAction(
  payload: unknown, userId: string
): Promise<ActionResult<WalkInCatalogItem[]>> {
  await requireStaff('/admin/orders/new');
  const { supabase, user } = await requirePermission(
    PERMISSIONS.ordersManage,
    '/admin/orders/new'
  );
  if (user.id !== userId) return { success: false, error: 'Your admin session has changed.' };
  const branchId = z.string().uuid().safeParse(payload);
  if (!branchId.success) {
    return { success: false, error: 'Choose a valid branch.' };
  }
  const result = await getWalkInCatalog(supabase, branchId.data);
  if (result.error || !result.data) {
    return {
      success: false,
      error: result.error ?? 'The product catalog could not be loaded.',
    };
  }
  return { success: true, data: result.data };
}

type WalkInSaleResult = ActionResult<{ orderId: string }> & { outcomeUncertain?: boolean };

const unconfirmedSale = {
  success: false,
  error: 'The sale could not be confirmed. Check Orders before retrying.',
  outcomeUncertain: true,
} as const;

export async function createWalkInSaleAction(
  payload: unknown
): Promise<WalkInSaleResult> {
  await requireStaff('/admin/orders/new');
  const { supabase } = await requirePermission(
    PERMISSIONS.ordersManage,
    '/admin/orders/new'
  );
  const parsed = walkInSaleSchema.safeParse(payload);
  if (!parsed.success) {
    return {
      success: false,
      error: 'Review the customer, cart, and payment details.',
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const input = parsed.data;
  try {
    const homeCreditDetails = input.homeCreditDetails;
    if (input.paymentMethod === 'home_credit' && !homeCreditDetails) {
      return { success: false, error: 'Home Credit details are required.' };
    }
    const sharedArgs = {
      p_customer_name: input.customerName,
      p_contact_number: input.contactNumber,
      p_branch_id: input.branchId,
      p_address_line1: input.addressLine1,
      p_barangay: input.barangay,
      p_city: input.city,
      p_province: input.province,
      p_postal_code: input.postalCode,
      p_items: input.items.map(({ variantId, quantity, unitIds }) => ({
        variant_id: variantId,
        quantity,
        unit_ids: unitIds,
      })),
    };
    const result = input.paymentMethod === 'home_credit' && homeCreditDetails
      ? await supabase.rpc('create_walk_in_home_credit_sale_with_discount', {
          ...sharedArgs,
          p_home_credit_acc_no: homeCreditDetails.accountNo,
          p_downpayment_minor: homeCreditDetails.downpayment,
          p_terms_months: homeCreditDetails.termsMonths,
          p_monthly_payment_minor: homeCreditDetails.monthlyPayment,
          p_coupon_code: input.couponCode,
        })
      : await supabase.rpc('create_walk_in_sale_with_discount', {
          ...sharedArgs,
          p_payment_method: input.paymentMethod,
          p_payment_provider: input.paymentProvider,
          p_payment_reference: input.paymentReference,
          p_cash_tendered_minor: input.cashTenderedMinor,
          p_coupon_code: input.couponCode,
        });
    const { data, error } = result;
    if (error) {
      console.error('Could not create walk-in sale.', error);
      // SQLSTATE errors report a database rejection. Other failures can lack a commit result.
      return /^[0-9A-Z]{5}$/.test(error.code) && !error.code.startsWith('08') && error.code !== '40003'
        ? { success: false, error: toUserFriendlyError(error, 'Could not complete this sale. Review the sale details.') }
        : unconfirmedSale;
    }
    if (!data) return unconfirmedSale;
    revalidatePath('/admin/orders');
    revalidatePath('/admin/products');
    revalidateStorefrontCatalog();
    return { success: true, data: { orderId: data } };
  } catch (error) {
    console.error('Could not create walk-in sale.', error);
    return unconfirmedSale;
  }
}
