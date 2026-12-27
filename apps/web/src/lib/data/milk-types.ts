import type { Database } from '@shreeram/shared';

import type { SupabaseServerClient } from './types';

export type MilkTypeRow = Database['public']['Tables']['milk_types']['Row'];

/** "Cow Milk (गाईचे दूध)": how an item is shown on the admin pages. */
export function withMarathi<T extends { name: string; name_mr: string | null }>(row: T): T {
  const mr = row.name_mr?.trim();
  return mr ? { ...row, name: `${row.name} (${mr})` } : row;
}

export async function listActiveMilkTypes(supabase: SupabaseServerClient): Promise<MilkTypeRow[]> {
  const { data, error } = await supabase
    .from('milk_types')
    .select('*')
    .eq('is_active', true)
    .order('name');
  if (error) throw error;
  return (data ?? []).map(withMarathi);
}

/** Admin-only (see milk_types RLS) — includes inactive types too, for management. */
export async function listAllMilkTypes(supabase: SupabaseServerClient): Promise<MilkTypeRow[]> {
  const { data, error } = await supabase.from('milk_types').select('*').order('name');
  if (error) throw error;
  return (data ?? []).map(withMarathi);
}
