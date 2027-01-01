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

import { customerCount, FILTER_FIELD_CLASS, ListTable, MonthSwitcher, readTableState, TableFooter, Totals } from '@/components/data-table';
import { ClearFiltersButton, FilterForm } from '@/components/filter-form';
import { RowToggle } from '@/components/row-toggle';
import { Badge, buttonClass, PageHeader } from '@/components/ui';
import { BILLING_SORT_COLUMNS, countDrafts, FIRST_BILLED_MONTH, getBillingMonthTotals, listBillingPage, listBillsToCheck } from '@/lib/data/bills';
import { createClient } from '@/lib/supabase/server';

import { createMissingBillsAction } from './actions';
import { BulkBillsButton } from './bulk-bills-button';
import { CreateBillButton } from './create-bill-button';
import { GenerateAllCard } from './generate-all-card';

const FILTERS = ['name', 'mobile', 'bill', 'status', 'min', 'due', 'dueFrom'] as const;
const STATUSES = ['draft', 'finalized', 'partially_paid', 'paid'] as const;

type Params = Partial<Record<(typeof FILTERS)[number] | 'month' | 'sort' | 'per' | 'page', string>>;
type PageProps = { searchParams: Promise<Params> };

export default async function BillingListPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const thisMonth = firstOfMonth(todayInBusinessTimezone());
  const month = firstOfMonth(params.month ?? thisMonth);
  const table = readTableState('/billing', params, BILLING_SORT_COLUMNS, 'name');

  const supabase = await createClient();
  const [{ rows, total, page }, totals, drafts, toCheck] = await Promise.all([
    listBillingPage(
      supabase,
      month,
      {
        ...params,
        minTotalPaise: parseRupeesToPaise(params.min ?? ''),
        minDuePaise: parseRupeesToPaise(params.dueFrom ?? ''),
      },
      table.sort,
      table,
    ),
    getBillingMonthTotals(supabase, month),
    countDrafts(supabase, month),
    listBillsToCheck(supabase, month),
  ]);
  const filtered = FILTERS.some((f) => params[f]);
  const withoutBill = totals.customers - totals.billed_customers;
  const monthName = formatBillingMonth(month);

  return (
    <div>
      <PageHeader
        back
        title="Billing"
        actions={
          <MonthSwitcher month={month} thisMonth={thisMonth} hrefFor={(m) => table.href({ month: m })} />
        }
      />

      <Totals
        items={[
          { label: 'Customers billed', value: `${totals.billed_customers} of ${totals.customers}` },
          { label: 'Charged this month', value: formatPaiseAsRupees(totals.charges_paise), note: customerCount(totals.charged_customers) },
          { label: 'Received', value: formatPaiseAsRupees(totals.paid_paise), note: customerCount(totals.paid_customers) },
          { label: 'Due, with earlier balance', value: formatPaiseAsRupees(totals.due_paise), note: customerCount(totals.due_customers) },
        ]}
      />

      {month <= thisMonth ? (
        <GenerateAllCard
          key={month}
          month={month}
          monthOver={month < thisMonth}
          drafts={drafts}
          toCheck={toCheck}
        />
      ) : null}

      <FilterForm className="overflow-clip rounded-lg border border-border bg-surface shadow-sm">
        <input type="hidden" name="month" value={month} />
        <input type="hidden" name="sort" value={params.sort ?? ''} />

        <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 px-4 py-2">
          <p className="text-sm text-text-secondary" aria-live="polite">
            <span className="font-semibold text-text tabular-nums">{total}</span>{' '}
            {total === 1 ? 'customer' : 'customers'}
            {filtered ? ' found' : ''}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            {month >= FIRST_BILLED_MONTH && month <= thisMonth ? (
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

        <ListTable
          table={table}
          empty={rows.length === 0 ? 'No customers match these filters' : null}
          columns={[
            {
              label: 'Customer',
              width: 21,
              sortBy: 'name',
              filter: (
                <input name="name" aria-label="Filter by customer" defaultValue={params.name} placeholder="Search name" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Mobile',
              width: 12.5,
              filter: (
                <input name="mobile" aria-label="Filter by mobile" inputMode="tel" defaultValue={params.mobile} placeholder="Number" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Bill number',
              width: 15.5,
              filter: (
                <input name="bill" aria-label="Filter by bill number" defaultValue={params.bill} placeholder="Bill number" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Status',
              width: 15,
              filter: (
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
              ),
            },
            {
              label: 'Total',
              width: 11.5,
              sortBy: 'total',
              descendingFirst: true,
              filter: (
                <input name="min" aria-label="Filter by lowest total, in rupees" inputMode="decimal" defaultValue={params.min} placeholder="From ₹" className={FILTER_FIELD_CLASS} />
              ),
            },
            {
              label: 'Due',
              width: 11.5,
              sortBy: 'due',
              descendingFirst: true,
              filter: (
                <div className="flex flex-col gap-1">
                  <select name="due" aria-label="Filter by amount due" defaultValue={params.due ?? ''} className={FILTER_FIELD_CLASS}>
                    <option value="">Any</option>
                    <option value="yes">Due</option>
                    <option value="no">No dues</option>
                  </select>
                  <input name="dueFrom" inputMode="decimal" aria-label="Filter by lowest amount due, in rupees" defaultValue={params.dueFrom} placeholder="From ₹" className={FILTER_FIELD_CLASS} />
                </div>
              ),
            },
            { label: 'Action', width: 13, hideLabel: true },
          ]}
        >
          {rows.map((row) => (
            <tr key={row.customer_id} className="list-card-flex hover:bg-surface-muted">
              <td className="px-2 py-2.5">
                <Link href={`/customers/${row.customer_id}`} className={`inline-block max-w-full ${buttonClass('secondary')}`}>
                  {row.full_name}
                </Link>
                {row.customer_status === 'active' ? null : (
                  <span className="ml-2 text-text-secondary">Inactive</span>
                )}
              </td>
              <td data-label="Mobile" className="px-2 py-2.5 text-text-secondary tabular-nums">{row.mobile_number}</td>
              <td data-label="Bill number" className="px-2 py-2.5 break-words text-text-secondary">{row.bill_number ?? '—'}</td>
              <td className="px-2 py-2.5 max-md:order-2 max-md:flex-1">
                <div className="flex flex-col items-start gap-1">
                  {row.bill_status === 'none' ? (
                    <Badge label="No bill yet" tone="neutral" />
                  ) : (
                    <Badge label={BILL_STATUS_LABEL[row.bill_status]} tone={BILL_STATUS_TONE[row.bill_status]} />
                  )}
                  {row.flagged ? <Badge label="Needs review" tone="warning" /> : null}
                </div>
              </td>
              <td data-label="Total" className="px-2 py-2.5 text-text tabular-nums">
                {row.total_paise === null ? '—' : formatPaiseAsRupees(row.total_paise)}
              </td>
              <td className="px-2 py-2.5 list-card-amount tabular-nums max-md:order-1 max-md:text-right">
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
              <td className="px-2 py-2.5 text-right max-md:order-9">
                {row.bill_id ? (
                  <Link href={`/billing/${row.bill_id}`} className={`inline-block ${buttonClass('info')}`}>
                    View
                  </Link>
                ) : month >= FIRST_BILLED_MONTH ? (
                  <CreateBillButton key={month} customerId={row.customer_id} month={month} />
                ) : null}
              </td>
              <RowToggle name={row.full_name} />
            </tr>
          ))}
        </ListTable>

        <TableFooter {...table} page={page} total={total} />
      </FilterForm>
    </div>
  );
}
