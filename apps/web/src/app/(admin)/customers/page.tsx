import {
  customerProducts,
  formatDate,
  formatPaiseAsRupees,
  formatQuantity,
  liveCustomerGroups,
  todayInBusinessTimezone,
} from '@shreeram/shared';
import Link from 'next/link';

import { FILTER_FIELD_CLASS, pageOf, readTableState, SortHeading, TableFooter } from '@/components/data-table';
import { ClearFiltersButton, FilterForm } from '@/components/filter-form';
import { Badge, buttonClass, PageHeader } from '@/components/ui';
import {
  CUSTOMER_SORT_COLUMNS,
  customersAddedOn,
  listCustomerAreas,
  listCustomerPage,
  listCustomers,
  listCustomersByIds,
  type CustomerListFilters,
} from '@/lib/data/customers';
import { listDayReport } from '@/lib/data/day-report';
import { listAllMilkTypes } from '@/lib/data/milk-types';
import type { SupabaseServerClient } from '@/lib/data/types';
import { listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

const FILTERS = ['name', 'mobile', 'area', 'product', 'worker', 'due', 'status', 'show'] as const;

/** The Dashboard's customer counts, as lists. */
const GROUPS = ['double', 'off', 'starting', 'added'] as const;

type Params = Partial<Record<(typeof FILTERS)[number] | 'date' | 'sort' | 'per' | 'page', string>>;
type PageProps = { searchParams: Promise<Params> };

export default async function CustomersPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const supabase = await createClient();
  const [milkTypes, workers, areas] = await Promise.all([
    listAllMilkTypes(supabase),
    listWorkers(supabase),
    listCustomerAreas(supabase),
  ]);
  const milkTypeById = new Map(milkTypes.map((m) => [m.id, m]));
  const workerNameById = new Map(workers.map((w) => [w.id, w.fullName]));

  const filters: CustomerListFilters = {
    name: params.name,
    mobile: params.mobile,
    area: params.area,
    // Only known ids reach the database, so a mistyped link shows everyone instead of failing.
    productId: milkTypeById.has(params.product ?? '') ? params.product : undefined,
    workerId: params.worker === 'none' || workerNameById.has(params.worker ?? '') ? params.worker : undefined,
    due: params.due === 'yes' || params.due === 'no' ? params.due : undefined,
    status: params.status === 'inactive' || params.status === 'all' ? params.status : 'active',
  };
  const table = readTableState('/customers', params, CUSTOMER_SORT_COLUMNS, 'name');
  const today = todayInBusinessTimezone();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? '') && params.date! <= today ? params.date! : today;
  const show = GROUPS.find((g) => g === params.show);
  const { rows, total, page } = show
    ? pageOf(
        await listCustomersByIds(supabase, await groupIds(supabase, show, date), filters),
        table,
        (c) => (table.sort.by === 'due' ? c.due_paise : table.sort.by === 'area' ? (c.locality ?? '') : c.full_name),
      )
    : await listCustomerPage(supabase, filters, table.sort, table);
  const day = date === today ? 'today' : `on ${formatDate(date)}`;
  const filtered = FILTERS.some((f) => params[f] && !(f === 'status' && params[f] === 'active'));

  return (
    <div>
      <PageHeader
        back
        title="Customers"
        actions={
          <Link href="/customers/new" className={buttonClass('primary')}>
            Add customer
          </Link>
        }
      />

      <FilterForm className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
        <input type="hidden" name="sort" value={params.sort ?? ''} />
        <input type="hidden" name="date" value={date === today ? '' : date} />

        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
          <p className="text-sm text-text-secondary" aria-live="polite">
            <span className="font-semibold text-text tabular-nums">{total}</span>{' '}
            {filters.status === 'all' ? '' : `${filters.status} `}
            {total === 1 ? 'customer' : 'customers'}
            {filtered ? ' found' : ''}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {filtered ? <ClearFiltersButton keep={['per']} /> : null}
            <select
              name="show"
              aria-label="Which customers"
              defaultValue={show ?? ''}
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
            >
              <option value="">All customers</option>
              <option value="double">Double delivery {day}</option>
              <option value="off">No delivery {day}</option>
              <option value="starting">{date === today ? 'Starting later' : `Starting after ${formatDate(date)}`}</option>
              <option value="added">Added today</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto border-y border-border">
          <table className="w-full min-w-[56rem] table-fixed text-left text-sm">
            <colgroup>
              <col className="w-[21.5%]" />
              <col className="w-[12%]" />
              <col className="w-[12%]" />
              <col className="w-[19%]" />
              <col className="w-[13%]" />
              <col className="w-[11%]" />
              <col className="w-[11.5%]" />
            </colgroup>
            <thead className="bg-surface-muted text-text-secondary">
              <tr className="text-xs font-medium uppercase">
                <SortHeading table={table} by="name" label="Name" />
                <th className="px-2 pt-3 pb-1">Mobile</th>
                <SortHeading table={table} by="area" label="Area" />
                <th className="px-2 pt-3 pb-1">Daily products</th>
                <th className="px-2 pt-3 pb-1">Worker</th>
                <SortHeading table={table} by="due" label="Due" descendingFirst />
                <th className="px-2 pt-3 pb-1">Status</th>
              </tr>
              <tr className="border-b border-border">
                <th className="px-2 pt-1 pb-3">
                  <input name="name" aria-label="Filter by name" defaultValue={params.name} placeholder="Search name" className={FILTER_FIELD_CLASS} />
                </th>
                <th className="px-2 pt-1 pb-3">
                  <input name="mobile" aria-label="Filter by mobile" inputMode="tel" defaultValue={params.mobile} placeholder="Number" className={FILTER_FIELD_CLASS} />
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="area" aria-label="Filter by area" defaultValue={params.area ?? ''} className={FILTER_FIELD_CLASS}>
                    <option value="">All areas</option>
                    {areas.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="product" aria-label="Filter by daily product" defaultValue={filters.productId ?? ''} className={FILTER_FIELD_CLASS}>
                    <option value="">All products</option>
                    {milkTypes.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="worker" aria-label="Filter by worker" defaultValue={filters.workerId ?? ''} className={FILTER_FIELD_CLASS}>
                    <option value="">All</option>
                    <option value="none">None</option>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.fullName}
                      </option>
                    ))}
                  </select>
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="due" aria-label="Filter by amount due" defaultValue={filters.due ?? ''} className={FILTER_FIELD_CLASS}>
                    <option value="">Any</option>
                    <option value="yes">Due</option>
                    <option value="no">No dues</option>
                  </select>
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="status" aria-label="Filter by status" defaultValue={filters.status} className={FILTER_FIELD_CLASS}>
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                    <option value="all">All</option>
                  </select>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <p className="font-medium text-text">No customers match these filters</p>
                    <p className="mt-1 text-text-secondary">Change a filter above, or clear them all.</p>
                  </td>
                </tr>
              ) : (
                rows.map((customer) => (
                  <tr key={customer.id} className="hover:bg-surface-muted">
                    <td className="px-2 py-2.5">
                      <Link href={`/customers/${customer.id}`} className={`inline-block max-w-full ${buttonClass('secondary')}`}>
                        {customer.full_name}
                      </Link>
                    </td>
                    <td className="px-2 py-2.5 text-text-secondary tabular-nums">{customer.mobile_number}</td>
                    <td className="px-2 py-2.5 text-text-secondary">{customer.locality ?? '—'}</td>
                    <td className="px-2 py-2.5 text-text-secondary">
                      {customerProducts(customer).map(({ milkTypeId, quantity }) => {
                        const product = milkTypeById.get(milkTypeId);
                        return (
                          <div key={milkTypeId}>
                            {product?.name ?? 'Product'}{' '}
                            <span className="whitespace-nowrap">{formatQuantity(quantity, product?.unit)}</span>
                          </div>
                        );
                      })}
                    </td>
                    <td className="px-2 py-2.5 text-text-secondary">
                      {customer.assigned_worker_id ? (
                        (workerNameById.get(customer.assigned_worker_id) ?? 'Unknown worker')
                      ) : (
                        <Badge label="Not assigned" tone="warning" />
                      )}
                    </td>
                    <td className="px-2 py-2.5 tabular-nums">
                      {customer.due_paise > 0 ? (
                        <span className="font-semibold text-danger">{formatPaiseAsRupees(customer.due_paise)}</span>
                      ) : customer.due_paise < 0 ? (
                        <span className="text-success">{formatPaiseAsRupees(-customer.due_paise)} advance</span>
                      ) : (
                        <span className="text-text-secondary">—</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5">
                      <Badge
                        label={customer.status === 'active' ? 'Active' : 'Inactive'}
                        tone={customer.status === 'active' ? 'success' : 'neutral'}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <TableFooter {...table} page={page} total={total} />
      </FilterForm>
    </div>
  );
}

async function groupIds(supabase: SupabaseServerClient, show: (typeof GROUPS)[number], date: string) {
  const active = await listCustomers(supabase, { status: 'active' });
  if (show === 'added') return customersAddedOn(active, todayInBusinessTimezone()).map((c) => c.id);
  return liveCustomerGroups(active, await listDayReport(supabase, date), date)[show];
}
