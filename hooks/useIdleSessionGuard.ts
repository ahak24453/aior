'use client';

import { useEffect, useRef } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';

const IDLE_TIMEOUT_MS = 10 * 60 * 1000; // 10 دقائق

function clearAllBrowserCookies() {
  if (typeof document === 'undefined') return;
  const cookies = document.cookie ? document.cookie.split(';') : [];
  for (const raw of cookies) {
    const eqIdx = raw.indexOf('=');
    const name = (eqIdx > -1 ? raw.slice(0, eqIdx) : raw).trim();
    if (!name) continue;
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
    document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
  }
}

export function performFullSessionCleanupAndLogout(
  supabase: SupabaseClient | null,
  redirectTo = '/login?reason=idle_timeout'
) {
  if (supabase) {
    void supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  }

  try {
    localStorage.clear();
  } catch {
    // ignore
  }

  try {
    sessionStorage.clear();
  } catch {
    // ignore
  }

  clearAllBrowserCookies();

  if (typeof window !== 'undefined') {
    try {
      window.history.replaceState(null, '', redirectTo);
    } catch {
      // ignore
    }
    window.location.replace(redirectTo);
  }
}

export function useIdleSessionGuard(
  supabase: SupabaseClient | null,
  restaurantId?: string
) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const redirectTarget = restaurantId
      ? `/login?reason=idle_timeout&restaurantId=${encodeURIComponent(restaurantId)}`
      : '/login?reason=idle_timeout';

    const resetTimer = () => {
      if (timerRef.current) clearTimeout(timerRef.current);

      const now = Date.now();
      try {
        document.cookie = `aior_last_activity=${now}; path=/; SameSite=Lax; max-age=86400`;
        if (restaurantId) {
          document.cookie = `aior_active_restaurant_id=${encodeURIComponent(
            restaurantId
          )}; path=/; SameSite=Lax; max-age=86400`;
        }
      } catch {
        // ignore
      }

      timerRef.current = setTimeout(() => {
        performFullSessionCleanupAndLogout(supabase, redirectTarget);
      }, IDLE_TIMEOUT_MS);
    };

    // فحص فوري إذا كان الكوكي منتهي أصلاً عند الرجوع للتبويب
    const checkExistingCookie = () => {
      const match = document.cookie.match(/(?:^|;\s*)aior_last_activity=([^;]+)/);
      const last = match ? Number(match[1]) : NaN;
      if (Number.isFinite(last) && Date.now() - last > IDLE_TIMEOUT_MS) {
        performFullSessionCleanupAndLogout(supabase, redirectTarget);
        return;
      }
      resetTimer();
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
      window.addEventListener(ev, resetTimer, { passive: true });
    }
    document.addEventListener('visibilitychange', checkExistingCookie);

    checkExistingCookie();

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      for (const ev of events) {
        window.removeEventListener(ev, resetTimer);
      }
      document.removeEventListener('visibilitychange', checkExistingCookie);
    };
  }, [supabase, restaurantId]);
}