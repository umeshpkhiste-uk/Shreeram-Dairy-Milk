import Link from 'next/link';

import {
  firstOfMonth,
  formatDateWithWeekday,
  formatQuantity,
  shiftDate,
  todayInBusinessTimezone,
} from '@shreeram/shared';

import {
  FILTER_FIELD_CLASS,
  ListTable,
  matches,
  pageOf,
  QuantityOptions,
  readTableState,
  TableFooter,
} from '@/components/data-table';
import { ClearFiltersButton, FilterForm } from '@/components/filter-form';
import { Fold } from '@/components/fold';
import { RowToggle } from '@/components/row-toggle';
import { Badge, buttonClass, Card, PageHeader } from '@/components/ui';
import { DAY_STATUSES, listDayReport, quantityByProduct, type DayReportRow } from '@/lib/data/day-report';
import { listAllMilkTypes } from '@/lib/data/milk-types';
import { listRoutes, listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

const FILTERS = ['name', 'area', 'product', 'quantity', 'workerId', 'routeId', 'status', 'note'] as const;
const SORT_KEYS = { name: true, area: true };

/** What the list shows: the plan until the day counts, then what was delivered. */
const shownQuantity = (r: DayReportRow) => (r.status === 'planned' ? r.quantity : r.deliveredQuantity);

type Params = Partial<Record<(typeof FILTERS)[number] | 'date' | 'sort' | 'per' | 'page', string>>;
type PageProps = { searchParams: Promise<Params> };

export default async function DeliveriesPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const today = todayInBusinessTimezone();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? '') ? params.date! : today;
  const table = readTableState('/deliveries', params, SORT_KEYS, 'name');

  const supabase = await createClient();
  const [allRows, workers, routes, milkTypes] = await Promise.all([
    listDayReport(supabase, date),
    listWorkers(supabase),
    listRoutes(supabase),
    listAllMilkTypes(supabase),
  ]);
  const productById = new Map(milkTypes.map((m) => [m.id, m]));
  const workerById = new Map(workers.map((w) => [w.id, w]));
  const areas = [...new Set(allRows.flatMap((r) => r.customer.locality ?? []))].sort();

  // Everything but the status, so its counts say what choosing one would show.
  const chosen = allRows.filter(
    (r) =>
      (matches(r.customer.full_name, params.name) || matches(r.customer.mobile_number, params.name)) &&
      (!params.area || r.customer.locality === params.area) &&
      (!params.product || r.milkTypeId === params.product) &&
      (!params.quantity || shownQuantity(r) === Number(params.quantity)) &&
      (!params.workerId || (params.workerId === 'none' ? !r.workerId : r.workerId === params.workerId)) &&
      (!params.routeId ||
        (r.customer.route_id ?? workerById.get(r.workerId ?? '')?.route?.id) === params.routeId) &&
      matches(r.delivery?.reason ?? null, params.note),
  );
  const { rows, total, page } = pageOf(
    chosen.filter((r) => !params.status || r.status === params.status),
    table,
    (r) => (table.sort.by === 'area' ? (r.customer.locality ?? '') : r.customer.full_name),
  );
  const filtered = FILTERS.some((f) => params[f]);
  const products = quantityByProduct(chosen, milkTypes);

  return (
    <div>
      <PageHeader
        back
        title="Daily deliveries"
        description={formatDateWithWeekday(date)}
        actions={
          <>
            {date === today ? null : (
              <Link href={table.href({ date: today })} className={buttonClass('secondary')}>
                Today
              </Link>
            )}
            <Link href={table.href({ date: shiftDate(date, -1) })} aria-label="Previous day" className={buttonClass('secondary')}>
              ‹
            </Link>
            <Link href={table.href({ date: shiftDate(date, 1) })} aria-label="Next day" className={buttonClass('secondary')}>
              ›
            </Link>
            <Link href="/deliveries/sync" className={buttonClass('info')}>
              Worker sync
            </Link>
          </>
        }
      />

      <nav aria-label="Deliveries by status" className="mb-4 grid grid-cols-2 gap-2 md:mb-6 md:grid-cols-5 md:gap-3">
        {DAY_STATUSES.map(({ key, label, bar }) => {
          const current = params.status === key;
          return (
            // A full load, so the Status box below shows the choice too.
            <a
              key={key}
              href={table.href({ date, status: current ? undefined : key })}
              aria-current={current || undefined}
              className={`rounded-lg border bg-surface p-4 shadow-sm transition max-md:flex max-md:items-center max-md:justify-between max-md:gap-2 max-md:p-3 max-md:last:col-span-2 hover:bg-surface-muted ${
                current ? 'border-primary ring-1 ring-primary' : 'border-border'
              }`}
            >
              <span className="flex items-center gap-2 text-sm text-text-secondary">
                <span className={`h-2.5 w-2.5 rounded-full ${bar}`} />
                {label}
              </span>
              <span className="block text-xl font-semibold md:mt-1 text-text tabular-nums">
                {chosen.filter((r) => r.status === key).length}
              </span>
            </a>
          );
        })}
      </nav>

      {products.length > 0 ? (
        <Card className="mb-4 md:mb-6">
          <Fold title="Quantity to carry">
          <p className="mt-1 text-sm text-text-secondary">
            Choose a worker or route below to see what they need to load. Customers who said not to
            deliver are left out.
          </p>
          <dl className="mt-3 grid gap-x-8 sm:grid-cols-2">
            {products.map((p) => (
              <div key={p.id} className="flex items-baseline justify-between gap-4 border-t border-border py-2 text-sm">
                <dt className="font-medium text-text">{p.name}</dt>
                <dd className="text-right text-text-secondary tabular-nums">
                  <span className="font-semibold text-text">{p.planned}</span> · {p.delivered} delivered
                </dd>
              </div>
            ))}
          </dl>
          </Fold>
        </Card>
      ) : null}

      <FilterForm key={date} className="overflow-clip rounded-lg border border-border bg-surface shadow-sm">
        <input type="hidden" name="sort" value={params.sort ?? ''} />

        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
          <p className="text-sm text-text-secondary" aria-live="polite">
            <span className="font-semibold text-text tabular-nums">{total}</span>{' '}
            {total === 1 ? 'delivery' : 'deliveries'}
            {filtered ? ' found' : ''}
          </p>
          <div className="flex flex-wrap items-center justify-end gap-3 max-md:w-full max-md:[&>select]:min-w-0 max-md:[&>select]:flex-1">
            {filtered ? <ClearFiltersButton keep={['per', 'date']} /> : null}
            <select
              name="routeId"
              aria-label="Filter by route"
              defaultValue={params.routeId ?? ''}
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
            >
              <option value="">All routes</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              name="date"
              aria-label="Date"
              required
              defaultValue={date}
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
            />
          </div>
        </div>

        <ListTable
          table={table}
          empty={rows.length === 0 ? 'No deliveries match these filters' : null}
          columns={[
            {
              label: 'Customer',
              width: 21,
              sortBy: 'name',
              filter: (
                <input name="name" aria-label="Filter by name or mobile" defaultValue={params.name} placeholder="Name or mobile" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Area',
              width: 12,
              sortBy: 'area',
              filter: (
                <select name="area" aria-label="Filter by area" defaultValue={params.area ?? ''} className={FILTER_FIELD_CLASS}>
                  <option value="">All</option>
                  {areas.map((a) => (
                    <option key={a}>{a}</option>
                  ))}
                </select>
              ),
            },
            {
              label: 'Product',
              width: 16,
              filter: (
                <select name="product" aria-label="Filter by product" defaultValue={params.product ?? ''} className={FILTER_FIELD_CLASS}>
                  <option value="">All</option>
                  {milkTypes.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              ),
            },
            {
              label: 'Quantity',
              width: 11,
              filter: (
                <select name="quantity" aria-label="Filter by quantity" defaultValue={params.quantity ?? ''} className={FILTER_FIELD_CLASS}>
                  <option value="">Any</option>
                  <QuantityOptions
                    items={allRows.map((r) => ({ quantity: shownQuantity(r), unit: productById.get(r.milkTypeId)?.unit }))}
                  />
                </select>
              ),
            },
            {
              label: 'Worker',
              width: 14,
              filter: (
                <select name="workerId" aria-label="Filter by worker" defaultValue={params.workerId ?? ''} className={FILTER_FIELD_CLASS}>
                  <option value="">All</option>
                  <option value="none">Not assigned</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.fullName}
                    </option>
                  ))}
                </select>
              ),
            },
            {
              label: 'Status',
              width: 13,
              filter: (
                <select name="status" aria-label="Filter by status" defaultValue={params.status ?? ''} className={FILTER_FIELD_CLASS}>
                  <option value="">Any</option>
                  {DAY_STATUSES.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.label}
                    </option>
                  ))}
                </select>
              ),
            },
            {
              label: 'Note',
              width: 13,
              filter: (
                <input name="note" aria-label="Filter by note" defaultValue={params.note} placeholder="Search" className={FILTER_FIELD_CLASS} />
              ),
            },
          ]}
        >
          {rows.map((row) => {
            const product = productById.get(row.milkTypeId);
            const status = DAY_STATUSES.find((s) => s.key === row.status)!;
            return (
              <tr key={`${row.customer.id}-${row.milkTypeId}`} className="hover:bg-surface-muted">
                <td className="px-2 py-2.5">
                  <Link
                    href={`/deliveries/${row.customer.id}?month=${firstOfMonth(date)}&day=${date}`}
                    className={`inline-block max-w-full ${buttonClass('secondary')}`}
                  >
                    {row.customer.full_name}
                  </Link>
                </td>
                <td className="px-2 py-2.5 text-text-secondary max-md:order-4">{row.customer.locality ?? '—'}</td>
                <td className="px-2 py-2.5 text-text-secondary max-md:order-2">{product?.name ?? 'Product'}</td>
                <td className="px-2 py-2.5 text-text tabular-nums max-md:order-3 max-md:text-right">
                  {formatQuantity(shownQuantity(row), product?.unit)}
                  {row.status !== 'planned' ? null : <span className="block text-text-secondary max-md:hidden">planned</span>}
                </td>
                <td data-label="Worker" className="px-2 py-2.5 text-text-secondary">
                  {row.workerId ? (
                    (workerById.get(row.workerId)?.fullName ?? 'Unknown worker')
                  ) : (
                    <Badge label="Not assigned" tone="warning" />
                  )}
                </td>
                <td className="px-2 py-2.5 max-md:order-1 max-md:text-right">
                  <Badge label={status.label} tone={status.tone} />
                </td>
                <td data-label="Note" className="px-2 py-2.5 break-words text-text-secondary">{row.delivery?.reason ?? '—'}</td>
                <RowToggle name={row.customer.full_name} />
              </tr>
            );
          })}
        </ListTable>

        <TableFooter {...table} page={page} total={total} />
      </FilterForm>

      <p className="mt-4 text-sm text-text-secondary">
        Every delivery counts as delivered from 9 AM of the day. If a customer does not want milk, open the
        customer above and mark the day or days as not to deliver.
      </p>
    </div>
  );
}
