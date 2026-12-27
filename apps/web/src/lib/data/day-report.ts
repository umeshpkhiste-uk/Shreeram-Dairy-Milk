import {
  formatQuantityTotal,
  mergeDeliveryReport,
  unitLabel,
  type DeliveryReportRow,
  type DeliveryStatus,
} from '@shreeram/shared';

import { listCustomers } from './customers';
import { listDeliveriesForDate } from './deliveries';
import type { MilkTypeRow } from './milk-types';
import type { SupabaseServerClient } from './types';

export type DayReportRow = DeliveryReportRow & {
  status: DeliveryStatus | 'no_record';
  /** Who delivered, or who is meant to. */
  workerId: string | null;
};

/** Every product due on `date` to a customer whose deliveries have started, with what was recorded. */
export async function listDayReport(supabase: SupabaseServerClient, date: string): Promise<DayReportRow[]> {
  const [customers, deliveries] = await Promise.all([
    listCustomers(supabase, { status: 'active' }),
    listDeliveriesForDate(supabase, date),
  ]);
  return mergeDeliveryReport(customers, deliveries)
    .filter((row) => row.delivery || row.customer.delivery_start_date <= date)
    .map((row) => ({
      ...row,
      status: row.delivery?.status ?? 'no_record',
      workerId: row.delivery?.worker_id ?? row.customer.assigned_worker_id,
    }));
}

/** What to carry and what was delivered, for each product. */
export function quantityByProduct(rows: DayReportRow[], products: MilkTypeRow[]) {
  return products.flatMap((product) => {
    const own = rows.filter((row) => row.milkTypeId === product.id);
    if (own.length === 0) return [];
    const total = (quantities: number[]) => {
      const quantity = quantities.reduce((sum, q) => sum + q, 0);
      // formatQuantityTotal says "0.00 L" for nothing, whatever the unit.
      return quantity === 0 ? `0 ${unitLabel(product.unit)}` : formatQuantityTotal([{ quantity, unit: product.unit }]);
    };
    return [
      {
        id: product.id,
        name: product.name,
        // A customer who said not to deliver needs nothing carried.
        planned: total(own.filter((row) => row.status !== 'skipped').map((row) => row.quantity)),
        delivered: total(own.map((row) => row.delivery?.delivered_quantity_ml ?? 0)),
      },
    ];
  });
}

export const DAY_STATUSES = [
  { key: 'completed', label: 'Delivered', tone: 'success', bar: 'bg-success' },
  { key: 'partial', label: 'Partial', tone: 'warning', bar: 'bg-warning' },
  { key: 'missed', label: 'Missed', tone: 'danger', bar: 'bg-danger' },
  { key: 'skipped', label: 'Informed', tone: 'info', bar: 'bg-info' },
  { key: 'no_record', label: 'No record yet', tone: 'neutral', bar: 'bg-border' },
] as const;
