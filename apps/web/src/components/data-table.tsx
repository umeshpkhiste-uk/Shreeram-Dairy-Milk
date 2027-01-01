import { formatBillingMonth, formatQuantity, shiftMonth, type ProductUnit } from '@shreeram/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Icon } from './icon';
import { FiltersToggle } from './row-toggle';
import { buttonClass } from './ui';

/** Paging, sorting and filter boxes for a list whose state lives in the page's address. */

type Params = Record<string, string | undefined>;

const PAGE_SIZES = [10, 25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;

export const FILTER_FIELD_CLASS =
  'w-full rounded-md border border-border bg-surface px-2 py-1.5 text-sm font-normal normal-case text-text outline-none focus:border-primary';

export function readTableState<K extends string>(
  path: string,
  params: Params,
  sortKeys: Record<K, unknown>,
  defaultSort: NoInfer<K>,
) {
  const sortParam = params.sort ?? '';
  const sortName = sortParam.replace(/^-/, '');
  return {
    sort: {
      by: Object.hasOwn(sortKeys, sortName) ? (sortName as K) : defaultSort,
      descending: sortParam.startsWith('-'),
    },
    perPage: PAGE_SIZES.includes(Number(params.per)) ? Number(params.per) : DEFAULT_PAGE_SIZE,
    page: Math.max(1, Math.trunc(Number(params.page)) || 1),
    /** The same list with some of its state changed; it starts again from page 1. */
    href(changes: Params) {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries({ ...params, page: undefined, ...changes })) {
        if (value) query.set(key, value);
      }
      return `${path}?${query}`;
    },
  };
}

type TableState = ReturnType<typeof readTableState<string>>;

/** Sorts and pages a list that is already loaded whole. */
export function pageOf<T>(
  rows: T[],
  { sort, page, perPage }: Pick<TableState, 'sort' | 'page' | 'perPage'>,
  valueOf: (row: T) => string | number,
) {
  const sorted = rows.toSorted((a, b) => {
    const [x, y] = [valueOf(a), valueOf(b)];
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
    return sort.descending ? -order : order;
  });
  // Past the last page, e.g. an old link: show the first one.
  const shown = (page - 1) * perPage < rows.length ? page : 1;
  return { rows: sorted.slice((shown - 1) * perPage, shown * perPage), total: rows.length, page: shown };
}

/** Whether `text` contains what was typed in a filter box; an empty box matches everything. */
export const matches = (text: string | null, typed: string | undefined) =>
  !typed || (text ?? '').toLowerCase().includes(typed.toLowerCase());

/** A dropdown's choices: each quantity among `items`, smallest first. */
export function QuantityOptions({ items }: { items: { quantity: number; unit: ProductUnit | undefined }[] }) {
  const labels = new Map<number, Set<string>>();
  for (const { quantity, unit } of items) {
    labels.set(quantity, (labels.get(quantity) ?? new Set()).add(formatQuantity(quantity, unit)));
  }
  return [...labels]
    .sort(([a], [b]) => a - b)
    .map(([quantity, label]) => (
      <option key={quantity} value={quantity}>
        {[...label].join(' / ')}
      </option>
    ));
}

export type Column = {
  label: string;
  /** Share of the table's width, in percent. */
  width: number;
  sortBy?: string;
  descendingFirst?: boolean;
  /** The filter box under the heading; use FILTER_FIELD_CLASS. */
  filter?: ReactNode;
  hideLabel?: boolean;
};

/**
 * A list's table, with a filter under each heading. Goes inside the list's FilterForm.
 * On a phone its rows are cards: see "Lists on a phone" in globals.css.
 */
