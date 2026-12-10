export const dashboardLinkClass = 'cursor-pointer transition-colors hover:bg-accent/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';

export function orderDashboardHref(reference: string) {
  return '/admin/orders?' + new URLSearchParams({ view: 'history', q: reference });
}

export function appointmentDashboardHref(isTechnician: boolean, reference?: string) {
  const path = isTechnician ? '/admin/my-tasks' : '/admin/appointments';
  return reference ? path + '?' + new URLSearchParams({ view: 'history', q: reference }) : path;
}

export function withDashboardBranch(href: string, branchId: string | null) {
  if (!branchId) return href;
  const [pathname, query] = href.split('?', 2);
  if (pathname === '/admin/profile') return href;
  const params = new URLSearchParams(query);
  params.set('branch', branchId);
  return pathname + '?' + params;
}
