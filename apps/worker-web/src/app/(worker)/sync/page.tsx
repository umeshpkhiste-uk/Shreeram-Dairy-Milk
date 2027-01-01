'use client';

import {
  formatDate,
  formatDateTime,
  formatQuantity,
  formatQuantityTotal,
  type StatusTone,
} from '@shreeram/shared';

import {
  Badge,
  Button,
  Card,
  DELIVERY_STATUS_LABEL,
  DELIVERY_STATUS_TONE,
  EmptyState,
  LoadingState,
  Row,
  Stat,
  Title,
} from '@/components/ui';
import { getCachedMilkTypes, listCachedCustomers } from '@/lib/db/cache-repo';
import type { OutboxStatus } from '@/lib/db/db';
import { listLocalDeliveriesForDate } from '@/lib/db/deliveries-repo';
import { listUnsentOutboxItems, retryFailedOutboxItem } from '@/lib/db/outbox-repo';
import { useLive } from '@/lib/db/use-live';
import { useIsOnline } from '@/lib/sync/connectivity';
import { runSync, syncNow, useSyncStatus } from '@/lib/sync/sync-engine';
import { summarizeRoute, todayRoute } from '@/lib/sync/today-summary';
import { useToday, useTodayCounts } from '@/lib/use-today';

const OUTBOX_STATUS_LABEL: Record<OutboxStatus, string> = {
  pending: 'Waiting to send',
  in_flight: 'Sending…',
  done: 'Sent',
  failed: 'Refused, needs review',
};
const OUTBOX_STATUS_TONE: Record<OutboxStatus, StatusTone> = {
  pending: 'neutral',
  in_flight: 'info',
  done: 'success',
  failed: 'danger',
};

export default function SyncStatusPage() {
  const status = useSyncStatus();
  const isOnline = useIsOnline();
  const today = useToday();
  const todayCounts = useTodayCounts();
  const data = useLive(
    async () =>
      today === null
        ? undefined
        : {
            items: await listUnsentOutboxItems(),
            customers: await listCachedCustomers(),
            deliveries: await listLocalDeliveriesForDate(today),
            milkTypes: await getCachedMilkTypes(),
          },
    [today],
  );

  if (!data || !today) return <LoadingState label="Loading sync status…" />;

  const route = todayRoute(data.customers, data.deliveries, today, todayCounts);
  const summary = summarizeRoute(route);
  const total = (quantities: Record<string, number>) =>
    formatQuantityTotal(
      Object.entries(quantities).map(([id, quantity]) => ({ quantity, unit: data.milkTypes[id]?.unit })),
    );

  async function handleRetry(eventId: string) {
    await retryFailedOutboxItem(eventId);
    await runSync();
  }

  return (
    <>
      <Title>Sync Status</Title>

      <Card className="flex flex-col gap-2">
        <Row label="Connection" value={isOnline ? 'Online' : 'Offline'} />
        <Row label="Waiting to send" value={status.pendingCount} />
        <Row label="Refused by the server" value={status.failedCount} />
        <Row
          label="Last synced"
          value={status.lastSyncedAt ? formatDateTime(status.lastSyncedAt) : 'Never'}
        />
        {status.lastError ? <Row label="Last error" value={status.lastError} /> : null}
        <div className="flex justify-end">
          <Button onClick={() => syncNow()} disabled={!isOnline || status.phase === 'syncing'}>
            {status.phase === 'syncing' ? 'Syncing…' : 'Sync now'}
          </Button>
        </div>
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Today&rsquo;s deliveries · {formatDate(today)}</h2>
        <dl className="grid grid-cols-3 gap-2">
          <Stat label="Customers" value={route.length} />
          <Stat label="Delivered" value={summary.completed} />
          <Stat label="Partial" value={summary.partial} />
          <Stat label="Missed" value={summary.missed} />
          <Stat label="Not to deliver" value={summary.skipped} />
          <Stat label="Not marked by you" value={summary.notRecorded} />
        </dl>
        <Row label="Quantity to carry" value={total(summary.toCarry)} />
        <Row label="Delivered quantity" value={total(summary.delivered)} />
        {Object.entries(summary.delivered).map(([id, quantity]) => (
          <Row key={id} label={data.milkTypes[id]?.name ?? 'Product'} value={total({ [id]: quantity })} />
        ))}
        <Row label="Marks sent to the server" value={summary.synced} />
        <Row label="Marks not sent yet" value={summary.waitingToSync} />
        {todayCounts ? (
          <p className="text-sm text-text-secondary">
            After 9 AM, customers you did not mark count as delivered.
          </p>
        ) : null}
      </Card>

      {route.length > 0 ? (
        <Card>
          <details>
            <summary className="flex min-h-12 items-center text-lg font-semibold">Customer-wise check ▾</summary>
            {route.flatMap(({ customer, products }) =>
              products.map(({ milkTypeId, quantity, delivery, status: productStatus }) => {
                const product = data.milkTypes[milkTypeId];
                return (
                  <div
                    key={`${customer.id}-${milkTypeId}`}
                    className="flex items-center justify-between gap-2 border-t border-border py-2"
                  >
                    <div>
                      <p>{customer.full_name}</p>
                      <p className="text-sm text-text-secondary">
                        {product?.name ?? 'Product'} ·{' '}
                        {delivery
                          ? `${formatQuantity(delivery.delivered_quantity_ml, product?.unit)} of ${formatQuantity(delivery.scheduled_quantity_ml, product?.unit)}` +
                            (delivery.sync_status === 'synced' ? ' · sent' : ' · not sent yet')
                          : `${formatQuantity(quantity, product?.unit)} · not marked by you`}
                      </p>
                    </div>
                    <Badge
                      label={productStatus ? DELIVERY_STATUS_LABEL[productStatus] : 'Not marked'}
                      tone={productStatus ? DELIVERY_STATUS_TONE[productStatus] : 'neutral'}
                    />
                  </div>
                );
              }),
            )}
          </details>
        </Card>
      ) : null}

      {data.items.length === 0 ? (
        <EmptyState
          title="Everything is sent"
          description="Deliveries you mark appear here until they reach the server."
        />
      ) : (
        data.items.map((item) => (
          <Card key={item.event_id} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium">
                {data.customers.find((c) => c.id === item.payload.customerId)?.full_name ??
                  'Customer no longer on your route'}
              </span>
              <Badge
                label={OUTBOX_STATUS_LABEL[item.status]}
                tone={OUTBOX_STATUS_TONE[item.status]}
              />
            </div>
            <p className="text-sm text-text-secondary">
              {item.event_type === 'created' ? 'New delivery' : 'Correction'} · marked{' '}
              {formatDateTime(item.created_at)}
            </p>
            {item.last_error ? <p className="text-sm text-danger">{item.last_error}</p> : null}
            {item.status === 'failed' ? (
              <div className="flex justify-end">
                <Button variant="info" onClick={() => handleRetry(item.event_id)}>
                  Retry
                </Button>
              </div>
            ) : null}
          </Card>
        ))
      )}
    </>
  );
}
