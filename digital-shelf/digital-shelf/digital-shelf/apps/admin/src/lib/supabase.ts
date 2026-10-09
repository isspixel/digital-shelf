import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_CONFIGURED, SUPABASE_URL } from './env';

/**
 * Browser Supabase client. It uses ONLY the public anon key; access is enforced by RLS and by the
 * SECURITY DEFINER functions in supabase/migrations. Returns null in demo mode.
 */
export const supabase: SupabaseClient | null = SUPABASE_CONFIGURED
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
    })
  : null;

export function publicImageUrl(path: string | null): string | null {
  if (!path || !SUPABASE_CONFIGURED) return null;
  return `${SUPABASE_URL}/storage/v1/object/public/product-images/${path}`;
}
