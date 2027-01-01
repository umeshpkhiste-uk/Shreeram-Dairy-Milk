import {
  firstOfMonth,
  formatBillingMonth,
  formatPaiseAsRupees,
  parseRupeesToPaise,
  shiftMonth,
  todayInBusinessTimezone,
} from '@shreeram/shared';
import Link from 'next/link';

import {
  customerCount,
  FILTER_FIELD_CLASS,
  ListTable,
  matches,
  MonthSwitcher,
  pageOf,
  readTableState,
  TableFooter,
  Totals,
} from '@/components/data-table';
import { ClearFiltersButton, FilterForm } from '@/components/filter-form';
import { RowToggle } from '@/components/row-toggle';
import { buttonClass, PageHeader, Table } from '@/components/ui';
import { getBillingMonthTotals, listBillsForMonth } from '@/lib/data/bills';
import { listCustomers } from '@/lib/data/customers';
import { listPaymentsForBillIds } from '@/lib/data/payments';
import { createClient } from '@/lib/supabase/server';

import { DeleteBillButton } from '../billing/delete-bill-button';

import { buildBillingSummaryRows, sumBillingSummaryTotals } from './billing-summary';

const FILTERS = ['name', 'bill', 'previous', 'billed', 'paid', 'due', 'dueFrom'] as const;
const SORT_FIELDS = {
  name: 'customerName',
  previous: 'previousPaise',
  billed: 'billedPaise',
  paid: 'paidPaise',
  due: 'outstandingPaise',
} as const;

type Params = Partial<Record<(typeof FILTERS)[number] | 'month' | 'sort' | 'per' | 'page', string>>;
/** Whether an amount is at least what was typed; an empty or unfinished box matches everything. */
const atLeast = (paise: number, typed: string | undefined) => paise >= (parseRupeesToPaise(typed ?? '') ?? -Infinity);

type PageProps = { searchParams: Promise<Params> };

