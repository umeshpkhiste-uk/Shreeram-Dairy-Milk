import {
  formatDate,
  formatPaiseAsRupees,
  formatQuantity,
  parseRupeesToPaise,
} from '@shreeram/shared';
import Link from 'next/link';

import {
  FILTER_FIELD_CLASS,
  ListTable,
  matches,
  pageOf,
  readTableState,
  TableFooter,
} from '@/components/data-table';
import { ClearFiltersButton, FilterForm } from '@/components/filter-form';
import { RowToggle } from '@/components/row-toggle';
import { Badge, buttonClass, PageHeader } from '@/components/ui';
import { listWalkInOrders, type OrderRow } from '@/lib/data/orders';
import { createClient } from '@/lib/supabase/server';

const FILTERS = ['date', 'name', 'item', 'worker', 'from', 'status'] as const;

const STATUSES = {
  unpaid: { label: 'Unpaid', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
} as const;

const statusOf = (order: OrderRow) => (order.status === 'cancelled' ? 'cancelled' : order.payment_status);

type Params = Partial<Record<(typeof FILTERS)[number] | 'sort' | 'per' | 'page', string>>;

/** Orders for people who are not in the customer list, so no customer page shows them. */
export default async function WalkInOrdersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  // Newest first until a heading is clicked.
  const table = readTableState(
    '/orders/walk-in',
    { ...params, sort: params.sort ?? '-date' },
    { date: true, name: true, total: true },
    'date',
  );
  const orders = await listWalkInOrders(await createClient());
  const items = new Map(orders.flatMap((o) => o.items.map((i) => [i.productId, i.productName])));
  const workers = new Map(orders.map((o) => [o.order.worker_id, o.workerName]));
  const fromPaise = parseRupeesToPaise(params.from ?? '') ?? 0;

  const { rows, total, page } = pageOf(
    orders.filter(
      (o) =>
        (!params.date || o.order.order_date === params.date) &&
        matches(o.customerName, params.name) &&
        (!params.item || o.items.some((i) => i.productId === params.item)) &&
        (!params.worker || o.order.worker_id === params.worker) &&
        o.totalAmountPaise >= fromPaise &&
        (!params.status || statusOf(o.order) === params.status),
    ),
    table,
    (o) =>
      table.sort.by === 'name'
        ? o.customerName
        : table.sort.by === 'total'
          ? o.totalAmountPaise
          : o.order.order_date,
  );
  const filtered = FILTERS.some((f) => params[f]);

  return (
    <div>
      <PageHeader
        back="/orders"
        title="Walk-in orders"
        description="Orders for names that are not in your customer list. Open one to take payment, change or cancel it."
      />

      <FilterForm className="overflow-clip rounded-lg border border-border bg-surface shadow-sm">
        <input type="hidden" name="sort" value={params.sort ?? ''} />

        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
          <p className="text-sm text-text-secondary" aria-live="polite">
            <span className="font-semibold text-text tabular-nums">{total}</span> {total === 1 ? 'order' : 'orders'}
            {filtered ? ' found' : ''}
          </p>
          {filtered ? <ClearFiltersButton keep={['per']} /> : null}
        </div>

        <ListTable
          table={table}
          empty={rows.length === 0 ? (filtered ? 'No orders match these filters' : 'No walk-in orders yet') : null}
          columns={[
            {
              label: 'Delivery date',
              width: 15,
              sortBy: 'date',
              descendingFirst: true,
              filter: (
                <input type="date" name="date" max="9999-12-31" aria-label="Filter by delivery date" defaultValue={params.date} className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Name',
              width: 19,
              sortBy: 'name',
              filter: (
                <input name="name" aria-label="Filter by name" defaultValue={params.name} placeholder="Search name" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Items',
              width: 20,
              filter: (
                <select name="item" aria-label="Filter by item" defaultValue={params.item ?? ''} className={FILTER_FIELD_CLASS}>
                  <option value="">All</option>
                  {[...items].map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              ),
            },
            {
              label: 'Worker',
              width: 13,
              filter: (
                <select name="worker" aria-label="Filter by worker" defaultValue={params.worker ?? ''} className={FILTER_FIELD_CLASS}>
                  <option value="">All</option>
                  {[...workers].map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              ),
            },
            {
              label: 'Total',
              width: 11,
              sortBy: 'total',
              descendingFirst: true,
              filter: (
                <input name="from" inputMode="decimal" aria-label="Filter by lowest total, in rupees" defaultValue={params.from} placeholder="From ₹" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Status',
              width: 11,
              filter: (
                <select name="status" aria-label="Filter by status" defaultValue={params.status ?? ''} className={FILTER_FIELD_CLASS}>
                  <option value="">Any</option>
                  {Object.entries(STATUSES).map(([value, { label }]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              ),
            },
            { label: 'Action', width: 11, hideLabel: true },
          ]}
        >
          {rows.map(({ order, customerName, workerName, items, totalAmountPaise }) => (
            <tr key={order.id} className="hover:bg-surface-muted">
              <td className="px-2 py-2.5 text-text-secondary tabular-nums max-md:order-2">{formatDate(order.order_date)}</td>
              <td className="px-2 py-2.5 font-medium break-words text-text">{customerName}</td>
              <td data-label="Items" className="px-2 py-2.5 text-text-secondary">
                {items.map((i) => (
                  <div key={i.productId}>
                    {i.productName} <span className="whitespace-nowrap">{formatQuantity(i.quantity, i.unit)}</span>
                  </div>
                ))}
              </td>
              <td data-label="Worker" className="px-2 py-2.5 text-text-secondary">{workerName}</td>
              <td className="px-2 py-2.5 font-semibold text-text tabular-nums max-md:order-1 max-md:text-right">
                {formatPaiseAsRupees(totalAmountPaise)}
              </td>
              <td className="px-2 py-2.5 max-md:order-3 max-md:text-right">
                <Badge {...STATUSES[statusOf(order)]} />
              </td>
              <td className="px-2 py-2.5 text-right max-md:order-9">
                <Link href={`/orders/${order.id}/print`} className={`inline-block ${buttonClass('info')}`}>
                  View
                </Link>
              </td>
              <RowToggle name={`the order of ${customerName}`} />
            </tr>
          ))}
        </ListTable>

        <TableFooter {...table} page={page} total={total} />
      </FilterForm>
    </div>
  );
}
