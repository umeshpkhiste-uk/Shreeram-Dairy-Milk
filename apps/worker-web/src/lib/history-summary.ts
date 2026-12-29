import { dayStatus } from '@shreeram/shared';

import type { DayProduct } from '@/lib/customer-days';

/** Today included. */
export const HISTORY_DAYS = 14;

/** Days by status, as the admin counts them, and the quantity delivered, from `from` to `to`. */
export function summarizeHistory(
  days: Map<string, DayProduct<{ delivered_quantity_ml: number }>[]>,
  from: string,
  to: string,
) {
  const summary = {
    delivered: 0,
    missed: 0,
    skipped: 0,
    quantities: [] as { milkTypeId: string; quantity: number }[],
  };
  for (const [date, products] of days) {
    if (date < from || date > to) continue;
    const status = dayStatus(products.flatMap((p) => p.status ?? []));
    if (status === 'completed' || status === 'partial') summary.delivered += 1;
    else if (status) summary[status] += 1;
    for (const p of products) {
      if (p.status === 'completed' || p.status === 'partial') {
        summary.quantities.push({
          milkTypeId: p.milkTypeId,
          quantity: p.delivery?.delivered_quantity_ml ?? p.quantity,
        });
      }
    }
  }
  return summary;
}
