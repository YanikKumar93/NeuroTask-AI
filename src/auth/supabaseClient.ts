import { createClient } from '@supabase/supabase-js';

const viteEnv = import.meta.env ?? {};
const supabaseUrl = viteEnv.VITE_SUPABASE_URL?.trim() ?? '';
const supabaseAnonKey = viteEnv.VITE_SUPABASE_ANON_KEY?.trim() ?? '';

export const supabaseConfigurationError =
  Boolean(supabaseUrl) !== Boolean(supabaseAnonKey)
    ? 'Set both VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to enable cloud accounts.'
    : null;

export const cloudAuthEnabled = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase = cloudAuthEnabled
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null;

export async function getAccessToken(): Promise<string | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  return data.session?.access_token ?? null;
}
