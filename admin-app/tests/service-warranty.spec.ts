import { expect, test } from '@playwright/test';
import { e2eCredentials, logIn } from './e2e-login';

const bookingPath = '/appointments/new';
const customer = e2eCredentials('USER');
const admin = e2eCredentials('ADMIN');
const appointmentId = process.env.E2E_WARRANTY_APPOINTMENT_ID?.trim();
const appointmentReference = process.env.E2E_WARRANTY_APPOINTMENT_REFERENCE?.trim();
const standardReference = process.env.E2E_STANDARD_APPOINTMENT_REFERENCE?.trim();
const orderNumber = process.env.E2E_WARRANTY_ORDER_NUMBER?.trim();
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

test('signed-out shoppers must sign in to book a service appointment', async ({ page }) => {
  await page.goto(bookingPath);
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  expect(new URL(page.url()).searchParams.get('redirect')).toBe(bookingPath);
});

test('a customer can book a regular service without a warranty choice on mobile', async ({ page }) => {
  test.skip(!customer, 'Set E2E_USER_EMAIL and E2E_USER_PASSWORD.');
  if (!customer) return;
  await page.setViewportSize({ width: 375, height: 812 });
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await logIn(page, customer);
  await page.goto(bookingPath);
  await expect(page.getByRole('heading', { name: 'Book an e-bike service' })).toBeVisible();
  const serviceType = page.getByRole('combobox', { name: 'Service type', exact: true });
  await serviceType.click();
  await expect(page.getByRole('option', { name: 'Maintenance', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: /warranty|check if my issue is covered/i })).toHaveCount(0);
  await page.getByRole('option', { name: 'Repair', exact: true }).click();
  await expect(serviceType).toHaveText('Repair');
  await expect(page.getByRole('textbox', { name: 'Product / E-bike name' })).toBeEditable();
  await expect(page.getByRole('textbox', { name: 'Serial number (optional)' })).toBeEditable();
  await expect(page.getByText('Warranty rules and fees', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Send appointment request' })).toBeVisible();
  expect(pageErrors).toEqual([]);
});

test('staff see an automatic warranty check and the relevant action', async ({ page }) => {
  test.skip(!admin || !standardReference, 'Set E2E_STANDARD_APPOINTMENT_REFERENCE to an eligible appointment without a warranty case.');
  if (!admin || !standardReference) return;
  await logIn(page, admin, 'staff');
  await page.goto('/admin/appointments?' + new URLSearchParams({ q: standardReference }));
  await page.getByRole('button', { name: 'View details for ' + standardReference }).click();
  const appointment = page.getByRole('dialog', { name: standardReference });
  await expect(appointment.getByRole('heading', { name: 'Warranty Status' })).toBeVisible();
  await expect(appointment.getByRole('button', { name: /^(Record decision|Edit decision|Verify purchased bike|Link different serial)$/ }).first()).toBeVisible();
  await expect(appointment.getByRole('button', { name: 'Start warranty review' })).toHaveCount(0);
});

test('a customer can view their saved assessment', async ({ page }) => {
  test.skip(!customer || !appointmentId || !uuid.test(appointmentId),
    'Set E2E_WARRANTY_APPOINTMENT_ID to an existing assessment owned by the E2E customer.');
  if (!customer || !appointmentId) return;
  await logIn(page, customer);
  await page.goto('/appointments/' + appointmentId);
  await expect(page.getByRole('heading', { name: 'Warranty assessment' })).toBeVisible();
  await expect(page.getByText('Request submitted', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Record decision' })).toHaveCount(0);
  await page.goto('/appointments/submitted?' + new URLSearchParams({ appointmentId }));
  await expect(page.getByRole('heading', { name: 'Appointment request submitted' })).toBeVisible();
});

test('staff can open the assessment from the appointment queue', async ({ page }) => {
  test.skip(!admin || !appointmentReference, 'Set E2E_WARRANTY_APPOINTMENT_REFERENCE to an existing assessment reference.');
  if (!admin || !appointmentReference) return;
  await logIn(page, admin, 'staff');
  await page.goto('/admin/appointments?' + new URLSearchParams({ q: appointmentReference }));
  const appointment = page.locator('tbody > tr').filter({ hasText: appointmentReference });
  await expect(appointment.getByText('Warranty assessment', { exact: true })).toBeVisible();
  await appointment.getByRole('button', { name: /^View details/ }).click();
  await expect(page.getByRole('heading', { name: 'Warranty assessment' })).toBeVisible();
});

test('staff can open the warranty handover panel for a completed e-bike order', async ({ page }) => {
  test.skip(!admin || !orderNumber, 'Set E2E_WARRANTY_ORDER_NUMBER to a completed serialized e-bike order.');
  if (!admin || !orderNumber) return;
  await logIn(page, admin, 'staff');
  await page.goto('/admin/orders?' + new URLSearchParams({ view: 'all', q: orderNumber }));
  await page.getByRole('button', { name: `View details for ${orderNumber}`, exact: true }).click();
  const order = page.getByRole('dialog', { name: orderNumber, exact: true });
  await order.getByRole('button', { name: 'Warranty handovers', exact: true }).click();
  await expect(order.getByRole('button', { name: 'Hide warranty handovers' })).toBeVisible();
  await expect(order.getByRole('combobox', { name: 'Purchased bike' })
    .or(order.getByText(/\d wheels \/ /)).first()).toBeVisible();
  await expect(order.getByText(/Could not load handovers|No serialized bikes/)).toHaveCount(0);
});

test('appointment cancellation dialog has its own form', async ({ page }) => {
  test.skip(!admin, 'Requires an admin fixture.');
  await logIn(page, admin!, 'staff');
  const hydrationErrors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /form.*(descendant|nested).*form/i.test(message.text())) {
      hydrationErrors.push(message.text());
    }
  });
  await page.goto('/admin/appointments');
  await page.getByRole('group', { name: 'Appointment status' })
    .getByRole('button', { name: /^(Pending|Confirmed) [1-9]/ }).first().click();
  const booking = page.locator('tbody > tr').filter({ hasNotText: 'Cancellation requested' }).first();
  await expect(booking).toBeVisible();
  await booking.getByRole('button', { name: /^View details/ }).click();
  await page.getByRole('button', { name: 'Decline / Cancel' }).click();
  const reason = page.getByRole('textbox', { name: 'Cancellation reason' });
  await expect(reason).toBeVisible();
  await expect(page.locator('form form')).toHaveCount(0);
  await page.getByRole('button', { name: 'Go back' }).click();
  await expect(reason).toHaveCount(0);
  await page.getByRole('button', { name: 'Decline / Cancel' }).click();
  await reason.fill('Test cancellation reason');
  await expect(page.getByRole('button', { name: 'Confirm cancellation' })).toBeEnabled();
  expect(hydrationErrors).toEqual([]);
});
