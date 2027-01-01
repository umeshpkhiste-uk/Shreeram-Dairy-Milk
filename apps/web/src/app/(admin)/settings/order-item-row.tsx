'use client';

import { useActionState, useRef } from 'react';

import { formatPaiseAsRupees } from '@shreeram/shared';

import { ActionForm } from '@/components/action-form';
import { RowToggle } from '@/components/row-toggle';
import { Badge, DangerButton, ErrorText, PrimaryButton, SecondaryButton, WarningButton } from '@/components/ui';
import type { ProductRow } from '@/lib/data/products';

import {
  deleteOrderItemAction,
  setOrderItemActiveAction,
  updateOrderItemPriceAction,
  type DeleteOrderItemState,
} from './actions';

export function OrderItemRow({ product }: { product: ProductRow }) {
  const [priceState, priceAction, pricePending] = useActionState(
    updateOrderItemPriceAction.bind(null, product.id),
    { error: null },
  );
  const [deleteState, deleteAction, deletePending] = useActionState<DeleteOrderItemState>(
    () => deleteOrderItemAction(product.id),
    { error: null },
  );
  const deleteDialog = useRef<HTMLDialogElement>(null);
  const unitLabel = product.unit === 'litre' ? 'L' : 'Kg';

  return (
    <tr className="hover:bg-surface-muted">
      <td className="px-4 py-3">
        <div className="flex flex-col items-start gap-1">
          <span className="font-medium text-text">{product.name}</span>
          <Badge label={product.is_active ? 'Active' : 'Inactive'} tone={product.is_active ? 'success' : 'neutral'} />
        </div>
      </td>
      <td data-label="Marathi name" className="px-4 py-3">
        <input
          readOnly
          lang="mr"
          aria-label={`Marathi name of ${product.name}`}
          value={product.name_mr ?? ''}
          className="w-32 cursor-default rounded-md border border-border bg-surface-muted px-3 py-2 text-sm text-text outline-none"
        />
      </td>
      <td className="px-4 py-3 max-md:order-10 max-md:col-span-full">
        <form action={priceAction} className="flex items-center gap-2 max-md:gap-1 max-md:[&>button]:ml-auto">
          <span className="text-text-secondary">₹</span>
          <input
            // Remounts with the new price once it is saved.
            key={product.price_paise}
            name="priceRupees"
            required
            inputMode="decimal"
            aria-label={`Price of ${product.name} per ${unitLabel}`}
            defaultValue={formatPaiseAsRupees(product.price_paise).replace('₹', '')}
            className="w-20 rounded-md md:w-24 border border-border bg-surface px-3 max-md:px-1 py-2 text-right text-sm text-text outline-none focus:border-primary"
          />
          <span className="w-6 text-text-secondary">/{unitLabel}</span>
          <PrimaryButton type="submit" disabled={pricePending}>
            {pricePending ? 'Saving…' : 'Update price'}
          </PrimaryButton>
        </form>
        {priceState.error ? <ErrorText message={priceState.error} /> : null}
      </td>
      <td data-label="" className="px-4 py-3">
        <div className="flex justify-end gap-2">
          <ActionForm action={setOrderItemActiveAction.bind(null, product.id, !product.is_active)}>
            <WarningButton type="submit">{product.is_active ? 'Turn off' : 'Turn on'}</WarningButton>
          </ActionForm>
          <DangerButton type="button" onClick={() => deleteDialog.current?.showModal()}>
            Delete
          </DangerButton>
        </div>
        <dialog
          ref={deleteDialog}
          className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-surface p-6 text-left text-text shadow-lg backdrop:bg-black/50"
        >
          <form action={deleteAction} className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold">Delete {product.name}?</h2>
            <p className="text-sm text-danger">
              This permanently removes the item, and its line in any unpaid past order. This
              can&rsquo;t be undone.
            </p>
            {deleteState.error ? <ErrorText message={deleteState.error} /> : null}
            {/* Cancel first: the dialog focuses it, so Enter is the safe choice. */}
            <div className="flex flex-wrap justify-end gap-3">
              <SecondaryButton type="button" disabled={deletePending} onClick={() => deleteDialog.current?.close()}>
                Cancel
              </SecondaryButton>
              <DangerButton type="submit" disabled={deletePending}>
                {deletePending ? 'Deleting…' : 'Yes, delete'}
              </DangerButton>
            </div>
          </form>
        </dialog>
      </td>
      <RowToggle name={product.name} />
    </tr>
  );
}
