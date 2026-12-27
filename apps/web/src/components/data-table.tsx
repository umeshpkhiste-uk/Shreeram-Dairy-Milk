import Link from 'next/link';
import type { ReactNode } from 'react';

import { Icon } from './icon';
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
  defaultSort: K,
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
      <nav aria-label="Pages" className="flex flex-wrap items-center gap-3 tabular-nums">
        <span>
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
