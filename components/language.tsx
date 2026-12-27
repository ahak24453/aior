'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Globe, Loader2, Languages, X } from 'lucide-react';

export type AppLanguage = 'en' | 'fr' | 'es' | 'ru' | 'ar';

export type LanguageScope = 'restaurant' | 'staff' | 'client';

export interface LanguageOption {
  code: AppLanguage;
  label: string;
  nativeLabel: string;
  dir: 'ltr' | 'rtl';
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', dir: 'ltr' },
  { code: 'fr', label: 'French', nativeLabel: 'Français', dir: 'ltr' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', dir: 'ltr' },
  { code: 'ru', label: 'Russian', nativeLabel: 'Русский', dir: 'ltr' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', dir: 'rtl' },
] as const;

export const DEFAULT_LANGUAGE: AppLanguage = 'en';
export const GOOGTRANS_COOKIE = 'googtrans';
const RELOAD_GUARD_KEY = 'aior_googtrans_reload_guard';

export interface SupabaseLikeClient {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        maybeSingle: () => PromiseLike<{
          data: Record<string, unknown> | null;
          error: unknown;
        }>;
      };
    };
    update: (values: Record<string, unknown>) => {
      eq: (column: string, value: string) => PromiseLike<{ error: unknown }>;
    };
  };
}

export interface LanguageTarget {
  scope: LanguageScope;
  recordId?: string | null;
  ownerId?: string | null;
  username?: string | null;
  userId?: string | null;
}

export function normalizeAppLanguage(val: unknown): AppLanguage {
  if (typeof val !== 'string') return DEFAULT_LANGUAGE;
  const cleaned = val.trim().toLowerCase().replace('_', '-').split('-')[0];
  if (
    cleaned === 'en' ||
    cleaned === 'fr' ||
    cleaned === 'es' ||
    cleaned === 'ru' ||
    cleaned === 'ar'
  ) {
    return cleaned;
  }
  return DEFAULT_LANGUAGE;
}

export function getLanguageDirection(lang: AppLanguage): 'ltr' | 'rtl' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

export function detectDeviceLanguage(): AppLanguage {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;

  const candidates: string[] = [];
  if (Array.isArray(navigator.languages)) {
    candidates.push(...navigator.languages);
  }
  if (navigator.language) {
    candidates.push(navigator.language);
  }

  for (const entry of candidates) {
    const code = entry.trim().toLowerCase().replace('_', '-').split('-')[0];
    if (
      code === 'en' ||
      code === 'fr' ||
      code === 'es' ||
      code === 'ru' ||
      code === 'ar'
    ) {
      return code;
    }
  }

  return DEFAULT_LANGUAGE;
}

export function readGoogleTranslateCookie(): AppLanguage | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
  if (!match) return null;
  try {
    const rawVal = decodeURIComponent(match[1]).trim();
    if (!rawVal) return DEFAULT_LANGUAGE;
    const parts = rawVal.split('/').filter(Boolean);
    const target = parts[parts.length - 1];
    if (!target) return null;
    return normalizeAppLanguage(target);
  } catch {
    return null;
  }
}

export function getStorageKey(scope: LanguageScope, target?: LanguageTarget): string {
  const idPart =
    target?.recordId || target?.ownerId || target?.userId || target?.username || 'default';
  return `app_lang_${scope}_${idPart}`;
}

function getPromptSessionKey(target?: LanguageTarget): string {
  const idPart = target?.recordId || target?.ownerId || 'default';
  return `admin_lang_prompt_shown_${idPart}`;
}

function setCookieAllScopes(name: string, value: string, maxAgeSeconds?: number) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const host = window.location.hostname;
  const isDomainHost = Boolean(
    host && host !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(host)
  );
  const agePart =
    typeof maxAgeSeconds === 'number'
      ? `max-age=${maxAgeSeconds}`
      : 'expires=Thu, 01 Jan 1970 00:00:00 GMT';

  document.cookie = `${name}=${value}; ${agePart}; path=/; SameSite=Lax`;
  if (isDomainHost) {
    document.cookie = `${name}=${value}; ${agePart}; path=/; domain=${host}; SameSite=Lax`;
    document.cookie = `${name}=${value}; ${agePart}; path=/; domain=.${host}; SameSite=Lax`;
  }
}

