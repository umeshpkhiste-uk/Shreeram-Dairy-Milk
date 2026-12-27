import { customerProducts, formatPaiseAsRupees, formatQuantity } from '@shreeram/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { ClearFiltersButton, FilterForm } from '@/components/filter-form';
import { Icon } from '@/components/icon';
import { Badge, buttonClass, PageHeader } from '@/components/ui';
import {
  CUSTOMER_SORT_COLUMNS,
  listCustomerAreas,
  listCustomerPage,
  type CustomerListFilters,
} from '@/lib/data/customers';
import { listAllMilkTypes } from '@/lib/data/milk-types';
import { listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

const FILTERS = ['name', 'mobile', 'area', 'product', 'worker', 'due', 'status'] as const;
const PAGE_SIZES = [10, 25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;

type SortKey = keyof typeof CUSTOMER_SORT_COLUMNS;
type Params = Partial<Record<(typeof FILTERS)[number] | 'sort' | 'per' | 'page', string>>;
type PageProps = { searchParams: Promise<Params> };

const FIELD_CLASS =
  'w-full rounded-md border border-border bg-surface px-2 py-1.5 text-sm font-normal normal-case text-text outline-none focus:border-primary';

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
  const sortParam = params.sort ?? 'name';
  const sortName = sortParam.replace(/^-/, '');
  const sortBy: SortKey = sortName in CUSTOMER_SORT_COLUMNS ? (sortName as SortKey) : 'name';
  const descending = sortParam.startsWith('-');
  const perPage = PAGE_SIZES.includes(Number(params.per)) ? Number(params.per) : DEFAULT_PAGE_SIZE;
  const wantedPage = Math.max(1, Math.trunc(Number(params.page)) || 1);

  const { rows, total, page } = await listCustomerPage(
    supabase,
    filters,
    { by: sortBy, descending },
    { page: wantedPage, perPage },
  );
  const pageCount = Math.max(1, Math.ceil(total / perPage));
  const filtered = FILTERS.some((f) => params[f] && !(f === 'status' && params[f] === 'active'));

  function href(changes: Params) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries({ ...params, page: undefined, ...changes })) {
      if (value) query.set(key, value);
    }
    return `/customers?${query}`;
  }

  /** A heading that sorts; clicking it again reverses the order. */
  function sortHeading(key: SortKey, label: string, descendingFirst = false): ReactNode {
    const current = sortBy === key;
    const next = current ? !descending : descendingFirst;
    return (
      <Link
        href={href({ sort: `${next ? '-' : ''}${key}` })}
        scroll={false}
        title={`Sort by ${label.toLowerCase()}`}
        className="inline-flex items-center gap-1 rounded-sm hover:text-text"
      >
        {label}
        <span className={current ? 'text-primary' : 'opacity-40'}>
          <Icon>
            <path d={!current ? 'M8 10l4-4 4 4M8 14l4 4 4-4' : descending ? 'M7 10l5 5 5-5' : 'M7 14l5-5 5 5'} />
          </Icon>
        </span>
      </Link>
    );
  }
  const ariaSort = (key: SortKey) =>
    sortBy === key ? (descending ? 'descending' : 'ascending') : undefined;

  return (
    <div>
      <PageHeader
        title="Customers"
        actions={
          <Link href="/customers/new" className={buttonClass('primary')}>
            Add customer
          </Link>
        }
      />

      <FilterForm className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
        <input type="hidden" name="sort" value={params.sort ?? ''} />

        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
          <p className="text-sm text-text-secondary" aria-live="polite">
            <span className="font-semibold text-text tabular-nums">{total}</span>{' '}
            {filters.status === 'all' ? '' : `${filters.status} `}
            {total === 1 ? 'customer' : 'customers'}
            {filtered ? ' found' : ''}
          </p>
          {filtered ? <ClearFiltersButton keep={['per']} /> : null}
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
                <th className="px-2 pt-3 pb-1" aria-sort={ariaSort('name')}>
                  {sortHeading('name', 'Name')}
                </th>
                <th className="px-2 pt-3 pb-1">Mobile</th>
                <th className="px-2 pt-3 pb-1" aria-sort={ariaSort('area')}>
                  {sortHeading('area', 'Area')}
                </th>
                <th className="px-2 pt-3 pb-1">Daily products</th>
                <th className="px-2 pt-3 pb-1">Worker</th>
                <th className="px-2 pt-3 pb-1" aria-sort={ariaSort('due')}>
                  {sortHeading('due', 'Due', true)}
                </th>
                <th className="px-2 pt-3 pb-1">Status</th>
              </tr>
              <tr className="border-b border-border">
                <th className="px-2 pt-1 pb-3">
                  <input name="name" aria-label="Filter by name" defaultValue={params.name} placeholder="Search name" className={FIELD_CLASS} />
                </th>
                <th className="px-2 pt-1 pb-3">
                  <input name="mobile" aria-label="Filter by mobile" inputMode="tel" defaultValue={params.mobile} placeholder="Number" className={FIELD_CLASS} />
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="area" aria-label="Filter by area" defaultValue={params.area ?? ''} className={FIELD_CLASS}>
                    <option value="">All areas</option>
                    {areas.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="product" aria-label="Filter by daily product" defaultValue={filters.productId ?? ''} className={FIELD_CLASS}>
                    <option value="">All products</option>
                    {milkTypes.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="worker" aria-label="Filter by worker" defaultValue={filters.workerId ?? ''} className={FIELD_CLASS}>
                    <option value="">All workers</option>
                    <option value="none">None</option>
                    {workers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.fullName}
                      </option>
                    ))}
                  </select>
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="due" aria-label="Filter by amount due" defaultValue={filters.due ?? ''} className={FIELD_CLASS}>
                    <option value="">Any</option>
                    <option value="yes">Due</option>
                    <option value="no">No dues</option>
                  </select>
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="status" aria-label="Filter by status" defaultValue={filters.status} className={FIELD_CLASS}>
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

        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-text-secondary">
          <label className="flex items-center gap-2">
            Show
            <select
              name="per"
              defaultValue={perPage}
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            per page
          </label>
          <nav aria-label="Pages" className="flex flex-wrap items-center gap-3 tabular-nums">
            <span>
              {total === 0 ? '0' : `${(page - 1) * perPage + 1}–${Math.min(page * perPage, total)}`} of {total}
            </span>
            <PageLink href={page > 1 ? href({ page: String(page - 1) }) : null}>Previous</PageLink>
            <span className="font-medium text-text">
              Page {page} of {pageCount}
            </span>
            <PageLink href={page < pageCount ? href({ page: String(page + 1) }) : null}>Next</PageLink>
          </nav>
        </div>
      </FilterForm>
    </div>
  );
}

function PageLink({ href, children }: { href: string | null; children: ReactNode }) {
  return href ? (
    <Link href={href} className={buttonClass('secondary')}>
      {children}
    </Link>
  ) : (
    <span aria-disabled="true" className={`${buttonClass('secondary')} cursor-not-allowed opacity-50`}>
      {children}
    </span>
  );
}
