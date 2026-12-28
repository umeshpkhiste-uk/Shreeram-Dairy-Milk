import type { AlternateDays, DeliveryStatus, ExtraProduct } from '../types/database';

/** `extra_products` is missing on rows a phone cached before multiple products. */
type CustomerProductFields = {
  milk_type_id: string;
  default_daily_quantity_ml: number;
  extra_products?: ExtraProduct[];
  /** Only for a customer who takes an item every second day. */
  alternate_days?: AlternateDays[];
};

export type CustomerProduct = { milkTypeId: string; quantity: number };

/** Everything the customer takes daily, first product first. */
export function customerProducts(customer: CustomerProductFields): CustomerProduct[] {
  return [
    { milkTypeId: customer.milk_type_id, quantity: customer.default_daily_quantity_ml },
    ...(customer.extra_products ?? []).map((p) => ({
      milkTypeId: p.milk_type_id,
      quantity: p.quantity_ml,
    })),
  ];
}

/**
 * Whether an item on alternate days is due on `date`; null when it is delivered
 * daily then. Same rule as `_is_off_day` in the database.
 */
export function alternateDay(
  alternateDays: AlternateDays[] | undefined,
  milkTypeId: string,
  date: string,
): 'due' | 'off' | null {
  const plan = alternateDays?.find(
    (a) =>
      a.milk_type_id === milkTypeId &&
      a.first_day <= date &&
      (a.last_day === null || date <= a.last_day),
  );
  if (!plan) return null;
  return ((Date.parse(date) - Date.parse(plan.first_day)) / 86_400_000) % 2 === 0 ? 'due' : 'off';
}

/**
 * One customer's products for one day, each with its delivery or null. A
 * delivery of a product since taken off the customer stands in for one
 * unrecorded product, so swapping a product mid-day never asks for both. An item
 * on alternate days is left out on its off day, unless it was delivered anyway.
 */
export function dayProducts<D extends { milk_type_id: string; scheduled_quantity_ml: number }>(
  customer: CustomerProductFields,
  deliveries: D[],
  date: string,
): (CustomerProduct & { delivery: D | null })[] {
  const products = customerProducts(customer);
  const isOff = (milkTypeId: string) => alternateDay(customer.alternate_days, milkTypeId, date) === 'off';
  const removed = deliveries.filter(
    (d) => !products.some((p) => p.milkTypeId === d.milk_type_id),
  );
  let toReplace = removed.filter((d) => !isOff(d.milk_type_id)).length;
  return [
    ...removed.map((delivery) => ({
      milkTypeId: delivery.milk_type_id,
      quantity: delivery.scheduled_quantity_ml,
      delivery,
    })),
    ...products
      .map((p) => ({
        ...p,
        delivery: deliveries.find((d) => d.milk_type_id === p.milkTypeId) ?? null,
      }))
      .filter((p) => p.delivery !== null || (!isOff(p.milkTypeId) && toReplace-- <= 0)),
  ];
}

/** One status for a day's deliveries: partial when only some products were delivered. */
export function dayStatus(statuses: DeliveryStatus[]): DeliveryStatus | null {
  if (statuses.length === 0) return null;
  if (statuses.every((s) => s === statuses[0])) return statuses[0];
  return statuses.some((s) => s === 'completed' || s === 'partial') ? 'partial' : 'missed';
}
