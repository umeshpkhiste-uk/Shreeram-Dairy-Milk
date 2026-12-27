import Link from 'next/link';

import { formatDate, formatPaiseAsRupees } from '@shreeram/shared';

import { FilterForm } from '@/components/filter-form';
import { buttonClass, Card, EmptyState, PageHeader, Table } from '@/components/ui';
import { listRecentPayments } from '@/lib/data/payments';
import { createClient } from '@/lib/supabase/server';

import { DeleteBillButton } from '../billing/delete-bill-button';

type PageProps = { searchParams: Promise<{ status?: string }> };

export default async function PaymentsPage({ searchParams }: PageProps) {
  const { status: statusParam } = await searchParams;
  const status = statusParam === 'undone' || statusParam === 'all' ? statusParam : 'received';
  const supabase = await createClient();
  const payments = await listRecentPayments(supabase, 100, status);

  return (
    <div>
      <PageHeader title="Payments" description="The 100 most recently recorded payments, across all customers." />
      <Card className="mb-6">
        <FilterForm className="flex flex-wrap items-start gap-3">
          <label className="flex flex-col gap-1 text-sm font-medium text-text">
            Status
            <select name="status" defaultValue={status} className="rounded-md border border-border bg-surface px-3 py-2 text-sm text-text outline-none focus:border-primary">
              <option value="received">Received</option>
              <option value="undone">Undone</option>
              <option value="all">All</option>
            </select>
          </label>
        </FilterForm>
      </Card>

      {payments.length === 0 ? (
        <EmptyState title="No payments match this filter" />
      ) : (
        <Table>
          <thead className="bg-surface-muted text-xs font-medium uppercase text-text-secondary">
            <tr>
              <th className="px-4 py-3">Date</th>
              <th className="px-4 py-3">Method</th>
              <th className="px-4 py-3">Reference</th>
              <th className="px-4 py-3">Amount</th>
              <th className="px-4 py-3">Bill</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {payments.map((p) => (
              <tr key={p.id} className="hover:bg-surface-muted">
                <td className="px-4 py-3">{formatDate(p.payment_date)}</td>
                <td className="px-4 py-3 text-text-secondary">{p.method}</td>
                <td className="px-4 py-3 text-text-secondary">{p.transaction_reference ?? '—'}</td>
                <td className="px-4 py-3">
                  {formatPaiseAsRupees(p.amount_paise)}
                  {p.voided_at ? ' (undone)' : ''}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/billing/${p.bill_id}`} className={`inline-block ${buttonClass('info')}`}>
                      View bill
                    </Link>
                    <DeleteBillButton billId={p.bill_id} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </div>
  );
}
