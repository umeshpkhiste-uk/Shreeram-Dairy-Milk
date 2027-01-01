import { readAll, type BillPdfData, type Database } from '@shreeram/shared';

import { contains } from './customers';
import type { SupabaseServerClient } from './types';

/** Real billing starts here (owner's decision); earlier months are not billed or reported as missing. */
export const FIRST_BILLED_MONTH = '2027-01-01';

export type MonthlyBillRow = Database['public']['Tables']['monthly_bills']['Row'];
export type BillAdjustmentRow = Database['public']['Tables']['bill_adjustments']['Row'];
export type PaymentRow = Database['public']['Tables']['payments']['Row'];

export type BillWithDetails = {
  bill: MonthlyBillRow;
  adjustments: BillAdjustmentRow[];
  payments: PaymentRow[];
};

export async function listBillsForCustomer(
  supabase: SupabaseServerClient,
  customerId: string,
): Promise<MonthlyBillRow[]> {
  const { data, error } = await supabase
    .from('monthly_bills')
    .select('*')
    .eq('customer_id', customerId)
    .order('billing_month', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export type BillingListRow = Database['public']['Functions']['billing_list']['Returns'][number];

export type BillingListFilters = {
  name?: string;
  mobile?: string;
  bill?: string;
  /** 'none' is no bill yet; 'flagged' is a bill marked for review. */
  status?: string;
  minTotalPaise?: number | null;
  due?: string;
  minDuePaise?: number | null;
};

export const BILLING_SORT_COLUMNS = {
  name: 'full_name',
  total: 'total_paise',
  due: 'due_paise',
} as const;

/** One page of a month's billing list, filtered and sorted by the database. */
export async function listBillingPage(
  supabase: SupabaseServerClient,
  month: string,
  filters: BillingListFilters,
  sort: { by: keyof typeof BILLING_SORT_COLUMNS; descending: boolean },
  { page, perPage }: { page: number; perPage: number },
): Promise<{ rows: BillingListRow[]; total: number; page: number }> {
  let query = supabase.rpc('billing_list', { p_month: month }, { count: 'exact' }).select('*');
  if (filters.name) query = query.ilike('full_name', contains(filters.name));
  if (filters.mobile) query = query.ilike('mobile_number', contains(filters.mobile));
  if (filters.bill) query = query.ilike('bill_number', contains(filters.bill));
  if (filters.status === 'flagged') query = query.eq('flagged', true);
  else if (filters.status) query = query.filter('bill_status', 'eq', filters.status);
  if (filters.minTotalPaise) query = query.gte('total_paise', filters.minTotalPaise);
  if (filters.due === 'yes') query = query.gt('due_paise', 0);
  if (filters.due === 'no') query = query.lte('due_paise', 0);
  if (filters.minDuePaise) query = query.gte('due_paise', filters.minDuePaise);

  const from = (page - 1) * perPage;
  const { data, count, error } = await query
    .order(BILLING_SORT_COLUMNS[sort.by], { ascending: !sort.descending, nullsFirst: false })
    .order('full_name')
    .order('customer_id')
    .range(from, from + perPage - 1);
  // Past the last page, e.g. an old link: show the first one.
  if (error?.code === 'PGRST103' && page > 1) {
    return listBillingPage(supabase, month, filters, sort, { page: 1, perPage });
  }
  if (error) throw error;
  return { rows: data ?? [], total: count ?? 0, page };
}

export async function getBillingMonthTotals(supabase: SupabaseServerClient, month: string) {
  const { data, error } = await supabase.rpc('billing_month_totals', { p_month: month }).single();
  if (error) throw error;
  return data;
}

/** All non-voided bills for a billing month, across customers — the Reports page's source. */
export async function listBillsForMonth(
  supabase: SupabaseServerClient,
  billingMonth: string,
): Promise<MonthlyBillRow[]> {
  return readAll((from, to) =>
    supabase
      .from('monthly_bills')
      .select('*')
      .eq('billing_month', billingMonth)
      .neq('status', 'voided')
      .order('id')
      .range(from, to),
  );
}

export async function getBillWithDetails(
  supabase: SupabaseServerClient,
  billId: string,
): Promise<BillWithDetails | null> {
  const [billRes, adjustmentsRes, paymentsRes] = await Promise.all([
    supabase.from('monthly_bills').select('*').eq('id', billId).maybeSingle(),
    supabase.from('bill_adjustments').select('*').eq('bill_id', billId).order('created_at'),
    supabase.from('payments').select('*').eq('bill_id', billId).order('payment_date'),
  ]);
  if (billRes.error) throw billRes.error;
  if (adjustmentsRes.error) throw adjustmentsRes.error;
  if (paymentsRes.error) throw paymentsRes.error;
  if (!billRes.data) return null;
  return {
    bill: billRes.data,
    adjustments: adjustmentsRes.data ?? [],
    payments: paymentsRes.data ?? [],
  };
}

export async function createDraftBill(
  supabase: SupabaseServerClient,
  customerId: string,
  billingMonth: string,
): Promise<MonthlyBillRow> {
  const { data, error } = await supabase.rpc('create_draft_bill', {
    p_customer_id: customerId,
    p_billing_month: billingMonth,
  });
  if (error) throw error;
  return data;
}

/** A draft for every customer without a bill who has something to charge; returns how many. */
export async function createMissingBills(
  supabase: SupabaseServerClient,
  billingMonth: string,
): Promise<number> {
  const { data, error } = await supabase.rpc('create_missing_bills', { p_month: billingMonth });
  if (error) throw error;
  return data;
}

export async function countDrafts(supabase: SupabaseServerClient, billingMonth: string): Promise<number> {
  const { count, error } = await supabase
    .from('monthly_bills')
    .select('id', { count: 'exact', head: true })
    .eq('billing_month', billingMonth)
    .eq('status', 'draft');
  if (error) throw error;
  return count ?? 0;
}

export type BillToCheck = Database['public']['Functions']['bills_to_check']['Returns'][number];

/** The month's drafts more than 10% off the customer's normal month, not yet checked. */
export async function listBillsToCheck(
  supabase: SupabaseServerClient,
  billingMonth: string,
): Promise<BillToCheck[]> {
  return readAll((from, to) =>
    supabase
      .rpc('bills_to_check', { p_month: billingMonth })
      .order('full_name')
      .order('bill_id')
      .range(from, to),
  );
}

/** "No issue": the bill leaves the list until its difference from normal changes. */
export async function confirmBillChecked(
  supabase: SupabaseServerClient,
  billId: string,
  differencePaise: number,
): Promise<void> {
  const { error } = await supabase.rpc('confirm_bill_checked', {
    p_bill_id: billId,
    p_difference_paise: differencePaise,
  });
  if (error) throw error;
}

/** Generates up to `limit` drafts of the month, without those left out; returns how many. */
export async function generateDrafts(
  supabase: SupabaseServerClient,
  billingMonth: string,
  leaveOut: string[],
  limit: number,
): Promise<number> {
  const { data, error } = await supabase.rpc('generate_all_drafts', {
    p_month: billingMonth,
    p_leave_out: leaveOut,
    p_limit: limit,
  });
  if (error) throw error;
  return data;
}

export async function addBillAdjustment(
  supabase: SupabaseServerClient,
  billId: string,
  amountPaise: number,
  reason: string,
): Promise<MonthlyBillRow> {
  const { data, error } = await supabase.rpc('add_bill_adjustment', {
    p_bill_id: billId,
    p_amount_paise: amountPaise,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}

/** Brings the bill up to today and, if it was a draft, finalizes it. Can be run again. */
export async function generateBill(
  supabase: SupabaseServerClient,
  billId: string,
): Promise<MonthlyBillRow> {
  const { data, error } = await supabase.rpc('generate_bill', { p_bill_id: billId });
  if (error) throw error;
  return data;
}

/** The whole bill, also for a customer who isn't signed in; null when there is none to see. */
export async function getBillDocument(
  supabase: SupabaseServerClient,
  billId: string,
): Promise<BillPdfData | null> {
  const { data, error } = await supabase.rpc('get_bill_document', { p_bill_id: billId });
  if (error) throw error;
  return data as BillPdfData | null;
}

/** Removes a draft bill outright; a generated bill stays. */
export async function cancelDraftBill(
  supabase: SupabaseServerClient,
  billId: string,
): Promise<void> {
  const { error } = await supabase.rpc('cancel_draft_bill', { p_bill_id: billId });
  if (error) throw error;
}

/** Removes any bill outright, with its payments. */
export async function deleteBill(supabase: SupabaseServerClient, billId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_bill', { p_bill_id: billId });
  if (error) throw error;
}

/** Finished months from `from` on (never before FIRST_BILLED_MONTH) with something to charge and no bill. */
export async function listUnbilledMonths(
  supabase: SupabaseServerClient,
  from: string,
  customerId?: string,
): Promise<{ customer_id: string; billing_month: string; amount_paise: number }[]> {
  return readAll((first, last) =>
    supabase
      .rpc('list_unbilled_months', {
        p_from: from > FIRST_BILLED_MONTH ? from : FIRST_BILLED_MONTH,
        p_customer_id: customerId,
      })
      .order('billing_month')
      .order('customer_id')
      .range(first, last),
  );
}

export async function acknowledgeBillFlag(
  supabase: SupabaseServerClient,
  billId: string,
): Promise<MonthlyBillRow> {
  const { data, error } = await supabase.rpc('acknowledge_bill_flag', { p_bill_id: billId });
  if (error) throw error;
  return data;
}
