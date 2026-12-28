'use server';

import { errorMessage, firstOfMonth, formatDate, shiftDate } from '@shreeram/shared';
import { revalidatePath } from 'next/cache';
import { redirect, RedirectType } from 'next/navigation';

import { createDraftBill } from '@/lib/data/bills';
import {
  listDeliveriesForCustomerInRange,
  markDeliverySkipped,
  resolveDeliveryConflict,
  setAlternateDays,
  stopAlternateDays,
  unmarkDeliverySkipped,
} from '@/lib/data/deliveries';
import { createClient } from '@/lib/supabase/server';

type ActionState = { error: string | null };

const MAX_SKIPPED_DAYS = 62;

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

/** The form's date range, or what is wrong with it. */
function readRange(formData: FormData): { date: string; until: string } | { error: string } {
  const date = String(formData.get('from') ?? '');
  const until = String(formData.get('until') ?? '');
  if (!isDate(date)) return { error: 'Choose the first day.' };
  if (!isDate(until) || until < date) return { error: `Choose a last day on or after ${formatDate(date)}.` };
  return { date, until };
}

/** Back to the calendar, on the first of the changed days. */
function showDay(customerId: string, date: string): never {
  revalidatePath(`/deliveries/${customerId}`);
  redirect(`/deliveries/${customerId}?month=${firstOfMonth(date)}&day=${date}`, RedirectType.replace);
}

export async function markSkippedAction(
  customerId: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const reason = String(formData.get('reason') ?? '').trim() || 'Customer informed — no delivery';
  const range = readRange(formData);
  if ('error' in range) return range;
  const { date, until } = range;
  if (until >= shiftDate(date, MAX_SKIPPED_DAYS)) {
    return { error: `Mark at most ${MAX_SKIPPED_DAYS} days at a time.` };
  }

  const supabase = await createClient();
  let day = date;
  try {
    // Checked first, so a day in the middle doesn't leave the holiday half marked.
    const delivered = (await listDeliveriesForCustomerInRange(supabase, customerId, date, until)).find(
      (d) => d.status === 'completed' || d.status === 'partial',
    );
    if (delivered) {
      return { error: `${formatDate(delivered.delivery_date)} already has a delivery. Nothing was marked.` };
    }
    for (; day <= until; day = shiftDate(day, 1)) {
      await markDeliverySkipped(supabase, customerId, day, reason);
    }
  } catch (err) {
    const saved = day > date ? `Marked up to ${formatDate(shiftDate(day, -1))} only. ` : '';
    revalidatePath(`/deliveries/${customerId}`);
    return { error: saved + errorMessage(err, 'Failed to mark the day.') };
  }
  showDay(customerId, date);
}

export async function unmarkSkippedAction(
  customerId: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const range = readRange(formData);
  if ('error' in range) return range;
  const { date, until } = range;
  const supabase = await createClient();
  try {
    await unmarkDeliverySkipped(supabase, customerId, date, until);
  } catch (err) {
    return { error: errorMessage(err, 'Failed to undo the day.') };
  }
  showDay(customerId, date);
}

export async function setAlternateDaysAction(
  customerId: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const items = formData.getAll('item').map(String);
  if (items.length === 0) return { error: 'Choose at least one item.' };
  const from = String(formData.get('from') ?? '');
  const until = String(formData.get('until') ?? '');
  if (!isDate(from)) return { error: 'Choose the first delivery day.' };
  if (until && (!isDate(until) || until < from)) {
    return { error: `Choose a last day on or after ${formatDate(from)}, or leave it empty.` };
  }
  const supabase = await createClient();
  try {
    await setAlternateDays(supabase, customerId, items, from, until || undefined);
  } catch (err) {
    return { error: errorMessage(err, 'Failed to save the alternate days.') };
  }
  showDay(customerId, from);
}

export async function stopAlternateDaysAction(
  customerId: string,
  milkTypeId: string,
  from: string,
): Promise<ActionState> {
  const supabase = await createClient();
  try {
    await stopAlternateDays(supabase, customerId, milkTypeId, from);
  } catch (err) {
    return { error: errorMessage(err, 'Failed to stop the alternate days.') };
  }
  showDay(customerId, from);
}

export async function resolveConflictAction(
  customerId: string,
  date: string,
  month: string,
  deliveryId: string,
  eventId: string | null,
): Promise<ActionState> {
  const supabase = await createClient();
  try {
    await resolveDeliveryConflict(supabase, deliveryId, eventId);
  } catch (err) {
    return { error: errorMessage(err, 'Failed to resolve the conflict.') };
  }
  revalidatePath(`/deliveries/${customerId}`);
  redirect(`/deliveries/${customerId}?month=${month}&day=${date}`, RedirectType.replace);
}

export async function createBillForMonthAction(
  customerId: string,
  month: string,
): Promise<ActionState> {
  const supabase = await createClient();
  let billId: string;
  try {
    billId = (await createDraftBill(supabase, customerId, month)).id;
  } catch (err) {
    return { error: errorMessage(err, 'Failed to create the bill.') };
  }
  redirect(`/billing/${billId}`);
}
