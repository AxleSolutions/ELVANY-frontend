import { supabase, isSupabaseConfigured } from './supabaseClient';

// Admin access is decided by the database (public.is_admin(), backed by the
// admin_users table), never by an email written in the browser code.

/** True only when a real Supabase session exists AND the server says it is an admin. */
export async function fetchIsAdmin() {
  if (!isSupabaseConfigured || !supabase) return false;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return false;
    const { data, error } = await supabase.rpc('is_admin');
    return !error && data === true;
  } catch {
    return false;
  }
}

/** Starts Google sign-in through Supabase and returns to the admin portal. */
export function signInAdminWithGoogle() {
  return supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/elvanyadmin`,
      queryParams: { prompt: 'select_account' }
    }
  });
}
