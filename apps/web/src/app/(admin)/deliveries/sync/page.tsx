import Link from 'next/link';

import { formatDate, formatDateTime, formatQuantity, todayInBusinessTimezone } from '@shreeram/shared';

import { ActionForm } from '@/components/action-form';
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
import { Badge, buttonClass, Card, PageHeader, WarningButton } from '@/components/ui';
import { listCustomers } from '@/lib/data/customers';
import { listAllMilkTypes } from '@/lib/data/milk-types';
import { listReceivedRecords, listSyncFailures } from '@/lib/data/sync';
import { listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';


import { dismissSyncFailureAction } from './actions';

const STATUS_LABEL: Record<string, string> = {
  completed: 'Delivered',
  partial: 'Partial',
  missed: 'Missed',
  skipped: 'Customer informed',
};

function dateInIndia(iso: string): string {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

const FILTERS = ['date', 'name', 'product', 'status', 'quantity', 'workerId', 'kind', 'received'] as const;

type Params = Partial<Record<(typeof FILTERS)[number] | 'sort' | 'per' | 'page', string>>;

/** What workers' phones sent, when, and what could not be saved. */
export default async function WorkerSyncPage({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const supabase = await createClient();
  const [failures, records, workers, customers, milkTypes] = await Promise.all([
    listSyncFailures(supabase),
    listReceivedRecords(supabase, 200),
    listWorkers(supabase),
    listCustomers(supabase, { status: 'all' }),
    listAllMilkTypes(supabase),
  ]);
  const workerName = new Map(workers.map((w) => [w.id, w.fullName]));
  const customerName = new Map(customers.map((c) => [c.id, c.full_name]));
  const productById = new Map(milkTypes.map((m) => [m.id, m]));
  const lastReceived = new Map<string, string>();
  for (const r of records) {
    if (!lastReceived.has(r.worker_id)) lastReceived.set(r.worker_id, r.server_received_at);
  }

  const kindOf = (r: (typeof records)[number]) =>
    r.conflict ? 'conflict' : dateInIndia(r.server_received_at) > String(r.payload.delivery_date) ? 'late' : 'on_time';
  const table = readTableState(
    '/deliveries/sync',
    { ...params, sort: params.sort ?? '-received' },
    { received: true, date: true, name: true },
    'received',
  );
  const { rows, total, page } = pageOf(
    records.filter(
      (r) =>
        matches(customerName.get(r.customer_id) ?? null, params.name) &&
        (!params.product || r.payload.milk_type_id === params.product) &&
        (!params.date || r.payload.delivery_date === params.date) &&
        (!params.received || dateInIndia(r.server_received_at) === params.received) &&
        (!params.quantity || Number(r.payload.delivered_quantity_ml) === Number(params.quantity)) &&
        (!params.status || r.payload.status === params.status) &&
        (!params.workerId || r.worker_id === params.workerId) &&
        (!params.kind || kindOf(r) === params.kind),
    ),
    table,
    (r) =>
      table.sort.by === 'name'
        ? (customerName.get(r.customer_id) ?? '')
        : table.sort.by === 'date'
          ? String(r.payload.delivery_date)
          : r.server_received_at,
  );
  const today = todayInBusinessTimezone();
  const filtered = FILTERS.some((f) => params[f]);

  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <PageHeader
        back="/deliveries"
        title="Worker sync"
        description="What workers’ phones sent. A record that is still only on a phone shows here after that phone syncs."
      />

      {failures.length > 0 ? (
        <Card className="border-danger">
          <h2 className="mb-3 text-lg font-semibold text-danger">Not saved</h2>
          <p className="mb-4 text-sm text-text-secondary">
            These are still on the worker&rsquo;s phone, which tries again every few hours. Bills
            treat these days as if nothing was recorded. If one can&rsquo;t be corrected, adjust the
            bill and dismiss it.
          </p>
          <ul className="flex flex-col gap-4">
            {failures.map((f) => {
              const p = f.payload as Record<string, string | number | null>;
              const product = productById.get(String(p.milkTypeId));
              return (
                <li key={f.event_id} className="flex flex-wrap items-start justify-between gap-3 text-sm">
                  <div>
                    <p className="font-medium text-text">
                      {customerName.get(String(p.customerId)) ?? 'Customer'} · {formatDate(String(p.deliveryDate))} ·{' '}
                      {product?.name ?? 'Product'} ·{' '}
                      {STATUS_LABEL[String(p.status)] ?? String(p.status)}{' '}
                      {formatQuantity(Number(p.deliveredQuantityMl ?? 0), product?.unit)}
                    </p>
                    <p className="text-text-secondary">
                      {workerName.get(f.worker_id) ?? 'Worker'}, reported {formatDateTime(f.reported_at)}
                    </p>
                    <p className="text-danger">{f.error}</p>
                  </div>
                  <ActionForm action={dismissSyncFailureAction.bind(null, f.event_id)}>
                    <WarningButton type="submit">Dismiss</WarningButton>
                  </ActionForm>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <section>
        <h2 className="mb-3 text-lg font-semibold text-text">Last record from each worker</h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {workers.map((w) => {
            const last = lastReceived.get(w.id);
            const syncedToday = last && dateInIndia(last) === today;
            return (
              <li key={w.id} className="rounded-lg border border-border bg-surface p-4 text-sm shadow-sm">
                <p className="flex flex-wrap items-center justify-between gap-2 font-medium text-text">
                  {w.fullName}
                  {w.isActive ? (
                    <Badge label={syncedToday ? 'Synced today' : 'Not today'} tone={syncedToday ? 'success' : 'warning'} />
                  ) : (
                    <Badge label="Inactive" />
                  )}
                </p>
                <p className="mt-1 text-text-secondary">{last ? formatDateTime(last) : 'Nothing received lately'}</p>
              </li>
            );
          })}
        </ul>
      </section>

      <FilterForm className="overflow-clip rounded-lg border border-border bg-surface shadow-sm">
        <input type="hidden" name="sort" value={params.sort ?? ''} />
        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
          <p className="text-sm text-text-secondary" aria-live="polite">
            <span className="font-semibold text-text tabular-nums">{total}</span>{' '}
            {filtered ? 'found in the latest 200 records' : 'latest records'}
          </p>
          {filtered ? <ClearFiltersButton keep={['per']} /> : null}
        </div>

        <ListTable
          table={table}
          empty={rows.length === 0 ? (filtered ? 'No records match these filters' : 'Nothing received yet') : null}
          columns={[
            {
              label: 'Delivery date',
              width: 15,
              sortBy: 'date',
              descendingFirst: true,
              filter: (
                <input type="date" name="date" max={today} aria-label="Filter by delivery date" defaultValue={params.date} className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Customer',
              width: 18,
              sortBy: 'name',
              filter: (
                <input name="name" aria-label="Filter by customer" defaultValue={params.name} placeholder="Search name" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Product',
              width: 15,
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
              label: 'Record',
              width: 15,
              filter: (
                <div className="flex flex-col gap-1">
                  <select name="status" aria-label="Filter by record" defaultValue={params.status ?? ''} className={FILTER_FIELD_CLASS}>
                    <option value="">Any</option>
                    {Object.entries(STATUS_LABEL).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <select name="quantity" aria-label="Filter by quantity" defaultValue={params.quantity ?? ''} className={FILTER_FIELD_CLASS}>
                    <option value="">Any quantity</option>
                    <QuantityOptions items={records.map((r) => ({
                        quantity: Number(r.payload.delivered_quantity_ml),
                        unit: productById.get(String(r.payload.milk_type_id))?.unit,
                      }))} />
                  </select>
                </div>
              ),
            },
            {
              label: 'Worker',
              width: 13.5,
              filter: (
                <select name="workerId" aria-label="Filter by worker" defaultValue={params.workerId ?? ''} className={FILTER_FIELD_CLASS}>
                  <option value="">All</option>
                  {workers.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.fullName}
                    </option>
                  ))}
                </select>
              ),
            },
            {
              label: 'Received',
              width: 23.5,
              sortBy: 'received',
              descendingFirst: true,
              filter: (
                <div className="flex flex-col gap-1">
                  <select name="kind" aria-label="Filter by when it arrived" defaultValue={params.kind ?? ''} className={FILTER_FIELD_CLASS}>
                    <option value="">Any</option>
                    <option value="on_time">Same day</option>
                    <option value="late">Synced late</option>
                    <option value="conflict">Conflict</option>
                  </select>
                  <input type="date" name="received" max={today} aria-label="Filter by date received" defaultValue={params.received} className={FILTER_FIELD_CLASS} />
                </div>
              ),
            },
          ]}
        >
          {rows.map((r) => {
            const date = String(r.payload.delivery_date);
            const product = productById.get(String(r.payload.milk_type_id));
            const kind = kindOf(r);
            return (
              <tr key={r.id} className="hover:bg-surface-muted">
                <td className="px-2 py-2.5 max-md:order-1">
                  <Link
                    href={`/deliveries/${r.customer_id}?month=${date.slice(0, 7)}-01&day=${date}`}
                    className={`inline-block ${buttonClass('secondary')}`}
                  >
                    {formatDate(date)}
                  </Link>
                </td>
                <td className="px-2 py-2.5 font-medium text-text">{customerName.get(r.customer_id) ?? 'Customer'}</td>
                <td data-label="Product" className="px-2 py-2.5 text-text-secondary">{product?.name ?? 'Product'}</td>
                <td data-label="Record" className="px-2 py-2.5 text-text">
                  {STATUS_LABEL[String(r.payload.status)] ?? String(r.payload.status)}{' '}
                  {formatQuantity(Number(r.payload.delivered_quantity_ml), product?.unit)}
                  {r.event_type === 'corrected' ? ' (correction)' : ''}
                </td>
                <td data-label="Worker" className="px-2 py-2.5 text-text-secondary">{workerName.get(r.worker_id) ?? 'Worker'}</td>
                <td className="px-2 py-2.5 text-text-secondary max-md:order-11 max-md:col-span-full">
                  {formatDateTime(r.server_received_at)}{' '}
                  {kind === 'conflict' ? (
                    <Badge label="Conflict" tone="danger" />
                  ) : kind === 'late' ? (
                    <Badge label="Synced late" tone="warning" />
                  ) : null}
                  <span className="block text-xs">Recorded {formatDateTime(r.device_recorded_at)}</span>
                </td>
              </tr>
            );
          })}
        </ListTable>

        <TableFooter {...table} page={page} total={total} />
      </FilterForm>
    </div>
  );
}
