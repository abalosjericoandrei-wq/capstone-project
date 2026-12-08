import { expect, test, type Page } from "@playwright/test";
import { e2eCredentials, logIn } from "./e2e-login";

const admin = e2eCredentials("ADMIN");
const customer = e2eCredentials("USER");

const adminRoutes = [
  { path: "/admin", heading: /^Welcome back,/ },
  { path: "/admin/products", heading: "Products & stock" },
  { path: "/admin/inventory", heading: "Inventory valuation" },
  { path: "/admin/orders", heading: "Orders" },
  { path: "/admin/orders/new", heading: "New walk-in sale" },
  { path: "/admin/reports", heading: "Sales report" },
  { path: "/admin/branches", heading: "Branches" },
  { path: "/admin/delivery-zones", heading: "Delivery zones" },
  { path: "/admin/appointments", heading: "Service appointments" },
  {
    path: "/admin/my-tasks",
    destination: "/admin/appointments",
    heading: "Service appointments",
  },
  { path: "/admin/chats", heading: "Chats" },
  { path: "/admin/notifications", heading: "Notifications" },
  { path: "/admin/crm", heading: "Customer CRM" },
  { path: "/admin/crm/follow-ups", heading: "Follow-ups" },
  { path: "/admin/customer-releases", heading: "Customer releases" },
  { path: "/admin/users", heading: "Users" },
  { path: "/admin/roles", heading: "Roles" },
  { path: "/admin/roles/new", heading: "New role" },
  { path: "/admin/audit-logs", heading: "Audit Logs" },
  { path: "/admin/profile", heading: "Profile" },
  { path: "/admin/settings", heading: "Settings" },
  { path: "/admin/help", heading: "Staff Guide" },
] as const;

const sweepTimeout = 180_000;

async function expectRendered(
  page: Page,
  path: string,
  heading?: string | RegExp,
  destination = path,
) {
  const response = await page.goto(path);
  expect(response, `${path} should return a navigation response`).not.toBeNull();
  expect(response!.status(), `${path} HTTP status`).toBeLessThan(400);
  await expect(page).toHaveURL((url) => url.pathname === destination && !url.search);
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { level: 1, name: heading, exact: true }).first())
    .toBeVisible();
  await expect(main.locator('[aria-busy="true"]:visible, [aria-label^="Loading "]:visible'))
    .toHaveCount(0, { timeout: 15_000 });
  await expect(main.getByRole("heading", { name: "Could not load this admin page" }))
    .toHaveCount(0);
}

test("full-access admin can render every static admin route in order", async ({ page }) => {
  test.skip(!admin, "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD.");
  if (!admin) return;
  test.setTimeout(sweepTimeout);

  await logIn(page, admin, 'staff');
  const pageErrors: string[] = [];
  let visiting = "/admin";
  page.on("pageerror", (error) => pageErrors.push(`${visiting}: ${error.message}`));
  const detailPages: { path: string; heading?: string }[] = [];

  for (const route of adminRoutes) {
    await test.step(route.path, async () => {
      visiting = route.path;
      const destination = "destination" in route ? route.destination : route.path;
      await expectRendered(page, route.path, route.heading, destination);
      expect(pageErrors, "Uncaught browser errors").toEqual([]);

      if (route.path === "/admin/help") {
        await expect(page.getByRole("link", { name: "Staff Guide" }).filter({ visible: true }))
          .toHaveAttribute("href", "/admin/help");
        const main = page.getByRole("main");
        await main.getByRole("searchbox", { name: "Search help guides" }).fill("serial motor number");
        await expect(main.getByText("Receive or transfer stock", { exact: true })).toBeVisible();
        await expect(main.getByText("Reply to a customer chat", { exact: true })).toHaveCount(0);
        expect(pageErrors, "Uncaught browser errors after filtering").toEqual([]);
      }

      if (route.path === "/admin/roles" || route.path === "/admin/audit-logs") {
        const main = page.getByRole("main");
        const links = main.locator(`a[href^="${route.path}/"]:not([href="/admin/roles/new"])`);
        const visible = links.filter({ visible: true }).first();
        if (await visible.isVisible()) {
          const path = await visible.getAttribute("href");
          if (path) {
            detailPages.push({ path, heading: route.path === "/admin/audit-logs" ? "Audit entry" : undefined });
          }
        }
      }
    });
  }

  for (const detail of detailPages) {
    await test.step(detail.path, async () => {
      visiting = detail.path;
      await expectRendered(page, detail.path, detail.heading);
      expect(pageErrors, "Uncaught browser errors").toEqual([]);
    });
  }
});

