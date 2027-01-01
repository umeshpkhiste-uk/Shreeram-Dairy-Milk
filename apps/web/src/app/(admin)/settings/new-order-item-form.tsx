'use client';

import { useActionState, useRef } from 'react';

import { suggestMarathiName } from '@shreeram/shared';

import { ErrorText, PrimaryButton } from '@/components/ui';

import type { SettingsActionState } from './actions';

export function NewOrderItemForm({
  action,
}: {
  action: (state: SettingsActionState, formData: FormData) => Promise<SettingsActionState>;
}) {
  const [state, formAction, pending] = useActionState(action, { error: null });
  const marathiRef = useRef<HTMLInputElement>(null);
  const lastSuggestion = useRef('');

  // Fill the Marathi box as the name is typed, unless the admin wrote their own.
  function suggestMarathi(name: string) {
    const box = marathiRef.current;
    if (!box || (box.value !== '' && box.value !== lastSuggestion.current)) return;
    lastSuggestion.current = suggestMarathiName(name);
    box.value = lastSuggestion.current;
  }

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3 max-md:[&>label]:w-full">
      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        Name
        <input
          name="name"
          required
          onChange={(e) => suggestMarathi(e.target.value)}
          className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        Marathi name
        <input
          ref={marathiRef}
          name="nameMr"
          required
          lang="mr"
          placeholder="गाईचे दूध"
          className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        Unit
        <select
          name="unit"
          required
          defaultValue="kg"
          className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        >
          <option value="litre">Litre</option>
          <option value="kg">Kg</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        Price per unit (₹)
        <input
          name="priceRupees"
          required
          placeholder="55.00"
          className="w-36 rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        />
      </label>
      <PrimaryButton type="submit" disabled={pending} className="ml-auto">
        {pending ? 'Adding…' : 'Add item'}
      </PrimaryButton>
      {state.error ? <ErrorText message={state.error} /> : null}
    </form>
  );
}
