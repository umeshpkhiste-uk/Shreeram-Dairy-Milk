'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/**
 * The top of a page, kept in view while the page scrolls: all of it on a wide
 * screen, only its `page-title` part on a phone (see "Page top" in globals.css).
 * Saves its height, so a list's headings can stop right below it.
 */
export function PageTop({ className, children }: { className: string; children: ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const header = ref.current;
    if (!header) return;
    const root = document.documentElement;
    const observer = new ResizeObserver(() => {
      root.style.setProperty('--page-top-height', `${header.getBoundingClientRect().height}px`);
    });
    observer.observe(header);
    return () => {
      observer.disconnect();
      root.style.removeProperty('--page-top-height');
    };
  }, []);
  return (
    <header ref={ref} className={`page-top ${className}`}>
      {children}
    </header>
  );
}
