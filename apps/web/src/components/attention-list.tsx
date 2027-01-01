import Link from 'next/link';

import { matches, pageOf, readTableState, TableFooter } from '@/components/data-table';
import { FilterForm } from '@/components/filter-form';
import { Badge, buttonClass, EmptyState } from '@/components/ui';
import type { AttentionItem } from '@/lib/data/attention';

export type AttentionParams = { type?: string; name?: string; sort?: string; per?: string; page?: string };

/** The Inbox and Notifications pages' shared list: choose a kind, search, open. */
export function AttentionList({
  items,
  path,
  params,
}: {
  items: AttentionItem[];
  path: string;
  params: AttentionParams;
}) {
  const kinds = [...new Map(items.map((i) => [i.label, i.tone]))];
  // A kind that is all done falls back to everything.
  const type = kinds.some(([label]) => label === params.type) ? params.type : undefined;
  const table = readTableState(path, { ...params, type }, { order: true }, 'order');
  const found = items.filter(
    (i) => (!type || i.label === type) && (matches(i.title, params.name) || matches(i.detail, params.name)),
  );
  // Kept in the order given: most urgent first.
  const { rows, total, page } = pageOf(found, table, () => 0);

  return (
    <FilterForm className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
      <input type="hidden" name="type" value={type ?? ''} />
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <nav aria-label="Kinds" className="flex flex-wrap gap-2">
          {[['All', 'neutral'] as const, ...kinds].map(([label, tone], i) => {
            const value = i === 0 ? undefined : label;
            const current = type === value;
            return (
              <Link
                key={label}
                href={table.href({ type: value })}
                replace
                scroll={false}
                aria-current={current || undefined}
                className={`flex items-center gap-2 ${buttonClass('secondary')} ${current ? 'border-primary bg-primary-muted text-primary' : ''}`}
              >
                {label}
                <Badge
                  label={String(value ? items.filter((item) => item.label === value).length : items.length)}
                  tone={tone}
                />
              </Link>
            );
          })}
        </nav>
        <input
          name="name"
          aria-label="Search"
          defaultValue={params.name}
          placeholder="Search name or bill"
          className="w-full rounded-md md:w-52 border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
        />
      </div>
      {rows.length === 0 ? (
        <div className="p-4">
          <EmptyState title="Nothing matches your search" />
        </div>
      ) : (
        <ul className="divide-y divide-border border-b border-border">
          {rows.map((item) => (
            <li key={item.id} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-surface-muted">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-medium text-text">
                  {item.title}
                  <Badge label={item.label} tone={item.tone} />
                </p>
                <p className="mt-0.5 text-sm text-text-secondary">{item.detail}</p>
              </div>
              <Link href={item.href} className={buttonClass('info')}>
                Open
              </Link>
            </li>
          ))}
        </ul>
      )}
      <TableFooter {...table} page={page} total={total} />
    </FilterForm>
  );
}
