'use client';

import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  type FormEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Tag,
  Calendar,
  Store,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Moon,
  Sun,
  Search,
  X,
  StopCircle,
  Image as ImageIcon,
  Layers,
  Lock,
  CreditCard,
  AlertTriangle,
  ImagePlus,
  LogOut,
  ShieldCheck,
} from 'lucide-react';

/* ============================================================
   TYPES & CONSTANTS
   ============================================================ */
export type AppLanguage = 'en' | 'fr' | 'es' | 'ru' | 'ar';
export type SubscriptionDbStatus = 'paid' | 'unpaid' | 'suspended';
export type SubscriptionPhase = 'active' | 'grace' | 'locked';

type PromotionScope = 'full_menu' | 'selected_items';
type AudienceType = 'everyone' | 'new_customers' | 'returning_customers';
type ScheduleMode = 'full_day_full_week' | 'custom';
type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

const SUPPORTED_LANGS: readonly AppLanguage[] = ['en', 'fr', 'es', 'ru', 'ar'];
const DEFAULT_LANGUAGE: AppLanguage = 'en';
const GOOGTRANS_COOKIE = 'googtrans';
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const ALL_DAYS: { key: DayKey; label: string }[] = [
  { key: 'mon', label: 'Monday' },
  { key: 'tue', label: 'Tuesday' },
  { key: 'wed', label: 'Wednesday' },
  { key: 'thu', label: 'Thursday' },
  { key: 'fri', label: 'Friday' },
  { key: 'sat', label: 'Saturday' },
  { key: 'sun', label: 'Sunday' },
];

export interface RestaurantSubscriptionInput {
  timezone?: string | null;
  subscription_status?: string | null;
  subscription_expires_at?: string | null;
  grace_period_started_at?: string | null;
  payment_proof_url?: string | null;
}

export interface SubscriptionEvaluation {
  phase: SubscriptionPhase;
  isActive: boolean;
  isInGrace: boolean;
  isLocked: boolean;
  status: SubscriptionDbStatus;
  currentDayKey: string | null;
  expiresDayKey: string | null;
  graceDayKey: string | null;
  daysRemaining: number | null;
  expiresLabel: string | null;
  graceLabel: string | null;
  hasProof: boolean;
}

interface RestaurantRow extends RestaurantSubscriptionInput {
  id: string;
  owner_id: string;
  name: string;
  logo_url: string | null;
  currency_code: string;
  preferred_language: AppLanguage | null;
}

interface CategoryRow {
  id: string;
  category_key: string;
  title_i18n: Record<string, string> | null;
  sort_order: number;
  is_active: boolean;
}

interface MenuItemRow {
  id: string;
  category_id: string | null;
  category_key: string;
  price: number;
  is_available: boolean;
  translations: Record<string, { name?: string; description?: string }> | null;
}

interface PromotionRow {
  id: string;
  restaurant_id: string;
  scope: PromotionScope;
  title: string;
  discount_percent: number;
  target_audience: AudienceType;
  starts_at: string;
  ends_at: string | null;
  schedule_mode: ScheduleMode;
  active_days: DayKey[] | null;
  is_active: boolean;
  item_ids?: string[];
}

const SUBSCRIPTION_TEXT = {
  lockedPageInPrefix: 'locked page in',
  lockedPageInSuffix: 'days',
  graceTitle: 'Your Subscription Has Expired',
  graceSubtitle:
    'Your subscription expired on {expiresDate}. You can continue working until {graceDate} (grace period end).',
  graceExpiresLabel: 'Subscription expired at',
  graceEndsLabel: 'Grace period ends at',
  graceDaysLeftLabel: 'Days remaining',
  graceWarningNote:
    'Important: If the grace period passes without renewal, customers will no longer see your restaurant and your account will be frozen.',
  continueBtn: 'Continue',
  goToPaymentBtn: 'Go to Payment',
  lockedTitle: 'Account & Modules Locked',
  lockedSubtitle:
    'You have passed the allowed renewal date and exceeded the grace period. All modules and workspace controls are locked except Payment and Logout.',
  lockedReasonLabel: 'Status',
  lockedGraceDateLabel: 'Grace period ended on',
  lockedProofStepTitle: 'How to unlock your modules',
  lockedProofStepBody:
    'Once you complete payment, attach your payment screenshot on the Payment page. Our team will review and verify it, then unlock all modules for your restaurant.',
  proofUploadedBadge: 'Payment proof attached',
  openPaymentPageBtn: 'Payment Page',
  logout: 'Logout',
  loggingOut: 'Logging out...',
  close: 'Close',
} as const;

/* ============================================================
   LANGUAGE & COOKIE BRIDGE (ENGLISH BASE + DB PREFERENCE)
   ============================================================ */
function parseLangCode(val: unknown): AppLanguage | null {
  if (typeof val !== 'string') return null;
  const normalized = val.trim().toLowerCase().slice(0, 2);
  return SUPPORTED_LANGS.includes(normalized as AppLanguage)
    ? (normalized as AppLanguage)
    : null;
}

function getLanguageDirection(lang: AppLanguage): 'ltr' | 'rtl' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

function readGoogTransLang(): AppLanguage | null {
  if (typeof document === 'undefined') return null;
  try {
    const match = document.cookie
      .split('; ')
      .find((row) => row.startsWith(`${GOOGTRANS_COOKIE}=`));
    if (!match) return null;
    const raw = decodeURIComponent(match.split('=').slice(1).join('='));
    const parts = raw.split('/').filter(Boolean);
    return parseLangCode(parts[parts.length - 1]);
  } catch {
    return null;
  }
}

