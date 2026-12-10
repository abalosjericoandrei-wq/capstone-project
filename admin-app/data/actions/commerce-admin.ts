'use server';

import { revalidatePath } from 'next/cache';
import { revalidateStorefrontCatalog } from '@/data/commerce/revalidate-storefront';
import { queueOrderDocumentCleanup } from '@/data/commerce/order-document-cleanup';
import { queueOrderStatusEmail } from '@/data/email/order-status-email';
import * as stockActions from './commerce-stock-admin';
import type { ActionResult } from '@/data/actions/auth';
import { requirePermission } from '@/data/auth/guards';
import { commerceActionFailure as failure } from '@/data/commerce/action-failure';
import { orderFulfillmentFailure } from '@/data/commerce/order-fulfillment-error';
import { PERMISSIONS } from '@/lib/permissions';
import { completeHomeCreditOrderSchema } from '@/lib/validations/home-credit-processing';
import { orderHandoverRpcArgs } from '@/lib/validations/order-handover';
import { z } from 'zod';
import { cancellationReasonError, cancellationReasonSchema } from '@/lib/validations/cancellation-reason';
import {
  branchAdminSchema,
  deliveryZoneAdminSchema,
  productCategoryAdminSchema,
  productAdminSchema,
  subcategoryAdminSchema,
} from '@/lib/validations/commerce-admin';

const orderIdSchema = z.object({ orderId: z.string().uuid() });
const confirmOrderSchema = orderIdSchema.extend({
  unitAssignments: z.array(z.object({ item_id: z.string().uuid(), unit_id: z.string().uuid() }))
    .max(2970).default([]),
});
const productImagePathSchema = z.string().regex(/^images\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/);

async function updateCommerceOrderStatus(
  payload: unknown,
  rpc: 'confirm_commerce_order' | 'cancel_commerce_order'
): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  const parsed = orderIdSchema.safeParse(payload);
  const reason = orderIdSchema.extend({ reason: cancellationReasonSchema }).safeParse(payload);
  const confirmation = confirmOrderSchema.safeParse(payload);
  if (rpc === 'confirm_commerce_order' && !confirmation.success) return { success: false, error: 'Select valid physical units before confirming.' };
  if (!parsed.success) return { success: false, error: 'Select a valid order.' };
  if (rpc === 'cancel_commerce_order' && !reason.success) return { success: false, error: cancellationReasonError };
  try {
    const orderId = parsed.data.orderId;
    const { error } = rpc === 'cancel_commerce_order' && reason.success
      ? await supabase.rpc('cancel_commerce_order', { p_order_id: orderId, p_reason: reason.data.reason })
      : await supabase.rpc('confirm_commerce_order', {
        p_order_id: orderId,
        p_unit_assignments: confirmation.success ? confirmation.data.unitAssignments : [],
      });
    if (error) return failure(error, 'Could not update the order status.');
    if (rpc === 'cancel_commerce_order') queueOrderDocumentCleanup(orderId);
    queueOrderStatusEmail(parsed.data.orderId, rpc === 'confirm_commerce_order' ? 'confirmed' : 'cancelled');
    revalidatePath('/admin/orders');
    revalidatePath('/orders');
    revalidatePath('/orders/' + parsed.data.orderId);
    revalidateStorefrontCatalog();
    return { success: true, data: undefined };
  } catch (error) {
    return failure(error, 'Could not update the order status.');
  }
}

export async function confirmCommerceOrderAction(payload: unknown) {
  return updateCommerceOrderStatus(payload, 'confirm_commerce_order');
}

export async function cancelCommerceOrderAction(payload: unknown) {
  return updateCommerceOrderStatus(payload, 'cancel_commerce_order');
}

