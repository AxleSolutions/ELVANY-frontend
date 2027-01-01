import { supabase, isSupabaseConfigured } from './supabaseClient';

// Sends the signed-in user's Supabase access token to OUR backend API only.
// The backend verifies it and checks public.admin_users before any admin action.
// Requests to any other site (Google, Cloudinary, Supabase...) are never touched.

const API_ORIGIN = (() => {
  try {
    const base = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').trim();
    return new URL(base).origin;
  } catch {
    return null;
  }
})();

let installed = false;

export function installApiAuth() {
  if (installed || typeof window === 'undefined' || !API_ORIGIN || !isSupabaseConfigured || !supabase) return;
  installed = true;

  const nativeFetch = window.fetch.bind(window);

  window.fetch = async (input, init) => {
    try {
      const rawUrl = typeof input === 'string' ? input : (input instanceof URL ? input.href : input?.url);
      const target = rawUrl ? new URL(rawUrl, window.location.href) : null;

      if (target && target.origin === API_ORIGIN) {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) {
          const headers = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
          if (!headers.has('Authorization')) {
            headers.set('Authorization', `Bearer ${session.access_token}`);
          }
          return nativeFetch(input, { ...(init || {}), headers });
        }
      }
    } catch {
      // Fall through to a plain request; the backend decides what an anonymous caller may do.
    }
    return nativeFetch(input, init);
  };
}
