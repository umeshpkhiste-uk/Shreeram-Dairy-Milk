'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useRef, type ReactNode } from 'react';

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
