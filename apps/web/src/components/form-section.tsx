import type { ReactNode } from 'react';

import { Fold } from './fold';

/** Part of a long form: its name on the left, its fields on the right. */
export function FormSection({ title, hint, optional = false, children }: {
  title: string;
  hint?: string;
  /** Starts hidden on a phone. Not for a section with a required field: the browser could not show what is missing. */
  optional?: boolean;
  children: ReactNode;
}) {
  const fields = <div className="flex min-w-0 flex-col gap-4">{children}</div>;
  if (optional) {
    return (
      <section className="border-b border-border py-6 md:grid md:grid-cols-[11rem_minmax(0,1fr)] md:gap-x-8">
        <Fold title={title} hint={hint} note="Optional">
          {fields}
        </Fold>
      </section>
    );
  }
  return (
    <section className="grid gap-x-8 gap-y-4 border-b border-border py-6 first:pt-0 md:grid-cols-[11rem_minmax(0,1fr)]">
      <div>
        <h2 className="font-semibold text-text">{title}</h2>
        {hint ? <p className="mt-1 text-sm text-text-secondary">{hint}</p> : null}
      </div>
      {fields}
    </section>
  );
}
