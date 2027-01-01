'use client';

import { customerProducts, todayInBusinessTimezone } from '@shreeram/shared';
import { startTransition, useActionState } from 'react';

import type { CustomerRow } from '@/lib/data/customers';
import type { MilkTypeRow } from '@/lib/data/milk-types';
import type { WorkerSummary } from '@/lib/data/workers';

import { FormSection } from '@/components/form-section';
import { ErrorText, PrimaryButton } from '@/components/ui';

import type { CustomerActionState } from './actions';
import { ProductFields } from './product-fields';

type Props = {
  customer?: CustomerRow;
  milkTypes: MilkTypeRow[];
  workers: WorkerSummary[];
  /** Areas already in use, offered while typing so each is spelled one way. */
  areas: string[];
  /** Changes with each saved product change, which clears the product rows and their start date. */
  productsVersion?: string;
  action: (state: CustomerActionState, formData: FormData) => Promise<CustomerActionState>;
  submitLabel: string;
};

const inputClass =
  'rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary';
const labelClass = 'flex flex-col gap-1 text-sm font-medium text-text';

const NOT_SAVED: CustomerActionState = { error: null };

export function CustomerForm({
  customer,
  milkTypes,
  workers,
  areas,
  productsVersion,
  action,
  submitLabel,
}: Props) {
  const [state, formAction, pending] = useActionState(action, NOT_SAVED);
  const products = customer ? customerProducts(customer) : [];

  return (
    <form
      // Not `action`: React would clear everything typed when the save is refused.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => formAction(formData));
      }}
      className="flex flex-col"
    >
      <FormSection title="Contact">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            Full name
            <input name="fullName" required defaultValue={customer?.full_name} className={inputClass} />
          </label>
          <label className={labelClass}>
            Mobile number
            <input
              name="mobileNumber"
              required
              inputMode="tel"
              defaultValue={customer?.mobile_number}
              className={inputClass}
            />
          </label>
        </div>
        <label className={labelClass}>
          Email (optional)
          <input name="email" type="email" defaultValue={customer?.email ?? ''} className={inputClass} />
        </label>
      </FormSection>

      <FormSection title="Daily products" hint="What this customer gets every day.">
        {/* Keyed so the rows follow the saved customer after a save. */}
        <ProductFields
          key={`${productsVersion}${JSON.stringify(products)}`}
          products={products}
          milkTypes={milkTypes}
        />
        {customer ? (
          <label key={productsVersion} className={labelClass}>
            A change of product or quantity starts on
            <input
              name="productsFrom"
              type="date"
              required
              defaultValue={todayInBusinessTimezone()}
              className={inputClass}
            />
            <span className="max-w-xl font-normal text-text-secondary">
              Used only when you change a product or quantity above. Bills charge the new quantity
              from this date, in the past or the future. Changes already set for later dates are
              replaced.
            </span>
          </label>
        ) : null}
      </FormSection>

      <FormSection title="Delivery">
        <label className={labelClass}>
          Address
          <textarea name="address" required defaultValue={customer?.address} rows={2} className={inputClass} />
        </label>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            Area
            <input
              name="locality"
              list="customer-areas"
              defaultValue={customer?.locality ?? ''}
              className={inputClass}
            />
            <datalist id="customer-areas">
              {areas.map((a) => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </label>
          <label className={labelClass}>
            Landmark
            <input name="landmark" defaultValue={customer?.landmark ?? ''} className={inputClass} />
          </label>
          <label className={labelClass}>
            Assigned worker
            <select
              name="assignedWorkerId"
              defaultValue={customer?.assigned_worker_id ?? ''}
              className={inputClass}
            >
              <option value="">Unassigned</option>
              {workers.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.fullName}
                  {w.isActive ? '' : ' (inactive)'}
                </option>
              ))}
            </select>
          </label>
          <label className={labelClass}>
            Preferred delivery window
            <input
              name="preferredDeliveryWindow"
              defaultValue={customer?.preferred_delivery_window ?? ''}
              className={inputClass}
            />
          </label>
        </div>
        <label className={labelClass}>
          Delivery start date
          <input
            name="deliveryStartDate"
            type="date"
            required
            defaultValue={customer?.delivery_start_date ?? todayInBusinessTimezone()}
            className={inputClass}
          />
        </label>
      </FormSection>

      <FormSection title="Billing contact" optional hint="Optional. Only if someone else pays the bill.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            Name
            <input
              name="billingContactName"
              defaultValue={customer?.billing_contact_name ?? ''}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            Phone
            <input
              name="billingContactPhone"
              inputMode="tel"
              defaultValue={customer?.billing_contact_phone ?? ''}
              className={inputClass}
            />
          </label>
          <label className={labelClass}>
            Account reference
            <input
              name="accountReference"
              defaultValue={customer?.account_reference ?? ''}
              className={inputClass}
            />
          </label>
        </div>
      </FormSection>

      <FormSection title="Notes" optional>
        <textarea
          name="notes"
          aria-label="Notes"
          defaultValue={customer?.notes ?? ''}
          rows={3}
          className={inputClass}
        />
      </FormSection>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-5">
        {state.error ? <ErrorText message={state.error} /> : null}
        {state !== NOT_SAVED && !state.error && !pending ? (
          <p role="status" className="text-sm font-medium text-success">
            Changes saved
          </p>
        ) : null}
        <PrimaryButton type="submit" disabled={pending}>
          {pending ? 'Saving…' : submitLabel}
        </PrimaryButton>
      </div>
    </form>
  );
}
