'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { useRef, useState } from 'react';

import { AdminHeaderContent } from './admin-header';
import { AdminNav, ICONS, useCounts } from './admin-nav';
import { Icon } from './icon';
import { ThemeToggle } from './theme-toggle';
import { DangerButton, SecondaryButton } from './ui';

/** The pages used most, one tap away at the bottom of a phone. */
const TABS = [
  { href: '/', label: 'Dashboard' },
  { href: '/customers', label: 'Customers' },
  { href: '/deliveries', label: 'Deliveries' },
  { href: '/billing', label: 'Billing' },
  { href: '/payments', label: 'Payments' },
];

/**
 * On a phone: a small top bar, the same menu sliding in from the left, and
 * the most used pages in a bar at the bottom.
 *
 * On wider screens a round toggle collapses/expands the sidebar.
 * Collapsed, it shrinks to an icon-only rail (every nav item still visible
 * as its icon) rather than disappearing entirely; clicking any icon expands
 * the full sidebar instead of navigating straight away, so the admin can
 * see the labels before picking one.
 *
 * The toggle + "Admin console" label sit in a fixed-width column at the
 * left of the top bar, matching the sidebar's own width below it; the
 * dealer name/tagline fill the rest of the top bar and resize as that
 * column opens/collapses, since both live in one component with one `open`
 * state instead of being laid out independently.
 */
