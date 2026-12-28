import {
  deliveredThrough,
  formatQuantityTotal,
  mergeDeliveryReport,
  unitLabel,
  type CustomerRow,
  type DeliveryStatus,
} from '@shreeram/shared';

import { listCustomers } from './customers';
import {
  listAlternateDays,
  listDeliveredProducts,
  listDeliveriesForDate,
  type DeliveredProduct,
  type DeliveryRow,
} from './deliveries';
import type { MilkTypeRow } from './milk-types';
import type { SupabaseServerClient } from './types';

export type DayReportRow = {
  customer: CustomerRow;
  milkTypeId: string;
  /** Scheduled ml or grams. */
  quantity: number;
  deliveredQuantity: number;
  /** What the delivery is charged. */
  amountPaise: number;
  /** What a worker or the admin recorded; null for a day that counts by itself. */
  delivery: DeliveryRow | null;
  /** 'planned' until 9 AM of the day. */
  status: DeliveryStatus | 'planned';
  /** Who delivered, or who is meant to. */
  workerId: string | null;
};

/** Every product due on `date`: delivered unless recorded otherwise, or planned when the day has not counted yet. */
export async function listDayReport(supabase: SupabaseServerClient, date: string): Promise<DayReportRow[]> {
  const [customers, deliveries, delivered, alternateDays] = await Promise.all([
    listCustomers(supabase),
    listDeliveriesForDate(supabase, date),
    listDeliveredProducts(supabase, date, date),
    listAlternateDays(supabase),
  ]);
  const customerById = new Map(customers.map((c) => [c.id, c]));
  const chargeByDelivery = new Map(delivered.map((d) => [d.delivery_id, d]));

  const due =
    date > deliveredThrough()
      ? mergeDeliveryReport(
          customers
            .filter((c) => c.status === 'active' && c.delivery_start_date <= date)
            .map((c) => ({ ...c, alternate_days: alternateDays.filter((a) => a.customer_id === c.id) })),
          deliveries,
          date,
        ).map((row) => ({ ...row, amountPaise: 0 }))
      : [
          ...deliveries.map((d) => ({
            customerId: d.customer_id,
            milkTypeId: d.milk_type_id,
            quantity: d.scheduled_quantity_ml,
            delivery: d,
            amountPaise: 0,
          })),
          ...delivered
            .filter((d) => d.delivery_id === null)
            .map((d) => ({
              customerId: d.customer_id,
              milkTypeId: d.milk_type_id,
              quantity: d.quantity_ml,
              delivery: null,
              amountPaise: d.amount_paise,
            })),
        ].flatMap(({ customerId, ...row }) => {
          const customer = customerById.get(customerId);
          return customer ? [{ customer, ...row }] : [];
        });

  const status = date > deliveredThrough() ? 'planned' : 'completed';
  return due.map((row) => {
    const charge = row.delivery ? chargeByDelivery.get(row.delivery.id) : undefined;
    return {
      ...row,
      status: row.delivery?.status ?? status,
      deliveredQuantity: row.delivery
        ? (charge?.quantity_ml ?? row.delivery.delivered_quantity_ml)
        : status === 'completed'
          ? row.quantity
          : 0,
      amountPaise: charge?.amount_paise ?? row.amountPaise,
      workerId: row.delivery?.worker_id ?? row.customer.assigned_worker_id,
    };
  });
}

/** Each day's statuses for one customer: what was recorded, and delivered for what counts by itself. */
export function statusesByDay(deliveries: DeliveryRow[], delivered: DeliveredProduct[]) {
  const days = new Map<string, DeliveryStatus[]>();
  const add = (date: string, status: DeliveryStatus) => days.set(date, [...(days.get(date) ?? []), status]);
  for (const d of deliveries) add(d.delivery_date, d.status);
  for (const d of delivered) if (d.delivery_id === null) add(d.delivery_date, 'completed');
  return days;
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
        delivered: total(own.map((row) => row.deliveredQuantity)),
      },
    ];
  });
}

export const DAY_STATUSES = [
  { key: 'completed', label: 'Delivered', tone: 'success', bar: 'bg-success' },
  { key: 'partial', label: 'Partial', tone: 'warning', bar: 'bg-warning' },
  { key: 'missed', label: 'Missed', tone: 'danger', bar: 'bg-danger' },
  { key: 'skipped', label: 'Not to deliver', tone: 'info', bar: 'bg-info' },
  { key: 'planned', label: 'Planned', tone: 'neutral', bar: 'bg-border' },
] as const;
