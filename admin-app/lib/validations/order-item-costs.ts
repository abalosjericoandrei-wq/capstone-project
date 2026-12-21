import { z } from 'zod';

const maxUnitCostMinor = 2_147_483_647;

export function parseOrderUnitCost(value: string) {
  const input = value.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(input)) return null;
  const [pesos, cents = ''] = input.split('.');
  const minor = Number(pesos) * 100 + Number(cents.padEnd(2, '0'));
  return minor <= maxUnitCostMinor ? minor : null;
}

export const orderItemCostRowsSchema = z.array(z.object({
  id: z.string().uuid(),
  product_name: z.string(),
  sku: z.string(),
  quantity: z.number().int().positive(),
  unit_price_minor: z.number().int().nonnegative(),
  unit_cost_minor: z.number().int().nonnegative().nullable(),
  cost_total_minor: z.number().int().nonnegative().nullable(),
}));

export const saveOrderItemCostsSchema = z.object({
  orderId: z.string().uuid(),
  confirmZero: z.boolean(),
  items: z.array(z.object({
    item_id: z.string().uuid(),
    unit_cost_minor: z.number().int().min(0).max(maxUnitCostMinor),
  })).min(1),
}).refine(({ items, confirmZero }) => confirmZero || items.every(({ unit_cost_minor }) => unit_cost_minor > 0));

export type OrderItemCost = z.infer<typeof orderItemCostRowsSchema>[number];

export function hasMissingOrderItemCost(item: OrderItemCost) {
  return item.unit_cost_minor === null && item.cost_total_minor === null;
}