export function AdminShell({
  businessName,
  tagline,
  address,
  adminName,
  adminEmail,
  signOutAction,
  children,
}: {
  businessName: string;
  tagline: string | null;
  address: string | null;
  adminName: string;
  adminEmail: string | null;
  signOutAction: () => void | Promise<void>;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const pathname = usePathname();
  const counts = useCounts(pathname);
  const waiting = (counts?.inbox ?? 0) + (counts?.notifications ?? 0);
  const menuButton = useRef<HTMLButtonElement>(null);
  const signOutDialog = useRef<HTMLDialogElement>(null);
  const railWidth = open ? 'md:w-64' : 'md:w-14';
  const initials =
    adminName
      .trim()
      .split(/\s+/)
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase() || '?';

  function closeMenu() {
    setMenuOpen(false);
    menuButton.current?.focus({ preventScroll: true });
  }

  return (
    <div className="flex min-h-screen flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
      <div className="no-print sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-surface px-2 md:hidden">
        <button
          ref={menuButton}
          type="button"
          aria-label={waiting > 0 ? `Open menu, ${waiting} waiting` : 'Open menu'}
          aria-expanded={menuOpen}
          onClick={() => {
            // The phone menu always has its labels, also after the sidebar was collapsed on a wider screen.
            setOpen(true);
            setMenuOpen(true);
          }}
          className="relative flex size-11 shrink-0 items-center justify-center rounded-lg text-text"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" />
          </svg>
          {waiting > 0 ? (
            <span className="absolute top-2 right-2 size-2.5 rounded-full border-2 border-surface bg-danger" />
          ) : null}
        </button>
        <Link href="/" className="flex min-w-0 items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- static public asset, no optimization needed */}
          <img src="/logo.png" alt="" width={36} height={36} className="shrink-0 rounded-md" />
          <span className="truncate font-semibold text-text">{businessName}</span>
        </Link>
      </div>

      <div className="no-print sticky top-0 z-20 hidden h-[65px] items-stretch border-b border-border bg-surface md:flex">
        <div
          className={`relative flex shrink-0 items-center gap-3 px-4 py-3 transition-[width] md:border-r md:border-border ${railWidth} ${open ? '' : 'md:px-2'}`}
        >
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary text-text-on-primary">
            <Icon>
              <path d="M3 10.5 12 3l9 7.5" />
              <path d="M5 9v11h14V9" />
              <path d="M10 20v-6h4v6" />
            </Icon>
          </span>
          {open ? (
            <p className="whitespace-nowrap text-base font-semibold text-text">Admin console</p>
          ) : null}
          {/* Sits on the menu's right edge, half over the page. */}
          <button
            type="button"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
            className="ml-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-text-on-primary shadow-md transition hover:bg-primary-hover md:absolute md:-right-3.5 md:top-1/2 md:-translate-y-1/2"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {open ? <polyline points="15 18 9 12 15 6" /> : <polyline points="9 18 15 12 9 6" />}
            </svg>
          </button>
        </div>
        {/*
          Centered independently of the rail's width via absolute
          positioning, so it stays put in the middle of the bar
          instead of drifting as the sidebar opens/collapses.
        */}
        <div className="absolute inset-y-0 left-1/2 flex -translate-x-1/2 justify-center">
          <div className="flex items-center">
            <AdminHeaderContent businessName={businessName} tagline={tagline} address={address} />
          </div>
        </div>
      </div>

      {menuOpen ? (
        <div
          aria-hidden="true"
          onClick={closeMenu}
          className="no-print fixed inset-0 z-30 touch-none bg-black/50 md:hidden"
        />
      ) : null}

      <div className="flex flex-1 flex-col md:flex-row">
        {/* Pinned below the 65px top bar (64px logo + border) while the page
            scrolls. On a short screen only the links scroll (admin-nav.tsx):
            the theme switch and sign-out always stay in view. */}
        <aside
          onKeyDown={(e) => {
            // Escape in the sign-out pop-up closes only the pop-up.
            if (e.key === 'Escape' && menuOpen && !signOutDialog.current?.open) closeMenu();
          }}
          onClick={(e) => {
            if ((e.target as Element).closest('a')) setMenuOpen(false);
          }}
          className={`no-print flex shrink-0 flex-col overflow-hidden border-r border-border bg-surface py-4 short:py-3 max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:w-[min(20rem,85vw)] max-md:pb-[max(1rem,env(safe-area-inset-bottom))] max-md:transition-[translate,visibility] max-md:duration-200 max-md:ease-out motion-reduce:transition-none md:sticky md:top-[65px] md:z-10 md:h-[calc(100dvh-65px)] md:transition-[width] ${railWidth} ${
            menuOpen ? '' : 'max-md:invisible max-md:-translate-x-full'
          } ${open ? 'px-4' : 'px-2'}`}
        >
          <div className="mb-3 flex items-center justify-between md:hidden">
            <p className="font-semibold text-text">Admin console</p>
            <button
              type="button"
              aria-label="Close menu"
              onClick={closeMenu}
              className="-mr-2 flex size-11 items-center justify-center rounded-lg text-text-secondary"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <AdminNav collapsed={!open} counts={counts} onExpand={() => setOpen(true)} />

          <div className="flex shrink-0 flex-col pb-4 pt-4 short:py-2">
            <ThemeToggle collapsed={!open} />
          </div>
          <div className={`flex shrink-0 items-center gap-2 border-t border-border pt-4 short:pt-2 ${open ? '' : 'flex-col'}`}>
            <div
              title={open ? undefined : `${adminName}${adminEmail ? ` · ${adminEmail}` : ''}`}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-muted text-sm font-semibold text-primary"
            >
              {initials}
            </div>
            {open ? (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-text">{adminName}</p>
                {adminEmail ? <p className="truncate text-xs text-text-secondary">{adminEmail}</p> : null}
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => signOutDialog.current?.showModal()}
              title="Sign out"
              aria-label="Sign out"
              className="shrink-0 rounded-md p-2 max-md:p-3 text-text-secondary transition hover:bg-surface-muted hover:text-text"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="shrink-0"
              >
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                <polyline points="16 17 21 12 16 7" />
                <line x1="21" y1="12" x2="9" y2="12" />
              </svg>
            </button>
            <dialog
              ref={signOutDialog}
              className="m-auto w-[min(24rem,90vw)] rounded-lg border border-border bg-surface p-5 text-text shadow-lg backdrop:bg-black/40"
            >
              <h2 className="text-lg font-semibold">Sign out?</h2>
              <p className="mt-2 text-sm text-text-secondary">
                You will need to sign in again to use the admin pages.
              </p>
              <form action={signOutAction} className="mt-4 flex justify-end gap-2">
                <SecondaryButton type="button" onClick={() => signOutDialog.current?.close()}>
                  Cancel
                </SecondaryButton>
                <DangerButton type="submit">Sign out</DangerButton>
              </form>
            </dialog>
          </div>
        </aside>
        <main className="relative min-w-0 flex-1 overflow-x-clip bg-surface-muted px-4 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:p-10">
          {children}
        </main>
      </div>

      <nav
        aria-label="Main pages"
        className="no-print fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {TABS.map(({ href, label }) => {
          const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium ${
                active ? 'text-primary' : 'text-text-secondary'
              }`}
            >
              <span className={`rounded-full px-4 py-1 ${active ? 'bg-primary-muted' : ''}`}>{ICONS[label]}</span>
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
