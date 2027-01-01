'use client';

import { useRouter } from 'next/navigation';

import { SecondaryButton } from './buttons';

/** The part used here of the Navigation API, which TypeScript does not know yet. */
type Navigation = {
  entries(): { key: string; url: string | null }[];
  currentEntry: { index: number } | null;
  traverseTo(key: string): unknown;
};

/**
 * Goes to the page the admin was on before this one, with its filters as they were left.
 * Sorting, filtering or choosing a day adds steps on the same page, so those are passed over.
 * `fallbackHref` is where a page opened in a new tab, with nothing before it, goes.
 */
export function BackButton({ fallbackHref = '/' }: { fallbackHref?: string }) {
  const router = useRouter();

  function goBack() {
    const { navigation } = window as { navigation?: Navigation };
    // Older browsers: one step back.
    if (!navigation) {
      if (window.history.length === 1) router.push(fallbackHref);
      else router.back();
      return;
    }
    const previous = navigation
      .entries()
      .slice(0, navigation.currentEntry?.index ?? 0)
      .findLast(({ url }) => {
        const path = url ? new URL(url).pathname : window.location.pathname;
        return path !== window.location.pathname && path !== '/login';
      });
    if (previous) navigation.traverseTo(previous.key);
    else router.push(fallbackHref);
  }

  return (
    <SecondaryButton type="button" onClick={goBack}>
      ←<span className="max-md:sr-only"> Back</span>
    </SecondaryButton>
  );
}
