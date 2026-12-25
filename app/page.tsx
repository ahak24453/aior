'use client';

import React, {
  useState,
  useEffect,
  useRef,
  useMemo,
  useCallback,
  type ReactNode,
  type FormEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  Globe,
  CheckCircle2,
  X,
  Menu,
  Mail,
  Lock,
  User,
  Phone,
  Loader2,
  ShoppingBag,
  Warehouse,
  TrendingUp,
  UserCheck,
  Receipt,
  ShieldCheck,
  ChevronDown,
  Eye,
  EyeOff,
  Users,
  ChevronRight,
  Compass,
  ChefHat,
  Moon,
  Sun,
  ArrowUp,
  Cookie,
  Plus,
  Minus,
  AlertCircle,
  ArrowLeft,
  LayoutDashboard,
  BarChart3,
  Building2,
  Tag,
  HelpCircle,
  LogIn,
  UserPlus,
  KeyRound,
  Coins,
  Timer,
  Store,
  CalendarCheck,
  UtensilsCrossed,
  MessageCircle,
  CalendarClock,
  Check,
  Languages,
} from 'lucide-react';

/* ============================================================
   MERGED LANGUAGE MODULE (ENGLISH DEFAULT + BROWSER AUTO-TRANSLATE)
   ============================================================ */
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

