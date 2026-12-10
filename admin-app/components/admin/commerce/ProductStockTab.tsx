'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { BranchInventorySection } from '@/components/admin/commerce/BranchInventorySection';
import { BranchTransferManager } from '@/components/admin/commerce/BranchTransferManager';
import { InventoryMovementLog } from '@/components/admin/commerce/InventoryMovementLog';
import type { Database } from '@/types/database';

type Product = Database['public']['Tables']['products']['Row'];
type Variant = Database['public']['Tables']['product_variants']['Row'];
type Branch = Database['public']['Tables']['branches']['Row'];
type Inventory = Database['public']['Tables']['branch_inventory']['Row'];
type Unit = Database['public']['Tables']['ebike_units']['Row'];
type Movement = Database['public']['Tables']['inventory_movements']['Row'];
type Transfer = Database['public']['Tables']['branch_transfers']['Row'];
type TransferItem = Database['public']['Tables']['branch_transfer_items']['Row'];

const stockViews = [
  { id: 'inventory', label: 'Branch inventory' },
  { id: 'transfers', label: 'Branch transfers' },
  { id: 'movements', label: 'Inventory movements' },
] as const;

export function ProductStockTab({
  products,
  variants,
  branches,
  transferBranches,
  inventory,
  ebikeUnits,
  inventoryMovements,
  transfers,
  pendingTransferReceiptCount,
  transferItems,
  transferUnits,
  canManageProducts,
  isBranchScopedStaff,
  assignedBranchId,
}: {
  products: Product[];
  variants: Variant[];
  branches: Branch[];
  transferBranches: { id: string; name: string; active: boolean }[];
  inventory: Inventory[];
  ebikeUnits: Unit[];
  inventoryMovements: Movement[];
  transfers: Transfer[];
  pendingTransferReceiptCount: number;
  transferItems: TransferItem[];
  transferUnits: {
    transferItemId: string;
    serial_number: string | null;
    motor_number: string | null;
  }[];
  canManageProducts: boolean;
  isBranchScopedStaff: boolean;
  assignedBranchId: string | null;
}) {
  const activeVariants = variants.filter((variant) =>
    products.some((product) => product.id === variant.product_id)
  );
  const [view, setView] = useState<(typeof stockViews)[number]['id']>('inventory');
  const [transferRequest, setTransferRequest] = useState<{
    sourceBranchId: string;
    variantId: string;
  } | null>(null);

  if (isBranchScopedStaff && !assignedBranchId) {
    return (
      <p className="rounded-xl border bg-card p-5 text-sm text-muted-foreground" role="status">
        No branch is assigned to your account. Contact an administrator to access branch inventory.
      </p>
    );
  }

  const inventoryBranches = assignedBranchId
    ? branches.filter((branch) => branch.id === assignedBranchId)
    : branches;

  return (
    <div className="space-y-4">
      <div role="group" aria-label="Stocks views" className="flex flex-wrap gap-2">
        {stockViews.map(({ id, label }) => (
          <Button
            key={id}
            type="button"
            variant={view === id ? 'default' : 'outline'}
            aria-pressed={view === id}
            onClick={() => setView(id)}
          >
            {label}
            {id === 'transfers' && pendingTransferReceiptCount > 0 && (
              <>
                <span className="sr-only">, {pendingTransferReceiptCount} awaiting receipt</span>
                <span
                  aria-hidden="true"
                  className={`inline-flex min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${view === id ? 'bg-card text-card-foreground' : 'bg-primary text-primary-foreground'}`}
                >
                  {pendingTransferReceiptCount}
                </span>
              </>
            )}
          </Button>
        ))}
      </div>
      <div hidden={view !== 'inventory'}>
        <BranchInventorySection
          products={products}
          variants={variants}
          branches={inventoryBranches}
          transferBranches={transferBranches}
          assignedBranchId={assignedBranchId}
          inventory={inventory}
          units={ebikeUnits}
          canManageProducts={canManageProducts}
          onTransfer={(sourceBranchId, variantId) =>
            setTransferRequest({ sourceBranchId, variantId })
          }
        />
      </div>
      <BranchTransferManager
        hidden={view !== 'transfers'}
        branches={transferBranches}
        variants={activeVariants.map((variant) => ({
          id: variant.id,
          sku: variant.sku,
          name: variant.name,
          productType:
            products.find((product) => product.id === variant.product_id)
              ?.product_type ?? 'part',
        }))}
        inventory={inventory}
        units={ebikeUnits}
        transfers={transfers}
        transferItems={transferItems}
        transferUnits={transferUnits}
        canManage={canManageProducts}
        assignedBranchId={assignedBranchId}
        transferRequest={transferRequest}
        onCloseTransfer={() => setTransferRequest(null)}
      />
      <div hidden={view !== 'movements'}>
        <InventoryMovementLog
          movements={inventoryMovements}
          branches={branches}
          variants={variants}
        />
      </div>
    </div>
  );
}
