'use client';

import { useEffect, useRef } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

const IDLE_TIMEOUT_MS = 30 * 60 * 1000; // 30 دقيقة
const IDLE_COOKIE_MAX_AGE_SEC = Math.floor(IDLE_TIMEOUT_MS / 1000);
const HOME_PATH = '/';

const PRESERVED_COOKIE_PREFIXES = ['googtrans', 'NEXT_LOCALE'];
const PRESERVED_LOCAL_STORAGE_KEYS = new Set(['theme', 'cookie-ok']);

const STAFF_ROUTE_PATTERN = /^\/staff(?:\/|$)/i;

export function isStaffExemptPathname(pathname?: string | null): boolean {
  const target =
    pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '');
  if (!target) return false;

  const normalized = target.toLowerCase();
  if (STAFF_ROUTE_PATTERN.test(normalized)) return true;

  // دعم احتياطي في حال وجود بادئة لغة مثل /ar/staff/... أو /fr/staff/...
  return /^\/[a-z]{2}(?:-[a-z]{2})?\/staff(?:\/|$)/i.test(normalized);
}

function clearSessionCookies() {
  if (typeof document === 'undefined') return;
  const cookies = document.cookie ? document.cookie.split(';') : [];
  const host = window.location.hostname;
  const isDomainHost = Boolean(
    host && host !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(host)
  );

  for (const raw of cookies) {
    const eqIdx = raw.indexOf('=');
    const name = (eqIdx > -1 ? raw.slice(0, eqIdx) : raw).trim();
    if (!name) continue;
    if (PRESERVED_COOKIE_PREFIXES.some((prefix) => name.startsWith(prefix))) {
      continue;
    }

    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
    if (isDomainHost) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=${host}; SameSite=Lax`;
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; domain=.${host}; SameSite=Lax`;
    }
  }
}

export function buildHomeRedirectUrl(
  reason = 'idle_timeout',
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
  redirectTo = buildHomeRedirectUrl('idle_timeout'),
  options?: { skipStaffRoutes?: boolean }
): Promise<boolean> {
  const skipStaffRoutes = options?.skipStaffRoutes ?? true;
  if (skipStaffRoutes && isStaffExemptPathname()) {
    return false;
  }

  const safeRedirect =
    redirectTo && redirectTo.startsWith('/')
      ? redirectTo
      : buildHomeRedirectUrl('idle_timeout');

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
      if (k && isAuthStorageKey(k)) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      localStorage.removeItem(k);
    }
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

export function useIdleSessionGuard(
  supabase: SupabaseClient | null,
  restaurantId?: string
) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const loggingOutRef = useRef(false);
  const lastWriteRef = useRef(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const redirectTarget = buildHomeRedirectUrl('idle_timeout', restaurantId);

    const clearTimer = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const isExempt = () => isStaffExemptPathname(window.location.pathname);

    const triggerLogout = () => {
      if (isExempt()) {
        clearTimer();
        return;
      }
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      clearTimer();
      void performFullSessionCleanupAndLogout(supabase, redirectTarget, {
        skipStaffRoutes: true,
      });
    };

    const writeActivityCookies = (now: number, force = false) => {
      // تقليل الكتابة المتكررة في الكوكي مع كل حركة ماوس (مرة كل 5 ثوانٍ)
      if (!force && now - lastWriteRef.current < 5000) return;
      lastWriteRef.current = now;
      try {
        document.cookie = `aior_last_activity=${now}; path=/; SameSite=Lax; max-age=${IDLE_COOKIE_MAX_AGE_SEC}`;
        if (restaurantId) {
          document.cookie = `aior_active_restaurant_id=${encodeURIComponent(
            restaurantId
          )}; path=/; SameSite=Lax; max-age=${IDLE_COOKIE_MAX_AGE_SEC}`;
        }
      } catch {
        // ignore
      }
    };

    const readLastActivity = (): number => {
      const match = document.cookie.match(/(?:^|;\s*)aior_last_activity=([^;]+)/);
      const parsed = match ? Number(match[1]) : NaN;
      return Number.isFinite(parsed) ? parsed : NaN;
    };

    const scheduleLogout = (delayMs: number) => {
      clearTimer();
      timerRef.current = setTimeout(triggerLogout, Math.max(0, delayMs));
    };

    const resetTimer = (forceCookieWrite = false) => {
      if (loggingOutRef.current || isExempt()) {
        clearTimer();
        return;
      }
      const now = Date.now();
      writeActivityCookies(now, forceCookieWrite);
      scheduleLogout(IDLE_TIMEOUT_MS);
    };

    const checkExistingCookie = () => {
      if (loggingOutRef.current) return;
      if (isExempt()) {
        clearTimer();
        return;
      }
      const last = readLastActivity();
      if (!Number.isFinite(last)) {
        resetTimer(true);
        return;
      }
      const elapsed = Date.now() - last;
      if (elapsed >= IDLE_TIMEOUT_MS) {
        triggerLogout();
        return;
      }
      scheduleLogout(IDLE_TIMEOUT_MS - elapsed);
    };

    const onUserActivity = () => {
      resetTimer(false);
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        checkExistingCookie();
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key === 'aior_force_logout_ts' && e.newValue && !isExempt()) {
        triggerLogout();
      }
    };

    const events: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'click',
    ];

    for (const ev of events) {
      window.addEventListener(ev, onUserActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('storage', onStorage);

    // عند فتح الصفحة نعتبره نشاطاً جديداً لمنع الخروج الفوري بسبب كوكي قديم
    resetTimer(true);

    return () => {
      clearTimer();
      for (const ev of events) {
        window.removeEventListener(ev, onUserActivity);
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('storage', onStorage);
    };
  }, [supabase, restaurantId]);
}