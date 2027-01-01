import type { AlternateDays, Database } from '../../types/database';
import { dayProducts } from '../products';


export type CustomerRow = Database['public']['Tables']['customers']['Row'];
export type DeliveryRow = Database['public']['Tables']['deliveries']['Row'];
export type WorkerSummary = {
  id: string;
  fullName: string;
  phone: string | null;
  isActive: boolean;
  route: { id: string; name: string } | null;
};

export type DeliveryReportRow = {
  customer: CustomerRow;
  milkTypeId: string;
  /** Scheduled ml or grams. */
  quantity: number;
  delivery: DeliveryRow | null;
};

/**
 * One row per customer and product due on `date`, left-joined with that date's deliveries, so a
 * product with no delivery row still appears.
 */
export function mergeDeliveryReport(
  customers: (CustomerRow & { alternate_days?: AlternateDays[] })[],
  deliveries: DeliveryRow[],
  date: string,
): DeliveryReportRow[] {
  return customers.flatMap((customer) =>
    dayProducts(
      customer,
      deliveries.filter((d) => d.customer_id === customer.id),
      date,
    ).map((product) => ({ customer, ...product })),
  );
}

/**
 * The ids of each live customer once, by what happens on `date`: `getting` something, `off` (not
 * to deliver, or the day off of alternate days), or `starting` later. The three add up to `live`.
 * `double` are those of `getting` with two or more products, each its own delivery.
 */
export function liveCustomerGroups(
  customers: Pick<CustomerRow, 'id' | 'status' | 'delivery_start_date'>[],
  report: { customer: Pick<CustomerRow, 'id'>; status: string }[],
  date: string,
) {
  const due = new Map<string, number>();
  for (const { customer, status } of report) {
    if (status !== 'skipped') due.set(customer.id, (due.get(customer.id) ?? 0) + 1);
  }
  const live = customers.filter((c) => c.status === 'active');
  const ids = (group: typeof live) => group.map((c) => c.id);
  const rest = live.filter((c) => !due.has(c.id));
  return {
    live: ids(live),
    getting: ids(live.filter((c) => due.has(c.id))),
    double: ids(live.filter((c) => (due.get(c.id) ?? 0) > 1)),
    off: ids(rest.filter((c) => c.delivery_start_date <= date)),
    starting: ids(rest.filter((c) => c.delivery_start_date > date)),
  };
}
