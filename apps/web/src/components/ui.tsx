import type { ReactNode } from 'react';

import type { StatusTone } from '@shreeram/shared';

import { BackButton } from './back-button';
import { PageTop } from './page-top';

/** Small, shared presentational primitives — kept deliberately minimal (see docs/web-admin.md). */

// Re-exported here (not defined here) because they need client-side state
// (the click guard) — see buttons.tsx for why that can't live in this file.
export { PrimaryButton, SecondaryButton, InfoButton, WarningButton, DangerButton } from './buttons';
export { buttonClass } from './button-styles';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-lg border border-border bg-surface p-4 shadow-sm md:p-5 ${className}`}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  back = false,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  /** Shows the Back button; a path is where it goes when there is no page before this one. */
  back?: boolean | string;
}) {
  return (
    <PageTop className="flex flex-wrap items-start justify-between gap-4 md:mb-3">
      <div className="page-title flex items-start gap-3 md:gap-4">
        {back ? <BackButton fallbackHref={back === true ? undefined : back} /> : null}
        <div className="max-md:self-center">
          <h1 className="text-xl md:text-2xl font-semibold text-text">{title}</h1>
          {description ? <p className="mt-1 text-sm text-text-secondary max-md:hidden">{description}</p> : null}
        </div>
      </div>
      {description || actions ? (
        <div className="flex flex-wrap items-center gap-2 max-md:mb-4 max-md:justify-end">
          {description ? <p className="mr-auto text-sm text-text-secondary md:hidden">{description}</p> : null}
          {actions}
        </div>
      ) : null}
    </PageTop>
  );
}

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-surface-muted text-text-secondary',
  success: 'bg-success-bg text-success',
  warning: 'bg-warning-bg text-warning',
  danger: 'bg-danger-bg text-danger',
  info: 'bg-info-bg text-info',
};

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: StatusTone }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]}`}>
      {label}
    </span>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="rounded-lg border border-dashed border-border px-6 py-12 text-center">
      <p className="text-sm font-medium text-text">{title}</p>
      {description ? <p className="mt-1 text-sm text-text-secondary">{description}</p> : null}
    </div>
  );
}

export function ErrorText({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger">
      {message}
    </p>
  );
}

/** Its rows turn into cards on a phone: see "Lists on a phone" in globals.css. */
export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="list-table w-full min-w-[640px] text-left text-sm">{children}</table>
    </div>
  );
}
