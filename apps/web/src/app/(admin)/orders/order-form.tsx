'use client';

import Link from 'next/link';
import { startTransition, useActionState, useRef, useState, type FormEvent } from 'react';

import {
  formatDate,
  formatPaiseAsRupees,
  parseQuantityToBaseUnit,
  shiftDate,
  todayInBusinessTimezone,
  unitLabel,
} from '@shreeram/shared';

import { Icon } from '@/components/icon';
import { buttonClass, Card, ErrorText, InfoButton, PrimaryButton, SecondaryButton } from '@/components/ui';

import { createOrderAction, type ActionState } from './actions';

type SelectOption = { id: string; label: string };
export type OrderCustomer = {
  name: string;
  mobile: string;
  address: string;
  /** Null when no worker is assigned, or that worker is inactive. */
  workerId: string | null;
  lastOrder: { date: string; items: { productId: string; productName: string; quantity: number }[] } | null;
};
type Product = { id: string; name: string; unit: 'litre' | 'kg'; price_paise: number };
/** The quantity as typed, e.g. "500 g", so it can still be changed in the summary. */
type Line = { productId: string; quantity: string };

/** One-tap quantities in the base unit (ml or grams). */
const QUICK_QUANTITIES = {
  kg: [
    [250, '250 g'],
    [500, '500 g'],
    [1000, '1 Kg'],
    [2000, '2 Kg'],
  ],
  litre: [
    [500, '500 ml'],
    [1000, '1 L'],
    [2000, '2 L'],
    [5000, '5 L'],
  ],
} as const;

const INPUT_CLASS =
  'rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary';

const QUANTITY_HINT = { kg: '500 g or 1.5 Kg', litre: '500 ml or 1.5 L' } as const;

/** Rounded the same way as the create_order database function, which sets the real amount. */
function lineAmountPaise(product: Product, quantity: number): number {
  return Math.round((product.price_paise * quantity) / 1000);
}

