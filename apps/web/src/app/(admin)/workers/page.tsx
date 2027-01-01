import Link from 'next/link';
import type { ReactNode } from 'react';

import { formatDateTime, phoneSynced, todayInBusinessTimezone, whatsappNumber } from '@shreeram/shared';

import { FILTER_FIELD_CLASS, ListTable, matches, readTableState } from '@/components/data-table';
import { DialogButton } from '@/components/dialog-button';
import { ClearFiltersButton, FilterForm } from '@/components/filter-form';
import { LiveRefresh } from '@/components/live-refresh';
import { RowToggle } from '@/components/row-toggle';
import { Badge, buttonClass, EmptyState, PageHeader } from '@/components/ui';
import { listCustomers } from '@/lib/data/customers';
import { listDayReport } from '@/lib/data/day-report';
import { listReceivedRecords } from '@/lib/data/sync';
import { getPhoneSyncs, listRoutes, listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

import { createRouteAction, createWorkerAction } from './actions';
import { NewRouteForm } from './new-route-form';
import { NewWorkerForm } from './new-worker-form';
import { WorkerActiveButton, WorkerRouteSelect } from './worker-row-actions';

const WORKER_FILTERS = ['name', 'route', 'customers', 'today', 'phone', 'last', 'status'] as const;
const ROUTE_FILTERS = ['routeName', 'about', 'routeWorker'] as const;

const LIST_CLASS = 'overflow-clip rounded-lg border border-border bg-surface shadow-sm';

type Params = Partial<Record<(typeof WORKER_FILTERS)[number] | (typeof ROUTE_FILTERS)[number], string>>;
type PageProps = { searchParams: Promise<Params> };

export default async function WorkersPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const table = readTableState('/workers', params, { name: true }, 'name');
  const supabase = await createClient();
  const [workers, routes, customers, report, records, phones] = await Promise.all([
    listWorkers(supabase),
    listRoutes(supabase),
    listCustomers(supabase, { status: 'active' }),
    listDayReport(supabase, todayInBusinessTimezone()),
    listReceivedRecords(supabase, 200),
    getPhoneSyncs(supabase),
  ]);
  const active = workers.filter((w) => w.isActive);
  const isSynced = (workerId: string) => phoneSynced(phones.byWorker.get(workerId), phones.requestedAt);
  const assignedTo = (workerId: string) => customers.filter((c) => c.assigned_worker_id === workerId).length;
  const todayOf = (workerId: string) => report.filter((r) => r.workerId === workerId);
  const recorded = (rows: typeof report) => rows.filter((r) => r.delivery !== null).length;
  const lastRecord = (workerId: string) => records.find((r) => r.worker_id === workerId);
  const lastKind = (workerId: string) => {
    const last = lastRecord(workerId);
    if (!last) return 'none';
    return todayInBusinessTimezone(new Date(last.server_received_at)) === todayInBusinessTimezone() ? 'today' : 'earlier';
  };
  const shownWorkers = workers.filter(
    (w) =>
      (matches(w.fullName, params.name) || matches(w.phone, params.name)) &&
      (!params.route || (w.route?.id ?? 'none') === params.route) &&
      (!params.customers || assignedTo(w.id) > 0 === (params.customers === 'yes')) &&
      (!params.today || recorded(todayOf(w.id)) > 0 === (params.today === 'yes')) &&
      (!params.last || lastKind(w.id) === params.last) &&
      (!params.phone || (w.isActive && isSynced(w.id) === (params.phone === 'synced'))) &&
      (!params.status || w.isActive === (params.status === 'active')),
  );
  const workersOf = (routeId: string) => workers.filter((w) => w.route?.id === routeId);
  const shownRoutes = routes.filter(
    (r) =>
      matches(r.name, params.routeName) &&
      matches(r.description, params.about) &&
      (!params.routeWorker ||
        (params.routeWorker === 'none'
          ? workersOf(r.id).length === 0
          : workersOf(r.id).some((w) => w.id === params.routeWorker))),
  );
  const withoutWorker = customers.filter((c) => !c.assigned_worker_id).length;

  return (
    <div>
      <LiveRefresh />
      <PageHeader
        back
        title="Workers & Routes"
        description={`${active.length} active workers · ${active.filter((w) => isSynced(w.id)).length} of ${active.length} phones synced`}
        actions={
          <DialogButton label="Add worker" title="Add a worker">
            <p className="mb-4 text-sm text-text-secondary">
              The worker signs in to the worker app with this email and password.
            </p>
            <NewWorkerForm routes={routes} action={createWorkerAction} />
          </DialogButton>
        }
      />
      <div className="flex flex-col gap-8">
      <section>
        {withoutWorker > 0 ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning bg-warning-bg px-4 py-3">
            <p className="text-sm text-text">
              {withoutWorker} active {withoutWorker === 1 ? 'customer has' : 'customers have'} no worker, so no
              one sees their deliveries in the worker app.
            </p>
            <Link href="/customers?worker=none" className={`max-md:ml-auto ${buttonClass('info')}`}>
              Show them
            </Link>
          </div>
        ) : null}

        {workers.length === 0 ? (
          <EmptyState title="No worker accounts yet" />
        ) : (
          <FilterForm className={LIST_CLASS}>
            <KeptFilters names={ROUTE_FILTERS} params={params} />
            <ListTop
              count={shownWorkers.length}
              noun="worker"
              filtered={WORKER_FILTERS.some((f) => params[f])}
            >
              <select
                name="status"
                aria-label="Filter by status"
                defaultValue={params.status ?? ''}
                className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
              >
                <option value="">All workers</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
              </select>
            </ListTop>
            <ListTable
              table={table}
              empty={shownWorkers.length === 0 ? 'No workers match these filters' : null}
              columns={[
                {
                  label: 'Worker',
                  width: 16,
                  filter: (
                    <input name="name" aria-label="Filter by name or mobile" defaultValue={params.name} placeholder="Name or mobile" className={FILTER_FIELD_CLASS} />
                  ),
                },
                {
                  label: 'Route',
                  width: 12,
                  filter: (
                    <select name="route" aria-label="Filter by route" defaultValue={params.route ?? ''} className={FILTER_FIELD_CLASS}>
                      <option value="">All</option>
                      <option value="none">No route</option>
                      {routes.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  ),
                },
                {
                  label: 'Customers',
                  width: 11,
                  filter: (
                    <select name="customers" aria-label="Filter by customers" defaultValue={params.customers ?? ''} className={FILTER_FIELD_CLASS}>
                      <option value="">Any</option>
                      <option value="yes">Has customers</option>
                      <option value="no">None</option>
                    </select>
                  ),
                },
                {
                  label: 'Today',
                  width: 11,
                  filter: (
                    <select name="today" aria-label="Filter by today's records" defaultValue={params.today ?? ''} className={FILTER_FIELD_CLASS}>
                      <option value="">Any</option>
                      <option value="yes">Some recorded</option>
                      <option value="no">None recorded</option>
                    </select>
                  ),
                },
                {
                  label: 'Phone',
                  width: 12,
                  filter: (
                    <select name="phone" aria-label="Filter by phone sync" defaultValue={params.phone ?? ''} className={FILTER_FIELD_CLASS}>
                      <option value="">Any</option>
                      <option value="synced">Synced</option>
                      <option value="waiting">Yet to sync</option>
                    </select>
                  ),
                },
                {
                  label: 'Last record',
                  width: 12,
                  filter: (
                    <select name="last" aria-label="Filter by last record" defaultValue={params.last ?? ''} className={FILTER_FIELD_CLASS}>
                      <option value="">Any</option>
                      <option value="today">Today</option>
                      <option value="earlier">Earlier</option>
                      <option value="none">None lately</option>
                    </select>
                  ),
                },
                { label: 'Actions', width: 26, hideLabel: true },
              ]}
            >
              {shownWorkers.map((worker) => {
                const assigned = assignedTo(worker.id);
                const today = todayOf(worker.id);
                const phone = phones.byWorker.get(worker.id);
                const last = lastRecord(worker.id);
                return (
                  <tr key={worker.id}>
                    <td className="px-2 py-2.5 max-md:col-span-full">
                      <span className="flex flex-wrap items-center gap-2 font-medium text-text">
                        {worker.fullName}
                        <Badge
                          label={worker.isActive ? 'Active' : 'Inactive'}
                          tone={worker.isActive ? 'success' : 'neutral'}
                        />
                      </span>
                      <span className="text-text-secondary tabular-nums">{worker.phone ?? 'No phone number'}</span>
                    </td>
                    <td data-label="Route" className="px-2 py-2.5">
                      <WorkerRouteSelect worker={worker} routes={routes} />
                    </td>
                    <td data-label="Customers" className="px-2 py-2.5">
                      <Link href={`/customers?worker=${worker.id}`} className={`inline-block tabular-nums ${buttonClass('secondary')}`}>
                        {assigned}
                      </Link>
                    </td>
                    <td data-label="Today" className="px-2 py-2.5 text-text-secondary tabular-nums">
                      {recorded(today)} of {today.length} recorded
                    </td>
                    <td className="px-2 py-2.5 max-md:order-2">
                      {worker.isActive ? (
                        <Badge
                          label={isSynced(worker.id) ? 'Synced' : 'Yet to sync'}
                          tone={isSynced(worker.id) ? 'success' : 'warning'}
                        />
                      ) : null}
                      <span className="block text-text-secondary">
                        {phone ? formatDateTime(phone.synced_at) : 'No sync yet'}
                      </span>
                    </td>
                    <td data-label="Last record" className="px-2 py-2.5 text-text-secondary">
                      {last ? formatDateTime(last.server_received_at) : 'None lately'}
                    </td>
                    <td data-label="" className="px-2 py-2.5">
                      <div className="flex justify-end gap-2">
                        {worker.phone ? (
                          <a
                            href={`https://wa.me/${whatsappNumber(worker.phone)}`}
                            target="_blank"
                            rel="noreferrer"
                            className={buttonClass('secondary')}
                          >
                            WhatsApp
                          </a>
                        ) : null}
                        <WorkerActiveButton worker={worker} customers={assigned} />
                      </div>
                    </td>
                    <RowToggle name={worker.fullName} />
                  </tr>
                );
              })}
            </ListTable>
          </FilterForm>
        )}
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-text">Routes</h2>
          <DialogButton label="Add route" title="Add a route">
            <NewRouteForm action={createRouteAction} />
          </DialogButton>
        </div>
        {routes.length === 0 ? (
          <EmptyState title="No routes yet" />
        ) : (
          <FilterForm className={LIST_CLASS}>
            <KeptFilters names={WORKER_FILTERS} params={params} />
            <ListTop
              count={shownRoutes.length}
              noun="route"
              filtered={ROUTE_FILTERS.some((f) => params[f])}
            />
            <ListTable
              table={table}
              empty={shownRoutes.length === 0 ? 'No routes match these filters' : null}
              columns={[
                {
                  label: 'Route',
                  width: 25,
                  filter: (
                    <input name="routeName" aria-label="Filter by route name" defaultValue={params.routeName} placeholder="Search route" className={FILTER_FIELD_CLASS} />
                  ),
                },
                {
                  label: 'Description',
                  width: 45,
                  filter: (
                    <input name="about" aria-label="Filter by description" defaultValue={params.about} placeholder="Search description" className={FILTER_FIELD_CLASS} />
                  ),
                },
                {
                  label: 'Workers',
                  width: 30,
                  filter: (
                    <select name="routeWorker" aria-label="Filter by worker" defaultValue={params.routeWorker ?? ''} className={FILTER_FIELD_CLASS}>
                      <option value="">All</option>
                      <option value="none">No worker</option>
                      {workers.map((w) => (
                        <option key={w.id} value={w.id}>
                          {w.fullName}
                        </option>
                      ))}
                    </select>
                  ),
                },
              ]}
            >
              {shownRoutes.map((r) => (
                <tr key={r.id}>
                  <td className="px-2 py-2.5">
                    {/* Same box as customer names in the Customers list; not a link, so no hover. */}
                    <span className="inline-block rounded-md border border-border px-4 py-2 font-semibold text-text">
                      {r.name}
                    </span>
                  </td>
                  <td data-label="Description" className="px-2 py-2.5 text-text-secondary">{r.description ?? '—'}</td>
                  <td data-label="Workers" className="px-2 py-2.5 text-text-secondary">
                    {workersOf(r.id).map((w) => w.fullName).join(', ') || 'No worker'}
                  </td>
                </tr>
              ))}
            </ListTable>
          </FilterForm>
        )}
      </section>
      </div>
    </div>
  );
}

/** The other list's filters, so that filtering one list leaves the other as it is. */
function KeptFilters({ names, params }: { names: readonly (keyof Params)[]; params: Params }) {
  return names.map((name) => <input key={name} type="hidden" name={name} value={params[name] ?? ''} />);
}

function ListTop({
  count,
  noun,
  filtered,
  children,
}: {
  count: number;
  noun: string;
  filtered: boolean;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
      <p className="text-sm text-text-secondary" aria-live="polite">
        <span className="font-semibold text-text tabular-nums">{count}</span> {count === 1 ? noun : `${noun}s`}
        {filtered ? ' found' : ''}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {filtered ? <ClearFiltersButton /> : null}
        {children}
      </div>
    </div>
  );
}
