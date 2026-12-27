'use client';

import { startTransition, useActionState, useRef } from 'react';

import { ErrorText, PrimaryButton, SecondaryButton } from '@/components/ui';

import type { BulkBillState } from './actions';

/** A button for many bills at once, with a confirmation pop-up. */
export function BulkBillsButton({
  label,
  title,
  description,
  warning,
  confirmLabel,
  doneWord,
  show,
  action,
}: {
  label: string;
  title: string;
  description: string;
  warning: string | null;
  confirmLabel: string;
  /** Said after the number of bills, e.g. "created". */
  doneWord: string;
  /** False when there is nothing left to do; the result of the last run stays. */
  show: boolean;
  action: () => Promise<BulkBillState>;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, run, pending] = useActionState<BulkBillState>(
    async () => {
      const result = await action();
      if (!result.error) dialogRef.current?.close();
      return result;
    },
    { error: null, count: null },
  );

  return (
    <>
      {show ? (
        <PrimaryButton type="button" onClick={() => dialogRef.current?.showModal()}>
          {label}
        </PrimaryButton>
      ) : null}
      {state.count !== null && !pending ? (
        <p role="status" className="self-center text-sm font-medium text-success">
          {state.count === 0 ? `No bills ${doneWord}` : `${state.count} ${state.count === 1 ? 'bill' : 'bills'} ${doneWord}`}
        </p>
      ) : null}
      <dialog
        ref={dialogRef}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-surface p-6 text-left text-text shadow-lg backdrop:bg-black/50"
      >
        <div className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="text-sm text-text-secondary">{description}</p>
          {warning ? (
            <p className="rounded-md bg-warning-bg px-3 py-2 text-sm text-warning">{warning}</p>
          ) : null}
          {state.error ? <ErrorText message={state.error} /> : null}
          <div className="flex flex-wrap justify-end gap-3">
            <SecondaryButton type="button" disabled={pending} onClick={() => dialogRef.current?.close()}>
              Cancel
            </SecondaryButton>
            <PrimaryButton
              type="button"
              disabled={pending}
              onClick={() => startTransition(run)}
            >
              {pending ? 'Please wait…' : confirmLabel}
            </PrimaryButton>
          </div>
        </div>
      </dialog>
    </>
  );
}
