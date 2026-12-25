'use client';

import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type ComponentType,
  type FormEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  Wallet,
  CreditCard,
  HelpCircle,
  Warehouse,
  UtensilsCrossed,
  Percent,
  MonitorSmartphone,
  ShoppingBag,
  BookOpen,
  BarChart3,
  CalendarCheck,
  Settings,
  UserCog,
  ChefHat,
  LogOut,
  User,
  Menu,
  X,
  Moon,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
  Loader2,
  Mail,
  Phone,
  Building2,
  CheckCircle2,
  Globe,
  AlertTriangle,
  Calendar,
  ImagePlus,
  Lock,
  ShieldCheck,
  Languages,
  Check,
} from 'lucide-react';

/* ============================================================
   CONSTANTS & TYPES
   ============================================================ */
const IDLE_LOGOUT_MS = 10 * 60 * 1000;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const GOOGTRANS_COOKIE = 'googtrans';

export type AppLanguage = 'en' | 'fr' | 'es' | 'ru' | 'ar';
export type LanguageScope = 'restaurant' | 'staff' | 'client';
export type SubscriptionDbStatus = 'paid' | 'unpaid' | 'suspended';
export type SubscriptionPhase = 'active' | 'grace' | 'locked';

export interface LanguageOption {
  code: AppLanguage;
  label: string;
  dir: 'ltr' | 'rtl';
}

export const SUPPORTED_LANGUAGES: readonly LanguageOption[] = [
  { code: 'en', label: 'English', dir: 'ltr' },
  { code: 'fr', label: 'French', dir: 'ltr' },
  { code: 'es', label: 'Spanish', dir: 'ltr' },
  { code: 'ru', label: 'Russian', dir: 'ltr' },
  { code: 'ar', label: 'Arabic', dir: 'rtl' },
] as const;

export const DEFAULT_LANGUAGE: AppLanguage = 'en';

export interface LanguageTarget {
  scope: LanguageScope;
  recordId?: string | null;
  ownerId?: string | null;
  username?: string | null;
  userId?: string | null;
}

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
  slug?: string | null;
  name: string;
  logo_url?: string | null;
  currency_code?: string | null;
  country_code?: string | null;
  whatsapp_phone?: string | null;
  preferred_language?: string | null;
  is_active?: boolean | null;
  plan_total_price?: number | string | null;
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
   MERGED SUBSCRIPTION MODULE
   ============================================================ */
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

function SubscriptionBadge({
  evaluation,
  onClick,
}: {
  evaluation: SubscriptionEvaluation;
  onClick?: () => void;
}) {
  if (!evaluation.isInGrace || evaluation.daysRemaining === null) return null;

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[11px] sm:text-xs font-black shrink-0 animate-pulse cursor-pointer"
    >
      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
      <span className="tabular-nums">
        {SUBSCRIPTION_TEXT.lockedPageInPrefix} {evaluation.daysRemaining}{' '}
        {SUBSCRIPTION_TEXT.lockedPageInSuffix}
      </span>
    </button>
  );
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

function SubscriptionGate({
  restaurant,
  paymentHref,
  onLogout,
  loggingOut = false,
  lockOnSuspended = false,
  graceModalOpen,
  onGraceModalChange,
  dir = 'ltr',
  children,
}: {
  restaurant: RestaurantSubscriptionInput | null | undefined;
  paymentHref: string;
  onLogout: () => void;
  loggingOut?: boolean;
  lockOnSuspended?: boolean;
  graceModalOpen: boolean;
  onGraceModalChange: (open: boolean) => void;
  dir?: 'ltr' | 'rtl';
  children: React.ReactNode;
}) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const evaluation = useMemo(
    () => evaluateSubscription(restaurant, { now: nowMs, lockOnSuspended }),
    [restaurant, lockOnSuspended, nowMs]
  );

  if (evaluation.isLocked) {
    return (
      <SubscriptionLockedScreen
        evaluation={evaluation}
        paymentHref={paymentHref}
        onLogout={onLogout}
        loggingOut={loggingOut}
        dir={dir}
      />
    );
  }

  return (
    <>
      {children}
      <SubscriptionGraceModal
        open={graceModalOpen}
        evaluation={evaluation}
        paymentHref={paymentHref}
        onClose={() => onGraceModalChange(false)}
        dir={dir}
      />
    </>
  );
}

