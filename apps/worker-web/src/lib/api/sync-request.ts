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

/** Shows on the admin's Workers page. `request` is the "Sync now" this sync has followed. */
export async function reportSynced(request: string | null): Promise<void> {
  const { error } = await supabase.rpc('report_worker_sync', { p_request: request });
  if (error) throw error;
}
