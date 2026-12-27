import type { ReactNode } from 'react';

/** Part of a long form: its name on the left, its fields on the right. */
export function FormSection({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="grid gap-x-8 gap-y-4 border-b border-border py-6 first:pt-0 md:grid-cols-[11rem_minmax(0,1fr)]">
      <div>
        <h2 className="font-semibold text-text">{title}</h2>
        {hint ? <p className="mt-1 text-sm text-text-secondary">{hint}</p> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </section>
  );
}
