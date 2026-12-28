import Link from 'next/link';
import { notFound } from 'next/navigation';

import {
  BILL_STATUS_LABEL,
  BILL_STATUS_TONE,
  dayProducts,
  dayStatus,
  deliveredThrough,
  type DeliveryStatus,
  firstOfMonth,
  formatDateTime,
  formatDateWithWeekday,
  formatPaiseAsRupees,
  formatQuantity,
  formatQuantityTotal,
  lastOfMonth,
  shiftDate,
  shiftMonth,
  todayInBusinessTimezone,
} from '@shreeram/shared';

import { ActionForm } from '@/components/action-form';
import {
  Badge,
  buttonClass,
  Card,
  EmptyState,
  PrimaryButton,
  WarningButton,
} from '@/components/ui';
import { listBillsForCustomer } from '@/lib/data/bills';
import { statusesByDay } from '@/lib/data/day-report';
import {
  listConflictingEvents,
  listDeliveredProducts,
  listDeliveriesForCustomerInRange,
  type DeliveredProduct,
  type DeliveryRow,
} from '@/lib/data/deliveries';
import { getCustomer } from '@/lib/data/customers';
import { listAllMilkTypes } from '@/lib/data/milk-types';
import { createClient } from '@/lib/supabase/server';

import { BackButton } from '../../billing/[id]/back-button';

import { createBillForMonthAction, markSkippedAction, resolveConflictAction, unmarkSkippedAction } from './actions';

type PageProps = {
  params: Promise<{ customerId: string }>;
  searchParams: Promise<{ month?: string; day?: string }>;
};

const STATUS_LABEL: Record<DeliveryStatus, string> = {
  completed: 'Delivered',
  partial: 'Partial',
  missed: 'Missed',
  skipped: 'Not to deliver',
};

const STATUS_TONE: Record<DeliveryStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  completed: 'success',
  partial: 'warning',
  missed: 'danger',
  skipped: 'warning',
};

