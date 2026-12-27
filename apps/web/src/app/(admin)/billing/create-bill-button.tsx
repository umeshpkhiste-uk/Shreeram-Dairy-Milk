'use client';

import { startTransition, useActionState } from 'react';

import { ErrorText, PrimaryButton } from '@/components/ui';

import { createDraftBillAction, type ActionState } from './actions';

/** Not a form: the billing list already sits inside its filter form. */
export function CreateBillButton({ customerId, month }: { customerId: string; month: string }) {
  const [state, create, pending] = useActionState<ActionState>(
    () => createDraftBillAction(customerId, month),
    { error: null },
  );
  return (
    <>
      <PrimaryButton type="button" disabled={pending} onClick={() => startTransition(create)}>
        {pending ? 'Creating…' : 'Create bill'}
      </PrimaryButton>
      {state?.error ? (
        <div className="mt-2 text-left">
          <ErrorText message={state.error} />
        </div>
      ) : null}
    </>
  );
}
