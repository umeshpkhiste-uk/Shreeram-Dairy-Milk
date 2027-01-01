import Link from 'next/link';

import {
  firstOfMonth,
  formatBillingMonth,
  formatDateWithWeekday,
  formatPaiseAsRupees,
  liveCustomerGroups,
  todayInBusinessTimezone,
} from '@shreeram/shared';

import { Fold } from '@/components/fold';
import { LiveRefresh } from '@/components/live-refresh';
import { customerCount } from '@/components/data-table';
import { SyncButton } from '@/components/sync-button';
import { Badge, buttonClass, Card, PageHeader } from '@/components/ui';
import { listInboxItems, listNotificationItems, type AttentionItem } from '@/lib/data/attention';
import { getBillingMonthTotals } from '@/lib/data/bills';
import { customersAddedOn, listCustomerPage, listCustomers } from '@/lib/data/customers';
import { DAY_STATUSES, listDayReport, quantityByProduct } from '@/lib/data/day-report';
import { listAllMilkTypes } from '@/lib/data/milk-types';
import { listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

import { syncNowAction } from './actions';
import { DashboardDatePicker } from './dashboard-date-picker';

type PageProps = { searchParams: Promise<{ date?: string }> };

export default async function DashboardPage({ searchParams }: PageProps) {
  const supabase = await createClient();
  const today = todayInBusinessTimezone();
  const sp = await searchParams;
  const date = sp.date && sp.date <= today ? sp.date : today;
  const month = firstOfMonth(today);

  const [activeCustomers, workers, milkTypes, report, inbox, notifications, billing, owing] =
    await Promise.all([
      listCustomers(supabase, { status: 'active' }),
      listWorkers(supabase),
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
  const delivered = report.filter((r) => r.status === 'completed' || r.status === 'partial').length;
  const customers = liveCustomerGroups(activeCustomers, report, date);
  const addedToday = customersAddedOn(activeCustomers, today).length;
  const unassigned = activeCustomers.filter((c) => !c.assigned_worker_id).length;
  const day = date === today ? 'today' : 'that day';
  const salesPaise = report.reduce((sum, r) => sum + r.amountPaise, 0);

  const attention = [
    ...countByLabel(inbox).map((g) => ({ ...g, href: `/inbox?type=${encodeURIComponent(g.label)}` })),
    // Today's missed deliveries have their own card below.
    ...countByLabel(notifications.filter((i) => i.label !== 'Missed')).map((g) => ({
      ...g,
      href: `/notifications?type=${encodeURIComponent(g.label)}`,
    })),
  ];
  const progress = [...workers.map((w) => ({ id: w.id as string | null, name: w.fullName })), { id: null, name: 'Not assigned' }]
    .map((w) => {
      const own = report.filter((r) => r.workerId === w.id);
      return { ...w, due: own.length, done: own.filter((r) => r.status === 'completed' || r.status === 'partial').length };
    })
    .filter((w) => w.due > 0);

  return (
    <div>
      <LiveRefresh />
      <PageHeader
        title="Dashboard"
        description={formatDateWithWeekday(date)}
        actions={
          <>
            <DashboardDatePicker date={date} />
            <SyncButton action={syncNowAction} />
          </>
        }
      />

      {attention.length > 0 ? (
        <section className="mb-4 md:mb-6">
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

      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 md:gap-6 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-text">Live customers</h2>
              <Link
                href="/customers"
                aria-label={`${customers.live.length} live customers, open Customers`}
                className="text-4xl font-semibold text-primary tabular-nums hover:underline"
              >
                {customers.live.length}
              </Link>
            </div>
            <Link href="/customers" className={buttonClass('info')}>
              Open customers
            </Link>
          </div>
          <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
            <CustomerCount label={`To deliver ${day}`} count={customers.getting.length} href={`/deliveries?date=${date}`} />
            <CustomerCount label="Double delivery" count={customers.double.length} href={`/customers?show=double&date=${date}`} />
            <CustomerCount label={`No delivery ${day}`} count={customers.off.length} href={`/customers?show=off&date=${date}`} />
            <CustomerCount label="Starting later" count={customers.starting.length} href={`/customers?show=starting&date=${date}`} />
            <CustomerCount label="Added today" count={addedToday} href="/customers?show=added" />
            <CustomerCount label="Without a worker" count={unassigned} href="/customers?worker=none" />
          </ul>
        </Card>

        <Card className="lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-text">Deliveries</h2>
              <p className="text-sm text-text-secondary">
                {delivered} of {report.length} delivered (a customer with two products counts as two) · estimated sales {formatPaiseAsRupees(salesPaise)}
              </p>
            </div>
            <Link href={`/deliveries?date=${date}`} className={`max-md:ml-auto ${buttonClass('info')}`}>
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
          <Fold title="Workers" note={`${delivered} of ${report.length}`}>
          <ul className="mt-3 divide-y divide-border border-t border-border text-sm">
            {progress.map((w) => (
              <li key={w.name}>
                <Link
                  href={`/deliveries?date=${date}&workerId=${w.id ?? 'none'}`}
                  className="block rounded-md px-2 py-2.5 transition hover:bg-surface-muted"
                >
                  <div className="flex justify-between gap-4">
                    <span className="font-medium text-text">{w.name}</span>
                    <span className="text-text-secondary tabular-nums">
                      {w.done} of {w.due} delivered
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-muted" aria-hidden="true">
                    <div className="h-full bg-success" style={{ width: `${(w.done / w.due) * 100}%` }} />
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          </Fold>
        </Card>

        <Card>
          <Fold title="Quantity by product">
          <ul className="mt-3 divide-y divide-border border-t border-border text-sm">
            {quantityByProduct(report, milkTypes).map((p) => (
              <li key={p.id}>
                <Link
                  href={`/deliveries?date=${date}&product=${p.id}`}
                  className="flex justify-between gap-4 rounded-md px-2 py-2.5 transition hover:bg-surface-muted"
                >
                  <span className="font-medium text-text">{p.name}</span>
                  <span className="text-right text-text-secondary tabular-nums">
                    {p.delivered} of {p.planned}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          </Fold>
        </Card>

        <Card>
          <Fold title={`Billing, ${formatBillingMonth(month)}`} note={`${formatPaiseAsRupees(billing.due_paise)} due`}>
          <ul className="mt-3 divide-y divide-border border-t border-border text-sm">
            <Figure href="/billing" label="Customers billed" value={`${billing.billed_customers} of ${billing.customers}`} />
            <Figure href="/billing?sort=-total" label="Charged" value={formatPaiseAsRupees(billing.charges_paise)} />
            <Figure href="/payments" label="Received" value={formatPaiseAsRupees(billing.paid_paise)} />
            <Figure href="/billing?due=yes" label="Due, with earlier balance" value={formatPaiseAsRupees(billing.due_paise)} />
          </ul>
          <div className="mt-3 flex justify-end">
            <Link href="/billing" className={buttonClass('info')}>
              Open billing
            </Link>
          </div>
          </Fold>
        </Card>

        <Card>
          <Fold title="Highest dues" note={customerCount(owing.total)}>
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
          </Fold>
        </Card>
      </div>

      <p className="mt-6 text-sm text-text-secondary">
        {workers.filter((w) => w.isActive).length} active workers. The numbers update by themselves every minute.
        A day counts as delivered from 9 AM, unless it is marked not to deliver.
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

function CustomerCount({ label, count, href }: { label: string; count: number; href: string }) {
  return (
    <li>
      <Link href={href} className="block rounded-md px-2 py-1.5 transition hover:bg-surface-muted">
        <span className="block text-sm text-text-secondary">{label}</span>
        <span className="text-xl font-semibold text-text tabular-nums">{count}</span>
      </Link>
    </li>
  );
}

function Figure({ label, value, href }: { label: string; value: string; href: string }) {
  return (
    <li>
      <Link
        href={href}
        className="flex justify-between gap-4 rounded-md px-2 py-2.5 transition hover:bg-surface-muted"
      >
        <span className="text-text-secondary">{label}</span>
        <span className="font-semibold text-text tabular-nums">{value}</span>
      </Link>
    </li>
  );
}
