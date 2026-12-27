import Link from 'next/link';

import {
  computeDashboardMetrics,
  firstOfMonth,
  formatBillingMonth,
  formatDateWithWeekday,
  formatPaiseAsRupees,
  todayInBusinessTimezone,
} from '@shreeram/shared';

import { Badge, buttonClass, Card, PageHeader } from '@/components/ui';
import { listInboxItems, listNotificationItems, type AttentionItem } from '@/lib/data/attention';
import { getBillingMonthTotals } from '@/lib/data/bills';
import { listCustomerPage, listCustomers } from '@/lib/data/customers';
import { DAY_STATUSES, listDayReport, quantityByProduct } from '@/lib/data/day-report';
import { listDeliveriesForDate } from '@/lib/data/deliveries';
import { listAllMilkTypes } from '@/lib/data/milk-types';
import { listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

import { DashboardDatePicker } from './dashboard-date-picker';

type PageProps = { searchParams: Promise<{ date?: string }> };

export default async function DashboardPage({ searchParams }: PageProps) {
  const supabase = await createClient();
  const today = todayInBusinessTimezone();
  const sp = await searchParams;
  const date = sp.date && sp.date <= today ? sp.date : today;
  const month = firstOfMonth(today);

  const [activeCustomers, workers, deliveries, milkTypes, report, inbox, notifications, billing, owing] =
    await Promise.all([
      listCustomers(supabase, { status: 'active' }),
      listWorkers(supabase),
      listDeliveriesForDate(supabase, date),
      listAllMilkTypes(supabase),
      listDayReport(supabase, date),
      listInboxItems(supabase),
      listNotificationItems(supabase, today),
      getBillingMonthTotals(supabase, month),
      listCustomerPage(
        supabase,
        { due: 'yes', status: 'all' },
        { by: 'due', descending: true },
        { page: 1, perPage: 5 },
      ),
    ]);
  const metrics = computeDashboardMetrics(activeCustomers, workers, deliveries, date);
  const recorded = report.filter((r) => r.status !== 'no_record').length;

  const attention = [
    ...countByLabel(inbox).map((g) => ({ ...g, href: `/inbox?type=${encodeURIComponent(g.label)}` })),
    // Today's missed and unrecorded deliveries have their own card below.
    ...countByLabel(notifications.filter((i) => i.label !== 'Missed' && i.label !== 'No record')).map((g) => ({
      ...g,
      href: `/notifications?type=${encodeURIComponent(g.label)}`,
    })),
  ];
  const progress = [...workers.map((w) => ({ id: w.id as string | null, name: w.fullName })), { id: null, name: 'Not assigned' }]
    .map((w) => {
      const own = report.filter((r) => r.workerId === w.id);
      return { ...w, due: own.length, done: own.filter((r) => r.status !== 'no_record').length };
    })
    .filter((w) => w.due > 0);

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description={formatDateWithWeekday(date)}
        actions={<DashboardDatePicker date={date} />}
      />

      {attention.length > 0 ? (
        <section className="mb-6">
          <h2 className="mb-2 text-sm font-medium text-text-secondary">Needs your attention</h2>
          <ul className="flex flex-wrap gap-2">
            {attention.map((g) => (
              <li key={g.label}>
                <Link href={g.href} className={`flex items-center gap-2 ${buttonClass('secondary')} bg-surface`}>
                  {g.label}
                  <Badge label={String(g.count)} tone={g.tone} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-text">Deliveries</h2>
              <p className="text-sm text-text-secondary">
                {recorded} of {report.length} recorded · estimated sales{' '}
                {formatPaiseAsRupees(metrics.estimatedSalesPaiseToday)}
              </p>
            </div>
            <Link href={`/deliveries?date=${date}`} className={buttonClass('info')}>
              Open deliveries
            </Link>
          </div>
          {report.length > 0 ? (
            <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
              {DAY_STATUSES.map(({ key, bar }) => {
                const count = report.filter((r) => r.status === key).length;
                return count > 0 ? <span key={key} className={bar} style={{ flexGrow: count, flexBasis: 0 }} /> : null;
              })}
            </div>
          ) : null}
          <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
            {DAY_STATUSES.map(({ key, label, bar }) => (
              <li key={key}>
                <Link
                  href={`/deliveries?date=${date}&status=${key}`}
                  className="block rounded-md px-2 py-1.5 transition hover:bg-surface-muted"
                >
                  <span className="flex items-center gap-2 text-sm text-text-secondary">
                    <span className={`h-2.5 w-2.5 rounded-full ${bar}`} />
                    {label}
                  </span>
                  <span className="text-xl font-semibold text-text tabular-nums">
                    {report.filter((r) => r.status === key).length}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="font-semibold text-text">Workers</h2>
          <ul className="mt-3 divide-y divide-border border-t border-border text-sm">
            {progress.map((w) => (
              <li key={w.name} className="py-2.5">
                <div className="flex justify-between gap-4">
                  <span className="font-medium text-text">{w.name}</span>
                  <span className="text-text-secondary tabular-nums">
                    {w.done} of {w.due} recorded
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
                  <div className="h-full bg-success" style={{ width: `${(w.done / w.due) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="font-semibold text-text">Quantity by product</h2>
          <ul className="mt-3 divide-y divide-border border-t border-border text-sm">
            {quantityByProduct(report, milkTypes).map((p) => (
              <li key={p.id} className="flex justify-between gap-4 py-2.5">
                <span className="font-medium text-text">{p.name}</span>
                <span className="text-right text-text-secondary tabular-nums">
                  {p.delivered} of {p.planned}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card>
          <h2 className="font-semibold text-text">Billing, {formatBillingMonth(month)}</h2>
          <dl className="mt-3 divide-y divide-border border-t border-border text-sm">
            <Figure label="Customers billed" value={`${billing.billed_customers} of ${billing.customers}`} />
            <Figure label="Charged" value={formatPaiseAsRupees(billing.charges_paise)} />
            <Figure label="Received" value={formatPaiseAsRupees(billing.paid_paise)} />
            <Figure label="Due, with earlier balance" value={formatPaiseAsRupees(billing.due_paise)} />
          </dl>
          <div className="mt-3 flex justify-end">
            <Link href="/billing" className={buttonClass('info')}>
              Open billing
            </Link>
          </div>
        </Card>

        <Card>
          <h2 className="font-semibold text-text">Highest dues</h2>
          {owing.rows.length === 0 ? (
            <p className="mt-3 text-sm text-text-secondary">No customer has an amount due.</p>
          ) : (
            <>
              <ul className="mt-3 divide-y divide-border border-t border-border text-sm">
                {owing.rows.map((c) => (
                  <li key={c.id} className="flex items-center justify-between gap-4 py-2">
                    <Link href={`/customers/${c.id}`} className={`min-w-0 ${buttonClass('secondary')}`}>
                      {c.full_name}
                    </Link>
                    <span className="font-semibold text-danger tabular-nums">{formatPaiseAsRupees(c.due_paise)}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex justify-end">
                <Link href="/customers?due=yes&status=all&sort=-due" className={buttonClass('info')}>
                  {owing.total === 1 ? 'Open in Customers' : `See all ${owing.total}`}
                </Link>
              </div>
            </>
          )}
        </Card>
      </div>

      <p className="mt-6 text-sm text-text-secondary">
        {metrics.activeCustomers} active customers · {metrics.activeWorkers} active workers. &ldquo;No record
        yet&rdquo; does not mean missed: the worker&rsquo;s phone may not have synced.
      </p>
    </div>
  );
}

function countByLabel(items: AttentionItem[]) {
  const groups = new Map<string, { label: string; tone: AttentionItem['tone']; count: number }>();
  for (const { label, tone } of items) {
    groups.set(label, { label, tone, count: (groups.get(label)?.count ?? 0) + 1 });
  }
  return [...groups.values()];
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2.5">
      <dt className="text-text-secondary">{label}</dt>
      <dd className="font-semibold text-text tabular-nums">{value}</dd>
    </div>
  );
}
