import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

import {
  alternateDay,
  BILL_STATUS_LABEL,
  BILL_STATUS_TONE,
  customerProducts,
  dayStatus,
  deliveredThrough,
  firstOfMonth,
  formatBillingMonth,
  formatDate,
  formatPaiseAsRupees,
  formatQuantity,
  shiftDate,
  todayInBusinessTimezone,
  unitLabel,
  whatsappNumber,
} from '@shreeram/shared';

import { BackButton } from '@/components/back-button';
import { PageTop } from '@/components/page-top';
import { ActionForm } from '@/components/action-form';
import { Fold } from '@/components/fold';
import { Badge, buttonClass, Card, EmptyState, PrimaryButton, Table, WarningButton } from '@/components/ui';
import { listBillsForCustomer } from '@/lib/data/bills';
import { listRatesForCustomer } from '@/lib/data/customer-rates';
import {
  getCustomer,
  getCustomerDuePaise,
  listCustomerAreas,
  listCustomerProductsHistory,
} from '@/lib/data/customers';
import { statusesByDay } from '@/lib/data/day-report';
import { listAlternateDays, listDeliveredProducts, listDeliveriesForCustomerInRange } from '@/lib/data/deliveries';
import { listAllMilkTypes } from '@/lib/data/milk-types';
import { listOrdersForCustomer } from '@/lib/data/orders';
import { getLastPayment } from '@/lib/data/payments';
import { listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

import { setCustomerStatusAction, updateCustomerAction } from '../actions';
import { CustomerForm } from '../customer-form';
import { setCustomerRateAction } from './actions';
import { RateForm } from './rate-form';

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> };

const HEAD_CLASS = 'bg-surface-muted text-xs font-medium uppercase text-text-secondary';

