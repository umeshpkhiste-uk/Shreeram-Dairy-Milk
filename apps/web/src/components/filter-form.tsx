'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useRef, type ReactNode } from 'react';

import { SecondaryButton } from './buttons';

/**
 * A page's filters, applied without an Apply button: as soon as a dropdown or
 * date changes, and shortly after typing stops in a text box.
 */
export function FilterForm({ children, className }: { children: ReactNode; className?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const timer = useRef<number | undefined>(undefined);

  function apply(form: HTMLFormElement) {
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(form)) {
      if (typeof value === 'string' && value.trim() !== '') params.set(key, value.trim());
    }
    router.replace(`${pathname}?${params}`, { scroll: false });
  }

  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        window.clearTimeout(timer.current);
        apply(e.currentTarget);
      }}
      onChange={(e) => {
        // A field without a name is not a filter, e.g. a worker's route in the list itself.
        if (!(e.target as Element).getAttribute('name')) return;
        const form = e.currentTarget;
        const typing = e.target instanceof HTMLInputElement && e.target.type !== 'date';
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => apply(form), typing ? 300 : 0);
      }}
    >
      {children}
    </form>
  );
}

/** Inside a FilterForm: empties the text boxes and puts each dropdown on its first option. */
export function ClearFiltersButton({ keep = [] }: { keep?: string[] }) {
  return (
    <SecondaryButton
      type="button"
      onClick={(e) => {
        const form = e.currentTarget.form;
        if (!form) return;
        for (const field of form.elements) {
          if (!field.getAttribute('name')) continue;
          if (field instanceof HTMLSelectElement && !keep.includes(field.name)) field.selectedIndex = 0;
          if (field instanceof HTMLInputElement && field.type !== 'hidden' && !keep.includes(field.name)) field.value = '';
        }
        form.requestSubmit();
      }}
    >
      Clear filters
    </SecondaryButton>
  );
}
