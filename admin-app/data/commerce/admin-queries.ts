import type { createClient } from '@/data/supabase/server';
import { getProductImageUrl } from '@/lib/commerce';
import type { Database } from '@/types/database';

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

export type AdminCatalogProduct = Database['public']['Tables']['products']['Row'] & { imageUrl: string | null; variantCount: number };
export type AdminCatalogVariant = Database['public']['Tables']['product_variants']['Row'] & { imageUrl: string | null };

async function getInventoryUnits(supabase: SupabaseClient) {
  const units: import('@/types/database').Database['public']['Tables']['ebike_units']['Row'][] = [];
  const pageSize = 500;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase.from('ebike_units')
      .select('id, variant_id, branch_id, serial_number, motor_number, status, order_item_id, transfer_id, created_at')
      .in('status', ['needs_identification', 'in_stock', 'in_transit', 'warranty_reserved'])
      .order('created_at')
      .order('id')
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    units.push(...data);
    if (data.length < pageSize) return units;
  }
}

export async function getCommerceCatalogData(supabase: SupabaseClient) {
  try {
    const [products, variants, categories, subcategories] = await Promise.all([
      supabase.from('products').select('*').order('name').limit(200),
      supabase.rpc('admin_product_variants'),
      supabase.from('product_categories').select('*').order('name').limit(300),
      supabase.from('product_subcategories').select('*').order('category_id').order('name').limit(300),
    ]);
    if (products.error) throw products.error;
    if (variants.error) throw variants.error;
    if (categories.error) throw categories.error;
    if (subcategories.error) throw subcategories.error;

    const variantCounts = new Map<string, number>();
    // Continue past admin_product_variants' 500-row cap in the same order, fetching only parent IDs.
    const batchSize = 500;
    let batch: { product_id: string }[] = variants.data;
    for (let offset = batchSize; ; offset += batchSize) {
      for (const { product_id } of batch) {
        variantCounts.set(product_id, (variantCounts.get(product_id) ?? 0) + 1);
      }
      if (batch.length < batchSize) break;
      const { data, error } = await supabase.from('product_variants').select('product_id')
        .order('name').order('id').range(offset, offset + batchSize - 1);
      if (error) throw error;
      batch = data;
    }

    return {
      data: {
        products: products.data.map((product): AdminCatalogProduct => ({
          variantCount: variantCounts.get(product.id) ?? 0,
          ...product, imageUrl: getProductImageUrl(product.image_path),
        })),
        variants: variants.data.map((variant): AdminCatalogVariant => ({
          ...variant, imageUrl: getProductImageUrl(variant.image_path),
        })),
        categories: categories.data,
        subcategories: subcategories.data,
      },
      error: null,
    };
  } catch (error) {
    console.error('Could not load commerce catalog data.', error);
    return { data: null, error: 'Catalog data could not be loaded.' };
  }
}

export async function getCommerceStockData(supabase: SupabaseClient, assignedBranchId: string | null) {
  try {
    let pendingReceipts = supabase.from('branch_transfers')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'in_transit');
    if (assignedBranchId) pendingReceipts = pendingReceipts.eq('destination_branch_id', assignedBranchId);

    const [
      inventoryResult,
      branchesResult,
      transferBranchesResult,
      unitsResult,
      movementsResult,
      transfersResult,
      pendingReceiptsResult,
    ] = await Promise.all([
      supabase.from('branch_inventory').select('*').limit(2000),
      supabase.from('branches').select('*').order('name').limit(100),
      supabase.rpc('transfer_branch_options'),
      getInventoryUnits(supabase),
      supabase.from('inventory_movements').select('*').order('created_at', { ascending: false }).limit(200),
      supabase.from('branch_transfers').select('*').order('dispatched_at', { ascending: false }).limit(50),
      pendingReceipts,
    ]);
    if (inventoryResult.error) throw inventoryResult.error;
    if (branchesResult.error) throw branchesResult.error;
    if (transferBranchesResult.error) throw transferBranchesResult.error;
    if (movementsResult.error) throw movementsResult.error;
    if (transfersResult.error) throw transfersResult.error;
    if (pendingReceiptsResult.error) throw pendingReceiptsResult.error;

    const transferIds = transfersResult.data.map((transfer) => transfer.id);
    const transferItemsResult = transferIds.length
      ? await supabase.from('branch_transfer_items').select('*').in('transfer_id', transferIds).limit(1500)
      : { data: [], error: null };
    if (transferItemsResult.error) throw transferItemsResult.error;
    const transferItemIds = transferItemsResult.data.map((item) => item.id);
    const transferUnitLinksResult = transferItemIds.length
      ? await supabase.from('branch_transfer_units').select('*').in('transfer_item_id', transferItemIds).limit(2000)
      : { data: [], error: null };
    if (transferUnitLinksResult.error) throw transferUnitLinksResult.error;
    const transferredUnitIds = transferUnitLinksResult.data.map((unit) => unit.unit_id);
    const transferUnitsResult = transferredUnitIds.length
      ? await supabase.from('ebike_units').select('id, serial_number, motor_number').in('id', transferredUnitIds).limit(2000)
      : { data: [], error: null };
    if (transferUnitsResult.error) throw transferUnitsResult.error;
    const transferUnitById = new Map(transferUnitsResult.data.map((unit) => [unit.id, unit]));

    return {
      data: {
        inventory: inventoryResult.data,
        branches: branchesResult.data,
        transferBranches: transferBranchesResult.data,
        ebikeUnits: unitsResult,
        inventoryMovements: movementsResult.data,
        transfers: transfersResult.data,
        pendingTransferReceiptCount: pendingReceiptsResult.count ?? 0,
        transferItems: transferItemsResult.data,
        transferUnits: transferUnitLinksResult.data.map((link) => ({
          transferItemId: link.transfer_item_id,
          ...(transferUnitById.get(link.unit_id) ?? { serial_number: null, motor_number: null }),
        })),
      },
      error: null,
    };
  } catch (error) {
    console.error('Could not load commerce management data.', error);
    return { data: null, error: 'Stock data could not be loaded.' };
  }
}

export async function getDeliveryZoneManagementData(supabase: SupabaseClient) {
  try {
    const { data, error } = await supabase
      .from('delivery_zones')
      .select('*')
      .order('name')
      .limit(200);
    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Could not load delivery zones.', error);
    return { data: null, error: 'Delivery zones could not be loaded.' };
  }
}

export async function getBranchManagementData(supabase: SupabaseClient) {
  try {
    const { data, error } = await supabase
      .from('branches')
      .select('*')
      .order('name')
      .limit(200);
    if (error) throw error;
    return { data, error: null };
  } catch (error) {
    console.error('Could not load branches.', error);
    return { data: null, error: 'Branches could not be loaded.' };
  }
}

