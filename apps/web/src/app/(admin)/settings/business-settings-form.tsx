'use client';

import { startTransition, useActionState } from 'react';

import { FormSection } from '@/components/form-section';
import { ErrorText, PrimaryButton } from '@/components/ui';
import type { BusinessSettingsRow } from '@/lib/data/business-settings';

import type { SettingsActionState } from './actions';

const inputClass =
  'rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary';
const labelClass = 'flex flex-col gap-1 text-sm font-medium text-text';

const NOT_SAVED: SettingsActionState = { error: null };

export function BusinessSettingsForm({
  settings,
  action,
}: {
  settings: BusinessSettingsRow;
  action: (state: SettingsActionState, formData: FormData) => Promise<SettingsActionState>;
}) {
  const [state, formAction, pending] = useActionState(action, NOT_SAVED);

  return (
    <form
      // Not `action`: React would clear everything typed when it is refused.
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => formAction(formData));
      }}
      className="flex flex-col"
    >
      <FormSection title="Business" hint="Printed at the top of every bill.">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            Business name
            <input name="businessName" required defaultValue={settings.business_name} className={inputClass} />
          </label>
          <label className={labelClass}>
            Tagline
            <input
              name="tagline"
              placeholder="Quality & Purity are our first priority."
              defaultValue={settings.tagline ?? ''}
              className={inputClass}
            />
          </label>
        </div>
        <label className={labelClass}>
          Address
          <input name="address" defaultValue={settings.address ?? ''} className={inputClass} />
        </label>
      </FormSection>

      <FormSection title="Contact">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className={labelClass}>
            Phone, shown on bills as &ldquo;Pay to&rdquo;
            <input name="contactPhone" inputMode="tel" defaultValue={settings.contact_phone ?? ''} className={inputClass} />
          </label>
          <label className={labelClass}>
            Email
            <input name="contactEmail" type="email" defaultValue={settings.contact_email ?? ''} className={inputClass} />
          </label>
        </div>
      </FormSection>

      <FormSection title="UPI payments" hint="Customers pay to this ID from the bill link and QR code.">
        <label className={labelClass}>
          UPI ID
          <input name="upiId" placeholder="yourname@okaxis" defaultValue={settings.upi_id ?? ''} className={inputClass} />
        </label>
        {settings.upi_id ? null : (
          <p className="rounded-md bg-warning-bg px-3 py-2 text-sm text-warning">
            Without a UPI ID, customers can&rsquo;t pay from the bill link.
          </p>
        )}
      </FormSection>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-5">
        {state.error ? <ErrorText message={state.error} /> : null}
        {state !== NOT_SAVED && !state.error && !pending ? (
          <p role="status" className="text-sm font-medium text-success">
            Changes saved
          </p>
        ) : null}
        <PrimaryButton type="submit" disabled={pending}>
          {pending ? 'Saving…' : 'Save changes'}
        </PrimaryButton>
      </div>
    </form>
  );
}