test("signed-out visitors are redirected from every static admin route", async ({ page }) => {
  test.setTimeout(sweepTimeout);

  for (const { path } of adminRoutes) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page).toHaveURL((url) => url.pathname === "/login" && url.searchParams.get("redirect") === path);
      await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
    });
  }
});

test("regular customers are denied every static admin route", async ({ page }) => {
  test.skip(!customer, "Set E2E_USER_EMAIL and E2E_USER_PASSWORD.");
  if (!customer) return;
  test.setTimeout(sweepTimeout);

  await logIn(page, customer);
  for (const { path } of adminRoutes) {
    await test.step(path, async () => {
      await page.goto(path);
      await expect(page).toHaveURL((url) =>
        url.pathname === "/" &&
        url.searchParams.get("error") === "insufficient_permissions"
      );
    });
  }
});

test("admin filters reuse the current route and keep controls visible", async ({ page }) => {
  test.skip(!admin, "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD.");
  if (!admin) return;
  test.setTimeout(90_000);
  await logIn(page, admin, 'staff');

  const routeRequests: string[] = [];
  const main = page.getByRole("main");
  let observedPath = "";
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (request.method() === "GET" && url.pathname === observedPath && (request.isNavigationRequest() || request.headers().rsc === "1")) {
      routeRequests.push(url.pathname + url.search);
    }
  });

  await page.goto("/admin");
  const branch = main.getByRole("combobox", { name: "Branch" });
  await expect(branch).toBeEnabled();
  await branch.click();
  const branchChoices = page.getByRole("option");
  if (await branchChoices.count() > 1) {
    observedPath = "/admin";
    await branchChoices.nth(1).click();
    await expect(page).toHaveURL((url) => Boolean(url.searchParams.get("branch")));
    await expect(main.getByRole("heading", { name: /^Welcome back,/ })).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL((url) => url.pathname === "/admin" && !url.search);
  } else {
    await page.keyboard.press("Escape");
  }

  observedPath = "";
  await page.goto("/admin/orders");
  const orderViews = main.getByRole("group", { name: "Order views" });
  await expect(orderViews.getByRole("button", { name: "History", exact: true })).toBeVisible();
  observedPath = "/admin/orders";
  await orderViews.getByRole("button", { name: "History", exact: true }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get("view") === "history");
  await expect(orderViews.getByRole("button", { name: "History", exact: true })).toHaveAttribute("aria-pressed", "true");

  observedPath = "";
  await page.goto("/admin/chats");
  await expect(main.getByRole("heading", { name: "Chats", exact: true })).toBeVisible();
  observedPath = "/admin/chats";
  for (const tab of ["Resolved", "All", "Open"]) {
    const button = main.getByRole("button", { name: new RegExp("^" + tab + "$", "i") });
    await button.click({ timeout: 10_000 });
    await expect(button).toHaveAttribute("aria-pressed", "true");
  }
  expect(routeRequests).toEqual([]);
});

test("admin realtime routes can remount during sidebar navigation", async ({ page }) => {
  test.skip(!admin, "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD.");
  if (!admin) return;
  test.setTimeout(90_000);
  const realtimeErrors: string[] = [];
  const recordError = (message: string) => {
    if (/cannot add.*postgres_changes.*after.*subscribe/i.test(message)) realtimeErrors.push(message);
  };
  page.on("pageerror", (error) => recordError(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") recordError(message.text());
  });
  await logIn(page, admin, 'staff');
  await page.goto("/admin");

  const sidebar = page.getByRole("complementary", { name: "Sidebar navigation" });
  for (const path of ["/admin/products", "/admin/orders", "/admin/products", "/admin/appointments", "/admin/chats", "/admin", "/admin/products"]) {
    const route = adminRoutes.find((entry) => entry.path === path);
    await sidebar.locator('a[href="' + path + '"]').click();
    await expect(page).toHaveURL((url) => url.pathname === path);
    await expect(page.getByRole("main").getByRole("heading", { level: 1, name: route?.heading, exact: true })).toBeVisible();
    await expect(page.getByRole("main").getByRole("heading", { name: "Could not load this admin page" })).toHaveCount(0);
  }
  expect(realtimeErrors).toEqual([]);
});

