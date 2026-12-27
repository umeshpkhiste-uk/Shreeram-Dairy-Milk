import Link from 'next/link';

import {
  BILL_STATUS_LABEL,
  firstOfMonth,
  formatBillingMonth,
  formatPaiseAsRupees,
  shiftMonth,
  todayInBusinessTimezone,
} from '@shreeram/shared';

import { ActionForm } from '@/components/action-form';
import {
  Badge,
  buttonClass,
  Card,
  EmptyState,
  InfoButton,
  PageHeader,
  PrimaryButton,
  Table,
} from '@/components/ui';
import { listBillsForMonth } from '@/lib/data/bills';
import { listCustomers } from '@/lib/data/customers';
import { createClient } from '@/lib/supabase/server';

import { createDraftBillAction } from './actions';

type PageProps = { searchParams: Promise<{ month?: string; search?: string; status?: string }> };

const STATUS_TONE: Record<string, 'neutral' | 'success' | 'warning' | 'danger' | 'info'> = {
  draft: 'neutral',
  finalized: 'info',
  partially_paid: 'warning',
  paid: 'success',
  voided: 'danger',
};

export default async function BillingListPage({ searchParams }: PageProps) {
  const { month: monthParam, search, status } = await searchParams;
  const month = firstOfMonth(monthParam ?? todayInBusinessTimezone());
  const prevMonth = shiftMonth(month, -1);
  const nextMonth = shiftMonth(month, 1);
  // Month arrows keep the search.
  const searchQuery =
    (search ? `&search=${encodeURIComponent(search)}` : '') +
    (status ? `&status=${encodeURIComponent(status)}` : '');

  const supabase = await createClient();
  const [allCustomers, bills] = await Promise.all([
    listCustomers(supabase, { status: 'all', search }),
    listBillsForMonth(supabase, month),
  ]);
  const billByCustomerId = new Map(bills.map((b) => [b.customer_id, b]));
  // An inactive customer may still owe for days before they stopped.
  const customers = allCustomers
    .filter((c) => c.status === 'active' || billByCustomerId.has(c.id) || c.updated_at >= month)
    .filter((c) => {
      if (!status) return true;
      const bill = billByCustomerId.get(c.id);
      return status === 'none' ? !bill : bill?.status === status;
    });

  return (
    <div>
      <PageHeader
        title="Billing"
        actions={
          <div className="flex items-center gap-2">
            <Link
              href={`/billing?month=${prevMonth}${searchQuery}`}
              className={buttonClass('secondary')}
            >
              ‹
            </Link>
            <span className="px-2 text-sm font-medium text-text">{formatBillingMonth(month)}</span>
            <Link
              href={`/billing?month=${nextMonth}${searchQuery}`}
              className={buttonClass('secondary')}
            >
              ›
            </Link>
          </div>
        }
      />

      <Card className="mb-6">
        <form method="get" className="flex flex-wrap items-start gap-3">
          <input type="hidden" name="month" value={month} />
          <label className="flex flex-col gap-1 text-sm font-medium text-text">
            Status
            <select name="status" defaultValue={status ?? ''} className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary">
              <option value="">Any status</option>
              <option value="none">No bill yet</option>
              {Object.entries(BILL_STATUS_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {/* Apply sits under the search box, right-aligned with it. */}
          <div className="flex flex-1 flex-col items-end gap-3">
            <label className="flex w-full flex-col gap-1 text-sm font-medium text-text">
              Customer search
              <input
                name="search"
                defaultValue={search ?? ''}
                placeholder="Name or mobile number"
                className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary"
              />
            </label>
            <InfoButton type="submit">Apply</InfoButton>
          </div>
        </form>
      </Card>

      {customers.length === 0 ? (
        <EmptyState title="No customers match these filters" />
      ) : (
      <Table>
        <thead className="bg-surface-muted text-xs font-medium uppercase text-text-secondary">
          <tr>
            <th className="px-4 py-3">Customer</th>
            <th className="px-4 py-3">Bill</th>
            <th className="px-4 py-3">Status</th>
            <th className="px-4 py-3">Total payable</th>
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {customers.map((customer) => {
            const bill = billByCustomerId.get(customer.id);
            return (
              <tr key={customer.id} className="hover:bg-surface-muted">
                <td className="px-4 py-3 font-medium text-text">
                  {customer.full_name}
                  {customer.status === 'active' ? '' : ' (inactive)'}
                </td>
                <td className="px-4 py-3 text-text-secondary">{bill?.bill_number ?? '—'}</td>
                <td className="px-4 py-3">
                  {bill ? (
                    <Badge label={bill.status} tone={STATUS_TONE[bill.status]} />
                  ) : (
                    <Badge label="Not created" tone="neutral" />
                  )}
                </td>
                <td className="px-4 py-3 text-text-secondary">
                  {bill ? formatPaiseAsRupees(bill.total_payable_paise) : '—'}
                </td>
                <td className="px-4 py-3 text-right">
                  {bill ? (
                    <Link href={`/billing/${bill.id}`} className={`inline-block ${buttonClass('info')}`}>
                      View
                    </Link>
                  ) : (
                    <ActionForm
                      key={month}
                      action={createDraftBillAction.bind(null, customer.id, month)}
                    >
                      <PrimaryButton type="submit">Create bill</PrimaryButton>
                    </ActionForm>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      )}
    </div>
  );
}
