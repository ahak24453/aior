'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { DICTIONARIES } from './dictionaries';
import { detectDeviceLanguage, normalizeLanguage } from './detect';
import type { AppLanguage, Dictionary, LanguageSource } from './types';

const STORAGE_KEY = 'app_language_override_v1';

interface I18nContextValue {
  lang: AppLanguage;
  dir: 'rtl' | 'ltr';
  source: LanguageSource;
  dict: Dictionary;
  setLanguage: (next: AppLanguage | 'device') => void;
  syncRestaurantLanguage: (restaurantLang: unknown, force?: boolean) => void;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function LanguageProvider({
  children,
  initialRestaurantLang,
  forceRestaurantLang = false,
}: {
  children: ReactNode;
  initialRestaurantLang?: unknown;
  forceRestaurantLang?: boolean;
}) {
  const [manualLang, setManualLang] = useState<AppLanguage | null>(null);
  const [deviceLang, setDeviceLang] = useState<AppLanguage>('ar');
  const [restaurantLang, setRestaurantLang] = useState<AppLanguage | null>(() =>
    normalizeLanguage(initialRestaurantLang)
  );
  const [forced, setForced] = useState<boolean>(forceRestaurantLang);

  useEffect(() => {
    setDeviceLang(detectDeviceLanguage());
    try {
      const saved = normalizeLanguage(localStorage.getItem(STORAGE_KEY));
      if (saved) setManualLang(saved);
    } catch {
      // ignore storage errors
    }
  }, []);

  const resolved = useMemo<{ lang: AppLanguage; source: LanguageSource }>(() => {
    if (forced && restaurantLang) {
      return { lang: restaurantLang, source: 'restaurant' };
    }
    if (manualLang) {
      return { lang: manualLang, source: 'manual' };
    }
    return { lang: deviceLang, source: 'device' };
  }, [forced, restaurantLang, manualLang, deviceLang]);

  const dir: 'rtl' | 'ltr' = resolved.lang === 'ar' ? 'rtl' : 'ltr';

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = resolved.lang;
    document.documentElement.dir = dir;
  }, [resolved.lang, dir]);

  const setLanguage = useCallback((next: AppLanguage | 'device') => {
    try {
      if (next === 'device') {
        localStorage.removeItem(STORAGE_KEY);
        setManualLang(null);
        setDeviceLang(detectDeviceLanguage());
      } else {
        localStorage.setItem(STORAGE_KEY, next);
        setManualLang(next);
      }
    } catch {
      if (next !== 'device') setManualLang(next);
    }
  }, []);

  const syncRestaurantLanguage = useCallback(
    (raw: unknown, shouldForce = false) => {
      const normalized = normalizeLanguage(raw);
      setRestaurantLang(normalized);
      setForced(shouldForce);
    },
    []
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      lang: resolved.lang,
      dir,
      source: resolved.source,
      dict: DICTIONARIES[resolved.lang] ?? DICTIONARIES.ar,
      setLanguage,
      syncRestaurantLanguage,
    }),
    [resolved.lang, resolved.source, dir, setLanguage, syncRestaurantLanguage]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used inside <LanguageProvider>');
  }
  return ctx;
}