'use client';

import { useState, type ReactNode } from 'react';

import { Chevron } from './row-toggle';

/** A section whose content can be hidden on a phone. Wider screens always show it. */
export function Fold({
  title,
  hint,
  note,
  defaultOpen = false,
  headingClass = 'font-semibold text-text',
  children,
}: {
  title: string;
  hint?: string;
  /** Said beside the title on a phone, so a closed section still tells the main figure. */
  note?: string;
  defaultOpen?: boolean;
  headingClass?: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <div className="max-md:hidden">
        <h2 className={headingClass}>{title}</h2>
        {hint ? <p className="mt-1 text-sm text-text-secondary">{hint}</p> : null}
      </div>
      <h2 className="md:hidden">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
          className="-my-2.5 flex min-h-11 w-full items-center justify-between gap-3 text-left font-semibold text-text"
        >
          {title}
          <span className="flex shrink-0 items-center gap-2 text-sm font-medium text-text-secondary tabular-nums">
            {note}
            <Chevron open={open} />
          </span>
        </button>
      </h2>
      <div className={open ? 'max-md:mt-4' : 'max-md:hidden'}>
        {hint ? <p className="mb-4 text-sm text-text-secondary md:hidden">{hint}</p> : null}
        {children}
      </div>
    </>
  );
}