const DAY_CELL_CLASS: Record<DeliveryStatus | 'not_counted' | 'future', string> = {
  completed: 'bg-success-bg text-success border-transparent',
  partial: 'bg-warning-bg text-warning border-transparent',
  missed: 'bg-danger-bg text-danger border-transparent',
  skipped: 'bg-warning-bg text-warning border-transparent',
  not_counted: 'bg-surface text-text-secondary border-border hover:bg-surface-muted',
  future: 'bg-surface text-text-secondary/40 border-border/60',
};

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function buildMonthGrid(monthFirstDate: string): (string | null)[][] {
  const daysInMonth = new Date(`${lastOfMonth(monthFirstDate)}T00:00:00Z`).getUTCDate();
  const firstWeekday = new Date(`${monthFirstDate}T00:00:00Z`).getUTCDay();

  const cells: (string | null)[] = [
    ...Array(firstWeekday).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => shiftDate(monthFirstDate, i)),
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

export default async function CustomerDeliveryCalendarPage({ params, searchParams }: PageProps) {
  const { customerId } = await params;
  const sp = await searchParams;
  const today = todayInBusinessTimezone();
  const month = sp.month ?? firstOfMonth(today);
  const day = sp.day ?? (month === firstOfMonth(today) ? today : null);

  const supabase = await createClient();
  const [customer, deliveries, delivered, bills, milkTypes] = await Promise.all([
    getCustomer(supabase, customerId),
    listDeliveriesForCustomerInRange(supabase, customerId, month, lastOfMonth(month)),
    listDeliveredProducts(supabase, month, lastOfMonth(month), customerId),
    listBillsForCustomer(supabase, customerId),
    listAllMilkTypes(supabase),
  ]);
  const productById = new Map(milkTypes.map((m) => [m.id, m]));

  if (!customer) notFound();

  const entriesByDate = new Map<string, DeliveryRow[]>();
  for (const d of deliveries) {
    entriesByDate.set(d.delivery_date, [...(entriesByDate.get(d.delivery_date) ?? []), d]);
  }
  const statuses = statusesByDay(deliveries, delivered);
  const statusOn = (date: string) => dayStatus(statuses.get(date) ?? []);
  const grid = buildMonthGrid(month);

  const monthLabel = new Date(`${month}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

  const countedThrough = month <= firstOfMonth(today) ? (month === firstOfMonth(today) ? today : lastOfMonth(month)) : null;
  const summary = { completed: 0, partial: 0, missed: 0, skipped: 0, notCounted: 0 };
  if (countedThrough) {
    for (let d = month; d <= countedThrough; d = shiftDate(d, 1)) summary[statusOn(d) ?? 'notCounted'] += 1;
  }
  const daysDelivered = summary.completed + summary.partial;

  const bill =
    bills.find((b) => b.billing_month === month && b.status !== 'voided') ??
    bills.find((b) => b.billing_month === month) ??
    null;

  const selectedEntries = day ? (entriesByDate.get(day) ?? []) : [];
  const conflictingEvents =
    day && selectedEntries.some((e) => e.has_conflict)
      ? await listConflictingEvents(supabase, customerId, day)
      : [];
  const counted = !!day && day <= deliveredThrough();
  const selectedProducts = !day
    ? []
    : counted
      ? countedProducts(selectedEntries, delivered.filter((d) => d.delivery_date === day))
      : customer.status === 'active' && customer.delivery_start_date <= day
        ? dayProducts(customer, selectedEntries)
        : countedProducts(selectedEntries, []);
  const markedSkipped = selectedEntries.some((e) => e.status === 'skipped');
  const canMarkSkipped =
    !!day && !selectedEntries.some((e) => e.status === 'completed' || e.status === 'partial');

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start gap-4">
        <BackButton fallbackHref="/deliveries" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold text-text">{customer.full_name}</h1>
          <p className="mt-1 text-sm text-text-secondary">
            {customer.address} · {customer.mobile_number}
          </p>
        </div>
        <Link href={`/customers/${customerId}`} className={buttonClass('info')}>
          Open customer
        </Link>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[22rem_minmax(0,1fr)]">
      <Card>
        <div className="mx-auto w-full max-w-sm">
          <div className="mb-3 flex items-center justify-between">
            {/* These replace the address, so Back leaves the calendar instead of stepping through days. */}
            <Link href={`?month=${shiftMonth(month, -1)}`} replace scroll={false} aria-label="Previous month" className={buttonClass('secondary')}>
              ‹
            </Link>
            <h2 className="text-sm font-semibold text-text">{monthLabel}</h2>
            <Link href={`?month=${shiftMonth(month, 1)}`} replace scroll={false} aria-label="Next month" className={buttonClass('secondary')}>
              ›
            </Link>
          </div>

          <div className="grid grid-cols-7 gap-1 text-center text-xs font-medium text-text-secondary">
            {WEEKDAY_LABELS.map((w) => (
              <div key={w} className="py-1">
                {w}
              </div>
            ))}
          </div>

          <div className="flex flex-col gap-1">
            {grid.map((week, i) => (
              <div key={i} className="grid grid-cols-7 gap-1">
                {week.map((date, j) => {
                  if (!date) return <div key={j} className="aspect-square" />;
                  const isFuture = date > today && !statusOn(date);
                  const key: DeliveryStatus | 'not_counted' | 'future' = isFuture
                    ? 'future'
                    : (statusOn(date) ?? 'not_counted');
                  const isSelected = date === day;
                  const isToday = date === today;
                  return (
                    <Link key={date} href={`?month=${month}&day=${date}`} replace scroll={false} aria-label={formatDateWithWeekday(date)}>
                      <div
                        className={`flex aspect-square items-center justify-center rounded-md border text-sm font-medium transition ${DAY_CELL_CLASS[key]} ${
                          isSelected
                            ? 'ring-2 ring-primary ring-offset-1'
                            : isToday
                              ? 'ring-1 ring-primary'
                              : ''
                        }`}
                      >
                        {Number(date.slice(8, 10))}
                      </div>
                    </Link>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs text-text-secondary">
            <LegendDot className="bg-success-bg" label="Delivered" />
            <LegendDot className="bg-danger-bg" label="Missed" />
            <LegendDot className="bg-warning-bg" label="Not to deliver / partial" />
            <LegendDot className="border border-border bg-surface" label="Not counted" />
          </div>
        </div>
      </Card>

      {day ? (
        // Keyed so an error from one day doesn't stay on screen for the next.
        <Card key={day}>
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-text">
              {formatDateWithWeekday(day)}
            </h2>
            {selectedProducts.length === 0 ? <Badge label="No delivery due" tone="neutral" /> : null}
          </div>
          <ul className="mb-3 flex flex-col gap-2">
            {selectedProducts.map(({ milkTypeId, quantity, delivery }) => {
              const product = productById.get(milkTypeId);
              return (
                <li key={milkTypeId} className="text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-text">
                      {product?.name ?? 'Product'} ·{' '}
                      {formatQuantity(delivery?.delivered_quantity_ml ?? quantity, product?.unit)}
                    </span>
                    {delivery ? (
                      <Badge label={STATUS_LABEL[delivery.status]} tone={STATUS_TONE[delivery.status]} />
                    ) : (
                      <Badge label={counted ? 'Delivered' : 'Planned'} tone={counted ? 'success' : 'neutral'} />
                    )}
                  </div>
                  {delivery?.reason ? (
                    <p className="text-text-secondary">Note: {delivery.reason}</p>
                  ) : null}
                </li>
              );
            })}
          </ul>

          {selectedEntries.filter((e) => e.has_conflict).map((entry) => (
            <div key={entry.id} className="mb-4 rounded-md border border-warning bg-warning-bg p-4">
              <p className="font-medium text-warning">
                Conflict: two different {productById.get(entry.milk_type_id)?.name ?? 'product'} records
                for this day
              </p>
              <p className="mt-1 text-sm text-text">
                Choose which one is right. Using the other record can change this month&rsquo;s bill.
              </p>
              <ul className="mt-3 flex flex-col gap-3">
                <ConflictRecord
                  heading="Current record"
                  status={entry.status}
                  quantity={formatQuantity(
                    entry.delivered_quantity_ml,
                    productById.get(entry.milk_type_id)?.unit,
                  )}
                  reason={entry.reason}
                  recordedAt={entry.device_recorded_at}
                  action={resolveConflictAction.bind(null, customerId, day, month, entry.id, null)}
                  button="Keep this record"
                />
                {conflictingEvents
                  .filter((event) => event.payload.milk_type_id === entry.milk_type_id)
                  .map((event) => (
                  <ConflictRecord
                    key={event.id}
                    heading="Other record from the worker&rsquo;s phone"
                    status={event.payload.status as DeliveryStatus}
                    quantity={formatQuantity(
                      Number(event.payload.delivered_quantity_ml),
                      productById.get(entry.milk_type_id)?.unit,
                    )}
                    reason={event.payload.reason as string | null}
                    recordedAt={event.device_recorded_at}
                    action={resolveConflictAction.bind(null, customerId, day, month, entry.id, event.id)}
                    button="Use this record"
                  />
                ))}
              </ul>
            </div>
          ))}

          {markedSkipped ? (
            <ActionForm
              action={unmarkSkippedAction.bind(null, customerId, day, month)}
              className="flex flex-col gap-2"
            >
              <h3 className="mt-2 border-t border-border pt-4 font-semibold text-text">Deliver after all?</h3>
              <UntilField day={day} label="Undo until, including that day">
                Choose a later day to undo several days at once. These days are charged as usual again.
              </UntilField>
              <div className="flex justify-end">
                <PrimaryButton type="submit">Deliver as usual</PrimaryButton>
              </div>
            </ActionForm>
          ) : canMarkSkipped ? (
            <ActionForm
              action={markSkippedAction.bind(null, customerId, day, month)}
              className="flex flex-col gap-2"
            >
              <h3 className="mt-2 border-t border-border pt-4 font-semibold text-text">Customer said not to deliver?</h3>
              <UntilField day={day} label="No delivery until, including that day">
                For several days, choose the last one. These days are not charged.
              </UntilField>
              <label className="flex flex-col gap-1 text-sm font-medium text-text">
                Reason (optional, e.g. &ldquo;On vacation till 5th&rdquo;)
                <input
                  name="reason"
                  placeholder="Customer informed — no delivery"
                  className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
                />
              </label>
              <div className="flex justify-end">
                <WarningButton type="submit">Mark as not to deliver</WarningButton>
              </div>
            </ActionForm>
          ) : (
            <p className="text-sm text-text-secondary">
              A worker recorded this delivery, so it can&rsquo;t be marked as not to deliver here.
            </p>
          )}
        </Card>
      ) : (
        <Card>
          <p className="text-sm text-text-secondary">Choose a day in the calendar to see what was delivered.</p>
        </Card>
      )}
      </div>

      <Card>
        <h2 className="mb-3 text-lg font-semibold text-text">
          {monthLabel} summary{countedThrough ? null : ' (upcoming month)'}
        </h2>
        {countedThrough ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="Days delivered" value={daysDelivered} />
            <Stat label="Missed" value={summary.missed} />
            <Stat label="Not to deliver" value={summary.skipped} />
            <Stat label="Not counted" value={summary.notCounted} />
          </div>
        ) : (
          <p className="text-sm text-text-secondary">This month hasn&rsquo;t started yet.</p>
        )}
        {countedThrough ? (
          <p className="mt-3 text-sm text-text-secondary">
            Total delivered:{' '}
            {formatQuantityTotal(
              delivered.map((d) => ({ quantity: d.quantity_ml, unit: productById.get(d.milk_type_id)?.unit })),
            )}{' '}
            across {daysDelivered} day{daysDelivered === 1 ? '' : 's'}. A day counts as delivered from 9 AM.
          </p>
        ) : null}
      </Card>

      <Card>
        <h2 className="mb-3 text-lg font-semibold text-text">Bill for {monthLabel}</h2>
        {bill ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <Badge label={BILL_STATUS_LABEL[bill.status]} tone={BILL_STATUS_TONE[bill.status]} />
              <p className="mt-2 text-sm text-text-secondary">
                {bill.bill_number} · Total payable {formatPaiseAsRupees(bill.total_payable_paise)}
              </p>
            </div>
            <Link href={`/billing/${bill.id}`} className={buttonClass('info')}>
              View &amp; share bill (PDF)
            </Link>
          </div>
        ) : (
          <EmptyState
            title="No bill created for this month yet"
            description="Create a draft bill to see totals and share a PDF with the customer."
          />
        )}
        {!bill ? (
          <ActionForm
            key={month}
            action={createBillForMonthAction.bind(null, customerId, month)}
            className="mt-3 flex justify-end"
          >
            <PrimaryButton type="submit">Create draft bill for {monthLabel}</PrimaryButton>
          </ActionForm>
        ) : null}
      </Card>
    </div>
  );
}

/** What was recorded that day, and what counts as delivered without a record. */
function countedProducts(entries: DeliveryRow[], delivered: DeliveredProduct[]) {
  return [
    ...entries.map((delivery) => ({
      milkTypeId: delivery.milk_type_id,
      quantity: delivery.scheduled_quantity_ml,
      delivery,
    })),
    ...delivered
      .filter((d) => d.delivery_id === null)
      .map((d) => ({ milkTypeId: d.milk_type_id, quantity: d.quantity_ml, delivery: null })),
  ];
}

function UntilField({ day, label, children }: { day: string; label: string; children: string }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium text-text">
      {label}
      <input
        type="date"
        name="until"
        required
        min={day}
        defaultValue={day}
        className="w-fit rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
      />
      <span className="font-normal text-text-secondary">{children}</span>
    </label>
  );
}

function ConflictRecord({
  heading,
  status,
  quantity,
  reason,
  recordedAt,
  action,
  button,
}: {
  heading: string;
  status: DeliveryStatus;
  quantity: string;
  reason: string | null;
  recordedAt: string;
  action: () => Promise<{ error: string | null }>;
  button: string;
}) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-surface p-3">
      <div>
        <p className="text-sm font-medium text-text">{heading}</p>
        <p className="mt-1 flex items-center gap-2 text-sm text-text-secondary">
          <Badge label={STATUS_LABEL[status]} tone={STATUS_TONE[status]} /> {quantity}
        </p>
        <p className="mt-1 text-xs text-text-secondary">
          Recorded{' '}
          {formatDateTime(recordedAt)}
          {reason ? ` · ${reason}` : ''}
        </p>
      </div>
      <ActionForm action={action}>
        <PrimaryButton type="submit">{button}</PrimaryButton>
      </ActionForm>
    </li>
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

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md bg-surface-muted px-3 py-2">
      <p className="text-xl font-semibold text-text">{value}</p>
      <p className="text-xs text-text-secondary">{label}</p>
    </div>
  );
}
