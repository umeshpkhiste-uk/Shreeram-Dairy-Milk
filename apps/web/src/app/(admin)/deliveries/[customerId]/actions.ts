'use server';

import { errorMessage, formatDate, shiftDate } from '@shreeram/shared';
import { revalidatePath } from 'next/cache';
import { redirect, RedirectType } from 'next/navigation';

import { createDraftBill } from '@/lib/data/bills';
import {
  listDeliveriesForCustomerInRange,
  markDeliverySkipped,
  resolveDeliveryConflict,
  unmarkDeliverySkipped,
} from '@/lib/data/deliveries';
import { createClient } from '@/lib/supabase/server';

type ActionState = { error: string | null };

const MAX_SKIPPED_DAYS = 62;

export async function markSkippedAction(
  customerId: string,
  date: string,
  month: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const reason = String(formData.get('reason') ?? '').trim() || 'Customer informed — no delivery';
  const until = String(formData.get('until') ?? '') || date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until < date) {
    return { error: `Choose a last day on or after ${formatDate(date)}.` };
  }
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
  revalidatePath(`/deliveries/${customerId}`);
  redirect(`/deliveries/${customerId}?month=${month}&day=${date}`, RedirectType.replace);
}

export async function unmarkSkippedAction(
  customerId: string,
  date: string,
  month: string,
  _prevState: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const until = String(formData.get('until') ?? '') || date;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || until < date) {
    return { error: `Choose a last day on or after ${formatDate(date)}.` };
  }
  const supabase = await createClient();
  try {
    await unmarkDeliverySkipped(supabase, customerId, date, until);
  } catch (err) {
    return { error: errorMessage(err, 'Failed to undo the day.') };
  }
  revalidatePath(`/deliveries/${customerId}`);
  redirect(`/deliveries/${customerId}?month=${month}&day=${date}`, RedirectType.replace);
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
