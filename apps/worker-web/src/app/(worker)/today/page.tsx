'use client';

import { useState } from 'react';

import { dayStatus, formatDateWithWeekday, formatQuantity, formatQuantityTotal } from '@shreeram/shared';

import { CustomerSearch, matchesSearch } from '@/components/customer-search';
import {
  Badge,
  Button,
  Card,
  DELIVERY_STATUS_LABEL,
  DELIVERY_STATUS_TONE,
  EmptyState,
  ErrorText,
  LoadingState,
  Row,
  Title,
} from '@/components/ui';
import { getCachedMilkTypes, listCachedCustomers } from '@/lib/db/cache-repo';
import { listLocalDeliveriesForDate } from '@/lib/db/deliveries-repo';
import { useLive } from '@/lib/db/use-live';
import { runSync, useSyncStatus } from '@/lib/sync/sync-engine';
import { summarizeRoute, todayRoute } from '@/lib/sync/today-summary';
import { useToday, useTodayCounts } from '@/lib/use-today';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'unmarked', label: 'Not marked' },
  { key: 'completed', label: 'Delivered' },
  { key: 'partial', label: 'Partial' },
  { key: 'missed', label: 'Missed' },
  { key: 'skipped', label: 'Not to deliver' },
] as const;

/** Selection only — a delivery is marked on the customer's calendar (today/customer). */
export default function TodayRoutePage() {
  const today = useToday();
  const todayCounts = useTodayCounts();
  const sync = useSyncStatus();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['key']>('all');
  const data = useLive(
    async () =>
      today === null
        ? undefined
        : {
            today,
            customers: await listCachedCustomers(),
            milkTypes: await getCachedMilkTypes(),
            deliveries: await listLocalDeliveriesForDate(today),
          },
    [today],
  );

  if (!data || (data.customers.length === 0 && sync.phase === 'syncing')) {
    return <LoadingState label="Loading today’s route…" />;
  }

  // Left out: a customer on alternate days on the days between, or one who starts later.
  const route = todayRoute(data.customers, data.deliveries, data.today, todayCounts);
  const { toCarry } = summarizeRoute(route);
  const rows = route.map(({ customer, products }) => ({
    customer,
    products,
    unmarked: products.some((p) => !p.delivery),
    status: products.every((p) => p.status) ? dayStatus(products.flatMap((p) => p.status ?? [])) : null,
  }));
  const inFilter = (row: (typeof rows)[number], key: typeof filter) =>
    key === 'all' || (key === 'unmarked' ? row.unmarked : row.status === key);
  const shown = rows.filter((row) => inFilter(row, filter) && matchesSearch(row.customer, search));

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div>
          <Title>Today&rsquo;s Route</Title>
          <p className="mt-1 text-sm text-text-secondary">{formatDateWithWeekday(data.today)}</p>
        </div>
        <Button
          variant="info"
          onClick={() => runSync()}
          disabled={sync.phase === 'syncing' || sync.phase === 'offline'}
        >
          {sync.phase === 'syncing' ? 'Refreshing…' : 'Refresh'}
        </Button>
      </div>
      {sync.lastError ? <ErrorText message={sync.lastError} /> : null}
      {data.customers.length === 0 ? (
        sync.lastSyncedAt ? (
          <EmptyState
            title="No customers assigned"
            description="Ask an admin to assign customers to your route."
          />
        ) : (
          <EmptyState
            title="Route not downloaded yet"
            description="Connect to the internet once to download your route."
          />
        )
      ) : route.length === 0 ? (
        <EmptyState title="No deliveries today" description="No customer on your route has a delivery due." />
      ) : (
        <>
          <Card className="flex flex-col gap-2">
            <h2 className="text-lg font-semibold">To carry today</h2>
            {Object.keys(toCarry).length === 0 ? (
              <p className="text-text-secondary">Nothing to carry.</p>
            ) : (
              Object.entries(toCarry).map(([id, quantity]) => (
                <Row
                  key={id}
                  label={data.milkTypes[id]?.name ?? 'Product'}
                  value={formatQuantityTotal([{ quantity, unit: data.milkTypes[id]?.unit }])}
                />
              ))
            )}
          </Card>

          <CustomerSearch value={search} onChange={setSearch} />
          <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
            {FILTERS.map(({ key, label }) => {
              const count = rows.filter((row) => inFilter(row, key)).length;
              if (count === 0 && key !== 'all' && key !== filter) return null;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={filter === key}
                  onClick={() => setFilter(key)}
                  className={`min-h-12 rounded-md border px-3 text-sm font-semibold ${
                    filter === key
                      ? 'border-primary bg-primary-muted text-primary'
                      : 'border-border bg-surface text-text-secondary'
                  }`}
                >
                  {label} <span className="tabular-nums">{count}</span>
                </button>
              );
            })}
          </div>
          {todayCounts ? (
            <p className="text-sm text-text-secondary">
              After 9 AM, customers you did not mark count as delivered. Mark anyone who did not get a delivery.
            </p>
          ) : null}

          {shown.length === 0 ? <EmptyState title="No customer matches" /> : null}
          {shown.map(({ customer, products, status, unmarked }) => (
            <a key={customer.id} href={`/today/customer?id=${customer.id}`}>
              <Card className="flex flex-col gap-1">
                <div className="flex items-start justify-between gap-2">
                  <span className="text-lg font-semibold">{customer.full_name}</span>
                  <Badge
                    label={status ? DELIVERY_STATUS_LABEL[status] : 'Not marked'}
                    tone={status ? DELIVERY_STATUS_TONE[status] : 'neutral'}
                  />
                </div>
                <span className="text-text-secondary">{customer.address}</span>
                {products.map(({ milkTypeId, quantity, delivery }) => (
                  <span key={milkTypeId} className="text-sm text-text-secondary">
                    {data.milkTypes[milkTypeId]?.name ?? 'Product'} ·{' '}
                    {formatQuantity(quantity, data.milkTypes[milkTypeId]?.unit)}
                    {products.length > 1 && delivery
                      ? ` · ${DELIVERY_STATUS_LABEL[delivery.status]}`
                      : ''}
                    {delivery?.status === 'skipped' && delivery.reason
                      ? ` · Note: ${delivery.reason}`
                      : ''}
                  </span>
                ))}
                {status && unmarked ? (
                  <span className="text-sm text-text-secondary">Not marked by you</span>
                ) : null}
              </Card>
            </a>
          ))}
        </>
      )}
    </>
  );
}
