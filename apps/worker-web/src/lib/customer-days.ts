import { dayProducts, type DeliveryStatus } from '@shreeram/shared';

import type { CachedCustomer, CountedDays, LocalDelivery } from '@/lib/db/db';

type Customer = Pick<
  CachedCustomer,
  'milk_type_id' | 'default_daily_quantity_ml' | 'extra_products' | 'alternate_days' | 'delivery_start_date'
>;
type Delivery = Pick<
  LocalDelivery,
  'delivery_date' | 'milk_type_id' | 'scheduled_quantity_ml' | 'delivered_quantity_ml' | 'status'
>;

export type DayProduct<D = LocalDelivery> = {
  milkTypeId: string;
  /** Scheduled ml or grams. */
  quantity: number;
  delivery: D | null;
  /** null while nothing is recorded and the day does not count yet. */
  status: DeliveryStatus | null;
};

/**
 * What is due today or on a coming day. `counts` is true once the day counts as
 * delivered (9 AM), as on the bill. "Not to deliver" covers the whole day, also a
 * product added since.
 */
export function dueProducts<D extends Delivery>(
  customer: Customer,
  deliveries: D[],
  date: string,
  counts: boolean,
): DayProduct<D>[] {
  const onlyRecorded =
    (customer.delivery_start_date ?? '') > date || deliveries.some((d) => d.status === 'skipped');
  return dayProducts(customer, deliveries, date)
    .filter((p) => p.delivery !== null || !onlyRecorded)
    .map((p) => ({ ...p, status: p.delivery?.status ?? (counts ? 'completed' : null) }));
}

/** Each day up to today: what was recorded, and what counts as delivered without a record. */
export function customerDays<D extends Delivery>(
  customer: Customer,
  deliveries: D[],
  countedDays: CountedDays[],
  today: string,
  todayCounts: boolean,
): Map<string, DayProduct<D>[]> {
  const days = new Map<string, DayProduct<D>[]>();
  const add = (date: string, product: DayProduct<D>) => days.set(date, [...(days.get(date) ?? []), product]);

  for (const d of deliveries) {
    // Today is worked out below, with what is still due.
    if (d.delivery_date === today) continue;
    add(d.delivery_date, {
      milkTypeId: d.milk_type_id,
      quantity: d.scheduled_quantity_ml,
      delivery: d,
      status: d.status,
    });
  }
  for (const { milk_type_id, quantity_ml, days: dates } of countedDays) {
    for (const date of dates) {
      // A record still waiting on the phone is newer than what the server counted.
      const recorded = days.get(date)?.some((p) => p.milkTypeId === milk_type_id || p.status === 'skipped');
      if (date >= today || recorded) continue;
      add(date, { milkTypeId: milk_type_id, quantity: quantity_ml, delivery: null, status: 'completed' });
    }
  }
  const due = dueProducts(customer, deliveries.filter((d) => d.delivery_date === today), today, todayCounts);
  if (due.length > 0) days.set(today, due);
  return days;
}
