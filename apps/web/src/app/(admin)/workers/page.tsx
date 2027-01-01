import Link from 'next/link';

import { formatDateTime, phoneSynced, todayInBusinessTimezone, whatsappNumber } from '@shreeram/shared';

import { DialogButton } from '@/components/dialog-button';
import { LiveRefresh } from '@/components/live-refresh';
import { Badge, buttonClass, EmptyState, PageHeader, Table } from '@/components/ui';
import { listCustomers } from '@/lib/data/customers';
import { listDayReport } from '@/lib/data/day-report';
import { listReceivedRecords } from '@/lib/data/sync';
import { getPhoneSyncs, listRoutes, listWorkers } from '@/lib/data/workers';
import { createClient } from '@/lib/supabase/server';

import { createRouteAction, createWorkerAction } from './actions';
import { NewRouteForm } from './new-route-form';
import { NewWorkerForm } from './new-worker-form';
import { WorkerActiveButton, WorkerRouteSelect } from './worker-row-actions';

const HEAD_CLASS = 'bg-surface-muted text-xs font-medium uppercase text-text-secondary';

export default async function WorkersPage() {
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
  const withoutWorker = customers.filter((c) => !c.assigned_worker_id).length;

  return (
    <div className="flex flex-col gap-8">
      <LiveRefresh />
      <section>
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

        {withoutWorker > 0 ? (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning bg-warning-bg px-4 py-3">
            <p className="text-sm text-text">
              {withoutWorker} active {withoutWorker === 1 ? 'customer has' : 'customers have'} no worker, so no
              one sees their deliveries in the worker app.
            </p>
            <Link href="/customers?worker=none" className={buttonClass('info')}>
              Show them
            </Link>
          </div>
        ) : null}

        {workers.length === 0 ? (
          <EmptyState title="No worker accounts yet" />
        ) : (
          <Table>
            <thead className={HEAD_CLASS}>
              <tr>
                <th className="px-3 py-3">Worker</th>
                <th className="w-40 px-3 py-3">Route</th>
                <th className="px-3 py-3">Customers</th>
                <th className="px-3 py-3">Today</th>
                <th className="px-3 py-3">Phone</th>
                <th className="px-3 py-3">Last record</th>
                <th className="px-3 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {workers.map((worker) => {
                const assigned = customers.filter((c) => c.assigned_worker_id === worker.id).length;
                const today = report.filter((r) => r.workerId === worker.id);
                const phone = phones.byWorker.get(worker.id);
                const last = records.find((r) => r.worker_id === worker.id);
                return (
                  <tr key={worker.id}>
                    <td className="px-3 py-3">
                      <span className="flex flex-wrap items-center gap-2 font-medium text-text">
                        {worker.fullName}
                        <Badge
                          label={worker.isActive ? 'Active' : 'Inactive'}
                          tone={worker.isActive ? 'success' : 'neutral'}
                        />
                      </span>
                      <span className="text-text-secondary tabular-nums">{worker.phone ?? 'No phone number'}</span>
                    </td>
                    <td className="px-3 py-3">
                      <WorkerRouteSelect worker={worker} routes={routes} />
                    </td>
                    <td className="px-3 py-3">
                      <Link href={`/customers?worker=${worker.id}`} className={`inline-block tabular-nums ${buttonClass('secondary')}`}>
                        {assigned}
                      </Link>
                    </td>
                    <td className="px-3 py-3 text-text-secondary tabular-nums">
                      {today.filter((r) => r.delivery !== null).length} of {today.length} recorded
                    </td>
                    <td className="px-3 py-3">
                      {worker.isActive ? (
                        <Badge
                          label={isSynced(worker.id) ? 'Synced' : 'Yet to sync'}
                          tone={isSynced(worker.id) ? 'success' : 'warning'}
                        />
                      ) : null}
                      <span className="block whitespace-nowrap text-text-secondary">
                        {phone ? formatDateTime(phone.synced_at) : 'No sync yet'}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-text-secondary">
                      {last ? formatDateTime(last.server_received_at) : 'None lately'}
                    </td>
                    <td className="px-3 py-3">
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
                  </tr>
                );
              })}
            </tbody>
          </Table>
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
          <Table>
            <thead className={HEAD_CLASS}>
              <tr>
                <th className="px-3 py-3">Route</th>
                <th className="px-3 py-3">Description</th>
                <th className="px-3 py-3">Workers</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {routes.map((r) => (
                <tr key={r.id}>
                  <td className="px-3 py-3">
                    {/* Same box as customer names in the Customers list; not a link, so no hover. */}
                    <span className="inline-block rounded-md border border-border px-4 py-2 font-semibold text-text">
                      {r.name}
                    </span>
                  </td>
                  <td className="px-3 py-3 text-text-secondary">{r.description ?? '—'}</td>
                  <td className="px-3 py-3 text-text-secondary">
                    {workers.filter((w) => w.route?.id === r.id).map((w) => w.fullName).join(', ') || 'No worker'}
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </section>
    </div>
  );
}
