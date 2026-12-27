'use client';

import { startTransition, useActionState } from 'react';

import { closeDialog } from '@/components/dialog-button';
import { ErrorText, PrimaryButton } from '@/components/ui';

import type { RouteActionState } from './actions';

export function NewRouteForm({
  action,
}: {
  action: (state: RouteActionState, formData: FormData) => Promise<RouteActionState>;
}) {
  const [state, formAction, pending] = useActionState(
    async (previous: RouteActionState, form: HTMLFormElement) => {
      const result = await action(previous, new FormData(form));
      if (!result.error) closeDialog(form);
      return result;
    },
    { error: null },
  );

  return (
    <form
      // Not `action`: React would clear everything typed when it is refused.
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        startTransition(() => formAction(form));
      }}
      className="flex flex-col gap-4"
    >
      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        Route name
        <input
          name="name"
          required
          className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        Description (optional)
        <input
          name="description"
          className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        />
      </label>
      <PrimaryButton type="submit" disabled={pending} className="self-end">
        {pending ? 'Adding…' : 'Add route'}
      </PrimaryButton>
      {state.error ? <ErrorText message={state.error} /> : null}
    </form>
  );
}