export interface SupabaseLikeClient {
  from: (table: string) => {
    select: (columns: string) => {
      eq: (column: string, value: string) => {
        maybeSingle: () => Promise<{
          data: Record<string, unknown> | null;
          error: unknown;
        }>;
      };
    };
    update: (values: Record<string, unknown>) => {
      eq: (column: string, value: string) => Promise<{ error: unknown }>;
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
  const cleaned = val.trim().toLowerCase().slice(0, 2);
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
  return DEFAULT_LANGUAGE;
}

export function getStorageKey(
  scope: LanguageScope,
  target?: LanguageTarget
): string {
  const idPart =
    target?.recordId ||
    target?.ownerId ||
    target?.userId ||
    target?.username ||
    'default';
  return `app_lang_${scope}_${idPart}`;
}

function getPromptSessionKey(target?: LanguageTarget): string {
  const idPart = target?.recordId || target?.ownerId || 'default';
  return `admin_lang_prompt_shown_${idPart}`;
}

export function applyDocumentLanguage(lang: AppLanguage): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = getLanguageDirection(lang);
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
    window.localStorage.setItem(getStorageKey(scope, target), lang);
    window.localStorage.setItem(`app_lang_${scope}`, lang);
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

function triggerBrowserAutoTranslate(lang: AppLanguage): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;

  try {
    // Set Google Translate cookie so Chrome / GT widget translates automatically
    const cookieVal = `/en/${lang}`;
    document.cookie = `googtrans=${cookieVal}; path=/`;
    const host = window.location.hostname;
    if (host && host !== 'localhost') {
      document.cookie = `googtrans=${cookieVal}; domain=.${host}; path=/`;
    }

    // If a Google Translate combo box is present in the page, trigger it directly
    const selectEl = document.querySelector<HTMLSelectElement>('.goog-te-combo');
    if (selectEl) {
      selectEl.value = lang;
      selectEl.dispatchEvent(new Event('change'));
    }
  } catch {
    // ignore browser translation errors
  }
}

export function useManagedLanguage({
  supabase,
  target,
  initialDbLanguage,
  askAdminOnOpen = false,
  syncDocument = true,
}: {
  supabase?: SupabaseLikeClient | null;
  target: LanguageTarget;
  initialDbLanguage?: string | null;
  askAdminOnOpen?: boolean;
  syncDocument?: boolean;
}) {
  const deviceLang = useMemo(() => detectDeviceLanguage(), []);
  const userChoseRef = useRef(false);

  const [language, setLanguage] = useState<AppLanguage>(DEFAULT_LANGUAGE);
  const [saving, setSaving] = useState(false);
  const [promptOpen, setPromptOpen] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (target.scope !== 'restaurant' || !askAdminOnOpen) {
      setPromptOpen(false);
      return;
    }
    const key = getPromptSessionKey(target);
    if (!window.sessionStorage.getItem(key)) {
      window.sessionStorage.setItem(key, '1');
      setPromptOpen(true);
    }
  }, [target.scope, target.recordId, target.ownerId, askAdminOnOpen]);

  useEffect(() => {
    if (syncDocument) {
      applyDocumentLanguage(language);
    }
  }, [language, syncDocument]);

  useEffect(() => {
    let active = true;
    if (!supabase) return;

    fetchLanguageFromDatabase(supabase, target).then((dbLang) => {
      if (!active || !dbLang) return;
      writeCachedLanguage(dbLang, target.scope, target);
    });

    return () => {
      active = false;
    };
  }, [
    supabase,
    target.scope,
    target.recordId,
    target.ownerId,
    target.username,
    target.userId,
    initialDbLanguage,
  ]);

  const changeLanguage = useCallback(
    async (nextLang: AppLanguage) => {
      const normalized = normalizeAppLanguage(nextLang);
      userChoseRef.current = true;
      setLanguage(normalized);
      writeCachedLanguage(normalized, target.scope, target);
      if (syncDocument) {
        applyDocumentLanguage(normalized);
      }
      triggerBrowserAutoTranslate(normalized);

      if (!supabase) return { ok: true };

      setSaving(true);
      try {
        return await updateLanguageInDatabase(supabase, target, normalized);
      } finally {
        setSaving(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      supabase,
      target.scope,
      target.recordId,
      target.ownerId,
      target.username,
      target.userId,
      syncDocument,
    ]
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
  value = DEFAULT_LANGUAGE,
  onChange,
  disabled = false,
}: {
  value?: AppLanguage;
  onChange?: (lang: AppLanguage) => void;
  disabled?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] px-2 py-1">
      <Globe className="w-3.5 h-3.5 text-indigo-400 shrink-0" aria-hidden />
      <select
        aria-label="Language"
        value={value}
        disabled={disabled}
        onChange={(e) => {
          const next = normalizeAppLanguage(e.target.value);
          triggerBrowserAutoTranslate(next);
          onChange?.(next);
        }}
        className="bg-transparent text-xs font-bold text-[rgb(var(--fg))] focus:outline-none cursor-pointer disabled:opacity-60"
      >
        {SUPPORTED_LANGUAGES.map((opt) => (
          <option
            key={opt.code}
            value={opt.code}
            className="bg-[rgb(var(--panel))] text-[rgb(var(--fg))]"
          >
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  );
}

export function AdminLanguagePromptModal({
  open,
  currentLanguage = DEFAULT_LANGUAGE,
  deviceLanguage = DEFAULT_LANGUAGE,
  saving = false,
  onSelectAndSave,
  onClose,
}: {
  open: boolean;
  currentLanguage?: AppLanguage;
  deviceLanguage?: AppLanguage;
  saving?: boolean;
  onSelectAndSave: (lang: AppLanguage) => Promise<unknown> | void;
  onClose: () => void;
}) {
  const [selected, setSelected] = useState<AppLanguage>(currentLanguage);

  useEffect(() => {
    setSelected(currentLanguage);
  }, [currentLanguage, open]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      dir="ltr"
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
              <h2 className="text-base font-black text-white">
                Choose Display Language
              </h2>
              <p className="text-xs text-[#98a1b2] mt-0.5">
                Which language do you want to use to display the restaurant pages?
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Keep current"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>

        <div className="rounded-xl bg-white/5 border border-white/10 px-3 py-2 text-[11px] text-[#98a1b2] flex items-center justify-between">
          <span>Default language</span>
          <span className="font-black uppercase text-indigo-300">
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
                <span>
                  {opt.label}{' '}
                  <span className="text-xs opacity-70">
                    ({opt.code.toUpperCase()})
                  </span>
                </span>
                {active && (
                  <Check className="w-4 h-4 text-indigo-300" aria-hidden />
                )}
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
            <span>{saving ? 'Saving...' : 'Save & Apply'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-white/10 hover:bg-white/15 font-bold py-3 px-4 text-sm transition cursor-pointer"
          >
            Keep current
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   SUPABASE (SAFE LAZY CLIENT)
   ============================================================ */
let cachedSupabase: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient | null {
  if (cachedSupabase) return cachedSupabase;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }

  cachedSupabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return cachedSupabase;
}

/* ============================================================
   CONSTANTS & REGISTRATION DATE HELPERS
   ============================================================ */
const PLATFORM_OWNER_PROFILE_ID = '2d23d212-3f06-4a6a-828e-dcd7a1f56948';
const FALLBACK_OWNER_WHATSAPP =
  process.env.NEXT_PUBLIC_OWNER_WHATSAPP?.trim() || '212600000000';

function getRegistrationDateIso(): string {
  return new Date().toISOString();
}

function formatCurrentDateTimeDisplay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function normalizeWhatsappDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

/* ============================================================
   TYPES FOR PUBLIC.RESTAURANTS MARQUEE & PUBLIC.PROFILES
   ============================================================ */
interface PublicRestaurantTickerItem {
  id: string;
  name: string;
  logo_url: string | null;
  country_code: string;
  slug: string | null;
}

interface ProfileRow {
  id: string;
  email: string | null;
  full_name: string;
  mobile_number: string | null;
  account_type: string;
  user_id_code: string | null;
  preferred_language: string;
}

/* ============================================================
   WORLD COUNTRIES, CURRENCIES & TIMEZONES
   ============================================================ */
interface CountryOption {
  code: string;
  label: string;
  currency: string;
  timezone: string;
}

const WORLD_COUNTRIES: CountryOption[] = [
  { code: 'AF', label: 'Afghanistan', currency: 'AFN', timezone: 'Asia/Kabul' },
  { code: 'AL', label: 'Albania', currency: 'ALL', timezone: 'Europe/Tirane' },
  { code: 'DZ', label: 'Algeria', currency: 'DZD', timezone: 'Africa/Algiers' },
  { code: 'AD', label: 'Andorra', currency: 'EUR', timezone: 'Europe/Andorra' },
  { code: 'AO', label: 'Angola', currency: 'AOA', timezone: 'Africa/Luanda' },
  { code: 'AG', label: 'Antigua and Barbuda', currency: 'XCD', timezone: 'America/Antigua' },
  { code: 'AR', label: 'Argentina', currency: 'ARS', timezone: 'America/Argentina/Buenos_Aires' },
  { code: 'AM', label: 'Armenia', currency: 'AMD', timezone: 'Asia/Yerevan' },
  { code: 'AU', label: 'Australia', currency: 'AUD', timezone: 'Australia/Sydney' },
  { code: 'AT', label: 'Austria', currency: 'EUR', timezone: 'Europe/Vienna' },
  { code: 'AZ', label: 'Azerbaijan', currency: 'AZN', timezone: 'Asia/Baku' },
  { code: 'BS', label: 'Bahamas', currency: 'BSD', timezone: 'America/Nassau' },
  { code: 'BH', label: 'Bahrain', currency: 'BHD', timezone: 'Asia/Bahrain' },
  { code: 'BD', label: 'Bangladesh', currency: 'BDT', timezone: 'Asia/Dhaka' },
  { code: 'BB', label: 'Barbados', currency: 'BBD', timezone: 'America/Barbados' },
  { code: 'BY', label: 'Belarus', currency: 'BYN', timezone: 'Europe/Minsk' },
  { code: 'BE', label: 'Belgium', currency: 'EUR', timezone: 'Europe/Brussels' },
  { code: 'BZ', label: 'Belize', currency: 'BZD', timezone: 'America/Belize' },
  { code: 'BJ', label: 'Benin', currency: 'XOF', timezone: 'Africa/Porto-Novo' },
  { code: 'BT', label: 'Bhutan', currency: 'BTN', timezone: 'Asia/Thimphu' },
  { code: 'BO', label: 'Bolivia', currency: 'BOB', timezone: 'America/La_Paz' },
  { code: 'BA', label: 'Bosnia and Herzegovina', currency: 'BAM', timezone: 'Europe/Sarajevo' },
  { code: 'BW', label: 'Botswana', currency: 'BWP', timezone: 'Africa/Gaborone' },
  { code: 'BR', label: 'Brazil', currency: 'BRL', timezone: 'America/Sao_Paulo' },
  { code: 'BN', label: 'Brunei', currency: 'BND', timezone: 'Asia/Brunei' },
  { code: 'BG', label: 'Bulgaria', currency: 'BGN', timezone: 'Europe/Sofia' },
  { code: 'BF', label: 'Burkina Faso', currency: 'XOF', timezone: 'Africa/Ouagadougou' },
  { code: 'BI', label: 'Burundi', currency: 'BIF', timezone: 'Africa/Bujumbura' },
  { code: 'CV', label: 'Cabo Verde', currency: 'CVE', timezone: 'Atlantic/Cape_Verde' },
  { code: 'KH', label: 'Cambodia', currency: 'KHR', timezone: 'Asia/Phnom_Penh' },
  { code: 'CM', label: 'Cameroon', currency: 'XAF', timezone: 'Africa/Douala' },
  { code: 'CA', label: 'Canada', currency: 'CAD', timezone: 'America/Toronto' },
  { code: 'CF', label: 'Central African Republic', currency: 'XAF', timezone: 'Africa/Bangui' },
  { code: 'TD', label: 'Chad', currency: 'XAF', timezone: 'Africa/Ndjamena' },
  { code: 'CL', label: 'Chile', currency: 'CLP', timezone: 'America/Santiago' },
  { code: 'CN', label: 'China', currency: 'CNY', timezone: 'Asia/Shanghai' },
  { code: 'CO', label: 'Colombia', currency: 'COP', timezone: 'America/Bogota' },
  { code: 'KM', label: 'Comoros', currency: 'KMF', timezone: 'Indian/Comoro' },
  { code: 'CG', label: 'Congo', currency: 'XAF', timezone: 'Africa/Brazzaville' },
  { code: 'CD', label: 'Congo (DRC)', currency: 'CDF', timezone: 'Africa/Kinshasa' },
  { code: 'CR', label: 'Costa Rica', currency: 'CRC', timezone: 'America/Costa_Rica' },
  { code: 'CI', label: "Côte d'Ivoire", currency: 'XOF', timezone: 'Africa/Abidjan' },
  { code: 'HR', label: 'Croatia', currency: 'EUR', timezone: 'Europe/Zagreb' },
  { code: 'CU', label: 'Cuba', currency: 'CUP', timezone: 'America/Havana' },
  { code: 'CY', label: 'Cyprus', currency: 'EUR', timezone: 'Asia/Nicosia' },
  { code: 'CZ', label: 'Czechia', currency: 'CZK', timezone: 'Europe/Prague' },
  { code: 'DK', label: 'Denmark', currency: 'DKK', timezone: 'Europe/Copenhagen' },
  { code: 'DJ', label: 'Djibouti', currency: 'DJF', timezone: 'Africa/Djibouti' },
  { code: 'DM', label: 'Dominica', currency: 'XCD', timezone: 'America/Dominica' },
  { code: 'DO', label: 'Dominican Republic', currency: 'DOP', timezone: 'America/Santo_Domingo' },
  { code: 'EC', label: 'Ecuador', currency: 'USD', timezone: 'America/Guayaquil' },
  { code: 'EG', label: 'Egypt', currency: 'EGP', timezone: 'Africa/Cairo' },
  { code: 'SV', label: 'El Salvador', currency: 'USD', timezone: 'America/El_Salvador' },
  { code: 'GQ', label: 'Equatorial Guinea', currency: 'XAF', timezone: 'Africa/Malabo' },
  { code: 'ER', label: 'Eritrea', currency: 'ERN', timezone: 'Africa/Asmara' },
  { code: 'EE', label: 'Estonia', currency: 'EUR', timezone: 'Europe/Tallinn' },
  { code: 'SZ', label: 'Eswatini', currency: 'SZL', timezone: 'Africa/Mbabane' },
  { code: 'ET', label: 'Ethiopia', currency: 'ETB', timezone: 'Africa/Addis_Ababa' },
  { code: 'FJ', label: 'Fiji', currency: 'FJD', timezone: 'Pacific/Fiji' },
  { code: 'FI', label: 'Finland', currency: 'EUR', timezone: 'Europe/Helsinki' },
  { code: 'FR', label: 'France', currency: 'EUR', timezone: 'Europe/Paris' },
  { code: 'GA', label: 'Gabon', currency: 'XAF', timezone: 'Africa/Libreville' },
  { code: 'GM', label: 'Gambia', currency: 'GMD', timezone: 'Africa/Banjul' },
  { code: 'GE', label: 'Georgia', currency: 'GEL', timezone: 'Asia/Tbilisi' },
  { code: 'DE', label: 'Germany', currency: 'EUR', timezone: 'Europe/Berlin' },
  { code: 'GH', label: 'Ghana', currency: 'GHS', timezone: 'Africa/Accra' },
  { code: 'GR', label: 'Greece', currency: 'EUR', timezone: 'Europe/Athens' },
  { code: 'GD', label: 'Grenada', currency: 'XCD', timezone: 'America/Grenada' },
  { code: 'GT', label: 'Guatemala', currency: 'GTQ', timezone: 'America/Guatemala' },
  { code: 'GN', label: 'Guinea', currency: 'GNF', timezone: 'Africa/Conakry' },
  { code: 'GW', label: 'Guinea-Bissau', currency: 'XOF', timezone: 'Africa/Bissau' },
  { code: 'GY', label: 'Guyana', currency: 'GYD', timezone: 'America/Guyana' },
  { code: 'HT', label: 'Haiti', currency: 'HTG', timezone: 'America/Port-au-Prince' },
  { code: 'HN', label: 'Honduras', currency: 'HNL', timezone: 'America/Tegucigalpa' },
  { code: 'HU', label: 'Hungary', currency: 'HUF', timezone: 'Europe/Budapest' },
  { code: 'IS', label: 'Iceland', currency: 'ISK', timezone: 'Atlantic/Reykjavik' },
  { code: 'IN', label: 'India', currency: 'INR', timezone: 'Asia/Kolkata' },
  { code: 'ID', label: 'Indonesia', currency: 'IDR', timezone: 'Asia/Jakarta' },
  { code: 'IR', label: 'Iran', currency: 'IRR', timezone: 'Asia/Tehran' },
  { code: 'IQ', label: 'Iraq', currency: 'IQD', timezone: 'Asia/Baghdad' },
  { code: 'IE', label: 'Ireland', currency: 'EUR', timezone: 'Europe/Dublin' },
  { code: 'IL', label: 'Israel', currency: 'ILS', timezone: 'Asia/Jerusalem' },
  { code: 'IT', label: 'Italy', currency: 'EUR', timezone: 'Europe/Rome' },
  { code: 'JM', label: 'Jamaica', currency: 'JMD', timezone: 'America/Jamaica' },
  { code: 'JP', label: 'Japan', currency: 'JPY', timezone: 'Asia/Tokyo' },
  { code: 'JO', label: 'Jordan', currency: 'JOD', timezone: 'Asia/Amman' },
  { code: 'KZ', label: 'Kazakhstan', currency: 'KZT', timezone: 'Asia/Almaty' },
  { code: 'KE', label: 'Kenya', currency: 'KES', timezone: 'Africa/Nairobi' },
  { code: 'KI', label: 'Kiribati', currency: 'AUD', timezone: 'Pacific/Tarawa' },
  { code: 'KP', label: 'North Korea', currency: 'KPW', timezone: 'Asia/Pyongyang' },
  { code: 'KR', label: 'South Korea', currency: 'KRW', timezone: 'Asia/Seoul' },
  { code: 'KW', label: 'Kuwait', currency: 'KWD', timezone: 'Asia/Kuwait' },
  { code: 'KG', label: 'Kyrgyzstan', currency: 'KGS', timezone: 'Asia/Bishkek' },
  { code: 'LA', label: 'Laos', currency: 'LAK', timezone: 'Asia/Vientiane' },
  { code: 'LV', label: 'Latvia', currency: 'EUR', timezone: 'Europe/Riga' },
  { code: 'LB', label: 'Lebanon', currency: 'LBP', timezone: 'Asia/Beirut' },
  { code: 'LS', label: 'Lesotho', currency: 'LSL', timezone: 'Africa/Maseru' },
  { code: 'LR', label: 'Liberia', currency: 'LRD', timezone: 'Africa/Monrovia' },
  { code: 'LY', label: 'Libya', currency: 'LYD', timezone: 'Africa/Tripoli' },
  { code: 'LI', label: 'Liechtenstein', currency: 'CHF', timezone: 'Europe/Vaduz' },
  { code: 'LT', label: 'Lithuania', currency: 'EUR', timezone: 'Europe/Vilnius' },
  { code: 'LU', label: 'Luxembourg', currency: 'EUR', timezone: 'Europe/Luxembourg' },
  { code: 'MG', label: 'Madagascar', currency: 'MGA', timezone: 'Indian/Antananarivo' },
  { code: 'MW', label: 'Malawi', currency: 'MWK', timezone: 'Africa/Blantyre' },
  { code: 'MY', label: 'Malaysia', currency: 'MYR', timezone: 'Asia/Kuala_Lumpur' },
  { code: 'MV', label: 'Maldives', currency: 'MVR', timezone: 'Indian/Maldives' },
  { code: 'ML', label: 'Mali', currency: 'XOF', timezone: 'Africa/Bamako' },
  { code: 'MT', label: 'Malta', currency: 'EUR', timezone: 'Europe/Malta' },
  { code: 'MH', label: 'Marshall Islands', currency: 'USD', timezone: 'Pacific/Majuro' },
  { code: 'MR', label: 'Mauritania', currency: 'MRU', timezone: 'Africa/Nouakchott' },
  { code: 'MU', label: 'Mauritius', currency: 'MUR', timezone: 'Indian/Mauritius' },
  { code: 'MX', label: 'Mexico', currency: 'MXN', timezone: 'America/Mexico_City' },
  { code: 'FM', label: 'Micronesia', currency: 'USD', timezone: 'Pacific/Pohnpei' },
  { code: 'MD', label: 'Moldova', currency: 'MDL', timezone: 'Europe/Chisinau' },
  { code: 'MC', label: 'Monaco', currency: 'EUR', timezone: 'Europe/Monaco' },
  { code: 'MN', label: 'Mongolia', currency: 'MNT', timezone: 'Asia/Ulaanbaatar' },
  { code: 'ME', label: 'Montenegro', currency: 'EUR', timezone: 'Europe/Podgorica' },
  { code: 'MA', label: 'Morocco', currency: 'MAD', timezone: 'Africa/Casablanca' },
  { code: 'MZ', label: 'Mozambique', currency: 'MZN', timezone: 'Africa/Maputo' },
  { code: 'MM', label: 'Myanmar', currency: 'MMK', timezone: 'Asia/Yangon' },
  { code: 'NA', label: 'Namibia', currency: 'NAD', timezone: 'Africa/Windhoek' },
  { code: 'NR', label: 'Nauru', currency: 'AUD', timezone: 'Pacific/Nauru' },
  { code: 'NP', label: 'Nepal', currency: 'NPR', timezone: 'Asia/Kathmandu' },
  { code: 'NL', label: 'Netherlands', currency: 'EUR', timezone: 'Europe/Amsterdam' },
  { code: 'NZ', label: 'New Zealand', currency: 'NZD', timezone: 'Pacific/Auckland' },
  { code: 'NI', label: 'Nicaragua', currency: 'NIO', timezone: 'America/Managua' },
  { code: 'NE', label: 'Niger', currency: 'XOF', timezone: 'Africa/Niamey' },
  { code: 'NG', label: 'Nigeria', currency: 'NGN', timezone: 'Africa/Lagos' },
  { code: 'MK', label: 'North Macedonia', currency: 'MKD', timezone: 'Europe/Skopje' },
  { code: 'NO', label: 'Norway', currency: 'NOK', timezone: 'Europe/Oslo' },
  { code: 'OM', label: 'Oman', currency: 'OMR', timezone: 'Asia/Muscat' },
  { code: 'PK', label: 'Pakistan', currency: 'PKR', timezone: 'Asia/Karachi' },
  { code: 'PW', label: 'Palau', currency: 'USD', timezone: 'Pacific/Palau' },
  { code: 'PS', label: 'Palestine', currency: 'ILS', timezone: 'Asia/Hebron' },
  { code: 'PA', label: 'Panama', currency: 'PAB', timezone: 'America/Panama' },
  { code: 'PG', label: 'Papua New Guinea', currency: 'PGK', timezone: 'Pacific/Port_Moresby' },
  { code: 'PY', label: 'Paraguay', currency: 'PYG', timezone: 'America/Asuncion' },
  { code: 'PE', label: 'Peru', currency: 'PEN', timezone: 'America/Lima' },
  { code: 'PH', label: 'Philippines', currency: 'PHP', timezone: 'Asia/Manila' },
  { code: 'PL', label: 'Poland', currency: 'PLN', timezone: 'Europe/Warsaw' },
  { code: 'PT', label: 'Portugal', currency: 'EUR', timezone: 'Europe/Lisbon' },
  { code: 'QA', label: 'Qatar', currency: 'QAR', timezone: 'Asia/Qatar' },
  { code: 'RO', label: 'Romania', currency: 'RON', timezone: 'Europe/Bucharest' },
  { code: 'RU', label: 'Russia', currency: 'RUB', timezone: 'Europe/Moscow' },
  { code: 'RW', label: 'Rwanda', currency: 'RWF', timezone: 'Africa/Kigali' },
  { code: 'KN', label: 'Saint Kitts and Nevis', currency: 'XCD', timezone: 'America/St_Kitts' },
  { code: 'LC', label: 'Saint Lucia', currency: 'XCD', timezone: 'America/St_Lucia' },
  { code: 'VC', label: 'Saint Vincent and the Grenadines', currency: 'XCD', timezone: 'America/St_Vincent' },
  { code: 'WS', label: 'Samoa', currency: 'WST', timezone: 'Pacific/Apia' },
  { code: 'SM', label: 'San Marino', currency: 'EUR', timezone: 'Europe/San_Marino' },
  { code: 'ST', label: 'São Tomé and Príncipe', currency: 'STN', timezone: 'Africa/Sao_Tome' },
  { code: 'SA', label: 'Saudi Arabia', currency: 'SAR', timezone: 'Asia/Riyadh' },
  { code: 'SN', label: 'Senegal', currency: 'XOF', timezone: 'Africa/Dakar' },
  { code: 'RS', label: 'Serbia', currency: 'RSD', timezone: 'Europe/Belgrade' },
  { code: 'SC', label: 'Seychelles', currency: 'SCR', timezone: 'Indian/Mahe' },
  { code: 'SL', label: 'Sierra Leone', currency: 'SLE', timezone: 'Africa/Freetown' },
  { code: 'SG', label: 'Singapore', currency: 'SGD', timezone: 'Asia/Singapore' },
  { code: 'SK', label: 'Slovakia', currency: 'EUR', timezone: 'Europe/Bratislava' },
  { code: 'SI', label: 'Slovenia', currency: 'EUR', timezone: 'Europe/Ljubljana' },
  { code: 'SB', label: 'Solomon Islands', currency: 'SBD', timezone: 'Pacific/Guadalcanal' },
  { code: 'SO', label: 'Somalia', currency: 'SOS', timezone: 'Africa/Mogadishu' },
  { code: 'ZA', label: 'South Africa', currency: 'ZAR', timezone: 'Africa/Johannesburg' },
  { code: 'SS', label: 'South Sudan', currency: 'SSP', timezone: 'Africa/Juba' },
  { code: 'ES', label: 'Spain', currency: 'EUR', timezone: 'Europe/Madrid' },
  { code: 'LK', label: 'Sri Lanka', currency: 'LKR', timezone: 'Asia/Colombo' },
  { code: 'SD', label: 'Sudan', currency: 'SDG', timezone: 'Africa/Khartoum' },
  { code: 'SR', label: 'Suriname', currency: 'SRD', timezone: 'America/Paramaribo' },
  { code: 'SE', label: 'Sweden', currency: 'SEK', timezone: 'Europe/Stockholm' },
  { code: 'CH', label: 'Switzerland', currency: 'CHF', timezone: 'Europe/Zurich' },
  { code: 'SY', label: 'Syria', currency: 'SYP', timezone: 'Asia/Damascus' },
  { code: 'TJ', label: 'Tajikistan', currency: 'TJS', timezone: 'Asia/Dushanbe' },
  { code: 'TZ', label: 'Tanzania', currency: 'TZS', timezone: 'Africa/Dar_es_Salaam' },
  { code: 'TH', label: 'Thailand', currency: 'THB', timezone: 'Asia/Bangkok' },
  { code: 'TL', label: 'Timor-Leste', currency: 'USD', timezone: 'Asia/Dili' },
  { code: 'TG', label: 'Togo', currency: 'XOF', timezone: 'Africa/Lome' },
  { code: 'TO', label: 'Tonga', currency: 'TOP', timezone: 'Pacific/Tongatapu' },
  { code: 'TT', label: 'Trinidad and Tobago', currency: 'TTD', timezone: 'America/Port_of_Spain' },
  { code: 'TN', label: 'Tunisia', currency: 'TND', timezone: 'Africa/Tunis' },
  { code: 'TR', label: 'Turkey', currency: 'TRY', timezone: 'Europe/Istanbul' },
  { code: 'TM', label: 'Turkmenistan', currency: 'TMT', timezone: 'Asia/Ashgabat' },
  { code: 'TV', label: 'Tuvalu', currency: 'AUD', timezone: 'Pacific/Funafuti' },
  { code: 'UG', label: 'Uganda', currency: 'UGX', timezone: 'Africa/Kampala' },
  { code: 'UA', label: 'Ukraine', currency: 'UAH', timezone: 'Europe/Kyiv' },
  { code: 'AE', label: 'United Arab Emirates', currency: 'AED', timezone: 'Asia/Dubai' },
  { code: 'GB', label: 'United Kingdom', currency: 'GBP', timezone: 'Europe/London' },
  { code: 'US', label: 'United States', currency: 'USD', timezone: 'America/New_York' },
  { code: 'UY', label: 'Uruguay', currency: 'UYU', timezone: 'America/Montevideo' },
  { code: 'UZ', label: 'Uzbekistan', currency: 'UZS', timezone: 'Asia/Tashkent' },
  { code: 'VU', label: 'Vanuatu', currency: 'VUV', timezone: 'Pacific/Efate' },
  { code: 'VA', label: 'Vatican City', currency: 'EUR', timezone: 'Europe/Vatican' },
  { code: 'VE', label: 'Venezuela', currency: 'VES', timezone: 'America/Caracas' },
  { code: 'VN', label: 'Vietnam', currency: 'VND', timezone: 'Asia/Ho_Chi_Minh' },
  { code: 'YE', label: 'Yemen', currency: 'YER', timezone: 'Asia/Aden' },
  { code: 'ZM', label: 'Zambia', currency: 'ZMW', timezone: 'Africa/Lusaka' },
  { code: 'ZW', label: 'Zimbabwe', currency: 'ZWL', timezone: 'Africa/Harare' },
];

const COUNTRY_BY_CODE = new Map(
  WORLD_COUNTRIES.map((c) => [c.code.toUpperCase(), c])
);

function getCountryFlagEmoji(code: string): string {
  const clean = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean)) return '🌍';
  return String.fromCodePoint(
    ...Array.from(clean).map((ch) => 127397 + ch.charCodeAt(0))
  );
}

function getCountryDisplayLabel(code: string): string {
  const clean = (code || 'US').trim().toUpperCase();
  return COUNTRY_BY_CODE.get(clean)?.label || clean;
}

/* ============================================================
   PENDING SIGNUP DRAFT (FOR EMAIL-CONFIRMATION FLOW)
   ============================================================ */
type Mode = 'none' | 'login' | 'signup' | 'forgot';
type AccountType = 'restaurant' | 'client' | 'AIOR_Owner';
type SignupAccountType = 'restaurant' | 'client';

interface PendingSignupDraft {
  email: string;
  accountType: SignupAccountType;
  fullName: string;
  mobile: string;
  restaurantName: string;
  countryCode: string;
  currencyCode: string;
  timezone: string;
  preferredLang: AppLanguage;
  subscriptionExpiresAt: string;
}

const DRAFT_STORAGE_KEY = 'aior_pending_signup_draft';

function savePendingDraft(draft: PendingSignupDraft) {
  try {
    localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  } catch {
    // ignore
  }
}

function loadPendingDraft(email: string): PendingSignupDraft | null {
  try {
    const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingSignupDraft;
    if (parsed.email?.toLowerCase() === email.trim().toLowerCase()) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function clearPendingDraft() {
  try {
    localStorage.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // ignore
  }
}

function isSupportedLang(value: unknown): value is AppLanguage {
  return (
    typeof value === 'string' &&
    SUPPORTED_LANGUAGES.some((opt) => opt.code === value)
  );
}

/* ============================================================
   PROFILE & OWNER IDENTITY CHECK (public.profiles)
   ============================================================ */
const OWNER_EMAILS = new Set(
  (process.env.NEXT_PUBLIC_AIOR_OWNER_EMAIL ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

function normalizeAccountType(value: unknown): AccountType {
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'aior_owner') return 'AIOR_Owner';
    if (normalized === 'client') return 'client';
  }
  return 'restaurant';
}

function isPlatformOwnerIdentity(
  profile: ProfileRow | null,
  authEmail?: string | null
): boolean {
  if (profile?.id === PLATFORM_OWNER_PROFILE_ID) return true;
  if (profile && normalizeAccountType(profile.account_type) === 'AIOR_Owner') {
    return true;
  }
  const normalizedAuthEmail = authEmail?.trim().toLowerCase() ?? '';
  const normalizedProfileEmail = profile?.email?.trim().toLowerCase() ?? '';
  if (OWNER_EMAILS.size > 0) {
    if (
      (normalizedAuthEmail && OWNER_EMAILS.has(normalizedAuthEmail)) ||
      (normalizedProfileEmail && OWNER_EMAILS.has(normalizedProfileEmail))
    ) {
      return true;
    }
  }
  return false;
}

async function getProfileRecord(
  supabase: SupabaseClient,
  userId: string
): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(
      'id, email, full_name, mobile_number, account_type, user_id_code, preferred_language'
    )
    .eq('id', userId)
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;
  return data as ProfileRow;
}

/* ============================================================
   CUSTOM HOOKS (HYDRATION SAFE)
   ============================================================ */
function useMounted() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  return mounted;
}

function useInView<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return { ref, inView };
}

function useCounter(
  target: number,
  start: boolean,
  decimals = 0,
  duration = 1400
) {
  const [val, setVal] = useState(0);

  useEffect(() => {
    if (!start) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      setVal(target);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / duration);
      setVal(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, start, duration]);

  return val.toFixed(decimals);
}

function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    try {
      const saved = localStorage.getItem('theme');
      if (saved === 'light' || saved === 'dark') {
        setTheme(saved);
        document.documentElement.classList.toggle('dark', saved === 'dark');
      } else {
        document.documentElement.classList.add('dark');
      }
    } catch {
      document.documentElement.classList.add('dark');
    }
  }, []);

  const toggle = useCallback(() => {
    setTheme((t) => {
      const next = t === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('theme', next);
      } catch {
        // ignore
      }
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  }, []);

  return { theme, toggle };
}

