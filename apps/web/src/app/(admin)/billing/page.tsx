import Link from 'next/link';

import {
  BILL_STATUS_LABEL,
  BILL_STATUS_TONE,
  firstOfMonth,
  formatBillingMonth,
  formatPaiseAsRupees,
  parseRupeesToPaise,
  todayInBusinessTimezone,
} from '@shreeram/shared';

import { FILTER_FIELD_CLASS, MonthSwitcher, readTableState, SortHeading, TableFooter, Totals } from '@/components/data-table';
import { ClearFiltersButton, FilterForm } from '@/components/filter-form';
import { Badge, buttonClass, PageHeader } from '@/components/ui';
import { BILLING_SORT_COLUMNS, countDrafts, getBillingMonthTotals, listBillingPage } from '@/lib/data/bills';
import { createClient } from '@/lib/supabase/server';

import { createMissingBillsAction, generateAllDraftsAction } from './actions';
import { BulkBillsButton } from './bulk-bills-button';
import { CreateBillButton } from './create-bill-button';

const FILTERS = ['name', 'mobile', 'bill', 'status', 'min', 'due'] as const;
const STATUSES = ['draft', 'finalized', 'partially_paid', 'paid'] as const;

type Params = Partial<Record<(typeof FILTERS)[number] | 'month' | 'sort' | 'per' | 'page', string>>;
type PageProps = { searchParams: Promise<Params> };

