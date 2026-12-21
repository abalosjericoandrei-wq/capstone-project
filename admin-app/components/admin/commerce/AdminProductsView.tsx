'use client';

import { AdminPageHeader } from '@/components/admin/AdminPageHeader';
import { useVerifiedAdminProfile } from '@/components/providers/AdminProvider';
import { hasPermission, PERMISSIONS } from '@/lib/permissions';
import { ProductsContent } from '@/components/admin/commerce/ProductsContent';

export function AdminProductsView() {
  const profile = useVerifiedAdminProfile();
  if (!profile) return null;
  if (!hasPermission(profile, PERMISSIONS.productsRead)) {
    return <p role="alert" className="text-sm text-muted-foreground">You do not have permission to view Products &amp; stock.</p>;
  }
  return (
    <div className="relative space-y-4">
      <header className="lg:pr-56">
        <AdminPageHeader eyebrow="Sales & Inventory" title="Products & stock" subtitle="Manage product categories and subcategories, images, variants, serial-tracked e-bikes, batch stock, transfers, and movement logs." />
      </header>
      <ProductsContent />
    </div>
  );
}