function useScrollProgress() {
  const [p, setP] = useState(0);

  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      const max = h.scrollHeight - h.clientHeight;
      setP(max > 0 ? Math.min(100, Math.max(0, (h.scrollTop / max) * 100)) : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return p;
}

function useScrolled(threshold = 600) {
  const [s, setS] = useState(false);

  useEffect(() => {
    const onScroll = () => setS(window.scrollY > threshold);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [threshold]);

  return s;
}

function useLockBody(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [active]);
}

function useFocusTrap<T extends HTMLElement>(active: boolean) {
  const ref = useRef<T>(null);

  useEffect(() => {
    if (!active) return;
    const el = ref.current;
    if (!el) return;
    const prevFocus = document.activeElement as HTMLElement | null;
    const sel =
      'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])';
    const nodes = () =>
      Array.from(el.querySelectorAll<HTMLElement>(sel)).filter(
        (n) => n.offsetParent !== null
      );
    nodes()[0]?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const list = nodes();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prevFocus?.focus?.();
    };
  }, [active]);

  return ref;
}

function passwordStrength(pw: string): 1 | 2 | 3 | 4 {
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw) && pw.length >= 10) s++;
  return Math.max(1, Math.min(s, 4)) as 1 | 2 | 3 | 4;
}

/* ============================================================
   RESTAURANTS MARQUEE (LEFT -> RIGHT FROM SUPABASE)
   ============================================================ */
