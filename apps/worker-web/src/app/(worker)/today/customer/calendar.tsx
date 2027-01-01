'use client';

import { useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

import {
  alternateDay,
  customerProducts,
  dayStatus,
  type DeliveryStatus,
  firstOfMonth,
  formatBillingMonth,
  formatDate,
  formatDateWithWeekday,
  formatQuantity,
  lastOfMonth,
  shiftDate,
  shiftMonth,
  todayInBusinessTimezone,
} from '@shreeram/shared';

import {
  BackLink,
  Badge,
  Button,
  Card,
  DELIVERY_STATUS_LABEL,
  DELIVERY_STATUS_TONE,
  DIALOG_CLASS,
  EmptyState,
  ErrorText,
  LoadingState,
  Stat,
  Title,
  TONE_CLASSES,
} from '@/components/ui';
import { listCountedDays as fetchCountedDays, listDeliveriesForCustomerInRange } from '@/lib/api/deliveries';
import { customerDays, type DayProduct, dueProducts } from '@/lib/customer-days';
import { getCachedCustomer, getCachedMilkTypes, listCountedDays } from '@/lib/db/cache-repo';
import type { CountedDays } from '@/lib/db/db';
import {
  listLocalDeliveriesForCustomerInRange,
  recordDelivery,
  removeUndoneSkips,
} from '@/lib/db/deliveries-repo';
import { useLive } from '@/lib/db/use-live';
import { errorMessage } from '@/lib/error-message';
import { summarizeHistory } from '@/lib/history-summary';
import { buildMonthGrid } from '@/lib/month-grid';
import { useIsOnline } from '@/lib/sync/connectivity';
import { applyServerRows, runSync, useSyncStatus } from '@/lib/sync/sync-engine';
import { useToday, useTodayCounts } from '@/lib/use-today';

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function CustomerDeliveryCalendar() {
  const customerId = useSearchParams().get('id') ?? '';
  const today = useToday();

  if (!today) return <LoadingState label="Loading delivery history…" />;
  // Keyed so a new day starts from a clean selection.
  return <Calendar key={today} customerId={customerId} today={today} />;
}

function Calendar({ customerId, today }: { customerId: string; today: string }) {
  const isOnline = useIsOnline();
  const todayCounts = useTodayCounts();
  const { lastSyncedAt } = useSyncStatus();
  const [month, setMonth] = useState(() => firstOfMonth(today));
  const [selectedDate, setSelectedDate] = useState<string | null>(today);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const customer = useLive(() => getCachedCustomer(customerId), [customerId]);
  const milkTypes = useLive(getCachedMilkTypes, []);
  const entries = useLive(
    () => listLocalDeliveriesForCustomerInRange(customerId, month, lastOfMonth(month)),
    [customerId, month],
  );
  const storedDays = useLive(() => listCountedDays(customerId), [customerId]);
  // The phone keeps the last 14 days; the whole month comes with a connection.
  const [monthDays, setMonthDays] = useState<{ month: string; rows: CountedDays[] } | null>(null);

  // Local rows show immediately; the server's version of the month lands when it
  // lands, and again after every sync.
  useEffect(() => {
    if (!isOnline || !customerId) return;
    let cancelled = false;
    async function load() {
      const last = lastOfMonth(month);
      const yesterday = shiftDate(today, -1);
      const [rows, counted] = await Promise.all([
        listDeliveriesForCustomerInRange(customerId, month, last),
        month > yesterday ? [] : fetchCountedDays(month, last < yesterday ? last : yesterday, customerId),
      ]);
      await applyServerRows(rows);
      await removeUndoneSkips(
        await listLocalDeliveriesForCustomerInRange(customerId, month, last),
        rows.map((d) => d.id),
      );
      return counted;
    }
    load().then(
      (rows) => {
        if (cancelled) return;
        setMonthDays({ month, rows });
        setError(null);
      },
      (err) => {
        if (!cancelled) setError(errorMessage(err));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [customerId, month, isOnline, today, lastSyncedAt]);

  if (customer === undefined || entries === undefined || milkTypes === undefined || storedDays === undefined) {
    return <LoadingState label="Loading delivery history…" />;
  }
  if (customer === null) {
    return (
      <EmptyState
        title="Customer not found"
        description="Go back and pick a customer from the list."
      />
    );
  }

  const days = customerDays(
    customer,
    entries,
    monthDays?.month === month ? monthDays.rows : storedDays,
    today,
    todayCounts,
  );
  const productsOn = (date: string): DayProduct[] =>
    date > today
      ? dueProducts(customer, entries.filter((d) => d.delivery_date === date), date, false)
      : (days.get(date) ?? []);
  const isAlternateDue = (date: string) =>
    date > today &&
    (customer.delivery_start_date ?? '') <= date &&
    customerProducts(customer).some(
      (p) => alternateDay(customer.alternate_days, p.milkTypeId, date) === 'due',
    );
  const summary = summarizeHistory(days, month, lastOfMonth(month) < today ? lastOfMonth(month) : today);

  const selectedIsToday = selectedDate === today;
  const selectedProducts = selectedDate ? productsOn(selectedDate) : [];
  function showMonth(delta: number) {
    const next = shiftMonth(month, delta);
    setMonth(next);
    setSelectedDate(next === firstOfMonth(today) ? today : null);
  }
  const productName = (milkTypeId: string) => milkTypes[milkTypeId]?.name ?? 'Product';

  async function handleMark(
    { milkTypeId, quantity, delivery }: (typeof selectedProducts)[number],
    status: 'completed' | 'missed',
  ) {
    if (!customer) return;
    if (todayInBusinessTimezone() !== today) {
      dialogRef.current?.close();
      setError('The date has changed. Reopen this customer to mark today’s delivery.');
      return;
    }
    const lastToMark = selectedProducts.every(
      (p) => p.milkTypeId === milkTypeId || p.delivery !== null,
    );
    if (delivery?.status === status) {
      if (lastToMark) dialogRef.current?.close();
      return;
    }
    setSaving(true);
    try {
      await recordDelivery({
        customerId: customer.id,
        deliveryDate: today,
        milkTypeId,
        scheduledQuantityMl: quantity,
        deliveredQuantityMl: status === 'completed' ? quantity : 0,
        status,
        // The server requires a reason for anything but a completed delivery.
        reason: status === 'missed' ? 'Marked not delivered by worker' : null,
      });
      setError(null);
      runSync();
    } catch (err) {
      setError(`Not saved: ${err instanceof Error ? err.message : String(err)}`);
      dialogRef.current?.close();
    } finally {
      setSaving(false);
      if (lastToMark) dialogRef.current?.close();
    }
  }

  return (
    <>
      <BackLink href="/today">Today&rsquo;s Route</BackLink>
      <div>
        <Title>{customer.full_name}</Title>
        <p className="mt-1 text-text-secondary">{customer.address}</p>
      </div>
      {error ? <ErrorText message={error} /> : null}

      <Card className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <Button
            variant="secondary"
            aria-label="Previous month"
            onClick={() => showMonth(-1)}
          >
            ‹
          </Button>
          <span className="text-lg font-semibold">{formatBillingMonth(month)}</span>
          <Button
            variant="secondary"
            aria-label="Next month"
            onClick={() => showMonth(1)}
          >
            ›
          </Button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center text-xs text-text-secondary">
          {WEEKDAY_LABELS.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {buildMonthGrid(month)
            .flat()
            .map((date, index) =>
              date ? (
                <DayCell
                  key={date}
                  date={date}
                  today={today}
                  status={dayStatus(productsOn(date).flatMap((p) => p.status ?? []))}
                  planned={isAlternateDue(date)}
                  selected={date === selectedDate}
                  onSelect={() => setSelectedDate(date)}
                />
              ) : (
                <span key={`blank-${index}`} />
              ),
            )}
        </div>
        <div className="flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-text-secondary">
          <LegendDot className="bg-success-bg" label="Delivered" />
          <LegendDot className="bg-danger-bg" label="Missed" />
          <LegendDot className="bg-warning-bg" label="Not to deliver / partial" />
          {customer.alternate_days?.length ? (
            <LegendDot className="border border-primary" label="Alternate day planned" />
          ) : null}
        </div>
      </Card>

      {selectedDate ? (
        <Card className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-medium">
              {formatDateWithWeekday(selectedDate)}
            </span>
            {selectedProducts.length === 0 ? <Badge label="No delivery due" /> : null}
          </div>
          {selectedProducts.map(({ milkTypeId, quantity, delivery, status }) => (
            <div key={milkTypeId}>
              <div className="flex items-center justify-between gap-2">
                <span>
                  {productName(milkTypeId)} ·{' '}
                  {formatQuantity(
                    delivery?.delivered_quantity_ml || quantity,
                    milkTypes[milkTypeId]?.unit,
                  )}
                </span>
                {status ? (
                  <Badge label={DELIVERY_STATUS_LABEL[status]} tone={DELIVERY_STATUS_TONE[status]} />
                ) : (
                  <Badge label={selectedIsToday ? 'Not marked yet' : 'Planned'} />
                )}
              </div>
              {delivery?.reason ? (
                <p className="text-sm text-text-secondary">Note: {delivery.reason}</p>
              ) : null}
            </div>
          ))}
          {selectedIsToday && selectedProducts.length > 0 ? (
            selectedProducts.every((p) => p.delivery?.status === 'completed') ? (
              <p className="text-sm text-text-secondary">
                Delivery already confirmed for today — this can no longer be changed here.
              </p>
            ) : (
              <>
                {todayCounts && selectedProducts.some((p) => !p.delivery) ? (
                  <p className="text-sm text-text-secondary">
                    Counts as delivered from 9 AM. Mark it if it was not delivered.
                  </p>
                ) : null}
                <div className="flex justify-end">
                  <Button onClick={() => dialogRef.current?.showModal()}>Mark today&rsquo;s delivery</Button>
                </div>
              </>
            )
          ) : null}
        </Card>
      ) : null}

      {month <= today ? (
        <Card className="flex flex-col gap-3">
          <h2 className="text-lg font-semibold">{formatBillingMonth(month)}</h2>
          <dl className="grid grid-cols-3 gap-2">
            <Stat label="Days delivered" value={summary.delivered} />
            <Stat label="Missed" value={summary.missed} />
            <Stat label="Not to deliver" value={summary.skipped} />
          </dl>
          {monthDays?.month !== month ? (
            <p className="text-sm text-text-secondary">
              {isOnline ? 'Loading the whole month…' : 'Offline: only the last 14 days are complete.'}
            </p>
          ) : null}
        </Card>
      ) : null}

      <dialog
        ref={dialogRef}
        aria-labelledby="mark-title"
        className={DIALOG_CLASS}
      >
        <div className="flex flex-col gap-3">
          <h2 id="mark-title" className="text-lg font-semibold">
            Delivered today?
          </h2>
          <p className="text-text-secondary">{customer.full_name}</p>
          {(selectedIsToday ? selectedProducts : []).map((product) => (
            <div
              key={product.milkTypeId}
              role="group"
              aria-label={productName(product.milkTypeId)}
              className="flex flex-col gap-2 border-t border-border pt-3"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">
                  {productName(product.milkTypeId)} ·{' '}
                  {formatQuantity(product.quantity, milkTypes[product.milkTypeId]?.unit)}
                </span>
                {product.delivery ? (
                  <Badge
                    label={DELIVERY_STATUS_LABEL[product.delivery.status]}
                    tone={DELIVERY_STATUS_TONE[product.delivery.status]}
                  />
                ) : null}
              </div>
              {product.delivery?.status !== 'completed' ? (
                <div className="grid grid-cols-2 gap-2">
                  <Button onClick={() => handleMark(product, 'completed')} disabled={saving}>
                    Delivered
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() => handleMark(product, 'missed')}
                    disabled={saving}
                  >
                    Not delivered
                  </Button>
                </div>
              ) : null}
            </div>
          ))}
          <div className="flex justify-end">
            <Button variant="secondary" onClick={() => dialogRef.current?.close()}>
              Close
            </Button>
          </div>
        </div>
      </dialog>
    </>
  );
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={`inline-block h-3 w-3 rounded-sm ${className}`} />
      {label}
    </span>
  );
}

function DayCell({
  date,
  today,
  status,
  planned,
  selected,
  onSelect,
}: {
  date: string;
  today: string;
  status: DeliveryStatus | null;
  /** A coming alternate day. */
  planned: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const isToday = date === today;
  const background = status
    ? TONE_CLASSES[DELIVERY_STATUS_TONE[status]]
    : isToday
      ? 'bg-primary-muted'
      : '';
  const border = selected
    ? 'border-2 border-primary'
    : isToday || planned
      ? 'border border-primary'
      : 'border border-transparent';

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`${formatDate(date)}${status ? `, ${DELIVERY_STATUS_LABEL[status]}` : ''}`}
      className={`aspect-square rounded-md text-sm font-medium ${date > today && !status && !planned ? 'text-text-secondary' : ''} ${background} ${border}`}
    >
      {Number(date.slice(8))}
    </button>
  );
}
