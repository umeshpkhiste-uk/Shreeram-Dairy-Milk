import Link from 'next/link';

import {
  firstOfMonth,
  formatDate,
  formatPaiseAsRupees,
  parseRupeesToPaise,
  PAYMENT_METHOD_OPTIONS,
  shiftDate,
  shiftMonth,
  todayInBusinessTimezone,
} from '@shreeram/shared';

import {
  customerCount,
  FILTER_FIELD_CLASS,
  ListTable,
  MonthSwitcher,
  readTableState,
  TableFooter,
  Totals,
} from '@/components/data-table';
import { ClearFiltersButton, FilterForm } from '@/components/filter-form';
import { RowToggle } from '@/components/row-toggle';
import { Badge, buttonClass, PageHeader } from '@/components/ui';
import { getPaymentTotals, listPaymentPage, PAYMENT_SORT_COLUMNS } from '@/lib/data/payments';
import { createClient } from '@/lib/supabase/server';

import { DeleteBillButton } from '../billing/delete-bill-button';

const FILTERS = ['date', 'name', 'method', 'reference', 'min', 'bill', 'status'] as const;

type Params = Partial<Record<(typeof FILTERS)[number] | 'month' | 'sort' | 'per' | 'page', string>>;
type PageProps = { searchParams: Promise<Params> };

