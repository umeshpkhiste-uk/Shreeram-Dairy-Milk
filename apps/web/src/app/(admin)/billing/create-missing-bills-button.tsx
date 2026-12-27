'use client';

import { startTransition, useActionState, useRef } from 'react';

import { formatBillingMonth } from '@shreeram/shared';

import { ErrorText, PrimaryButton, SecondaryButton } from '@/components/ui';

import { createMissingBillsAction } from './actions';

export function CreateMissingBillsButton({
  month,
  count,
  monthOver,
}: {
  month: string;
  /** Customers without a bill for the month. */
  count: number;
  monthOver: boolean;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, create, pending] = useActionState(
    async () => {
      const result = await createMissingBillsAction(month);
      if (!result.error) dialogRef.current?.close();
      return result;
    },
    { error: null, created: null },
  );
  const name = formatBillingMonth(month);

  return (
    <>
      {count > 0 ? (
        <PrimaryButton type="button" onClick={() => dialogRef.current?.showModal()}>
          Create all missing bills
        </PrimaryButton>
      ) : null}
      {state.created !== null && !pending ? (
        <p role="status" className="self-center text-sm font-medium text-success">
          {state.created === 0
            ? 'No bill created: nothing to charge'
            : `${state.created} ${state.created === 1 ? 'bill' : 'bills'} created`}
        </p>
      ) : null}
      <dialog
        ref={dialogRef}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-surface p-6 text-left text-text shadow-lg backdrop:bg-black/50"
      >
        <div className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">Create all missing bills for {name}?</h2>
          <p className="text-sm text-text-secondary">
            {count} {count === 1 ? 'customer has' : 'customers have'} no bill for {name}. A draft bill is
            created for each one who has something to charge. Nothing is sent to customers.
          </p>
          {monthOver ? null : (
            <p className="rounded-md bg-warning-bg px-3 py-2 text-sm text-warning">
              {name} is not over yet, so these bills charge only up to today. The remaining days are
              added when you generate each bill after the month ends.
            </p>
          )}
          {state.error ? <ErrorText message={state.error} /> : null}
          <div className="flex flex-wrap justify-end gap-3">
            <SecondaryButton type="button" disabled={pending} onClick={() => dialogRef.current?.close()}>
              Cancel
            </SecondaryButton>
            <PrimaryButton
              type="button"
              disabled={pending}
              onClick={() =>
                startTransition(() => {
                  create();
                })
              }
            >
              {pending ? 'Creating…' : 'Yes, create bills'}
            </PrimaryButton>
          </div>
        </div>
      </dialog>
    </>
  );
}
