import { shiftMonth, type Database, type PaymentMethod } from '@shreeram/shared';

import type { MonthlyBillRow, PaymentRow } from './bills';
import { contains } from './customers';
import { inGroups } from './in-groups';
import type { SupabaseServerClient } from './types';

export type PaymentClaimRow = Database['public']['Tables']['payment_claims']['Row'];

export type RecordPaymentInput = {
  /**
   * Generated once by the caller (`crypto.randomUUID()`) when the admin
   * starts this payment attempt, and reused unchanged if a retry is needed
   * after a network failure — generating a fresh id per call here would
   * defeat the RPC's idempotency.
   */
  paymentId: string;
  billId: string;
  amountPaise: number;
  method: PaymentMethod;
  methodDetail: string | null;
  transactionReference: string | null;
  paymentDate: string; // YYYY-MM-DD
  notes: string | null;
};

export type RecordPaymentResult = { duplicate: boolean; bill: MonthlyBillRow };

/** Idempotent on `input.paymentId`. */
export async function recordPayment(
  supabase: SupabaseServerClient,
  input: RecordPaymentInput,
): Promise<RecordPaymentResult> {
  const { data, error } = await supabase.rpc('record_payment', {
    p_payment_id: input.paymentId,
    p_bill_id: input.billId,
    p_amount_paise: input.amountPaise,
    p_method: input.method,
    p_method_detail: input.methodDetail,
    p_transaction_reference: input.transactionReference,
    p_payment_date: input.paymentDate,
    p_notes: input.notes,
  });
  if (error) throw error;
  return data as unknown as RecordPaymentResult;
}

export async function voidPayment(
  supabase: SupabaseServerClient,
  paymentId: string,
  reason: string,
): Promise<MonthlyBillRow> {
  const { data, error } = await supabase.rpc('void_payment', {
    p_payment_id: paymentId,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}

/** Customers' "I have paid" details that no admin has checked yet, for one bill or all. */
export async function listPendingPaymentClaims(
  supabase: SupabaseServerClient,
  billId?: string,
): Promise<PaymentClaimRow[]> {
  let query = supabase.from('payment_claims').select('*').eq('status', 'pending').order('created_at');
  if (billId) query = query.eq('bill_id', billId);
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function submitPaymentClaim(
  supabase: SupabaseServerClient,
  billId: string,
  amountPaise: number,
  transactionReference: string,
): Promise<void> {
  const { error } = await supabase.rpc('submit_payment_claim', {
    p_bill_id: billId,
    p_amount_paise: amountPaise,
    p_transaction_reference: transactionReference,
  });
  if (error) throw error;
}

/** `received` records the payment; otherwise the claim is only put away. */
export async function resolvePaymentClaim(
  supabase: SupabaseServerClient,
  claimId: string,
  received: boolean,
): Promise<void> {
  const { error } = await supabase.rpc('resolve_payment_claim', {
    p_claim_id: claimId,
    p_received: received,
  });
  if (error) throw error;
}

export type PaymentListRow = Database['public']['Views']['payment_list']['Row'];

export type PaymentListFilters = {
  /** First day of the month, or null for every month. */
  month: string | null;
  name?: string;
  bill?: string;
  reference?: string;
  method?: PaymentMethod;
  minAmountPaise?: number | null;
  status: 'received' | 'undone' | 'all';
};

export const PAYMENT_SORT_COLUMNS = {
  date: 'payment_date',
  name: 'full_name',
  amount: 'amount_paise',
} as const;

/** One page of the Payments list, filtered and sorted by the database. */
export async function listPaymentPage(
  supabase: SupabaseServerClient,
  filters: PaymentListFilters,
  sort: { by: keyof typeof PAYMENT_SORT_COLUMNS; descending: boolean },
  { page, perPage }: { page: number; perPage: number },
): Promise<{ rows: PaymentListRow[]; total: number; page: number }> {
  let query = supabase.from('payment_list').select('*', { count: 'exact' });
  if (filters.month) {
    query = query.gte('payment_date', filters.month).lt('payment_date', shiftMonth(filters.month, 1));
  }
  if (filters.name) query = query.ilike('full_name', contains(filters.name));
  if (filters.bill) query = query.ilike('bill_number', contains(filters.bill));
  if (filters.reference) query = query.ilike('transaction_reference', contains(filters.reference));
  if (filters.method) query = query.eq('method', filters.method);
  if (filters.minAmountPaise) query = query.gte('amount_paise', filters.minAmountPaise);
  if (filters.status !== 'all') query = query.eq('undone', filters.status === 'undone');

  const from = (page - 1) * perPage;
  const { data, count, error } = await query
    .order(PAYMENT_SORT_COLUMNS[sort.by], { ascending: !sort.descending })
    .order('created_at', { ascending: false })
    .order('id')
    .range(from, from + perPage - 1);
  // Past the last page, e.g. an old link: show the first one.
  if (error?.code === 'PGRST103' && page > 1) {
    return listPaymentPage(supabase, filters, sort, { page: 1, perPage });
  }
  if (error) throw error;
  return { rows: data ?? [], total: count ?? 0, page };
}

/** Received in a month (every month when null), by method; undone payments left out. */
export async function getPaymentTotals(supabase: SupabaseServerClient, month: string | null) {
  const { data, error } = await supabase.rpc('payment_totals', { p_month: month });
  if (error) throw error;
  return data ?? [];
}

/** The customer's newest payment that still counts. */
export async function getLastPayment(
  supabase: SupabaseServerClient,
  customerId: string,
): Promise<PaymentRow | null> {
  const { data, error } = await supabase
    .from('payments')
    .select('*')
    .eq('customer_id', customerId)
    .is('voided_at', null)
    .order('payment_date', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function listPaymentsForBillIds(
  supabase: SupabaseServerClient,
  billIds: string[],
): Promise<PaymentRow[]> {
  const groups = await Promise.all(
    inGroups(billIds).map((ids) =>
      supabase.from('payments').select('*').in('bill_id', ids).is('voided_at', null),
    ),
  );
  return groups.flatMap(({ data, error }) => {
    if (error) throw error;
    return data ?? [];
  });
}

/** Makes the UPI pay link on the customer's bill work for 1 more day; only once it has expired. */
export async function renewPaymentLink(supabase: SupabaseServerClient, billId: string): Promise<void> {
  const { error } = await supabase.rpc('renew_payment_link', { p_bill_id: billId });
  if (error) throw error;
}
