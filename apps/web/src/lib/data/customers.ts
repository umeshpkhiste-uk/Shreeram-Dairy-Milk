import {
  customerProducts,
  readAll,
  readByIds,
  todayInBusinessTimezone,
  type CustomerFormValues,
  type CustomerStatus,
  type Database,
} from '@shreeram/shared';

import type { SupabaseServerClient } from './types';

export type CustomerRow = Database['public']['Tables']['customers']['Row'];

export type CustomerFilters = {
  status?: CustomerStatus | 'all';
  workerId?: string;
  routeId?: string;
  search?: string;
};

export async function listCustomers(
  supabase: SupabaseServerClient,
  filters: CustomerFilters = {},
): Promise<CustomerRow[]> {
  let query = supabase.from('customers').select('*');

  if (filters.status && filters.status !== 'all') {
    query = query.eq('status', filters.status);
  }
  if (filters.workerId) {
    query = query.eq('assigned_worker_id', filters.workerId);
  }
  if (filters.routeId) {
    query = query.eq('route_id', filters.routeId);
  }
  if (filters.search && filters.search.trim().length > 0) {
    const term = filters.search.trim();
    query = query.or(`full_name.ilike.%${term}%,mobile_number.ilike.%${term}%`);
  }

  const sorted = query.order('full_name').order('id');
  return readAll((from, to) => sorted.range(from, to));
}

export type CustomerListRow = Database['public']['Views']['customer_list']['Row'];

export type CustomerListFilters = {
  name?: string;
  mobile?: string;
  area?: string;
  productId?: string;
  /** Takes this many ml or grams daily, of `productId` when that is given too. */
  quantity?: number;
  /** A worker's id, or 'none' for customers without one. */
  workerId?: string;
  due?: 'yes' | 'no';
  minDuePaise?: number | null;
  status: CustomerStatus | 'all';
};

export const CUSTOMER_SORT_COLUMNS = {
  name: 'full_name',
  area: 'locality',
  due: 'due_paise',
} as const;

/** An ilike pattern for text containing `term`, whatever characters it has. */
export const contains = (term: string) => `%${term.replace(/[\\%_]/g, '\\$&')}%`;

function customerListQuery(supabase: SupabaseServerClient, filters: CustomerListFilters) {
  let query = supabase.from('customer_list').select('*', { count: 'exact' });
  if (filters.name) query = query.ilike('full_name', contains(filters.name));
  if (filters.mobile) query = query.ilike('mobile_number', contains(filters.mobile));
  if (filters.area) query = query.eq('locality', filters.area);
  if (filters.productId) query = query.contains('product_ids', [filters.productId]);
  if (filters.quantity !== undefined) {
    const { productId, quantity } = filters;
    const extra = JSON.stringify([{ milk_type_id: productId, quantity_ml: quantity }]).replaceAll('"', '\\"');
    const main = `default_daily_quantity_ml.eq.${quantity}`;
    query = query.or(
      `${productId ? `and(milk_type_id.eq.${productId},${main})` : main},extra_products.cs."${extra}"`,
    );
  }
  if (filters.workerId === 'none') query = query.is('assigned_worker_id', null);
  else if (filters.workerId) query = query.eq('assigned_worker_id', filters.workerId);
  if (filters.due === 'yes') query = query.gt('due_paise', 0);
  if (filters.due === 'no') query = query.lte('due_paise', 0);
  if (filters.minDuePaise) query = query.gte('due_paise', filters.minDuePaise);
  if (filters.status !== 'all') query = query.eq('status', filters.status);
  return query;
}

/** Those of `ids` that match the filters, unsorted. */
export async function listCustomersByIds(
  supabase: SupabaseServerClient,
  ids: string[],
  filters: CustomerListFilters,
): Promise<CustomerListRow[]> {
  return readByIds(ids, (group, from, to) =>
    customerListQuery(supabase, filters).in('id', group).order('id').range(from, to),
  );
}

/** Entered into the app on `date`. */
export const customersAddedOn = (customers: CustomerRow[], date: string) =>
  customers.filter((c) => todayInBusinessTimezone(new Date(c.created_at)) === date);

/** One page of the Customers list, filtered and sorted by the database. */
export async function listCustomerPage(
  supabase: SupabaseServerClient,
  filters: CustomerListFilters,
  sort: { by: keyof typeof CUSTOMER_SORT_COLUMNS; descending: boolean },
  { page, perPage }: { page: number; perPage: number },
): Promise<{ rows: CustomerListRow[]; total: number; page: number }> {
  const query = customerListQuery(supabase, filters);
  const from = (page - 1) * perPage;
  const { data, count, error } = await query
    .order(CUSTOMER_SORT_COLUMNS[sort.by], { ascending: !sort.descending, nullsFirst: false })
    .order('full_name')
    .order('id')
    .range(from, from + perPage - 1);
  // Past the last page, e.g. an old link: show the first one.
  if (error?.code === 'PGRST103' && page > 1) {
    return listCustomerPage(supabase, filters, sort, { page: 1, perPage });
  }
  if (error) throw error;
  return { rows: data ?? [], total: count ?? 0, page };
}