export function ListTable({
  table,
  columns,
  empty,
  children,
}: {
  table: Pick<TableState, 'sort' | 'href'>;
  columns: Column[];
  /** Said instead of rows when there are none. */
  empty: string | null;
  children: ReactNode;
}) {
  return (
    // relative: keeps the hidden labels inside the scrolling area.
    <div className="@container">
    <div className="relative overflow-x-auto border-y border-border @min-[56rem]:overflow-visible">
      <table className="list-table w-full min-w-[56rem] table-fixed text-left text-sm">
        <colgroup>
          {columns.map((c) => (
            <col key={c.label} style={{ width: `${c.width}%` }} />
          ))}
        </colgroup>
        {/* Where the whole table fits, its headings stay in view below the page top. */}
        <thead className="bg-surface-muted text-text-secondary @min-[56rem]:sticky @min-[56rem]:top-[calc(64px+var(--page-top-height,0px))] @min-[56rem]:z-5 @min-[56rem]:shadow-[0_1px_0_var(--color-border)]">
          <tr className="text-xs font-medium uppercase">
            {columns.map((c) =>
              c.sortBy ? (
                <SortHeading key={c.label} table={table} by={c.sortBy} label={c.label} descendingFirst={c.descendingFirst} />
              ) : (
                <th key={c.label} className="px-2 pt-3 pb-1">
                  {c.hideLabel ? <span className="sr-only">{c.label}</span> : c.label}
                </th>
              ),
            )}
          </tr>
          <tr className="list-filters border-b border-border">
            {columns.map((c) => (
              <td key={c.label} data-label={c.label} className="px-2 pt-1 pb-3 align-top">
                {c.filter}
              </td>
            ))}
            <FiltersToggle />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {empty ? (
            <tr>
              <td colSpan={columns.length} className="px-4 py-12 text-center font-medium text-text">
                {empty}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
    </div>
    </div>
  );
}

/** Previous month, its name, next month. */
export function MonthSwitcher({
  month,
  thisMonth,
  hrefFor,
}: {
  month: string;
  thisMonth: string;
  hrefFor: (month: string) => string;
}) {
  return (
    <div className="flex items-center gap-2">
      {month === thisMonth ? null : (
        <Link href={hrefFor(thisMonth)} className={buttonClass('secondary')}>
          This month
        </Link>
      )}
      <Link href={hrefFor(shiftMonth(month, -1))} aria-label="Previous month" className={buttonClass('secondary')}>
        ‹
      </Link>
      <span className="min-w-32 text-center text-sm font-medium text-text">{formatBillingMonth(month)}</span>
      <Link href={hrefFor(shiftMonth(month, 1))} aria-label="Next month" className={buttonClass('secondary')}>
        ›
      </Link>
    </div>
  );
}

export const customerCount = (n: number) => (n === 1 ? '1 customer' : `${n} customers`);

/** The figures above a list. */
export function Totals({ items }: { items: { label: string; value: string; note?: string }[] }) {
  return (
    <dl className="mb-4 grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg border border-border bg-surface p-4 md:mb-6 md:gap-x-6 md:gap-y-4 md:p-5 shadow-sm md:grid-cols-4">
      {items.map(({ label, value, note }) => (
        <div key={label}>
          <dt className="text-sm text-text-secondary">{label}</dt>
          <dd className="mt-0.5 text-lg font-semibold text-text tabular-nums">{value}</dd>
          {note ? <dd className="text-sm text-text-secondary tabular-nums">{note}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/** A column heading that sorts; clicking it again reverses the order. */
export function SortHeading({
  table: { sort, href },
  by,
  label,
  descendingFirst = false,
}: {
  table: Pick<TableState, 'sort' | 'href'>;
  by: string;
  label: string;
  descendingFirst?: boolean;
}) {
  const current = sort.by === by;
  const next = current ? !sort.descending : descendingFirst;
  return (
    <th
      className="px-2 pt-3 pb-1"
      aria-sort={current ? (sort.descending ? 'descending' : 'ascending') : undefined}
    >
      <Link
        href={href({ sort: `${next ? '-' : ''}${by}` })}
        scroll={false}
        title={`Sort by ${label.toLowerCase()}`}
        className="inline-flex items-center gap-1 rounded-sm hover:text-text"
      >
        {label}
        <span className={current ? 'text-primary' : 'opacity-40'}>
          <Icon>
            <path d={!current ? 'M8 10l4-4 4 4M8 14l4 4 4-4' : sort.descending ? 'M7 10l5 5 5-5' : 'M7 14l5-5 5 5'} />
          </Icon>
        </span>
      </Link>
    </th>
  );
}

/** Rows per page and Previous / Next. Goes inside the list's FilterForm. */
export function TableFooter({
  perPage,
  href,
  page,
  total,
}: Pick<TableState, 'perPage' | 'href'> & { page: number; total: number }) {
  const pageCount = Math.max(1, Math.ceil(total / perPage));
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-text-secondary">
      <label className="flex items-center gap-2">
        Show
        <select
          name="per"
          defaultValue={perPage}
          className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        >
          {PAGE_SIZES.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        per page
      </label>
      <nav aria-label="Pages" className="flex flex-wrap items-center gap-3 tabular-nums max-md:w-full max-md:justify-between">
        <span className="max-md:hidden">
          {total === 0 ? '0' : `${(page - 1) * perPage + 1}–${Math.min(page * perPage, total)}`} of {total}
        </span>
        <PageLink href={page > 1 ? href({ page: String(page - 1) }) : null}>Previous</PageLink>
        <span className="font-medium text-text">
          Page {page} of {pageCount}
        </span>
        <PageLink href={page < pageCount ? href({ page: String(page + 1) }) : null}>Next</PageLink>
      </nav>
    </div>
  );
}

function PageLink({ href, children }: { href: string | null; children: ReactNode }) {
  return href ? (
    <Link href={href} className={buttonClass('secondary')}>
      {children}
    </Link>
  ) : (
    <span aria-disabled="true" className={`${buttonClass('secondary')} cursor-not-allowed opacity-50`}>
      {children}
    </span>
  );
}
