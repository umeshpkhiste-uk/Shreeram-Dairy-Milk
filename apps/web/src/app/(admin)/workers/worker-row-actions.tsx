'use client';

import { useRef, useState, useTransition } from 'react';

import { ErrorText, PrimaryButton, SecondaryButton, WarningButton } from '@/components/ui';
import type { RouteRow, WorkerSummary } from '@/lib/data/workers';

import { assignWorkerRouteAction, setWorkerActiveAction } from './actions';

export function WorkerRouteSelect({ worker, routes }: { worker: WorkerSummary; routes: RouteRow[] }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <>
      <select
        aria-label={`Route of ${worker.fullName}`}
        defaultValue={worker.route?.id ?? ''}
        disabled={pending}
        onChange={(e) => {
          const select = e.currentTarget;
          startTransition(async () => {
            const result = await assignWorkerRouteAction(worker.id, select.value || null);
            setError(result.error);
            // Not saved: show the route the worker still has.
            if (result.error) select.value = worker.route?.id ?? '';
          });
        }}
        className="w-full rounded-md max-md:w-44 border border-border bg-surface px-2 py-2 text-sm text-text outline-none focus:border-primary"
      >
        <option value="">No route</option>
        {routes.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
      {error ? <ErrorText message={error} /> : null}
    </>
  );
}

export function WorkerActiveButton({ worker, customers }: { worker: WorkerSummary; customers: number }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function setActive(isActive: boolean) {
    startTransition(async () => {
      const result = await setWorkerActiveAction(worker.id, isActive);
      setError(result.error);
      if (!result.error) dialogRef.current?.close();
    });
  }

  if (!worker.isActive) {
    return (
      <>
        <PrimaryButton type="button" disabled={pending} onClick={() => setActive(true)}>
          Reactivate
        </PrimaryButton>
        {error ? <ErrorText message={error} /> : null}
      </>
    );
  }

  return (
    <>
      <WarningButton type="button" onClick={() => dialogRef.current?.showModal()}>
        Deactivate
      </WarningButton>
      <dialog
        ref={dialogRef}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-surface p-6 text-left text-text shadow-lg backdrop:bg-black/50"
      >
        <div className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Deactivate {worker.fullName}?</h2>
          <p className="text-sm text-text-secondary">
            {worker.fullName} can no longer use the worker app. You can reactivate the account later.
          </p>
          {customers > 0 ? (
            <p className="rounded-md bg-warning-bg px-3 py-2 text-sm text-warning">
              {customers} {customers === 1 ? 'customer is' : 'customers are'} still assigned to this
              worker. Give them another worker, or their deliveries won&rsquo;t be recorded.
            </p>
          ) : null}
          {error ? <ErrorText message={error} /> : null}
          {/* Cancel first: the dialog focuses it, so Enter is the safe choice. */}
          <div className="flex flex-wrap justify-end gap-3">
            <SecondaryButton type="button" disabled={pending} onClick={() => dialogRef.current?.close()}>
              Cancel
            </SecondaryButton>
            <WarningButton type="button" disabled={pending} onClick={() => setActive(false)}>
              {pending ? 'Saving…' : 'Yes, deactivate'}
            </WarningButton>
          </div>
        </div>
      </dialog>
    </>
  );
}
