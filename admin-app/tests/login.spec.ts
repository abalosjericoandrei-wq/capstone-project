import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { e2eCredentials, logIn } from "./e2e-login";

test("invalid login displays an error", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "Email" }).fill("wrong@example.com");
  await page.getByRole("textbox", { name: "Password" }).fill(randomUUID());
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: "Invalid email or password." }),
  ).toBeVisible();
});

test('the staff shortcut ignores typing and preserves an admin return URL', async ({ page }) => {
  await page.goto('/admin/products?tab=stocks');
  await expect(page).toHaveURL((url) =>
    url.pathname === '/login' && url.searchParams.get('redirect') === '/admin/products?tab=stocks');
  await expect(page.locator('a[href="/secret/login"]')).toHaveCount(0);
  const email = page.getByRole('textbox', { name: 'Email' });
  await email.focus();
  await page.keyboard.press('Control+Shift+Y');
  await expect(page).toHaveURL((url) => url.pathname === '/login');
  await email.blur();
  await page.keyboard.press('Control+Shift+Y');
  await expect(page).toHaveURL((url) =>
    url.pathname === '/secret/login' && url.searchParams.get('redirect') === '/admin/products?tab=stocks');
  await expect(page.getByRole('heading', { name: 'Admin & Staff Portal' })).toBeVisible();
});

test('five quick taps on Customer Login reveal the staff portal', async ({ page }) => {
  await page.goto('/login');
  const heading = page.getByRole('heading', { name: 'Customer Login' });
  for (let tap = 0; tap < 5; tap++) await heading.click();
  await expect(page).toHaveURL((url) => url.pathname === '/secret/login');
});

for (const [role, path, message] of [
  ['ADMIN', '/login', 'Use the Admin & Staff Portal'],
  ['USER', '/secret/login', 'Authorized staff only'],
] as const) {
  test(`${role} credentials are rejected on ${path}`, async ({ page }) => {
    const credentials = e2eCredentials(role);
    test.skip(!credentials, 'Requires auth fixtures');
    await page.goto(path);
    await page.getByRole('textbox', { name: 'Email' }).fill(credentials!.email);
    await page.getByLabel('Password', { exact: true }).fill(credentials!.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('main').getByRole('alert')).toContainText(message);
    await expect(page).toHaveURL((url) => url.pathname === path);
    const protectedPage = role === 'ADMIN' ? '/admin/products' : '/orders';
    await page.goto(protectedPage);
    await expect(page).toHaveURL((url) =>
      url.pathname === '/login' &&
      url.searchParams.get('redirect') === protectedPage);
  });
}

test('customer logout redirects while Supabase revocation is stalled', async ({ page }) => {
  const credentials = e2eCredentials('USER');
  test.skip(!credentials, 'Requires a customer auth fixture');
  await logIn(page, credentials!);
  const logout = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith('/auth/v1/logout'));
  await page.route((url) => url.pathname.endsWith('/auth/v1/logout'), () => {
    // Leave this request pending until the page navigates away.
  });
  await page.getByRole('button', { name: 'Open user menu' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await logout;
  await expect(page).toHaveURL((url) => url.pathname === '/login', { timeout: 3000 });
  await page.goto('/orders');
  await expect(page).toHaveURL((url) => url.pathname === '/login' && url.searchParams.get('redirect') === '/orders');
});

test('staff land back on the staff login after signing out of admin', async ({ page }) => {
  const credentials = e2eCredentials('ADMIN');
  test.skip(!credentials, 'Requires a staff auth fixture');
  await logIn(page, credentials!, 'staff');
  await page.goto('/secret/login?redirect=%2Fadmin%2Fproducts');
  await expect(page).toHaveURL((url) => url.pathname === '/admin/products');
  await page.getByRole('button', { name: 'Open user menu' }).click();
  await page.getByRole('menuitem', { name: 'Log out' }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/secret/login');
});