function RestaurantsMarquee({
  restaurants,
  loading,
}: {
  restaurants: PublicRestaurantTickerItem[];
  loading: boolean;
}) {
  const repeatedItems = useMemo(() => {
    if (!restaurants.length) return [];
    const minCount = 10;
    const base = [...restaurants];
    while (base.length < minCount) {
      base.push(...restaurants);
    }
    return [...base, ...base];
  }, [restaurants]);

  return (
    <div className="mt-10 sm:mt-14 w-full min-w-0">
      <p className="text-[10px] sm:text-[11px] uppercase tracking-[0.14em] font-bold text-[rgb(var(--muted))] leading-[1.6] text-center mb-4">
        Trusted by restaurants worldwide
      </p>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-4 text-xs text-[rgb(var(--muted))]">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-500" aria-hidden />
        </div>
      ) : restaurants.length === 0 ? (
        <p className="text-center text-xs text-[rgb(var(--muted))] py-2">
          Active restaurants will appear here soon.
        </p>
      ) : (
        <div
          dir="ltr"
          className="relative w-full overflow-hidden rounded-2xl border border-[rgb(var(--line)/0.1)] bg-[rgb(var(--panel)/0.65)] py-3 [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]"
        >
          <div className="aior-marquee-ltr flex w-max items-center gap-3 px-2 hover:[animation-play-state:paused]">
            {repeatedItems.map((item, idx) => {
              const flag = getCountryFlagEmoji(item.country_code);
              const countryLabel = getCountryDisplayLabel(item.country_code);
              return (
                <div
                  key={`${item.id}-${idx}`}
                  className="flex items-center gap-2.5 shrink-0 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] px-3.5 py-2 shadow-sm"
                >
                  {item.logo_url ? (
                    <img
                      src={item.logo_url}
                      alt={item.name}
                      className="w-7 h-7 rounded-lg object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-lg bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center shrink-0">
                      <UtensilsCrossed
                        className="w-3.5 h-3.5 text-indigo-400"
                        aria-hidden
                      />
                    </div>
                  )}

                  <div className="text-left min-w-0">
                    <div className="text-xs font-black text-[rgb(var(--fg))] leading-tight whitespace-nowrap">
                      {item.name}
                    </div>
                    <div className="text-[10px] text-[rgb(var(--muted))] font-semibold leading-tight whitespace-nowrap flex items-center gap-1 mt-0.5">
                      <span aria-hidden>{flag}</span>
                      <span>{countryLabel}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   UI PRIMITIVES
   ============================================================ */
const inputBase =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl py-2.5 sm:py-3 ps-10 sm:ps-11 pe-4 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/70 focus:outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition';
const iconCls =
  'absolute start-3.5 top-1/2 -translate-y-1/2 w-4 h-4 opacity-55 pointer-events-none';

function Reveal({
  children,
  delay = 0,
  className = '',
}: {
  children: ReactNode;
  delay?: number;
  className?: string;
}) {
  const { ref, inView } = useInView<HTMLDivElement>();
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`min-w-0 transition-all duration-700 ease-out ${
        inView ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6'
      } ${className}`}
    >
      {children}
    </div>
  );
}

function Counter({
  to,
  decimals = 0,
  suffix = '',
  label,
}: {
  to: number;
  decimals?: number;
  suffix?: string;
  label: string;
}) {
  const { ref, inView } = useInView<HTMLDivElement>();
  const val = useCounter(to, inView, decimals);
  return (
    <div ref={ref} className="text-center px-1 min-w-0">
      <div className="text-2xl sm:text-4xl font-black bg-gradient-to-b from-[rgb(var(--fg))] to-[rgb(var(--muted))] bg-clip-text text-transparent tabular-nums leading-[1.2]">
        {val}
        {suffix}
      </div>
      <div className="text-[11px] sm:text-xs text-[rgb(var(--muted))] font-bold mt-1.5 leading-[1.4] break-words">
        {label}
      </div>
    </div>
  );
}

function ThemeToggle({
  theme,
  toggle,
}: {
  theme: 'light' | 'dark';
  toggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label="Toggle theme"
      title="Toggle theme"
      className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
    >
      {theme === 'dark' ? (
        <Sun className="w-4 h-4" aria-hidden />
      ) : (
        <Moon className="w-4 h-4" aria-hidden />
      )}
    </button>
  );
}

function FAQItem({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border border-[rgb(var(--line)/0.1)] rounded-2xl overflow-hidden bg-[rgb(var(--panel))]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 p-4 sm:p-5 text-start cursor-pointer"
      >
        <span className="flex items-start gap-3 text-xs sm:text-sm font-bold text-[rgb(var(--fg))] leading-[1.5] break-words min-w-0">
          <HelpCircle
            className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5"
            aria-hidden
          />
          <span>{q}</span>
        </span>
        {open ? (
          <Minus className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden />
        ) : (
          <Plus className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden />
        )}
      </button>
      {open && (
        <p className="px-4 sm:px-5 pb-4 sm:pb-5 ps-11 sm:ps-12 text-xs sm:text-[13px] text-[rgb(var(--muted))] leading-[1.7] break-words">
          {a}
        </p>
      )}
    </div>
  );
}

function CookieBanner({ mounted }: { mounted: boolean }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!mounted) return;
    try {
      if (!localStorage.getItem('cookie-ok')) setVisible(true);
    } catch {
      setVisible(false);
    }
  }, [mounted]);

  if (!mounted || !visible) return null;

  const close = (v: string) => {
    try {
      localStorage.setItem('cookie-ok', v);
    } catch {
      // ignore
    }
    setVisible(false);
  };

  return (
    <div className="fixed bottom-20 sm:bottom-5 inset-x-0 z-30 px-3 sm:px-4 pointer-events-none">
      <div className="pointer-events-auto max-w-2xl mx-auto bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl shadow-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row items-center gap-3">
        <div className="flex items-center gap-2.5 flex-1 min-w-0">
          <Cookie className="w-5 h-5 text-indigo-500 shrink-0" aria-hidden />
          <p className="text-xs text-[rgb(var(--muted))] text-start leading-[1.5] break-words">
            We use essential cookies to keep your session secure and remember your preferences.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
          <button
            type="button"
            onClick={() => close('declined')}
            className="text-xs font-bold text-[rgb(var(--muted))] px-3 py-2 rounded-xl hover:text-[rgb(var(--fg))] cursor-pointer"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={() => close('accepted')}
            className="text-xs font-black bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-xl cursor-pointer"
          >
            Accept
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  icon,
  children,
}: {
  id: string;
  label: string;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5 leading-[1.4]"
      >
        {label}
      </label>
      <div className="relative">
        {icon}
        {children}
      </div>
    </div>
  );
}

/* ============================================================
   AUTH MODAL (CONNECTED TO SUPABASE)
   ============================================================ */
const mapAuthErrorMessage = (msg: string): string => {
  if (/invalid login/i.test(msg)) return 'Invalid email or password.';
  if (/already registered/i.test(msg)) return 'An account with this email already exists.';
  if (/email not confirmed/i.test(msg)) return 'Please confirm your email address before signing in.';
  if (/valid email/i.test(msg)) return 'Please enter a valid email address.';
  if (/rate limit|too many/i.test(msg)) return 'Too many attempts. Please try again later.';
  if (/network|fetch/i.test(msg)) return 'Network error. Please check your connection.';
  if (/at least|password/i.test(msg)) return 'Password must be at least 8 characters.';
  return 'Something went wrong. Please try again.';
};

function buildSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const suffix = Math.random().toString(36).slice(2, 8);
  return `${base || 'restaurant'}-${suffix}`;
}