export default async function BillingListPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const thisMonth = firstOfMonth(todayInBusinessTimezone());
  const month = firstOfMonth(params.month ?? thisMonth);
  const table = readTableState('/billing', params, BILLING_SORT_COLUMNS, 'name');

  const supabase = await createClient();
  const [{ rows, total, page }, totals, drafts] = await Promise.all([
    listBillingPage(
      supabase,
      month,
      { ...params, minTotalPaise: params.min ? parseRupeesToPaise(params.min) : null },
      table.sort,
      table,
    ),
    getBillingMonthTotals(supabase, month),
    countDrafts(supabase, month),
  ]);
  const filtered = FILTERS.some((f) => params[f]);
  const withoutBill = totals.customers - totals.billed_customers;
  const monthName = formatBillingMonth(month);

  return (
    <div>
      <PageHeader
        title="Billing"
        actions={
          <MonthSwitcher month={month} thisMonth={thisMonth} hrefFor={(m) => table.href({ month: m })} />
        }
      />

      <Totals
        items={[
          { label: 'Customers billed', value: `${totals.billed_customers} of ${totals.customers}` },
          { label: 'Charged this month', value: formatPaiseAsRupees(totals.charges_paise) },
          { label: 'Received', value: formatPaiseAsRupees(totals.paid_paise) },
          { label: 'Due, with earlier balance', value: formatPaiseAsRupees(totals.due_paise) },
        ]}
      />

      <FilterForm className="overflow-hidden rounded-lg border border-border bg-surface shadow-sm">
        <input type="hidden" name="month" value={month} />
        <input type="hidden" name="sort" value={params.sort ?? ''} />

        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
          <p className="text-sm text-text-secondary" aria-live="polite">
            <span className="font-semibold text-text tabular-nums">{total}</span>{' '}
            {total === 1 ? 'customer' : 'customers'}
            {filtered ? ' found' : ''}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            {month <= thisMonth ? (
              <>
                <BulkBillsButton
                  key={`create-${month}`}
                  show={withoutBill > 0}
                  label="Create all missing bills"
                  title={`Create all missing bills for ${monthName}?`}
                  description={`Customers without a bill for ${monthName}: ${withoutBill}. A draft bill is created for each one who has something to charge. Nothing is sent to customers.`}
                  warning={
                    month < thisMonth
                      ? null
                      : `${monthName} is not over yet, so these bills charge only up to today. The remaining days are added when you generate each bill after the month ends.`
                  }
                  confirmLabel="Yes, create bills"
                  doneWord="created"
                  action={createMissingBillsAction.bind(null, month)}
                />
                <BulkBillsButton
                  key={`generate-${month}`}
                  show={drafts > 0}
                  label={`Generate all drafts (${drafts})`}
                  title={`Generate all drafts for ${monthName}?`}
                  description={`Draft bills to generate: ${drafts}. Their amounts are brought up to date and count as due. Nothing is sent to customers: open each bill and press "Generate and send Bill" to send it on WhatsApp.`}
                  warning={
                    month < thisMonth
                      ? null
                      : `${monthName} is not over yet, so these bills charge only up to today. It is better to wait until the month ends; otherwise each bill has to be generated again.`
                  }
                  confirmLabel="Yes, generate bills"
                  doneWord="generated"
                  action={generateAllDraftsAction.bind(null, month)}
                />
              </>
            ) : null}
            {filtered ? (
              <ClearFiltersButton keep={['per']} />
            ) : withoutBill > 0 ? (
              // A full load, so the Status box below shows the choice too.
              <a href={table.href({ month, status: 'none' })} className={buttonClass('secondary')}>
                Show {withoutBill} without a bill
              </a>
            ) : null}
          </div>
        </div>

        <div className="overflow-x-auto border-y border-border">
          <table className="w-full min-w-[56rem] table-fixed text-left text-sm">
            <colgroup>
              <col className="w-[21%]" />
              <col className="w-[12.5%]" />
              <col className="w-[15.5%]" />
              <col className="w-[15%]" />
              <col className="w-[11.5%]" />
              <col className="w-[11.5%]" />
              <col className="w-[13%]" />
            </colgroup>
            <thead className="bg-surface-muted text-text-secondary">
              <tr className="text-xs font-medium uppercase">
                <SortHeading table={table} by="name" label="Customer" />
                <th className="px-2 pt-3 pb-1">Mobile</th>
                <th className="px-2 pt-3 pb-1">Bill number</th>
                <th className="px-2 pt-3 pb-1">Status</th>
                <SortHeading table={table} by="total" label="Total" descendingFirst />
                <SortHeading table={table} by="due" label="Due" descendingFirst />
                <th className="px-2 pt-3 pb-1">
                  <span className="sr-only">Action</span>
                </th>
              </tr>
              <tr className="border-b border-border">
                <th className="px-2 pt-1 pb-3">
                  <input name="name" aria-label="Filter by customer" defaultValue={params.name} placeholder="Search name" className={FILTER_FIELD_CLASS} />
                </th>
                <th className="px-2 pt-1 pb-3">
                  <input name="mobile" aria-label="Filter by mobile" inputMode="tel" defaultValue={params.mobile} placeholder="Number" className={FILTER_FIELD_CLASS} />
                </th>
                <th className="px-2 pt-1 pb-3">
                  <input name="bill" aria-label="Filter by bill number" defaultValue={params.bill} placeholder="Bill number" className={FILTER_FIELD_CLASS} />
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="status" aria-label="Filter by status" defaultValue={params.status ?? ''} className={FILTER_FIELD_CLASS}>
                    <option value="">Any status</option>
                    <option value="none">No bill yet</option>
                    {STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {BILL_STATUS_LABEL[s]}
                      </option>
                    ))}
                    <option value="flagged">Needs review</option>
                  </select>
                </th>
                <th className="px-2 pt-1 pb-3">
                  <input name="min" aria-label="Filter by lowest total, in rupees" inputMode="decimal" defaultValue={params.min} placeholder="From ₹" className={FILTER_FIELD_CLASS} />
                </th>
                <th className="px-2 pt-1 pb-3">
                  <select name="due" aria-label="Filter by amount due" defaultValue={params.due ?? ''} className={FILTER_FIELD_CLASS}>
                    <option value="">Any</option>
                    <option value="yes">Due</option>
                    <option value="no">No dues</option>
                  </select>
                </th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center">
                    <p className="font-medium text-text">No customers match these filters</p>
                    <p className="mt-1 text-text-secondary">Change a filter above, or clear them all.</p>
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.customer_id} className="hover:bg-surface-muted">
                    <td className="px-2 py-2.5">
                      <Link href={`/customers/${row.customer_id}`} className={`inline-block max-w-full ${buttonClass('secondary')}`}>
                        {row.full_name}
                      </Link>
                      {row.customer_status === 'active' ? null : (
                        <span className="ml-2 text-text-secondary">Inactive</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-text-secondary tabular-nums">{row.mobile_number}</td>
                    <td className="px-2 py-2.5 break-words text-text-secondary">{row.bill_number ?? '—'}</td>
                    <td className="px-2 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        {row.bill_status === 'none' ? (
                          <Badge label="No bill yet" tone="neutral" />
                        ) : (
                          <Badge label={BILL_STATUS_LABEL[row.bill_status]} tone={BILL_STATUS_TONE[row.bill_status]} />
                        )}
                        {row.flagged ? <Badge label="Needs review" tone="warning" /> : null}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-text tabular-nums">
                      {row.total_paise === null ? '—' : formatPaiseAsRupees(row.total_paise)}
                    </td>
                    <td className="px-2 py-2.5 tabular-nums">
                      {row.due_paise ? (
                        <span className={row.due_paise > 0 ? 'font-semibold text-danger' : 'text-success'}>
                          {row.due_paise > 0
                            ? formatPaiseAsRupees(row.due_paise)
                            : `${formatPaiseAsRupees(-row.due_paise)} advance`}
                        </span>
                      ) : (
                        <span className="text-text-secondary">—</span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right">
                      {row.bill_id ? (
                        <Link href={`/billing/${row.bill_id}`} className={`inline-block ${buttonClass('info')}`}>
                          View
                        </Link>
                      ) : (
                        <CreateBillButton key={month} customerId={row.customer_id} month={month} />
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <TableFooter {...table} page={page} total={total} />
      </FilterForm>
    </div>
  );
}
