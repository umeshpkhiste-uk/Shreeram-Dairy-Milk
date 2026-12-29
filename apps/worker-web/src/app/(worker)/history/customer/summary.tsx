'use client';

import { useSearchParams } from 'next/navigation';

import { formatQuantityTotal, shiftDate } from '@shreeram/shared';

import { BackLink, Card, EmptyState, LoadingState, Row, Stat, Title } from '@/components/ui';
import { customerDays } from '@/lib/customer-days';
import { getCachedCustomer, getCachedMilkTypes, listCountedDays } from '@/lib/db/cache-repo';
import { listLocalDeliveriesForCustomerInRange } from '@/lib/db/deliveries-repo';
import { useLive } from '@/lib/db/use-live';
import { HISTORY_DAYS, summarizeHistory } from '@/lib/history-summary';
import { useToday, useTodayCounts } from '@/lib/use-today';

/** Numbers-only summary for one customer — counts and total quantity, no per-day rows. */
export function CustomerDeliverySummary() {
  const customerId = useSearchParams().get('id') ?? '';
  const today = useToday();
  const todayCounts = useTodayCounts();
  const data = useLive(
    async () =>
      today === null
        ? undefined
        : {
            customer: await getCachedCustomer(customerId),
            milkTypes: await getCachedMilkTypes(),
            countedDays: await listCountedDays(customerId),
            deliveries: await listLocalDeliveriesForCustomerInRange(
              customerId,
              shiftDate(today, 1 - HISTORY_DAYS),
              today,
            ),
          },
    [customerId, today],
  );

  if (!data || !today) return <LoadingState label="Loading summary…" />;
  if (!data.customer) {
    return (
      <EmptyState
        title="Customer not found"
        description="This customer may no longer be assigned to you."
      />
    );
  }

  const summary = summarizeHistory(
    customerDays(data.customer, data.deliveries, data.countedDays, today, todayCounts),
    shiftDate(today, 1 - HISTORY_DAYS),
    today,
  );
  return (
    <>
      <BackLink href="/history">Delivery History</BackLink>
      <div>
        <Title>{data.customer.full_name}</Title>
        <p className="mt-1 text-text-secondary">{data.customer.address}</p>
      </div>
      {summary.delivered + summary.missed + summary.skipped === 0 ? (
        <EmptyState title="No deliveries yet" description={`No deliveries in the last ${HISTORY_DAYS} days.`} />
      ) : (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">Last {HISTORY_DAYS} days</h2>
          <dl className="grid grid-cols-3 gap-2">
            <Stat label="Days delivered" value={summary.delivered} />
            <Stat label="Missed" value={summary.missed} />
            <Stat label="Not to deliver" value={summary.skipped} />
          </dl>
          <Row
            label="Total quantity"
            value={formatQuantityTotal(
              summary.quantities.map(({ milkTypeId, quantity }) => ({
                quantity,
                unit: data.milkTypes[milkTypeId]?.unit,
              })),
            )}
          />
        </Card>
      )}
    </>
  );
}