test("customer releases reuses the gallery on repeat sidebar navigation", async ({ page }) => {
  test.skip(!admin, "Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD.");
  if (!admin) return;
  await logIn(page, admin, 'staff');
  const main = page.getByRole("main");
  const releaseLink = page.getByRole("link", { name: "Customer releases", exact: true }).filter({ visible: true }).first();
  await releaseLink.click();
  await expect(main.getByRole("heading", { name: "Upload a release photo" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "Products & stock", exact: true }).filter({ visible: true }).first().click();
  await expect(main.getByRole("heading", { name: "Products & stock", exact: true })).toBeVisible();

  await page.evaluate(() => {
    const observer = new MutationObserver(() => {
      const statuses = document.querySelectorAll('[role="status"]');
      if (Array.from(statuses).some((status) => status.textContent === "Loading customer releases")) {
        document.documentElement.dataset.releaseSkeletonSeen = "true";
      }
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  await releaseLink.click();
  await expect(main.getByRole("heading", { name: "Upload a release photo" })).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-release-skeleton-seen", "true");
});

test("dashboard links open the existing admin workspaces and stock filter", async ({ page }) => {
  test.skip(!admin, "Requires a full-access admin fixture.");
  await logIn(page, admin!, 'staff');
  await page.goto('/admin');

  const main = page.getByRole('main');
  const metrics = main.getByRole('region', { name: 'Overview metrics' });
  await expect(metrics.getByRole('link', { name: /Orders today/ })).toHaveAttribute('href', '/admin/orders');
  await expect(metrics.getByRole('link', { name: /Open service jobs/ })).toHaveAttribute('href', '/admin/appointments');
  await expect(metrics.getByRole('link', { name: /Team members/ })).toHaveAttribute('href', '/admin/users');
  await expect(main.getByRole('link', { name: 'Weekly activity' })).toHaveAttribute('href', '/admin/reports');
  await expect(main.locator('a a')).toHaveCount(0);

  await metrics.getByRole('link', { name: /Out of stock/ }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/admin/products' && url.searchParams.get('filter') === 'out-of-stock');
  await expect(page.getByRole('tab', { name: 'Stocks', selected: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Stock status' })).toContainText('Out of stock');
});

test("dashboard preserves a selected branch in linked workspaces", async ({ page }) => {
  test.skip(!admin, "Requires a full-access admin fixture.");
  await logIn(page, admin!, 'staff');
  await page.goto('/admin');
  const main = page.getByRole('main');
  const branchPicker = main.getByRole('combobox', { name: 'Branch' });
  await branchPicker.click();
  const branch = page.getByRole('option').filter({ hasNotText: 'All branches' }).first();
  const branchName = await branch.innerText();
  await branch.click();
  await expect.poll(() => new URL(page.url()).searchParams.get('branch')).not.toBeNull();
  const branchId = new URL(page.url()).searchParams.get('branch');

  await expect(main.getByRole('link', { name: /Orders today/ })).toHaveAttribute('href', '/admin/orders?branch=' + branchId);
  await expect(main.getByRole('link', { name: /Open service jobs/ })).toHaveAttribute('href', '/admin/appointments?branch=' + branchId);
  await expect(main.getByRole('link', { name: /Team members/ })).toHaveAttribute('href', '/admin/users?branch=' + branchId);
  await expect(main.getByRole('link', { name: 'Weekly activity' })).toHaveAttribute('href', '/admin/reports?branch=' + branchId);
  await main.getByRole('region', { name: 'Overview metrics' }).getByRole('link', { name: /^Out of stock/ }).click();
  await expect(page).toHaveURL((url) =>
    url.pathname === '/admin/products' && url.searchParams.get('branch') === branchId &&
    url.searchParams.get('filter') === 'out-of-stock');
  await expect(main.getByRole('combobox', { name: 'Branch' })).toContainText(branchName);
  await expect(main.getByRole('combobox', { name: 'Stock status' })).toContainText('Out of stock');
});

test("branch closure and weekly hours controls live in Settings", async ({ page }) => {
  test.skip(!admin, "Requires an admin fixture.");
  await logIn(page, admin!, 'staff');
  await page.goto('/admin/appointments');
  const tabs = page.getByRole('tablist', { name: 'Service appointment workspace' });
  await expect(tabs.getByRole('tab')).toHaveText(['Appointments', 'Schedule', 'Create Appointment']);
  await expect(page.getByRole('heading', { name: 'Weekly Schedule Timetable' })).toHaveCount(0);
  await tabs.getByRole('tab', { name: 'Schedule', exact: true }).click();
  await expect(page).toHaveURL((url) => url.searchParams.get('tab') === 'schedule');
  await page.reload();
  await expect(tabs.getByRole('tab', { name: 'Schedule', exact: true, selected: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Weekly Schedule Timetable' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add closure', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Branch hours & closures', exact: true }).click();
  await expect(page).toHaveURL(/\/admin\/settings\/branch-schedule$/);
  await expect(page.getByRole('heading', { name: 'Manage branch closure times' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add closure', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Weekly hours', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Weekly hours' })).toBeVisible();
});
