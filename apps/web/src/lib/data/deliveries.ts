import { readAll, type Database } from '@shreeram/shared';

import type { SupabaseServerClient } from './types';

export type DeliveryRow = Database['public']['Tables']['deliveries']['Row'];

/** All deliveries for a single date. RLS already scopes this to what the signed-in admin can see. */
export async function listDeliveriesForDate(
  supabase: SupabaseServerClient,
  date: string,
): Promise<DeliveryRow[]> {
  return readAll((from, to) =>
    supabase.from('deliveries').select('*').eq('delivery_date', date).order('id').range(from, to),
  );
}

/**
 * One customer's deliveries within an inclusive date range — the source for
 * the per-customer delivery calendar (/deliveries/[customerId]). RLS already
 * scopes this to what the signed-in admin can see.
 */
export async function listDeliveriesForCustomerInRange(
  supabase: SupabaseServerClient,
  customerId: string,
  startDate: string,
  endDate: string,
): Promise<DeliveryRow[]> {
  const { data, error } = await supabase
    .from('deliveries')
    .select('*')
    .eq('customer_id', customerId)
    .gte('delivery_date', startDate)
    .lte('delivery_date', endDate);
  if (error) throw error;
  return data ?? [];
}

/**
 * Admin-only: marks a customer's day as 'skipped' (customer informed the
 * business in advance not to deliver) — see
 * supabase/migrations/20261028130001_stage7_admin_mark_skipped_rpc.sql.
 * Excluded from billing exactly like 'missed'; cannot overwrite a day that
 * already has a completed/partial delivery recorded.
 */
export async function markDeliverySkipped(
  supabase: SupabaseServerClient,
  customerId: string,
  deliveryDate: string,
  reason: string,
): Promise<DeliveryRow> {
  const { data, error } = await supabase.rpc('admin_mark_delivery_skipped', {
    p_customer_id: customerId,
    p_delivery_date: deliveryDate,
    p_reason: reason,
  });
  if (error) throw error;
  return data;
}

/** Undoes "not to deliver" for the days in the range; returns how many days. */
export async function unmarkDeliverySkipped(
  supabase: SupabaseServerClient,
  customerId: string,
  from: string,
  to: string,
): Promise<number> {
  const { data, error } = await supabase.rpc('admin_unmark_delivery_skipped', {
    p_customer_id: customerId,
    p_from: from,
    p_to: to,
  });
  if (error) throw error;
  return data;
}

export type AlternateDaysRow = Database['public']['Tables']['alternate_days']['Row'];

/** The items customers take every second day; empty for everyone delivered daily. */
export async function listAlternateDays(
  supabase: SupabaseServerClient,
  customerId?: string,
): Promise<AlternateDaysRow[]> {
  let query = supabase.from('alternate_days').select('*').order('first_day').order('id');
  if (customerId) query = query.eq('customer_id', customerId);
  return readAll((from, to) => query.range(from, to));
}

/** Admin-only: the items are delivered on `from` and every second day after it, until `to` or until stopped. */
export async function setAlternateDays(
  supabase: SupabaseServerClient,
  customerId: string,
  milkTypeIds: string[],
  from: string,
  to?: string,
): Promise<void> {
  const { error } = await supabase.rpc('admin_set_alternate_days', {
    p_customer_id: customerId,
    p_milk_type_ids: milkTypeIds,
    p_from: from,
    p_to: to,
  });
  if (error) throw error;
}

/** Admin-only: the item is delivered daily again from `from`. */
export async function stopAlternateDays(
  supabase: SupabaseServerClient,
  customerId: string,
  milkTypeId: string,
  from: string,
): Promise<void> {
  const { error } = await supabase.rpc('admin_stop_alternate_days', {
    p_customer_id: customerId,
    p_milk_type_id: milkTypeId,
    p_from: from,
  });
  if (error) throw error;
}

export type DeliveredProduct = Database['public']['Functions']['delivered_products']['Returns'][number];

/**
 * What counts as delivered, exactly as billed: what a worker recorded, and from
 * 9 AM every other product due that day (`delivery_id` null).
 */
export async function listDeliveredProducts(
  supabase: SupabaseServerClient,
  from: string,
  to: string,
  customerId?: string,
): Promise<DeliveredProduct[]> {
  return readAll((first, last) =>
    supabase
      .rpc('delivered_products', { p_from: from, p_to: to, p_customer_id: customerId })
      .order('delivery_date')
      .order('customer_id')
      .order('milk_type_id')
      .range(first, last),
  );
}

export type DeliveryEventRow = Database['public']['Tables']['delivery_events']['Row'];

/** The rejected submissions behind a day's conflict flags, newest first. */
export async function listConflictingEvents(
  supabase: SupabaseServerClient,
  customerId: string,
  date: string,
): Promise<DeliveryEventRow[]> {
  const { data, error } = await supabase
    .from('delivery_events')
    .select('*')
    .eq('customer_id', customerId)
    .eq('conflict', true)
    .order('server_received_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).filter((event) => event.payload.delivery_date === date);
}

/** Admin-only: keep the current record (`eventId` null), or replace it with a rejected submission. */
export async function resolveDeliveryConflict(
  supabase: SupabaseServerClient,
  deliveryId: string,
  eventId: string | null,
): Promise<void> {
  const { error } = await supabase.rpc('admin_resolve_delivery_conflict', {
    p_delivery_id: deliveryId,
    p_event_id: eventId,
  });
  if (error) throw error;
}