function canTriggerReload(targetLang: AppLanguage): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { lang?: string; ts?: number };
      if (
        parsed.lang === targetLang &&
        typeof parsed.ts === 'number' &&
        Date.now() - parsed.ts < 2500
      ) {
        return false;
      }
    }
    window.sessionStorage.setItem(
      RELOAD_GUARD_KEY,
      JSON.stringify({ lang: targetLang, ts: Date.now() })
    );
  } catch {
    // ignore storage errors
  }
  return true;
}

export function writeGoogleTranslateCookie(
  lang: AppLanguage,
  options?: { forceReload?: boolean; explicitUserChange?: boolean }
): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  try {
    const normalized = normalizeAppLanguage(lang);
    const prevLang = readGoogleTranslateCookie() ?? DEFAULT_LANGUAGE;

    if (normalized === DEFAULT_LANGUAGE) {
      setCookieAllScopes(GOOGTRANS_COOKIE, '');
    } else {
      const cookieVal = `/${DEFAULT_LANGUAGE}/${normalized}`;
      setCookieAllScopes(GOOGTRANS_COOKIE, cookieVal, 60 * 60 * 24 * 365);
    }

    const selectEl = document.querySelector<HTMLSelectElement>('.goog-te-combo');
    if (selectEl && selectEl.value !== normalized) {
      selectEl.value = normalized;
      selectEl.dispatchEvent(new Event('change'));
    }

    const shouldReload =
      Boolean(options?.forceReload) &&
      Boolean(options?.explicitUserChange) &&
      prevLang !== normalized &&
      canTriggerReload(normalized);

    if (shouldReload) {
      window.setTimeout(() => {
        window.location.reload();
      }, 150);
    }
  } catch {
    // ignore cookie / DOM errors
  }
}

export function applyDocumentLanguage(
  lang: AppLanguage,
  options?: {
    syncGoogleTranslateCookie?: boolean;
    forceReload?: boolean;
    explicitUserChange?: boolean;
  }
): void {
  if (typeof document === 'undefined') return;
  const normalized = normalizeAppLanguage(lang);
  document.documentElement.lang = normalized;
  document.documentElement.dir = getLanguageDirection(normalized);

  if (options?.syncGoogleTranslateCookie !== false) {
    writeGoogleTranslateCookie(normalized, {
      forceReload: options?.forceReload,
      explicitUserChange: options?.explicitUserChange,
    });
  }
}

export function readCachedLanguage(
  scope: LanguageScope,
  target?: LanguageTarget
): AppLanguage | null {
  if (typeof window === 'undefined') return null;
  try {
    const scoped = window.localStorage.getItem(getStorageKey(scope, target));
    if (scoped) return normalizeAppLanguage(scoped);
    const globalFallback = window.localStorage.getItem(`app_lang_${scope}`);
    if (globalFallback) return normalizeAppLanguage(globalFallback);
  } catch {
    // ignore storage errors
  }
  return null;
}

export function writeCachedLanguage(
  lang: AppLanguage,
  scope: LanguageScope,
  target?: LanguageTarget
): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized = normalizeAppLanguage(lang);
    window.localStorage.setItem(getStorageKey(scope, target), normalized);
    window.localStorage.setItem(`app_lang_${scope}`, normalized);
  } catch {
    // ignore storage errors
  }
}