function syncGoogleTranslateCookie(lang: AppLanguage): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  try {
    const host = window.location.hostname;
    const isDomainHost = Boolean(
      host && host !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(host)
    );

    if (lang === DEFAULT_LANGUAGE) {
      document.cookie = `${GOOGTRANS_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
      if (isDomainHost) {
        document.cookie = `${GOOGTRANS_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; domain=.${host}; path=/`;
      }
      return;
    }

    const cookieVal = `/${DEFAULT_LANGUAGE}/${lang}`;
    const maxAge = 60 * 60 * 24 * 365;
    document.cookie = `${GOOGTRANS_COOKIE}=${cookieVal}; max-age=${maxAge}; path=/; SameSite=Lax`;
    if (isDomainHost) {
      document.cookie = `${GOOGTRANS_COOKIE}=${cookieVal}; max-age=${maxAge}; domain=.${host}; path=/; SameSite=Lax`;
    }

    const selectEl = document.querySelector<HTMLSelectElement>('.goog-te-combo');
    if (selectEl && selectEl.value !== lang) {
      selectEl.value = lang;
      selectEl.dispatchEvent(new Event('change'));
    }
  } catch {
    // ignore cookie errors
  }
}

function applyDocumentLanguage(lang: AppLanguage): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
  document.documentElement.dir = getLanguageDirection(lang);
  syncGoogleTranslateCookie(lang);
}

/* ============================================================
   MERGED SUBSCRIPTION HELPERS
   ============================================================ */
function normalizeSubscriptionStatus(val: unknown): SubscriptionDbStatus {
  if (val === 'paid' || val === 'unpaid' || val === 'suspended') {
    return val;
  }
  return 'paid';
}

function getSafeTimezone(timeZone?: string | null): string {
  const clean = typeof timeZone === 'string' ? timeZone.trim() : '';
  return clean || 'Africa/Casablanca';
}

function getCalendarDayKeyInTimezone(
  isoOrDate: string | Date | null | undefined,
  timeZone?: string | null
): string | null {
  if (!isoOrDate) return null;
  const raw = typeof isoOrDate === 'string' ? isoOrDate.trim() : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;

  const date = typeof isoOrDate === 'string' ? new Date(raw) : isoOrDate;
  if (Number.isNaN(date.getTime())) return null;

  const safeTz = getSafeTimezone(timeZone);
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);

    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // fallback to UTC
  }
  return date.toISOString().slice(0, 10);
}

function dayKeyToUtcMs(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function formatSubscriptionDateLabel(
  iso: string | null | undefined,
  timeZone?: string | null
): string | null {
  const dayKey = getCalendarDayKeyInTimezone(iso, timeZone);
  if (!dayKey) return null;
  const parsed = new Date(`${dayKey}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return dayKey;
  try {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    return dayKey;
  }
}

function evaluateSubscription(
  restaurant: RestaurantSubscriptionInput | null | undefined,
  options?: {
    now?: Date | string | number;
    lockOnSuspended?: boolean;
  }
): SubscriptionEvaluation {
  const tz = getSafeTimezone(restaurant?.timezone);
  const status = normalizeSubscriptionStatus(restaurant?.subscription_status);

  const nowInput = options?.now ?? new Date();
  const nowDate = nowInput instanceof Date ? nowInput : new Date(nowInput);

  const currentDayKey = getCalendarDayKeyInTimezone(nowDate, tz);
  const expiresDayKey = getCalendarDayKeyInTimezone(
    restaurant?.subscription_expires_at,
    tz
  );
  const graceDayKey = getCalendarDayKeyInTimezone(
    restaurant?.grace_period_started_at,
    tz
  );

  const isLockedByGraceDate = Boolean(
    currentDayKey && graceDayKey && currentDayKey >= graceDayKey
  );
  const isLockedByStatus = Boolean(
    options?.lockOnSuspended && status === 'suspended'
  );
  const isLocked = isLockedByGraceDate || isLockedByStatus;

  const isInGrace =
    !isLocked &&
    Boolean(currentDayKey && expiresDayKey && currentDayKey >= expiresDayKey);

  const phase: SubscriptionPhase = isLocked
    ? 'locked'
    : isInGrace
    ? 'grace'
    : 'active';

  const daysRemaining =
    currentDayKey && graceDayKey
      ? Math.max(
          0,
          Math.round(
            (dayKeyToUtcMs(graceDayKey) - dayKeyToUtcMs(currentDayKey)) /
              MS_PER_DAY
          )
        )
      : null;

  return {
    phase,
    isActive: phase === 'active',
    isInGrace,
    isLocked,
    status,
    currentDayKey,
    expiresDayKey,
    graceDayKey,
    daysRemaining,
    expiresLabel: formatSubscriptionDateLabel(
      restaurant?.subscription_expires_at,
      tz
    ),
    graceLabel: formatSubscriptionDateLabel(
      restaurant?.grace_period_started_at,
      tz
    ),
    hasProof: Boolean(
      restaurant?.payment_proof_url && restaurant.payment_proof_url.trim()
    ),
  };
}

function SubscriptionGraceModal({
  open,
  evaluation,
  paymentHref,
  onClose,
  dir = 'ltr',
}: {
  open: boolean;
  evaluation: SubscriptionEvaluation;
  paymentHref: string;
  onClose: () => void;
  dir?: 'ltr' | 'rtl';
}) {
  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [open, onClose]);

  if (!open || !evaluation.isInGrace) return null;

  const subtitle = SUBSCRIPTION_TEXT.graceSubtitle
    .replace('{expiresDate}', evaluation.expiresLabel || '—')
    .replace('{graceDate}', evaluation.graceLabel || '—');

  return (
    <div
      role="dialog"
      aria-modal="true"
      dir={dir}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-3xl border border-amber-400/35 bg-[#0d1019] p-5 sm:p-6 shadow-2xl space-y-4 text-[#f4f6fa]"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5 text-amber-300" aria-hidden />
            </div>
            <h2 className="text-base font-black text-amber-300">
              {SUBSCRIPTION_TEXT.graceTitle}
            </h2>
          </div>
          <button
            type="button"
            aria-label={SUBSCRIPTION_TEXT.close}
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>

        <p className="text-xs sm:text-sm text-[#98a1b2] leading-relaxed">
          {subtitle}
        </p>

        <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5 space-y-2 text-xs">
          {evaluation.expiresLabel && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#98a1b2] font-bold">
                {SUBSCRIPTION_TEXT.graceExpiresLabel}
              </span>
              <span className="font-black tabular-nums notranslate" translate="no">
                {evaluation.expiresLabel}
              </span>
            </div>
          )}
          {evaluation.graceLabel && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-300 font-bold">
                {SUBSCRIPTION_TEXT.graceEndsLabel}
              </span>
              <span className="font-black text-amber-300 tabular-nums notranslate" translate="no">
                {evaluation.graceLabel}
              </span>
            </div>
          )}
          {evaluation.daysRemaining !== null && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[#98a1b2] font-bold">
                {SUBSCRIPTION_TEXT.graceDaysLeftLabel}
              </span>
              <span className="font-black tabular-nums">
                {evaluation.daysRemaining} {SUBSCRIPTION_TEXT.lockedPageInSuffix}
              </span>
            </div>
          )}
        </div>

        <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-3 text-xs text-rose-300 leading-relaxed font-semibold">
          {SUBSCRIPTION_TEXT.graceWarningNote}
        </div>

        <div className="flex flex-col sm:flex-row gap-2 pt-1">
          <Link
            href={paymentHref}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3 px-4 text-xs sm:text-sm transition"
          >
            <CreditCard className="w-4 h-4 shrink-0" aria-hidden />
            <span>{SUBSCRIPTION_TEXT.goToPaymentBtn}</span>
          </Link>
          <button
            type="button"
            onClick={onClose}
            className="rounded-2xl bg-white/10 hover:bg-white/15 font-bold py-3 px-4 text-xs sm:text-sm transition cursor-pointer"
          >
            {SUBSCRIPTION_TEXT.continueBtn}
          </button>
        </div>
      </div>
    </div>
  );
}