export async function completeHomeCreditCommerceOrderAction(
  payload: unknown
): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.ordersManage, '/admin/orders');
  const parsed = completeHomeCreditOrderSchema.safeParse(payload);
  if (!parsed.success) {
    const { fieldErrors } = parsed.error.flatten();
    return { success: false, error: fieldErrors.handover?.[0] ?? 'Review the Home Credit account and financing details.', fieldErrors };
  }
  try {
    const { error } = await supabase.rpc('complete_commerce_order_with_home_credit', {
      p_order_id: parsed.data.orderId,
      p_home_credit_acc_no: parsed.data.accountNo,
      p_downpayment_minor: parsed.data.downpayment,
      p_terms_months: parsed.data.termsMonths,
      p_monthly_payment_minor: parsed.data.monthlyPayment,
      ...orderHandoverRpcArgs(parsed.data.handover),
    });
    if (error) return orderFulfillmentFailure(error, 'Could not complete the Home Credit order.');
    queueOrderStatusEmail(parsed.data.orderId, 'completed');
    revalidatePath('/admin/orders');
    revalidatePath('/admin/reports');
    revalidatePath('/admin/customer-releases');
    revalidatePath('/orders');
    revalidateStorefrontCatalog();
    return { success: true, data: undefined };
  } catch (error) {
    return orderFulfillmentFailure(error, 'Could not complete the Home Credit order.');
  }
}

export async function saveCommerceProductAction(payload: unknown): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.productsManage, '/admin/products');
  const parsed = productAdminSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Check the product details.', fieldErrors: parsed.error.flatten().fieldErrors };
  const { id, slug, name, description, categoryId, subcategoryId, imagePath, active } = parsed.data;
  try {
    const categoryResult = await supabase
      .from('product_categories')
      .select('tracks_serial_inventory')
      .eq('id', categoryId)
      .maybeSingle();
    if (categoryResult.error) return failure(categoryResult.error, 'Could not check the selected main category.');
    if (!categoryResult.data) return { success: false, error: 'Choose a valid main category.' };
    const productType = categoryResult.data.tracks_serial_inventory ? 'ebike' : 'part';
    const result = id
      ? await supabase.from('products').update({
          slug, name, description, category_id: categoryId, product_type: productType,
          subcategory_id: subcategoryId, image_path: imagePath, active,
        }).eq('id', id)
      : await supabase.from('products').insert({
          slug, name, description, category_id: categoryId, product_type: productType,
          subcategory_id: subcategoryId, image_path: imagePath,
        });
    if (result.error) return failure(result.error, 'Could not save this product.');
    revalidatePath('/admin/products');
    revalidateStorefrontCatalog();
    return { success: true, data: undefined };
  } catch (error) {
    return failure(error, 'Could not save this product.');
  }
}

export async function saveProductSubcategoryAction(payload: unknown): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.productsManage, '/admin/products');
  const parsed = subcategoryAdminSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Check the subcategory details.', fieldErrors: parsed.error.flatten().fieldErrors };
  const { id, categoryId, name, slug, active } = parsed.data;
  try {
    const categoryResult = await supabase
      .from('product_categories')
      .select('id')
      .eq('id', categoryId)
      .maybeSingle();
    if (categoryResult.error) return failure(categoryResult.error, 'Could not check the selected main category.');
    if (!categoryResult.data) return { success: false, error: 'Choose a valid main category.' };
    const result = id
      ? await supabase.from('product_subcategories').update({
          category_id: categoryId, name, slug, active,
        }).eq('id', id)
      : await supabase.from('product_subcategories').insert({
          category_id: categoryId, name, slug,
        });
    if (result.error) return failure(result.error, 'Could not save this subcategory.');
    revalidatePath('/admin/products');
    revalidateStorefrontCatalog();
    return { success: true, data: undefined };
  } catch (error) {
    return failure(error, 'Could not save this subcategory.');
  }
}

export async function saveProductCategoryAction(payload: unknown): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.productsManage, '/admin/products');
  const parsed = productCategoryAdminSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Check the main category details.', fieldErrors: parsed.error.flatten().fieldErrors };
  const { id, tracksSerialInventory, name, slug } = parsed.data;
  try {
    const result = id
      ? await supabase.from('product_categories').update({ name, slug }).eq('id', id)
      : await supabase.from('product_categories').insert({
          tracks_serial_inventory: tracksSerialInventory, name, slug,
        });
    if (result.error) return failure(result.error, 'Could not save this main category.');
    revalidatePath('/admin/products');
    revalidateStorefrontCatalog();
    return { success: true, data: undefined };
  } catch (error) {
    return failure(error, 'Could not save this main category.');
  }
}