/** What every customer takes daily. */
export async function listCustomerProducts(supabase: SupabaseServerClient) {
  const customers = await readAll((from, to) =>
    supabase
      .from('customers')
      .select('milk_type_id, default_daily_quantity_ml, extra_products')
      .order('id')
      .range(from, to),
  );
  return customers.flatMap(customerProducts);
}

export async function listCustomerAreas(supabase: SupabaseServerClient): Promise<string[]> {
  const { data, error } = await supabase.from('customer_areas').select('locality').order('locality');
  if (error) throw error;
  return (data ?? []).map((a) => a.locality);
}

/** What the customer owes up to the last delivered day, billed or not; below zero when paid in advance. */
export async function getCustomerDuePaise(supabase: SupabaseServerClient, id: string): Promise<number> {
  const { data, error } = await supabase
    .from('customer_list')
    .select('due_paise')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data?.due_paise ?? 0;
}

export async function getCustomer(
  supabase: SupabaseServerClient,
  id: string,
): Promise<CustomerRow | null> {
  const { data, error } = await supabase.from('customers').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

function toExtraProducts(values: CustomerFormValues) {
  return values.extraProducts.map((p) => ({
    milk_type_id: p.milkTypeId,
    quantity_ml: p.quantityMl,
  }));
}

/** Everything but the products: those change from a date, see setCustomerProducts. */
function toCustomerFields(values: CustomerFormValues) {
  return {
    full_name: values.fullName,
    mobile_number: values.mobileNumber,
    email: values.email || null,
    address: values.address,
    locality: values.locality || null,
    landmark: values.landmark || null,
    assigned_worker_id: values.assignedWorkerId ?? null,
    route_id: values.routeId ?? null,
    route_sequence: values.routeSequence ?? null,
    preferred_delivery_window: values.preferredDeliveryWindow || null,
    delivery_start_date: values.deliveryStartDate,
    notes: values.notes || null,
    billing_contact_name: values.billingContactName || null,
    billing_contact_phone: values.billingContactPhone || null,
    account_reference: values.accountReference || null,
  };
}

/** Flats can share a mobile number; the same name with it is the same customer entered twice. */
export async function findActiveCustomersByMobileNumber(
  supabase: SupabaseServerClient,
  mobileNumber: string,
): Promise<CustomerRow[]> {
  const { data, error } = await supabase
    .from('customers')
    .select('*')
    .eq('mobile_number', mobileNumber)
    .eq('status', 'active');
  if (error) throw error;
  return data ?? [];
}

export async function createCustomer(
  supabase: SupabaseServerClient,
  values: CustomerFormValues,
): Promise<CustomerRow> {
  const { data, error } = await supabase
    .from('customers')
    .insert({
      ...toCustomerFields(values),
      default_daily_quantity_ml: values.defaultDailyQuantityMl,
      milk_type_id: values.milkTypeId,
      extra_products: toExtraProducts(values),
    })
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export async function updateCustomer(
  supabase: SupabaseServerClient,
  id: string,
  values: CustomerFormValues,
): Promise<CustomerRow> {
  const { data, error } = await supabase
    .from('customers')
    .update(toCustomerFields(values))
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

export type CustomerProductsRow =
  Database['public']['Tables']['customer_products_history']['Row'];

/** What the customer takes daily from each date on, newest first. */
export async function listCustomerProductsHistory(
  supabase: SupabaseServerClient,
  customerId: string,
): Promise<CustomerProductsRow[]> {
  const { data, error } = await supabase
    .from('customer_products_history')
    .select('*')
    .eq('customer_id', customerId)
    .order('effective_from', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Bills follow the new products from `effectiveFrom` on, in the past or the future. */
export async function setCustomerProducts(
  supabase: SupabaseServerClient,
  customerId: string,
  values: CustomerFormValues,
  effectiveFrom: string,
): Promise<void> {
  const { error } = await supabase.rpc('set_customer_products', {
    p_customer_id: customerId,
    p_effective_from: effectiveFrom,
    p_milk_type_id: values.milkTypeId,
    p_quantity_ml: values.defaultDailyQuantityMl,
    p_extra_products: toExtraProducts(values),
  });
  if (error) throw error;
}

/** Customers are never hard-deleted — deactivation sets status only (audit-trailed by trigger). */
export async function setCustomerStatus(
  supabase: SupabaseServerClient,
  id: string,
  status: CustomerStatus,
): Promise<void> {
  const { error } = await supabase.from('customers').update({ status }).eq('id', id);
  if (error) throw error;
}