function SubscriptionLockedScreen({
  evaluation,
  paymentHref,
  onLogout,
  loggingOut = false,
  dir = 'ltr',
}: {
  evaluation: SubscriptionEvaluation;
  paymentHref: string;
  onLogout: () => void;
  loggingOut?: boolean;
  dir?: 'ltr' | 'rtl';
}) {
  return (
    <main
      dir={dir}
      className="mx-auto w-full max-w-2xl px-4 py-12 sm:py-16 text-[#f4f6fa]"
    >
      <section
        role="alert"
        className="rounded-3xl border border-rose-500/35 bg-[#0d1019] p-6 sm:p-8 shadow-2xl space-y-6"
      >
        <div className="flex items-start gap-4">
          <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
            <Lock className="w-6 h-6 text-rose-400" aria-hidden />
          </div>
          <div className="space-y-1.5 min-w-0">
            <h1 className="text-lg sm:text-2xl font-black text-rose-400">
              {SUBSCRIPTION_TEXT.lockedTitle}
            </h1>
            <p className="text-xs sm:text-sm text-[#98a1b2] leading-relaxed">
              {SUBSCRIPTION_TEXT.lockedSubtitle}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5">
            <span className="block text-[#98a1b2] font-bold mb-1">
              {SUBSCRIPTION_TEXT.lockedReasonLabel}
            </span>
            <span className="font-black text-rose-400 uppercase notranslate" translate="no">
              {evaluation.status}
            </span>
          </div>
          <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5">
            <span className="block text-[#98a1b2] font-bold mb-1">
              {SUBSCRIPTION_TEXT.lockedGraceDateLabel}
            </span>
            <span className="font-black tabular-nums flex items-center gap-1.5 notranslate" translate="no">
              <Calendar className="w-3.5 h-3.5 text-rose-400" aria-hidden />
              {evaluation.graceLabel || '—'}
            </span>
          </div>
        </div>

        <div className="rounded-2xl bg-indigo-500/10 border border-indigo-500/25 p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-indigo-300">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden />
              <span>{SUBSCRIPTION_TEXT.lockedProofStepTitle}</span>
            </div>
            {evaluation.hasProof && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold">
                <ImagePlus className="w-3.5 h-3.5" aria-hidden />
                {SUBSCRIPTION_TEXT.proofUploadedBadge}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-[#98a1b2] leading-relaxed">
            {SUBSCRIPTION_TEXT.lockedProofStepBody}
          </p>
        </div>

        <div className="pt-1 flex flex-col sm:flex-row gap-3">
          <Link
            href={paymentHref}
            className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3.5 px-5 text-sm shadow-lg shadow-indigo-600/30 transition"
          >
            <CreditCard className="w-4 h-4 shrink-0" aria-hidden />
            <span>{SUBSCRIPTION_TEXT.openPaymentPageBtn}</span>
          </Link>

          <button
            type="button"
            onClick={onLogout}
            disabled={loggingOut}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-400 hover:bg-rose-500/20 font-black py-3.5 px-5 text-sm transition cursor-pointer disabled:opacity-60"
          >
            {loggingOut ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
            ) : (
              <LogOut className="w-4 h-4" aria-hidden />
            )}
            <span>
              {loggingOut
                ? SUBSCRIPTION_TEXT.loggingOut
                : SUBSCRIPTION_TEXT.logout}
            </span>
          </button>
        </div>
      </section>
    </main>
  );
}

/* ============================================================
   SUPABASE CLIENT
   ============================================================ */
type GlobalWithSupabase = typeof globalThis & {
  __allinone_supabase_default__?: SupabaseClient;
};

function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const g = globalThis as GlobalWithSupabase;
  if (g.__allinone_supabase_default__) return g.__allinone_supabase_default__;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;

  const client = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  g.__allinone_supabase_default__ = client;
  return client;
}