export default async function ReportsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const thisMonth = firstOfMonth(todayInBusinessTimezone());
  const month = firstOfMonth(params.month ?? thisMonth);
  const table = readTableState('/reports', params, SORT_FIELDS, 'name');
  const recentMonths = Array.from({ length: 6 }, (_, i) => shiftMonth(month, -i));

  const supabase = await createClient();
  const [bills, customers, recentTotals] = await Promise.all([
    listBillsForMonth(supabase, month),
    listCustomers(supabase, { status: 'all' }),
    Promise.all(recentMonths.map((m) => getBillingMonthTotals(supabase, m))),
  ]);
  const payments = await listPaymentsForBillIds(supabase, bills.map((b) => b.id));
  const allRows = buildBillingSummaryRows(bills, customers, payments);
  const totals = sumBillingSummaryTotals(allRows);
  // One row is one customer's bill.
  const customersWith = (field: 'previousPaise' | 'billedPaise' | 'paidPaise' | 'outstandingPaise') =>
    customerCount(allRows.filter((r) => r[field] > 0).length);
  const { rows, total, page } = pageOf(
    allRows.filter(
      (r) =>
        matches(r.customerName, params.name) &&
        matches(r.billNumber, params.bill) &&
        atLeast(r.previousPaise, params.previous) &&
        atLeast(r.billedPaise, params.billed) &&
        atLeast(r.paidPaise, params.paid) &&
        atLeast(r.outstandingPaise, params.dueFrom) &&
        (!params.due || (params.due === 'yes' ? r.outstandingPaise > 0 : r.outstandingPaise <= 0)),
    ),
    table,
    (r) => r[SORT_FIELDS[table.sort.by]],
  );
  const filtered = FILTERS.some((f) => params[f]);

  return (
    <div>
      <PageHeader
        back
        title="Reports"
        actions={
          <>
            <MonthSwitcher month={month} thisMonth={thisMonth} hrefFor={(m) => table.href({ month: m })} />
            <Link href={`/reports/print?month=${month}`} target="_blank" className={buttonClass('info')}>
              Print / Save as PDF
            </Link>
          </>
        }
      />

      <Totals
        items={[
          { label: 'Previous balance', value: formatPaiseAsRupees(totals.previous), note: customersWith('previousPaise') },
          { label: 'Billed this month', value: formatPaiseAsRupees(totals.billed), note: customersWith('billedPaise') },
          { label: 'Paid', value: formatPaiseAsRupees(totals.paid), note: customersWith('paidPaise') },
          { label: 'Outstanding', value: formatPaiseAsRupees(totals.outstanding), note: customersWith('outstandingPaise') },
        ]}
      />

      <FilterForm className="overflow-clip rounded-lg border border-border bg-surface shadow-sm">
        <input type="hidden" name="month" value={month} />
        <input type="hidden" name="sort" value={params.sort ?? ''} />

        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
          <p className="text-sm text-text-secondary" aria-live="polite">
            <span className="font-semibold text-text tabular-nums">{total}</span> {total === 1 ? 'bill' : 'bills'}
            {filtered ? ' found' : ''}
          </p>
          {filtered ? <ClearFiltersButton keep={['per']} /> : null}
        </div>

        <ListTable
          table={table}
          empty={rows.length === 0 ? (filtered ? 'No bills match these filters' : 'No bills for this month yet') : null}
          columns={[
            {
              label: 'Customer',
              width: 19.5,
              sortBy: 'name',
              filter: (
                <input name="name" aria-label="Filter by customer" defaultValue={params.name} placeholder="Search name" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Bill',
              width: 16,
              filter: (
                <input name="bill" aria-label="Filter by bill number" defaultValue={params.bill} placeholder="Bill number" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Previous',
              width: 11,
              sortBy: 'previous',
              descendingFirst: true,
              filter: (
                <input name="previous" inputMode="decimal" aria-label="Filter by lowest previous balance, in rupees" defaultValue={params.previous} placeholder="From ₹" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Billed',
              width: 11,
              sortBy: 'billed',
              descendingFirst: true,
              filter: (
                <input name="billed" inputMode="decimal" aria-label="Filter by lowest billed amount, in rupees" defaultValue={params.billed} placeholder="From ₹" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Paid',
              width: 11,
              sortBy: 'paid',
              descendingFirst: true,
              filter: (
                <input name="paid" inputMode="decimal" aria-label="Filter by lowest paid amount, in rupees" defaultValue={params.paid} placeholder="From ₹" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Outstanding',
              width: 13.5,
              sortBy: 'due',
              descendingFirst: true,
              filter: (
                <div className="flex flex-col gap-1">
                  <select name="due" aria-label="Filter by outstanding" defaultValue={params.due ?? ''} className={FILTER_FIELD_CLASS}>
                    <option value="">Any</option>
                    <option value="yes">Due</option>
                    <option value="no">No dues</option>
                  </select>
                  <input name="dueFrom" inputMode="decimal" aria-label="Filter by lowest outstanding amount, in rupees" defaultValue={params.dueFrom} placeholder="From ₹" className={FILTER_FIELD_CLASS} />
                </div>
              ),
            },
            { label: 'Actions', width: 18, hideLabel: true },
          ]}
        >
          {rows.map((r) => (
            <tr key={r.billId} className="hover:bg-surface-muted">
              <td className="px-2 py-2.5 font-medium text-text">{r.customerName}</td>
              <td className="px-2 py-2.5 break-words text-text-secondary max-md:order-2">{r.billNumber}</td>
              <td data-label="Previous" className="px-2 py-2.5 tabular-nums">{formatPaiseAsRupees(r.previousPaise)}</td>
              <td data-label="Billed" className="px-2 py-2.5 tabular-nums">{formatPaiseAsRupees(r.billedPaise)}</td>
              <td data-label="Paid" className="px-2 py-2.5 tabular-nums">{formatPaiseAsRupees(r.paidPaise)}</td>
              <td className={`px-2 py-2.5 tabular-nums max-md:order-1 max-md:text-right ${r.outstandingPaise > 0 ? 'font-semibold text-danger' : ''}`}>
                {formatPaiseAsRupees(r.outstandingPaise)}
              </td>
              <td data-label="" className="px-2 py-2.5">
                <div className="flex justify-end gap-2">
                  <Link href={`/billing/${r.billId}`} className={buttonClass('info')}>
                    View
                  </Link>
                  <DeleteBillButton billId={r.billId} billNumber={r.billNumber} />
                </div>
              </td>
              <RowToggle name={r.customerName} />
            </tr>
          ))}
        </ListTable>

        <TableFooter {...table} page={page} total={total} />
      </FilterForm>

      <h2 className="mt-8 mb-3 text-lg font-semibold text-text">Month by month</h2>
      <Table>
        <thead className="bg-surface-muted text-xs font-medium uppercase text-text-secondary">
          <tr>
            <th className="px-4 py-3">Month</th>
            <th className="px-4 py-3">Customers billed</th>
            <th className="px-4 py-3 text-right">Billed</th>
            <th className="px-4 py-3 text-right">Paid on these bills</th>
            <th className="px-4 py-3"><span className="sr-only">Action</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border bg-surface">
          {recentMonths.map((m, i) => (
            <tr key={m}>
              <td className="px-4 py-3 font-medium text-text">{formatBillingMonth(m)}</td>
              <td data-label="Customers billed" className="px-4 py-3 text-text-secondary tabular-nums">{recentTotals[i].billed_customers}</td>
              <td data-label="Billed" className="px-4 py-3 text-right tabular-nums">{formatPaiseAsRupees(recentTotals[i].charges_paise)}</td>
              <td data-label="Paid on these bills" className="px-4 py-3 text-right tabular-nums">{formatPaiseAsRupees(recentTotals[i].paid_paise)}</td>
              <td className="px-4 py-3 text-right">
                {m === month ? (
                  <span className="text-text-secondary">Shown above</span>
                ) : (
                  <Link href={`/reports?month=${m}`} className={`inline-block ${buttonClass('info')}`}>
                    Open
                  </Link>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </Table>
    </div>
  );
}