export async function fetchLanguageFromDatabase(
  supabase: SupabaseLikeClient,
  target: LanguageTarget
): Promise<AppLanguage | null> {
  if (target.scope === 'restaurant') {
    if (target.recordId) {
      const { data, error } = await supabase
        .from('restaurants')
        .select('preferred_language')
        .eq('id', target.recordId)
        .maybeSingle();
      if (!error && data && typeof data.preferred_language === 'string') {
        return normalizeAppLanguage(data.preferred_language);
      }
    }
    if (target.ownerId) {
      const { data, error } = await supabase
        .from('restaurants')
        .select('preferred_language')
        .eq('owner_id', target.ownerId)
        .maybeSingle();
      if (!error && data && typeof data.preferred_language === 'string') {
        return normalizeAppLanguage(data.preferred_language);
      }
    }
    return null;
  }

  if (target.scope === 'staff') {
    if (target.recordId) {
      const { data, error } = await supabase
        .from('restaurant_staff')
        .select('preferred_language')
        .eq('id', target.recordId)
        .maybeSingle();
      if (!error && data && typeof data.preferred_language === 'string') {
        return normalizeAppLanguage(data.preferred_language);
      }
    }
    if (target.username) {
      const { data, error } = await supabase
        .from('restaurant_staff')
        .select('preferred_language')
        .eq('username', target.username)
        .maybeSingle();
      if (!error && data && typeof data.preferred_language === 'string') {
        return normalizeAppLanguage(data.preferred_language);
      }
    }
    return null;
  }

  if (target.userId) {
    const { data, error } = await supabase
      .from('clients')
      .select('preferred_language')
      .eq('user_id', target.userId)
      .maybeSingle();
    if (!error && data && typeof data.preferred_language === 'string') {
      return normalizeAppLanguage(data.preferred_language);
    }
  }
  if (target.recordId) {
    const { data, error } = await supabase
      .from('clients')
      .select('preferred_language')
      .eq('id', target.recordId)
      .maybeSingle();
    if (!error && data && typeof data.preferred_language === 'string') {
      return normalizeAppLanguage(data.preferred_language);
    }
  }

  return null;
}

export async function updateLanguageInDatabase(
  supabase: SupabaseLikeClient,
  target: LanguageTarget,
  lang: AppLanguage
): Promise<{ ok: boolean; error?: unknown }> {
  const normalized = normalizeAppLanguage(lang);

  if (target.scope === 'restaurant') {
    const col = target.recordId ? 'id' : 'owner_id';
    const val = target.recordId || target.ownerId;
    if (!val) return { ok: false, error: new Error('Missing restaurant identifier') };
    const { error } = await supabase
      .from('restaurants')
      .update({ preferred_language: normalized })
      .eq(col, val);
    return error ? { ok: false, error } : { ok: true };
  }

  if (target.scope === 'staff') {
    const col = target.recordId ? 'id' : 'username';
    const val = target.recordId || target.username;
    if (!val) return { ok: false, error: new Error('Missing staff identifier') };
    const { error } = await supabase
      .from('restaurant_staff')
      .update({ preferred_language: normalized })
      .eq(col, val);
    return error ? { ok: false, error } : { ok: true };
  }

  const col = target.userId ? 'user_id' : 'id';
  const val = target.userId || target.recordId;
  if (!val) return { ok: false, error: new Error('Missing client identifier') };
  const { error } = await supabase
    .from('clients')
    .update({ preferred_language: normalized })
    .eq(col, val);
  return error ? { ok: false, error } : { ok: true };
}

export const PROMPT_COPY: Record<
  AppLanguage,
  {
    title: string;
    subtitle: string;
    deviceDetected: string;
    saveAndApply: string;
    saving: string;
    cancel: string;
  }
> = {
  en: {
    title: 'Choose Display Language',
    subtitle: 'Which language do you want to use to display the restaurant pages?',
    deviceDetected: 'Detected device language',
    saveAndApply: 'Save & Apply',
    saving: 'Saving...',
    cancel: 'Keep current',
  },
  fr: {
    title: 'Choisir la langue d’affichage',
    subtitle: 'Quelle langue souhaitez-vous utiliser pour afficher les pages du restaurant ?',
    deviceDetected: 'Langue détectée sur l’appareil',
    saveAndApply: 'Enregistrer et appliquer',
    saving: 'Enregistrement...',
    cancel: 'Garder l’actuelle',
  },
  es: {
    title: 'Elegir idioma de visualización',
    subtitle: '¿En qué idioma deseas mostrar las páginas del restaurante?',
    deviceDetected: 'Idioma detectado del dispositivo',
    saveAndApply: 'Guardar y aplicar',
    saving: 'Guardando...',
    cancel: 'Mantener actual',
  },
  ru: {
    title: 'Выберите язык интерфейса',
    subtitle: 'На каком языке отображать страницы ресторана?',
    deviceDetected: 'Определён язык устройства',
    saveAndApply: 'Сохранить и применить',
    saving: 'Сохранение...',
    cancel: 'Оставить текущий',
  },
  ar: {
    title: 'اختر لغة العرض',
    subtitle: 'ما هي اللغة التي تريد عرض صفحات المطعم بها؟',
    deviceDetected: 'لغة الجهاز المكتشفة',
    saveAndApply: 'حفظ وتطبيق',
    saving: 'جاري الحفظ...',
    cancel: 'الإبقاء على الحالية',
  },
};