function formatDateDMY(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCategoryTitle(cat: CategoryRow, preferredLang: AppLanguage): string {
  const t = cat.title_i18n ?? {};
  const order: AppLanguage[] = [preferredLang, 'en', 'ar', 'fr', 'es', 'ru'];
  for (const code of order) {
    const val = t[code]?.trim();
    if (val) return val;
  }
  return cat.category_key || 'Category';
}

function getItemName(item: MenuItemRow, preferredLang: AppLanguage): string {
  const tr = item.translations ?? {};
  const order: AppLanguage[] = [preferredLang, 'en', 'ar', 'fr', 'es', 'ru'];
  for (const code of order) {
    const val = tr[code]?.name?.trim();
    if (val) return val;
  }
  return 'Untitled item';
}

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition';

export default function OffersAndDiscountsPage() {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const router = useRouter();

  const restaurantId = useMemo(() => {
    if (typeof params?.id === 'string' && params.id.trim()) {
      return params.id.trim();
    }
    const match = pathname?.match(/\/admin\/([^/]+)\/offers/);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, pathname]);

  const paymentHref = useMemo(
    () =>
      restaurantId
        ? `/admin/${encodeURIComponent(restaurantId)}/payment`
        : '/admin',
    [restaurantId]
  );

  const [activeLang, setActiveLang] = useState<AppLanguage>(DEFAULT_LANGUAGE);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [todayIso, setTodayIso] = useState<string>('2026-12-24');
  const [graceModalOpen, setGraceModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemRow[]>([]);
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Full menu promotion state
  const [fullDiscount, setFullDiscount] = useState('15');
  const [fullStartDate, setFullStartDate] = useState('2026-12-24');
  const [fullEndDate, setFullEndDate] = useState('');
  const [fullScheduleMode, setFullScheduleMode] =
    useState<ScheduleMode>('full_day_full_week');
  const [fullCustomDays, setFullCustomDays] = useState<DayKey[]>([
    'mon',
    'tue',
    'wed',
    'thu',
    'fri',
  ]);

  // Selected items / categories promotion state
  const [itemDiscount, setItemDiscount] = useState('20');
  const [itemStartDate, setItemStartDate] = useState('2026-12-24');
  const [itemEndDate, setItemEndDate] = useState('');
  const [itemScheduleMode, setItemScheduleMode] =
    useState<ScheduleMode>('full_day_full_week');
  const [itemCustomDays, setItemCustomDays] = useState<DayKey[]>([
    'mon',
    'tue',
    'wed',
    'thu',
    'fri',
  ]);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [itemSearch, setItemSearch] = useState('');

  // Custom days modal state
  const [daysModalTarget, setDaysModalTarget] = useState<
    null | 'full_menu' | 'selected_items'
  >(null);
  const [draftDays, setDraftDays] = useState<DayKey[]>([]);

  // Bulk stop/delete selection
  const [selectedPromoIds, setSelectedPromoIds] = useState<string[]>([]);

  const dir = getLanguageDirection(activeLang);

  const subEval = useMemo(
    () => evaluateSubscription(restaurant, { lockOnSuspended: true }),
    [restaurant]
  );
  const subscriptionLocked = subEval.isLocked;

  useEffect(() => {
    const localToday = getLocalTodayIso();
    setTodayIso(localToday);
    setFullStartDate(localToday);
    setItemStartDate(localToday);

    try {
      const saved =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      setTheme(saved);
      document.documentElement.classList.toggle('dark', saved === 'dark');
    } catch {
      setTheme('dark');
    }

    const cookieLang = readGoogTransLang();
    if (cookieLang) {
      setActiveLang(cookieLang);
      applyDocumentLanguage(cookieLang);
    }
  }, []);

  useEffect(() => {
    if (!daysModalTarget) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDaysModalTarget(null);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [daysModalTarget]);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('theme', next);
      } catch {
        // ignore
      }
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  };

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  }, []);

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    try {
      const supabase = getSupabaseClient();
      if (supabase) {
        await supabase.auth.signOut();
      }
      router.push('/');
    } finally {
      setLoggingOut(false);
    }
  }, [router]);

  const loadData = useCallback(async () => {
    if (!restaurantId) {
      setLoading(false);
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase is not configured.');
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [restoRes, catsRes, itemsRes, promosRes, promoItemsRes] =
        await Promise.all([
          supabase
            .from('restaurants')
            .select(
              'id, owner_id, name, logo_url, currency_code, timezone, preferred_language, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url'
            )
            .eq('id', restaurantId)
            .maybeSingle(),
          supabase
            .from('menu_categories')
            .select('id, category_key, title_i18n, sort_order, is_active')
            .eq('restaurant_id', restaurantId)
            .order('sort_order', { ascending: true }),
          supabase
            .from('menu_items')
            .select(
              'id, category_id, category_key, price, is_available, translations'
            )
            .eq('restaurant_id', restaurantId)
            .order('sort_order', { ascending: true }),
          supabase
            .from('restaurant_promotions')
            .select('*')
            .eq('restaurant_id', restaurantId)
            .order('created_at', { ascending: false }),
          supabase
            .from('restaurant_promotion_items')
            .select('promotion_id, menu_item_id'),
        ]);

      if (restoRes.error) throw restoRes.error;
      if (catsRes.error) throw catsRes.error;
      if (itemsRes.error) throw itemsRes.error;
      if (promosRes.error) throw promosRes.error;

      const resto = (restoRes.data as RestaurantRow | null) ?? null;
      setRestaurant(resto);

      const dbLang = parseLangCode(resto?.preferred_language);
      const cookieLang = readGoogTransLang();
      const resolvedLang: AppLanguage = dbLang ?? cookieLang ?? DEFAULT_LANGUAGE;
      setActiveLang(resolvedLang);
      applyDocumentLanguage(resolvedLang);

      const evalNow = evaluateSubscription(resto, { lockOnSuspended: true });
      setGraceModalOpen(evalNow.isInGrace);

      setCategories((catsRes.data ?? []) as CategoryRow[]);
      setMenuItems((itemsRes.data ?? []) as MenuItemRow[]);

      const mapByPromo = new Map<string, string[]>();
      (
        promoItemsRes.data ?? []
      ).forEach((row: { promotion_id: string; menu_item_id: string }) => {
        const list = mapByPromo.get(row.promotion_id) ?? [];
        list.push(row.menu_item_id);
        mapByPromo.set(row.promotion_id, list);
      });

      const parsedPromos = ((promosRes.data ?? []) as PromotionRow[]).map(
        (p) => ({
          ...p,
          item_ids: mapByPromo.get(p.id) ?? [],
        })
      );
      setPromotions(parsedPromos);
      setSelectedPromoIds((prev) =>
        prev.filter((id) => parsedPromos.some((p) => p.id === id))
      );
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to load offers.'
      );
    } finally {
      setLoading(false);
    }
  }, [restaurantId, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openDaysModal = (target: 'full_menu' | 'selected_items') => {
    if (subscriptionLocked) return;
    setDaysModalTarget(target);
    setDraftDays(
      target === 'full_menu' ? [...fullCustomDays] : [...itemCustomDays]
    );
  };

  const handleScheduleSelectChange = (
    target: 'full_menu' | 'selected_items',
    nextMode: ScheduleMode
  ) => {
    if (subscriptionLocked) return;
    if (target === 'full_menu') {
      setFullScheduleMode(nextMode);
      if (nextMode === 'custom') openDaysModal('full_menu');
    } else {
      setItemScheduleMode(nextMode);
      if (nextMode === 'custom') openDaysModal('selected_items');
    }
  };

  const toggleDraftDay = (day: DayKey) => {
    setDraftDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const confirmCustomDays = () => {
    const chosen: DayKey[] =
      draftDays.length > 0 ? draftDays : ['mon', 'tue', 'wed', 'thu', 'fri'];
    if (daysModalTarget === 'full_menu') {
      setFullCustomDays(chosen);
      setFullScheduleMode('custom');
    } else if (daysModalTarget === 'selected_items') {
      setItemCustomDays(chosen);
      setItemScheduleMode('custom');
    }
    setDaysModalTarget(null);
  };

  const groupedCategories = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    const groups: {
      id: string;
      title: string;
      items: MenuItemRow[];
    }[] = [];

    for (const cat of categories) {
      const catItems = menuItems.filter((item) => {
        const belongs =
          item.category_id === cat.id ||
          (!item.category_id && item.category_key === cat.category_key);
        if (!belongs) return false;
        if (!q) return true;
        return (
          getItemName(item, activeLang).toLowerCase().includes(q) ||
          getCategoryTitle(cat, activeLang).toLowerCase().includes(q)
        );
      });
      if (catItems.length > 0 || !q) {
        groups.push({
          id: cat.id,
          title: getCategoryTitle(cat, activeLang),
          items: catItems,
        });
      }
    }

    const uncategorized = menuItems.filter((item) => {
      const matchesAnyCat = categories.some(
        (cat) =>
          item.category_id === cat.id ||
          (!item.category_id && item.category_key === cat.category_key)
      );
      if (matchesAnyCat) return false;
      if (!q) return true;
      return getItemName(item, activeLang).toLowerCase().includes(q);
    });

    if (uncategorized.length > 0) {
      groups.push({
        id: '__uncategorized__',
        title: 'Uncategorized',
        items: uncategorized,
      });
    }

    return groups;
  }, [categories, menuItems, itemSearch, activeLang]);

  const toggleItemSelection = (id: string) => {
    if (subscriptionLocked) return;
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleCategorySelection = (groupItems: MenuItemRow[]) => {
    if (subscriptionLocked) return;
    const ids = groupItems.map((i) => i.id);
    if (ids.length === 0) return;
    const allSelected = ids.every((id) => selectedItemIds.includes(id));
    setSelectedItemIds((prev) =>
      allSelected
        ? prev.filter((id) => !ids.includes(id))
        : Array.from(new Set([...prev, ...ids]))
    );
  };

  const handleCreateFullMenuPromo = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || subscriptionLocked || !restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const pct = Number(fullDiscount);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      notify('error', 'Discount must be between 1% and 100%.');
      return;
    }

    if (fullEndDate && fullStartDate && fullEndDate < fullStartDate) {
      notify('error', 'End date must be on or after start date.');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('restaurant_promotions').insert({
        restaurant_id: restaurantId,
        scope: 'full_menu',
        title: `Full menu ${pct}% off`,
        discount_percent: pct,
        target_audience: 'everyone',
        starts_at: fullStartDate || todayIso,
        ends_at: fullEndDate || null,
        schedule_mode: fullScheduleMode,
        active_days:
          fullScheduleMode === 'custom'
            ? fullCustomDays
            : ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
        is_active: true,
      });
      if (error) throw error;
      notify('success', 'Full menu promotion created.');
      await loadData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to create promotion.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSelectedItemsPromo = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || subscriptionLocked || !restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (selectedItemIds.length === 0) {
      notify('error', 'You need to select at least one menu item.');
      return;
    }

    const pct = Number(itemDiscount);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      notify('error', 'Discount must be between 1% and 100%.');
      return;
    }

    if (itemEndDate && itemStartDate && itemEndDate < itemStartDate) {
      notify('error', 'End date must be on or after start date.');
      return;
    }

    setSaving(true);
    try {
      const { data: created, error } = await supabase
        .from('restaurant_promotions')
        .insert({
          restaurant_id: restaurantId,
          scope: 'selected_items',
          title: `Selected items ${pct}% off`,
          discount_percent: pct,
          target_audience: 'everyone',
          starts_at: itemStartDate || todayIso,
          ends_at: itemEndDate || null,
          schedule_mode: itemScheduleMode,
          active_days:
            itemScheduleMode === 'custom'
              ? itemCustomDays
              : ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
          is_active: true,
        })
        .select('id')
        .single();

      if (error) throw error;

      const linkRows = selectedItemIds.map((menu_item_id) => ({
        promotion_id: created.id,
        menu_item_id,
      }));
      const { error: linkError } = await supabase
        .from('restaurant_promotion_items')
        .insert(linkRows);
      if (linkError) throw linkError;

      setSelectedItemIds([]);
      notify('success', 'Selected items promotion created.');
      await loadData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to create promotion.'
      );
    } finally {
      setSaving(false);
    }
  };

  const togglePromoSelection = (id: string) => {
    if (subscriptionLocked) return;
    setSelectedPromoIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleStopSelectedPromotions = async () => {
    if (selectedPromoIds.length === 0 || saving || subscriptionLocked) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSaving(true);
    try {
      const { error } = await supabase
        .from('restaurant_promotions')
        .delete()
        .in('id', selectedPromoIds)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;

      setPromotions((prev) =>
        prev.filter((p) => !selectedPromoIds.includes(p.id))
      );
      setSelectedPromoIds([]);
      notify('success', 'Selected promotions stopped and deleted.');
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Failed to stop selected promotions.'
      );
    } finally {
      setSaving(false);
    }
  };

  const togglePromotionActive = async (promo: PromotionRow) => {
    if (subscriptionLocked) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const nextVal = !promo.is_active;
    setPromotions((prev) =>
      prev.map((p) => (p.id === promo.id ? { ...p, is_active: nextVal } : p))
    );
    const { error } = await supabase
      .from('restaurant_promotions')
      .update({ is_active: nextVal })
      .eq('id', promo.id);
    if (error) {
      notify('error', error.message);
      await loadData();
    }
  };

  const deletePromotion = async (id: string) => {
    if (subscriptionLocked) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase
      .from('restaurant_promotions')
      .delete()
      .eq('id', id);
    if (error) {
      notify('error', error.message);
      return;
    }
    setPromotions((prev) => prev.filter((p) => p.id !== id));
    setSelectedPromoIds((prev) => prev.filter((x) => x !== id));
    notify('success', 'Promotion deleted.');
  };

  const storeLabel = restaurant?.name?.trim() || restaurantId;
  const currency = restaurant?.currency_code || 'USD';

  const formatScheduleSummary = (
    startDate: string,
    endDate: string | null,
    mode: ScheduleMode,
    days: DayKey[] | null
  ) => {
    const range = endDate
      ? `From ${formatDateDMY(startDate)} to ${formatDateDMY(endDate)}`
      : `From ${formatDateDMY(startDate)}`;

    if (mode === 'full_day_full_week') {
      return `${range}, Full day, Full week`;
    }
    const dayLabels = (
      days && days.length > 0 ? days : ['mon', 'tue', 'wed', 'thu', 'fri']
    )
      .map((k) => ALL_DAYS.find((d) => d.key === k)?.label || k)
      .join(', ');
    return `${range}, Custom days: ${dayLabels}`;
  };

  return (
    <div
      dir={dir}
      translate="yes"
      suppressHydrationWarning
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      {subscriptionLocked ? (
        <SubscriptionLockedScreen
          evaluation={subEval}
          paymentHref={paymentHref}
          onLogout={handleLogout}
          loggingOut={loggingOut}
          dir={dir}
        />
      ) : (
        <>
          <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-2.5 min-w-0">
              <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => router.push(`/admin/${restaurantId}`)}
                  aria-label="Back"
                  className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] px-3 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden />
                  <span className="hidden sm:inline">Back</span>
                </button>

                {restaurant?.logo_url ? (
                  <img
                    src={restaurant.logo_url}
                    alt={storeLabel}
                    className="w-9 h-9 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
                  />
                ) : (
                  <div className="w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                    <ImageIcon
                      className="w-4 h-4 text-[rgb(var(--muted))]"
                      aria-hidden
                    />
                  </div>
                )}

                <div className="min-w-0">
                  <h1 className="text-sm sm:text-lg font-black truncate">
                    {storeLabel}
                  </h1>
                  <p className="text-[11px] text-[rgb(var(--muted))] truncate">
                    Offers & Discounts
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {subEval.isInGrace && subEval.daysRemaining !== null && (
                  <button
                    type="button"
                    onClick={() => setGraceModalOpen(true)}
                    className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[11px] sm:text-xs font-black shrink-0 cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                    <span className="tabular-nums">
                      {SUBSCRIPTION_TEXT.lockedPageInPrefix}{' '}
                      {subEval.daysRemaining}{' '}
                      {SUBSCRIPTION_TEXT.lockedPageInSuffix}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  className="w-9 h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] cursor-pointer shrink-0"
                >
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4" aria-hidden />
                  ) : (
                    <Moon className="w-4 h-4" aria-hidden />
                  )}
                </button>
              </div>
            </div>
          </header>

          <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6">
            {feedback && (
              <div
                role="status"
                className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-bold border ${
                  feedback.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
                    : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
                ) : (
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                )}
                <span className="break-words">{feedback.text}</span>
              </div>
            )}

            {loading ? (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-12 flex items-center justify-center gap-2.5 text-sm font-bold text-[rgb(var(--muted))]">
                <Loader2
                  className="w-5 h-5 animate-spin text-indigo-500"
                  aria-hidden
                />
                <span>Loading offers...</span>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                  {/* Full menu promotion */}
                  <form
                    onSubmit={handleCreateFullMenuPromo}
                    className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4 min-w-0"
                  >
                    <div>
                      <span className="inline-flex items-center text-[11px] font-black uppercase tracking-wider text-indigo-500">
                        Full menu
                      </span>
                      <h2 className="text-base sm:text-lg font-black mt-1">
                        Create a full menu promotion
                      </h2>
                    </div>

                    <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 border border-[rgb(var(--line)/0.08)] min-w-0">
                      <div className="text-[11px] font-bold text-[rgb(var(--muted))] flex items-center gap-1.5">
                        <Store
                          className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                          aria-hidden
                        />
                        <span>Selected stores</span>
                      </div>
                      <div className="text-xs font-black mt-1 truncate">
                        {storeLabel}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          Discount (%)
                        </label>
                        <div className="relative flex items-center">
                          <input
                            type="number"
                            min="1"
                            max="100"
                            step="0.5"
                            value={fullDiscount}
                            onChange={(e) => setFullDiscount(e.target.value)}
                            className={`${inputCls} pe-9 tabular-nums`}
                          />
                          <span className="absolute end-3 text-xs font-black text-indigo-500">
                            %
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          Start date
                        </label>
                        <input
                          type="date"
                          value={fullStartDate}
                          onChange={(e) => setFullStartDate(e.target.value)}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          End date
                        </label>
                        <input
                          type="date"
                          value={fullEndDate}
                          min={fullStartDate || undefined}
                          onChange={(e) => setFullEndDate(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <div className="rounded-2xl bg-[rgb(var(--panel-2)/0.7)] border border-[rgb(var(--line)/0.08)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="text-xs font-bold flex items-center gap-2 min-w-0">
                        <Calendar
                          className="w-4 h-4 text-emerald-500 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">
                          {formatScheduleSummary(
                            fullStartDate,
                            fullEndDate || null,
                            fullScheduleMode,
                            fullCustomDays
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          value={fullScheduleMode}
                          onChange={(e) =>
                            handleScheduleSelectChange(
                              'full_menu',
                              e.target.value as ScheduleMode
                            )
                          }
                          className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                        >
                          <option value="full_day_full_week">Full week</option>
                          <option value="custom">Custom</option>
                        </select>
                        {fullScheduleMode === 'custom' && (
                          <button
                            type="button"
                            onClick={() => openDaysModal('full_menu')}
                            className="px-2.5 py-1.5 rounded-lg bg-indigo-500/15 text-indigo-400 text-[11px] font-black cursor-pointer"
                          >
                            Days
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={saving}
                      className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer disabled:opacity-60"
                    >
                      {saving && (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          aria-hidden
                        />
                      )}
                      <span>Create full menu promotion</span>
                    </button>
                  </form>

                  {/* Selected items / categories promotion */}
                  <form
                    onSubmit={handleCreateSelectedItemsPromo}
                    className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4 min-w-0"
                  >
                    <div>
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-500">
                        <Tag className="w-3.5 h-3.5" aria-hidden />
                        Selected items
                      </span>
                      <h2 className="text-base sm:text-lg font-black mt-1">
                        Create an item level promotion
                      </h2>
                    </div>

                    <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 border border-[rgb(var(--line)/0.08)] min-w-0">
                      <div className="text-[11px] font-bold text-[rgb(var(--muted))] flex items-center gap-1.5">
                        <Store
                          className="w-3.5 h-3.5 text-amber-500 shrink-0"
                          aria-hidden
                        />
                        <span>Selected stores</span>
                      </div>
                      <div className="text-xs font-black mt-1 truncate">
                        {storeLabel}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          Discount (%)
                        </label>
                        <div className="relative flex items-center">
                          <input
                            type="number"
                            min="1"
                            max="100"
                            step="0.5"
                            value={itemDiscount}
                            onChange={(e) => setItemDiscount(e.target.value)}
                            className={`${inputCls} pe-9 tabular-nums`}
                          />
                          <span className="absolute end-3 text-xs font-black text-amber-500">
                            %
                          </span>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          Start date
                        </label>
                        <input
                          type="date"
                          value={itemStartDate}
                          onChange={(e) => setItemStartDate(e.target.value)}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          End date
                        </label>
                        <input
                          type="date"
                          value={itemEndDate}
                          min={itemStartDate || undefined}
                          onChange={(e) => setItemEndDate(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>

                    {/* Categories with nested menu items */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <label className="text-[11px] font-bold text-[rgb(var(--muted))]">
                          Categories & items ({selectedItemIds.length} selected)
                        </label>
                        {selectedItemIds.length === 0 && (
                          <span className="text-[11px] font-bold text-rose-500">
                            You need to select at least one menu item.
                          </span>
                        )}
                      </div>

                      <div className="relative">
                        <Search
                          className="w-4 h-4 opacity-50 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                          aria-hidden
                        />
                        <input
                          type="search"
                          value={itemSearch}
                          onChange={(e) => setItemSearch(e.target.value)}
                          placeholder="Search category or item..."
                          className={`${inputCls} ps-9 py-2 text-xs`}
                        />
                      </div>

                      <div className="max-h-60 overflow-y-auto rounded-2xl border border-[rgb(var(--line)/0.1)] bg-[rgb(var(--panel-2)/0.5)] p-2.5 space-y-2.5">
                        {groupedCategories.length === 0 ? (
                          <p className="text-xs text-[rgb(var(--muted))] text-center py-4">
                            No items found.
                          </p>
                        ) : (
                          groupedCategories.map((group) => {
                            const groupIds = group.items.map((i) => i.id);
                            const allChecked =
                              groupIds.length > 0 &&
                              groupIds.every((id) =>
                                selectedItemIds.includes(id)
                              );

                            return (
                              <div
                                key={group.id}
                                className="rounded-xl border border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel))] overflow-hidden"
                              >
                                <label className="flex items-center justify-between gap-2 px-3 py-2 bg-[rgb(var(--panel-2)/0.85)] cursor-pointer border-b border-[rgb(var(--line)/0.06)]">
                                  <span className="flex items-center gap-2 min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={allChecked}
                                      disabled={group.items.length === 0}
                                      onChange={() =>
                                        toggleCategorySelection(group.items)
                                      }
                                      className="accent-indigo-600 shrink-0"
                                    />
                                    <Layers
                                      className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                                      aria-hidden
                                    />
                                    <span className="text-xs font-black truncate">
                                      {group.title}
                                    </span>
                                  </span>
                                  <span className="text-[10px] font-bold text-[rgb(var(--muted))] shrink-0">
                                    {group.items.length}
                                  </span>
                                </label>

                                <div className="p-1.5 space-y-1">
                                  {group.items.length === 0 ? (
                                    <p className="text-[11px] text-[rgb(var(--muted))] px-2 py-1">
                                      No items
                                    </p>
                                  ) : (
                                    group.items.map((item) => {
                                      const checked = selectedItemIds.includes(
                                        item.id
                                      );
                                      return (
                                        <label
                                          key={item.id}
                                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                                            checked
                                              ? 'bg-indigo-500/15 text-indigo-400'
                                              : 'hover:bg-[rgb(var(--panel-2))]'
                                          }`}
                                        >
                                          <span className="flex items-center gap-2 min-w-0">
                                            <input
                                              type="checkbox"
                                              checked={checked}
                                              onChange={() =>
                                                toggleItemSelection(item.id)
                                              }
                                              className="accent-indigo-600 shrink-0"
                                            />
                                            <span className="truncate">
                                              {getItemName(item, activeLang)}
                                            </span>
                                          </span>
                                          <span className="tabular-nums text-[11px] text-[rgb(var(--muted))] shrink-0 notranslate" translate="no">
                                            {Number(item.price).toFixed(2)}{' '}
                                            {currency}
                                          </span>
                                        </label>
                                      );
                                    })
                                  )}
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-[rgb(var(--panel-2)/0.7)] border border-[rgb(var(--line)/0.08)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                      <div className="text-xs font-bold flex items-center gap-2 min-w-0">
                        <Calendar
                          className="w-4 h-4 text-emerald-500 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">
                          {formatScheduleSummary(
                            itemStartDate,
                            itemEndDate || null,
                            itemScheduleMode,
                            itemCustomDays
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <select
                          value={itemScheduleMode}
                          onChange={(e) =>
                            handleScheduleSelectChange(
                              'selected_items',
                              e.target.value as ScheduleMode
                            )
                          }
                          className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                        >
                          <option value="full_day_full_week">Full week</option>
                          <option value="custom">Custom</option>
                        </select>
                        {itemScheduleMode === 'custom' && (
                          <button
                            type="button"
                            onClick={() => openDaysModal('selected_items')}
                            className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-400 text-[11px] font-black cursor-pointer"
                          >
                            Days
                          </button>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={saving || selectedItemIds.length === 0}
                      className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer disabled:opacity-50"
                    >
                      {saving && (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          aria-hidden
                        />
                      )}
                      <span>Create item level promotion</span>
                    </button>
                  </form>
                </div>

                {/* Active promotions + bulk Stop promotion */}
                <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <h3 className="text-base font-black">
                      Active & Scheduled Promotions
                    </h3>

                    {selectedPromoIds.length > 0 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={handleStopSelectedPromotions}
                        className="inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer disabled:opacity-60"
                      >
                        <StopCircle
                          className="w-4 h-4 shrink-0"
                          aria-hidden
                        />
                        <span>
                          Stop promotion ({selectedPromoIds.length})
                        </span>
                      </button>
                    )}
                  </div>

                  {promotions.length === 0 ? (
                    <p className="text-xs text-[rgb(var(--muted))] py-4">
                      No promotions yet.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                      {promotions.map((promo) => {
                        const checked = selectedPromoIds.includes(promo.id);
                        return (
                          <div
                            key={promo.id}
                            className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 min-w-0 transition ${
                              checked
                                ? 'bg-rose-500/5 border-rose-500/40'
                                : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.08)]'
                            }`}
                          >
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-2 cursor-pointer min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      togglePromoSelection(promo.id)
                                    }
                                    className="accent-rose-600 shrink-0"
                                  />
                                  <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-400 truncate">
                                    {promo.scope === 'full_menu'
                                      ? 'Full menu'
                                      : 'Selected items'}
                                  </span>
                                </label>
                                <span className="text-sm font-black text-emerald-500 tabular-nums shrink-0">
                                  {promo.discount_percent}% off
                                </span>
                              </div>

                              <div className="text-sm font-black truncate">
                                {promo.title}
                              </div>
                              <div className="text-[11px] text-[rgb(var(--muted))]">
                                {formatScheduleSummary(
                                  promo.starts_at,
                                  promo.ends_at,
                                  promo.schedule_mode,
                                  promo.active_days
                                )}
                              </div>
                              {promo.scope === 'selected_items' && (
                                <div className="text-[11px] text-[rgb(var(--muted))]">
                                  Items: {promo.item_ids?.length ?? 0}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center justify-between pt-2 border-t border-[rgb(var(--line)/0.08)]">
                              <button
                                type="button"
                                onClick={() => togglePromotionActive(promo)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                  promo.is_active
                                    ? 'bg-emerald-500/15 text-emerald-500'
                                    : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))]'
                                }`}
                              >
                                {promo.is_active ? 'Active' : 'Paused'}
                              </button>
                              <button
                                type="button"
                                onClick={() => deletePromotion(promo.id)}
                                aria-label="Delete promotion"
                                className="p-1.5 rounded-lg hover:bg-[rgb(var(--panel))] text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </main>

          {/* Custom days modal */}
          {daysModalTarget && (
            <div
              className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
              onClick={() => setDaysModalTarget(null)}
            >
              <div
                role="dialog"
                aria-modal="true"
                onClick={(e) => e.stopPropagation()}
                className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-sm w-full p-5 sm:p-6 relative shadow-2xl space-y-4"
              >
                <button
                  type="button"
                  onClick={() => setDaysModalTarget(null)}
                  aria-label="Close"
                  className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>

                <div className="pe-8">
                  <h3 className="text-base font-black">Select custom days</h3>
                  <p className="text-xs text-[rgb(var(--muted))] mt-0.5">
                    Choose which days of the week the promotion runs.
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {ALL_DAYS.map((d) => {
                    const active = draftDays.includes(d.key);
                    return (
                      <button
                        key={d.key}
                        type="button"
                        onClick={() => toggleDraftDay(d.key)}
                        className={`px-3 py-2.5 rounded-xl text-xs font-black border transition cursor-pointer text-start ${
                          active
                            ? 'bg-indigo-600 text-white border-indigo-600'
                            : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.1)] text-[rgb(var(--fg))]'
                        }`}
                      >
                        {d.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDaysModalTarget(null)}
                    className="flex-1 py-2.5 rounded-xl text-xs font-bold bg-[rgb(var(--panel-2))] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={confirmCustomDays}
                    className="flex-1 py-2.5 rounded-xl text-xs font-black bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                  >
                    Save days
                  </button>
                </div>
              </div>
            </div>
          )}

          <SubscriptionGraceModal
            open={graceModalOpen}
            evaluation={subEval}
            paymentHref={paymentHref}
            onClose={() => setGraceModalOpen(false)}
            dir={dir}
          />
        </>
      )}
    </div>
  );
}