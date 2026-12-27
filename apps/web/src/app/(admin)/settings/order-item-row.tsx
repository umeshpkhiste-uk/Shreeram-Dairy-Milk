'use client';

import { useActionState, useState, useTransition } from 'react';

import { formatPaiseAsRupees } from '@shreeram/shared';

import { ActionForm } from '@/components/action-form';
import { Badge, DangerButton, ErrorText, PrimaryButton, SecondaryButton, WarningButton } from '@/components/ui';
import type { ProductRow } from '@/lib/data/products';

import {
  deleteOrderItemAction,
  setOrderItemActiveAction,
  updateOrderItemMarathiAction,
  updateOrderItemPriceAction,
  type DeleteOrderItemState,
} from './actions';

export function OrderItemRow({ product }: { product: ProductRow }) {
  const boundUpdatePrice = updateOrderItemPriceAction.bind(null, product.id);
  const [state, formAction, pending] = useActionState(boundUpdatePrice, { error: null });
  const [mrState, mrFormAction, mrPending] = useActionState(
    updateOrderItemMarathiAction.bind(null, product.id),
    { error: null },
  );
  const [deletePending, startTransition] = useTransition();
  const [deleteResult, setDeleteResult] = useState<DeleteOrderItemState | null>(null);
  // An inline confirm instead of window.confirm — a native confirm() dialog
  // blocks the main thread for however long the admin takes to respond,
  // which shows up as a multi-second "blocked UI" / bad-INP warning even
  // though the actual delete is instant.
  const [confirming, setConfirming] = useState(false);

  function handleConfirmDelete() {
    setConfirming(false);
    startTransition(async () => {
      setDeleteResult(await deleteOrderItemAction(product.id));
    });
  }

  const unitLabel = product.unit === 'litre' ? 'L' : 'Kg';

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b border-border py-3 last:border-0">
      <div className="flex items-center gap-2">
        <span className="font-medium text-text">
          {product.name}
          {product.name_mr ? ` (${product.name_mr})` : ''} ({unitLabel})
        </span>
        <Badge label={product.is_active ? 'Active' : 'Inactive'} tone={product.is_active ? 'success' : 'neutral'} />
        <span className="text-sm text-text-secondary">
          Current: {formatPaiseAsRupees(product.price_paise)}/{unitLabel}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <form action={mrFormAction} className="flex items-center gap-2">
          <input
            name="nameMr"
            lang="mr"
            defaultValue={product.name_mr ?? ''}
            placeholder="Marathi name"
            className="w-36 rounded-md border border-border bg-surface px-2 py-1 text-sm text-text outline-none focus:border-primary"
          />
          <PrimaryButton type="submit" disabled={mrPending}>
            {mrPending ? 'Saving…' : 'Save Marathi'}
          </PrimaryButton>
        </form>
        <form action={formAction} className="flex items-center gap-2">
          <input
            name="priceRupees"
            placeholder={`Item New Price (₹/${unitLabel})`}
            className="w-44 rounded-md border border-border bg-surface px-2 py-1 text-sm text-text outline-none focus:border-primary"
          />
          <PrimaryButton type="submit" disabled={pending}>
            {pending ? 'Saving…' : 'Update price'}
          </PrimaryButton>
        </form>
        <ActionForm action={setOrderItemActiveAction.bind(null, product.id, !product.is_active)}>
          <WarningButton type="submit">{product.is_active ? 'Turn off' : 'Turn on'}</WarningButton>
        </ActionForm>
        {confirming ? (
          <>
            <span className="text-sm text-text-secondary">
              Delete &ldquo;{product.name}&rdquo;? This permanently removes it from the database.
            </span>
            <DangerButton type="button" disabled={deletePending} onClick={handleConfirmDelete}>
              {deletePending ? 'Deleting…' : 'Yes, delete'}
            </DangerButton>
            <SecondaryButton type="button" disabled={deletePending} onClick={() => setConfirming(false)}>
              Cancel
            </SecondaryButton>
          </>
        ) : (
          <DangerButton type="button" onClick={() => setConfirming(true)}>
            Delete
          </DangerButton>
        )}
      </div>
      {state.error ? <ErrorText message={state.error} /> : null}
      {mrState.error ? <ErrorText message={mrState.error} /> : null}
      {deleteResult?.error ? <ErrorText message={deleteResult.error} /> : null}
    </li>
  );
}
