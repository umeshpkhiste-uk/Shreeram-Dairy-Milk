'use client';

import { usePathname } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { Icon } from '@/components/icon';
import { LoadingState } from '@/components/ui';
import { clearCustomerData } from '@/lib/db/clear-local-data';
import { getProfile } from '@/lib/db/db';
import { useLive } from '@/lib/db/use-live';
import { isActiveWorker } from '@/lib/is-active-worker';
import { useIsOnline } from '@/lib/sync/connectivity';
import { initSyncEngine, useSyncStatus } from '@/lib/sync/sync-engine';

const TABS: { href: string; label: string; icon: ReactNode }[] = [
  {
    href: '/today',
    label: 'Today',
    icon: (
      <>
        <path d="M3 17h11V7H3v10z" />
        <path d="M14 10h4l3 3v4h-7v-7z" />
        <circle cx="7.5" cy="19" r="1.5" />
        <circle cx="17.5" cy="19" r="1.5" />
      </>
    ),
  },
  {
    href: '/orders',
    label: 'Orders',
    icon: (
      <>
        <path d="M21 8l-9-5-9 5 9 5 9-5z" />
        <path d="M3 8v8l9 5 9-5V8" />
        <line x1="12" y1="13" x2="12" y2="21" />
      </>
    ),
  },
  {
    href: '/history',
    label: 'History',
    icon: (
      <>
        <rect x="3" y="5" width="18" height="16" rx="2" />
        <path d="M3 10h18M8 3v4M16 3v4" />
      </>
    ),
  },
  {
    href: '/sync',
    label: 'Sync',
    icon: (
      <>
        <path d="M20 11a8 8 0 0 0-14.5-3.5L3 10" />
        <path d="M3 5v5h5" />
        <path d="M4 13a8 8 0 0 0 14.5 3.5L21 14" />
        <path d="M21 19v-5h-5" />
      </>
    ),
  },
  {
    href: '/profile',
    label: 'Profile',
    icon: (
      <>
        <circle cx="12" cy="8" r="4" />
        <path d="M4 21c0-4 3.6-7 8-7s8 3 8 7" />
      </>
    ),
  },
];

/**
 * The client-side guard. It trusts the profile stored on
 * the phone at sign-in, so the app opens with no network; every sync refreshes
 * that profile, and RLS is still the actual security boundary.
 */
export default function WorkerLayout({ children }: LayoutProps<'/'>) {
  const pathname = usePathname();
  const isOnline = useIsOnline();
  const sync = useSyncStatus();
  const profile = useLive(getProfile, []);

  const allowed = !!profile && isActiveWorker(profile);
  const loginUrl =
    profile && !allowed
      ? '/login?error=not-authorized'
      : profile === null || sync.phase === 'signedOut'
        ? '/login'
        : null;

  useEffect(() => {
    if (allowed) initSyncEngine();
  }, [allowed]);

  useEffect(() => {
    if (!loginUrl) return;
    // Also when only the sign-in ended: the phone can no longer learn of a deactivation.
    // A failed delete must not keep the worker here; it runs again on the next visit.
    clearCustomerData()
      .catch(console.error)
      .then(() => {
        if (isOnline) window.location.replace(loginUrl);
      });
  }, [loginUrl, isOnline]);

  if (!allowed) {
    return (
      <LoadingState
        label={loginUrl && !isOnline ? 'Connect to the internet to sign in.' : 'Checking your session…'}
      />
    );
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <header className="flex items-center gap-3 border-b border-border bg-surface px-4 py-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- static public asset, no optimization needed */}
        <img src="/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-md" />
        <div className="min-w-0">
          <p className="truncate font-semibold text-text">Shreeram Doodh Dairy &amp; Sweets</p>
          <p className="truncate text-xs text-text-secondary">{profile.full_name}</p>
        </div>
      </header>
      {!isOnline ? (
        <p role="status" className="bg-warning-bg px-4 py-2 text-center text-sm text-text">
          Offline
          {sync.pendingCount > 0 ? ` — ${sync.pendingCount} waiting to sync` : ''}
        </p>
      ) : null}
      <main className="flex flex-1 flex-col gap-3 p-4 pb-24">{children}</main>
      <nav className="fixed inset-x-0 bottom-0 border-t border-border bg-surface">
        <ul className="mx-auto flex max-w-xl">
          {TABS.map((tab) => {
            const current = pathname.startsWith(tab.href);
            return (
              <li key={tab.href} className="flex-1">
                <a
                  href={tab.href}
                  aria-current={current ? 'page' : undefined}
                  className={`relative flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-center text-xs ${current ? 'font-semibold text-primary' : 'text-text-secondary'}`}
                >
                  {current ? (
                    <span aria-hidden="true" className="absolute inset-x-4 top-0 h-1 rounded-b-full bg-danger" />
                  ) : null}
                  <Icon>{tab.icon}</Icon>
                  {tab.label}
                  {tab.href === '/sync' && sync.pendingCount + sync.failedCount > 0 ? (
                    <span className="absolute right-2 top-2 rounded-md bg-danger px-1.5 text-xs font-medium tabular-nums text-text-on-primary">
                      {sync.pendingCount + sync.failedCount}
                      <span className="sr-only"> not sent yet</span>
                    </span>
                  ) : null}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
