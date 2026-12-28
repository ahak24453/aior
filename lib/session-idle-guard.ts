import type { SupabaseClient } from '@supabase/supabase-js';

const HOME_PATH = '/';
const PRESERVED_COOKIE_PREFIXES = ['googtrans', 'NEXT_LOCALE'];
const PRESERVED_LOCAL_STORAGE_KEYS = new Set(['theme', 'cookie-ok']);

export function isStaffExemptPathname(pathname?: string | null): boolean {
  const target =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '');
  if (!target) return false;
  const normalized = target.toLowerCase();
  return (
    /^\/staff(?:\/|$)/i.test(normalized) ||
    /^\/[a-z]{2}(?:-[a-z]{2})?\/staff(?:\/|$)/i.test(normalized)
  );
}

function clearSessionCookies() {
  if (typeof document === 'undefined') return;
  const cookies = document.cookie ? document.cookie.split(';') : [];
  for (const raw of cookies) {
    const eqIdx = raw.indexOf('=');
    const name = (eqIdx > -1 ? raw.slice(0, eqIdx) : raw).trim();
    if (!name) continue;
    if (PRESERVED_COOKIE_PREFIXES.some((prefix) => name.startsWith(prefix))) {
      continue;
    }
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
  }
}

export function buildHomeRedirectUrl(
  reason = 'logout',
  restaurantId?: string
): string {
  const params = new URLSearchParams();
  if (reason) params.set('reason', reason);
  if (restaurantId) params.set('restaurantId', restaurantId);
  const query = params.toString();
  return query ? `${HOME_PATH}?${query}` : HOME_PATH;
}

function isAuthStorageKey(key: string): boolean {
  if (PRESERVED_LOCAL_STORAGE_KEYS.has(key)) return false;
  if (key.startsWith('sb-') && key.includes('auth')) return true;
  if (key.startsWith('aior_session_')) return true;
  if (key === 'supabase.auth.token') return true;
  return false;
}

export async function performFullSessionCleanupAndLogout(
  supabase: SupabaseClient | null,
  redirectTo = buildHomeRedirectUrl('logout'),
  options?: { skipStaffRoutes?: boolean }
): Promise<boolean> {
  const skipStaffRoutes = options?.skipStaffRoutes ?? false;
  if (skipStaffRoutes && isStaffExemptPathname()) {
    return false;
  }

  const safeRedirect =
    redirectTo && redirectTo.startsWith('/')
      ? redirectTo
      : buildHomeRedirectUrl('logout');

  if (supabase) {
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      // ignore
    }
  }

  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && isAuthStorageKey(k)) keysToRemove.push(k);
    }
    for (const k of keysToRemove) localStorage.removeItem(k);
  } catch {
    // ignore
  }

  try {
    sessionStorage.clear();
  } catch {
    // ignore
  }

  clearSessionCookies();

  if (typeof window !== 'undefined') {
    try {
      window.history.replaceState(null, '', safeRedirect);
    } catch {
      // ignore
    }
    window.location.replace(safeRedirect);
  }

  return true;
}

// Idle auto-logout disabled permanently by maintenance policy.
export function useIdleSessionGuard(
  _supabase: SupabaseClient | null,
  _restaurantId?: string
): void {
  void _supabase;
  void _restaurantId;
}