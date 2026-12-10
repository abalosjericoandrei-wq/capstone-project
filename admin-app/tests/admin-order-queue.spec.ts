import { expect, test } from '@playwright/test';
import { e2eCredentials, logIn } from './e2e-login';

const admin = e2eCredentials('ADMIN');

test('order queue resolves legacy views and switches tabs while retaining filters', async ({ page }) => {
  test.skip(!admin, 'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD.');
  if (!admin) return;
  await logIn(page, admin, 'staff');

  await page.goto('/admin/orders?view=in_progress&q=NJET&startDate=2026-12-01&page=1');
  const views = page.getByRole('group', { name: 'Order views' });
  const pending = views.getByRole('button', { name: /^Pending\b/ });
  const all = views.getByRole('button', { name: /^All\b/ });
  await expect(views.getByRole('button')).toHaveText([
    /^Pending\b/, /^Confirmed\b/, /^For Pickup \/ Delivery\b/, /^Completed\b/, /^Cancelled\b/, /^All\b/,
  ]);
  await expect(pending).toHaveAttribute('aria-pressed', 'true');
  await expect(all).toHaveAccessibleName(/^All \d+$/);

  const navigations: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (request.method() === 'GET' && url.pathname === '/admin/orders' &&
        (request.isNavigationRequest() || request.headers().rsc === '1')) {
      navigations.push(url.pathname + url.search);
    }
  });
  await all.click();
  await expect(page).toHaveURL((url) => url.searchParams.get('view') === 'all' &&
    url.searchParams.get('q') === 'NJET' && url.searchParams.get('startDate') === '2026-12-01' &&
    !url.searchParams.has('page'));
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  expect(navigations).toEqual([]);

  await page.goto('/admin/orders?view=history');
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(all).toHaveAccessibleName(/^All \d+$/);
  const pagination = page.getByRole('navigation', { name: 'Orders pagination' });
  const next = pagination.getByRole('button', { name: 'Next' });
  await expect(pagination.getByRole('button', { name: 'Previous' })).toBeDisabled();
  if (await next.isEnabled()) {
    await next.click();
    await expect(page).toHaveURL((url) => url.searchParams.get('page') === '2' && url.searchParams.get('view') === 'history');
    await expect(pagination.getByText(/^Page 2 of /)).toBeVisible();
    await pagination.getByRole('button', { name: 'Previous' }).click();
    await expect(pagination.getByText(/^Page 1 of /)).toBeVisible();
  }

  await page.goto('/admin/orders?view=all&page=1');
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await expect(all).toHaveAccessibleName(/^All \d+$/);
  const search = page.getByRole('searchbox', { name: 'Search orders' });
  await search.fill('+639361367411');
  await search.press('Enter');
  await expect(page).toHaveURL((url) => url.searchParams.get('q') === '+639361367411' &&
    url.searchParams.get('view') === 'all' && !url.searchParams.has('page'));
  await expect(all).toHaveAttribute('aria-pressed', 'true');
  await search.fill('NJET-000012');
  await expect(page).toHaveURL((url) => url.searchParams.get('q') === 'NJET-000012' &&
    url.searchParams.get('view') === 'all' && !url.searchParams.has('page'));
});
