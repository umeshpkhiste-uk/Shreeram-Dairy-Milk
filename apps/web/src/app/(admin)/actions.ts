'use server';

import { errorMessage, formatDateTime } from '@shreeram/shared';
import { revalidatePath } from 'next/cache';

import type { SyncState } from '@/components/sync-button';
import { syncNow } from '@/lib/data/sync';
import { createClient } from '@/lib/supabase/server';

export async function syncNowAction(): Promise<SyncState> {
  const supabase = await createClient();
  try {
    const bills = await syncNow(supabase);
    revalidatePath('/', 'layout');
    return {
      error: null,
      message: `Synced ${formatDateTime(new Date().toISOString())}. ${bills} draft ${bills === 1 ? 'bill' : 'bills'} counted. Open worker apps update within a minute or two.`,
    };
  } catch (err) {
    return { error: errorMessage(err, 'Could not sync.'), message: null };
  }
}
