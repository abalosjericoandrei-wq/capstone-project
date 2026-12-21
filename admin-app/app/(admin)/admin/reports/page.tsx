import { AdminReportsView } from '@/components/admin/reports/AdminReportsView';
import { requirePermission } from '@/data/auth/guards';
import { createPublicClient } from '@/data/supabase/public';
import "./sales-report-print.css";
import { PERMISSIONS } from '@/lib/permissions';

export const metadata = { title: 'Sales report' };

export default async function Page() {
  await requirePermission(PERMISSIONS.ordersRead, '/admin/reports');
  const client = createPublicClient();
  const { data } = await client.from('business_settings').select('logo_path').eq('id', 1).maybeSingle();
  const logoUrl = data?.logo_path
    ? client.storage.from('njet-storefront-branding').getPublicUrl(data.logo_path).data.publicUrl
    : null;
  return <AdminReportsView logoUrl={logoUrl} />;
}