export function useManagedLanguage({
  supabase,
  target,
  initialDbLanguage,
  askAdminOnOpen = false,
  syncDocument = true,
  syncGoogleTranslateCookie = true,
}: {
  supabase?: SupabaseLikeClient | null;
  target: LanguageTarget;
  initialDbLanguage?: string | null;
  askAdminOnOpen?: boolean;
  syncDocument?: boolean;
  syncGoogleTranslateCookie?: boolean;
}) {
  const memoTarget = useMemo<LanguageTarget>(
    () => ({
      scope: target.scope,
      recordId: target.recordId ?? null,
      ownerId: target.ownerId ?? null,
      username: target.username ?? null,
      userId: target.userId ?? null,
    }),
    [target.scope, target.recordId, target.ownerId, target.username, target.userId]
  );

  const deviceLang = useMemo(() => detectDeviceLanguage(), []);
  const userChoseRef = useRef(false);

  const [language, setLanguage] = useState<AppLanguage>(() => {
    if (initialDbLanguage) return normalizeAppLanguage(initialDbLanguage);
    const cached = readCachedLanguage(memoTarget.scope, memoTarget);
    if (cached) return cached;
    const cookieLang = readGoogleTranslateCookie();
    return cookieLang ?? DEFAULT_LANGUAGE;
  });

  const [saving, setSaving] = useState(false);
  const [promptOpen, setPromptOpen] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (memoTarget.scope !== 'restaurant' || !askAdminOnOpen) {
      setPromptOpen(false);
      return;
    }
    const key = getPromptSessionKey(memoTarget);
    if (!window.sessionStorage.getItem(key)) {
      window.sessionStorage.setItem(key, '1');
      setPromptOpen(true);
    }
  }, [memoTarget, askAdminOnOpen]);

  useEffect(() => {
    if (syncDocument) {
      applyDocumentLanguage(language, {
        syncGoogleTranslateCookie,
        forceReload: false,
        explicitUserChange: false,
      });
    }
  }, [language, syncDocument, syncGoogleTranslateCookie]);

  useEffect(() => {
    let active = true;

    if (initialDbLanguage) {
      const norm = normalizeAppLanguage(initialDbLanguage);
      if (!userChoseRef.current) {
        setLanguage(norm);
      }
      writeCachedLanguage(norm, memoTarget.scope, memoTarget);
      return;
    }

    if (!supabase) return;

    fetchLanguageFromDatabase(supabase, memoTarget).then((dbLang) => {
      if (!active || !dbLang) return;
      if (!userChoseRef.current) {
        setLanguage(dbLang);
      }
      writeCachedLanguage(dbLang, memoTarget.scope, memoTarget);
    });

    return () => {
      active = false;
    };
  }, [supabase, memoTarget, initialDbLanguage]);

  const changeLanguage = useCallback(
    async (nextLang: AppLanguage) => {
      const normalized = normalizeAppLanguage(nextLang);
      userChoseRef.current = true;
      setLanguage(normalized);
      writeCachedLanguage(normalized, memoTarget.scope, memoTarget);

      if (syncDocument) {
        applyDocumentLanguage(normalized, {
          syncGoogleTranslateCookie,
          forceReload: syncGoogleTranslateCookie,
          explicitUserChange: true,
        });
      } else if (syncGoogleTranslateCookie) {
        writeGoogleTranslateCookie(normalized, {
          forceReload: true,
          explicitUserChange: true,
        });
      }

      if (!supabase) return { ok: true };

      setSaving(true);
      try {
        return await updateLanguageInDatabase(supabase, memoTarget, normalized);
      } finally {
        setSaving(false);
      }
    },
    [supabase, memoTarget, syncDocument, syncGoogleTranslateCookie]
  );

  return {
    language,
    dir: getLanguageDirection(language),
    deviceLanguage: deviceLang,
    saving,
    promptOpen,
    setPromptOpen,
    changeLanguage,
  };
}

