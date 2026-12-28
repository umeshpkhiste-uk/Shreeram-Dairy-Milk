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
