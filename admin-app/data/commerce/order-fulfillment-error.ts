import type { ActionResult } from '@/data/actions/auth';
import { commerceActionFailure } from '@/data/commerce/action-failure';

const fulfillmentRejections = new Set([
  'Only confirmed orders can be fulfilled.',
  'You are not allowed to manage this branch order.',
  'Choose a fulfillment step that matches the order method.',
  'This order already has a fulfillment step.',
  'Rider name and tracking reference must be 120 characters or fewer.',
  'Mark the order out for delivery before completing release.',
  'Confirm the physical handover before completing the sale.',
  'Enter a handover date between the order date and today.',
  'Provide a wheel count for every assigned E-bike.',
  'Check the sold unit, branch, variant, serial and motor number before release.',
  'Set the E-bike product subcategory to 2 Wheels, 3 Wheels or 4 Wheels before release.',
  'The handover date must match order completion.',
  'This order already has a completion timestamp. Review the order before release.',
  'Assigned E-bike units changed. Refresh the order and check the serials.',
  'An assigned E-bike already has different warranty handover details.',
]);

export function orderFulfillmentFailure(error: unknown, fallback: string): ActionResult {
  if (typeof error === 'object' && error && 'code' in error && error.code === 'P0001'
    && 'message' in error && typeof error.message === 'string' && fulfillmentRejections.has(error.message)) {
    return { success: false, error: error.message };
  }
  return commerceActionFailure(error, fallback);
}
