'use client';

import { startTransition, useActionState, useRef, useState, type FormEvent } from 'react';

import {
  formatDate,
  formatPaiseAsRupees,
  parseQuantityToBaseUnit,
  todayInBusinessTimezone,
  unitLabel,
} from '@shreeram/shared';

import { DangerButton, ErrorText, InfoButton, PrimaryButton, SecondaryButton } from '@/components/ui';

import { createOrderAction, type ActionState } from './actions';

type SelectOption = { id: string; label: string };
type Product = { id: string; name: string; unit: 'litre' | 'kg'; price_paise: number };
/** Quantity in the base unit: ml or grams. */
type Line = { productId: string; quantity: number };

const INPUT_CLASS =
  'rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary';

/** Rounded the same way as the create_order database function, which sets the real amount. */
function lineAmountPaise(product: Product, quantity: number): number {
  return Math.round((product.price_paise * quantity) / 1000);
}

export function OrderForm({
  customers,
  workers,
  products,
}: {
  customers: SelectOption[];
  workers: SelectOption[];
  products: Product[];
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const confirmDialog = useRef<HTMLDialogElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [pickedId, setPickedId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [itemError, setItemError] = useState<string | null>(null);
  const [details, setDetails] = useState({ customer: '', worker: '', date: '' });

  const [state, submitOrder, pending] = useActionState<ActionState, FormData>(
    async (prev, formData) => {
      const result = await createOrderAction(prev, formData);
      confirmDialog.current?.close();
      if (!result.error) {
        formRef.current?.reset();
        setLines([]);
      }
      return result;
    },
    { error: null },
  );

  const picked = products.find((p) => p.id === pickedId);
  const selected = lines.flatMap((line) => {
    const product = products.find((p) => p.id === line.productId);
    return product
      ? [{ product, quantity: line.quantity, amountPaise: lineAmountPaise(product, line.quantity) }]
      : [];
  });
  const totalPaise = selected.reduce((sum, l) => sum + l.amountPaise, 0);

  /** Moves the picked item to the list. False when it needs fixing first. */
  function addPicked(): boolean {
    if (!picked) {
      setItemError('Select an item.');
      return false;
    }
    const parsed = parseQuantityToBaseUnit(quantity);
    if (parsed === null) {
      setItemError(`Enter a valid quantity for ${picked.name} (e.g. 1 or 0.5).`);
      return false;
    }
    setLines([...lines, { productId: picked.id, quantity: parsed }]);
    setPickedId('');
    setQuantity('');
    setItemError(null);
    return true;
  }

  function askToConfirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    // An item picked but not yet added is part of the order too.
    const halfEntered = pickedId !== '' || quantity.trim() !== '';
    if ((halfEntered || selected.length === 0) && !addPicked()) return;
    const data = new FormData(e.currentTarget);
    setDetails({
      customer: String(data.get('customerName')).trim(),
      worker: workers.find((w) => w.id === data.get('workerId'))?.label ?? '',
      date: String(data.get('orderDate')),
    });
    confirmDialog.current?.showModal();
  }

  function placeOrder() {
    if (!formRef.current) return;
    const data = new FormData(formRef.current);
    for (const l of selected) data.set(`quantity_${l.product.id}`, String(l.quantity / 1000));
    startTransition(() => submitOrder(data));
  }

  return (
    <form ref={formRef} onSubmit={askToConfirm} className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium text-text">
          Customer name
          <input
            type="text"
            name="customerName"
            list="order-form-customers"
            required
            placeholder="Type to search, or enter a new walk-in name"
            className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
          />
          <datalist id="order-form-customers">
            {customers.map((c) => (
              <option key={c.id} value={c.label} />
            ))}
          </datalist>
          <span className="text-xs font-normal text-text-secondary">
            Matches an existing customer by name automatically; otherwise it&rsquo;s placed as a
            walk-in order (not saved as a customer record).
          </span>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-sm font-medium text-text">
          Worker (delivers this order)
          <select
            name="workerId"
            required
            defaultValue=""
            className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
          >
            <option value="" disabled>
              Select worker
            </option>
            {workers.map((w) => (
              <option key={w.id} value={w.id}>
                {w.label}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium text-text">
          Date
          <input
            type="date"
            name="orderDate"
            required
            defaultValue={todayInBusinessTimezone()}
            className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
          />
        </label>
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm font-medium text-text">
            Item
            <select value={pickedId} onChange={(e) => setPickedId(e.target.value)} className={INPUT_CLASS}>
              <option value="">Select item</option>
              {products
                .filter((p) => !lines.some((l) => l.productId === p.id))
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </label>
          <div className="flex flex-col gap-1 text-sm font-medium text-text">
            Price
            <output className="w-32 rounded-md border border-border bg-surface-muted px-3 py-2">
              {picked ? `${formatPaiseAsRupees(picked.price_paise)}/${unitLabel(picked.unit)}` : '—'}
            </output>
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium text-text">
            Quantity{picked ? ` (${unitLabel(picked.unit)})` : ''}
            <input
              type="text"
              inputMode="decimal"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                addPicked();
              }}
              placeholder="0"
              className={`w-28 ${INPUT_CLASS}`}
            />
          </label>
          <InfoButton type="button" onClick={addPicked} className="ml-auto">
            Add item
          </InfoButton>
        </div>
        {itemError ? <ErrorText message={itemError} /> : null}
      </div>

      <label className="flex flex-col gap-1 text-sm font-medium text-text">
        Notes (optional)
        <textarea
          name="notes"
          rows={2}
          className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        />
      </label>

      {selected.length > 0 ? (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead className="bg-surface-muted text-xs font-medium uppercase text-text-secondary">
              <tr>
                <th className="px-4 py-2">Selected item</th>
                <th className="px-4 py-2 text-right">Price</th>
                <th className="px-4 py-2 text-right">Quantity</th>
                <th className="px-4 py-2 text-right">Amount</th>
                <th className="px-4 py-2">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {selected.map(({ product, quantity: qty, amountPaise }) => (
                <tr key={product.id}>
                  <td className="px-4 py-2 font-medium text-text">{product.name}</td>
                  <td className="px-4 py-2 text-right text-text-secondary">
                    {formatPaiseAsRupees(product.price_paise)}/{unitLabel(product.unit)}
                  </td>
                  <td className="px-4 py-2 text-right">
                    {qty / 1000} {unitLabel(product.unit)}
                  </td>
                  <td className="px-4 py-2 text-right">{formatPaiseAsRupees(amountPaise)}</td>
                  <td className="px-4 py-2 text-right">
                    <DangerButton
                      type="button"
                      aria-label={`Remove ${product.name}`}
                      onClick={() => setLines(lines.filter((l) => l.productId !== product.id))}
                    >
                      Remove
                    </DangerButton>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border bg-surface-muted font-semibold text-text">
              <tr>
                <td className="px-4 py-3" colSpan={3}>
                  Total
                </td>
                <td className="px-4 py-3 text-right">{formatPaiseAsRupees(totalPaise)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : null}

      {state.error ? <ErrorText message={state.error} /> : null}

      <div className="flex justify-end">
        <PrimaryButton type="submit" disabled={pending}>
          Place order
        </PrimaryButton>
      </div>

      <dialog
        ref={confirmDialog}
        aria-labelledby="confirm-order-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-surface p-6 text-text shadow-lg backdrop:bg-black/50"
      >
        <div className="flex flex-col gap-4 text-sm">
          <h2 id="confirm-order-title" className="text-lg font-semibold">
            Place this order?
          </h2>
          <p className="text-text-secondary">
            <span className="font-medium text-text">{details.customer}</span>
            {details.date ? ` · ${formatDate(details.date)}` : ''}
            <br />
            Worker: {details.worker}
          </p>
          <ul className="divide-y divide-border border-y border-border">
            {selected.map(({ product, quantity: qty, amountPaise }) => (
              <li key={product.id} className="flex justify-between gap-4 py-2">
                <span>
                  {product.name} · {qty / 1000} {unitLabel(product.unit)}
                </span>
                <span>{formatPaiseAsRupees(amountPaise)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-4 py-2 font-semibold">
              <span>Total</span>
              <span>{formatPaiseAsRupees(totalPaise)}</span>
            </li>
          </ul>
          <div className="flex flex-wrap justify-end gap-3">
            <SecondaryButton type="button" disabled={pending} onClick={() => confirmDialog.current?.close()}>
              Cancel
            </SecondaryButton>
            <PrimaryButton type="button" disabled={pending} onClick={placeOrder}>
              {pending ? 'Placing order…' : 'Yes, place order'}
            </PrimaryButton>
          </div>
        </div>
      </dialog>
    </form>
  );
}