export function OrderForm({
  customers,
  workers,
  products,
  initialCustomerName = '',
}: {
  customers: OrderCustomer[];
  workers: SelectOption[];
  products: Product[];
  /** Set when opened from a customer's page. */
  initialCustomerName?: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const confirmDialog = useRef<HTMLDialogElement>(null);
  const today = todayInBusinessTimezone();
  const [customerName, setCustomerName] = useState(initialCustomerName);
  const [workerId, setWorkerId] = useState(
    customers.find((c) => c.name === initialCustomerName)?.workerId ?? '',
  );
  const [orderDate, setOrderDate] = useState(today);
  const [lines, setLines] = useState<Line[]>([]);
  const [pickedId, setPickedId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [itemError, setItemError] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{ name: string; orderId: string } | null>(null);

  const [state, submitOrder, pending] = useActionState<ActionState, FormData>(
    async (prev, formData) => {
      const result = await createOrderAction(prev, formData);
      confirmDialog.current?.close();
      if (result.orderId) {
        formRef.current?.reset();
        setPlaced({ name: String(formData.get('customerName')).trim(), orderId: result.orderId });
        setCustomerName('');
        setWorkerId('');
        setOrderDate(todayInBusinessTimezone());
        setLines([]);
      }
      return result;
    },
    { error: null },
  );

  const findCustomer = (name: string) =>
    customers.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
  const customer = findCustomer(customerName);
  const workerName = workers.find((w) => w.id === workerId)?.label ?? '';
  // Items since turned off can't be ordered again.
  const repeatable = (customer?.lastOrder?.items ?? []).filter((i) =>
    products.some((p) => p.id === i.productId),
  );

  function changeCustomer(name: string) {
    setCustomerName(name);
    setPlaced(null);
    const usualWorker = findCustomer(name)?.workerId;
    if (usualWorker) setWorkerId(usualWorker);
  }

  const picked = products.find((p) => p.id === pickedId);
  const selected = lines.flatMap((line) => {
    const product = products.find((p) => p.id === line.productId);
    if (!product) return [];
    const base = parseQuantityToBaseUnit(line.quantity, product.unit);
    return [
      { product, typed: line.quantity, quantity: base, amountPaise: base === null ? 0 : lineAmountPaise(product, base) },
    ];
  });
  const pickedQuantity = picked ? parseQuantityToBaseUnit(quantity, picked.unit) : null;
  const noUnitTyped = /^[\d.]+$/.test(quantity.trim());
  const totalPaise = selected.reduce((sum, l) => sum + l.amountPaise, 0);

  /** Moves the picked item to the list. False when it needs fixing first. */
  function addPicked(): boolean {
    if (!picked) {
      setItemError('Select an item.');
      return false;
    }
    if (pickedQuantity === null) {
      setItemError(`Enter a valid quantity for ${picked.name} (e.g. ${QUANTITY_HINT[picked.unit]}).`);
      return false;
    }
    setLines([...lines, { productId: picked.id, quantity: noUnitTyped ? `${quantity.trim()} ${unitLabel(picked.unit)}` : quantity.trim() }]);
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
    // The summary says which quantity needs fixing.
    if (selected.some((l) => l.quantity === null)) return;
    confirmDialog.current?.showModal();
  }

  function placeOrder() {
    if (!formRef.current) return;
    const data = new FormData(formRef.current);
    for (const l of selected) data.set(`quantity_${l.product.id}`, l.typed);
    startTransition(() => submitOrder(data));
  }

  return (
    <form ref={formRef} onSubmit={askToConfirm} className="@container">
      <div className="grid items-start gap-6 @4xl:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="flex flex-col gap-6">
          <section className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold text-text">Customer and delivery</h2>
            <div className="flex flex-col gap-2">
              <label className="flex flex-col gap-1 text-sm font-medium text-text">
                Customer name
                <input
                  type="text"
                  name="customerName"
                  list="order-form-customers"
                  required
                  autoComplete="off"
                  value={customerName}
                  onChange={(e) => changeCustomer(e.target.value)}
                  placeholder="Search a customer, or type a walk-in name"
                  className={INPUT_CLASS}
                />
              </label>
              <datalist id="order-form-customers">
                {customers.map((c) => (
                  <option key={`${c.name}-${c.mobile}`} value={c.name}>
                    {c.mobile}
                  </option>
                ))}
              </datalist>
              {customer ? (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-primary-muted px-3 py-2 text-sm text-text">
                  <div className="min-w-0 flex-1">
                    <p>
                      {customer.mobile} · {customer.address}
                    </p>
                    {customer.lastOrder ? (
                      <p className="mt-1">
                        Last order {formatDate(customer.lastOrder.date)}:{' '}
                        {customer.lastOrder.items.map((i) => i.productName).join(', ')}
                      </p>
                    ) : null}
                  </div>
                  {repeatable.length > 0 ? (
                    <SecondaryButton
                      type="button"
                      className="bg-surface"
                      onClick={() => {
                        // Anything already added stays.
                        setLines([
                          ...lines.filter((l) => !repeatable.some((i) => i.productId === l.productId)),
                          ...repeatable.map(({ productId, quantity: qty }) => ({
                            productId,
                            quantity: `${qty / 1000} ${unitLabel(products.find((p) => p.id === productId)?.unit)}`,
                          })),
                        ]);
                        setPickedId('');
                        setQuantity('');
                        setItemError(null);
                      }}
                    >
                      Repeat last order
                    </SecondaryButton>
                  ) : null}
                </div>
              ) : customerName.trim() ? (
                <p className="rounded-md bg-surface-muted px-3 py-2 text-sm text-text-secondary">
                  Not in your customer list, so this is a walk-in order. The name is not saved as a
                  customer.
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm font-medium text-text">
                Delivery worker
                <select
                  name="workerId"
                  required
                  value={workerId}
                  onChange={(e) => setWorkerId(e.target.value)}
                  className={INPUT_CLASS}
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
                Delivery date
                <input
                  type="date"
                  name="orderDate"
                  required
                  value={orderDate}
                  onChange={(e) => setOrderDate(e.target.value)}
                  className={INPUT_CLASS}
                />
              </label>
              <div className="flex gap-2">
                {(
                  [
                    ['Today', today],
                    ['Tomorrow', shiftDate(today, 1)],
                  ] as const
                ).map(([label, date]) => (
                  <SecondaryButton
                    key={label}
                    type="button"
                    aria-pressed={orderDate === date}
                    className={orderDate === date ? '!border-primary bg-primary-muted' : ''}
                    onClick={() => setOrderDate(date)}
                  >
                    {label}
                  </SecondaryButton>
                ))}
              </div>
            </div>
          </section>

          <section className="flex flex-col gap-4 border-t border-border pt-6">
            <h2 className="text-lg font-semibold text-text">Items</h2>
            <div className="flex flex-wrap items-end gap-3">
              <label className="flex min-w-56 flex-1 flex-col gap-1 text-sm font-medium text-text">
                Item
                <select
                  value={pickedId}
                  onChange={(e) => {
                    setPickedId(e.target.value);
                    setItemError(null);
                  }}
                  className={INPUT_CLASS}
                >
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
                <output className="w-32 rounded-md border border-border bg-surface-muted px-3 py-2 tabular-nums">
                  {picked ? `${formatPaiseAsRupees(picked.price_paise)}/${unitLabel(picked.unit)}` : '—'}
                </output>
              </div>
            </div>
            <div className="flex items-end gap-3">
              <label className="flex min-w-0 flex-1 flex-col gap-1 text-sm font-medium text-text">
                Quantity{picked ? ` (${picked.unit === 'kg' ? 'Kg or g' : 'L or ml'})` : ''}
                <input
                  type="text"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    addPicked();
                  }}
                  placeholder="0"
                  className={`w-full tabular-nums ${INPUT_CLASS}`}
                />
              </label>
              <div className="flex flex-col gap-1 text-sm font-medium text-text">
                Amount
                <output className="w-32 rounded-md border border-border bg-surface-muted px-3 py-2 tabular-nums">
                  {picked && pickedQuantity !== null
                    ? formatPaiseAsRupees(lineAmountPaise(picked, pickedQuantity))
                    : '—'}
                </output>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              {picked ? (
                <div className="flex flex-wrap gap-2">
                  {QUICK_QUANTITIES[picked.unit].map(([base, label]) => (
                    <SecondaryButton
                      key={base}
                      type="button"
                      aria-pressed={pickedQuantity === base}
                      className={pickedQuantity === base ? '!border-primary bg-primary-muted' : ''}
                      onClick={() => setQuantity(label)}
                    >
                      {label}
                    </SecondaryButton>
                  ))}
                </div>
              ) : null}
              <InfoButton type="button" onClick={addPicked} className="ml-auto">
                Add item
              </InfoButton>
            </div>
            {picked && noUnitTyped && pickedQuantity !== null && pickedQuantity >= 100_000 ? (
              <p role="status" className="rounded-md bg-warning-bg px-3 py-2 text-sm text-warning">
                This is {quantity.trim()} {unitLabel(picked.unit)}. For {picked.unit === 'kg' ? 'grams' : 'millilitres'}, type{' '}
                {quantity.trim()} {picked.unit === 'kg' ? 'g' : 'ml'}.
              </p>
            ) : null}
            {itemError ? <ErrorText message={itemError} /> : null}
          </section>

          <label className="flex flex-col gap-1 border-t border-border pt-6 text-sm font-medium text-text">
            Notes (optional)
            <textarea
              name="notes"
              rows={2}
              placeholder="For the worker, e.g. deliver after 6 pm"
              className={INPUT_CLASS}
            />
          </label>
        </Card>

        <Card className="flex flex-col gap-4 @4xl:sticky @4xl:top-0">
          <h2 className="text-lg font-semibold text-text">Order summary</h2>
          {placed ? (
            <div role="status" className="flex flex-col gap-2 rounded-md bg-success-bg px-3 py-2 text-sm text-success">
              Order placed for {placed.name}.
              <Link href={`/orders/${placed.orderId}/print`} className={`self-end ${buttonClass('info')}`}>
                View order
              </Link>
            </div>
          ) : null}
          {customerName.trim() ? (
            <div className="text-sm text-text-secondary">
              <p className="font-medium text-text">{customer?.name ?? customerName}</p>
              <p>
                {orderDate ? formatDate(orderDate) : 'No date'}
                {workerName ? ` · ${workerName}` : ''}
              </p>
            </div>
          ) : null}
          {selected.length === 0 ? (
            <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-text-secondary">
              No items yet. Select an item and quantity, then click Add item.
            </p>
          ) : (
            <ul className="divide-y divide-border border-y border-border text-sm">
              {selected.map(({ product, typed, quantity: qty, amountPaise }) => (
                <li key={product.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-text">{product.name}</p>
                    <div className="mt-1 flex items-center gap-1.5 whitespace-nowrap text-text-secondary tabular-nums">
                      <input
                        type="text"
                        aria-label={`Quantity of ${product.name}`}
                        aria-invalid={qty === null}
                        value={typed}
                        onChange={(e) =>
                          setLines(
                            lines.map((l) => (l.productId === product.id ? { ...l, quantity: e.target.value } : l)),
                          )
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') e.preventDefault();
                        }}
                        className="w-20 rounded-md border border-border bg-surface px-2 py-1 text-right text-text outline-none focus:border-primary aria-invalid:border-danger"
                      />
                      × {formatPaiseAsRupees(product.price_paise)}/{unitLabel(product.unit)}
                    </div>
                    {qty === null ? (
                      <p role="alert" className="mt-1 text-danger">
                        Enter a quantity, e.g. {QUANTITY_HINT[product.unit]}
                      </p>
                    ) : null}
                  </div>
                  <span className="font-medium text-text tabular-nums">{formatPaiseAsRupees(amountPaise)}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${product.name}`}
                    title="Remove"
                    onClick={() => setLines(lines.filter((l) => l.productId !== product.id))}
                    className="rounded-md p-2 text-danger transition hover:bg-danger-bg"
                  >
                    <Icon>
                      <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v5M14 11v5" />
                    </Icon>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <p className="flex items-baseline justify-between text-text">
            <span className="text-sm font-medium">Total</span>
            <span className="text-xl font-semibold tabular-nums">{formatPaiseAsRupees(totalPaise)}</span>
          </p>
          {state.error ? <ErrorText message={state.error} /> : null}
          <PrimaryButton type="submit" disabled={pending} className="!w-full">
            Place order
          </PrimaryButton>
        </Card>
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
            <span className="font-medium text-text">{customer?.name ?? customerName}</span>
            {orderDate ? ` · ${formatDate(orderDate)}` : ''}
            <br />
            Worker: {workerName}
          </p>
          <ul className="divide-y divide-border border-y border-border">
            {selected.map(({ product, quantity: qty, amountPaise }) => (
              <li key={product.id} className="flex justify-between gap-4 py-2">
                <span>
                  {product.name} · {(qty ?? 0) / 1000} {unitLabel(product.unit)}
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