export function LanguageSwitcher({
  value,
  onChange,
  disabled = false,
}: {
  value: AppLanguage;
  onChange: (lang: AppLanguage) => void;
  disabled?: boolean;
}) {
  return (
    <div
      className="inline-flex items-center gap-1.5 rounded-xl bg-white/5 border border-white/10 px-2 py-1 notranslate"
      translate="no"
    >
      <Globe className="w-3.5 h-3.5 text-indigo-300 shrink-0" aria-hidden />
      <select
        aria-label="Language"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const next = normalizeAppLanguage(e.target.value);
          onChange(next);
        }}
        className="bg-transparent text-xs font-bold text-[#f4f6fa] focus:outline-none cursor-pointer disabled:opacity-60 notranslate"
      >
        {SUPPORTED_LANGUAGES.map((opt) => (
          <option
            key={opt.code}
            value={opt.code}
            className="bg-[#0d1019] text-[#f4f6fa]"
          >
            {opt.nativeLabel} ({opt.code.toUpperCase()})
          </option>
        ))}
      </select>
    </div>
  );
}

export function AdminLanguagePromptModal({
  open,
  currentLanguage,
  deviceLanguage,
  saving = false,
  onSelectAndSave,
  onClose,
}: {
  open: boolean;
  currentLanguage: AppLanguage;
  deviceLanguage: AppLanguage;
  saving?: boolean;
  onSelectAndSave: (lang: AppLanguage) => Promise<unknown> | void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<AppLanguage>(currentLanguage);

  useEffect(() => {
    setSelected(currentLanguage);
  }, [currentLanguage, open]);

  if (!open) return null;

  const copy = PROMPT_COPY[selected] ?? PROMPT_COPY.en;
  const isRtl = selected === 'ar';

  return (
    <div
      role="dialog"
      aria-modal="true"
      dir={isRtl ? 'rtl' : 'ltr'}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-indigo-400/30 bg-[#0d1019] p-5 sm:p-6 shadow-2xl space-y-4 text-[#f4f6fa]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-indigo-500/15 border border-indigo-400/35 flex items-center justify-center shrink-0">
              <Languages className="w-5 h-5 text-indigo-300" aria-hidden />
            </div>
            <div>
              <h2 className="text-base font-black text-white">{copy.title}</h2>
              <p className="text-xs text-[#98a1b2] mt-0.5">{copy.subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            aria-label={copy.cancel}
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>

        <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-[11px] text-[#98a1b2] flex items-center justify-between">
          <span>{copy.deviceDetected}</span>
          <span
            className="font-black uppercase text-indigo-300 notranslate"
            translate="no"
          >
            {deviceLanguage}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2">
          {SUPPORTED_LANGUAGES.map((opt) => {
            const active = selected === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => setSelected(opt.code)}
                className={`w-full flex items-center justify-between px-4 py-3 rounded-2xl border text-sm font-bold transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600/20 border-indigo-400 text-white'
                    : 'bg-[#131724] border-white/10 text-[#98a1b2] hover:text-white'
                }`}
              >
                <span className="notranslate" translate="no">
                  {opt.nativeLabel}{' '}
                  <span className="text-xs opacity-70">
                    ({opt.code.toUpperCase()})
                  </span>
                </span>
                {active && <Check className="w-4 h-4 text-indigo-300" aria-hidden />}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <button
            type="button"
            disabled={saving}
            onClick={async () => {
              await onSelectAndSave(selected);
              onClose();
            }}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3 px-4 text-sm transition cursor-pointer disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
            <span>{saving ? copy.saving : copy.saveAndApply}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-white/10 hover:bg-white/15 font-bold py-3 px-4 text-sm transition cursor-pointer"
          >
            {copy.cancel}
          </button>
        </div>
      </div>
    </div>
  );
}