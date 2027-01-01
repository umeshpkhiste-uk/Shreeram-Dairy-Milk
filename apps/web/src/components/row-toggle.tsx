'use client';

import { useState } from 'react';

import { Icon } from './icon';

/**
 * Phones only: the last cell of a `list-table` row. Shows or hides the row's
 * cells that have a data-label (see "Lists on a phone" in globals.css).
 */
export function RowToggle({ name }: { name: string }) {
  return (
    <td className="text-right max-md:order-9 md:hidden">
      <Toggle className="row-toggle" label="Details" name={name} />
    </td>
  );
}

/** Phones only: shows or hides a list's filters and its sort choices. */
export function FiltersToggle() {
  return (
    <td className="md:hidden">
      <Toggle className="filters-toggle bg-surface" label="Filters" />
    </td>
  );
}

function Toggle({ label, name, className }: { label: string; name?: string; className: string }) {
  const [open, setOpen] = useState(false);
  return (
    <button
      type="button"
      aria-expanded={open}
      aria-label={name ? `${label} of ${name}` : undefined}
      onClick={() => setOpen(!open)}
      className={`${className} inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border px-3 text-sm font-semibold text-text`}
    >
      {open ? 'Hide' : label}
      <Chevron open={open} />
    </button>
  );
}

export function Chevron({ open }: { open: boolean }) {
  return (
    <span className={`text-text-secondary transition-transform ${open ? 'rotate-180' : ''}`}>
      <Icon>
        <path d="M6 9l6 6 6-6" />
      </Icon>
    </span>
  );
}
