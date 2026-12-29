'use client';

import { useState } from 'react';

import { shiftDate } from '@shreeram/shared';

import { CustomerSearch, matchesSearch } from '@/components/customer-search';
import { Card, EmptyState, LoadingState, Title } from '@/components/ui';
import { customerDays } from '@/lib/customer-days';
import { listCachedCustomers, listCountedDays } from '@/lib/db/cache-repo';
import { listLocalDeliveriesSince } from '@/lib/db/deliveries-repo';
import { useLive } from '@/lib/db/use-live';
import { HISTORY_DAYS, summarizeHistory } from '@/lib/history-summary';
import { useToday, useTodayCounts } from '@/lib/use-today';

/** Customer-wise entry point — tapping a card opens that customer's numbers-only summary. */
export default function DeliveryHistoryPage() {
  const today = useToday();
  const todayCounts = useTodayCounts();
  const [search, setSearch] = useState('');
  const summaries = useLive(async () => {
    if (today === null) return undefined;
    const from = shiftDate(today, 1 - HISTORY_DAYS);
    const customers = await listCachedCustomers();
    const deliveries = Map.groupBy(await listLocalDeliveriesSince(from), (d) => d.customer_id);
    const countedDays = Map.groupBy(await listCountedDays(), (row) => row.customer_id);
    return customers
      .map((customer) => ({
        customer,
        ...summarizeHistory(
          customerDays(
            customer,
            deliveries.get(customer.id) ?? [],
            countedDays.get(customer.id) ?? [],
            today,
            todayCounts,
          ),
          from,
          today,
        ),
      }))
      .filter((s) => s.delivered + s.missed + s.skipped > 0);
  }, [today, todayCounts]);

  if (!summaries) return <LoadingState label="Loading history…" />;
  const shown = summaries.filter(({ customer }) => matchesSearch(customer, search));

  return (
    <>
      <div>
        <Title>Delivery History</Title>
        <p className="mt-1 text-sm text-text-secondary">
          Last {HISTORY_DAYS} days. A day counts as delivered from 9 AM.
        </p>
      </div>
      {summaries.length === 0 ? (
        <EmptyState
          title="No deliveries yet"
          description="Delivered days appear here, grouped by customer."
        />
      ) : (
        <>
          <CustomerSearch value={search} onChange={setSearch} />
          {shown.length === 0 ? <EmptyState title="No customer matches" /> : null}
          {shown.map(({ customer, delivered, missed, skipped }) => (
            <a key={customer.id} href={`/history/customer?id=${customer.id}`}>
              <Card className="flex flex-col gap-1">
                <span className="text-lg font-semibold">{customer.full_name}</span>
                <span className="text-text-secondary">{customer.address}</span>
                <span className="text-sm text-text-secondary">
                  {delivered} delivered · {missed} missed · {skipped} not to deliver
                </span>
              </Card>
            </a>
          ))}
        </>
      )}
    </>
  );
}