export default async function CustomerDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { tab: tabParam } = await searchParams;
  const supabase = await createClient();
  const today = todayInBusinessTimezone();
  const month = firstOfMonth(today);

  const [customer, milkTypes, workers, areas, bills, rates, orders, productChanges, duePaise, lastPayment, deliveries, delivered, alternateDays] =
    await Promise.all([
      getCustomer(supabase, id),
      listAllMilkTypes(supabase),
      listWorkers(supabase),
      listCustomerAreas(supabase),
      listBillsForCustomer(supabase, id),
      listRatesForCustomer(supabase, id),
      listOrdersForCustomer(supabase, id),
      listCustomerProductsHistory(supabase, id),
      getCustomerDuePaise(supabase, id),
      getLastPayment(supabase, id),
      listDeliveriesForCustomerInRange(supabase, id, month, today),
      listDeliveredProducts(supabase, month, today, id),
      listAlternateDays(supabase, id),
    ]);
  if (!customer) notFound();

  // One bill per month: a voided bill was replaced by (or is awaiting) that
  // month's live bill, so it doesn't belong in the history list.
  const monthlyBills = bills.filter((b) => b.status !== 'voided');
  const milkTypeById = new Map(milkTypes.map((m) => [m.id, m]));
  const active = customer.status === 'active';
  const nextStatus = active ? 'inactive' : 'active';

  const tabs = [
    ['overview', 'Overview'],
    ['details', 'Edit details'],
    ['pricing', 'Pricing'],
    ['bills', `Bills (${monthlyBills.length})`],
    ['orders', `Orders (${orders.length})`],
  ] as const;
  const tab = tabs.find(([key]) => key === tabParam)?.[0] ?? 'overview';

  // Same rule as resolve_milk_price_paise: the customer's own rate, else the price in Settings.
  // effective_to is the first day the rate no longer holds.
  const isCurrent = (r: { effective_from: string; effective_to: string | null }) =>
    r.effective_from <= today && (r.effective_to === null || r.effective_to > today);
  const dailyProducts = customerProducts(customer).map(({ milkTypeId, quantity }) => {
    const product = milkTypeById.get(milkTypeId);
    const ownRate = rates.find((r) => r.milk_type_id === milkTypeId && isCurrent(r));
    const pricePaise = ownRate?.price_paise ?? product?.default_price_paise ?? 0;
    return {
      milkTypeId,
      name: product?.name ?? 'Product',
      unit: product?.unit,
      quantity,
      pricePaise,
      ownRate: !!ownRate,
      alternate: alternateDay(alternateDays, milkTypeId, today) !== null,
      amountPaise: Math.round((pricePaise * quantity) / 1000),
    };
  });

  const days = { completed: 0, partial: 0, missed: 0, skipped: 0 };
  for (const statuses of statusesByDay(deliveries, delivered).values()) {
    const status = dayStatus(statuses);
    if (status) days[status] += 1;
  }

  const unpaidBill = monthlyBills.find((b) => b.status === 'finalized' || b.status === 'partially_paid');
  const worker = workers.find((w) => w.id === customer.assigned_worker_id);

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <PageTop className="flex flex-wrap items-start gap-4 md:-mb-3 md:max-lg:static!">
        <div className="page-title flex min-w-0 flex-1 items-start gap-3 md:gap-4">
        <BackButton fallbackHref="/customers" />
        <div className="min-w-0 flex-1">
          <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xl md:text-2xl font-semibold text-text">
            {customer.full_name}
            <Badge label={active ? 'Active' : 'Inactive'} tone={active ? 'success' : 'neutral'} />
          </h1>
          <p className="mt-1 text-sm text-text-secondary">
            {[customer.mobile_number, customer.locality].filter(Boolean).join(' · ')}
          </p>
        </div>
        </div>
        <div className="flex flex-wrap gap-2 max-md:w-full max-md:justify-end">
          <a
            href={`https://wa.me/${whatsappNumber(customer.mobile_number)}`}
            target="_blank"
            rel="noreferrer"
            className={buttonClass('secondary')}
          >
            WhatsApp
          </a>
          {active ? (
            <Link href={`/orders?customer=${id}`} className={buttonClass('info')}>
              New order
            </Link>
          ) : null}
          <ActionForm action={setCustomerStatusAction.bind(null, id, nextStatus)}>
            {active ? (
              <WarningButton type="submit">Deactivate</WarningButton>
            ) : (
              <PrimaryButton type="submit">Reactivate</PrimaryButton>
            )}
          </ActionForm>
        </div>
      </PageTop>

      <nav aria-label="Customer" className="grid grid-cols-3 border-b border-border md:flex md:gap-1 md:overflow-x-auto">
        {tabs.map(([key, label]) => (
          // Replaces the address, so Back leaves the customer instead of stepping through tabs.
          <Link
            key={key}
            href={`/customers/${id}?tab=${key}`}
            replace
            scroll={false}
            aria-current={tab === key ? 'page' : undefined}
            className={`shrink-0 border-b-2 px-4 py-2.5 text-center text-sm max-md:px-1 max-md:py-3 font-semibold transition ${
              tab === key
                ? 'border-primary text-primary'
                : 'border-transparent text-text-secondary hover:text-text'
            }`}
          >
            {label}
          </Link>
        ))}
        <Link
          href={`/deliveries/${id}`}
          className="shrink-0 border-b-2 border-transparent px-4 py-2.5 text-center text-sm max-md:px-1 max-md:py-3 font-semibold text-text-secondary transition hover:text-text"
        >
          Open Calendar
        </Link>
      </nav>

      {tab === 'overview' ? (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 md:gap-6 lg:grid-cols-2">
          <Card>
            <h2 className="text-sm font-medium text-text-secondary">
              {duePaise < 0 ? 'Paid in advance' : 'Amount due'}
            </h2>
            <p
              className={`mt-1 text-2xl font-semibold tabular-nums ${
                duePaise > 0 ? 'text-danger' : duePaise < 0 ? 'text-success' : 'text-text'
              }`}
            >
              {formatPaiseAsRupees(Math.abs(duePaise))}
            </p>
            <p className="mt-1 text-sm text-text-secondary">
              Milk counted up to {formatDate(deliveredThrough())}
            </p>
            <p className="mt-2 text-sm text-text-secondary">
              {lastPayment
                ? `Last payment ${formatPaiseAsRupees(lastPayment.amount_paise)} on ${formatDate(lastPayment.payment_date)}`
                : 'No payment recorded yet'}
            </p>
            {unpaidBill ? (
              <div className="mt-4 flex justify-end">
                <Link href={`/billing/${unpaidBill.id}`} className={buttonClass('primary')}>
                  Open bill to record payment
                </Link>
              </div>
            ) : null}
          </Card>

          <Card>
            <h2 className="text-sm font-medium text-text-secondary">
              Days delivered in {formatBillingMonth(month)}
            </h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              <DayCount label="Delivered" days={days.completed} />
              <DayCount label="Partial" days={days.partial} />
              <DayCount label="Missed" days={days.missed} />
              <DayCount label="Not to deliver" days={days.skipped} />
            </dl>
            <div className="mt-4 flex justify-end">
              <Link href={`/deliveries/${id}`} className={buttonClass('info')}>
                Open calendar
              </Link>
            </div>
          </Card>

          <Card>
            <Fold
              title="Daily products"
              note={`${formatPaiseAsRupees(dailyProducts.reduce((sum, p) => sum + p.amountPaise, 0))} a day`}
              defaultOpen
            >
            <ul className="mt-3 divide-y divide-border border-y border-border text-sm">
              {dailyProducts.map((p) => (
                <li key={p.milkTypeId} className="flex items-center justify-between gap-4 py-2.5">
                  <div>
                    <p className="flex flex-wrap items-center gap-2 font-medium text-text">
                      {p.name}
                      {p.alternate ? <Badge label="Alternate days" tone="info" /> : null}
                    </p>
                    <p className="text-text-secondary tabular-nums">
                      {formatQuantity(p.quantity, p.unit)} × {formatPaiseAsRupees(p.pricePaise)}/
                      {unitLabel(p.unit)}
                      {p.ownRate ? ' (own rate)' : ''}
                    </p>
                  </div>
                  <span className="tabular-nums">{formatPaiseAsRupees(p.amountPaise)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 flex justify-between text-sm font-semibold text-text">
              <span>Per day</span>
              <span className="tabular-nums">
                {formatPaiseAsRupees(dailyProducts.reduce((sum, p) => sum + p.amountPaise, 0))}
              </span>
            </p>
            </Fold>
          </Card>

          <Card>
            <Fold title="Delivery and contact" defaultOpen>
            <dl className="mt-3 grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
              <Fact label="Address">{customer.address}</Fact>
              <Fact label="Landmark">{customer.landmark}</Fact>
              <Fact label="Worker">{worker?.fullName ?? <Badge label="Not assigned" tone="warning" />}</Fact>
              <Fact label="Delivery time">{customer.preferred_delivery_window}</Fact>
              <Fact label="Customer since">{formatDate(customer.delivery_start_date)}</Fact>
              <Fact label="Email">{customer.email}</Fact>
              <Fact label="Billing contact">
                {[customer.billing_contact_name, customer.billing_contact_phone].filter(Boolean).join(' · ')}
              </Fact>
              <Fact label="Notes">{customer.notes}</Fact>
            </dl>
            </Fold>
          </Card>
        </div>
      ) : null}

      {tab === 'details' ? (
        <>
          <Card>
            <CustomerForm
              customer={customer}
              milkTypes={milkTypes}
              workers={workers}
              areas={areas}
              // One set for later must not stay typed in as today's.
              productsVersion={productChanges[0]?.set_at}
              action={updateCustomerAction.bind(null, id)}
              submitLabel="Save changes"
            />
          </Card>
          {productChanges.length > 1 ? (
            <Card>
              <h2 className="mb-3 font-semibold text-text">Product and quantity changes</h2>
              <ul className="divide-y divide-border border-t border-border text-sm">
                {productChanges.map((change) => (
                  <li key={change.effective_from} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5">
                    <span className="w-36 text-text-secondary">
                      {change.effective_from === '2000-01-01' ? 'At the start' : `From ${formatDate(change.effective_from)}`}
                    </span>
                    <span className="flex-1 text-text">
                      {customerProducts(change)
                        .map((p) => {
                          const product = milkTypeById.get(p.milkTypeId);
                          return `${product?.name ?? 'Product'} ${formatQuantity(p.quantity, product?.unit)}`;
                        })
                        .join(', ')}
                    </span>
                    {change.effective_from > today ? <Badge label="Not started yet" tone="info" /> : null}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </>
      ) : null}

      {tab === 'pricing' ? (
        <Card>
          <h2 className="font-semibold text-text">Customer&rsquo;s own rates</h2>
          <p className="mt-1 mb-4 max-w-2xl text-sm text-text-secondary">
            A new rate is charged from its start date, also for days already recorded; a bill it
            changes is marked to be generated again. Products without a rate here use the price
            in Settings.
          </p>
          <RateForm milkTypes={milkTypes} action={setCustomerRateAction.bind(null, id)} />
          {rates.length > 0 ? (
            <div className="mt-6">
              <Table>
                <thead className={HEAD_CLASS}>
                  <tr>
                    <th className="px-4 py-3">Product</th>
                    <th className="px-4 py-3">Rate</th>
                    <th className="px-4 py-3">From</th>
                    <th className="px-4 py-3">Until</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rates.map((r) => {
                    const product = milkTypeById.get(r.milk_type_id);
                    const upcoming = r.effective_from > today;
                    return (
                      <tr key={r.id}>
                        <td className="px-4 py-3 font-medium text-text">{product?.name ?? 'Product'}</td>
                        <td className="px-4 py-3 tabular-nums max-md:order-1">
                          {formatPaiseAsRupees(r.price_paise)}/{unitLabel(product?.unit)}
                        </td>
                        <td data-label="From" className="px-4 py-3 text-text-secondary">{formatDate(r.effective_from)}</td>
                        <td data-label="Until" className="px-4 py-3 text-text-secondary">
                          {r.effective_to ? formatDate(shiftDate(r.effective_to, -1)) : '—'}
                        </td>
                        <td data-label="Status" className="px-4 py-3">
                          <Badge
                            label={isCurrent(r) ? 'Current' : upcoming ? 'Not started yet' : 'Ended'}
                            tone={isCurrent(r) ? 'success' : upcoming ? 'info' : 'neutral'}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          ) : null}
        </Card>
      ) : null}

      {tab === 'bills' ? (
        monthlyBills.length === 0 ? (
          <EmptyState title="No bills yet" description="Bills appear here once created from the Billing tab." />
        ) : (
          <Table>
            <thead className={HEAD_CLASS}>
              <tr>
                <th className="px-4 py-3">Month</th>
                <th className="px-4 py-3">Bill number</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3"><span className="sr-only">Action</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {monthlyBills.map((bill) => (
                <tr key={bill.id}>
                  <td className="px-4 py-3 font-medium text-text">{formatBillingMonth(bill.billing_month)}</td>
                  <td data-label="Bill number" className="px-4 py-3 text-text-secondary">{bill.bill_number}</td>
                  <td className="px-4 py-3 tabular-nums max-md:order-1 max-md:text-right max-md:font-semibold">{formatPaiseAsRupees(bill.total_payable_paise)}</td>
                  <td className="px-4 py-3 max-md:order-11">
                    <Badge label={BILL_STATUS_LABEL[bill.status]} tone={BILL_STATUS_TONE[bill.status]} />
                  </td>
                  <td className="px-4 py-3 text-right max-md:order-12">
                    <Link href={`/billing/${bill.id}`} className={`inline-block ${buttonClass('info')}`}>
                      View bill
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )
      ) : null}

      {tab === 'orders' ? (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-text-secondary">
            One-time items such as paneer and ghee. They are kept separate from the monthly bills
            and are not in the amount due.
          </p>
          {orders.length === 0 ? (
            <EmptyState title="No one-time orders yet" description="Use New order above to place one." />
          ) : (
            <Table>
              <thead className={HEAD_CLASS}>
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Items</th>
                  <th className="px-4 py-3">Total</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-surface">
                {orders.map(({ order, items, totalAmountPaise }) => {
                  const cancelled = order.status === 'cancelled';
                  const paid = order.payment_status === 'paid';
                  return (
                    <tr key={order.id}>
                      <td data-label="Date" className="px-4 py-3 text-text-secondary">{formatDate(order.order_date)}</td>
                      <td className="px-4 py-3 font-medium text-text">
                        {items.map((i) => i.productName).join(', ') || 'Order'}
                      </td>
                      <td className="px-4 py-3 tabular-nums max-md:order-1 max-md:text-right max-md:font-semibold">{formatPaiseAsRupees(totalAmountPaise)}</td>
                      <td className="px-4 py-3 max-md:order-11">
                        <Badge
                          label={cancelled ? 'Cancelled' : paid ? 'Paid' : 'Unpaid'}
                          tone={cancelled ? 'neutral' : paid ? 'success' : 'warning'}
                        />
                      </td>
                      <td className="px-4 py-3 text-right max-md:order-12">
                        <Link href={`/orders/${order.id}/print`} className={`inline-block ${buttonClass('info')}`}>
                          View order
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
        </div>
      ) : null}
    </div>
  );
}

function DayCount({ label, days }: { label: string; days: number }) {
  return (
    <div>
      <dt className="text-sm text-text-secondary">{label}</dt>
      <dd className="text-lg font-semibold text-text tabular-nums">{days}</dd>
    </div>
  );
}

/** Left out when the customer has nothing saved for it. */
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return children ? (
    <>
      <dt className="text-text-secondary">{label}</dt>
      <dd className="break-words text-text">{children}</dd>
    </>
  ) : null;
}