/* ============================================================
   MERGED LANGUAGE MODULE (ENGLISH BASE + DB COOKIE TRANSLATION)
   ============================================================ */
function normalizeAppLanguage(val: unknown): AppLanguage {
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

function getLanguageDirection(lang: AppLanguage): 'ltr' | 'rtl' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}

function getStorageKey(scope: LanguageScope, target?: LanguageTarget): string {
  const idPart =
    target?.recordId || target?.ownerId || target?.userId || target?.username || 'default';
  return `app_lang_${scope}_${idPart}`;
}

function getPromptSessionKey(target?: LanguageTarget): string {
  const idPart = target?.recordId || target?.ownerId || 'default';
  return `admin_lang_prompt_shown_${idPart}`;
}

function writeGoogleTranslateCookie(lang: AppLanguage): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  try {
    const host = window.location.hostname;
    const isDomainHost = Boolean(host && host !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(host));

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
  writeGoogleTranslateCookie(lang);
}

function writeCachedLanguage(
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

async function updateLanguageInDatabase(
  supabase: SupabaseClient,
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

function useManagedLanguage({
  supabase,
  target,
  initialDbLanguage,
  askAdminOnOpen = false,
  syncDocument = true,
}: {
  supabase?: SupabaseClient | null;
  target: LanguageTarget;
  initialDbLanguage?: string | null;
  askAdminOnOpen?: boolean;
  syncDocument?: boolean;
}) {
  const [language, setLanguage] = useState<AppLanguage>(DEFAULT_LANGUAGE);
  const [saving, setSaving] = useState(false);
  const [promptOpen, setPromptOpen] = useState(false);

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
    const dbLang = normalizeAppLanguage(initialDbLanguage);
    setLanguage(dbLang);
    writeCachedLanguage(dbLang, target.scope, target);
    if (syncDocument) {
      applyDocumentLanguage(dbLang);
    }
  }, [
    initialDbLanguage,
    target.scope,
    target.recordId,
    target.ownerId,
    target.userId,
    target.username,
    syncDocument,
  ]);

  const changeLanguage = useCallback(
    async (nextLang: AppLanguage) => {
      const normalized = normalizeAppLanguage(nextLang);
      setLanguage(normalized);
      writeCachedLanguage(normalized, target.scope, target);
      if (syncDocument) {
        applyDocumentLanguage(normalized);
      }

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
    deviceLanguage: DEFAULT_LANGUAGE,
    saving,
    promptOpen,
    setPromptOpen,
    changeLanguage,
  };
}

function LanguageSelect({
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
          writeGoogleTranslateCookie(next);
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

function AdminLanguagePromptModal({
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
          <span className="font-black uppercase text-indigo-300 notranslate" translate="no">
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
                  <span className="text-xs opacity-70 notranslate" translate="no">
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
   SIDEBAR MODULES (ENGLISH ONLY)
   ============================================================ */
interface AdminModuleItem {
  slug: string;
  label: string;
  icon: ComponentType<{ className?: string }>;
}

const ADMIN_MODULES: AdminModuleItem[] = [
  { slug: 'finances', label: 'Finances', icon: Wallet },
  { slug: 'payment', label: 'Payment', icon: CreditCard },
  { slug: 'help', label: 'Help', icon: HelpCircle },
  { slug: 'inventory', label: 'Inventory', icon: Warehouse },
  { slug: 'menu', label: 'Menu', icon: UtensilsCrossed },
  { slug: 'offers', label: 'Offers', icon: Percent },
  { slug: 'pos', label: 'POS', icon: MonitorSmartphone },
  { slug: 'purchases', label: 'Purchases', icon: ShoppingBag },
  { slug: 'recipes', label: 'Recipes', icon: BookOpen },
  { slug: 'reports', label: 'Reports', icon: BarChart3 },
  { slug: 'reservations', label: 'Reservations', icon: CalendarCheck },
  { slug: 'settings', label: 'Settings', icon: Settings },
  { slug: 'staff', label: 'Staff', icon: UserCog },
];

const UI_TEXT = {
  modules: 'Modules',
  restaurantDefault: 'Restaurant',
  profile: 'Profile',
  logout: 'Logout',
  loggingOut: 'Logging out...',
  menu: 'Menu',
  close: 'Close',
  collapseSidebar: 'Collapse sidebar',
  expandSidebar: 'Expand sidebar',
  toggleThemeLabel: 'Toggle theme',
  profileModalTitle: 'Owner & Venue Profile',
  profileModalDesc: 'Manage your account and restaurant details.',
  fullName: 'Full name',
  email: 'Email address',
  phone: 'Mobile number',
  restaurantName: 'Restaurant name',
  currencyCode: 'Currency',
  countryCode: 'Country',
  timezone: 'Timezone',
  preferredLanguage: 'Preferred language',
  saveProfile: 'Save changes',
  saving: 'Saving...',
  savedOk: 'Profile updated successfully.',
  notProvided: 'Not provided',
  nextPaymentLabel: 'Next payment:',
  changeLanguageBtn: 'Language',
} as const;

/* ============================================================
   THEME HOOK
   ============================================================ */
function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    try {
      const saved =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      setTheme(saved);
      document.documentElement.classList.toggle('dark', saved === 'dark');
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
        // ignore storage restrictions
      }
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  }, []);

  return { theme, toggle };
}

/* ============================================================
   PROFILE MODAL (SYNCED WITH public.restaurants & public.profiles)
   ============================================================ */
interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  lang: AppLanguage;
  onChangeLanguage: (v: AppLanguage) => Promise<unknown> | void;
  restaurantId: string;
  restaurantName: string;
  setRestaurantName: (v: string) => void;
  currencyCode: string;
  countryCode: string;
  timezone: string;
  userId: string | null;
  fullName: string;
  setFullName: (v: string) => void;
  email: string;
  phone: string;
  setPhone: (v: string) => void;
}

function ProfileModal({
  open,
  onClose,
  lang,
  onChangeLanguage,
  restaurantId,
  restaurantName,
  setRestaurantName,
  currencyCode,
  countryCode,
  timezone,
  userId,
  fullName,
  setFullName,
  email,
  phone,
  setPhone,
}: ProfileModalProps) {
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [selectedLang, setSelectedLang] = useState<AppLanguage>(lang);

  useEffect(() => {
    setSavedBanner(false);
    setSelectedLang(lang);
  }, [open, lang]);

  if (!open) return null;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSavedBanner(false);
    const supabase = getSupabaseClient();
    setSaving(true);
    try {
      if (supabase && userId) {
        await supabase
          .from('profiles')
          .update({
            full_name: fullName.trim(),
            mobile_number: phone.trim(),
          })
          .eq('id', userId);

        if (restaurantId) {
          await supabase
            .from('restaurants')
            .update({
              name: restaurantName.trim() || UI_TEXT.restaurantDefault,
              whatsapp_phone: phone.trim() || null,
              preferred_language: selectedLang,
            })
            .eq('id', restaurantId)
            .eq('owner_id', userId);
        }
      }
      await onChangeLanguage(selectedLang);
      setSavedBanner(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={UI_TEXT.profileModalTitle}
        onClick={(e) => e.stopPropagation()}
        className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 sm:p-6 relative shadow-2xl max-h-[85dvh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={UI_TEXT.close}
          className="absolute top-4 end-4 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] bg-[rgb(var(--panel-2))] w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden />
        </button>

        <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center mb-4 shadow-lg shadow-indigo-600/30">
          <User className="w-5 h-5 text-white" aria-hidden />
        </div>

        <h3 className="text-base sm:text-lg font-black text-[rgb(var(--fg))] pe-8">
          {UI_TEXT.profileModalTitle}
        </h3>
        <p className="text-xs text-[rgb(var(--muted))] mt-1 mb-5">
          {UI_TEXT.profileModalDesc}
        </p>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {UI_TEXT.restaurantName}
            </label>
            <div className="relative">
              <Building2
                className="w-4 h-4 opacity-55 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden
              />
              <input
                type="text"
                value={restaurantName}
                onChange={(e) => setRestaurantName(e.target.value)}
                className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl py-2.5 ps-10 pe-3.5 text-sm text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-xl bg-[rgb(var(--panel-2)/0.6)] border border-[rgb(var(--line)/0.08)] p-2.5">
              <span className="block text-[10px] text-[rgb(var(--muted))]">
                {UI_TEXT.countryCode}
              </span>
              <span className="font-black notranslate" translate="no">
                {countryCode || 'US'}
              </span>
            </div>
            <div className="rounded-xl bg-[rgb(var(--panel-2)/0.6)] border border-[rgb(var(--line)/0.08)] p-2.5">
              <span className="block text-[10px] text-[rgb(var(--muted))]">
                {UI_TEXT.currencyCode}
              </span>
              <span className="font-black notranslate" translate="no">
                {currencyCode || 'USD'}
              </span>
            </div>
            <div className="rounded-xl bg-[rgb(var(--panel-2)/0.6)] border border-[rgb(var(--line)/0.08)] p-2.5">
              <span className="block text-[10px] text-[rgb(var(--muted))]">
                {UI_TEXT.timezone}
              </span>
              <span className="font-black truncate block notranslate" translate="no">
                {timezone || 'Africa/Casablanca'}
              </span>
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {UI_TEXT.preferredLanguage}
            </label>
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 opacity-55 shrink-0" aria-hidden />
              <LanguageSelect
                value={selectedLang}
                onChange={(v) => setSelectedLang(normalizeAppLanguage(v))}
                disabled={saving}
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {UI_TEXT.fullName}
            </label>
            <div className="relative">
              <User
                className="w-4 h-4 opacity-55 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden
              />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl py-2.5 ps-10 pe-3.5 text-sm text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {UI_TEXT.email}
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 opacity-55 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden
              />
              <input
                type="email"
                readOnly
                value={email || UI_TEXT.notProvided}
                className="w-full bg-[rgb(var(--panel-2)/0.6)] border border-[rgb(var(--line)/0.08)] rounded-xl py-2.5 ps-10 pe-3.5 text-sm text-[rgb(var(--muted))] cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {UI_TEXT.phone}
            </label>
            <div className="relative">
              <Phone
                className="w-4 h-4 opacity-55 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 555 000 0000"
                className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl py-2.5 ps-10 pe-3.5 text-sm text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60"
              />
            </div>
          </div>

          {savedBanner && (
            <div className="text-xs font-bold text-emerald-500 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2.5">
              {UI_TEXT.savedOk}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3 rounded-xl text-sm transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
            <span>{saving ? UI_TEXT.saving : UI_TEXT.saveProfile}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

/* ============================================================
   MAIN ADMIN PAGE: app/admin/[id]/page.tsx
   ============================================================ */
export default function AdminRestaurantDashboardPage() {
  const params = useParams<{ id?: string | string[] }>();
  const router = useRouter();
  const pathname = usePathname();

  const restaurantId = useMemo(() => {
    const rawParam = Array.isArray(params?.id) ? params.id[0] : params?.id;
    if (rawParam && rawParam.trim()) return rawParam.trim();

    const segments = (pathname || '').split('/').filter(Boolean);
    const adminIndex = segments.indexOf('admin');
    if (adminIndex !== -1 && segments[adminIndex + 1]) {
      return segments[adminIndex + 1];
    }
    return '';
  }, [params, pathname]);

  const adminBasePath = restaurantId ? `/admin/${restaurantId}` : '/admin';
  const paymentHref = restaurantId ? `/admin/${restaurantId}/payment` : '/admin';

  const supabase = useMemo(() => getSupabaseClient(), []);

  const [mounted, setMounted] = useState(false);
  const [loadingSub, setLoadingSub] = useState(true);
  const { theme, toggle: toggleTheme } = useTheme();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [graceModalOpen, setGraceModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState<string>('');
  const [restaurantLogo, setRestaurantLogo] = useState<string | null>(null);
  const [currencyCode, setCurrencyCode] = useState<string>('USD');
  const [countryCode, setCountryCode] = useState<string>('US');
  const [timezone, setTimezone] = useState<string>('Africa/Casablanca');
  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');

  const [restoRow, setRestoRow] = useState<RestaurantRow | null>(null);
  const logoutBtnRef = useRef<HTMLButtonElement | null>(null);

  const langState = useManagedLanguage({
    supabase,
    target: { scope: 'restaurant', recordId: restaurantId || null },
    initialDbLanguage: restoRow?.preferred_language ?? DEFAULT_LANGUAGE,
    askAdminOnOpen: Boolean(restaurantId),
    syncDocument: true,
  });

  const lang = langState.language;
  const dir = langState.dir;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let active = true;

    async function loadAdminContext() {
      if (!supabase) {
        if (active) setLoadingSub(false);
        return;
      }

      setLoadingSub(true);
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!active) return;

        if (!user) {
          router.replace('/');
          return;
        }

        setUserId(user.id);
        setEmail(user.email ?? '');

        const { data: profile } = await supabase
          .from('profiles')
          .select('full_name, mobile_number')
          .eq('id', user.id)
          .maybeSingle();

        if (!active) return;

        const resolvedPhone =
          profile?.mobile_number ||
          (typeof user.user_metadata?.mobile_number === 'string'
            ? user.user_metadata.mobile_number
            : '');

        setFullName(
          profile?.full_name ||
            (typeof user.user_metadata?.full_name === 'string'
              ? user.user_metadata.full_name
              : '')
        );
        setPhone(resolvedPhone);

        if (restaurantId) {
          const { data: resto } = await supabase
            .from('restaurants')
            .select(
              'id, owner_id, slug, name, logo_url, currency_code, country_code, timezone, whatsapp_phone, preferred_language, is_active, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url, plan_total_price'
            )
            .eq('id', restaurantId)
            .maybeSingle();

          if (!active) return;

          if (resto) {
            const row = resto as RestaurantRow;
            setRestoRow(row);
            setRestaurantName(row.name || UI_TEXT.restaurantDefault);
            setRestaurantLogo(
              typeof row.logo_url === 'string' && row.logo_url.trim()
                ? row.logo_url.trim()
                : null
            );
            setCurrencyCode(row.currency_code || 'USD');
            setCountryCode(row.country_code || 'US');
            setTimezone(row.timezone || 'Africa/Casablanca');
            if (!resolvedPhone && row.whatsapp_phone) {
              setPhone(row.whatsapp_phone);
            }

            const dbLang = normalizeAppLanguage(row.preferred_language);
            applyDocumentLanguage(dbLang);

            const evalNow = evaluateSubscription(row, { lockOnSuspended: true });
            setGraceModalOpen(evalNow.isInGrace);
          }
        }
      } finally {
        if (active) setLoadingSub(false);
      }
    }

    loadAdminContext();
    return () => {
      active = false;
    };
  }, [supabase, restaurantId, router]);

  const subEval = useMemo(
    () => evaluateSubscription(restoRow, { lockOnSuspended: true }),
    [restoRow]
  );

  const isBlocked = subEval.isLocked;

  const handleModuleNavigate = useCallback(
    (slug: string) => {
      if (isBlocked) return;
      setMobileDrawerOpen(false);
      if (!restaurantId) return;
      router.push(`/admin/${restaurantId}/${slug}`);
    },
    [restaurantId, router, isBlocked]
  );

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    try {
      if (supabase) {
        await supabase.auth.signOut();
      }
      router.push('/');
    } finally {
      setLoggingOut(false);
    }
  }, [supabase, router]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void handleLogout();
    }, IDLE_LOGOUT_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [pathname, handleLogout]);

  const moduleLinks = useMemo(
    () =>
      ADMIN_MODULES.map((m) => {
        const targetHref = `${adminBasePath}/${m.slug}`;
        return {
          ...m,
          href: targetHref,
          active:
            pathname === targetHref || pathname.startsWith(`${targetHref}/`),
        };
      }),
    [adminBasePath, pathname]
  );

  const renderSidebarNav = (compact = false) => (
    <nav
      aria-label={UI_TEXT.modules}
      className="flex-1 overflow-y-auto px-2 py-2.5 space-y-1"
    >
      {moduleLinks.map((item) => {
        const Icon = item.icon;
        return (
          <Link
            key={item.slug}
            href={item.href}
            aria-disabled={isBlocked}
            onClick={(e) => {
              e.preventDefault();
              handleModuleNavigate(item.slug);
            }}
            title={compact ? item.label : undefined}
            className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              isBlocked
                ? 'opacity-40 pointer-events-none text-[rgb(var(--muted))]'
                : item.active
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                : 'text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] hover:bg-[rgb(var(--panel-2))]'
            } ${compact ? 'justify-center px-2' : ''}`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden />
            {!compact && <span className="truncate flex-1">{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div
      dir={mounted ? dir : 'ltr'}
      translate="yes"
      suppressHydrationWarning
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip flex flex-col selection:bg-indigo-600 selection:text-white`}
    >
      {/* TOP BAR */}
      <header className="fixed top-0 inset-x-0 z-40 h-14 sm:h-16 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.95)] backdrop-blur-xl">
        <div className="h-full px-2.5 sm:px-6 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {!isBlocked && (
              <>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen((o) => !o)}
                  aria-label={UI_TEXT.menu}
                  aria-expanded={mobileDrawerOpen}
                  className="lg:hidden w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center text-[rgb(var(--fg))] cursor-pointer shrink-0"
                >
                  {mobileDrawerOpen ? (
                    <X className="w-4 h-4" aria-hidden />
                  ) : (
                    <Menu className="w-4 h-4" aria-hidden />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setDesktopCollapsed((c) => !c)}
                  aria-label={
                    desktopCollapsed
                      ? UI_TEXT.expandSidebar
                      : UI_TEXT.collapseSidebar
                  }
                  title={
                    desktopCollapsed
                      ? UI_TEXT.expandSidebar
                      : UI_TEXT.collapseSidebar
                  }
                  className="hidden lg:flex w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
                >
                  {desktopCollapsed ? (
                    <PanelLeftOpen className="w-4 h-4" aria-hidden />
                  ) : (
                    <PanelLeftClose className="w-4 h-4" aria-hidden />
                  )}
                </button>
              </>
            )}

            <div className="flex items-center gap-2.5 min-w-0 select-none">
              <img
                src="/images/aior-logo.png"
                alt="AIOR Operation System"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-contain bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-0.5 shrink-0"
              />
              <span className="text-xs sm:text-base font-black tracking-tight truncate notranslate" translate="no">
                AIOR Operation System
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isBlocked && (
              <SubscriptionBadge
                evaluation={subEval}
                onClick={() => setGraceModalOpen(true)}
              />
            )}

            {!isBlocked && !subEval.isInGrace && subEval.expiresLabel && (
              <div className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-400 text-[11px] sm:text-xs font-black shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span className="hidden md:inline">{UI_TEXT.nextPaymentLabel}</span>
                <span className="md:hidden">Next:</span>
                <span className="tabular-nums notranslate" translate="no">
                  {subEval.expiresLabel}
                </span>
              </div>
            )}

            {!isBlocked && (
              <button
                type="button"
                onClick={() => langState.setPromptOpen(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-bold hover:border-indigo-500/40 transition cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5 text-indigo-400" aria-hidden />
                <span>{UI_TEXT.changeLanguageBtn}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isBlocked}
              onClick={toggleTheme}
              aria-label={UI_TEXT.toggleThemeLabel}
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0 disabled:opacity-40 disabled:pointer-events-none"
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

      {/* MIDDLE WORKSPACE */}
      <div className="flex-1 flex min-h-0 pt-14 sm:pt-16 pb-14 sm:pb-16">
        {!isBlocked && (
          <aside
            className={`hidden lg:flex flex-col border-e border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel)/0.55)] transition-all duration-200 shrink-0 ${
              desktopCollapsed ? 'w-[4.5rem]' : 'w-64'
            }`}
          >
            {renderSidebarNav(desktopCollapsed)}
          </aside>
        )}

        {!isBlocked && mobileDrawerOpen && (
          <div className="fixed top-14 bottom-14 inset-x-0 z-30 lg:hidden flex">
            <div
              className="fixed top-14 bottom-14 inset-x-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[80vw] h-full bg-[rgb(var(--panel))] border-e border-[rgb(var(--line)/0.12)] flex flex-col shadow-2xl">
              <div className="h-12 px-3.5 border-b border-[rgb(var(--line)/0.08)] flex items-center justify-between shrink-0">
                <span className="text-xs font-black uppercase tracking-wider text-indigo-500">
                  {UI_TEXT.modules}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label={UI_TEXT.close}
                  className="w-7 h-7 rounded-lg bg-[rgb(var(--panel-2))] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>
              </div>
              {renderSidebarNav(false)}
            </aside>
          </div>
        )}

        <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 flex items-center justify-center">
          {loadingSub ? (
            <Loader2 className="w-6 h-6 animate-spin text-indigo-500" aria-hidden />
          ) : (
            <SubscriptionGate
              restaurant={restoRow}
              paymentHref={paymentHref}
              onLogout={handleLogout}
              loggingOut={loggingOut}
              lockOnSuspended={true}
              graceModalOpen={graceModalOpen}
              onGraceModalChange={setGraceModalOpen}
              dir={dir}
            >
              {null}
            </SubscriptionGate>
          )}
        </main>
      </div>

      {/* BOTTOM BAR */}
      <footer className="fixed bottom-0 inset-x-0 z-40 h-14 sm:h-16 border-t border-[rgb(var(--line)/0.1)] bg-[rgb(var(--panel)/0.95)] backdrop-blur-xl">
        <div className="h-full px-2.5 sm:px-6 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {restaurantLogo ? (
              <img
                src={restaurantLogo}
                alt={restaurantName}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
              />
            ) : (
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white shadow-md shadow-indigo-600/25 shrink-0">
                <ChefHat className="w-4 h-4" aria-hidden />
              </div>
            )}
            <span className="text-xs sm:text-sm font-black truncate max-w-[110px] sm:max-w-[240px]">
              {restaurantName}
            </span>
          </div>

          <div className="flex-1" aria-hidden="true" />

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              disabled={isBlocked}
              onClick={() => setProfileOpen(true)}
              aria-label={UI_TEXT.profile}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--fg))] hover:border-indigo-500/40 transition cursor-pointer shrink-0 disabled:opacity-40 disabled:pointer-events-none"
            >
              <User
                className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                aria-hidden
              />
              <span className="hidden sm:inline">{UI_TEXT.profile}</span>
            </button>

            <button
              ref={logoutBtnRef}
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label={loggingOut ? UI_TEXT.loggingOut : UI_TEXT.logout}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold bg-rose-500/10 border border-rose-500/25 text-rose-500 hover:bg-rose-500/20 transition cursor-pointer disabled:opacity-60 shrink-0"
            >
              {loggingOut ? (
                <Loader2
                  className="w-3.5 h-3.5 animate-spin shrink-0"
                  aria-hidden
                />
              ) : (
                <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden />
              )}
              <span className="hidden sm:inline">
                {loggingOut ? UI_TEXT.loggingOut : UI_TEXT.logout}
              </span>
            </button>
          </div>
        </div>
      </footer>

      <AdminLanguagePromptModal
        open={!isBlocked && langState.promptOpen}
        currentLanguage={lang}
        deviceLanguage={langState.deviceLanguage}
        saving={langState.saving}
        onSelectAndSave={async (nextLang) => {
          await langState.changeLanguage(nextLang);
          setRestoRow((prev) =>
            prev ? { ...prev, preferred_language: nextLang } : prev
          );
        }}
        onClose={() => langState.setPromptOpen(false)}
      />

      <ProfileModal
        open={!isBlocked && profileOpen}
        onClose={() => setProfileOpen(false)}
        lang={lang}
        onChangeLanguage={async (nextLang) => {
          await langState.changeLanguage(nextLang);
          setRestoRow((prev) =>
            prev ? { ...prev, preferred_language: nextLang } : prev
          );
        }}
        restaurantId={restaurantId}
        restaurantName={restaurantName}
        setRestaurantName={setRestaurantName}
        currencyCode={currencyCode}
        countryCode={countryCode}
        timezone={timezone}
        userId={userId}
        fullName={fullName}
        setFullName={setFullName}
        email={email}
        phone={phone}
        setPhone={setPhone}
      />
    </div>
  );
}