function AuthModal({
  mode,
  setMode,
  lang,
  setLang,
  onRestaurantSynced,
}: {
  mode: Mode;
  setMode: (m: Mode) => void;
  lang: AppLanguage;
  setLang: (l: AppLanguage) => Promise<{ ok: boolean; error?: unknown }>;
  onRestaurantSynced?: () => void;
}) {
  const router = useRouter();
  const open = mode !== 'none';
  useLockBody(open);
  const trapRef = useFocusTrap<HTMLDivElement>(open);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isCheckEmail, setIsCheckEmail] = useState(false);
  const [loginCountdown, setLoginCountdown] = useState<number | null>(null);

  const [accountType, setAccountType] = useState<SignupAccountType>('restaurant');
  const [showPass, setShowPass] = useState(false);
  const [agree, setAgree] = useState(true);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [restaurantName, setRestaurantName] = useState('');

  const [countryCode, setCountryCode] = useState('MA');
  const [currencyCode, setCurrencyCode] = useState('MAD');
  const [timezone, setTimezone] = useState('Africa/Casablanca');
  const [subscriptionExpiresAt, setSubscriptionExpiresAt] = useState(() =>
    getRegistrationDateIso()
  );

  const preserveEmailForNextModeRef = useRef<string | null>(null);

  useEffect(() => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsCheckEmail(false);
    setLoginCountdown(null);
    setShowPass(false);

    const carriedEmail = preserveEmailForNextModeRef.current;
    preserveEmailForNextModeRef.current = null;

    if (mode === 'signup') {
      setEmail('');
      setPassword('');
      setConfirm('');
      setFullName('');
      setMobile('');
      setRestaurantName('');
      setCountryCode('MA');
      setCurrencyCode('MAD');
      setTimezone('Africa/Casablanca');
      setSubscriptionExpiresAt(getRegistrationDateIso());
      setAccountType('restaurant');
      setAgree(true);
    } else if (mode === 'login') {
      setEmail(carriedEmail ?? '');
      setPassword('');
      setConfirm('');
    } else if (mode === 'forgot') {
      setEmail('');
      setPassword('');
      setConfirm('');
    }
  }, [mode]);

  useEffect(() => {
    if (!open || mode !== 'signup') return;
    const tick = () => setSubscriptionExpiresAt(getRegistrationDateIso());
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [open, mode]);

  useEffect(() => {
    if (!open || mode !== 'signup' || !isCheckEmail) return;
    setLoginCountdown(3);
    const interval = window.setInterval(() => {
      setLoginCountdown((prev) => (prev === null || prev <= 1 ? 0 : prev - 1));
    }, 1000);
    const timeout = window.setTimeout(() => {
      preserveEmailForNextModeRef.current = email.trim();
      setMode('login');
    }, 3000);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [open, mode, isCheckEmail, email, setMode]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMode('none');
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, setMode]);

  const handleCountryChange = (nextCode: string) => {
    setCountryCode(nextCode);
    const matched = COUNTRY_BY_CODE.get(nextCode.toUpperCase());
    if (matched) {
      setCurrencyCode(matched.currency);
      setTimezone(matched.timezone);
    }
  };

  const syncUserRecord = async (
    supabase: SupabaseClient,
    user: { id: string; email?: string | null },
    payload: PendingSignupDraft
  ) => {
    const profileCheck = await getProfileRecord(supabase, user.id);
    if (isPlatformOwnerIdentity(profileCheck, user.email)) {
      clearPendingDraft();
      setMode('none');
      router.push('/billing');
      return;
    }

    const validLang: AppLanguage = isSupportedLang(payload.preferredLang)
      ? payload.preferredLang
      : DEFAULT_LANGUAGE;
    const cleanPhone = payload.mobile.trim() || null;

    if (payload.accountType === 'restaurant') {
      const cleanName = payload.restaurantName.trim() || 'My Restaurant';
      const nowIso = getRegistrationDateIso();

      const { data: existingResto, error: fetchErr } = await supabase
        .from('restaurants')
        .select('id')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: true })
        .limit(1)
        .maybeSingle();

      if (fetchErr) throw fetchErr;

      if (existingResto?.id) {
        const { error: updErr } = await supabase
          .from('restaurants')
          .update({
            name: cleanName,
            country_code: payload.countryCode,
            currency_code: payload.currencyCode,
            timezone: payload.timezone,
            whatsapp_phone: cleanPhone,
            preferred_language: validLang,
            subscription_expires_at: nowIso,
          })
          .eq('id', existingResto.id)
          .eq('owner_id', user.id);

        if (updErr) throw updErr;
        onRestaurantSynced?.();
        setMode('none');
        router.push(`/admin/${existingResto.id}`);
        return;
      }

      const { data: createdResto, error: insErr } = await supabase
        .from('restaurants')
        .insert({
          owner_id: user.id,
          slug: buildSlug(cleanName),
          name: cleanName,
          country_code: payload.countryCode,
          currency_code: payload.currencyCode,
          timezone: payload.timezone,
          whatsapp_phone: cleanPhone,
          preferred_language: validLang,
          subscription_status: 'paid',
          subscription_expires_at: nowIso,
        })
        .select('id')
        .single();

      if (insErr) throw insErr;
      onRestaurantSynced?.();
      setMode('none');
      router.push(`/admin/${createdResto.id}`);
      return;
    }

    const { data: clientRow, error: clientErr } = await supabase
      .from('clients')
      .upsert(
        {
          user_id: user.id,
          full_name: payload.fullName.trim() || null,
          mobile_number: cleanPhone,
          preferred_language: validLang,
        },
        { onConflict: 'user_id' }
      )
      .select('id')
      .single();

    if (clientErr) throw clientErr;
    setMode('none');
    router.push(`/client/${clientRow.id}`);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsCheckEmail(false);
    setLoginCountdown(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setErrorMsg('Please enter a valid email address.');
      return;
    }

    if (mode === 'signup') {
      if (password.length < 8) {
        setErrorMsg('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirm) {
        setErrorMsg('Passwords do not match.');
        return;
      }
      if (!agree) {
        setErrorMsg('Please accept the Terms and Privacy Policy.');
        return;
      }
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg('Authentication service is not configured.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        const matchedCountry =
          COUNTRY_BY_CODE.get(countryCode.toUpperCase()) ?? WORLD_COUNTRIES[0];
        const finalCountry = matchedCountry.code;
        const finalCurrency = matchedCountry.currency;
        const finalTimezone = matchedCountry.timezone;
        const cleanRestoName = restaurantName.trim() || 'My Restaurant';
        const nowIso = getRegistrationDateIso();
        setSubscriptionExpiresAt(nowIso);

        const draft: PendingSignupDraft = {
          email: trimmedEmail,
          accountType,
          fullName: fullName.trim(),
          mobile: mobile.trim(),
          restaurantName: cleanRestoName,
          countryCode: finalCountry,
          currencyCode: finalCurrency,
          timezone: finalTimezone,
          preferredLang: lang,
          subscriptionExpiresAt: nowIso,
        };

        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
          options: {
            data: {
              full_name: draft.fullName,
              mobile_number: draft.mobile,
              account_type: draft.accountType,
              preferred_language: draft.preferredLang,
              restaurant_name:
                draft.accountType === 'restaurant' ? draft.restaurantName : null,
              country_code: draft.countryCode,
              currency_code: draft.currencyCode,
              timezone: draft.timezone,
              subscription_status:
                draft.accountType === 'restaurant' ? 'paid' : undefined,
              subscription_expires_at:
                draft.accountType === 'restaurant' ? nowIso : undefined,
            },
          },
        });
        if (error) throw error;

        if (!data.session) {
          savePendingDraft(draft);
          setIsCheckEmail(true);
          setSuccessMsg('Check your email to confirm your account.');
        } else if (data.user) {
          setSuccessMsg('Account created successfully.');
          await syncUserRecord(supabase, data.user, draft);
        }
      } else if (mode === 'login') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) throw error;

        if (data.user) {
          const profile = await getProfileRecord(supabase, data.user.id);
          const ownerDetected = isPlatformOwnerIdentity(profile, data.user.email);

          if (ownerDetected) {
            clearPendingDraft();
            setSuccessMsg('Signed in successfully.');
            setMode('none');
            router.push('/billing');
            return;
          }

          const profileType = profile
            ? normalizeAccountType(profile.account_type)
            : null;
          const savedDraft = loadPendingDraft(trimmedEmail);
          const meta = data.user.user_metadata ?? {};
          const normalizedMetaType = normalizeAccountType(meta.account_type);
          const resolvedType: SignupAccountType =
            profileType === 'client' || profileType === 'restaurant'
              ? profileType
              : savedDraft?.accountType ??
                (normalizedMetaType === 'client' ? 'client' : 'restaurant');

          const nowIso = getRegistrationDateIso();

          const draftToSync: PendingSignupDraft = savedDraft ?? {
            email: profile?.email ?? data.user.email ?? trimmedEmail,
            accountType: resolvedType,
            fullName:
              profile?.full_name ||
              (typeof meta.full_name === 'string' ? meta.full_name : ''),
            mobile:
              profile?.mobile_number ||
              (typeof meta.mobile_number === 'string'
                ? meta.mobile_number
                : ''),
            restaurantName:
              typeof meta.restaurant_name === 'string' &&
              meta.restaurant_name.trim()
                ? meta.restaurant_name.trim()
                : 'My Restaurant',
            countryCode:
              typeof meta.country_code === 'string' ? meta.country_code : 'MA',
            currencyCode:
              typeof meta.currency_code === 'string'
                ? meta.currency_code
                : 'MAD',
            timezone:
              typeof meta.timezone === 'string'
                ? meta.timezone
                : 'Africa/Casablanca',
            preferredLang: isSupportedLang(profile?.preferred_language)
              ? profile.preferred_language
              : isSupportedLang(meta.preferred_language)
              ? meta.preferred_language
              : lang,
            subscriptionExpiresAt: nowIso,
          };

          setSuccessMsg('Signed in successfully.');
          await syncUserRecord(supabase, data.user, draftToSync);
          clearPendingDraft();
        }
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(
          trimmedEmail,
          { redirectTo: `${window.location.origin}/auth/reset` }
        );
        if (error) throw error;
        setSuccessMsg('Password reset link sent to your email.');
      }
    } catch (err) {
      setErrorMsg(mapAuthErrorMessage((err as { message?: string })?.message ?? ''));
    } finally {
      setLoading(false);
    }
  };

  if (!open) return null;

  const strength = passwordStrength(password);
  const sLabels = ['Weak', 'Fair', 'Good', 'Strong'];
  const sColors = [
    'bg-rose-500',
    'bg-amber-500',
    'bg-yellow-400',
    'bg-emerald-500',
  ];
  const ModalHeaderIcon =
    mode === 'login' ? LogIn : mode === 'signup' ? UserPlus : KeyRound;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
      onClick={() => setMode('none')}
    >
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-label={
          mode === 'login'
            ? 'Sign In'
            : mode === 'signup'
            ? 'Create Account'
            : 'Reset Password'
        }
        onClick={(e) => e.stopPropagation()}
        className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 sm:p-7 relative shadow-2xl max-h-[90dvh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={() => setMode('none')}
          aria-label="Close"
          className="absolute top-4 end-4 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] bg-[rgb(var(--panel-2))] w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden />
        </button>

        {mode === 'forgot' && (
          <button
            type="button"
            onClick={() => setMode('login')}
            className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] mb-4 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden />
            <span>Back to sign in</span>
          </button>
        )}

        <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center mb-4 shadow-lg shadow-indigo-600/30">
          <ModalHeaderIcon
            className="w-5 h-5 sm:w-6 sm:h-6 text-white"
            aria-hidden
          />
        </div>

        <h3 className="text-lg sm:text-xl font-black text-[rgb(var(--fg))] mb-1 leading-[1.3]">
          {mode === 'login'
            ? 'Welcome back'
            : mode === 'signup'
            ? 'Create your account'
            : 'Reset your password'}
        </h3>
        <p className="text-xs text-[rgb(var(--muted))] mb-5 leading-[1.55]">
          {mode === 'login'
            ? 'Sign in to access your restaurant or client workspace.'
            : mode === 'signup'
            ? 'Launch your restaurant operations in minutes.'
            : 'Enter your email and we will send you a reset link.'}
        </p>

        <form onSubmit={submit} className="space-y-3.5">
          {mode === 'signup' && (
            <>
              <div>
                <label
                  htmlFor="lang"
                  className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5 leading-[1.4]"
                >
                  Preferred language
                </label>
                <div className="relative">
                  <Globe className={iconCls} aria-hidden />
                  <select
                    id="lang"
                    value={lang}
                    onChange={(e) => {
                      const next = normalizeAppLanguage(e.target.value);
                      void setLang(next);
                    }}
                    className={`${inputBase} appearance-none cursor-pointer`}
                  >
                    {SUPPORTED_LANGUAGES.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    className="absolute end-3.5 top-1/2 -translate-y-1/2 w-4 h-4 opacity-55 pointer-events-none"
                    aria-hidden
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5 leading-[1.4]">
                  Account type
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['restaurant', 'client'] as const).map((type) => {
                    const TypeIcon = type === 'restaurant' ? Building2 : User;
                    return (
                      <button
                        key={type}
                        type="button"
                        onClick={() => setAccountType(type)}
                        aria-pressed={accountType === type}
                        className={`py-2.5 px-2.5 rounded-xl text-xs font-bold border transition cursor-pointer leading-[1.35] break-words flex items-center justify-center gap-1.5 min-w-0 ${
                          accountType === type
                            ? 'bg-indigo-600 border-indigo-500 text-white'
                            : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                        }`}
                      >
                        <TypeIcon
                          className="w-3.5 h-3.5 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">
                          {type === 'restaurant' ? 'Restaurant' : 'Client'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {accountType === 'restaurant' && (
                <>
                  <Field
                    id="resto"
                    label="Restaurant name"
                    icon={<Building2 className={iconCls} aria-hidden />}
                  >
                    <input
                      id="resto"
                      required
                      value={restaurantName}
                      onChange={(e) => setRestaurantName(e.target.value)}
                      placeholder="La Table d'Or"
                      className={inputBase}
                      autoComplete="organization"
                    />
                  </Field>

                  <Field
                    id="country"
                    label="Country"
                    icon={<Globe className={iconCls} aria-hidden />}
                  >
                    <select
                      id="country"
                      value={countryCode}
                      onChange={(e) => handleCountryChange(e.target.value)}
                      className={`${inputBase} appearance-none cursor-pointer`}
                    >
                      {WORLD_COUNTRIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {getCountryFlagEmoji(c.code)} {c.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="absolute end-3.5 top-1/2 -translate-y-1/2 w-4 h-4 opacity-55 pointer-events-none"
                      aria-hidden
                    />
                  </Field>

                  <Field
                    id="currency"
                    label="Currency"
                    icon={<Coins className={iconCls} aria-hidden />}
                  >
                    <input
                      id="currency"
                      type="text"
                      readOnly
                      value={currencyCode}
                      className={`${inputBase} notranslate`}
                      translate="no"
                    />
                  </Field>

                  <Field
                    id="timezone"
                    label="Timezone"
                    icon={<Timer className={iconCls} aria-hidden />}
                  >
                    <input
                      id="timezone"
                      type="text"
                      readOnly
                      value={timezone}
                      className={`${inputBase} notranslate`}
                      translate="no"
                    />
                  </Field>

                  <Field
                    id="subscription-expires-at"
                    label="Date/Time Now"
                    icon={<CalendarClock className={iconCls} aria-hidden />}
                  >
                    <input
                      id="subscription-expires-at"
                      type="text"
                      readOnly
                      value={formatCurrentDateTimeDisplay(subscriptionExpiresAt)}
                      className={`${inputBase} notranslate`}
                      translate="no"
                    />
                  </Field>
                </>
              )}

              <Field
                id="fullname"
                label="Full name"
                icon={<User className={iconCls} aria-hidden />}
              >
                <input
                  id="fullname"
                  required={accountType === 'client'}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="John Doe"
                  className={inputBase}
                  autoComplete="name"
                />
              </Field>
            </>
          )}

          <Field
            id="email"
            label="Email address"
            icon={<Mail className={iconCls} aria-hidden />}
          >
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="user@example.com"
              className={inputBase}
              autoComplete="email"
            />
          </Field>

          {mode === 'signup' && (
            <Field
              id="mobile"
              label="Mobile number"
              icon={<Phone className={iconCls} aria-hidden />}
            >
              <input
                id="mobile"
                type="tel"
                required
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="+212 6 00 00 00 00"
                className={inputBase}
                autoComplete="tel"
                inputMode="tel"
              />
            </Field>
          )}

          {mode !== 'forgot' && (
            <div>
              <label
                htmlFor="pw"
                className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5 leading-[1.4]"
              >
                Password
              </label>
              <div className="relative">
                <Lock className={iconCls} aria-hidden />
                <input
                  id="pw"
                  type={showPass ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`${inputBase} pe-11`}
                  autoComplete={
                    mode === 'login' ? 'current-password' : 'new-password'
                  }
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  aria-label="Toggle password"
                  className="absolute end-3.5 top-1/2 -translate-y-1/2 opacity-60 hover:opacity-100 cursor-pointer"
                >
                  {showPass ? (
                    <EyeOff className="w-4 h-4" aria-hidden />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden />
                  )}
                </button>
              </div>
              {mode === 'signup' && password && (
                <div className="mt-2 flex items-center gap-2">
                  <div className="flex-1 h-1 rounded-full bg-[rgb(var(--line)/0.15)] overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        sColors[strength - 1]
                      }`}
                      style={{ width: `${(strength / 4) * 100}%` }}
                    />
                  </div>
                  <span className="text-[10px] font-bold text-[rgb(var(--muted))] shrink-0">
                    {sLabels[strength - 1]}
                  </span>
                </div>
              )}
            </div>
          )}

          {mode === 'signup' && (
            <Field
              id="pw2"
              label="Confirm password"
              icon={<KeyRound className={iconCls} aria-hidden />}
            >
              <input
                id="pw2"
                type="password"
                required
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder="••••••••"
                className={inputBase}
                autoComplete="new-password"
              />
            </Field>
          )}

          {mode === 'login' && (
            <div className="text-end">
              <button
                type="button"
                onClick={() => setMode('forgot')}
                className="text-[11px] font-bold text-indigo-500 hover:underline cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
          )}

          {mode === 'signup' && (
            <label className="flex items-start gap-2.5 text-[11px] text-[rgb(var(--muted))] cursor-pointer leading-[1.5]">
              <input
                type="checkbox"
                checked={agree}
                onChange={(e) => setAgree(e.target.checked)}
                className="mt-0.5 accent-indigo-600 shrink-0"
              />
              <span className="break-words">
                I agree to the{' '}
                <a href="/terms" className="text-indigo-500 hover:underline">
                  Terms of Service
                </a>{' '}
                and{' '}
                <a href="/privacy" className="text-indigo-500 hover:underline">
                  Privacy Policy
                </a>
              </span>
            </label>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-2 bg-rose-500/10 border border-rose-500/25 rounded-xl px-3.5 py-2.5"
            >
              <AlertCircle
                className="w-4 h-4 text-rose-500 shrink-0 mt-0.5"
                aria-hidden
              />
              <span className="text-[11px] text-rose-500 font-semibold leading-[1.5] break-words">
                {errorMsg}
              </span>
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="flex items-start gap-2 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2.5"
            >
              <CheckCircle2
                className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5"
                aria-hidden
              />
              <span className="text-[11px] text-emerald-500 font-semibold leading-[1.5] break-words">
                {successMsg}
                {isCheckEmail && loginCountdown !== null && (
                  <span className="block mt-1 text-[10px] opacity-90 tabular-nums">
                    Redirecting to sign in in {loginCountdown}s
                  </span>
                )}
              </span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || (mode === 'signup' && isCheckEmail)}
            className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 active:scale-95 text-white py-3.5 rounded-xl font-black text-sm transition shadow-lg shadow-indigo-600/30 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60 leading-[1.3]"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
            <span>
              {mode === 'login'
                ? 'Sign In'
                : mode === 'signup'
                ? 'Create Account'
                : 'Send Reset Link'}
            </span>
          </button>
        </form>

        {mode !== 'forgot' && (
          <div className="mt-5 text-center text-xs text-[rgb(var(--muted))] leading-[1.5]">
            {mode === 'login' ? (
              <>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => setMode('signup')}
                  className="text-indigo-500 font-bold hover:underline cursor-pointer"
                >
                  Create one
                </button>
              </>
            ) : (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="text-indigo-500 font-bold hover:underline cursor-pointer"
                >
                  Sign in
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   MAIN LANDING PAGE
   ============================================================ */
export default function AllInOneRestaurantPlatform() {
  const mounted = useMounted();
  const [mode, setMode] = useState<Mode>('none');
  const [mobileOpen, setMobileOpen] = useState(false);
  const { theme, toggle: toggleTheme } = useTheme();

  const supabase = useMemo(() => getSupabaseClient(), []);
  const target = useMemo<LanguageTarget>(() => ({ scope: 'restaurant' }), []);
  const { language, dir, changeLanguage } = useManagedLanguage({
    supabase,
    target,
    syncDocument: true,
  });

  const [restaurantsTicker, setRestaurantsTicker] = useState<
    PublicRestaurantTickerItem[]
  >([]);
  const [loadingRestaurants, setLoadingRestaurants] = useState<boolean>(true);
  const [ownerWhatsapp, setOwnerWhatsapp] = useState<string>(
    FALLBACK_OWNER_WHATSAPP
  );

  const progress = useScrollProgress();
  const showBackTop = useScrolled(600);

  const fetchRestaurantsTicker = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client) {
      setLoadingRestaurants(false);
      return;
    }

    setLoadingRestaurants(true);
    try {
      const [restRes, ownerRes] = await Promise.all([
        client
          .from('restaurants')
          .select('id, name, logo_url, country_code, slug')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .limit(50),
        client
          .from('profiles')
          .select('mobile_number')
          .eq('id', PLATFORM_OWNER_PROFILE_ID)
          .maybeSingle(),
      ]);

      if (!restRes.error && restRes.data) {
        setRestaurantsTicker(restRes.data as PublicRestaurantTickerItem[]);
      }

      const phone =
        typeof ownerRes.data?.mobile_number === 'string'
          ? ownerRes.data.mobile_number.trim()
          : '';
      if (phone) {
        setOwnerWhatsapp(phone);
      }
    } finally {
      setLoadingRestaurants(false);
    }
  }, []);

  useEffect(() => {
    fetchRestaurantsTicker();
  }, [fetchRestaurantsTicker]);

  const ownerWhatsappDigits = normalizeWhatsappDigits(ownerWhatsapp);
  const ownerWhatsappHref = useMemo(() => {
    const msg = encodeURIComponent(
      'Hello AIOR Team, I would like to verify and activate a specific service for my restaurant.'
    );
    return ownerWhatsappDigits
      ? `https://wa.me/${ownerWhatsappDigits}?text=${msg}`
      : 'https://wa.me/';
  }, [ownerWhatsappDigits]);

  const stats = useMemo(
    () => [
      { to: 12, suffix: 'K+', label: 'Active Restaurants' },
      { to: 38, suffix: '%', label: 'Faster Table Turnaround' },
      { to: 99.9, suffix: '%', decimals: 1, label: 'System Uptime' },
      { to: 24, suffix: '/7', label: 'Live Operations Support' },
    ],
    []
  );

  const features = [
    {
      icon: ShoppingBag,
      c: 'indigo',
      t: 'Smart POS & Ordering',
      d: 'Process dine-in, takeout, and QR table orders with instant kitchen routing.',
    },
    {
      icon: Warehouse,
      c: 'violet',
      t: 'Real-Time Inventory',
      d: 'Track ingredients, automated low-stock alerts, and recipe-level deductions.',
    },
    {
      icon: TrendingUp,
      c: 'emerald',
      t: 'Financial Intelligence',
      d: 'Monitor daily revenue, food cost ratios, margins, and multi-branch cash flow.',
    },
    {
      icon: UserCheck,
      c: 'amber',
      t: 'Staff & Shifts',
      d: 'Manage role permissions, attendance, tip splits, and shift schedules.',
    },
    {
      icon: Receipt,
      c: 'pink',
      t: 'Suppliers & Invoices',
      d: 'Centralize purchase orders, vendor bills, and delivery reconciliations.',
    },
    {
      icon: Menu,
      c: 'blue',
      t: 'Digital Menus & Loyalty',
      d: 'Publish instant menu updates, promotions, and repeat-guest rewards.',
    },
  ] as const;

  const colorMap: Record<string, string> = {
    indigo: 'bg-indigo-500/10 text-indigo-500 ring-indigo-500/20',
    violet: 'bg-violet-500/10 text-violet-500 ring-violet-500/20',
    emerald: 'bg-emerald-500/10 text-emerald-600 ring-emerald-500/20',
    amber: 'bg-amber-500/10 text-amber-600 ring-amber-500/20',
    pink: 'bg-pink-500/10 text-pink-500 ring-pink-500/20',
    blue: 'bg-blue-500/10 text-blue-500 ring-blue-500/20',
  };

  return (
    <div
      dir={dir}
      translate="yes"
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip selection:bg-indigo-600 selection:text-white`}
    >
      <style>{`
        @keyframes aiorMarqueeLtr {
          0% { transform: translate3d(-50%, 0, 0); }
          100% { transform: translate3d(0%, 0, 0); }
        }
        .aior-marquee-ltr {
          animation: aiorMarqueeLtr 34s linear infinite;
          will-change: transform;
        }
        @media (prefers-reduced-motion: reduce) {
          .aior-marquee-ltr {
            animation: none;
            transform: none;
          }
        }
      `}</style>

      {/* Top Scroll Progress */}
      <div className="fixed top-0 inset-x-0 h-0.5 z-[60]" aria-hidden>
        <div
          className="h-full bg-gradient-to-r from-indigo-500 to-violet-500"
          style={{ width: `${progress}%` }}
        />
      </div>

      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:start-2 focus:z-[70] focus:bg-indigo-600 focus:text-white focus:px-4 focus:py-2 focus:rounded-lg"
      >
        Skip to content
      </a>

      {/* HEADER */}
      <header className="sticky top-0 z-40 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-2 min-w-0">
          <a href="#" className="flex items-center gap-2 sm:gap-3 min-w-0">
            <img
              src="/images/aior-logo.png"
              alt="AIOR Operation System"
              className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl object-contain bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-0.5 shrink-0"
            />
            <span className="text-xs sm:text-base font-black tracking-tight truncate notranslate" translate="no">
              AIOR Operation System
            </span>
          </a>

          <nav className="hidden lg:flex items-center gap-8 text-[13px] font-bold text-[rgb(var(--muted))] shrink-0">
            <a
              href="#features"
              className="hover:text-[rgb(var(--fg))] transition-colors whitespace-nowrap"
            >
              Features
            </a>
            <a
              href="#platform"
              className="hover:text-[rgb(var(--fg))] transition-colors whitespace-nowrap"
            >
              Platform
            </a>
            <a
              href="#pricing"
              className="hover:text-[rgb(var(--fg))] transition-colors whitespace-nowrap"
            >
              Pricing
            </a>
            <a
              href="#faq"
              className="hover:text-[rgb(var(--fg))] transition-colors whitespace-nowrap"
            >
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <ThemeToggle theme={theme} toggle={toggleTheme} />
            <LanguageSwitcher value={language} onChange={changeLanguage} />
            <button
              type="button"
              onClick={() => setMode('login')}
              className="text-[11px] sm:text-xs font-bold text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] px-2 py-2 cursor-pointer whitespace-nowrap"
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className="bg-indigo-600 hover:bg-indigo-500 active:scale-95 text-white px-2.5 sm:px-4 py-2 sm:py-2.5 rounded-xl text-[11px] sm:text-xs font-black shadow-lg shadow-indigo-600/25 transition cursor-pointer whitespace-nowrap"
            >
              Get Started
            </button>
            <button
              type="button"
              onClick={() => setMobileOpen((o) => !o)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileOpen}
              className="lg:hidden bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-2 rounded-xl cursor-pointer shrink-0"
            >
              {mobileOpen ? (
                <X className="w-4 h-4" aria-hidden />
              ) : (
                <Menu className="w-4 h-4" aria-hidden />
              )}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <nav className="lg:hidden bg-[rgb(var(--panel))] border-b border-[rgb(var(--line)/0.12)] px-4 sm:px-6 py-4 space-y-1">
            {[
              ['#features', 'Features'],
              ['#platform', 'Platform'],
              ['#pricing', 'Pricing'],
              ['#faq', 'FAQ'],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                onClick={() => setMobileOpen(false)}
                className="block text-sm font-bold text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] py-2"
              >
                {label}
              </a>
            ))}
          </nav>
        )}
      </header>

      {/* HERO */}
      <section
        id="main"
        className="relative pt-10 sm:pt-20 pb-16 sm:pb-24 px-4 overflow-hidden"
      >
        <div className="absolute top-0 start-1/2 -translate-x-1/2 rtl:translate-x-1/2 w-[520px] max-w-full h-[380px] bg-indigo-600/15 blur-[130px] rounded-full pointer-events-none" />
        <div className="absolute inset-0 bg-[linear-gradient(to_right,rgb(var(--line)/0.04)_1px,transparent_1px),linear-gradient(to_bottom,rgb(var(--line)/0.04)_1px,transparent_1px)] [background-size:56px_56px] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)] pointer-events-none" />

        <div className="max-w-5xl mx-auto text-center relative z-10 min-w-0">
          <Reveal>
            <h1 className="text-2xl sm:text-5xl lg:text-7xl font-black tracking-tight leading-[1.24] sm:leading-[1.18] break-words">
              <span className="block">One Operating System</span>
              <span className="bg-gradient-to-r from-indigo-500 via-violet-400 to-pink-500 bg-clip-text text-transparent block mt-1.5">
                For Modern Restaurants
              </span>
            </h1>
          </Reveal>

          <Reveal delay={80}>
            <p className="mt-4 sm:mt-6 text-[rgb(var(--muted))] text-xs sm:text-base lg:text-lg max-w-3xl mx-auto font-medium leading-[1.78] break-words">
              Unify point-of-sale, inventory, finance, staff scheduling, supplier invoices, and guest loyalty inside a single real-time platform.
            </p>
          </Reveal>

          <Reveal delay={160}>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-6 sm:pt-8">
              <button
                type="button"
                onClick={() => setMode('signup')}
                className="w-full sm:w-auto bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 active:scale-95 text-white px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl font-black text-sm shadow-xl shadow-indigo-600/30 transition flex items-center justify-center gap-2 cursor-pointer leading-[1.3]"
              >
                <span>Start Your Restaurant</span>
                <ArrowRight
                  className="w-4 h-4 rtl:rotate-180 shrink-0"
                  aria-hidden
                />
              </button>
              <a
                href="#features"
                className="w-full sm:w-auto bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-[rgb(var(--line)/0.3)] active:scale-95 px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl font-bold text-sm transition flex items-center justify-center gap-2 leading-[1.3]"
              >
                <Compass className="w-4 h-4 shrink-0" aria-hidden />
                <span>Explore Features</span>
              </a>
            </div>
          </Reveal>

          <Reveal delay={240}>
            <div className="relative mx-auto mt-10 sm:mt-16 max-w-4xl">
              <div className="absolute -inset-6 bg-gradient-to-r from-indigo-500/20 via-violet-500/20 to-amber-400/10 blur-3xl rounded-[2.5rem] pointer-events-none" />
              <div className="relative rounded-2xl border border-[rgb(var(--line)/0.12)] bg-[rgb(var(--panel))] shadow-2xl overflow-hidden">
                <div className="flex items-center gap-1.5 px-3 sm:px-4 h-10 border-b border-[rgb(var(--line)/0.08)]">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500/70 shrink-0" />
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400/70 shrink-0" />
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500/70 shrink-0" />
                  <div className="mx-auto flex items-center gap-1.5 text-[10px] text-[rgb(var(--muted))] border border-[rgb(var(--line)/0.08)] rounded-md px-2.5 py-1 truncate max-w-[65%]">
                    <ShieldCheck
                      className="w-3 h-3 text-emerald-500 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate notranslate" translate="no">
                      www.aior.vercel.app
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-12 min-h-[240px] sm:min-h-[280px]">
                  <aside className="hidden sm:flex col-span-3 lg:col-span-2 flex-col gap-1 border-e border-[rgb(var(--line)/0.08)] p-3">
                    <div className="flex items-center gap-2 mb-3 px-1">
                      <div className="w-6 h-6 rounded-lg bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shrink-0">
                        <LayoutDashboard
                          className="w-3.5 h-3.5 text-white"
                          aria-hidden
                        />
                      </div>
                      <span className="text-[10px] font-black truncate">
                        Dashboard
                      </span>
                    </div>
                    {[
                      { label: 'POS', Icon: ShoppingBag },
                      { label: 'Inventory', Icon: Warehouse },
                      { label: 'Finance', Icon: TrendingUp },
                      { label: 'Staff', Icon: UserCheck },
                      { label: 'Suppliers', Icon: Receipt },
                      { label: 'Loyalty', Icon: Menu },
                    ].map(({ label, Icon }, i) => (
                      <div
                        key={label}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-[10px] font-semibold truncate ${
                          i === 0
                            ? 'bg-indigo-500/15 text-indigo-500'
                            : 'text-[rgb(var(--muted))]'
                        }`}
                      >
                        <Icon className="w-3 h-3 shrink-0" aria-hidden />
                        <span className="truncate">{label}</span>
                      </div>
                    ))}
                  </aside>

                  <main className="col-span-12 sm:col-span-9 lg:col-span-10 p-3 sm:p-4 space-y-3 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-start min-w-0">
                        <div className="text-[11px] font-black truncate">
                          Today&apos;s Overview
                        </div>
                        <div className="text-[9px] text-[rgb(var(--muted))] truncate">
                          Synced across all registers
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 text-[9px] font-bold text-emerald-500 bg-emerald-500/10 border border-emerald-500/20 rounded-full px-2.5 py-1 shrink-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                        <span>Live</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { l: 'Revenue', v: '$4,820', d: '+12%' },
                        { l: 'Orders', v: '312', d: '+8%' },
                        { l: 'Food Cost', v: '28%', d: '-4%' },
                      ].map((s) => (
                        <div
                          key={s.l}
                          className="rounded-xl border border-[rgb(var(--line)/0.08)] p-2 sm:p-2.5 text-start min-w-0"
                        >
                          <div className="text-[8px] sm:text-[9px] text-[rgb(var(--muted))] font-bold uppercase truncate">
                            {s.l}
                          </div>
                          <div className="text-xs sm:text-sm font-black mt-0.5 tabular-nums truncate">
                            {s.v}
                          </div>
                          <div className="text-[8px] sm:text-[9px] font-bold text-emerald-500 tabular-nums">
                            {s.d}
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="rounded-xl border border-[rgb(var(--line)/0.08)] p-3">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-[9px] font-bold text-[rgb(var(--muted))] uppercase tracking-wider">
                          Revenue
                        </span>
                        <BarChart3
                          className="w-3.5 h-3.5 text-indigo-500"
                          aria-hidden
                        />
                      </div>
                      <div className="flex items-end gap-1 sm:gap-1.5 h-16">
                        {[40, 65, 50, 80, 60, 95, 72, 88, 55, 70, 92, 78].map(
                          (h, i) => (
                            <div
                              key={i}
                              className="flex-1 rounded-t bg-gradient-to-t from-indigo-600/40 to-violet-500/80"
                              style={{ height: `${h}%` }}
                            />
                          )
                        )}
                      </div>
                    </div>
                  </main>
                </div>
              </div>
            </div>
          </Reveal>

          <Reveal delay={300}>
            <RestaurantsMarquee
              restaurants={restaurantsTicker}
              loading={loadingRestaurants}
            />
          </Reveal>
        </div>
      </section>

      {/* STATS */}
      <section className="border-y border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel)/0.5)]">
        <div className="max-w-6xl mx-auto px-4 py-8 sm:py-10 grid grid-cols-2 md:grid-cols-4 gap-5 sm:gap-8">
          {stats.map((s, i) => (
            <Reveal key={s.label} delay={i * 70}>
              <Counter
                to={s.to}
                suffix={s.suffix}
                decimals={s.decimals}
                label={s.label}
              />
            </Reveal>
          ))}
        </div>
      </section>

      {/* FEATURES */}
      <section id="features" className="py-16 sm:py-24 px-4 sm:px-6 lg:px-8">
        <div className="max-w-7xl mx-auto">
          <Reveal className="text-center max-w-3xl mx-auto mb-12 sm:mb-14">
            <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.25] break-words">
              Everything Your Restaurant Needs
            </h2>
          </Reveal>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {features.map((f, i) => (
              <Reveal key={f.t} delay={i * 60}>
                <div className="group relative h-full bg-[rgb(var(--panel))] p-5 sm:p-6 rounded-2xl sm:rounded-3xl border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 transition-all duration-300 hover:-translate-y-1">
                  <div
                    className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl flex items-center justify-center mb-4 sm:mb-5 ring-1 ${
                      colorMap[f.c]
                    } group-hover:scale-110 transition-transform`}
                  >
                    <f.icon className="w-5 h-5 sm:w-6 sm:h-6" aria-hidden />
                  </div>
                  <h3 className="text-base sm:text-lg font-bold mb-2 pe-5 leading-[1.4] break-words">
                    {f.t}
                  </h3>
                  <p className="text-[rgb(var(--muted))] text-xs sm:text-[13px] leading-[1.65] break-words">
                    {f.d}
                  </p>
                  <ChevronRight
                    className="hidden sm:block absolute top-6 end-6 w-4 h-4 opacity-0 group-hover:opacity-100 rtl:rotate-180 transition-opacity"
                    aria-hidden
                  />
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* PLATFORM (3 APPS IN ONE SYSTEM) */}
      <section
        id="platform"
        className="py-16 sm:py-24 px-4 bg-[rgb(var(--panel)/0.4)] border-y border-[rgb(var(--line)/0.08)]"
      >
        <div className="max-w-7xl mx-auto">
          <Reveal className="text-center max-w-2xl mx-auto mb-12 sm:mb-14">
            <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.25] break-words">
              Three Workspaces, One System
            </h2>
            <p className="text-[rgb(var(--muted))] text-xs sm:text-base mt-3 sm:mt-4 leading-[1.7] break-words">
              Tailored experiences for owners, floor and kitchen staff, and guests.
            </p>
          </Reveal>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
            {[
              {
                Icon: Store,
                title: 'Restaurant Admin',
                items: [
                  'Multi-branch analytics and profit tracking',
                  'Menu, pricing, and inventory control',
                  'Supplier bills and subscription management',
                ],
                grad: 'from-violet-600 to-indigo-500',
              },
              {
                Icon: Users,
                title: 'Staff Operations',
                items: [
                  'Fast order entry and kitchen display sync',
                  'Shift check-ins and permission guardrails',
                  'Table status and bill splitting',
                ],
                grad: 'from-indigo-600 to-sky-500',
              },
              {
                Icon: CalendarCheck,
                title: 'Guest Experience',
                items: [
                  'Instant QR menus and ordering',
                  'Loyalty points and order history',
                  'Seamless checkout and receipts',
                ],
                grad: 'from-amber-500 to-pink-500',
              },
            ].map((card, i) => (
              <Reveal key={card.title} delay={i * 90}>
                <div className="h-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/35 rounded-2xl sm:rounded-3xl p-5 sm:p-7 transition-colors">
                  <div
                    className={`w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-gradient-to-tr ${card.grad} flex items-center justify-center mb-4 sm:mb-5 shadow-lg shadow-indigo-600/15`}
                  >
                    <card.Icon
                      className="w-5 h-5 sm:w-6 sm:h-6 text-white"
                      aria-hidden
                    />
                  </div>
                  <h3 className="text-lg sm:text-xl font-black mb-4 sm:mb-5 leading-[1.35] break-words">
                    {card.title}
                  </h3>
                  <ul className="space-y-3">
                    {card.items.map((it) => (
                      <li
                        key={it}
                        className="flex items-start gap-2.5 text-xs sm:text-sm text-[rgb(var(--muted))] leading-[1.55]"
                      >
                        <CheckCircle2
                          className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5"
                          aria-hidden
                        />
                        <span className="break-words">{it}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="py-16 sm:py-24 px-4">
        <div className="max-w-6xl mx-auto">
          <Reveal className="text-center max-w-2xl mx-auto mb-12 sm:mb-16">
            <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.25] break-words">
              How It Works
            </h2>
            <p className="text-[rgb(var(--muted))] text-xs sm:text-base mt-3 sm:mt-4 leading-[1.7] break-words">
              Go from registration to live service in three simple steps.
            </p>
          </Reveal>

          <div className="relative grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="hidden md:block absolute top-8 start-[16%] end-[16%] h-px bg-gradient-to-r from-transparent via-indigo-500/40 to-transparent" />
            {[
              {
                i: 'Create Your Workspace',
                d: 'Set your restaurant name, country, currency, and timezone.',
                I: UserPlus,
              },
              {
                i: 'Configure Menu & Staff',
                d: 'Add dishes, stock items, and invite your team.',
                I: ChefHat,
              },
              {
                i: 'Scale Operations',
                d: 'Track live revenue, margins, and guest retention.',
                I: TrendingUp,
              },
            ].map((s, idx) => (
              <Reveal
                key={s.i}
                delay={idx * 120}
                className="relative text-center"
              >
                <div className="relative z-10 w-14 h-14 sm:w-16 sm:h-16 mx-auto rounded-2xl bg-[rgb(var(--panel))] border border-indigo-500/30 flex items-center justify-center mb-4 sm:mb-5">
                  <s.I
                    className="w-5 h-5 sm:w-6 sm:h-6 text-indigo-500"
                    aria-hidden
                  />
                  <span className="absolute -top-2 -end-2 w-6 h-6 rounded-full bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center border-2 border-[rgb(var(--bg))]">
                    {idx + 1}
                  </span>
                </div>
                <h3 className="text-sm sm:text-base font-bold mb-1.5 sm:mb-2 leading-[1.4] break-words">
                  {s.i}
                </h3>
                <p className="text-[rgb(var(--muted))] text-xs sm:text-[13px] leading-[1.65] max-w-xs mx-auto break-words">
                  {s.d}
                </p>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* COMPARISON */}
      <section className="py-16 sm:py-24 px-4 bg-[rgb(var(--panel)/0.3)] border-y border-[rgb(var(--line)/0.08)]">
        <div className="max-w-5xl mx-auto">
          <Reveal className="min-w-0">
            <h2 className="text-xl sm:text-3xl font-black tracking-tight mb-5 sm:mb-6 leading-[1.3] break-words text-center">
              Why AIOR vs Fragmented Tools
            </h2>
            <div className="overflow-x-auto rounded-2xl border border-[rgb(var(--line)/0.1)] bg-[rgb(var(--panel))]">
              <table className="w-full min-w-[300px] border-collapse">
                <thead>
                  <tr className="text-[10px] sm:text-[11px] font-black uppercase tracking-wide bg-[rgb(var(--panel-2))]">
                    <th className="p-3.5 sm:p-4 text-start text-[rgb(var(--muted))] leading-[1.35]">
                      Capability
                    </th>
                    <th className="p-3.5 sm:p-4 text-center text-indigo-500 leading-[1.35] w-24 sm:w-36">
                      AIOR
                    </th>
                    <th className="p-3.5 sm:p-4 text-center text-[rgb(var(--muted))] leading-[1.35] w-24 sm:w-36">
                      Legacy Tools
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {[
                    'Unified POS, stock, and accounting in one database',
                    'Real-time recipe-level inventory deductions',
                    'Role-based staff and kitchen workspaces',
                    'Instant QR menus and client loyalty profiles',
                    'Multi-currency and timezone support',
                  ].map((label) => (
                    <tr
                      key={label}
                      className="text-xs sm:text-sm border-t border-[rgb(var(--line)/0.08)]"
                    >
                      <td className="p-3.5 sm:p-4 text-[rgb(var(--muted))] font-medium leading-[1.45] break-words">
                        {label}
                      </td>
                      <td className="p-3.5 sm:p-4 text-center">
                        <CheckCircle2
                          className="w-4 h-4 sm:w-5 sm:h-5 text-emerald-500 inline-block shrink-0"
                          aria-hidden
                        />
                      </td>
                      <td className="p-3.5 sm:p-4 text-center">
                        <X
                          className="w-4 h-4 sm:w-5 sm:h-5 text-rose-500/70 inline-block shrink-0"
                          aria-hidden
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>
        </div>
      </section>

      {/* PRICING */}
      <section
        id="pricing"
        className="py-16 sm:py-24 px-4 border-y border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel)/0.4)]"
      >
        <Reveal className="max-w-7xl mx-auto text-center mb-12 sm:mb-14">
          <h2 className="text-2xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-[1.25] break-words">
            Simple, Transparent Pricing
          </h2>
          <p className="text-[rgb(var(--muted))] text-xs sm:text-sm mt-3 sm:mt-4 max-w-xl mx-auto leading-[1.7] break-words">
            Start with the complete restaurant operating system and customize add-ons as you grow.
          </p>
        </Reveal>

        <Reveal delay={100} className="max-w-md mx-auto space-y-5">
          <div className="relative bg-[rgb(var(--panel))] p-6 sm:p-8 rounded-2xl sm:rounded-3xl border-2 border-indigo-500/40 shadow-2xl overflow-hidden">
            <div className="absolute top-0 end-0 bg-indigo-500 text-white text-[10px] font-black px-3.5 py-1.5 rounded-es-2xl inline-flex items-center gap-1">
              <Tag className="w-3 h-3 shrink-0" aria-hidden />
              <span>Most Popular</span>
            </div>

            <h3 className="text-lg sm:text-xl font-black relative leading-[1.35] break-words pe-24">
              All-in-One Restaurant Plan
            </h3>

            <div className="my-5 sm:my-6 relative">
              <span className="text-3xl sm:text-5xl font-black text-indigo-500 leading-[1.2] tabular-nums">
                $49
              </span>
              <span className="text-[rgb(var(--muted))] text-xs font-bold block mt-1.5 leading-[1.5]">
                per month
              </span>
            </div>

            <p className="text-xs sm:text-[13px] text-[rgb(var(--muted))] mb-6 leading-[1.65] relative break-words">
              Full access to admin dashboard, staff terminals, inventory, suppliers, and guest ordering.
            </p>

            <ul className="space-y-3 text-xs sm:text-[13px] mb-7 border-t border-[rgb(var(--line)/0.1)] pt-5 relative">
              {[
                'Unlimited POS orders & QR menus',
                'Real-time inventory & supplier invoices',
                'Staff accounts & shift permissions',
                'Financial reports & margin insights',
                '24/7 priority support',
              ].map((item) => (
                <li
                  key={item}
                  className="flex items-start gap-2.5 leading-[1.5]"
                >
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5"
                    aria-hidden
                  />
                  <span className="break-words">{item}</span>
                </li>
              ))}
            </ul>

            <button
              type="button"
              onClick={() => setMode('signup')}
              className="relative w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 active:scale-95 text-white font-black py-3.5 sm:py-4 rounded-xl text-sm shadow-xl transition cursor-pointer leading-[1.3]"
            >
              Select Plan
            </button>
          </div>

          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <h4 className="text-sm font-black text-[rgb(var(--fg))]">
                Need a custom setup or multi-branch onboarding?
              </h4>
              <p className="text-xs text-[rgb(var(--muted))] leading-[1.6]">
                Message our team directly on WhatsApp to activate custom services.
              </p>
              <div className="text-xs font-extrabold text-emerald-400 tabular-nums pt-0.5">
                +{ownerWhatsappDigits || ownerWhatsapp}
              </div>
            </div>

            <a
              href={ownerWhatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition shadow-lg shadow-emerald-600/20"
            >
              <MessageCircle className="w-4 h-4 shrink-0" aria-hidden />
              <span>Chat on WhatsApp</span>
            </a>
          </div>
        </Reveal>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-16 sm:py-24 px-4">
        <div className="max-w-3xl mx-auto">
          <Reveal className="text-center mb-10 sm:mb-12">
            <h2 className="text-2xl sm:text-4xl font-black tracking-tight leading-[1.25] break-words">
              Frequently Asked Questions
            </h2>
          </Reveal>

          <div className="space-y-3">
            {[
              {
                q: 'Can I manage multiple restaurants from one account?',
                a: 'Yes. You can switch between restaurants and monitor performance across branches.',
              },
              {
                q: 'Do staff members need separate logins?',
                a: 'Yes. Each staff workspace has scoped access so team members only see what they need.',
              },
              {
                q: 'How does inventory deduction work?',
                a: 'Orders automatically update ingredient balances based on your configured recipes and supplier deliveries.',
              },
              {
                q: 'Can guests browse menus without installing an app?',
                a: 'Yes. Guests can scan a QR code or open your restaurant link directly in their browser.',
              },
              {
                q: 'Can I change my currency and timezone later?',
                a: 'Yes. Your regional settings can be updated from your restaurant configuration.',
              },
            ].map((item, i) => (
              <Reveal key={item.q} delay={i * 60}>
                <FAQItem q={item.q} a={item.a} />
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel)/0.5)] px-4 pt-12 sm:pt-14 pb-24 sm:pb-10">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-8 mb-10 sm:mb-12">
            <div className="sm:col-span-2">
              <div className="flex items-center gap-3 mb-4">
                <img
                  src="/images/aior-logo.png"
                  alt="AIOR Operation System"
                  className="w-10 h-10 rounded-2xl object-contain bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-0.5 shrink-0"
                />
                <span className="font-black text-sm sm:text-base leading-[1.25] notranslate" translate="no">
                  AIOR Operation System
                </span>
              </div>
              <p className="text-xs text-[rgb(var(--muted))] leading-[1.65] max-w-xs break-words">
                Cloud-native restaurant management built for speed, accuracy, and growth.
              </p>
            </div>

            {[
              ['Product', ['POS', 'Inventory', 'Finance', 'Loyalty']],
              ['Company', ['About', 'Careers', 'Blog', 'Contact']],
              ['Legal', ['Privacy', 'Terms', 'Security', 'SLA']],
            ].map(([title, items]) => (
              <div key={title as string}>
                <h4 className="text-xs font-black uppercase tracking-wider mb-3.5 sm:mb-4 leading-[1.4]">
                  {title as string}
                </h4>
                <ul className="space-y-2.5">
                  {(items as string[]).map((it) => (
                    <li key={it}>
                      <a
                        href="#"
                        className="text-xs text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition-colors"
                      >
                        {it}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="pt-7 border-t border-[rgb(var(--line)/0.08)] text-center sm:text-start">
            <p className="text-[11px] text-[rgb(var(--muted))] leading-[1.5]">
              © 2026 AIOR Operation System. All rights reserved.
            </p>
          </div>
        </div>
      </footer>

      {/* Sticky Mobile CTA */}
      <div className="sm:hidden fixed bottom-0 inset-x-0 z-40 p-3 bg-[rgb(var(--bg)/0.94)] backdrop-blur-xl border-t border-[rgb(var(--line)/0.1)]">
        <button
          type="button"
          onClick={() => setMode('signup')}
          className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-black py-3 rounded-xl text-sm cursor-pointer leading-[1.3] shadow-lg shadow-indigo-600/25"
        >
          Get Started
        </button>
      </div>

      {/* Back to Top */}
      {showBackTop && (
        <button
          type="button"
          aria-label="Back to top"
          title="Back to top"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="fixed bottom-20 sm:bottom-8 end-3.5 sm:end-8 z-40 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white shadow-xl shadow-indigo-600/30 flex items-center justify-center active:scale-95 transition cursor-pointer"
        >
          <ArrowUp className="w-4 h-4 sm:w-5 sm:h-5" aria-hidden />
        </button>
      )}

      <CookieBanner mounted={mounted} />
      <AuthModal
        mode={mode}
        setMode={setMode}
        lang={language}
        setLang={changeLanguage}
        onRestaurantSynced={fetchRestaurantsTicker}
      />
    </div>
  );
}