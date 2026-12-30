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
 * Each live customer once, by what happens on `date`: `getting` something, `off` (not to
 * deliver, or the day off of alternate days), or `starting` later. The three add up to `live`.
 */
export function liveCustomerCounts(
  customers: Pick<CustomerRow, 'id' | 'status' | 'delivery_start_date'>[],
  report: { customer: Pick<CustomerRow, 'id'>; status: string }[],
  date: string,
) {
  const due = new Set(report.filter((r) => r.status !== 'skipped').map((r) => r.customer.id));
  const live = customers.filter((c) => c.status === 'active');
  const getting = live.filter((c) => due.has(c.id)).length;
  const starting = live.filter((c) => !due.has(c.id) && c.delivery_start_date > date).length;
  return { live: live.length, getting, off: live.length - getting - starting, starting };
}
