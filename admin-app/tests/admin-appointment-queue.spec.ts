import { expect, test } from '@playwright/test';
import { e2eCredentials, logIn } from './e2e-login';

const admin = e2eCredentials('ADMIN');

test('appointment pagination preserves filters and resets on status, search, and branch changes', async ({ page }) => {
  test.skip(!admin, 'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD.');
  if (!admin) return;
  await logIn(page, admin, 'staff');

  await page.goto('/admin/appointments?view=history&q=SVC&page=1');
  const statuses = page.getByRole('group', { name: 'Appointment status' });
  const all = statuses.getByRole('button', { name: /^All\b/ });
  const pending = statuses.getByRole('button', { name: /^Pending\b/ });
  await expect(all).toHaveAccessibleName(/^All\s*\d+$/);
  await pending.click();
  await expect(page).toHaveURL((url) => url.searchParams.get('status') === 'requested' &&
    url.searchParams.get('q') === 'SVC' && !url.searchParams.has('page'));
  await all.click();
  await expect(all).toHaveAttribute('aria-pressed', 'true');

  const pagination = page.getByRole('navigation', { name: 'Appointments pagination' });
  const next = pagination.getByRole('button', { name: 'Next' });
  const previous = pagination.getByRole('button', { name: 'Previous' });
  await expect(previous).toBeDisabled();
  if (await next.isEnabled()) {
    await next.click();
    await expect(page).toHaveURL((url) => url.searchParams.get('page') === '2' && url.searchParams.get('q') === 'SVC');
    await expect(pagination.getByText(/^Page 2 of /)).toBeVisible();
    await previous.click();
    await expect(pagination.getByText(/^Page 1 of /)).toBeVisible();
  }

  await page.goto('/admin/appointments?view=history&page=1');
  await expect(all).toHaveAccessibleName(/^All\s*\d+$/);
  const search = page.getByRole('searchbox', { name: 'Search appointments' });
  await search.fill('SVC');
  await expect(page).toHaveURL((url) => url.searchParams.get('q') === 'SVC' && !url.searchParams.has('page'));

  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByRole('combobox', { name: 'Branch' }).click();
  const firstBranch = page.getByRole('option').filter({ hasNotText: 'All accessible branches' }).first();
  await firstBranch.click();
  await expect(page).toHaveURL((url) => Boolean(url.searchParams.get('branch')) &&
    url.searchParams.get('q') === 'SVC' && !url.searchParams.has('page'));
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page).toHaveURL((url) => !url.searchParams.has('branch') &&
    url.searchParams.get('q') === 'SVC' && !url.searchParams.has('page'));
});
