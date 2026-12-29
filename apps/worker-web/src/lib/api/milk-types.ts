import type { Database } from '@shreeram/shared';

import { supabase } from '@/lib/supabase/client';

export type MilkTypeRow = Database['public']['Tables']['milk_types']['Row'];

/** Also items turned off: a customer or an old record can still have one. */
export async function listMilkTypes(): Promise<MilkTypeRow[]> {
  const { data, error } = await supabase
    .from('milk_types')
    .select('*')
    .order('name');
  if (error) throw error;
  return data ?? [];
}
