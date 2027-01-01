'use client';

import { todayInBusinessTimezone, unitLabel } from '@shreeram/shared';
import { useActionState } from 'react';

import { ErrorText, PrimaryButton } from '@/components/ui';
import type { MilkTypeRow } from '@/lib/data/milk-types';

import type { RateActionState } from './actions';

export function RateForm({
  milkTypes,
  action,
}: {
  milkTypes: MilkTypeRow[];
  action: (state: RateActionState, formData: FormData) => Promise<RateActionState>;
}) {
  const [state, formAction, pending] = useActionState(action, { error: null });

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3 max-md:[&>label]:w-full">
      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        Product type
        <select
          name="milkTypeId"
          required
          className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        >
          {milkTypes.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name} ({unitLabel(m.unit)})
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        Price per L or Kg (₹)
        <input
          name="priceRupees"
          required
          placeholder="55.00"
          className="w-32 rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        Effective from
        <input
          name="effectiveFrom"
          type="date"
          required
          defaultValue={todayInBusinessTimezone()}
          className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        />
      </label>
      <PrimaryButton type="submit" disabled={pending} className="ml-auto">
        {pending ? 'Saving…' : 'Set rate'}
      </PrimaryButton>
      {state.error ? <ErrorText message={state.error} /> : null}
    </form>
  );
}