export default async function PaymentsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const thisMonth = firstOfMonth(todayInBusinessTimezone());
  const month = params.month === 'all' ? null : firstOfMonth(params.month ?? thisMonth);
  // Newest first until a heading is clicked.
  const table = readTableState('/payments', { ...params, sort: params.sort ?? '-date' }, PAYMENT_SORT_COLUMNS, 'date');
  const status = params.status === 'undone' || params.status === 'all' ? params.status : 'received';

  const supabase = await createClient();
  const [{ rows, total, page }, totals] = await Promise.all([
    listPaymentPage(
      supabase,
      {
        month,
        date: /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? '') ? params.date : undefined,
        name: params.name,
        bill: params.bill,
        reference: params.reference,
        method: PAYMENT_METHOD_OPTIONS.find((m) => m.value === params.method)?.value,
        minAmountPaise: params.min ? parseRupeesToPaise(params.min) : null,
        status,
      },
      table.sort,
      table,
    ),
    getPaymentTotals(supabase, month),
  ]);
  const filtered = FILTERS.some((f) => params[f] && !(f === 'status' && params[f] === 'received'));
  const received = (methods: string[]) => {
    const used = totals.filter((t) => methods.includes(t.method));
    return {
      value: formatPaiseAsRupees(used.reduce((sum, t) => sum + t.amount_paise, 0)),
      note: customerCount(new Set(used.flatMap((t) => t.customer_ids)).size),
    };
  };

  return (
    <div>
      <PageHeader
        back
        title="Payments"
        actions={
          month ? (
            <>
              <Link href={table.href({ month: 'all' })} className={buttonClass('secondary')}>
                All months
              </Link>
              <MonthSwitcher month={month} thisMonth={thisMonth} hrefFor={(m) => table.href({ month: m, date: undefined })} />
            </>
          ) : (
            <Link href={table.href({ month: thisMonth, date: undefined })} className={buttonClass('secondary')}>
              This month
            </Link>
          )
        }
      />

      <Totals
        items={[
          {
            label: month ? 'Received this month' : 'Received, all months',
            ...received(PAYMENT_METHOD_OPTIONS.map((m) => m.value)),
          },
          { label: 'UPI', ...received(['upi']) },
          { label: 'Cash', ...received(['cash']) },
          { label: 'Bank transfer and other', ...received(['bank_transfer', 'other']) },
        ]}
      />

      <FilterForm className="overflow-clip rounded-lg border border-border bg-surface shadow-sm">
        <input type="hidden" name="month" value={month ?? 'all'} />
        <input type="hidden" name="sort" value={params.sort ?? ''} />

        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
          <p className="text-sm text-text-secondary" aria-live="polite">
            <span className="font-semibold text-text tabular-nums">{total}</span>{' '}
            {total === 1 ? 'payment' : 'payments'}
            {filtered ? ' found' : ''}
          </p>
          <div className="flex flex-wrap items-center gap-3 max-md:w-full max-md:[&>select]:flex-1">
            <select
              name="status"
              aria-label="Received or undone"
              defaultValue={status}
              className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
            >
              <option value="received">Received</option>
              <option value="undone">Undone</option>
              <option value="all">Received and undone</option>
            </select>
            {filtered ? <ClearFiltersButton keep={['per']} /> : null}
          </div>
        </div>

        <ListTable
          table={table}
          empty={rows.length === 0 ? (filtered ? 'No payments match these filters' : 'No payments yet') : null}
          columns={[
            {
              label: 'Date',
              width: 15,
              sortBy: 'date',
              descendingFirst: true,
              filter: (
                <input
                  type="date"
                  name="date"
                  aria-label="Filter by payment date"
                  min={month ?? undefined}
                  max={month ? shiftDate(shiftMonth(month, 1), -1) : undefined}
                  defaultValue={params.date}
                  className={FILTER_FIELD_CLASS}
                />
              ),
            },
            {
              label: 'Customer',
              width: 18.5,
              sortBy: 'name',
              filter: (
                <input name="name" aria-label="Filter by customer" defaultValue={params.name} placeholder="Search name" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Method',
              width: 11,
              filter: (
                <select name="method" aria-label="Filter by method" defaultValue={params.method ?? ''} className={FILTER_FIELD_CLASS}>
                  <option value="">Any</option>
                  {PAYMENT_METHOD_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
              ),
            },
            {
              label: 'Reference',
              width: 13,
              filter: (
                <input name="reference" aria-label="Filter by reference or UTR number" defaultValue={params.reference} placeholder="UTR" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Amount',
              width: 11.5,
              sortBy: 'amount',
              descendingFirst: true,
              filter: (
                <input name="min" inputMode="decimal" aria-label="Filter by lowest amount, in rupees" defaultValue={params.min} placeholder="From ₹" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Bill',
              width: 13,
              filter: (
                <input name="bill" aria-label="Filter by bill number" defaultValue={params.bill} placeholder="Bill number" className={FILTER_FIELD_CLASS} />
              ),
            },
            { label: 'Actions', width: 18, hideLabel: true },
          ]}
        >
          {rows.map((p) => (
            <tr key={p.id} className="hover:bg-surface-muted">
              <td className="px-2 py-2.5 text-text-secondary tabular-nums max-md:order-3">{formatDate(p.payment_date)}</td>
              <td className="px-2 py-2.5">
                <Link href={`/customers/${p.customer_id}`} className={`inline-block max-w-full ${buttonClass('secondary')}`}>
                  {p.full_name}
                </Link>
              </td>
              <td data-label="Method" className="px-2 py-2.5 text-text-secondary">
                {PAYMENT_METHOD_OPTIONS.find((m) => m.value === p.method)?.label ?? p.method}
              </td>
              <td data-label="Reference" className="px-2 py-2.5 break-words text-text-secondary">{p.transaction_reference ?? '—'}</td>
              <td className="px-2 py-2.5 font-semibold text-text tabular-nums max-md:order-1 max-md:text-right">
                {formatPaiseAsRupees(p.amount_paise)}
                {p.undone ? (
                  <span className="mt-1 block font-normal">
                    <Badge label="Undone" tone="warning" />
                  </span>
                ) : null}
              </td>
              <td data-label="Bill" className="px-2 py-2.5 break-words text-text-secondary">{p.bill_number}</td>
              <td data-label="" className="px-2 py-2.5">
                <div className="flex justify-end gap-2">
                  <Link href={`/billing/${p.bill_id}`} className={buttonClass('info')}>
                    View
                  </Link>
                  <DeleteBillButton billId={p.bill_id} billNumber={p.bill_number} />
                </div>
              </td>
              <RowToggle name={`the payment of ${p.full_name}`} />
            </tr>
          ))}
        </ListTable>

        <TableFooter {...table} page={page} total={total} />
      </FilterForm>
    </div>
  );
}
