import {
  firstOfMonth,
  formatBillingMonth,
  formatDate,
  formatPaiseAsRupees,
  readAll,
  readByIds,
  shiftMonth,
  todayInBusinessTimezone,
} from '@shreeram/shared';

import { listUnbilledMonths } from './bills';
import { listDeliveriesForDate } from './deliveries';
import { listAllMilkTypes } from './milk-types';
import { listPendingPaymentClaims } from './payments';
import { listSyncFailures } from './sync';
import type { SupabaseServerClient } from './types';

export type AttentionItem = {
  id: string;
  title: string;
  detail: string;
  href: string;
  label: string;
  tone: 'neutral' | 'warning' | 'danger';
};

async function customerNames(supabase: SupabaseServerClient, ids: string[]) {
  const customers = await readByIds(ids, (group, from, to) =>
    supabase.from('customers').select('id, full_name').in('id', group).order('id').range(from, to),
  );
  return new Map(customers.map((c) => [c.id, c.full_name]));
}

/** Inbox: payments customers say they made, and bills of finished months not generated
 * yet. This month's drafts are running totals that grow every day. */
export async function listInboxItems(supabase: SupabaseServerClient): Promise<AttentionItem[]> {
  const claims = await listPendingPaymentClaims(supabase);
  const thisMonth = firstOfMonth(todayInBusinessTimezone());
  // A claim is only ever on a generated bill, so no bill is in both.
  const [drafts, claimed] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from('monthly_bills')
        .select('*')
        .eq('status', 'draft')
        .lt('billing_month', thisMonth)
        .order('billing_month', { ascending: false })
        .order('id')
        .range(from, to),
    ),
    readByIds(
      claims.map((c) => c.bill_id),
      (ids, from, to) => supabase.from('monthly_bills').select('*').in('id', ids).order('id').range(from, to),
    ),
  ]);

  const names = await customerNames(supabase, [...drafts, ...claimed].map((b) => b.customer_id));
  const billById = new Map(claimed.map((b) => [b.id, b]));
  return [
    ...claims.flatMap((claim): AttentionItem[] => {
      const bill = billById.get(claim.bill_id);
      if (!bill) return [];
      return [
        {
          id: claim.id,
          title: names.get(bill.customer_id) ?? 'Customer',
          detail: `${bill.bill_number}: says ${formatPaiseAsRupees(claim.amount_paise)} was paid by UPI, transaction ${claim.transaction_reference}. Check your bank.`,
          href: `/billing/${bill.id}`,
          label: 'Payment to check',
          tone: 'warning',
        },
      ];
    }),
    ...drafts.map(
        (bill): AttentionItem => ({
          id: bill.id,
          title: names.get(bill.customer_id) ?? 'Customer',
          detail: `${bill.bill_number} · ${formatBillingMonth(bill.billing_month)} · ${formatPaiseAsRupees(bill.total_payable_paise)}`,
          href: `/billing/${bill.id}`,
          label: 'Draft',
          tone: 'neutral',
        }),
      ),
  ];
}

/** Notifications: delivery conflicts, flagged bills, months not billed, records
 * workers' phones could not save, and today's missed deliveries. */
export async function listNotificationItems(
  supabase: SupabaseServerClient,
  today: string,
): Promise<AttentionItem[]> {
  const [conflicts, flagged, todays, milkTypes, unbilled, failures] = await Promise.all([
    readAll((from, to) =>
      supabase
        .from('deliveries')
        .select('*')
        .eq('has_conflict', true)
        .order('delivery_date', { ascending: false })
        .order('id')
        .range(from, to),
    ),
    readAll((from, to) =>
      supabase
        .from('monthly_bills')
        .select('*')
        .eq('flagged_for_review', true)
        .neq('status', 'voided')
        .order('id')
        .range(from, to),
    ),
    listDeliveriesForDate(supabase, today),
    listAllMilkTypes(supabase),
    // shortcut: the last two finished months, because this runs on every page; the bill page checks all.
    listUnbilledMonths(supabase, shiftMonth(firstOfMonth(today), -2)),
    listSyncFailures(supabase),
  ]);

  const missed = todays.filter((d) => d.status === 'missed');
  const names = await customerNames(supabase, [
    ...missed.map((d) => d.customer_id),
    ...conflicts.map((d) => d.customer_id),
    ...flagged.map((b) => b.customer_id),
    ...unbilled.map((u) => u.customer_id),
  ]);

  const productNames = new Map(milkTypes.map((m) => [m.id, m.name]));
  const productName = (id: string) => productNames.get(id) ?? 'Product';

  const calendarHref = (customerId: string, date: string) =>
    `/deliveries/${customerId}?month=${date.slice(0, 7)}-01&day=${date}`;

  return [
    ...conflicts.map(
      (d): AttentionItem => ({
        id: `conflict-${d.id}`,
        title: names.get(d.customer_id) ?? 'Customer',
        detail: `${productName(d.milk_type_id)}: two different records for ${formatDate(d.delivery_date)}. Check which one is right.`,
        href: calendarHref(d.customer_id, d.delivery_date),
        label: 'Conflict',
        tone: 'danger',
      }),
    ),
    ...flagged.map(
      (bill): AttentionItem => ({
        id: `flagged-${bill.id}`,
        title: names.get(bill.customer_id) ?? 'Customer',
        detail: `${bill.bill_number}: ${bill.flagged_reason ?? 'flagged for review'}`,
        href: `/billing/${bill.id}`,
        label: 'Bill flagged',
        tone: 'warning',
      }),
    ),
    ...failures.map(
      (f): AttentionItem => ({
        id: `sync-${f.event_id}`,
        title: 'A worker’s record was not saved',
        detail: f.error,
        href: '/deliveries/sync',
        label: 'Sync',
        tone: 'danger',
      }),
    ),
    ...unbilled.map(
      (u): AttentionItem => ({
        id: `unbilled-${u.customer_id}-${u.billing_month}`,
        title: names.get(u.customer_id) ?? 'Customer',
        detail: `No bill for ${formatBillingMonth(u.billing_month)}: ${formatPaiseAsRupees(u.amount_paise)} is not billed.`,
        href: `/billing?month=${u.billing_month}`,
        label: 'Not billed',
        tone: 'warning',
      }),
    ),
    ...missed.map(
      (d): AttentionItem => ({
        id: `today-${d.customer_id}-${d.milk_type_id}`,
        title: names.get(d.customer_id) ?? 'Customer',
        detail: `${productName(d.milk_type_id)}: ${d.reason ?? 'Marked not delivered today'}`,
        href: calendarHref(d.customer_id, today),
        label: 'Missed',
        tone: 'danger',
      }),
    ),
  ];
}
