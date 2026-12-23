'use server';

import type { ActionResult } from '@/data/actions/auth';
import { requirePermission } from '@/data/auth/guards';
import { getProductImageUrl } from '@/lib/commerce';
import { PERMISSIONS } from '@/lib/permissions';
import {
  inventoryValuationRequestSchema,
  inventoryValuationResponseSchema,
  type InventoryValuationResponse,
} from '@/lib/validations/inventory-valuation';

export async function getInventoryValuationAction(
  payload: unknown
): Promise<ActionResult<InventoryValuationResponse>> {
  const { supabase } = await requirePermission(PERMISSIONS.productsManage, '/admin/inventory');
  const parsed = inventoryValuationRequestSchema.safeParse(payload);
  if (!parsed.success) {
    return { success: false, error: 'Choose a valid branch and report page.' };
  }
  try {
    const { data, error } = await supabase.rpc('admin_inventory_valuation', {
      p_branch_id: parsed.data.branchId,
      p_page: parsed.data.page,
      p_page_size: parsed.data.pageSize,
    });
    if (error) {
      console.error('Could not load inventory valuation.', error);
      return { success: false, error: 'Inventory valuation could not be loaded.' };
    }
    const result = inventoryValuationResponseSchema.safeParse(data);
    if (!result.success) {
      console.error('Inventory valuation returned an invalid response.', result.error);
      return { success: false, error: 'Inventory valuation returned invalid data.' };
    }
    const variantIds = Array.from(new Set(result.data.result.rows.map((row) => row.variant_id)));
    if (variantIds.length === 0) {
      return { success: true, data: result.data };
    }
    const imageMap = new Map<string, string | null>();
    const { data: variantRows, error: imageError } = await supabase
      .from('product_variants')
      .select('id, image_path, product:products!product_variants_product_id_fkey(image_path)')
      .in('id', variantIds);
    if (imageError) {
      console.error('Could not load product thumbnails for inventory valuation.', imageError);
    } else {
      for (const variant of variantRows ?? []) {
        const product = Array.isArray(variant.product) ? variant.product[0] : variant.product;
        imageMap.set(variant.id, getProductImageUrl(variant.image_path ?? product?.image_path ?? null));
      }
    }
    return {
      success: true,
      data: {
        ...result.data,
        result: {
          ...result.data.result,
          rows: result.data.result.rows.map((row) => ({
            ...row,
            image_url: imageMap.get(row.variant_id) ?? null,
          })),
        },
      },
    };
  } catch (error) {
    console.error('Could not load inventory valuation.', error);
    return { success: false, error: 'Inventory valuation could not be loaded.' };
  }
}
