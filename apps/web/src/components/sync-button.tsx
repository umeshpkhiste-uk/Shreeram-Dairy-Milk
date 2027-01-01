'use client';

import { useActionState } from 'react';

import { ErrorText, PrimaryButton } from '@/components/ui';

export type SyncState = { error: string | null; message: string | null };

/** Recounts the bills up to today and tells the workers' phones to read the latest data. */
export function SyncButton({ action }: { action: (state: SyncState) => Promise<SyncState> }) {
  const [state, formAction, pending] = useActionState(action, { error: null, message: null });
  return (
    <form action={formAction} className="flex flex-col items-end gap-1">
      <PrimaryButton type="submit" disabled={pending}>
        {pending ? 'Syncing…' : 'Sync now'}
      </PrimaryButton>
      {state.error ? <ErrorText message={state.error} /> : null}
      {!pending && state.message ? (
        <p role="status" className="max-w-xs text-right text-sm text-text-secondary">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
