'use client';

import { useActionState, useRef } from 'react';

import { DangerButton, ErrorText, SecondaryButton } from '@/components/ui';

import { deleteBillAction, type ActionState } from './actions';

export function DeleteBillButton({ billId, billNumber }: { billId: string; billNumber?: string }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [state, formAction, pending] = useActionState<ActionState>(async () => {
    const result = await deleteBillAction(billId);
    if (!result.error) dialogRef.current?.close();
    return result;
  }, { error: null });

  return (
    <>
      <DangerButton type="button" onClick={() => dialogRef.current?.showModal()}>
        Delete
      </DangerButton>
      <dialog
        ref={dialogRef}
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-surface p-6 text-left text-text shadow-lg backdrop:bg-black/50"
      >
        <form action={formAction} className="flex flex-col gap-4">
          <h2 className="text-lg font-semibold">{billNumber ? `Delete bill ${billNumber}?` : 'Delete this bill?'}</h2>
          <p className="text-sm text-danger">
            This permanently deletes the bill and every payment recorded on it. This can&rsquo;t be
            undone.
          </p>
          {state.error ? <ErrorText message={state.error} /> : null}
          {/* Cancel first: the dialog focuses it, so Enter is the safe choice. */}
          <div className="flex flex-wrap justify-end gap-3">
            <SecondaryButton type="button" disabled={pending} onClick={() => dialogRef.current?.close()}>
              Cancel
            </SecondaryButton>
            <DangerButton type="submit" disabled={pending}>
              {pending ? 'Deleting…' : 'Yes, delete bill'}
            </DangerButton>
          </div>
        </form>
      </dialog>
    </>
  );
}
