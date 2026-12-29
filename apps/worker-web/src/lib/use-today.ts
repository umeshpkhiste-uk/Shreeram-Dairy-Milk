'use client';

import { useEffect, useState } from 'react';

import { deliveredThrough, todayInBusinessTimezone } from '@shreeram/shared';

/**
 * Something read from the clock, re-read every minute and when the app returns
 * to the foreground — an installed app left open overnight must not mark today's
 * milk against yesterday. `null` while prerendering, so the build date is never baked in.
 */
function useClock<T extends string | boolean>(read: () => T): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    const update = () => setValue(read());
    update();
    const timer = setInterval(update, 60_000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [read]);
  return value;
}

/** Today's business date. */
export function useToday(): string | null {
  return useClock(todayInBusinessTimezone);
}

const todayCounts = () => deliveredThrough() >= todayInBusinessTimezone();

/** Whether today already counts as delivered (from 9 AM). */
export function useTodayCounts(): boolean {
  return useClock(todayCounts) ?? false;
}