export async function removeUnusedProductImageAction(payload: unknown): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.productsManage, '/admin/products');
  const parsed = productImagePathSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'The uploaded image path is invalid.' };
  try {
    const [{ data: products, error: productError }, { data: variants, error: variantError }] =
      await Promise.all([
        supabase.from('products').select('id').eq('image_path', parsed.data).limit(1),
        supabase.from('product_variants').select('id').eq('image_path', parsed.data).limit(1),
      ]);
    if (productError) throw productError;
    if (variantError) throw variantError;
    if (products.length || variants.length) return { success: true, data: undefined };
    const { error } = await supabase.storage.from('njet-product-images').remove([parsed.data]);
    if (error) return failure(error, 'The unused uploaded image could not be removed.');
    return { success: true, data: undefined };
  } catch (error) {
    return failure(error, 'The unused uploaded image could not be removed.');
  }
}

export async function saveCommerceBranchAction(payload: unknown): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.branchesManage, '/admin/branches');
  const parsed = branchAdminSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Check the branch details.', fieldErrors: parsed.error.flatten().fieldErrors };
  const { id, slug, name, address, latitude, longitude, active } = parsed.data;
  try {
    const result = id
      ? await supabase.from('branches').update({
          slug, name, address, latitude, longitude, active,
        }).eq('id', id)
      : await supabase.from('branches').insert({
          slug, name, address, latitude, longitude,
        });
    if (result.error) return failure(result.error, 'Could not save this branch.');
    revalidatePath('/admin/branches');
    revalidatePath('/(storefront)', 'layout');
    revalidatePath('/appointments/new');
    revalidatePath('/admin/products');
    revalidateStorefrontCatalog();
    revalidatePath('/checkout');
    return { success: true, data: undefined };
  } catch (error) {
    return failure(error, 'Could not save this branch.');
  }
}

export async function saveDeliveryZoneAction(payload: unknown): Promise<ActionResult> {
  const { supabase } = await requirePermission(PERMISSIONS.deliveryZonesManage, '/admin/delivery-zones');
  const parsed = deliveryZoneAdminSchema.safeParse(payload);
  if (!parsed.success) return { success: false, error: 'Check the delivery zone details.', fieldErrors: parsed.error.flatten().fieldErrors };
  const { id, name, feeMinor, partsDeliveryFeeMinor, active } = parsed.data;
  try {
    const result = id
      ? await supabase.from('delivery_zones').update({
          name, fee_minor: feeMinor, parts_delivery_fee_minor: partsDeliveryFeeMinor, active,
        }).eq('id', id)
      : await supabase.from('delivery_zones').insert({
          name, fee_minor: feeMinor, parts_delivery_fee_minor: partsDeliveryFeeMinor, active,
        });
    if (result.error) return failure(result.error, 'Could not save this delivery zone.');
    revalidatePath('/admin/delivery-zones');
    revalidatePath('/checkout');
    return { success: true, data: undefined };
  } catch (error) {
    return failure(error, 'Could not save this delivery zone.');
  }
}

export async function saveCommerceInventoryAction(payload: unknown): Promise<ActionResult> {
  return stockActions.saveCommerceInventoryAction(payload);
}

export async function createInventoryReceiptAction(payload: unknown): Promise<ActionResult> {
  return stockActions.createInventoryReceiptAction(payload);
}

export async function registerEbikeUnitsAction(payload: unknown): Promise<ActionResult> {
  return stockActions.registerEbikeUnitsAction(payload);
}

export async function dispatchBranchTransferAction(payload: unknown): Promise<ActionResult> {
  return stockActions.dispatchBranchTransferAction(payload);
}

export async function receiveBranchTransferAction(payload: unknown): Promise<ActionResult> {
  return stockActions.receiveBranchTransferAction(payload);
}
