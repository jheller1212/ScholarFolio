import { supabase } from '../../lib/supabase';
import type { ProfileOverride } from './apply';

export * from './apply';

/** Fetch active corrections for one author id (Scholar id or `openalex:<id>`). */
export async function fetchProfileOverrides(authorId: string): Promise<ProfileOverride[]> {
  if (!authorId) return [];
  const { data, error } = await supabase.rpc('get_profile_overrides', { p_author_id: authorId });
  if (error || !data) return [];
  return data as ProfileOverride[];
}
