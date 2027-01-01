import { supabase } from '@/lib/supabase/client';

/** When the admin last pressed "Sync now". */
export async function getSyncRequestedAt(): Promise<string | null> {
  const { data, error } = await supabase
    .from('business_settings')
    .select('worker_sync_requested_at')
    .single();
  if (error) throw error;
  return data.worker_sync_requested_at;
}
