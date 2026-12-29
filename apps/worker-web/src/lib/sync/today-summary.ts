import type { DeliveryStatus } from '@shreeram/shared';

import { dueProducts } from '@/lib/customer-days';
import type { CachedCustomer, LocalDelivery } from '@/lib/db/db';

type SummaryCustomer = Pick<
  CachedCustomer,
  | 'id'
  | 'milk_type_id'
  | 'default_daily_quantity_ml'
  | 'extra_products'
  | 'alternate_days'
  | 'delivery_start_date'
>;
type SummaryDelivery = Pick<
  LocalDelivery,
  | 'customer_id'
  | 'delivery_date'
  | 'milk_type_id'
  | 'scheduled_quantity_ml'
  | 'delivered_quantity_ml'
  | 'status'
  | 'sync_status'
>;

/** The day's route: each customer with something due or recorded, in route order. */
export function todayRoute<C extends SummaryCustomer, D extends SummaryDelivery>(
  customers: C[],
  deliveries: D[],
  today: string,
  counts: boolean,
) {
  const byCustomer = Map.groupBy(deliveries, (d) => d.customer_id);
  return customers
    .map((customer) => ({
      customer,
      products: dueProducts(customer, byCustomer.get(customer.id) ?? [], today, counts),
    }))
    .filter(({ products }) => products.length > 0);
}

export type TodayDeliverySummary = Record<DeliveryStatus, number> & {
  /** Products, not customers, like the counts by status. */
  notRecorded: number;
  /** ml (or grams) per product type id: what to carry, without days not to deliver. */
  toCarry: Record<string, number>;
  delivered: Record<string, number>;
  synced: number;
  waitingToSync: number;
};

/**
 * Pure tally of the worker's day, so they can check the numbers before syncing.
 * From 9 AM a product nobody marked counts as delivered, as it does for the admin.
 */
export function summarizeRoute(route: ReturnType<typeof todayRoute>): TodayDeliverySummary {
  const summary: TodayDeliverySummary = {
    completed: 0,
    partial: 0,
    missed: 0,
    skipped: 0,
    notRecorded: 0,
    toCarry: {},
    delivered: {},
    synced: 0,
    waitingToSync: 0,
  };
  for (const { milkTypeId, quantity, delivery, status } of route.flatMap((r) => r.products)) {
    if (status) summary[status] += 1;
    if (!delivery) summary.notRecorded += 1;
    else if (delivery.sync_status === 'synced') summary.synced += 1;
    else summary.waitingToSync += 1;

    if (status !== 'skipped') summary.toCarry[milkTypeId] = (summary.toCarry[milkTypeId] ?? 0) + quantity;
    const delivered = delivery ? delivery.delivered_quantity_ml : status === 'completed' ? quantity : 0;
    if (delivered > 0) summary.delivered[milkTypeId] = (summary.delivered[milkTypeId] ?? 0) + delivered;
  }
  return summary;
}
