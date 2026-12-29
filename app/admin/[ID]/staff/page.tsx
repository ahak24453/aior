'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type FormEvent,
  type ChangeEvent,
} from 'react';
import Link from 'next/link';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname, useRouter } from 'next/navigation';
import ExcelJS from 'exceljs';
import {
  Users,
  UserPlus,
  CalendarRange,
  CalendarPlus,
  ClipboardCheck,
  CalendarOff,
  Timer,
  Link2,
  ExternalLink,
  Moon,
  Sun,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Save,
  Clock,
  Coffee,
  Edit3,
  Check,
  Ban,
  Eye,
  EyeOff,
  Lock,
  ArrowLeft,
  ArrowRight,
  Building2,
  Download,
  Upload,
  FileSpreadsheet,
  Printer,
  Copy,
  Search,
  DatabaseBackup,
  CreditCard,
  LogOut,
  AlertTriangle,
  Calendar,
  ImagePlus,
  ShieldCheck,
} from 'lucide-react';

type StaffRole =
  | 'chef'
  | 'waiter'
  | 'cashier'
  | 'bar'
  | 'hostess'
  | 'manager'
  | 'delivery_driver'
  | 'cleaner';
type AttendanceStatus = 'present' | 'late' | 'absent' | 'off' | 'overtime';
type DayNoteType = 'none' | 'vacation' | 'holiday' | 'day_off';
type LeaveType = 'holiday' | 'vacation';
type ApprovalStatus = 'pending' | 'approved' | 'rejected';
type PreferredLanguage = 'en' | 'fr' | 'es' | 'ru' | 'ar';
type ExportRangeMode = 'month' | 'next_week' | 'custom';
type ExportFormat = 'pdf' | 'excel';
type TemplateRangeMode =
  | 'current_month'
  | 'next_month'
  | 'current_week'
  | 'next_week';
type ScheduleTabKey = 'current_month' | 'next_month';
type ActiveSection =
  | 'staff'
  | 'current_month'
  | 'next_month'
  | 'attendance'
  | 'leaves'
  | 'overtime';
type WeekDayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

export type SubscriptionDbStatus = 'paid' | 'unpaid' | 'suspended';
export type SubscriptionPhase = 'active' | 'grace' | 'locked';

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

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MINUTES_PER_DAY = 24 * 60;
const LANGUAGE_COOKIE_NAME = 'restaurant_preferred_lang';
const MAX_EXCEL_BYTES = 10 * 1024 * 1024;
const TEMPLATES_BUCKET = 'templates';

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

export function evaluateSubscription(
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

function normalizeDbLanguage(val: unknown): PreferredLanguage {
  if (typeof val !== 'string') return 'en';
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
  return 'en';
}

function readLanguageCookie(): PreferredLanguage | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${LANGUAGE_COOKIE_NAME}=`));
  if (!match) return null;
  const raw = decodeURIComponent(match.split('=').slice(1).join('='));
  return normalizeDbLanguage(raw);
}

function syncTranslationCookies(lang: PreferredLanguage): void {
  if (typeof document === 'undefined') return;
  const maxAge = 60 * 60 * 24 * 365;
  document.cookie = `${LANGUAGE_COOKIE_NAME}=${encodeURIComponent(
    lang
  )}; path=/; max-age=${maxAge}; SameSite=Lax`;

  const host = window.location.hostname;
  if (lang === 'en') {
    document.cookie = 'googtrans=; path=/; max-age=0; SameSite=Lax';
    if (host) {
      document.cookie = `googtrans=; path=/; domain=${host}; max-age=0; SameSite=Lax`;
    }
  } else {
    const googValue = `/en/${lang}`;
    document.cookie = `googtrans=${googValue}; path=/; max-age=${maxAge}; SameSite=Lax`;
    if (host) {
      document.cookie = `googtrans=${googValue}; path=/; domain=${host}; max-age=${maxAge}; SameSite=Lax`;
    }
  }

  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
}

function isSafeImageUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const clean = url.trim();
  return (
    clean.startsWith('https://') ||
    clean.startsWith('http://') ||
    clean.startsWith('/') ||
    clean.startsWith('data:image/')
  );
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
      <span className="tabular-nums whitespace-nowrap">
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
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl border border-amber-400/35 bg-[#0d1019] p-5 sm:p-6 shadow-2xl space-y-4 text-[#f4f6fa]"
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
              <span className="font-black tabular-nums">
                {evaluation.expiresLabel}
              </span>
            </div>
          )}
          {evaluation.graceLabel && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-amber-300 font-bold">
                {SUBSCRIPTION_TEXT.graceEndsLabel}
              </span>
              <span className="font-black text-amber-300 tabular-nums">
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
      className="mx-auto w-full max-w-2xl px-4 py-10 sm:py-16 text-[#f4f6fa]"
    >
      <section
        role="alert"
        className="rounded-3xl border border-rose-500/35 bg-[#0d1019] p-5 sm:p-8 shadow-2xl space-y-6"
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
            <span className="font-black text-rose-400 uppercase notranslate">
              {evaluation.status}
            </span>
          </div>
          <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5">
            <span className="block text-[#98a1b2] font-bold mb-1">
              {SUBSCRIPTION_TEXT.lockedGraceDateLabel}
            </span>
            <span className="font-black tabular-nums flex items-center gap-1.5">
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

interface WorkingDayConfig {
  open?: string;
  close?: string;
  is_open?: boolean;
}

interface RestaurantMeta {
  name: string;
  logo_url: string | null;
  timezone: string;
  preferred_language: PreferredLanguage;
  working_hours?: Partial<Record<WeekDayKey, WorkingDayConfig>> | null;
  duty_hours?: number;
  subscription_status?: SubscriptionDbStatus;
  subscription_expires_at?: string | null;
  grace_period_started_at?: string | null;
  payment_proof_url?: string | null;
}

interface StaffMember {
  id: string;
  restaurant_id: string;
  full_name: string;
  role: StaffRole;
  phone: string | null;
  username: string;
  password_plain: string;
  is_active: boolean;
  preferred_language?: PreferredLanguage;
}

interface AttendanceRecord {
  id: string;
  restaurant_id: string;
  staff_id: string;
  work_date: string;
  status: AttendanceStatus;
  check_in: string | null;
  check_out: string | null;
  notes: string | null;
  late_minutes?: number;
  overtime_minutes?: number;
}

interface ParsedAttendanceMeta {
  breakMinutes: number;
  textNote: string;
  overtimeDecision?: 'approved' | 'declined';
}

interface MonthlyScheduleRow {
  id?: string;
  restaurant_id: string;
  staff_id: string;
  work_date: string;
  day_of_week: WeekDayKey;
  start_time: string | null;
  end_time: string | null;
  is_day_off_or_leave: boolean;
  day_note_type: DayNoteType;
  owner_note: string | null;
}

interface LeaveHolidayRow {
  id: string;
  restaurant_id: string;
  staff_id: string;
  leave_type: LeaveType;
  date_from: string;
  date_to: string;
  reason: string | null;
  approval_status: ApprovalStatus;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

interface MonthDayMeta {
  isoDate: string;
  dayOfMonth: number;
  dayKey: WeekDayKey;
  shortLabel: string;
}

interface CellDraft {
  start_time: string;
  end_time: string;
  is_day_off_or_leave: boolean;
  day_note_type: DayNoteType;
  owner_note: string;
}

interface ApprovedLeaveLock {
  noteType: 'vacation' | 'holiday';
  reason: string;
  dateFrom: string;
  dateTo: string;
}

interface LockedSkipDetail {
  staffId: string;
  staffName: string;
  isoDate: string;
  noteType: 'vacation' | 'holiday';
  reason: string;
  attemptedValue: string;
}

interface AppliedImportDetail {
  staffId: string;
  staffName: string;
  isoDate: string;
  summary: string;
}

type SkippedReasonKind = 'past_or_today' | 'approved_leave' | 'invalid_shift';

interface SkippedImportDetail {
  staffId: string;
  staffName: string;
  isoDate: string;
  reasonKind: SkippedReasonKind;
  attemptedValue: string;
}

interface UploadSummaryModalState {
  appliedCount: number;
  matchedMembersCount: number;
  savedToDb: boolean;
  appliedDetails: AppliedImportDetail[];
  skippedDetails: SkippedImportDetail[];
  lockedDetails: LockedSkipDetail[];
}

interface OvertimeCandidate {
  record: AttendanceRecord;
  staff: StaffMember;
  scheduledEnd: string;
  actualCheckOut: string;
  overtimeMinutes: number;
  decision: 'pending' | 'approved' | 'declined';
}

const ROLE_ORDER: StaffRole[] = [
  'manager',
  'chef',
  'waiter',
  'cashier',
  'bar',
  'hostess',
  'delivery_driver',
  'cleaner',
];

function normalizeStaffRole(role: unknown): StaffRole {
  const raw = String(role || '').trim().toLowerCase();
  if (raw === 'host') return 'hostess';
  if (raw === 'delivery') return 'delivery_driver';
  if ((ROLE_ORDER as string[]).includes(raw)) {
    return raw as StaffRole;
  }
  return 'waiter';
}

function normalizeDutyHours(val: unknown): number {
  const num = Number(val);
  if (Number.isFinite(num) && num > 0 && num <= 24) {
    return num;
  }
  return 8;
}

function formatMinutesToHhMm(totalMinutes: number): string {
  const wrapped =
    ((Math.round(totalMinutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) %
    MINUTES_PER_DAY;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function parseTimeToMinutes(hhmm: string | null): number | null {
  if (!hhmm) return null;
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (
    Number.isNaN(h) ||
    Number.isNaN(min) ||
    h < 0 ||
    h > 23 ||
    min < 0 ||
    min > 59
  ) {
    return null;
  }
  return h * 60 + min;
}

function isValidShiftRange(startHhMm: string, endHhMm: string): boolean {
  const s = parseTimeToMinutes(startHhMm);
  const e = parseTimeToMinutes(endHhMm);
  if (s === null || e === null) return false;
  return s !== e;
}

function isOvernightShift(startHhMm: string, endHhMm: string): boolean {
  const s = parseTimeToMinutes(startHhMm);
  const e = parseTimeToMinutes(endHhMm);
  if (s === null || e === null) return false;
  return e < s;
}

function computeEndTimeFromDutyHours(
  startHhMm: string,
  dutyHours: number,
  maxCloseHhMm?: string | null
): string {
  const startMin = parseTimeToMinutes(startHhMm) ?? 9 * 60;
  const dutyMin = Math.round(normalizeDutyHours(dutyHours) * 60);
  const effectiveDutyMin = Math.min(dutyMin, MINUTES_PER_DAY - 1);

  if (maxCloseHhMm) {
    const rawCloseMin = parseTimeToMinutes(maxCloseHhMm);
    if (rawCloseMin !== null && rawCloseMin !== startMin) {
      const closeDuration =
        rawCloseMin > startMin
          ? rawCloseMin - startMin
          : MINUTES_PER_DAY - startMin + rawCloseMin;
      return formatMinutesToHhMm(
        startMin + Math.min(effectiveDutyMin, closeDuration)
      );
    }
  }

  return formatMinutesToHhMm(startMin + effectiveDutyMin);
}

const UI_COPY = {
  pageTitle: 'Staff Management',
  back: 'Back',
  teamPortalLink: 'Copy Team Portal Link',
  teamPortal: 'Team Portal',
  addTeam: 'Add Team Member',
  staffTab: 'Staff Management',
  scheduleSuffix: 'Schedule',
  addScheduleBtn: 'Add Schedule',
  addingScheduleBtn: 'Creating Schedule...',
  scheduleCreatedForAll:
    'Full schedule created in the database for all staff in this restaurant.',
  backupModalTitle: 'Monthly Backup Reminder',
  backupModalBody:
    'Important: After the 8th of every month, previous month data is automatically deleted from the database, so you must keep a backup of your Schedule and Attendance.',
  backupDownloadSchedule: 'Download Schedule (Excel)',
  backupDownloadAttendancePdf: 'Download Attendance (PDF)',
  backupDownloadAttendanceExcel: 'Download Attendance (Excel)',
  attendanceTab: 'Attendance',
  leavesTab: 'Leaves & Holidays',
  overtimeTab: 'Extra time Approval',
  overtimeTitle: 'Extra time Approval',
  overtimeSubtitle:
    'Staff and dates where check-out exceeded the scheduled shift end.',
  noOvertime: 'No overtime records pending review.',
  scheduledEnd: 'Scheduled End',
  actualCheckOut: 'Actual Check-out',
  extraTime: 'Extra Time',
  approvedExtraHour: 'Approved extra hour',
  declinedExtraHours: 'Declined extra hours',
  overtimeApprovedMsg: 'Extra time approved without changing check-out.',
  overtimeDeclinedMsg:
    'Extra time declined and check-out reset to scheduled end.',
  overtimeDecisionApproved: 'Approved',
  overtimeDecisionDeclined: 'Declined',
  overtimeDecisionPending: 'Pending decision',
  overtimeUpdateFailedError: 'Failed to update overtime status.',
  statusPresent: 'Present',
  statusLate: 'Late',
  statusAbsent: 'Absent',
  statusOff: 'Off',
  statusOvertime: 'Overtime',
  loading: 'Loading records...',
  teamMembers: 'Team Members',
  searchStaffPlaceholder: 'Search staff (name, role, username...)',
  noStaff: 'No matching staff members.',
  staffId: 'Staff ID',
  copyId: 'Copy ID',
  idCopied: 'Staff ID copied.',
  role: 'Role',
  username: 'Username',
  password: 'Password',
  phoneNumber: 'Phone number',
  active: 'Active',
  inactive: 'Inactive',
  edit: 'Edit',
  remove: 'Remove',
  confirmRemove: 'Are you sure you want to remove this staff member?',
  showPassword: 'Show password',
  hidePassword: 'Hide password',
  scheduleHint: '',
  downloadTemplate: 'Download Excel Template',
  uploadSchedule: 'Upload Schedule',
  uploadingSchedule: 'Importing & saving...',
  templateModalTitle: 'Download Excel Template',
  templateCurrentWeek: 'Current Week (Mon → Sun)',
  templateNextWeek: 'Next Week (Mon → Sun)',
  downloadSchedule: 'Download Schedule',
  saveMonthlySchedule: 'Save Schedule',
  saveScheduleReminder:
    'After updating the schedule, please click Save Schedule.',
  pastOrTodayLockedMsg:
    'Past dates and today cannot be modified; changes are allowed for upcoming days only.',
  overnightHint: 'Overnight shift: finishes next day (+1d) under this business date.',
  name: 'Name',
  start: 'Start',
  finish: 'Finish',
  attendanceTitle: 'Monthly Attendance',
  attendanceHint: '',
  downloadPdf: 'Download PDF',
  allStaff: 'All Staff',
  days: 'Days',
  late: 'Late',
  early: 'Early',
  hours: 'Hours',
  dayOffOrLeaveCol: 'Day Off / Leave',
  yesLabel: 'Yes',
  noLabel: 'No',
  leavesTitle: 'Leaves & Holidays (Pending)',
  leavesHint: 'Showing pending requests exclusively.',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  vacation: 'Vacation',
  holiday: 'Holiday',
  addRequest: 'Add Request',
  reasonPlaceholder: 'Reason (optional)',
  approve: 'Approve',
  reject: 'Reject',
  status: 'Status',
  noLeaves: 'No pending leaves or holidays.',
  editMember: 'Edit Team Member',
  fullName: 'Full Name',
  activeAccount: 'Active account',
  cancel: 'Cancel',
  updateMember: 'Update Member',
  saveMember: 'Save Member',
  saveAttendance: 'Save Attendance',
  checkIn: 'Check-in',
  checkOut: 'Check-out',
  breakMin: 'Break Duration (minutes)',
  note: 'Note',
  dayOffRed: 'Day Off / Leave (Red)',
  leaveType: 'Leave / Day Off Type',
  dayOffOption: 'Day Off',
  vacationOption: 'Vacation',
  holidayOption: 'Holiday',
  apply: 'Apply',
  copied: 'Team Portal Link copied.',
  copyFailed: 'Could not copy link.',
  savedSchedule: 'Full schedule saved.',
  previousMonthPurged:
    'Previous month schedule automatically purged (Day 8+).',
  leaveApprovedSynced: 'Leave approved and synced to Monthly Schedule.',
  leaveRejected: 'Leave request rejected.',
  leaveSaved: 'Leave request saved.',
  memberAdded: 'Team member added and schedule created automatically.',
  memberUpdated: 'Team member updated successfully.',
  memberDeleted: 'Team member deleted.',
  attendanceSaved: 'Attendance record saved.',
  exportTitle: 'Download Schedule (PDF)',
  exportRange: 'Date Range',
  exportRoles: 'Roles / Categories',
  exportAllRoles: 'All',
  exportFullMonth: 'Full Month',
  exportNextWeek: 'Next Week (Mon → Sun)',
  exportCustom: 'Custom (From → To)',
  exportFrom: 'From',
  exportTo: 'To',
  exportAction: 'Download PDF',
  exportSuccess: 'Report generated successfully.',
  templateFromBucketSuccess: 'Template downloaded from templates bucket.',
  popupBlocked: 'Please allow pop-ups to print or export PDF.',
  printedAt: 'Printed At',
  reportScheduleTitle: 'Schedule',
  reportAttendanceTitle: 'Monthly Attendance Report',
  uploadModalTitle: 'Excel Schedule Import Report',
  uploadAppliedCardTitle: 'Updates Applied',
  uploadFailedCardTitle: 'Updates Not Applied',
  uploadNoApplied: 'No updates were applied.',
  uploadReasonPastOrToday: 'Past dates and today are locked for editing',
  uploadReasonApprovedLeave: 'Locked by an approved leave or holiday',
  uploadReasonInvalidShift: 'Invalid shift time format',
  uploadLockedListTitle: 'Approved Leaves / Holidays',
  uploadNoLocked: 'No conflicting approved leaves or holidays.',
  close: 'Close',
  excelNoticesTitle: 'Approved Leaves & Holidays Notices',
  excelReasonPrefix: 'Reason',
  excelFileReadError: 'Failed to read Excel file.',
  excelFileSizeError: 'Excel file exceeds the 10MB limit.',
  excelSheetError: 'Workbook does not contain a valid worksheet.',
  excelHeaderError:
    'Could not detect column headers or dates in Excel file.',
  excelExportError: 'Failed to generate Excel file.',
  missingSupabaseError: 'Database environment variables are missing.',
  loadFailedError: 'Failed to load staff data.',
  sameShiftTimeError: 'End time cannot be the same as start time.',
  requiredStaffFieldsError:
    'Please fill full name, username, and password.',
  saveScheduleFailedError: 'Failed to save monthly schedule.',
  saveLeaveFailedError: 'Failed to save leave.',
  updateLeaveFailedError: 'Failed to update leave status.',
  addMemberFailedError: 'Failed to add team member.',
  updateMemberFailedError: 'Failed to update team member.',
  deleteMemberFailedError: 'Failed to delete member.',
  saveAttendanceFailedError: 'Failed to save attendance.',
  invalidDateRangeError: 'Invalid custom date range.',
  dayLabel: 'Day',
  dateLabel: 'Date',
  toggleThemeAria: 'Toggle theme',
  sectionsNavAria: 'Sections',
  filterAttendanceAria: 'Filter attendance by staff',
  roleChef: 'Chef',
  roleWaiter: 'Waiter',
  roleCashier: 'Cashier',
  roleBar: 'Bar',
  roleManager: 'Manager',
  roleDelivery: 'Delivery Driver',
  roleCleaner: 'Cleaner',
  roleHostess: 'Hostess',
} as const;

type UiCopy = typeof UI_COPY;

const WEEK_DAYS: { key: WeekDayKey; short: string }[] = [
  { key: 'monday', short: 'Mon' },
  { key: 'tuesday', short: 'Tue' },
  { key: 'wednesday', short: 'Wed' },
  { key: 'thursday', short: 'Thu' },
  { key: 'friday', short: 'Fri' },
  { key: 'saturday', short: 'Sat' },
  { key: 'sunday', short: 'Sun' },
];

type GlobalWithSupabase = typeof globalThis & {
  __allinone_supabase__?: SupabaseClient;
};

function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const g = globalThis as GlobalWithSupabase;
  if (g.__allinone_supabase__) return g.__allinone_supabase__;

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
  g.__allinone_supabase__ = client;
  return client;
}

function getRoleLabel(role: StaffRole, t: UiCopy): string {
  const normalized = normalizeStaffRole(role);
  if (normalized === 'manager') return t.roleManager;
  if (normalized === 'chef') return t.roleChef;
  if (normalized === 'cashier') return t.roleCashier;
  if (normalized === 'bar') return t.roleBar;
  if (normalized === 'delivery_driver') return t.roleDelivery;
  if (normalized === 'cleaner') return t.roleCleaner;
  if (normalized === 'hostess') return t.roleHostess;
  return t.roleWaiter;
}

function getStatusLabel(status: AttendanceStatus, t: UiCopy): string {
  if (status === 'present') return t.statusPresent;
  if (status === 'late') return t.statusLate;
  if (status === 'absent') return t.statusAbsent;
  if (status === 'off') return t.statusOff;
  return t.statusOvertime;
}

function getMonthTitleEnglish(year: number, month: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    }).format(new Date(Date.UTC(year, month - 1, 1)));
  } catch {
    return `${year}-${String(month).padStart(2, '0')}`;
  }
}

function getMonthNameEnglish(year: number, month: number): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'long',
    }).format(new Date(Date.UTC(year, month - 1, 1)));
  } catch {
    return String(month);
  }
}

function formatLongDate(isoDate: string): string {
  try {
    const dt = new Date(`${isoDate}T00:00:00Z`);
    return new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(dt);
  } catch {
    return isoDate;
  }
}

function formatShortDayHeader(isoDate: string): string {
  try {
    const dt = new Date(`${isoDate}T00:00:00Z`);
    const weekday = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      weekday: 'long',
    }).format(dt);
    const day = dt.getUTCDate();
    const month = new Intl.DateTimeFormat('en-US', {
      timeZone: 'UTC',
      month: 'short',
    }).format(dt);
    return `${weekday} ${day} ${month}`;
  } catch {
    return isoDate;
  }
}

function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12) + 1;
  return { year: nextYear, month: nextMonth };
}

function getZonedDateParts(timeZone: string): {
  year: number;
  month: number;
  day: number;
  isoDate: string;
} {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: getSafeTimezone(timeZone),
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);

    const year =
      Number(parts.find((p) => p.type === 'year')?.value) ||
      now.getUTCFullYear();
    const month =
      Number(parts.find((p) => p.type === 'month')?.value) ||
      now.getUTCMonth() + 1;
    const day =
      Number(parts.find((p) => p.type === 'day')?.value) || now.getUTCDate();

    return {
      year,
      month,
      day,
      isoDate: `${year}-${String(month).padStart(2, '0')}-${String(
        day
      ).padStart(2, '0')}`,
    };
  } catch {
    const year = now.getUTCFullYear();
    const month = now.getUTCMonth() + 1;
    const day = now.getUTCDate();
    return {
      year,
      month,
      day,
      isoDate: `${year}-${String(month).padStart(2, '0')}-${String(
        day
      ).padStart(2, '0')}`,
    };
  }
}

function buildMonthDays(year: number, month: number): MonthDayMeta[] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const list: MonthDayMeta[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(Date.UTC(year, month - 1, d));
    const jsDay = dt.getUTCDay();
    const mondayIdx = jsDay === 0 ? 6 : jsDay - 1;
    const dayMeta = WEEK_DAYS[mondayIdx];

    list.push({
      isoDate: `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(
        2,
        '0'
      )}`,
      dayOfMonth: d,
      dayKey: dayMeta.key,
      shortLabel: dayMeta.short,
    });
  }
  return list;
}

function enumerateIsoDatesInRange(
  dateFrom: string,
  dateTo: string
): { isoDate: string; dayKey: WeekDayKey }[] {
  const start = Date.parse(`${dateFrom}T00:00:00Z`);
  const end = Date.parse(`${dateTo}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return [];

  const result: { isoDate: string; dayKey: WeekDayKey }[] = [];
  const maxDays = 180;

  for (
    let ts = start, count = 0;
    ts <= end && count < maxDays;
    ts += MS_PER_DAY, count++
  ) {
    const dt = new Date(ts);
    const isoDate = dt.toISOString().slice(0, 10);
    const jsDay = dt.getUTCDay();
    const mondayIdx = jsDay === 0 ? 6 : jsDay - 1;
    result.push({ isoDate, dayKey: WEEK_DAYS[mondayIdx].key });
  }
  return result;
}

function enumerateDaysBetween(fromIso: string, toIso: string): MonthDayMeta[] {
  return enumerateIsoDatesInRange(fromIso, toIso).map((item) => {
    const dayOfMonth = Number(item.isoDate.slice(8, 10)) || 1;
    const meta = WEEK_DAYS.find((w) => w.key === item.dayKey) ?? WEEK_DAYS[0];
    return {
      isoDate: item.isoDate,
      dayOfMonth,
      dayKey: meta.key,
      shortLabel: meta.short,
    };
  });
}

function addDaysIso(isoDate: string, days: number): string {
  const base = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(base)) return isoDate;
  return new Date(base + days * MS_PER_DAY).toISOString().slice(0, 10);
}

function getCurrentWeekMondayToSundayRange(isoDate: string): {
  from: string;
  to: string;
} {
  const ts = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(ts)) return { from: isoDate, to: addDaysIso(isoDate, 6) };
  const jsDay = new Date(ts).getUTCDay();
  const offsetFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  const from = addDaysIso(isoDate, -offsetFromMonday);
  const to = addDaysIso(from, 6);
  return { from, to };
}

function getNextWeekMondayToSundayRange(isoDate: string): {
  from: string;
  to: string;
} {
  const ts = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(ts)) return { from: isoDate, to: addDaysIso(isoDate, 6) };
  const jsDay = new Date(ts).getUTCDay();
  const daysUntilNextMonday = jsDay === 0 ? 1 : 8 - jsDay;
  const from = addDaysIso(isoDate, daysUntilNextMonday);
  const to = addDaysIso(from, 6);
  return { from, to };
}

function normalizeHhMm(raw: string): string | null {
  const clean = raw.trim();
  const m = clean.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function extractExcelCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return String(value);
  }
  if (value instanceof Date) {
    if (value.getUTCFullYear() <= 1901) {
      const h = String(value.getUTCHours()).padStart(2, '0');
      const m = String(value.getUTCMinutes()).padStart(2, '0');
      return `${h}:${m}`;
    }
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || '').join('');
    }
    if (
      'result' in value &&
      value.result !== undefined &&
      value.result !== null
    ) {
      return String(value.result);
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
  }
  return String(value);
}

function getShiftColorArgb(startTime: string): string {
  const mins = parseTimeToMinutes(startTime) ?? 540;
  if (mins <= 540) return 'FFF4B084';
  if (mins <= 780) return 'FFFFFFFF';
  if (mins <= 960) return 'FFA9D08E';
  return 'FFFFFFFF';
}

function getDayOffCode(noteType: DayNoteType): string {
  if (noteType === 'vacation') return 'VACATION';
  if (noteType === 'holiday') return 'PH';
  return 'OFF';
}

function getDayOffLabel(noteType: DayNoteType, t: UiCopy): string {
  if (noteType === 'vacation') return t.vacationOption;
  if (noteType === 'holiday') return t.holidayOption;
  return t.dayOffOption;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPrintTimestamp(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      timeZone: getSafeTimezone(timeZone),
      dateStyle: 'full',
      timeStyle: 'medium',
    }).format(new Date());
  } catch {
    return new Date().toISOString();
  }
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function tryDownloadTemplateFromBucket(params: {
  supabase: SupabaseClient | null;
  candidatePaths: string[];
  downloadFilename: string;
}): Promise<boolean> {
  const { supabase, candidatePaths, downloadFilename } = params;
  if (!supabase) return false;

  for (const path of candidatePaths) {
    try {
      const { data, error } = await supabase.storage
        .from(TEMPLATES_BUCKET)
        .download(path);
      if (!error && data) {
        const blob =
          data instanceof Blob
            ? data
            : new Blob([data], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              });
        triggerBlobDownload(blob, downloadFilename);
        return true;
      }
    } catch {
      // try next candidate path
    }
  }
  return false;
}

async function downloadHorizontalScheduleXlsx(params: {
  filename: string;
  restaurantName: string;
  days: MonthDayMeta[];
  staffList: StaffMember[];
  scheduleDrafts: Record<string, Record<string, CellDraft>>;
  approvedLeaveLocksByStaffDate: Map<string, ApprovedLeaveLock>;
  leavesList: LeaveHolidayRow[];
  t: UiCopy;
}) {
  const {
    filename,
    restaurantName,
    days,
    staffList,
    scheduleDrafts,
    approvedLeaveLocksByStaffDate,
    leavesList,
    t,
  } = params;

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Schedule', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 6 }],
  });

  const totalCols = 3 + days.length * 2;
  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF1F2937' } },
    bottom: { style: 'thin', color: { argb: 'FF1F2937' } },
    left: { style: 'thin', color: { argb: 'FF1F2937' } },
    right: { style: 'thin', color: { argb: 'FF1F2937' } },
  };
  const mediumBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'medium', color: { argb: 'FF000000' } },
    bottom: { style: 'medium', color: { argb: 'FF000000' } },
    left: { style: 'medium', color: { argb: 'FF000000' } },
    right: { style: 'medium', color: { argb: 'FF000000' } },
  };

  const bannerStartCol = Math.min(4, totalCols);
  const bannerEndCol = Math.max(bannerStartCol, totalCols - 2);
  if (bannerEndCol > bannerStartCol) {
    sheet.mergeCells(1, bannerStartCol, 1, bannerEndCol);
  }
  const titleCell = sheet.getCell(1, bannerStartCol);
  titleCell.value = `${(restaurantName || 'RESTAURANT').toUpperCase()} — ${t.reportScheduleTitle.toUpperCase()}`;
  titleCell.font = { bold: true, size: 18, color: { argb: 'FF000000' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  for (let c = bannerStartCol; c <= bannerEndCol; c++) {
    const cell = sheet.getCell(1, c);
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF00B0F0' },
    };
    cell.border = thinBorder;
  }
  sheet.getRow(1).height = 34;
  sheet.getRow(2).height = 10;

  const fromIso = days[0]?.isoDate || '';
  const toIso = days[days.length - 1]?.isoDate || '';

  const fromLabelCol = 4;
  const fromValStart = 5;
  const fromValEnd = Math.min(totalCols, 8);
  const toLabelCol = Math.max(fromValEnd + 1, totalCols - 4);
  const toValStart = Math.min(totalCols, toLabelCol + 1);
  const toValEnd = totalCols;

  if (fromLabelCol <= totalCols) {
    const fromLabelCell = sheet.getCell(3, fromLabelCol);
    fromLabelCell.value = t.exportFrom.toUpperCase();
    fromLabelCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
    fromLabelCell.alignment = { horizontal: 'center', vertical: 'middle' };
    fromLabelCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFC000' },
    };
    fromLabelCell.border = mediumBorder;

    if (fromValEnd >= fromValStart && fromValStart <= totalCols) {
      if (fromValEnd > fromValStart) {
        sheet.mergeCells(3, fromValStart, 3, fromValEnd);
      }
      const fromValCell = sheet.getCell(3, fromValStart);
      fromValCell.value = formatLongDate(fromIso);
      fromValCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
      fromValCell.alignment = { horizontal: 'center', vertical: 'middle' };
      for (let c = fromValStart; c <= fromValEnd; c++) {
        sheet.getCell(3, c).border = mediumBorder;
        sheet.getCell(3, c).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFFFFFFF' },
        };
      }
    }
  }

  if (toLabelCol < totalCols && toLabelCol > fromValEnd) {
    const toLabelCell = sheet.getCell(3, toLabelCol);
    toLabelCell.value = t.exportTo.toUpperCase();
    toLabelCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
    toLabelCell.alignment = { horizontal: 'center', vertical: 'middle' };
    toLabelCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFC000' },
    };
    toLabelCell.border = mediumBorder;

    if (toValEnd >= toValStart) {
      if (toValEnd > toValStart) {
        sheet.mergeCells(3, toValStart, 3, toValEnd);
      }
      const toValCell = sheet.getCell(3, toValStart);
      toValCell.value = formatLongDate(toIso);
      toValCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
      toValCell.alignment = { horizontal: 'center', vertical: 'middle' };
      for (let c = toValStart; c <= toValEnd; c++) {
        sheet.getCell(3, c).border = mediumBorder;
        sheet.getCell(3, c).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFFFFFFF' },
        };
      }
    }
  }
  sheet.getRow(3).height = 24;

  const metaRow = sheet.getRow(4);
  metaRow.getCell(1).value = '__META__';
  metaRow.getCell(2).value = 'ROLE';
  metaRow.getCell(3).value = 'STAFF_ID';
  days.forEach((day, idx) => {
    const startCol = 4 + idx * 2;
    metaRow.getCell(startCol).value = day.isoDate;
    metaRow.getCell(startCol + 1).value = day.isoDate;
  });
  metaRow.hidden = true;

  sheet.mergeCells(5, 1, 6, 1);
  sheet.mergeCells(5, 2, 6, 2);
  sheet.mergeCells(5, 3, 6, 3);

  sheet.getCell(5, 1).value = t.name.toUpperCase();
  sheet.getCell(5, 2).value = t.role;
  sheet.getCell(5, 3).value = t.staffId;

  [1, 2, 3].forEach((cIdx) => {
    [5, 6].forEach((rIdx) => {
      const c = sheet.getCell(rIdx, cIdx);
      c.font = { bold: true, size: 11, color: { argb: 'FF000000' } };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF00B0F0' },
      };
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      c.border = thinBorder;
    });
  });

  days.forEach((day, idx) => {
    const startCol = 4 + idx * 2;
    const endCol = startCol + 1;

    sheet.mergeCells(5, startCol, 5, endCol);
    const dayCell = sheet.getCell(5, startCol);
    dayCell.value = formatShortDayHeader(day.isoDate);
    dayCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
    dayCell.alignment = { horizontal: 'center', vertical: 'middle' };
    dayCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFDDEBF7' },
    };
    sheet.getCell(5, startCol).border = thinBorder;
    sheet.getCell(5, endCol).border = thinBorder;

    const sCell = sheet.getCell(6, startCol);
    sCell.value = t.start;
    const fCell = sheet.getCell(6, endCol);
    fCell.value = t.finish;
    [sCell, fCell].forEach((c) => {
      c.font = { bold: true, size: 9.5, color: { argb: 'FF000000' } };
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFDDEBF7' },
      };
      c.border = thinBorder;
    });
  });

  sheet.getRow(5).height = 22;
  sheet.getRow(6).height = 20;

  let currentRow = 7;

  for (const roleKey of ROLE_ORDER) {
    const roleMembers = staffList.filter(
      (m) => normalizeStaffRole(m.role) === roleKey
    );
    if (roleMembers.length === 0) continue;
    const roleBannerLabel = getRoleLabel(roleKey, t).toUpperCase();

    sheet.mergeCells(currentRow, 1, currentRow, 2);
    const leftBanner = sheet.getCell(currentRow, 1);
    leftBanner.value = roleBannerLabel;
    leftBanner.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
    leftBanner.alignment = { horizontal: 'center', vertical: 'middle' };

    if (totalCols >= 4) {
      sheet.mergeCells(currentRow, 4, currentRow, totalCols);
      const rightBanner = sheet.getCell(currentRow, 4);
      rightBanner.value = roleBannerLabel;
      rightBanner.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
      rightBanner.alignment = { horizontal: 'center', vertical: 'middle' };
    }

    for (let c = 1; c <= totalCols; c++) {
      const cell = sheet.getCell(currentRow, c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF9BC2E6' },
      };
      cell.border = thinBorder;
    }
    sheet.getRow(currentRow).height = 20;
    currentRow++;

    for (const member of roleMembers) {
      const row = sheet.getRow(currentRow);
      row.getCell(1).value = member.full_name.toUpperCase();
      row.getCell(2).value = getRoleLabel(member.role, t);
      row.getCell(3).value = member.id;

      [1, 2, 3].forEach((cIdx) => {
        const c = row.getCell(cIdx);
        c.font = {
          bold: cIdx === 1,
          size: 10,
          color: { argb: 'FF000000' },
        };
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFFFFFFF' },
        };
        c.alignment = { horizontal: 'center', vertical: 'middle' };
        c.border = thinBorder;
      });

      const firstLock = approvedLeaveLocksByStaffDate.get(
        `${member.id}__${days[0]?.isoDate}`
      );
      const isWholeRangeSameLeave =
        days.length > 0 &&
        Boolean(firstLock) &&
        days.every((d) => {
          const lk = approvedLeaveLocksByStaffDate.get(
            `${member.id}__${d.isoDate}`
          );
          return lk && lk.noteType === firstLock?.noteType;
        });

      if (isWholeRangeSameLeave && firstLock && totalCols >= 4) {
        sheet.mergeCells(currentRow, 4, currentRow, totalCols);
        const lvCell = sheet.getCell(currentRow, 4);
        lvCell.value = getDayOffCode(firstLock.noteType);
        lvCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
        lvCell.alignment = { horizontal: 'center', vertical: 'middle' };
        for (let c = 4; c <= totalCols; c++) {
          const cell = sheet.getCell(currentRow, c);
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE7E6E6' },
          };
          cell.border = thinBorder;
        }
      } else {
        days.forEach((day, dIdx) => {
          const startCol = 4 + dIdx * 2;
          const endCol = startCol + 1;

          const locked = approvedLeaveLocksByStaffDate.get(
            `${member.id}__${day.isoDate}`
          );
          const draft = scheduleDrafts[member.id]?.[day.isoDate];

          if (locked) {
            sheet.mergeCells(currentRow, startCol, currentRow, endCol);
            const cell = sheet.getCell(currentRow, startCol);
            cell.value = getDayOffCode(locked.noteType);
            cell.font = { bold: true, size: 9.5, color: { argb: 'FF000000' } };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            const bg = locked.noteType === 'holiday' ? 'FFD9E1F2' : 'FFE7E6E6';
            [startCol, endCol].forEach((cIdx) => {
              const cc = sheet.getCell(currentRow, cIdx);
              cc.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: bg },
              };
              cc.border = thinBorder;
            });
          } else if (draft?.is_day_off_or_leave) {
            sheet.mergeCells(currentRow, startCol, currentRow, endCol);
            const cell = sheet.getCell(currentRow, startCol);
            const code = getDayOffCode(draft.day_note_type || 'day_off');
            cell.value = code;
            cell.font = { bold: true, size: 9.5, color: { argb: 'FF000000' } };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            const bg =
              draft.day_note_type === 'holiday'
                ? 'FFD9E1F2'
                : draft.day_note_type === 'vacation'
                ? 'FFE7E6E6'
                : 'FFFFFF00';
            [startCol, endCol].forEach((cIdx) => {
              const cc = sheet.getCell(currentRow, cIdx);
              cc.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: bg },
              };
              cc.border = thinBorder;
            });
          } else {
            const st = draft?.start_time || '09:00';
            const en = draft?.end_time || '17:00';
            const shiftBg = getShiftColorArgb(st);

            const sCell = sheet.getCell(currentRow, startCol);
            const eCell = sheet.getCell(currentRow, endCol);
            sCell.value = st;
            eCell.value = en;

            [sCell, eCell].forEach((cc) => {
              cc.font = { bold: true, size: 9.5, color: { argb: 'FF000000' } };
              cc.alignment = { horizontal: 'center', vertical: 'middle' };
              cc.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: shiftBg },
              };
              cc.border = thinBorder;
            });
          }
        });
      }

      row.height = 20;
      currentRow++;
    }
  }

  const rangeStart = days[0]?.isoDate ?? '';
  const rangeEnd = days[days.length - 1]?.isoDate ?? '';
  const staffMap = new Map(staffList.map((s) => [s.id, s]));
  const relevantLeaves = leavesList.filter(
    (lv) =>
      lv.approval_status === 'approved' &&
      staffMap.has(lv.staff_id) &&
      (!rangeStart || lv.date_to >= rangeStart) &&
      (!rangeEnd || lv.date_from <= rangeEnd)
  );

  if (relevantLeaves.length > 0) {
    currentRow += 2;
    const noticeEndCol = Math.min(totalCols, 8);
    if (noticeEndCol > 1) {
      sheet.mergeCells(currentRow, 1, currentRow, noticeEndCol);
    }
    const nTitle = sheet.getCell(currentRow, 1);
    nTitle.value = t.excelNoticesTitle;
    nTitle.font = { bold: true, size: 11, color: { argb: 'FF9F1239' } };
    nTitle.alignment = { horizontal: 'left', vertical: 'middle' };
    currentRow++;

    relevantLeaves.forEach((lv) => {
      const r = sheet.getRow(currentRow);
      const member = staffMap.get(lv.staff_id);
      const typeLabel = lv.leave_type === 'holiday' ? t.holiday : t.vacation;
      const reasonPart = lv.reason?.trim()
        ? ` — ${t.excelReasonPrefix}: ${lv.reason.trim()}`
        : '';

      if (noticeEndCol > 1) {
        sheet.mergeCells(currentRow, 1, currentRow, noticeEndCol);
      }
      const c = r.getCell(1);
      c.value = `${member?.full_name || lv.staff_id}: ${typeLabel} (${lv.date_from} → ${lv.date_to})${reasonPart}`;
      c.font = { size: 9.5, color: { argb: 'FF881337' } };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFFF1F2' },
      };
      c.alignment = { horizontal: 'left', vertical: 'middle' };
      for (let col = 1; col <= noticeEndCol; col++) {
        sheet.getCell(currentRow, col).border = thinBorder;
      }
      r.height = 19;
      currentRow++;
    });
  }

  sheet.getColumn(1).width = 24;
  sheet.getColumn(2).width = 16;
  sheet.getColumn(3).width = 36;
  sheet.getColumn(3).hidden = true;
  for (let c = 4; c <= totalCols; c++) {
    sheet.getColumn(c).width = 10.5;
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, filename);
}

function downloadExcelXml(
  filename: string,
  sheetName: string,
  headerRows: string[][],
  tableHeaders: string[],
  dataRows: { value: string; tone?: 'off' | 'ok' | 'late'; bold?: boolean }[][]
) {
  const xmlHeader = headerRows
    .map(
      (r) =>
        `<Row>${r
          .map(
            (cell) =>
              `<Cell ss:StyleID="Meta"><Data ss:Type="String">${escapeHtml(
                cell
              )}</Data></Cell>`
          )
          .join('')}</Row>`
    )
    .join('');

  const xmlTableHeader = `<Row>${tableHeaders
    .map(
      (h) =>
        `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeHtml(
          h
        )}</Data></Cell>`
    )
    .join('')}</Row>`;

  const xmlDataRows = dataRows
    .map(
      (row) =>
        `<Row>${row
          .map((cell) => {
            const styleId =
              cell.tone === 'off'
                ? 'OffCell'
                : cell.tone === 'ok'
                ? 'OkCell'
                : cell.tone === 'late'
                ? 'LateCell'
                : cell.bold
                ? 'BoldCell'
                : 'DataCell';
            return `<Cell ss:StyleID="${styleId}"><Data ss:Type="String">${escapeHtml(
              cell.value
            )}</Data></Cell>`;
          })
          .join('')}</Row>`
    )
    .join('');

  const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Meta"><Font ss:Bold="1" ss:Size="11" ss:Color="#1E293B"/></Style>
    <Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#312E81" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
    <Style ss:ID="DataCell"><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
    <Style ss:ID="BoldCell"><Font ss:Bold="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders><Alignment ss:Horizontal="Left" ss:Vertical="Center"/></Style>
    <Style ss:ID="OffCell"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#BE123C" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
    <Style ss:ID="OkCell"><Font ss:Bold="1" ss:Color="#065F46"/><Interior ss:Color="#D1FAE5" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
    <Style ss:ID="LateCell"><Font ss:Bold="1" ss:Color="#92400E"/><Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
  </Styles>
  <Worksheet ss:Name="${escapeHtml(sheetName.slice(0, 31))}">
    <Table>
      ${xmlHeader}
      <Row/>
      ${xmlTableHeader}
      ${xmlDataRows}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([workbook], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  });
  triggerBlobDownload(blob, filename);
}

function openPrintablePdfReport(options: {
  dir: 'ltr' | 'rtl';
  orientation?: 'landscape' | 'portrait';
  restaurantName: string;
  logoUrl: string | null;
  reportTitle: string;
  rangeLabel: string;
  printedAt?: string;
  hideHeaderMeta?: boolean;
  hideFooterMeta?: boolean;
  bodyHtml?: string;
  tableHtml?: string;
}): boolean {
  const orientation = options.orientation || 'landscape';
  const win = window.open(
    '',
    '_blank',
    orientation === 'portrait'
      ? 'width=940,height=1120,noopener,noreferrer'
      : 'width=1240,height=860,noopener,noreferrer'
  );
  if (!win) return false;

  const contentHtml = options.bodyHtml ?? options.tableHtml ?? '';
  const safeLogo = isSafeImageUrl(options.logoUrl) ? options.logoUrl : null;

  const html = `<!doctype html>
<html dir="${options.dir}" translate="yes">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(options.reportTitle)} - ${escapeHtml(
    options.restaurantName
  )}</title>
  <style>
    @page { size: A4 ${orientation}; margin: 11mm; }
    * { box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .report-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 18px;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      background: #f8fafc;
      margin-bottom: 14px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img {
      width: 54px; height: 54px; object-fit: cover;
      border-radius: 12px; border: 1px solid #cbd5e1;
    }
    .brand-placeholder {
      width: 54px; height: 54px; border-radius: 12px;
      background: #4f46e5; color: #fff; font-weight: 900;
      display: flex; align-items: center; justify-content: center; font-size: 20px;
    }
    .title { font-size: 18px; font-weight: 900; margin: 0; }
    .sub { font-size: 12px; color: #475569; margin: 3px 0 0; }
    .meta { text-align: end; font-size: 11px; color: #334155; line-height: 1.65; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 12px; }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 5px 6px;
      text-align: center;
      vertical-align: middle;
      white-space: nowrap;
    }
    th { background: #312e81; color: #ffffff; font-weight: 800; }
    td.name-col { text-align: start; font-weight: 800; background: #f8fafc; }
    tr.role-row td { background: #eef2ff; color: #1e1b4b; font-weight: 900; text-align: start; }
    .off { background: #be123c; color: #ffffff; font-weight: 800; }
    .off-yellow { background: #fef08a; color: #713f12; font-weight: 800; }
    .leave-gray { background: #cbd5e1; color: #1e293b; font-weight: 800; }
    .ok { background: #dcfce7; color: #166534; font-weight: 700; }
    .late { background: #fef3c7; color: #92400e; font-weight: 700; }
    .overtime { background: #e0e7ff; color: #3730a3; font-weight: 800; }
    .absent { background: #fee2e2; color: #991b1b; font-weight: 800; }
    .staff-block {
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      overflow: hidden;
      margin-bottom: 16px;
      break-inside: avoid;
    }
    .staff-block-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 9px 12px;
      background: #eef2ff;
      border-bottom: 1px solid #cbd5e1;
      font-size: 12px;
      font-weight: 900;
      color: #1e1b4b;
    }
    .staff-block-stats {
      font-size: 10px;
      font-weight: 700;
      color: #334155;
    }
    .staff-block table { margin-bottom: 0; }
    .staff-block th, .staff-block td { white-space: normal; font-size: 9.5px; }
    .footer {
      margin-top: 12px;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="report-header">
    <div class="brand">
      ${
        safeLogo
          ? `<img src="${escapeHtml(safeLogo)}" alt="Logo" />`
          : `<div class="brand-placeholder notranslate">${escapeHtml(
              (options.restaurantName || 'R').slice(0, 1).toUpperCase()
            )}</div>`
      }
      <div>
        <h1 class="title notranslate">${escapeHtml(options.restaurantName)}</h1>
        <p class="sub">${escapeHtml(options.reportTitle)}</p>
      </div>
    </div>
    ${
      options.hideHeaderMeta
        ? ''
        : `<div class="meta">
      <div><strong>${escapeHtml(options.rangeLabel)}</strong></div>
      <div><strong>A4 ${
        orientation === 'portrait' ? 'Portrait' : 'Landscape'
      } PDF</strong></div>
    </div>`
    }
  </div>
  ${contentHtml}
  ${
    options.hideFooterMeta
      ? ''
      : `<div class="footer">
    <span class="notranslate">${escapeHtml(options.restaurantName)}</span>
    <span>${escapeHtml(options.printedAt || '')}</span>
  </div>`
  }
  <script>
    window.onload = function () {
      setTimeout(function () { window.print(); }, 250);
    };
  </script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}

function formatMinutesDuration(totalMin: number): string {
  const safe = Math.max(0, Math.round(totalMin));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function parseAttendanceNotes(notes: string | null): ParsedAttendanceMeta {
  if (!notes) return { breakMinutes: 0, textNote: '' };
  try {
    const parsed = JSON.parse(notes) as {
      break_minutes?: unknown;
      note?: unknown;
      overtime_decision?: unknown;
    };
    if (parsed && typeof parsed === 'object') {
      const br =
        typeof parsed.break_minutes === 'number' &&
        Number.isFinite(parsed.break_minutes)
          ? Math.max(0, Math.round(parsed.break_minutes))
          : 0;
      const txt = typeof parsed.note === 'string' ? parsed.note : '';
      const decision =
        parsed.overtime_decision === 'approved' ||
        parsed.overtime_decision === 'declined'
          ? parsed.overtime_decision
          : undefined;
      return { breakMinutes: br, textNote: txt, overtimeDecision: decision };
    }
  } catch {
    // plain text fallback
  }
  return { breakMinutes: 0, textNote: notes };
}

function serializeAttendanceNotes(
  breakMinutes: number,
  textNote: string,
  overtimeDecision?: 'approved' | 'declined'
): string {
  const cleanBreak = Math.max(0, Math.round(breakMinutes || 0));
  const cleanNote = textNote.trim();
  if (cleanBreak === 0 && !cleanNote && !overtimeDecision) return '';
  const payload: {
    break_minutes: number;
    note: string;
    overtime_decision?: 'approved' | 'declined';
  } = {
    break_minutes: cleanBreak,
    note: cleanNote,
  };
  if (overtimeDecision) {
    payload.overtime_decision = overtimeDecision;
  }
  return JSON.stringify(payload);
}

function formatTimeShort(hhmmss: string | null): string {
  if (!hhmmss) return '--:--';
  return hhmmss.slice(0, 5);
}

function toTimeWithSeconds(hhmm: string): string {
  const clean = hhmm.trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(clean)) return clean;
  return `${clean}:00`;
}

function buildDraftsForMonth(params: {
  staffList: StaffMember[];
  days: MonthDayMeta[];
  rows: MonthlyScheduleRow[];
  locks: Map<string, ApprovedLeaveLock>;
  workingHours?: Partial<Record<WeekDayKey, WorkingDayConfig>> | null;
  dutyHours?: number;
  preserveDrafts?: Record<string, Record<string, CellDraft>>;
  preserveDirty?: boolean;
}): Record<string, Record<string, CellDraft>> {
  const {
    staffList,
    days,
    rows,
    locks,
    workingHours,
    dutyHours,
    preserveDrafts,
    preserveDirty,
  } = params;
  const effectiveDutyHours = normalizeDutyHours(dutyHours);
  const staffIdSet = new Set(staffList.map((m) => m.id));
  const byStaffDate = new Map<string, MonthlyScheduleRow>();
  for (const row of rows) {
    if (!staffIdSet.has(row.staff_id)) continue;
    byStaffDate.set(`${row.staff_id}__${row.work_date}`, row);
  }

  const next: Record<string, Record<string, CellDraft>> = {};
  for (const member of staffList) {
    const memberMap: Record<string, CellDraft> = {};
    for (const day of days) {
      const lockedLeave = locks.get(`${member.id}__${day.isoDate}`);
      if (lockedLeave) {
        memberMap[day.isoDate] = {
          start_time: '09:00',
          end_time: computeEndTimeFromDutyHours('09:00', effectiveDutyHours),
          is_day_off_or_leave: true,
          day_note_type: lockedLeave.noteType,
          owner_note: lockedLeave.reason,
        };
        continue;
      }

      if (preserveDirty && preserveDrafts?.[member.id]?.[day.isoDate]) {
        memberMap[day.isoDate] = preserveDrafts[member.id][day.isoDate];
        continue;
      }

      const src = byStaffDate.get(`${member.id}__${day.isoDate}`);
      if (src) {
        const isOff =
          Boolean(src.is_day_off_or_leave) ||
          src.day_note_type === 'day_off' ||
          src.day_note_type === 'vacation' ||
          src.day_note_type === 'holiday';
        const st = src.start_time ? formatTimeShort(src.start_time) : '09:00';
        const en = src.end_time
          ? formatTimeShort(src.end_time)
          : computeEndTimeFromDutyHours(st, effectiveDutyHours);
        memberMap[day.isoDate] = {
          start_time: st,
          end_time: en,
          is_day_off_or_leave: isOff,
          day_note_type: isOff
            ? src.day_note_type === 'none'
              ? 'day_off'
              : src.day_note_type
            : 'none',
          owner_note: src.owner_note || '',
        };
      } else {
        const wh = workingHours?.[day.dayKey];
        const isClosed =
          wh && typeof wh.is_open === 'boolean'
            ? !wh.is_open
            : day.dayKey === 'sunday';
        const defaultStart =
          wh?.open && normalizeHhMm(wh.open)
            ? normalizeHhMm(wh.open)!
            : '09:00';
        const defaultClose =
          wh?.close && normalizeHhMm(wh.close) ? normalizeHhMm(wh.close)! : null;
        const defaultEnd = computeEndTimeFromDutyHours(
          defaultStart,
          effectiveDutyHours,
          defaultClose
        );
        memberMap[day.isoDate] = {
          start_time: defaultStart,
          end_time: defaultEnd,
          is_day_off_or_leave: isClosed,
          day_note_type: isClosed ? 'day_off' : 'none',
          owner_note: '',
        };
      }
    }
    next[member.id] = memberMap;
  }
  return next;
}

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60 transition';

export default function StaffManagementPage() {
  const params = useParams<{ ID?: string; id?: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const loadRequestRef = useRef<number>(0);
  const feedbackTimerRef = useRef<number | null>(null);

  const t = UI_COPY;

  const restaurantId = useMemo(() => {
    const rawParam = params?.ID ?? params?.id;
    if (typeof rawParam === 'string' && rawParam.trim()) {
      return decodeURIComponent(rawParam.trim());
    }
    const adminMatch = (pathname || '').match(/\/admin\/([^/]+)/i);
    if (adminMatch?.[1]) {
      return decodeURIComponent(adminMatch[1]);
    }
    return '';
  }, [params?.ID, params?.id, pathname]);

  const adminHref = useMemo(() => {
    if (!restaurantId) return '/admin';
    return `/admin/${encodeURIComponent(restaurantId)}`;
  }, [restaurantId]);

  const paymentHref = useMemo(() => {
    if (!restaurantId) return '/admin';
    return `/admin/${encodeURIComponent(restaurantId)}/payment`;
  }, [restaurantId]);

  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [origin, setOrigin] = useState<string>('');
  const [restaurantMeta, setRestaurantMeta] = useState<RestaurantMeta>({
    name: '',
    logo_url: null,
    timezone: 'Africa/Casablanca',
    preferred_language: 'en',
    working_hours: null,
    duty_hours: 8,
    subscription_status: 'paid',
    subscription_expires_at: null,
    grace_period_started_at: null,
    payment_proof_url: null,
  });

  const [graceModalOpen, setGraceModalOpen] = useState<boolean>(false);
  const [graceShownOnce, setGraceShownOnce] = useState<boolean>(false);
  const [loggingOut, setLoggingOut] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const effectiveLang: PreferredLanguage = useMemo(() => {
    const dbLang = normalizeDbLanguage(restaurantMeta.preferred_language);
    if (dbLang !== 'en') return dbLang;
    return readLanguageCookie() ?? 'en';
  }, [restaurantMeta.preferred_language]);

  const dir: 'rtl' | 'ltr' = effectiveLang === 'ar' ? 'rtl' : 'ltr';

  const [activeSection, setActiveSection] = useState<ActiveSection>('staff');

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffSearch, setStaffSearch] = useState<string>('');
  const [prevMonthSchedules, setPrevMonthSchedules] = useState<
    MonthlyScheduleRow[]
  >([]);
  const [currentMonthSchedules, setCurrentMonthSchedules] = useState<
    MonthlyScheduleRow[]
  >([]);
  const [nextMonthSchedules, setNextMonthSchedules] = useState<
    MonthlyScheduleRow[]
  >([]);
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRecord[]>([]);
  const [leavesList, setLeavesList] = useState<LeaveHolidayRow[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const [visiblePasswords, setVisiblePasswords] = useState<
    Record<string, boolean>
  >({});

  const [currentMonthDrafts, setCurrentMonthDrafts] = useState<
    Record<string, Record<string, CellDraft>>
  >({});
  const [nextMonthDrafts, setNextMonthDrafts] = useState<
    Record<string, Record<string, CellDraft>>
  >({});
  const [hasCurrentMonthUnsavedChanges, setHasCurrentMonthUnsavedChanges] =
    useState<boolean>(false);
  const [hasNextMonthUnsavedChanges, setHasNextMonthUnsavedChanges] =
    useState<boolean>(false);

  const [editingCell, setEditingCell] = useState<{
    monthTab: ScheduleTabKey;
    staffId: string;
    isoDate: string;
    dayKey: WeekDayKey;
  } | null>(null);
  const [editDraft, setEditDraft] = useState<CellDraft>({
    start_time: '09:00',
    end_time: '17:00',
    is_day_off_or_leave: false,
    day_note_type: 'none',
    owner_note: '',
  });
  const [savingSchedule, setSavingSchedule] = useState<boolean>(false);
  const [addingScheduleForTab, setAddingScheduleForTab] =
    useState<ScheduleTabKey | null>(null);
  const [uploadingSchedule, setUploadingSchedule] = useState<boolean>(false);

  const [backupModalOpen, setBackupModalOpen] = useState<boolean>(false);
  const backupShownOnMountRef = useRef<boolean>(false);

  const [templateModalOpen, setTemplateModalOpen] = useState<boolean>(false);
  const [templateMode, setTemplateMode] =
    useState<TemplateRangeMode>('current_month');
  const [downloadingTemplate, setDownloadingTemplate] = useState<boolean>(false);

  const [uploadModalState, setUploadModalState] =
    useState<UploadSummaryModalState | null>(null);

  const [downloadModalOpen, setDownloadModalOpen] = useState<boolean>(false);
  const [exportRangeMode, setExportRangeMode] =
    useState<ExportRangeMode>('month');
  const [exportFrom, setExportFrom] = useState<string>('');
  const [exportTo, setExportTo] = useState<string>('');
  const [exportRoles, setExportRoles] = useState<StaffRole[]>([
    ...ROLE_ORDER,
  ]);

  const [attendanceStaffFilter, setAttendanceStaffFilter] =
    useState<string>('all');
  const [editingAttendance, setEditingAttendance] = useState<{
    staffId: string;
    workDate: string;
    status: AttendanceStatus;
    checkIn: string;
    checkOut: string;
    breakMinutes: number;
    note: string;
  } | null>(null);
  const [savingAttendance, setSavingAttendance] = useState<boolean>(false);
  const [updatingOvertimeId, setUpdatingOvertimeId] = useState<string | null>(
    null
  );

  const [addTeamModalOpen, setAddTeamModalOpen] = useState<boolean>(false);
  const [fullName, setFullName] = useState<string>('');
  const [role, setRole] = useState<StaffRole>('waiter');
  const [phone, setPhone] = useState<string>('');
  const [username, setUsername] = useState<string>('');
  const [passwordPlain, setPasswordPlain] = useState<string>('');
  const [showAddPassword, setShowAddPassword] = useState<boolean>(false);
  const [savingMember, setSavingMember] = useState<boolean>(false);

  const [editingMember, setEditingMember] = useState<StaffMember | null>(null);
  const [showEditPassword, setShowEditPassword] = useState<boolean>(false);
  const [updatingMember, setUpdatingMember] = useState<boolean>(false);

  const [leaveStaffId, setLeaveStaffId] = useState<string>('');
  const [leaveType, setLeaveType] = useState<LeaveType>('vacation');
  const [leaveInitialStatus, setLeaveInitialStatus] =
    useState<ApprovalStatus>('pending');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [leaveReason, setLeaveReason] = useState<string>('');
  const [savingLeave, setSavingLeave] = useState<boolean>(false);
  const [updatingLeaveId, setUpdatingLeaveId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  const subscriptionEval = useMemo(
    () =>
      evaluateSubscription(
        {
          timezone: restaurantMeta.timezone,
          subscription_status: restaurantMeta.subscription_status,
          subscription_expires_at: restaurantMeta.subscription_expires_at,
          grace_period_started_at: restaurantMeta.grace_period_started_at,
          payment_proof_url: restaurantMeta.payment_proof_url,
        },
        { now: nowMs, lockOnSuspended: true }
      ),
    [restaurantMeta, nowMs]
  );

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // ignore
      }
    }
    router.push('/admin/login');
  }, [router]);

  const notify = useCallback(
    (type: 'success' | 'error' | 'warning', text: string) => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      setFeedback({ type, text });
      feedbackTimerRef.current = window.setTimeout(
        () => {
          setFeedback((cur) => (cur?.text === text ? null : cur));
          feedbackTimerRef.current = null;
        },
        type === 'warning' ? 9000 : 5000
      );
    },
    []
  );

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const triggerSaveScheduleReminder = useCallback(
    (tab: ScheduleTabKey) => {
      if (tab === 'next_month') {
        setHasNextMonthUnsavedChanges(true);
      } else {
        setHasCurrentMonthUnsavedChanges(true);
      }
      notify('warning', t.saveScheduleReminder);
    },
    [notify, t.saveScheduleReminder]
  );

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      setOrigin(window.location.origin);
    }
    try {
      const saved = localStorage.getItem('theme');
      if (saved === 'light' || saved === 'dark') setTheme(saved);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    syncTranslationCookies(effectiveLang);
  }, [theme, effectiveLang]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (subscriptionEval.isInGrace && !graceShownOnce) {
      setGraceShownOnce(true);
      setGraceModalOpen(true);
    }
  }, [subscriptionEval.isInGrace, graceShownOnce]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setBackupModalOpen(false);
      setTemplateModalOpen(false);
      setUploadModalState(null);
      setDownloadModalOpen(false);
      setEditingMember(null);
      setEditingAttendance(null);
      setEditingCell(null);
      setAddTeamModalOpen(false);
      setGraceModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('theme', next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleExportRole = (r: StaffRole) => {
    setExportRoles((prev) => {
      if (prev.includes(r)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== r);
      }
      return [...prev, r];
    });
  };

  const teamPortalUrl = useMemo(() => {
    if (!restaurantId) return '/staff';
    const rel = `/staff/${encodeURIComponent(restaurantId)}`;
    return origin ? `${origin}${rel}` : rel;
  }, [restaurantId, origin]);

  const zonedNow = useMemo(
    () => getZonedDateParts(restaurantMeta.timezone),
    [restaurantMeta.timezone]
  );

  useEffect(() => {
    setDateFrom((prev) => prev || zonedNow.isoDate);
    setDateTo((prev) => prev || zonedNow.isoDate);
  }, [zonedNow.isoDate]);

  const isDaysOneToSevenWindow = zonedNow.day >= 1 && zonedNow.day <= 7;

  useEffect(() => {
    if (
      !restaurantId ||
      subscriptionEval.isLocked ||
      backupShownOnMountRef.current
    ) {
      return;
    }
    if (zonedNow.day >= 1 && zonedNow.day <= 7) {
      backupShownOnMountRef.current = true;
      setBackupModalOpen(true);
    }
  }, [restaurantId, zonedNow.day, subscriptionEval.isLocked]);

  const isFutureScheduleDate = useCallback(
    (isoDate: string) => isoDate > zonedNow.isoDate,
    [zonedNow.isoDate]
  );

  const nextMonthYm = useMemo(
    () => shiftYearMonth(zonedNow.year, zonedNow.month, 1),
    [zonedNow.year, zonedNow.month]
  );

  const prevMonthYm = useMemo(
    () => shiftYearMonth(zonedNow.year, zonedNow.month, -1),
    [zonedNow.year, zonedNow.month]
  );

  const currentMonthEnglish = useMemo(
    () => getMonthNameEnglish(zonedNow.year, zonedNow.month),
    [zonedNow.year, zonedNow.month]
  );

  const nextMonthEnglish = useMemo(
    () => getMonthNameEnglish(nextMonthYm.year, nextMonthYm.month),
    [nextMonthYm.year, nextMonthYm.month]
  );

  const currentMonthTabLabel = `${currentMonthEnglish} ${t.scheduleSuffix}`;
  const nextMonthTabLabel = `${nextMonthEnglish} ${t.scheduleSuffix}`;
  const addNextMonthScheduleLabel = `Add ${nextMonthEnglish} Schedule`;

  useEffect(() => {
    const nextWeek = getNextWeekMondayToSundayRange(zonedNow.isoDate);
    setExportFrom((prev) => prev || nextWeek.from);
    setExportTo((prev) => prev || nextWeek.to);
  }, [zonedNow.isoDate]);

  const monthDays = useMemo(
    () => buildMonthDays(zonedNow.year, zonedNow.month),
    [zonedNow.year, zonedNow.month]
  );

  const nextMonthDays = useMemo(
    () => buildMonthDays(nextMonthYm.year, nextMonthYm.month),
    [nextMonthYm.year, nextMonthYm.month]
  );

  const monthStartIso =
    monthDays[0]?.isoDate ??
    `${zonedNow.year}-${String(zonedNow.month).padStart(2, '0')}-01`;
  const monthEndIso = monthDays[monthDays.length - 1]?.isoDate ?? monthStartIso;

  const nextMonthStartIso =
    nextMonthDays[0]?.isoDate ??
    `${nextMonthYm.year}-${String(nextMonthYm.month).padStart(2, '0')}-01`;
  const nextMonthEndIso =
    nextMonthDays[nextMonthDays.length - 1]?.isoDate ?? nextMonthStartIso;

  const prevMonthDays = useMemo(
    () => buildMonthDays(prevMonthYm.year, prevMonthYm.month),
    [prevMonthYm.year, prevMonthYm.month]
  );
  const prevMonthStartIso =
    prevMonthDays[0]?.isoDate ??
    `${prevMonthYm.year}-${String(prevMonthYm.month).padStart(2, '0')}-01`;
  const prevMonthEndIso =
    prevMonthDays[prevMonthDays.length - 1]?.isoDate ?? prevMonthStartIso;

  const monthTitle = useMemo(
    () => getMonthTitleEnglish(zonedNow.year, zonedNow.month),
    [zonedNow.year, zonedNow.month]
  );

  const nextMonthTitle = useMemo(
    () => getMonthTitleEnglish(nextMonthYm.year, nextMonthYm.month),
    [nextMonthYm.year, nextMonthYm.month]
  );

  const activeScheduleTab: ScheduleTabKey =
    activeSection === 'next_month' ? 'next_month' : 'current_month';

  const activeDays =
    activeScheduleTab === 'next_month' ? nextMonthDays : monthDays;
  const activeDrafts =
    activeScheduleTab === 'next_month' ? nextMonthDrafts : currentMonthDrafts;
  const activeMonthTitle =
    activeScheduleTab === 'next_month' ? nextMonthTitle : monthTitle;
  const activeRangeStart =
    activeScheduleTab === 'next_month' ? nextMonthStartIso : monthStartIso;
  const activeRangeEnd =
    activeScheduleTab === 'next_month' ? nextMonthEndIso : monthEndIso;

  const hasCurrentOrPrevMonthScheduleInDb =
    currentMonthSchedules.length > 0 || prevMonthSchedules.length > 0;

  const currentMonthDownloadBlinkCls =
    isDaysOneToSevenWindow && hasCurrentOrPrevMonthScheduleInDb
      ? 'save-schedule-blink'
      : '';

  const attendancePdfBlinkCls =
    isDaysOneToSevenWindow &&
    (attendanceRows.length > 0 || hasCurrentOrPrevMonthScheduleInDb)
      ? 'save-schedule-blink'
      : '';

  const nextMonthDownloadBlinkCls = hasNextMonthUnsavedChanges
    ? 'save-schedule-blink'
    : '';

  const isCurrentMonthScheduleMissing = useMemo(() => {
    if (staffList.length === 0) return false;
    const staffWithRows = new Set(
      currentMonthSchedules
        .filter((r) => r.restaurant_id === restaurantId)
        .map((r) => r.staff_id)
    );
    return staffList.some((m) => !staffWithRows.has(m.id));
  }, [staffList, currentMonthSchedules, restaurantId]);

  const isNextMonthScheduleMissing = useMemo(() => {
    if (staffList.length === 0) return false;
    const staffWithRows = new Set(
      nextMonthSchedules
        .filter((r) => r.restaurant_id === restaurantId)
        .map((r) => r.staff_id)
    );
    return staffList.some((m) => !staffWithRows.has(m.id));
  }, [staffList, nextMonthSchedules, restaurantId]);

  const showAddScheduleButton =
    activeScheduleTab === 'next_month'
      ? isNextMonthScheduleMissing
      : isCurrentMonthScheduleMissing;

  const loadAllData = useCallback(async () => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', UI_COPY.missingSupabaseError);
      return;
    }

    const reqId = ++loadRequestRef.current;
    setLoading(true);
    try {
      const restRes = await supabase
        .from('restaurants')
        .select(
          'name, logo_url, timezone, preferred_language, working_hours, duty_hours, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url'
        )
        .eq('id', restaurantId)
        .maybeSingle();

      if (reqId !== loadRequestRef.current) return;

      let resolvedTimezone = restaurantMeta.timezone || 'Africa/Casablanca';
      let subStatus: SubscriptionDbStatus = 'paid';
      let expiresAt: string | null = null;
      let graceStartedAt: string | null = null;
      let proofUrl: string | null = null;

      if (restRes.data) {
        const dbLang = normalizeDbLanguage(restRes.data.preferred_language);
        resolvedTimezone = getSafeTimezone(restRes.data.timezone);
        subStatus = normalizeSubscriptionStatus(
          restRes.data.subscription_status
        );
        expiresAt = restRes.data.subscription_expires_at
          ? String(restRes.data.subscription_expires_at)
          : null;
        graceStartedAt = restRes.data.grace_period_started_at
          ? String(restRes.data.grace_period_started_at)
          : null;
        proofUrl = restRes.data.payment_proof_url
          ? String(restRes.data.payment_proof_url)
          : null;

        setRestaurantMeta({
          name: String(restRes.data.name || ''),
          logo_url: restRes.data.logo_url
            ? String(restRes.data.logo_url)
            : null,
          timezone: resolvedTimezone,
          preferred_language: dbLang,
          working_hours:
            (restRes.data.working_hours as Partial<
              Record<WeekDayKey, WorkingDayConfig>
            > | null) ?? null,
          duty_hours: normalizeDutyHours(restRes.data.duty_hours),
          subscription_status: subStatus,
          subscription_expires_at: expiresAt,
          grace_period_started_at: graceStartedAt,
          payment_proof_url: proofUrl,
        });
        syncTranslationCookies(dbLang);
      }

      const subEval = evaluateSubscription(
        {
          timezone: resolvedTimezone,
          subscription_status: subStatus,
          subscription_expires_at: expiresAt,
          grace_period_started_at: graceStartedAt,
          payment_proof_url: proofUrl,
        },
        { now: Date.now(), lockOnSuspended: true }
      );

      if (subEval.isLocked) {
        return;
      }

      const [
        staffRes,
        prevSchedRes,
        currSchedRes,
        nextSchedRes,
        attRes,
        leavesRes,
      ] = await Promise.all([
        supabase
          .from('restaurant_staff')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .order('full_name', { ascending: true }),
        supabase
          .from('staff_monthly_schedules')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .gte('work_date', prevMonthStartIso)
          .lte('work_date', prevMonthEndIso),
        supabase
          .from('staff_monthly_schedules')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .gte('work_date', monthStartIso)
          .lte('work_date', monthEndIso),
        supabase
          .from('staff_monthly_schedules')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .gte('work_date', nextMonthStartIso)
          .lte('work_date', nextMonthEndIso),
        supabase
          .from('staff_attendance')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .order('work_date', { ascending: false }),
        supabase
          .from('staff_leaves_holidays')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .order('created_at', { ascending: false }),
      ]);

      if (reqId !== loadRequestRef.current) return;

      if (staffRes.error) throw staffRes.error;
      if (prevSchedRes.error) throw prevSchedRes.error;
      if (currSchedRes.error) throw currSchedRes.error;
      if (nextSchedRes.error) throw nextSchedRes.error;
      if (attRes.error) throw attRes.error;
      if (leavesRes.error) throw leavesRes.error;

      const members = ((staffRes.data ?? []) as StaffMember[])
        .filter((m) => m.restaurant_id === restaurantId)
        .map((m) => ({
          ...m,
          role: normalizeStaffRole(m.role),
        }));
      const memberIds = new Set(members.map((m) => m.id));

      setStaffList(members);
      setPrevMonthSchedules(
        ((prevSchedRes.data ?? []) as MonthlyScheduleRow[]).filter(
          (r) => r.restaurant_id === restaurantId && memberIds.has(r.staff_id)
        )
      );
      setCurrentMonthSchedules(
        ((currSchedRes.data ?? []) as MonthlyScheduleRow[]).filter(
          (r) => r.restaurant_id === restaurantId && memberIds.has(r.staff_id)
        )
      );
      setNextMonthSchedules(
        ((nextSchedRes.data ?? []) as MonthlyScheduleRow[]).filter(
          (r) => r.restaurant_id === restaurantId && memberIds.has(r.staff_id)
        )
      );
      setAttendanceRows(
        ((attRes.data ?? []) as AttendanceRecord[]).filter(
          (r) => r.restaurant_id === restaurantId
        )
      );
      setLeavesList(
        ((leavesRes.data ?? []) as LeaveHolidayRow[]).filter(
          (r) => r.restaurant_id === restaurantId
        )
      );
      setLeaveStaffId((prev) =>
        members.some((m) => m.id === prev) ? prev : members[0]?.id || ''
      );
    } catch (err) {
      if (reqId !== loadRequestRef.current) return;
      const msg =
        (err as { message?: string })?.message || UI_COPY.loadFailedError;
      notify('error', msg);
    } finally {
      if (reqId === loadRequestRef.current) {
        setLoading(false);
      }
    }
  }, [
    restaurantId,
    prevMonthStartIso,
    prevMonthEndIso,
    monthStartIso,
    monthEndIso,
    nextMonthStartIso,
    nextMonthEndIso,
    notify,
    restaurantMeta.timezone,
  ]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  useEffect(() => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`restaurant-meta-${restaurantId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'restaurants',
          filter: `id=eq.${restaurantId}`,
        },
        (payload) => {
          const row = payload.new as Partial<RestaurantMeta> | undefined;
          if (!row) return;
          const nextLang = row.preferred_language
            ? normalizeDbLanguage(row.preferred_language)
            : undefined;
          if (nextLang) {
            syncTranslationCookies(nextLang);
          }
          setRestaurantMeta((prev) => ({
            name: typeof row.name === 'string' ? row.name : prev.name,
            logo_url:
              row.logo_url !== undefined ? row.logo_url : prev.logo_url,
            timezone:
              typeof row.timezone === 'string'
                ? getSafeTimezone(row.timezone)
                : prev.timezone,
            preferred_language: nextLang ?? prev.preferred_language,
            working_hours:
              row.working_hours !== undefined
                ? row.working_hours
                : prev.working_hours,
            duty_hours:
              row.duty_hours !== undefined
                ? normalizeDutyHours(row.duty_hours)
                : prev.duty_hours,
            subscription_status: row.subscription_status
              ? normalizeSubscriptionStatus(row.subscription_status)
              : prev.subscription_status,
            subscription_expires_at:
              row.subscription_expires_at !== undefined
                ? row.subscription_expires_at
                : prev.subscription_expires_at,
            grace_period_started_at:
              row.grace_period_started_at !== undefined
                ? row.grace_period_started_at
                : prev.grace_period_started_at,
            payment_proof_url:
              row.payment_proof_url !== undefined
                ? row.payment_proof_url
                : prev.payment_proof_url,
          }));
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [restaurantId]);

  const filteredStaffList = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return staffList;
    return staffList.filter((m) =>
      [m.full_name, m.role, m.username, m.phone || '', m.id]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [staffList, staffSearch]);

  const approvedLeaveLocksByStaffDate = useMemo(() => {
    const map = new Map<string, ApprovedLeaveLock>();
    for (const lv of leavesList) {
      if (lv.approval_status !== 'approved') continue;
      const dates = enumerateIsoDatesInRange(lv.date_from, lv.date_to);
      const noteType: 'vacation' | 'holiday' =
        lv.leave_type === 'holiday' ? 'holiday' : 'vacation';
      const reason =
        lv.reason?.trim() || (noteType === 'holiday' ? t.holiday : t.vacation);
      for (const d of dates) {
        map.set(`${lv.staff_id}__${d.isoDate}`, {
          noteType,
          reason,
          dateFrom: lv.date_from,
          dateTo: lv.date_to,
        });
      }
    }
    return map;
  }, [leavesList, t.holiday, t.vacation]);

  useEffect(() => {
    setCurrentMonthDrafts((prev) =>
      buildDraftsForMonth({
        staffList,
        days: monthDays,
        rows: currentMonthSchedules,
        locks: approvedLeaveLocksByStaffDate,
        workingHours: restaurantMeta.working_hours,
        dutyHours: restaurantMeta.duty_hours,
        preserveDrafts: prev,
        preserveDirty: hasCurrentMonthUnsavedChanges,
      })
    );
  }, [
    staffList,
    monthDays,
    currentMonthSchedules,
    approvedLeaveLocksByStaffDate,
    restaurantMeta.working_hours,
    restaurantMeta.duty_hours,
    hasCurrentMonthUnsavedChanges,
  ]);

  useEffect(() => {
    setNextMonthDrafts((prev) =>
      buildDraftsForMonth({
        staffList,
        days: nextMonthDays,
        rows: nextMonthSchedules,
        locks: approvedLeaveLocksByStaffDate,
        workingHours: restaurantMeta.working_hours,
        dutyHours: restaurantMeta.duty_hours,
        preserveDrafts: prev,
        preserveDirty: hasNextMonthUnsavedChanges,
      })
    );
  }, [
    staffList,
    nextMonthDays,
    nextMonthSchedules,
    approvedLeaveLocksByStaffDate,
    restaurantMeta.working_hours,
    restaurantMeta.duty_hours,
    hasNextMonthUnsavedChanges,
  ]);

  const scheduleByStaffDate = useMemo(() => {
    const map = new Map<string, MonthlyScheduleRow>();
    for (const row of currentMonthSchedules) {
      map.set(`${row.staff_id}__${row.work_date}`, row);
    }
    for (const row of nextMonthSchedules) {
      map.set(`${row.staff_id}__${row.work_date}`, row);
    }
    return map;
  }, [currentMonthSchedules, nextMonthSchedules]);

  const purgePreviousMonthFromDay8 = useCallback(
    async (supabase: SupabaseClient): Promise<boolean> => {
      if (!restaurantId || zonedNow.day < 8) return false;
      const { error } = await supabase
        .from('staff_monthly_schedules')
        .delete()
        .eq('restaurant_id', restaurantId)
        .gte('work_date', prevMonthStartIso)
        .lte('work_date', prevMonthEndIso);
      if (error) throw error;
      return true;
    },
    [restaurantId, zonedNow.day, prevMonthStartIso, prevMonthEndIso]
  );

  const buildScheduleRowsForStaffAndDays = useCallback(
    (
      member: StaffMember,
      days: MonthDayMeta[],
      draftsSource: Record<string, Record<string, CellDraft>>,
      allowAllDaysInRange = false
    ): Omit<MonthlyScheduleRow, 'id'>[] => {
      const effectiveDutyHours = normalizeDutyHours(restaurantMeta.duty_hours);
      const payload: Omit<MonthlyScheduleRow, 'id'>[] = [];
      for (const day of days) {
        if (!allowAllDaysInRange && !isFutureScheduleDate(day.isoDate)) continue;

        const lockedLeave = approvedLeaveLocksByStaffDate.get(
          `${member.id}__${day.isoDate}`
        );
        const draft = draftsSource[member.id]?.[day.isoDate];

        if (lockedLeave) {
          payload.push({
            restaurant_id: restaurantId,
            staff_id: member.id,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: null,
            end_time: null,
            is_day_off_or_leave: true,
            day_note_type: lockedLeave.noteType,
            owner_note: lockedLeave.reason,
          });
        } else if (draft?.is_day_off_or_leave) {
          payload.push({
            restaurant_id: restaurantId,
            staff_id: member.id,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: null,
            end_time: null,
            is_day_off_or_leave: true,
            day_note_type:
              draft.day_note_type === 'none' ? 'day_off' : draft.day_note_type,
            owner_note: draft.owner_note.trim() || null,
          });
        } else {
          const wh = restaurantMeta.working_hours?.[day.dayKey];
          const defaultStart =
            wh?.open && normalizeHhMm(wh.open)
              ? normalizeHhMm(wh.open)!
              : draft?.start_time || '09:00';
          const defaultClose =
            wh?.close && normalizeHhMm(wh.close)
              ? normalizeHhMm(wh.close)!
              : null;
          const start = draft?.start_time || defaultStart;
          const end =
            draft?.end_time && isValidShiftRange(start, draft.end_time)
              ? draft.end_time
              : computeEndTimeFromDutyHours(
                  start,
                  effectiveDutyHours,
                  defaultClose
                );

          payload.push({
            restaurant_id: restaurantId,
            staff_id: member.id,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: toTimeWithSeconds(start),
            end_time: toTimeWithSeconds(end),
            is_day_off_or_leave: false,
            day_note_type: 'none',
            owner_note: draft?.owner_note?.trim() || null,
          });
        }
      }
      return payload;
    },
    [
      restaurantId,
      isFutureScheduleDate,
      approvedLeaveLocksByStaffDate,
      restaurantMeta.working_hours,
      restaurantMeta.duty_hours,
    ]
  );

  const handleAddScheduleForTab = async (tab: ScheduleTabKey) => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', t.missingSupabaseError);
      return;
    }

    const days = tab === 'next_month' ? nextMonthDays : monthDays;
    const draftsSource =
      tab === 'next_month' ? nextMonthDrafts : currentMonthDrafts;

    setAddingScheduleForTab(tab);
    try {
      const { data: freshStaffData, error: staffErr } = await supabase
        .from('restaurant_staff')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('full_name', { ascending: true });
      if (staffErr) throw staffErr;

      const members = ((freshStaffData ?? []) as StaffMember[])
        .filter((m) => m.restaurant_id === restaurantId)
        .map((m) => ({
          ...m,
          role: normalizeStaffRole(m.role),
        }));

      const payload: Omit<MonthlyScheduleRow, 'id'>[] = [];
      for (const member of members) {
        const memberRows = buildScheduleRowsForStaffAndDays(
          member,
          days,
          draftsSource,
          tab === 'next_month'
        );
        payload.push(...memberRows);
      }

      if (payload.length > 0) {
        const { error } = await supabase
          .from('staff_monthly_schedules')
          .upsert(payload, { onConflict: 'staff_id,work_date' });
        if (error) throw error;
      }

      if (tab === 'next_month') {
        setHasNextMonthUnsavedChanges(false);
      } else {
        setHasCurrentMonthUnsavedChanges(false);
      }
      notify(
        'success',
        `${t.scheduleCreatedForAll} (${
          tab === 'next_month' ? nextMonthTitle : monthTitle
        })`
      );
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.saveScheduleFailedError
      );
    } finally {
      setAddingScheduleForTab(null);
    }
  };

  const handleCopyStaffId = async (staffId: string) => {
    try {
      await navigator.clipboard.writeText(staffId);
      notify('success', t.idCopied);
    } catch {
      notify('error', t.copyFailed);
    }
  };

  const handleDownloadScheduleTemplate = async () => {
    let days: MonthDayMeta[] = monthDays;
    let suffix = `${zonedNow.year}-${String(zonedNow.month).padStart(
      2,
      '0'
    )}_schedule`;
    let candidatePaths: string[] = [
      `schedule_template_${zonedNow.year}-${String(zonedNow.month).padStart(
        2,
        '0'
      )}.xlsx`,
      'schedule_template_current_month.xlsx',
    ];

    if (templateMode === 'next_month') {
      days = nextMonthDays;
      suffix = `${nextMonthYm.year}-${String(nextMonthYm.month).padStart(
        2,
        '0'
      )}_schedule`;
      candidatePaths = [
        `schedule_template_${nextMonthYm.year}-${String(
          nextMonthYm.month
        ).padStart(2, '0')}.xlsx`,
        'schedule_template_next_month.xlsx',
      ];
    } else if (templateMode === 'current_week') {
      const r = getCurrentWeekMondayToSundayRange(zonedNow.isoDate);
      days = enumerateDaysBetween(r.from, r.to);
      suffix = `week_${r.from}_to_${r.to}`;
      candidatePaths = ['schedule_template_current_week.xlsx'];
    } else if (templateMode === 'next_week') {
      const r = getNextWeekMondayToSundayRange(zonedNow.isoDate);
      days = enumerateDaysBetween(r.from, r.to);
      suffix = `next_week_${r.from}_to_${r.to}`;
      candidatePaths = ['schedule_template_next_week.xlsx'];
    }

    const draftsSource =
      templateMode === 'next_month' ? nextMonthDrafts : currentMonthDrafts;

    setDownloadingTemplate(true);
    try {
      const supabase = getSupabaseClient();
      const filename = `schedule_template_${suffix}.xlsx`;
      const downloadedFromBucket = await tryDownloadTemplateFromBucket({
        supabase,
        candidatePaths,
        downloadFilename: filename,
      });

      if (!downloadedFromBucket) {
        await downloadHorizontalScheduleXlsx({
          filename,
          restaurantName: restaurantMeta.name || restaurantId || 'Restaurant',
          days,
          staffList,
          scheduleDrafts: draftsSource,
          approvedLeaveLocksByStaffDate,
          leavesList,
          t,
        });
        notify('success', t.exportSuccess);
      } else {
        notify('success', t.templateFromBucketSuccess);
      }
      setTemplateModalOpen(false);
    } catch {
      notify('error', t.excelExportError);
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleUploadScheduleFile = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !restaurantId) return;

    if (file.size > MAX_EXCEL_BYTES) {
      notify('error', t.excelFileSizeError);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', t.missingSupabaseError);
      return;
    }

    setUploadingSchedule(true);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const sheet = workbook.getWorksheet('Schedule') || workbook.worksheets[0];
      if (!sheet) {
        notify('error', t.excelSheetError);
        return;
      }

      let metaRowNum = -1;
      const dayGroups: {
        isoDate: string;
        startCol: number;
        finishCol: number;
      }[] = [];

      sheet.eachRow((row, rowNumber) => {
        if (metaRowNum !== -1) return;
        const c1 = extractExcelCellText(row.getCell(1).value).trim();
        if (c1 === '__META__') {
          metaRowNum = rowNumber;
          const seenDates = new Map<string, number[]>();
          row.eachCell((cell, colNumber) => {
            if (colNumber < 4) return;
            const val = extractExcelCellText(cell.value).trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
              const arr = seenDates.get(val) ?? [];
              arr.push(colNumber);
              seenDates.set(val, arr);
            }
          });
          seenDates.forEach((cols, isoDate) => {
            const sorted = cols.sort((a, b) => a - b);
            dayGroups.push({
              isoDate,
              startCol: sorted[0],
              finishCol: sorted[1] ?? sorted[0],
            });
          });
        }
      });

      if (metaRowNum === -1 || dayGroups.length === 0) {
        notify('error', t.excelHeaderError);
        return;
      }

      const byId = new Map(staffList.map((m) => [m.id.toLowerCase(), m]));
      const byName = new Map(
        staffList.map((m) => [m.full_name.trim().toLowerCase(), m])
      );

      let appliedCount = 0;
      let touchedNextMonth = false;
      let touchedCurrentMonth = false;
      const matchedMembers = new Set<string>();
      const appliedDetails: AppliedImportDetail[] = [];
      const skippedDetails: SkippedImportDetail[] = [];
      const lockedDetails: LockedSkipDetail[] = [];
      const seenLockedKeys = new Set<string>();
      const seenSkippedKeys = new Set<string>();
      const upsertPayload: Omit<MonthlyScheduleRow, 'id'>[] = [];

      for (let r = metaRowNum + 3; r <= sheet.rowCount; r++) {
        const row = sheet.getRow(r);
        const rawNameText = extractExcelCellText(row.getCell(1).value).trim();
        const rawIdText = extractExcelCellText(row.getCell(3).value).trim();

        if (!rawNameText && !rawIdText) continue;
        if (rawNameText.toLowerCase().includes('approved leaves')) {
          break;
        }

        const member =
          byId.get(rawIdText.toLowerCase()) ||
          byName.get(rawNameText.toLowerCase());
        if (!member || member.restaurant_id !== restaurantId) continue;

        matchedMembers.add(member.id);

        for (const group of dayGroups) {
          const startRaw = extractExcelCellText(
            row.getCell(group.startCol).value
          ).trim();
          const finishRaw = extractExcelCellText(
            row.getCell(group.finishCol).value
          ).trim();
          if (!startRaw && !finishRaw) continue;

          const attemptedLabel =
            startRaw === finishRaw || !finishRaw
              ? startRaw
              : `${startRaw} → ${finishRaw}`;

          const lockedLeave = approvedLeaveLocksByStaffDate.get(
            `${member.id}__${group.isoDate}`
          );

          if (!isFutureScheduleDate(group.isoDate)) {
            const skipKey = `${member.id}__${group.isoDate}__past`;
            if (!seenSkippedKeys.has(skipKey)) {
              seenSkippedKeys.add(skipKey);
              skippedDetails.push({
                staffId: member.id,
                staffName: member.full_name,
                isoDate: group.isoDate,
                reasonKind: 'past_or_today',
                attemptedValue: attemptedLabel,
              });
            }
            continue;
          }

          const dt = new Date(`${group.isoDate}T00:00:00Z`);
          const jsDay = dt.getUTCDay();
          const dayKey = WEEK_DAYS[jsDay === 0 ? 6 : jsDay - 1].key;

          const combinedUpper = (startRaw || finishRaw).toUpperCase();

          if (lockedLeave) {
            const lockKey = `${member.id}__${group.isoDate}`;
            if (!seenLockedKeys.has(lockKey)) {
              seenLockedKeys.add(lockKey);
              lockedDetails.push({
                staffId: member.id,
                staffName: member.full_name,
                isoDate: group.isoDate,
                noteType: lockedLeave.noteType,
                reason: lockedLeave.reason,
                attemptedValue: attemptedLabel,
              });
            }
            const skipKey = `${member.id}__${group.isoDate}__leave`;
            if (!seenSkippedKeys.has(skipKey)) {
              seenSkippedKeys.add(skipKey);
              skippedDetails.push({
                staffId: member.id,
                staffName: member.full_name,
                isoDate: group.isoDate,
                reasonKind: 'approved_leave',
                attemptedValue: attemptedLabel,
              });
            }
            continue;
          }

          if (
            combinedUpper === 'OFF' ||
            combinedUpper === 'VAC' ||
            combinedUpper === 'VACATION' ||
            combinedUpper === 'PH' ||
            combinedUpper === 'HOL' ||
            combinedUpper === 'HOLIDAY'
          ) {
            const noteType: DayNoteType =
              combinedUpper === 'VAC' || combinedUpper === 'VACATION'
                ? 'vacation'
                : combinedUpper === 'PH' ||
                  combinedUpper === 'HOL' ||
                  combinedUpper === 'HOLIDAY'
                ? 'holiday'
                : 'day_off';

            upsertPayload.push({
              restaurant_id: restaurantId,
              staff_id: member.id,
              work_date: group.isoDate,
              day_of_week: dayKey,
              start_time: null,
              end_time: null,
              is_day_off_or_leave: true,
              day_note_type: noteType,
              owner_note: null,
            });
            appliedDetails.push({
              staffId: member.id,
              staffName: member.full_name,
              isoDate: group.isoDate,
              summary: getDayOffLabel(noteType, t),
            });
            appliedCount++;
            if (group.isoDate >= nextMonthStartIso) touchedNextMonth = true;
            else touchedCurrentMonth = true;
            continue;
          }

          const startNorm = normalizeHhMm(startRaw);
          const finishNorm = normalizeHhMm(finishRaw);
          if (
            startNorm &&
            finishNorm &&
            isValidShiftRange(startNorm, finishNorm)
          ) {
            upsertPayload.push({
              restaurant_id: restaurantId,
              staff_id: member.id,
              work_date: group.isoDate,
              day_of_week: dayKey,
              start_time: toTimeWithSeconds(startNorm),
              end_time: toTimeWithSeconds(finishNorm),
              is_day_off_or_leave: false,
              day_note_type: 'none',
              owner_note: null,
            });
            const overnightTag = isOvernightShift(startNorm, finishNorm)
              ? ' (+1d)'
              : '';
            appliedDetails.push({
              staffId: member.id,
              staffName: member.full_name,
              isoDate: group.isoDate,
              summary: `${startNorm} - ${finishNorm}${overnightTag}`,
            });
            appliedCount++;
            if (group.isoDate >= nextMonthStartIso) touchedNextMonth = true;
            else touchedCurrentMonth = true;
          } else {
            const skipKey = `${member.id}__${group.isoDate}__invalid`;
            if (!seenSkippedKeys.has(skipKey)) {
              seenSkippedKeys.add(skipKey);
              skippedDetails.push({
                staffId: member.id,
                staffName: member.full_name,
                isoDate: group.isoDate,
                reasonKind: 'invalid_shift',
                attemptedValue: attemptedLabel,
              });
            }
          }
        }
      }

      if (upsertPayload.length > 0) {
        const { error } = await supabase
          .from('staff_monthly_schedules')
          .upsert(upsertPayload, { onConflict: 'staff_id,work_date' });
        if (error) throw error;
      }

      await loadAllData();

      setUploadModalState({
        appliedCount,
        matchedMembersCount: matchedMembers.size,
        savedToDb: upsertPayload.length > 0,
        appliedDetails,
        skippedDetails,
        lockedDetails,
      });

      if (appliedCount > 0 || upsertPayload.length > 0) {
        if (touchedNextMonth) {
          setHasNextMonthUnsavedChanges(true);
        }
        if (touchedCurrentMonth) {
          triggerSaveScheduleReminder('current_month');
        } else {
          notify('warning', t.saveScheduleReminder);
        }
      } else if (skippedDetails.some((d) => d.reasonKind === 'past_or_today')) {
        notify('warning', t.pastOrTodayLockedMsg);
      }
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.excelFileReadError
      );
    } finally {
      setUploadingSchedule(false);
    }
  };

  const handleExportSchedulePdf = async () => {
    const selectedRolesSet = new Set<StaffRole>(
      exportRoles.length > 0 ? exportRoles : ROLE_ORDER
    );

    let rangeDays: MonthDayMeta[] = activeDays;
    let rangeLabel = `${activeRangeStart} - ${activeRangeEnd}`;

    if (exportRangeMode === 'next_week') {
      const nextWeek = getNextWeekMondayToSundayRange(zonedNow.isoDate);
      rangeDays = enumerateDaysBetween(nextWeek.from, nextWeek.to);
      rangeLabel = `${nextWeek.from} - ${nextWeek.to}`;
    } else if (exportRangeMode === 'custom') {
      if (!exportFrom || !exportTo || exportTo < exportFrom) {
        notify('error', t.invalidDateRangeError);
        return;
      }
      rangeDays = enumerateDaysBetween(exportFrom, exportTo);
      rangeLabel = `${exportFrom} - ${exportTo}`;
    }

    let purged = false;
    let rangeSchedulesMap = scheduleByStaffDate;
    const supabase = getSupabaseClient();
    if (supabase && restaurantId && rangeDays.length > 0) {
      purged = await purgePreviousMonthFromDay8(supabase);
      if (
        rangeDays[0].isoDate < monthStartIso ||
        rangeDays[rangeDays.length - 1].isoDate > nextMonthEndIso
      ) {
        const { data } = await supabase
          .from('staff_monthly_schedules')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .gte('work_date', rangeDays[0].isoDate)
          .lte('work_date', rangeDays[rangeDays.length - 1].isoDate);
        if (data) {
          rangeSchedulesMap = new Map<string, MonthlyScheduleRow>();
          for (const r of data as MonthlyScheduleRow[]) {
            rangeSchedulesMap.set(`${r.staff_id}__${r.work_date}`, r);
          }
        }
      }
    }

    const restaurantTitle = restaurantMeta.name || restaurantId || 'Restaurant';

    const resolveCell = (member: StaffMember, day: MonthDayMeta) => {
      const locked = approvedLeaveLocksByStaffDate.get(
        `${member.id}__${day.isoDate}`
      );
      if (locked) {
        return { text: getDayOffCode(locked.noteType), isOff: true };
      }
      const draft =
        nextMonthDrafts[member.id]?.[day.isoDate] ??
        currentMonthDrafts[member.id]?.[day.isoDate];
      if (draft) {
        if (draft.is_day_off_or_leave) {
          return {
            text: getDayOffCode(draft.day_note_type || 'day_off'),
            isOff: true,
          };
        }
        const st = draft.start_time || '09:00';
        const en = draft.end_time || '17:00';
        return {
          text: `${st}-${en}${isOvernightShift(st, en) ? ' (+1d)' : ''}`,
          isOff: false,
        };
      }
      const row = rangeSchedulesMap.get(`${member.id}__${day.isoDate}`);
      if (row?.is_day_off_or_leave) {
        return { text: getDayOffCode(row.day_note_type), isOff: true };
      }
      const st = formatTimeShort(row?.start_time || '09:00');
      const en = formatTimeShort(row?.end_time || '17:00');
      return {
        text: `${st}-${en}${isOvernightShift(st, en) ? ' (+1d)' : ''}`,
        isOff: false,
      };
    };

    const thDays = rangeDays
      .map(
        (d) =>
          `<th>${escapeHtml(d.shortLabel)} ${
            d.dayOfMonth
          }<br/><span style="font-weight:400;font-size:8px">${d.isoDate.slice(
            5
          )}</span></th>`
      )
      .join('');

    const groupedSections: string[] = [];
    const totalCols = 2 + rangeDays.length;

    for (const roleKey of ROLE_ORDER) {
      if (!selectedRolesSet.has(roleKey)) continue;
      const roleMembers = staffList.filter(
        (m) => normalizeStaffRole(m.role) === roleKey
      );
      if (roleMembers.length === 0) continue;

      const roleTitle = getRoleLabel(roleKey, t);
      const bodyRows = roleMembers
        .map((member) => {
          const cells = rangeDays
            .map((d) => {
              const c = resolveCell(member, d);
              return `<td class="${c.isOff ? 'off' : ''}">${escapeHtml(
                c.text
              )}</td>`;
            })
            .join('');
          return `<tr><td class="name-col">${escapeHtml(
            member.full_name
          )}</td><td>${escapeHtml(roleTitle)}</td>${cells}</tr>`;
        })
        .join('');

      groupedSections.push(
        `<table><thead><tr><th>${escapeHtml(t.name)}</th><th>${escapeHtml(
          t.role
        )}</th>${thDays}</tr></thead><tbody><tr class="role-row"><td colspan="${totalCols}">${escapeHtml(
          roleTitle
        )} (${roleMembers.length})</td></tr>${bodyRows}</tbody></table>`
      );
    }

    const rolesSuffix =
      exportRoles.length === ROLE_ORDER.length
        ? ''
        : ` • ${exportRoles.map((r) => getRoleLabel(r, t)).join(', ')}`;

    const opened = openPrintablePdfReport({
      dir,
      orientation: 'landscape',
      restaurantName: restaurantTitle,
      logoUrl: restaurantMeta.logo_url,
      reportTitle: `${t.reportScheduleTitle} (${rangeLabel}${rolesSuffix})`,
      rangeLabel,
      hideHeaderMeta: true,
      hideFooterMeta: true,
      tableHtml: groupedSections.join(''),
    });

    if (!opened) {
      notify('error', t.popupBlocked);
      return;
    }

    setDownloadModalOpen(false);
    if (activeScheduleTab === 'next_month') {
      setHasNextMonthUnsavedChanges(false);
    }
    notify(
      'success',
      purged ? `${t.exportSuccess} • ${t.previousMonthPurged}` : t.exportSuccess
    );
    if (purged) {
      await loadAllData();
    }
  };

  const openCellEditor = (
    monthTab: ScheduleTabKey,
    staffId: string,
    day: MonthDayMeta
  ) => {
    if (!isFutureScheduleDate(day.isoDate)) {
      notify('warning', t.pastOrTodayLockedMsg);
      return;
    }
    if (approvedLeaveLocksByStaffDate.has(`${staffId}__${day.isoDate}`)) {
      return;
    }
    const sourceDrafts =
      monthTab === 'next_month' ? nextMonthDrafts : currentMonthDrafts;
    const current = sourceDrafts[staffId]?.[day.isoDate] ?? {
      start_time: '09:00',
      end_time: computeEndTimeFromDutyHours(
        '09:00',
        normalizeDutyHours(restaurantMeta.duty_hours)
      ),
      is_day_off_or_leave: false,
      day_note_type: 'none' as DayNoteType,
      owner_note: '',
    };
    setEditingCell({
      monthTab,
      staffId,
      isoDate: day.isoDate,
      dayKey: day.dayKey,
    });
    setEditDraft({ ...current });
  };

  const handleApplyCellEdit = () => {
    if (!editingCell) return;
    if (!isFutureScheduleDate(editingCell.isoDate)) {
      setEditingCell(null);
      notify('warning', t.pastOrTodayLockedMsg);
      return;
    }
    if (!editDraft.is_day_off_or_leave) {
      if (!editDraft.start_time || !editDraft.end_time) {
        notify('error', t.sameShiftTimeError);
        return;
      }
      if (!isValidShiftRange(editDraft.start_time, editDraft.end_time)) {
        notify('error', t.sameShiftTimeError);
        return;
      }
    }

    const updatedCell: CellDraft = {
      ...editDraft,
      day_note_type: editDraft.is_day_off_or_leave
        ? editDraft.day_note_type === 'none'
          ? 'day_off'
          : editDraft.day_note_type
        : 'none',
    };

    const sourceDrafts =
      editingCell.monthTab === 'next_month'
        ? nextMonthDrafts
        : currentMonthDrafts;
    const nextDrafts: Record<string, Record<string, CellDraft>> = {
      ...sourceDrafts,
      [editingCell.staffId]: {
        ...(sourceDrafts[editingCell.staffId] || {}),
        [editingCell.isoDate]: updatedCell,
      },
    };

    if (editingCell.monthTab === 'next_month') {
      setNextMonthDrafts(nextDrafts);
    } else {
      setCurrentMonthDrafts(nextDrafts);
    }
    setEditingCell(null);
    triggerSaveScheduleReminder(editingCell.monthTab);
  };

  const handleSaveMonthlySchedule = async () => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingSchedule(true);
    try {
      const payload: Omit<MonthlyScheduleRow, 'id'>[] = [];

      for (const member of staffList) {
        const memberDrafts = activeDrafts[member.id] || {};
        for (const day of activeDays) {
          if (!isFutureScheduleDate(day.isoDate)) continue;

          const cell = memberDrafts[day.isoDate];
          if (!cell) continue;

          if (
            !cell.is_day_off_or_leave &&
            !isValidShiftRange(cell.start_time, cell.end_time)
          ) {
            notify(
              'error',
              `${member.full_name} (${day.isoDate}): ${t.sameShiftTimeError}`
            );
            setSavingSchedule(false);
            return;
          }

          payload.push({
            restaurant_id: restaurantId,
            staff_id: member.id,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: cell.is_day_off_or_leave
              ? null
              : toTimeWithSeconds(cell.start_time),
            end_time: cell.is_day_off_or_leave
              ? null
              : toTimeWithSeconds(cell.end_time),
            is_day_off_or_leave: cell.is_day_off_or_leave,
            day_note_type: cell.is_day_off_or_leave
              ? cell.day_note_type === 'none'
                ? 'day_off'
                : cell.day_note_type
              : 'none',
            owner_note: cell.owner_note.trim() || null,
          });
        }
      }

      if (payload.length > 0) {
        const { error } = await supabase
          .from('staff_monthly_schedules')
          .upsert(payload, { onConflict: 'staff_id,work_date' });
        if (error) throw error;
      }

      const purged = await purgePreviousMonthFromDay8(supabase);

      if (activeScheduleTab === 'next_month') {
        setHasNextMonthUnsavedChanges(false);
      } else {
        setHasCurrentMonthUnsavedChanges(false);
      }
      notify(
        'success',
        purged
          ? `${t.savedSchedule} (${activeMonthTitle}) • ${t.previousMonthPurged}`
          : `${t.savedSchedule} (${activeMonthTitle})`
      );
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.saveScheduleFailedError
      );
    } finally {
      setSavingSchedule(false);
    }
  };

  const syncLeaveToMonthlySchedules = useCallback(
    async (
      supabase: SupabaseClient,
      leave: Pick<
        LeaveHolidayRow,
        | 'restaurant_id'
        | 'staff_id'
        | 'leave_type'
        | 'date_from'
        | 'date_to'
        | 'reason'
      >
    ) => {
      const dates = enumerateIsoDatesInRange(
        leave.date_from,
        leave.date_to
      ).filter((d) => isFutureScheduleDate(d.isoDate));
      if (dates.length === 0) return;

      const noteType: DayNoteType =
        leave.leave_type === 'holiday' ? 'holiday' : 'vacation';
      const labelNote =
        leave.reason?.trim() ||
        (leave.leave_type === 'holiday' ? t.holiday : t.vacation);

      const payload: Omit<MonthlyScheduleRow, 'id'>[] = dates.map((d) => ({
        restaurant_id: leave.restaurant_id,
        staff_id: leave.staff_id,
        work_date: d.isoDate,
        day_of_week: d.dayKey,
        start_time: null,
        end_time: null,
        is_day_off_or_leave: true,
        day_note_type: noteType,
        owner_note: labelNote,
      }));

      const { error } = await supabase
        .from('staff_monthly_schedules')
        .upsert(payload, { onConflict: 'staff_id,work_date' });
      if (error) throw error;
    },
    [t.holiday, t.vacation, isFutureScheduleDate]
  );

  const handleLeaveStatusChange = async (
    leave: LeaveHolidayRow,
    nextStatus: ApprovalStatus
  ) => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setUpdatingLeaveId(leave.id);
    try {
      let reviewerId: string | null = null;
      if (nextStatus !== 'pending') {
        try {
          const { data: userRes } = await supabase.auth.getUser();
          reviewerId = userRes?.user?.id ?? null;
        } catch {
          reviewerId = null;
        }
      }

      const { error } = await supabase
        .from('staff_leaves_holidays')
        .update({
          approval_status: nextStatus,
          reviewed_by: nextStatus === 'pending' ? null : reviewerId,
          reviewed_at:
            nextStatus === 'pending' ? null : new Date().toISOString(),
        })
        .eq('id', leave.id)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;

      if (nextStatus === 'approved') {
        await syncLeaveToMonthlySchedules(supabase, leave);
        notify('success', t.leaveApprovedSynced);
      } else if (nextStatus === 'rejected') {
        notify('success', t.leaveRejected);
      } else {
        notify('success', t.leaveSaved);
      }

      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.updateLeaveFailedError
      );
    } finally {
      setUpdatingLeaveId(null);
    }
  };

  const handleCreateLeave = async (e: FormEvent) => {
    e.preventDefault();
    if (!restaurantId || !leaveStaffId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (!dateFrom || !dateTo || dateTo < dateFrom) {
      notify('error', t.invalidDateRangeError);
      return;
    }

    setSavingLeave(true);
    try {
      let reviewerId: string | null = null;
      if (leaveInitialStatus !== 'pending') {
        try {
          const { data: userRes } = await supabase.auth.getUser();
          reviewerId = userRes?.user?.id ?? null;
        } catch {
          reviewerId = null;
        }
      }

      const newLeavePayload = {
        restaurant_id: restaurantId,
        staff_id: leaveStaffId,
        leave_type: leaveType,
        date_from: dateFrom,
        date_to: dateTo,
        reason: leaveReason.trim() || null,
        approval_status: leaveInitialStatus,
        reviewed_by: leaveInitialStatus === 'pending' ? null : reviewerId,
        reviewed_at:
          leaveInitialStatus === 'pending' ? null : new Date().toISOString(),
      };

      const { error } = await supabase
        .from('staff_leaves_holidays')
        .insert(newLeavePayload);
      if (error) throw error;

      if (leaveInitialStatus === 'approved') {
        await syncLeaveToMonthlySchedules(supabase, newLeavePayload);
      }

      setLeaveReason('');
      notify(
        'success',
        leaveInitialStatus === 'approved' ? t.leaveApprovedSynced : t.leaveSaved
      );
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.saveLeaveFailedError
      );
    } finally {
      setSavingLeave(false);
    }
  };

  const buildInitialScheduleForNewMember = useCallback(
    (staffId: string): Omit<MonthlyScheduleRow, 'id'>[] => {
      const effectiveDutyHours = normalizeDutyHours(restaurantMeta.duty_hours);
      const startIso = zonedNow.isoDate;
      const combinedDays = [...monthDays, ...nextMonthDays].filter(
        (day, idx, arr) =>
          day.isoDate >= startIso &&
          arr.findIndex((d) => d.isoDate === day.isoDate) === idx
      );

      const leaveLocksForMember = leavesList.filter(
        (lv) =>
          lv.restaurant_id === restaurantId &&
          lv.staff_id === staffId &&
          lv.approval_status === 'approved' &&
          lv.date_to >= startIso
      );

      return combinedDays.map((day) => {
        const matchedLeave = leaveLocksForMember.find(
          (lv) => day.isoDate >= lv.date_from && day.isoDate <= lv.date_to
        );

        if (matchedLeave) {
          const noteType: DayNoteType =
            matchedLeave.leave_type === 'holiday' ? 'holiday' : 'vacation';
          return {
            restaurant_id: restaurantId,
            staff_id: staffId,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: null,
            end_time: null,
            is_day_off_or_leave: true,
            day_note_type: noteType,
            owner_note:
              matchedLeave.reason?.trim() ||
              (noteType === 'holiday' ? t.holiday : t.vacation),
          };
        }

        const wh = restaurantMeta.working_hours?.[day.dayKey];
        const isClosed =
          wh && typeof wh.is_open === 'boolean'
            ? !wh.is_open
            : day.dayKey === 'sunday';

        if (isClosed) {
          return {
            restaurant_id: restaurantId,
            staff_id: staffId,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: null,
            end_time: null,
            is_day_off_or_leave: true,
            day_note_type: 'day_off',
            owner_note: null,
          };
        }

        const startNorm =
          wh?.open && normalizeHhMm(wh.open) ? normalizeHhMm(wh.open)! : '09:00';
        const closeNorm =
          wh?.close && normalizeHhMm(wh.close) ? normalizeHhMm(wh.close)! : null;
        const safeEnd = computeEndTimeFromDutyHours(
          startNorm,
          effectiveDutyHours,
          closeNorm
        );

        return {
          restaurant_id: restaurantId,
          staff_id: staffId,
          work_date: day.isoDate,
          day_of_week: day.dayKey,
          start_time: toTimeWithSeconds(startNorm),
          end_time: toTimeWithSeconds(safeEnd),
          is_day_off_or_leave: false,
          day_note_type: 'none',
          owner_note: null,
        };
      });
    },
    [
      restaurantId,
      zonedNow.isoDate,
      monthDays,
      nextMonthDays,
      leavesList,
      restaurantMeta.working_hours,
      restaurantMeta.duty_hours,
      t.holiday,
      t.vacation,
    ]
  );

  const handleCreateMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (!fullName.trim() || !username.trim() || !passwordPlain.trim()) {
      notify('error', t.requiredStaffFieldsError);
      return;
    }

    const normalizedRole = normalizeStaffRole(role);

    setSavingMember(true);
    try {
      const { data: createdMember, error: staffError } = await supabase
        .from('restaurant_staff')
        .insert({
          restaurant_id: restaurantId,
          full_name: fullName.trim(),
          role: normalizedRole,
          phone: phone.trim() || null,
          username: username.trim(),
          password_plain: passwordPlain.trim(),
          is_active: true,
          preferred_language: effectiveLang,
        })
        .select('*')
        .single();
      if (staffError) throw staffError;

      const member = createdMember as StaffMember;
      const memberId = member?.id;
      const memberRestaurantId = member?.restaurant_id || restaurantId;

      if (memberId && memberRestaurantId === restaurantId) {
        const schedulePayload = buildInitialScheduleForNewMember(memberId);

        await supabase
          .from('staff_monthly_schedules')
          .delete()
          .eq('staff_id', memberId)
          .eq('restaurant_id', restaurantId);

        if (schedulePayload.length > 0) {
          const { error: schedError } = await supabase
            .from('staff_monthly_schedules')
            .upsert(schedulePayload, { onConflict: 'staff_id,work_date' });
          if (schedError) throw schedError;
        }
      }

      setFullName('');
      setPhone('');
      setUsername('');
      setPasswordPlain('');
      setShowAddPassword(false);
      setRole('waiter');
      setAddTeamModalOpen(false);
      notify('success', t.memberAdded);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.addMemberFailedError
      );
    } finally {
      setSavingMember(false);
    }
  };

  const handleUpdateMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMember || !restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (
      !editingMember.full_name.trim() ||
      !editingMember.username.trim() ||
      !editingMember.password_plain.trim()
    ) {
      notify('error', t.requiredStaffFieldsError);
      return;
    }

    setUpdatingMember(true);
    try {
      const { error } = await supabase
        .from('restaurant_staff')
        .update({
          full_name: editingMember.full_name.trim(),
          role: normalizeStaffRole(editingMember.role),
          phone: editingMember.phone?.trim() || null,
          username: editingMember.username.trim(),
          password_plain: editingMember.password_plain.trim(),
          is_active: editingMember.is_active,
        })
        .eq('id', editingMember.id)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;

      setEditingMember(null);
      setShowEditPassword(false);
      notify('success', t.memberUpdated);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.updateMemberFailedError
      );
    } finally {
      setUpdatingMember(false);
    }
  };

  const handleDeleteMember = async (memberId: string) => {
    if (typeof window !== 'undefined' && !window.confirm(t.confirmRemove)) {
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase || !restaurantId) return;

    try {
      const { error } = await supabase
        .from('restaurant_staff')
        .delete()
        .eq('id', memberId)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;
      if (attendanceStaffFilter === memberId) {
        setAttendanceStaffFilter('all');
      }
      setCurrentMonthDrafts((prev) => {
        const copy = { ...prev };
        delete copy[memberId];
        return copy;
      });
      setNextMonthDrafts((prev) => {
        const copy = { ...prev };
        delete copy[memberId];
        return copy;
      });
      notify('success', t.memberDeleted);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.deleteMemberFailedError
      );
    }
  };

  const attendanceByStaffDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const row of attendanceRows) {
      map.set(`${row.staff_id}__${row.work_date}`, row);
    }
    return map;
  }, [attendanceRows]);

  const computeAttendanceAnalytics = useCallback(
    (staffId: string, day: MonthDayMeta, rec?: AttendanceRecord) => {
      const schedRow = scheduleByStaffDate.get(`${staffId}__${day.isoDate}`);
      const schedCell = currentMonthDrafts[staffId]?.[day.isoDate];
      const lockedLeave = approvedLeaveLocksByStaffDate.get(
        `${staffId}__${day.isoDate}`
      );

      const isDayOffOrLeave = Boolean(
        lockedLeave ||
          schedRow?.is_day_off_or_leave ||
          schedCell?.is_day_off_or_leave
      );
      const dayNoteType: DayNoteType = lockedLeave
        ? lockedLeave.noteType
        : schedRow?.day_note_type && schedRow.day_note_type !== 'none'
        ? schedRow.day_note_type
        : schedCell?.day_note_type && schedCell.day_note_type !== 'none'
        ? schedCell.day_note_type
        : isDayOffOrLeave
        ? 'day_off'
        : 'none';

      const scheduledStartMin = schedRow?.is_day_off_or_leave
        ? null
        : parseTimeToMinutes(
            schedRow?.start_time ||
              (schedCell?.is_day_off_or_leave
                ? null
                : schedCell?.start_time || null)
          );
      const rawScheduledEndMin = schedRow?.is_day_off_or_leave
        ? null
        : parseTimeToMinutes(
            schedRow?.end_time ||
              (schedCell?.is_day_off_or_leave
                ? null
                : schedCell?.end_time || null)
          );

      const isScheduledOvernight =
        scheduledStartMin !== null &&
        rawScheduledEndMin !== null &&
        rawScheduledEndMin < scheduledStartMin;

      const scheduledEndAdjusted =
        rawScheduledEndMin === null
          ? null
          : isScheduledOvernight
          ? rawScheduledEndMin + MINUTES_PER_DAY
          : rawScheduledEndMin;

      const meta = parseAttendanceNotes(rec?.notes || null);
      const status: AttendanceStatus =
        rec?.status || (isDayOffOrLeave ? 'off' : 'absent');

      const checkInMin = parseTimeToMinutes(rec?.check_in || null);
      const rawCheckOutMin = parseTimeToMinutes(rec?.check_out || null);

      const checkOutAdjusted =
        rawCheckOutMin === null
          ? null
          : checkInMin !== null && rawCheckOutMin < checkInMin
          ? rawCheckOutMin + MINUTES_PER_DAY
          : isScheduledOvernight &&
            scheduledStartMin !== null &&
            rawCheckOutMin < scheduledStartMin
          ? rawCheckOutMin + MINUTES_PER_DAY
          : rawCheckOutMin;

      let lateMinutes = 0;
      if (
        status !== 'off' &&
        status !== 'absent' &&
        checkInMin !== null &&
        scheduledStartMin !== null
      ) {
        const diffIn = checkInMin - scheduledStartMin;
        if (diffIn > 0) {
          lateMinutes = diffIn;
        }
      } else if (
        typeof rec?.late_minutes === 'number' &&
        rec.late_minutes > 0
      ) {
        lateMinutes = rec.late_minutes;
      }

      let overtimeMinutes = 0;
      if (
        status !== 'off' &&
        status !== 'absent' &&
        checkOutAdjusted !== null &&
        scheduledEndAdjusted !== null
      ) {
        const diffOut = checkOutAdjusted - scheduledEndAdjusted;
        if (diffOut > 0) {
          overtimeMinutes = diffOut;
        }
      } else if (
        typeof rec?.overtime_minutes === 'number' &&
        rec.overtime_minutes > 0
      ) {
        overtimeMinutes = rec.overtime_minutes;
      }

      const isOvertime = overtimeMinutes > 0 || status === 'overtime';

      let isLate = false;
      if (
        status !== 'off' &&
        status !== 'absent' &&
        (lateMinutes > 0 || status === 'late')
      ) {
        isLate = true;
      }

      let isEarlyExit = false;
      if (
        status !== 'off' &&
        status !== 'absent' &&
        checkOutAdjusted !== null &&
        scheduledEndAdjusted !== null
      ) {
        if (scheduledEndAdjusted - checkOutAdjusted > 2) {
          isEarlyExit = true;
        }
      }

      let workedMinutes = 0;
      if (
        (status === 'present' ||
          status === 'late' ||
          status === 'overtime') &&
        checkInMin !== null &&
        checkOutAdjusted !== null
      ) {
        const span = Math.max(0, checkOutAdjusted - checkInMin);
        workedMinutes = Math.max(0, span - meta.breakMinutes);
      }

      return {
        status,
        isDayOffOrLeave,
        dayNoteType,
        lateMinutes,
        overtimeMinutes,
        isOvertime,
        checkIn: rec?.check_in ? formatTimeShort(rec.check_in) : '--:--',
        checkOut: rec?.check_out ? formatTimeShort(rec.check_out) : '--:--',
        breakMinutes: meta.breakMinutes,
        workedMinutes,
        workedLabel:
          workedMinutes > 0 ? formatMinutesDuration(workedMinutes) : '—',
        isLate,
        isEarlyExit,
      };
    },
    [scheduleByStaffDate, currentMonthDrafts, approvedLeaveLocksByStaffDate]
  );

  const overtimeCandidates = useMemo<OvertimeCandidate[]>(() => {
    const staffMap = new Map(staffList.map((m) => [m.id, m]));
    const results: OvertimeCandidate[] = [];

    for (const rec of attendanceRows) {
      const member = staffMap.get(rec.staff_id);
      if (!member) continue;

      const schedRow = scheduleByStaffDate.get(
        `${rec.staff_id}__${rec.work_date}`
      );
      const draftCell =
        currentMonthDrafts[rec.staff_id]?.[rec.work_date] ??
        nextMonthDrafts[rec.staff_id]?.[rec.work_date];

      const scheduledStart = schedRow?.start_time
        ? formatTimeShort(schedRow.start_time)
        : draftCell && !draftCell.is_day_off_or_leave
        ? draftCell.start_time
        : null;

      const scheduledEnd = schedRow?.end_time
        ? formatTimeShort(schedRow.end_time)
        : draftCell && !draftCell.is_day_off_or_leave
        ? draftCell.end_time
        : null;

      const actualCheckOut = rec.check_out
        ? formatTimeShort(rec.check_out)
        : null;

      const schedStartMin = parseTimeToMinutes(scheduledStart);
      const rawSchedEndMin = parseTimeToMinutes(scheduledEnd);
      const rawCheckOutMin = parseTimeToMinutes(actualCheckOut);

      const isOvernight =
        schedStartMin !== null &&
        rawSchedEndMin !== null &&
        rawSchedEndMin < schedStartMin;

      const schedEndAdjusted =
        rawSchedEndMin === null
          ? null
          : isOvernight
          ? rawSchedEndMin + MINUTES_PER_DAY
          : rawSchedEndMin;

      const checkOutAdjusted =
        rawCheckOutMin === null
          ? null
          : isOvernight &&
            schedStartMin !== null &&
            rawCheckOutMin < schedStartMin
          ? rawCheckOutMin + MINUTES_PER_DAY
          : rawCheckOutMin;

      let computedExtra = 0;
      if (
        schedEndAdjusted !== null &&
        checkOutAdjusted !== null &&
        checkOutAdjusted > schedEndAdjusted
      ) {
        computedExtra = checkOutAdjusted - schedEndAdjusted;
      } else if (
        typeof rec.overtime_minutes === 'number' &&
        rec.overtime_minutes > 0
      ) {
        computedExtra = rec.overtime_minutes;
      } else if (rec.status === 'overtime') {
        computedExtra = 1;
      }

      if (computedExtra <= 0) continue;

      const meta = parseAttendanceNotes(rec.notes);
      const decision: 'pending' | 'approved' | 'declined' =
        meta.overtimeDecision === 'approved'
          ? 'approved'
          : meta.overtimeDecision === 'declined'
          ? 'declined'
          : 'pending';

      results.push({
        record: rec,
        staff: member,
        scheduledEnd: scheduledEnd || '--:--',
        actualCheckOut: actualCheckOut || '--:--',
        overtimeMinutes: computedExtra,
        decision,
      });
    }

    return results;
  }, [
    staffList,
    attendanceRows,
    scheduleByStaffDate,
    currentMonthDrafts,
    nextMonthDrafts,
  ]);

  const pendingLeaves = useMemo(
    () => leavesList.filter((lv) => lv.approval_status === 'pending'),
    [leavesList]
  );

  const pendingLeavesCount = pendingLeaves.length;

  const pendingOvertimeCount = useMemo(
    () =>
      overtimeCandidates.filter((item) => item.decision === 'pending').length,
    [overtimeCandidates]
  );

  const handleApproveOvertime = async (candidate: OvertimeCandidate) => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setUpdatingOvertimeId(candidate.record.id);
    try {
      const meta = parseAttendanceNotes(candidate.record.notes);
      const serialized = serializeAttendanceNotes(
        meta.breakMinutes,
        meta.textNote,
        'approved'
      );

      const { error } = await supabase
        .from('staff_attendance')
        .update({
          notes: serialized || null,
        })
        .eq('id', candidate.record.id)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;

      notify('success', t.overtimeApprovedMsg);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.overtimeUpdateFailedError
      );
    } finally {
      setUpdatingOvertimeId(null);
    }
  };

  const handleDeclineOvertime = async (candidate: OvertimeCandidate) => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setUpdatingOvertimeId(candidate.record.id);
    try {
      const meta = parseAttendanceNotes(candidate.record.notes);
      const serialized = serializeAttendanceNotes(
        meta.breakMinutes,
        meta.textNote,
        'declined'
      );

      const resetCheckOut =
        candidate.scheduledEnd !== '--:--'
          ? toTimeWithSeconds(candidate.scheduledEnd)
          : candidate.record.check_out;

      const nextStatus: AttendanceStatus =
        (candidate.record.late_minutes ?? 0) > 0 ? 'late' : 'present';

      const { error } = await supabase
        .from('staff_attendance')
        .update({
          check_out: resetCheckOut,
          overtime_minutes: 0,
          status: nextStatus,
          notes: serialized || null,
        })
        .eq('id', candidate.record.id)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;

      notify('success', t.overtimeDeclinedMsg);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.overtimeUpdateFailedError
      );
    } finally {
      setUpdatingOvertimeId(null);
    }
  };

  const openAttendanceEditor = (staffId: string, day: MonthDayMeta) => {
    const existing = attendanceByStaffDate.get(`${staffId}__${day.isoDate}`);
    const schedCell = currentMonthDrafts[staffId]?.[day.isoDate];
    const meta = parseAttendanceNotes(existing?.notes || null);

    setEditingAttendance({
      staffId,
      workDate: day.isoDate,
      status:
        existing?.status || (schedCell?.is_day_off_or_leave ? 'off' : 'present'),
      checkIn: existing?.check_in
        ? formatTimeShort(existing.check_in)
        : schedCell?.is_day_off_or_leave
        ? ''
        : schedCell?.start_time || '09:00',
      checkOut: existing?.check_out
        ? formatTimeShort(existing.check_out)
        : schedCell?.is_day_off_or_leave
        ? ''
        : schedCell?.end_time ||
          computeEndTimeFromDutyHours(
            schedCell?.start_time || '09:00',
            normalizeDutyHours(restaurantMeta.duty_hours)
          ),
      breakMinutes: meta.breakMinutes,
      note: meta.textNote,
    });
  };

  const handleSaveAttendanceRecord = async (e: FormEvent) => {
    e.preventDefault();
    if (!restaurantId || !editingAttendance) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingAttendance(true);
    try {
      const isWorking =
        editingAttendance.status === 'present' ||
        editingAttendance.status === 'late' ||
        editingAttendance.status === 'overtime';
      const existing = attendanceByStaffDate.get(
        `${editingAttendance.staffId}__${editingAttendance.workDate}`
      );
      const existingMeta = parseAttendanceNotes(existing?.notes || null);
      const serializedNotes = serializeAttendanceNotes(
        editingAttendance.breakMinutes,
        editingAttendance.note,
        existingMeta.overtimeDecision
      );

      const { error } = await supabase.from('staff_attendance').upsert(
        {
          restaurant_id: restaurantId,
          staff_id: editingAttendance.staffId,
          work_date: editingAttendance.workDate,
          status: editingAttendance.status,
          check_in: isWorking
            ? editingAttendance.checkIn.trim()
              ? toTimeWithSeconds(editingAttendance.checkIn.trim())
              : null
            : null,
          check_out: isWorking
            ? editingAttendance.checkOut.trim()
              ? toTimeWithSeconds(editingAttendance.checkOut.trim())
              : null
            : null,
          notes: serializedNotes || null,
        },
        { onConflict: 'restaurant_id,staff_id,work_date' }
      );
      if (error) throw error;

      setEditingAttendance(null);
      notify('success', t.attendanceSaved);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.saveAttendanceFailedError
      );
    } finally {
      setSavingAttendance(false);
    }
  };

  const attendanceStaffRows = useMemo(() => {
    if (attendanceStaffFilter === 'all') return staffList;
    return staffList.filter((m) => m.id === attendanceStaffFilter);
  }, [staffList, attendanceStaffFilter]);

  const attendanceSummaryByStaff = useMemo(() => {
    const map = new Map<
      string,
      {
        presentDays: number;
        lateCount: number;
        earlyExitCount: number;
        totalMinutes: number;
      }
    >();

    for (const member of staffList) {
      let presentDays = 0;
      let lateCount = 0;
      let earlyExitCount = 0;
      let totalMinutes = 0;

      for (const day of monthDays) {
        const rec = attendanceByStaffDate.get(`${member.id}__${day.isoDate}`);
        const stats = computeAttendanceAnalytics(member.id, day, rec);
        if (
          stats.status === 'present' ||
          stats.status === 'late' ||
          stats.status === 'overtime'
        ) {
          presentDays += 1;
        }
        if (stats.isLate) lateCount += 1;
        if (stats.isEarlyExit) earlyExitCount += 1;
        totalMinutes += stats.workedMinutes;
      }

      map.set(member.id, {
        presentDays,
        lateCount,
        earlyExitCount,
        totalMinutes,
      });
    }
    return map;
  }, [staffList, monthDays, attendanceByStaffDate, computeAttendanceAnalytics]);

  const handleExportAttendance = (format: ExportFormat) => {
    const printedAt = formatPrintTimestamp(restaurantMeta.timezone);
    const restaurantTitle = restaurantMeta.name || restaurantId || 'Restaurant';

    if (format === 'excel') {
      const headers = [
        t.name,
        t.role,
        t.days,
        t.late,
        t.early,
        t.hours,
        ...monthDays.map((d) => `${d.shortLabel} ${d.dayOfMonth}`),
      ];
      const rows = attendanceStaffRows.map((member) => {
        const sum = attendanceSummaryByStaff.get(member.id) || {
          presentDays: 0,
          lateCount: 0,
          earlyExitCount: 0,
          totalMinutes: 0,
        };
        return [
          { value: member.full_name, bold: true },
          { value: getRoleLabel(member.role, t) },
          { value: String(sum.presentDays), tone: 'ok' as const },
          {
            value: String(sum.lateCount),
            tone: sum.lateCount > 0 ? ('late' as const) : undefined,
          },
          {
            value: String(sum.earlyExitCount),
            tone: sum.earlyExitCount > 0 ? ('off' as const) : undefined,
          },
          { value: formatMinutesDuration(sum.totalMinutes) },
          ...monthDays.map((d) => {
            const rec = attendanceByStaffDate.get(`${member.id}__${d.isoDate}`);
            const s = computeAttendanceAnalytics(member.id, d, rec);
            return {
              value: `${getStatusLabel(s.status, t)} (${s.checkIn}-${s.checkOut})`,
              tone:
                s.status === 'off' || s.status === 'absent'
                  ? ('off' as const)
                  : s.isLate
                  ? ('late' as const)
                  : ('ok' as const),
            };
          }),
        ];
      });

      downloadExcelXml(
        `attendance_${zonedNow.year}-${String(zonedNow.month).padStart(
          2,
          '0'
        )}.xls`,
        t.attendanceTab,
        [
          [restaurantTitle, t.reportAttendanceTitle, monthTitle],
          [t.printedAt, printedAt],
        ],
        headers,
        rows
      );
      notify('success', t.exportSuccess);
      return;
    }

    const staffBlocksHtml = attendanceStaffRows
      .map((member) => {
        const sum = attendanceSummaryByStaff.get(member.id) || {
          presentDays: 0,
          lateCount: 0,
          earlyExitCount: 0,
          totalMinutes: 0,
        };

        const dayRowsHtml = monthDays
          .map((d) => {
            const rec = attendanceByStaffDate.get(`${member.id}__${d.isoDate}`);
            const s = computeAttendanceAnalytics(member.id, d, rec);

            const isVacationOrHoliday =
              s.dayNoteType === 'vacation' || s.dayNoteType === 'holiday';
            const isOffDay = s.status === 'off' && !isVacationOrHoliday;

            const statusCls = isVacationOrHoliday
              ? 'leave-gray'
              : isOffDay
              ? 'off-yellow'
              : s.status === 'overtime'
              ? 'overtime'
              : s.status === 'late'
              ? 'late'
              : s.status === 'absent'
              ? 'absent'
              : 'ok';

            const dayOffLeaveText = s.isDayOffOrLeave
              ? `${t.yesLabel} (${getDayOffLabel(s.dayNoteType, t)})`
              : t.noLabel;

            const lateText =
              s.lateMinutes > 0 ? formatMinutesDuration(s.lateMinutes) : '—';

            const extraTimeText =
              s.overtimeMinutes > 0
                ? `${t.statusOvertime} (${formatMinutesDuration(
                    s.overtimeMinutes
                  )})`
                : '—';

            return `<tr>
              <td>${escapeHtml(`${d.shortLabel} ${d.dayOfMonth}`)}</td>
              <td>${escapeHtml(d.isoDate)}</td>
              <td class="${statusCls}">${escapeHtml(
              getStatusLabel(s.status, t)
            )}</td>
              <td class="${
                isVacationOrHoliday
                  ? 'leave-gray'
                  : s.isDayOffOrLeave
                  ? 'off-yellow'
                  : ''
              }">${escapeHtml(dayOffLeaveText)}</td>
              <td>${escapeHtml(s.checkIn)}</td>
              <td>${escapeHtml(s.checkOut)}</td>
              <td class="${s.lateMinutes > 0 ? 'late' : ''}">${escapeHtml(
              lateText
            )}</td>
              <td class="${s.overtimeMinutes > 0 ? 'overtime' : ''}">${escapeHtml(
              extraTimeText
            )}</td>
              <td>${escapeHtml(
                s.breakMinutes > 0 ? `${s.breakMinutes}m` : '—'
              )}</td>
              <td>${escapeHtml(s.workedLabel)}</td>
            </tr>`;
          })
          .join('');

        return `<section class="staff-block">
          <div class="staff-block-header">
            <span>${escapeHtml(member.full_name)} (${escapeHtml(
          getRoleLabel(member.role, t)
        )})</span>
            <span class="staff-block-stats">${escapeHtml(
              `${t.days}: ${sum.presentDays} • ${t.late}: ${
                sum.lateCount
              } • ${t.early}: ${sum.earlyExitCount} • ${
                t.hours
              }: ${formatMinutesDuration(sum.totalMinutes)}`
            )}</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(t.dayLabel)}</th>
                <th>${escapeHtml(t.dateLabel)}</th>
                <th>${escapeHtml(t.status)}</th>
                <th>${escapeHtml(t.dayOffOrLeaveCol)}</th>
                <th>${escapeHtml(t.checkIn)}</th>
                <th>${escapeHtml(t.checkOut)}</th>
                <th>${escapeHtml(t.late)}</th>
                <th>${escapeHtml(t.extraTime)}</th>
                <th>${escapeHtml(t.breakMin)}</th>
                <th>${escapeHtml(t.hours)}</th>
              </tr>
            </thead>
            <tbody>${dayRowsHtml}</tbody>
          </table>
        </section>`;
      })
      .join('');

    const opened = openPrintablePdfReport({
      dir,
      orientation: 'portrait',
      restaurantName: restaurantTitle,
      logoUrl: restaurantMeta.logo_url,
      reportTitle: t.reportAttendanceTitle,
      rangeLabel: monthTitle,
      hideHeaderMeta: true,
      hideFooterMeta: true,
      bodyHtml: staffBlocksHtml,
    });

    if (!opened) {
      notify('error', t.popupBlocked);
      return;
    }

    notify('success', t.exportSuccess);
  };

  const handleCopyPortalLink = async () => {
    const fullUrl =
      typeof window !== 'undefined' && window.location?.origin
        ? `${window.location.origin}${
            restaurantId
              ? `/staff/${encodeURIComponent(restaurantId)}`
              : '/staff'
          }`
        : teamPortalUrl;
    try {
      await navigator.clipboard.writeText(fullUrl);
      notify('success', t.copied);
    } catch {
      notify('error', t.copyFailed);
    }
  };

  const staffNameById = useMemo(() => {
    const map = new Map<string, string>();
    staffList.forEach((m) => map.set(m.id, m.full_name));
    return map;
  }, [staffList]);

  const getSkippedReasonLabel = useCallback(
    (reasonKind: SkippedReasonKind): string => {
      if (reasonKind === 'past_or_today') return t.uploadReasonPastOrToday;
      if (reasonKind === 'approved_leave') return t.uploadReasonApprovedLeave;
      return t.uploadReasonInvalidShift;
    },
    [t]
  );

  const BackIcon = dir === 'rtl' ? ArrowRight : ArrowLeft;
  const isScheduleSection =
    activeSection === 'current_month' || activeSection === 'next_month';
  const hasUnsavedActiveSchedule =
    activeScheduleTab === 'next_month'
      ? hasNextMonthUnsavedChanges
      : hasCurrentMonthUnsavedChanges;

  const isEditDraftOvernight =
    !editDraft.is_day_off_or_leave &&
    isOvernightShift(editDraft.start_time, editDraft.end_time);

  return (
    <div
      dir={dir}
      translate="yes"
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:244 245 248; --fg:10 12 20; --muted:92 100 112; --line:0 0 0; }
        .dark { --bg:5 6 10; --panel:11 13 20; --panel-2:15 17 25; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
        @keyframes saveScheduleBlueYellowBlink {
          0%, 100% {
            background-color: #2563eb;
            color: #ffffff;
            border-color: #60a5fa;
            box-shadow: 0 0 0 0 rgba(37, 99, 235, 0.7), 0 0 18px rgba(37, 99, 235, 0.65);
          }
          50% {
            background-color: #eab308;
            color: #0f172a;
            border-color: #fde047;
            box-shadow: 0 0 0 4px rgba(234, 179, 8, 0.35), 0 0 22px rgba(234, 179, 8, 0.8);
          }
        }
        .save-schedule-blink {
          animation: saveScheduleBlueYellowBlink 0.95s ease-in-out infinite;
        }
        @keyframes importFailedBlink {
          0%, 100% {
            background-color: rgba(244, 63, 94, 0.14);
            border-color: rgba(244, 63, 94, 0.55);
            box-shadow: 0 0 0 0 rgba(244, 63, 94, 0.35);
          }
          50% {
            background-color: rgba(245, 158, 11, 0.24);
            border-color: rgba(251, 191, 36, 0.9);
            box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.22);
          }
        }
        .import-failed-blink {
          animation: importFailedBlink 1s ease-in-out infinite;
        }
      `}</style>

      <input
        ref={uploadInputRef}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={handleUploadScheduleFile}
        className="hidden"
      />

      {subscriptionEval.isLocked ? (
        <SubscriptionLockedScreen
          evaluation={subscriptionEval}
          paymentHref={paymentHref}
          onLogout={handleLogout}
          loggingOut={loggingOut}
          dir={dir}
        />
      ) : (
        <>
          <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.95)] backdrop-blur-xl">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex flex-col md:flex-row md:items-center md:justify-between gap-2.5 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Link
                  href={adminHref}
                  aria-label={t.back}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-xs font-bold shrink-0 transition"
                >
                  <BackIcon className="w-4 h-4" aria-hidden />
                  <span className="hidden sm:inline">{t.back}</span>
                </Link>

                <div className="w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] overflow-hidden flex items-center justify-center shrink-0">
                  {isSafeImageUrl(restaurantMeta.logo_url) ? (
                    <img
                      src={restaurantMeta.logo_url!}
                      alt={restaurantMeta.name || t.pageTitle}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Building2
                      className="w-4 h-4 text-indigo-400"
                      aria-hidden
                    />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <h1 className="text-sm sm:text-base font-black truncate">
                    {t.pageTitle}
                  </h1>
                  <p className="text-[11px] text-[rgb(var(--muted))] truncate notranslate">
                    {restaurantMeta.name || restaurantId}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <SubscriptionBadge
                  evaluation={subscriptionEval}
                  onClick={() => setGraceModalOpen(true)}
                />

                <button
                  type="button"
                  onClick={handleCopyPortalLink}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <Link2
                    className="w-3.5 h-3.5 text-indigo-400 shrink-0"
                    aria-hidden
                  />
                  <span className="whitespace-nowrap">{t.teamPortalLink}</span>
                </button>

                <a
                  href={teamPortalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-xs font-bold transition shrink-0"
                >
                  <ExternalLink
                    className="w-3.5 h-3.5 text-indigo-400 shrink-0"
                    aria-hidden
                  />
                  <span className="hidden sm:inline whitespace-nowrap">
                    {t.teamPortal}
                  </span>
                </a>

                <button
                  type="button"
                  onClick={() => setAddTeamModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer shrink-0"
                >
                  <UserPlus className="w-4 h-4 shrink-0" aria-hidden />
                  <span className="whitespace-nowrap">{t.addTeam}</span>
                </button>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={t.toggleThemeAria}
                  className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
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

          <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-5 space-y-4 min-w-0">
            {feedback && (
              <div
                role="status"
                className={`flex items-start sm:items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-bold border ${
                  feedback.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                    : feedback.type === 'warning'
                    ? 'bg-amber-500/15 border-amber-400/45 text-amber-300'
                    : 'bg-rose-500/10 border-rose-500/25 text-rose-400'
                }`}
              >
                {feedback.type === 'success' ? (
                  <CheckCircle2
                    className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0"
                    aria-hidden
                  />
                ) : (
                  <AlertCircle
                    className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0"
                    aria-hidden
                  />
                )}
                <span className="break-words">{feedback.text}</span>
              </div>
            )}

            <nav
              aria-label={t.sectionsNavAria}
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-1.5 flex items-center gap-1.5 overflow-x-auto lg:flex-wrap"
            >
              <button
                type="button"
                onClick={() => setActiveSection('staff')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 whitespace-nowrap ${
                  activeSection === 'staff'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <Users className="w-4 h-4 shrink-0" aria-hidden />
                <span>
                  {t.staffTab} ({staffList.length})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('current_month')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 whitespace-nowrap ${
                  activeSection === 'current_month'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <CalendarRange className="w-4 h-4 shrink-0" aria-hidden />
                <span>{currentMonthTabLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('next_month')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 whitespace-nowrap ${
                  activeSection === 'next_month'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <CalendarPlus className="w-4 h-4 shrink-0" aria-hidden />
                <span>{nextMonthTabLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('attendance')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 whitespace-nowrap ${
                  activeSection === 'attendance'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <ClipboardCheck className="w-4 h-4 shrink-0" aria-hidden />
                <span>{t.attendanceTab}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('leaves')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 whitespace-nowrap ${
                  activeSection === 'leaves'
                    ? 'bg-indigo-600 text-white'
                    : pendingLeavesCount > 0
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/60 ring-2 ring-amber-400/35 animate-pulse hover:bg-amber-500/30'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <CalendarOff className="w-4 h-4 shrink-0" aria-hidden />
                <span>
                  {t.leavesTab} ({pendingLeavesCount})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('overtime')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 whitespace-nowrap ${
                  activeSection === 'overtime'
                    ? 'bg-indigo-600 text-white'
                    : pendingOvertimeCount > 0
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/60 ring-2 ring-amber-400/35 animate-pulse hover:bg-amber-500/30'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <Timer className="w-4 h-4 shrink-0" aria-hidden />
                <span>
                  {t.overtimeTab} ({pendingOvertimeCount})
                </span>
              </button>
            </nav>

            {loading ? (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-10 flex items-center justify-center gap-2.5 text-xs font-bold text-[rgb(var(--muted))]">
                <Loader2
                  className="w-4 h-4 animate-spin text-indigo-400"
                  aria-hidden
                />
                <span>{t.loading}</span>
              </div>
            ) : activeSection === 'staff' ? (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[220px]">
                    <h2 className="text-sm font-black shrink-0">
                      {t.teamMembers}
                    </h2>
                    <div className="relative flex-1 max-w-sm min-w-[190px]">
                      <Search
                        className="w-3.5 h-3.5 text-[rgb(var(--muted))] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden
                      />
                      <input
                        type="search"
                        value={staffSearch}
                        onChange={(e) => setStaffSearch(e.target.value)}
                        placeholder={t.searchStaffPlaceholder}
                        aria-label={t.searchStaffPlaceholder}
                        className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl ps-8 pe-3 py-1.5 text-xs text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60 transition"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setAddTeamModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" aria-hidden />
                    <span>{t.addTeam}</span>
                  </button>
                </div>

                {filteredStaffList.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                    {t.noStaff}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {filteredStaffList.map((member) => {
                      const isPassVisible = Boolean(visiblePasswords[member.id]);
                      return (
                        <div
                          key={member.id}
                          className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3 space-y-2 min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black truncate notranslate">
                              {member.full_name}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                member.is_active
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : 'bg-rose-500/15 text-rose-400'
                              }`}
                            >
                              {member.is_active ? t.active : t.inactive}
                            </span>
                          </div>

                          <dl className="text-[11px] space-y-1 text-[rgb(var(--muted))]">
                            <div className="flex items-center justify-between gap-2">
                              <dt>{t.staffId}</dt>
                              <dd className="inline-flex items-center gap-1 font-mono text-[10px] text-[rgb(var(--fg))] min-w-0 notranslate">
                                <span className="truncate max-w-[130px]">
                                  {member.id}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyStaffId(member.id)}
                                  aria-label={t.copyId}
                                  title={t.copyId}
                                  className="p-0.5 rounded hover:bg-[rgb(var(--panel))] text-[rgb(var(--muted))] hover:text-indigo-400 cursor-pointer shrink-0"
                                >
                                  <Copy className="w-3 h-3" aria-hidden />
                                </button>
                              </dd>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <dt>{t.role}</dt>
                              <dd className="font-bold text-[rgb(var(--fg))]">
                                {getRoleLabel(member.role, t)}
                              </dd>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <dt>{t.username}</dt>
                              <dd className="font-bold text-[rgb(var(--fg))] truncate notranslate">
                                {member.username}
                              </dd>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <dt>{t.password}</dt>
                              <dd className="inline-flex items-center gap-1 font-mono text-[rgb(var(--fg))] notranslate">
                                <span>
                                  {isPassVisible
                                    ? member.password_plain
                                    : '••••••••'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setVisiblePasswords((prev) => ({
                                      ...prev,
                                      [member.id]: !prev[member.id],
                                    }))
                                  }
                                  aria-label={
                                    isPassVisible ? t.hidePassword : t.showPassword
                                  }
                                  className="p-0.5 rounded hover:bg-[rgb(var(--panel))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                                >
                                  {isPassVisible ? (
                                    <EyeOff
                                      className="w-3.5 h-3.5"
                                      aria-hidden
                                    />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" aria-hidden />
                                  )}
                                </button>
                              </dd>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <dt>{t.phoneNumber}</dt>
                              <dd className="font-medium text-[rgb(var(--fg))] truncate notranslate">
                                {member.phone || '—'}
                              </dd>
                            </div>
                          </dl>

                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[rgb(var(--line)/0.08)]">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMember({
                                  ...member,
                                  role: normalizeStaffRole(member.role),
                                });
                                setShowEditPassword(false);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 text-[11px] font-bold transition cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" aria-hidden />
                              <span>{t.edit}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteMember(member.id)}
                              aria-label={`${t.remove} ${member.full_name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 text-[11px] font-bold transition cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden />
                              <span>{t.remove}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : isScheduleSection ? (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <h2 className="text-sm font-black">
                      {activeScheduleTab === 'next_month'
                        ? nextMonthTabLabel
                        : currentMonthTabLabel}{' '}
                      — {activeMonthTitle}
                    </h2>
                    {hasUnsavedActiveSchedule ? (
                      <p className="text-xs font-bold text-amber-300">
                        {t.saveScheduleReminder}
                      </p>
                    ) : (
                      t.scheduleHint && (
                        <p className="text-xs text-[rgb(var(--muted))]">
                          {t.scheduleHint}
                        </p>
                      )
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={downloadingTemplate}
                      onClick={() => {
                        setTemplateMode(
                          activeScheduleTab === 'next_month'
                            ? 'next_month'
                            : 'current_month'
                        );
                        setTemplateModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-emerald-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50"
                    >
                      {downloadingTemplate ? (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin text-emerald-400"
                          aria-hidden
                        />
                      ) : (
                        <FileSpreadsheet
                          className="w-3.5 h-3.5 text-emerald-400"
                          aria-hidden
                        />
                      )}
                      <span>{t.downloadTemplate}</span>
                    </button>

                    <button
                      type="button"
                      disabled={uploadingSchedule || staffList.length === 0}
                      onClick={() => uploadInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-amber-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50"
                    >
                      {uploadingSchedule ? (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin text-amber-400"
                          aria-hidden
                        />
                      ) : (
                        <Upload
                          className="w-3.5 h-3.5 text-amber-400"
                          aria-hidden
                        />
                      )}
                      <span>
                        {uploadingSchedule
                          ? t.uploadingSchedule
                          : t.uploadSchedule}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={staffList.length === 0}
                      onClick={() => {
                        const nextWeek = getNextWeekMondayToSundayRange(
                          zonedNow.isoDate
                        );
                        setExportFrom(nextWeek.from);
                        setExportTo(nextWeek.to);
                        setDownloadModalOpen(true);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-indigo-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                        activeScheduleTab === 'next_month'
                          ? nextMonthDownloadBlinkCls
                          : currentMonthDownloadBlinkCls
                      }`}
                    >
                      <Download
                        className="w-3.5 h-3.5 text-indigo-400"
                        aria-hidden
                      />
                      <span>{t.downloadSchedule}</span>
                    </button>

                    {showAddScheduleButton && (
                      <button
                        type="button"
                        disabled={
                          addingScheduleForTab === activeScheduleTab ||
                          staffList.length === 0
                        }
                        onClick={() =>
                          handleAddScheduleForTab(activeScheduleTab)
                        }
                        className="save-schedule-blink inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black border transition cursor-pointer disabled:opacity-60"
                      >
                        {addingScheduleForTab === activeScheduleTab ? (
                          <Loader2
                            className="w-3.5 h-3.5 animate-spin"
                            aria-hidden
                          />
                        ) : (
                          <CalendarPlus className="w-3.5 h-3.5" aria-hidden />
                        )}
                        <span>
                          {addingScheduleForTab === activeScheduleTab
                            ? t.addingScheduleBtn
                            : activeScheduleTab === 'next_month'
                            ? addNextMonthScheduleLabel
                            : t.addScheduleBtn}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={savingSchedule || staffList.length === 0}
                      onClick={handleSaveMonthlySchedule}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black border transition cursor-pointer disabled:opacity-60 ${
                        hasUnsavedActiveSchedule
                          ? 'save-schedule-blink'
                          : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500/60'
                      }`}
                    >
                      {savingSchedule ? (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <Save className="w-3.5 h-3.5" aria-hidden />
                      )}
                      <span>{t.saveMonthlySchedule}</span>
                    </button>
                  </div>
                </div>

                {staffList.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                    {t.noStaff}
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-2xl border border-[rgb(var(--line)/0.12)]">
                    <table className="w-full border-collapse text-xs min-w-[3300px]">
                      <thead>
                        <tr className="bg-amber-500/15 text-[rgb(var(--fg))]">
                          <th
                            rowSpan={2}
                            className="sticky start-0 z-20 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.14)] px-3 py-2 text-start font-black min-w-[160px] max-w-[160px] whitespace-nowrap"
                          >
                            {t.name}
                          </th>
                          <th
                            rowSpan={2}
                            className="sticky start-[160px] z-20 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.14)] px-3 py-2 text-start font-black min-w-[115px] max-w-[115px] whitespace-nowrap"
                          >
                            {t.role}
                          </th>
                          {activeDays.map((day) => {
                            const isToday = day.isoDate === zonedNow.isoDate;
                            return (
                              <th
                                key={day.isoDate}
                                colSpan={2}
                                className={`border-e border-b border-[rgb(var(--line)/0.14)] px-2 py-2 text-center font-black min-w-[132px] whitespace-nowrap ${
                                  isToday
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-[rgb(var(--panel-2))]'
                                }`}
                              >
                                {day.shortLabel} {day.dayOfMonth}
                              </th>
                            );
                          })}
                        </tr>
                        <tr className="bg-[rgb(var(--panel-2))] text-[11px] text-[rgb(var(--muted))]">
                          {activeDays.map((day) => (
                            <th
                              key={`${day.isoDate}-sub`}
                              colSpan={2}
                              className="border-e border-b border-[rgb(var(--line)/0.14)] px-1 py-1.5 text-center font-bold whitespace-nowrap"
                            >
                              <div className="grid grid-cols-2 divide-x divide-[rgb(var(--line)/0.12)]">
                                <span>{t.start}</span>
                                <span>{t.finish}</span>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>

                      <tbody>
                        {staffList.map((member) => (
                          <tr
                            key={member.id}
                            className="hover:bg-[rgb(var(--panel-2)/0.55)]"
                          >
                            <td className="sticky start-0 z-10 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.12)] px-3 py-2 font-black whitespace-nowrap truncate max-w-[160px] notranslate">
                              {member.full_name}
                            </td>
                            <td className="sticky start-[160px] z-10 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.12)] px-3 py-2 font-bold text-[rgb(var(--muted))] whitespace-nowrap truncate max-w-[115px]">
                              {getRoleLabel(member.role, t)}
                            </td>

                            {activeDays.map((day) => {
                              const isEditableDate = isFutureScheduleDate(
                                day.isoDate
                              );
                              const lockedLeave =
                                approvedLeaveLocksByStaffDate.get(
                                  `${member.id}__${day.isoDate}`
                                );
                              const cell = activeDrafts[member.id]?.[day.isoDate];
                              const isOff =
                                Boolean(lockedLeave) ||
                                Boolean(cell?.is_day_off_or_leave);
                              const cellStart = cell?.start_time || '09:00';
                              const cellEnd = cell?.end_time || '17:00';
                              const cellOvernight =
                                !isOff && isOvernightShift(cellStart, cellEnd);

                              if (lockedLeave) {
                                return (
                                  <td
                                    key={day.isoDate}
                                    colSpan={2}
                                    className="border-e border-b border-[rgb(var(--line)/0.12)] p-1"
                                  >
                                    <div
                                      title={`${lockedLeave.reason} (${t.approved})`}
                                      aria-disabled="true"
                                      className="w-full h-10 rounded-lg bg-rose-700/90 text-white font-black text-[11px] flex items-center justify-center gap-1 cursor-not-allowed select-none whitespace-nowrap px-2"
                                    >
                                      <Lock
                                        className="w-3 h-3 shrink-0"
                                        aria-hidden
                                      />
                                      <span>
                                        {getDayOffLabel(
                                          lockedLeave.noteType,
                                          t
                                        )}
                                      </span>
                                    </div>
                                  </td>
                                );
                              }

                              if (!isEditableDate) {
                                return (
                                  <td
                                    key={day.isoDate}
                                    colSpan={2}
                                    className="border-e border-b border-[rgb(var(--line)/0.12)] p-1"
                                  >
                                    <button
                                      type="button"
                                      disabled
                                      aria-disabled="true"
                                      title={t.pastOrTodayLockedMsg}
                                      className={`w-full h-10 rounded-lg font-bold text-[11px] flex items-center justify-center gap-1 cursor-not-allowed opacity-65 select-none whitespace-nowrap px-2 ${
                                        isOff
                                          ? 'bg-rose-600/80 text-white'
                                          : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] border border-[rgb(var(--line)/0.12)]'
                                      }`}
                                    >
                                      <Lock
                                        className="w-3 h-3 shrink-0"
                                        aria-hidden
                                      />
                                      <span className="notranslate">
                                        {isOff
                                          ? getDayOffLabel(
                                              cell?.day_note_type || 'day_off',
                                              t
                                            )
                                          : `${cellStart} - ${cellEnd}${
                                              cellOvernight ? ' +1d' : ''
                                            }`}
                                      </span>
                                    </button>
                                  </td>
                                );
                              }

                              return (
                                <td
                                  key={day.isoDate}
                                  colSpan={2}
                                  className="border-e border-b border-[rgb(var(--line)/0.12)] p-1"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openCellEditor(
                                        activeScheduleTab,
                                        member.id,
                                        day
                                      )
                                    }
                                    className={`w-full h-10 rounded-lg font-bold text-[11px] flex items-center justify-center transition cursor-pointer whitespace-nowrap px-1.5 ${
                                      isOff
                                        ? 'bg-rose-600 text-white hover:bg-rose-500'
                                        : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--fg))] hover:border-indigo-500/50 border border-[rgb(var(--line)/0.12)]'
                                    }`}
                                  >
                                    {isOff ? (
                                      <span>
                                        {getDayOffLabel(
                                          cell?.day_note_type || 'day_off',
                                          t
                                        )}
                                      </span>
                                    ) : (
                                      <span className="grid grid-cols-2 w-full divide-x divide-[rgb(var(--line)/0.15)] font-mono tabular-nums notranslate">
                                        <span className="px-1">{cellStart}</span>
                                        <span className="px-1 inline-flex items-center justify-center gap-0.5">
                                          <span>{cellEnd}</span>
                                          {cellOvernight && (
                                            <span className="text-[8px] font-black text-indigo-400">
                                              +1d
                                            </span>
                                          )}
                                        </span>
                                      </span>
                                    )}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : activeSection === 'attendance' ? (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-black">
                      {t.attendanceTitle} — {monthTitle}
                    </h2>
                    {t.attendanceHint && (
                      <p className="text-xs text-[rgb(var(--muted))]">
                        {t.attendanceHint}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={attendanceStaffFilter}
                      onChange={(e) => setAttendanceStaffFilter(e.target.value)}
                      aria-label={t.filterAttendanceAria}
                      className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs font-bold"
                    >
                      <option value="all">{t.allStaff}</option>
                      {staffList.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.full_name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => handleExportAttendance('pdf')}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-indigo-500/50 text-xs font-black transition cursor-pointer ${attendancePdfBlinkCls}`}
                    >
                      <Printer
                        className="w-3.5 h-3.5 text-indigo-400"
                        aria-hidden
                      />
                      <span>{t.downloadPdf}</span>
                    </button>
                  </div>
                </div>

                {attendanceStaffRows.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                    {t.noStaff}
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-2xl border border-[rgb(var(--line)/0.12)]">
                    <table className="w-full border-collapse text-xs min-w-[2600px]">
                      <thead>
                        <tr className="bg-[rgb(var(--panel-2))]">
                          <th className="sticky start-0 z-20 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.14)] px-3 py-2.5 text-start font-black min-w-[165px] max-w-[165px]">
                            {t.name}
                          </th>
                          <th className="border-e border-b border-[rgb(var(--line)/0.14)] px-2.5 py-2.5 text-center font-black">
                            {t.days}
                          </th>
                          <th className="border-e border-b border-[rgb(var(--line)/0.14)] px-2.5 py-2.5 text-center font-black">
                            {t.late}
                          </th>
                          <th className="border-e border-b border-[rgb(var(--line)/0.14)] px-2.5 py-2.5 text-center font-black">
                            {t.early}
                          </th>
                          <th className="border-e border-b border-[rgb(var(--line)/0.14)] px-2.5 py-2.5 text-center font-black">
                            {t.hours}
                          </th>
                          {monthDays.map((day) => (
                            <th
                              key={day.isoDate}
                              className="border-e border-b border-[rgb(var(--line)/0.14)] px-2 py-2 text-center font-black min-w-[92px]"
                            >
                              {day.shortLabel} {day.dayOfMonth}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {attendanceStaffRows.map((member) => {
                          const sum = attendanceSummaryByStaff.get(
                            member.id
                          ) || {
                            presentDays: 0,
                            lateCount: 0,
                            earlyExitCount: 0,
                            totalMinutes: 0,
                          };
                          return (
                            <tr
                              key={member.id}
                              className="hover:bg-[rgb(var(--panel-2)/0.5)]"
                            >
                              <td className="sticky start-0 z-10 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.12)] px-3 py-2 font-black whitespace-nowrap truncate max-w-[165px] notranslate">
                                {member.full_name}
                              </td>
                              <td className="border-e border-b border-[rgb(var(--line)/0.12)] px-2 py-2 text-center font-bold text-emerald-400">
                                {sum.presentDays}
                              </td>
                              <td className="border-e border-b border-[rgb(var(--line)/0.12)] px-2 py-2 text-center font-bold text-amber-400">
                                {sum.lateCount}
                              </td>
                              <td className="border-e border-b border-[rgb(var(--line)/0.12)] px-2 py-2 text-center font-bold text-rose-400">
                                {sum.earlyExitCount}
                              </td>
                              <td className="border-e border-b border-[rgb(var(--line)/0.12)] px-2 py-2 text-center font-mono font-bold notranslate">
                                {formatMinutesDuration(sum.totalMinutes)}
                              </td>
                              {monthDays.map((day) => {
                                const rec = attendanceByStaffDate.get(
                                  `${member.id}__${day.isoDate}`
                                );
                                const stats = computeAttendanceAnalytics(
                                  member.id,
                                  day,
                                  rec
                                );
                                const isVacationOrHoliday =
                                  stats.dayNoteType === 'vacation' ||
                                  stats.dayNoteType === 'holiday';
                                const isOffDay =
                                  stats.status === 'off' &&
                                  !isVacationOrHoliday;

                                const badgeCls = isVacationOrHoliday
                                  ? 'bg-slate-400/25 text-slate-200 border border-slate-400/40'
                                  : isOffDay
                                  ? 'bg-amber-400/25 text-amber-200 border border-amber-400/45'
                                  : stats.isOvertime
                                  ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/35'
                                  : stats.status === 'absent'
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                                  : stats.isLate
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';

                                return (
                                  <td
                                    key={day.isoDate}
                                    className="border-e border-b border-[rgb(var(--line)/0.12)] p-1"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openAttendanceEditor(member.id, day)
                                      }
                                      className={`w-full rounded-lg px-1.5 py-1.5 text-[10px] font-bold flex flex-col items-center gap-0.5 cursor-pointer transition ${badgeCls}`}
                                    >
                                      <span>
                                        {getStatusLabel(stats.status, t)}
                                      </span>
                                      <span className="font-mono opacity-90 notranslate">
                                        {stats.checkIn}-{stats.checkOut}
                                      </span>
                                      {stats.lateMinutes > 0 && (
                                        <span className="text-[9px] text-amber-300 font-black">
                                          {t.late} +{stats.lateMinutes}m
                                        </span>
                                      )}
                                      {stats.overtimeMinutes > 0 && (
                                        <span className="text-[9px] text-indigo-200 font-black">
                                          +
                                          {formatMinutesDuration(
                                            stats.overtimeMinutes
                                          )}
                                        </span>
                                      )}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : activeSection === 'leaves' ? (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-black">{t.leavesTitle}</h2>
                    <p className="text-xs text-[rgb(var(--muted))]">
                      {t.leavesHint}
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handleCreateLeave}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3"
                >
                  <select
                    value={leaveStaffId}
                    onChange={(e) => setLeaveStaffId(e.target.value)}
                    className={inputCls}
                  >
                    {staffList.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name}
                      </option>
                    ))}
                  </select>

                  <select
                    value={leaveType}
                    onChange={(e) =>
                      setLeaveType(e.target.value as LeaveType)
                    }
                    className={inputCls}
                  >
                    <option value="vacation">{t.vacation}</option>
                    <option value="holiday">{t.holiday}</option>
                  </select>

                  <select
                    value={leaveInitialStatus}
                    onChange={(e) =>
                      setLeaveInitialStatus(e.target.value as ApprovalStatus)
                    }
                    className={inputCls}
                  >
                    <option value="pending">{t.pending}</option>
                    <option value="approved">{t.approved}</option>
                    <option value="rejected">{t.rejected}</option>
                  </select>

                  <input
                    type="date"
                    value={dateFrom}
                    onChange={(e) => setDateFrom(e.target.value)}
                    className={inputCls}
                  />

                  <input
                    type="date"
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className={inputCls}
                  />

                  <input
                    type="text"
                    value={leaveReason}
                    onChange={(e) => setLeaveReason(e.target.value)}
                    placeholder={t.reasonPlaceholder}
                    className={inputCls}
                  />

                  <button
                    type="submit"
                    disabled={savingLeave || !leaveStaffId}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    {savingLeave ? (
                      <Loader2
                        className="w-4 h-4 animate-spin"
                        aria-hidden
                      />
                    ) : (
                      <span>{t.addRequest}</span>
                    )}
                  </button>
                </form>

                {pendingLeaves.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                    {t.noLeaves}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {pendingLeaves.map((lv) => {
                      const isBusy = updatingLeaveId === lv.id;
                      return (
                        <div
                          key={lv.id}
                          className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-black notranslate">
                                {staffNameById.get(lv.staff_id) || lv.staff_id}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/15 text-indigo-300">
                                {lv.leave_type === 'holiday'
                                  ? t.holiday
                                  : t.vacation}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-300">
                                {t.pending}
                              </span>
                            </div>
                            <p className="text-[11px] text-[rgb(var(--muted))] font-mono notranslate">
                              {lv.date_from} → {lv.date_to}
                              {lv.reason ? ` • ${lv.reason}` : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleLeaveStatusChange(lv, 'approved')
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden />
                              <span>{t.approve}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleLeaveStatusChange(lv, 'rejected')
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                            >
                              <Ban className="w-3.5 h-3.5" aria-hidden />
                              <span>{t.reject}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-black">{t.overtimeTitle}</h2>
                  <p className="text-xs text-[rgb(var(--muted))]">
                    {t.overtimeSubtitle}
                  </p>
                </div>

                {overtimeCandidates.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                    {t.noOvertime}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {overtimeCandidates.map((item) => {
                      const isBusy = updatingOvertimeId === item.record.id;
                      const badgeCls =
                        item.decision === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                          : item.decision === 'declined'
                          ? 'bg-rose-500/15 text-rose-300 border border-rose-500/35'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/35';
                      const badgeText =
                        item.decision === 'approved'
                          ? t.overtimeDecisionApproved
                          : item.decision === 'declined'
                          ? t.overtimeDecisionDeclined
                          : t.overtimeDecisionPending;

                      return (
                        <div
                          key={item.record.id}
                          className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-black notranslate">
                                {item.staff.full_name}
                              </span>
                              <span className="text-[11px] text-[rgb(var(--muted))]">
                                ({getRoleLabel(item.staff.role, t)})
                              </span>
                              <span className="font-mono text-[11px] text-indigo-300 notranslate">
                                {item.record.work_date}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${badgeCls}`}
                              >
                                {badgeText}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-4 text-[11px] text-[rgb(var(--muted))] font-mono notranslate">
                              <span>
                                {t.scheduledEnd}:{' '}
                                <strong className="text-[rgb(var(--fg))]">
                                  {item.scheduledEnd}
                                </strong>
                              </span>
                              <span>
                                {t.actualCheckOut}:{' '}
                                <strong className="text-[rgb(var(--fg))]">
                                  {item.actualCheckOut}
                                </strong>
                              </span>
                              <span>
                                {t.extraTime}:{' '}
                                <strong className="text-indigo-300">
                                  +{formatMinutesDuration(item.overtimeMinutes)}
                                </strong>
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleApproveOvertime(item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2
                                  className="w-3.5 h-3.5 animate-spin"
                                  aria-hidden
                                />
                              ) : (
                                <Check className="w-3.5 h-3.5" aria-hidden />
                              )}
                              <span>{t.approvedExtraHour}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeclineOvertime(item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2
                                  className="w-3.5 h-3.5 animate-spin"
                                  aria-hidden
                                />
                              ) : (
                                <Ban className="w-3.5 h-3.5" aria-hidden />
                              )}
                              <span>{t.declinedExtraHours}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </main>

          <SubscriptionGraceModal
            open={graceModalOpen}
            evaluation={subscriptionEval}
            paymentHref={paymentHref}
            onClose={() => setGraceModalOpen(false)}
            dir={dir}
          />

          {backupModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
              <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-[rgb(var(--panel))] border border-amber-400/40 p-6 space-y-4 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <DatabaseBackup
                      className="w-5 h-5 text-amber-400 shrink-0"
                      aria-hidden
                    />
                    <h3 className="text-sm font-black text-amber-300">
                      {t.backupModalTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBackupModalOpen(false)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <p className="text-xs leading-relaxed text-[rgb(var(--muted))]">
                  {t.backupModalBody}
                </p>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={staffList.length === 0 || downloadingTemplate}
                    onClick={async () => {
                      setDownloadingTemplate(true);
                      try {
                        await downloadHorizontalScheduleXlsx({
                          filename: `backup_schedule_${zonedNow.year}-${String(
                            zonedNow.month
                          ).padStart(2, '0')}.xlsx`,
                          restaurantName:
                            restaurantMeta.name || restaurantId || 'Restaurant',
                          days: monthDays,
                          staffList,
                          scheduleDrafts: currentMonthDrafts,
                          approvedLeaveLocksByStaffDate,
                          leavesList,
                          t,
                        });
                        notify('success', t.exportSuccess);
                      } catch {
                        notify('error', t.excelExportError);
                      } finally {
                        setDownloadingTemplate(false);
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    <FileSpreadsheet className="w-4 h-4" aria-hidden />
                    <span>{t.backupDownloadSchedule}</span>
                  </button>

                  <button
                    type="button"
                    disabled={staffList.length === 0}
                    onClick={() => handleExportAttendance('pdf')}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    <Printer className="w-4 h-4" aria-hidden />
                    <span>{t.backupDownloadAttendancePdf}</span>
                  </button>

                  <button
                    type="button"
                    disabled={staffList.length === 0}
                    onClick={() => handleExportAttendance('excel')}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-emerald-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    <Download
                      className="w-4 h-4 text-emerald-400"
                      aria-hidden
                    />
                    <span>{t.backupDownloadAttendanceExcel}</span>
                  </button>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setBackupModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold cursor-pointer"
                  >
                    {t.close}
                  </button>
                </div>
              </div>
            </div>
          )}

          {templateModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
              <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black">{t.templateModalTitle}</h3>
                  <button
                    type="button"
                    onClick={() => setTemplateModalOpen(false)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] cursor-pointer">
                    <input
                      type="radio"
                      name="templateMode"
                      checked={templateMode === 'current_month'}
                      onChange={() => setTemplateMode('current_month')}
                    />
                    <span className="font-bold">
                      {currentMonthTabLabel} ({monthTitle})
                    </span>
                  </label>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] cursor-pointer">
                    <input
                      type="radio"
                      name="templateMode"
                      checked={templateMode === 'next_month'}
                      onChange={() => setTemplateMode('next_month')}
                    />
                    <span className="font-bold">
                      {nextMonthTabLabel} ({nextMonthTitle})
                    </span>
                  </label>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] cursor-pointer">
                    <input
                      type="radio"
                      name="templateMode"
                      checked={templateMode === 'current_week'}
                      onChange={() => setTemplateMode('current_week')}
                    />
                    <span className="font-bold">{t.templateCurrentWeek}</span>
                  </label>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] cursor-pointer">
                    <input
                      type="radio"
                      name="templateMode"
                      checked={templateMode === 'next_week'}
                      onChange={() => setTemplateMode('next_week')}
                    />
                    <span className="font-bold">{t.templateNextWeek}</span>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setTemplateModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingTemplate}
                    onClick={handleDownloadScheduleTemplate}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    {downloadingTemplate ? (
                      <Loader2
                        className="w-4 h-4 animate-spin"
                        aria-hidden
                      />
                    ) : (
                      <FileSpreadsheet className="w-4 h-4" aria-hidden />
                    )}
                    <span>{t.downloadTemplate}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {uploadModalState && (
            <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
              <div className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.16)] p-6 space-y-5 shadow-2xl">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <FileSpreadsheet
                      className="w-5 h-5 text-emerald-400 shrink-0"
                      aria-hidden
                    />
                    <h3 className="text-sm font-black">{t.uploadModalTitle}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUploadModalState(null)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-emerald-300">
                        {t.uploadAppliedCardTitle}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-xs font-black bg-emerald-500/20 text-emerald-300 tabular-nums">
                        {uploadModalState.appliedDetails.length}
                      </span>
                    </div>
                    {uploadModalState.appliedDetails.length === 0 ? (
                      <p className="text-[11px] text-[rgb(var(--muted))]">
                        {t.uploadNoApplied}
                      </p>
                    ) : (
                      <ul className="space-y-1.5 max-h-40 overflow-y-auto pe-1 text-[11px]">
                        {uploadModalState.appliedDetails.map((item, idx) => (
                          <li
                            key={`${item.staffId}-${item.isoDate}-${idx}`}
                            className="rounded-lg bg-[rgb(var(--panel)/0.75)] px-2.5 py-1.5 flex items-center justify-between gap-2"
                          >
                            <span className="font-bold truncate notranslate">
                              {item.staffName} • {item.isoDate}
                            </span>
                            <span className="font-mono font-black text-emerald-300 shrink-0 notranslate">
                              {item.summary}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      uploadModalState.skippedDetails.length > 0
                        ? 'import-failed-blink'
                        : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.12)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-rose-300">
                        {t.uploadFailedCardTitle}
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-xs font-black bg-rose-500/20 text-rose-300 tabular-nums">
                        {uploadModalState.skippedDetails.length}
                      </span>
                    </div>
                    {uploadModalState.skippedDetails.length === 0 ? (
                      <p className="text-[11px] text-[rgb(var(--muted))]">
                        {t.uploadNoLocked}
                      </p>
                    ) : (
                      <ul className="space-y-1.5 max-h-40 overflow-y-auto pe-1 text-[11px]">
                        {uploadModalState.skippedDetails.map((item, idx) => (
                          <li
                            key={`${item.staffId}-${item.isoDate}-${idx}`}
                            className="rounded-lg bg-[rgb(var(--panel)/0.8)] px-2.5 py-1.5 space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold truncate notranslate">
                                {item.staffName} • {item.isoDate}
                              </span>
                              {item.attemptedValue && (
                                <span className="font-mono text-[10px] text-amber-300 shrink-0 notranslate">
                                  {item.attemptedValue}
                                </span>
                              )}
                            </div>
                            <p className="text-[10px] text-rose-200 font-semibold">
                              {getSkippedReasonLabel(item.reasonKind)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5 space-y-2">
                  <h4 className="text-xs font-black text-rose-400">
                    {t.uploadLockedListTitle} (
                    {uploadModalState.lockedDetails.length})
                  </h4>
                  {uploadModalState.lockedDetails.length === 0 ? (
                    <p className="text-xs text-[rgb(var(--muted))]">
                      {t.uploadNoLocked}
                    </p>
                  ) : (
                    <ul className="space-y-1.5 max-h-44 overflow-y-auto pe-1">
                      {uploadModalState.lockedDetails.map((item, idx) => (
                        <li
                          key={`${item.staffId}-${item.isoDate}-${idx}`}
                          className="text-xs rounded-xl bg-[rgb(var(--panel))] border border-rose-500/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="font-black notranslate">
                              {item.staffName}
                            </span>{' '}
                            <span className="font-mono text-[11px] text-rose-400 notranslate">
                              ({item.isoDate})
                            </span>{' '}
                            <span className="text-[11px] text-[rgb(var(--muted))]">
                              — {getDayOffLabel(item.noteType, t)}: {item.reason}
                            </span>
                          </div>
                          {item.attemptedValue && (
                            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 notranslate">
                              {item.attemptedValue}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setUploadModalState(null)}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer"
                  >
                    {t.close}
                  </button>
                </div>
              </div>
            </div>
          )}

          {downloadModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
              <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black">{t.exportTitle}</h3>
                  <button
                    type="button"
                    onClick={() => setDownloadModalOpen(false)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <div className="space-y-2">
                  <label className="block text-xs font-bold text-[rgb(var(--muted))]">
                    {t.exportRange}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setExportRangeMode('month')}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        exportRangeMode === 'month'
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.14)]'
                      }`}
                    >
                      {t.exportFullMonth}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExportRangeMode('next_week')}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        exportRangeMode === 'next_week'
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.14)]'
                      }`}
                    >
                      {t.exportNextWeek}
                    </button>
                    <button
                      type="button"
                      onClick={() => setExportRangeMode('custom')}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                        exportRangeMode === 'custom'
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.14)]'
                      }`}
                    >
                      {t.exportCustom}
                    </button>
                  </div>

                  {exportRangeMode === 'custom' && (
                    <div className="grid grid-cols-2 gap-2.5 pt-2">
                      <div>
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          {t.exportFrom}
                        </label>
                        <input
                          type="date"
                          value={exportFrom}
                          onChange={(e) => setExportFrom(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          {t.exportTo}
                        </label>
                        <input
                          type="date"
                          value={exportTo}
                          onChange={(e) => setExportTo(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-[rgb(var(--muted))]">
                      {t.exportRoles}
                    </label>
                    <button
                      type="button"
                      onClick={() => setExportRoles([...ROLE_ORDER])}
                      className="text-[11px] font-bold text-indigo-400 hover:underline cursor-pointer"
                    >
                      {t.exportAllRoles}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ROLE_ORDER.map((r) => {
                      const active = exportRoles.includes(r);
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => toggleExportRole(r)}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-bold border cursor-pointer ${
                            active
                              ? 'bg-indigo-600/20 text-indigo-300 border-indigo-500/50'
                              : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] border-[rgb(var(--line)/0.12)]'
                          }`}
                        >
                          {getRoleLabel(r, t)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setDownloadModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSchedulePdf}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer"
                  >
                    <Printer className="w-4 h-4" aria-hidden />
                    <span>{t.exportAction}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {addTeamModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
              <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black">{t.addTeam}</h3>
                  <button
                    type="button"
                    onClick={() => setAddTeamModalOpen(false)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <form onSubmit={handleCreateMember} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                      {t.fullName}
                    </label>
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      className={inputCls}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.role}
                      </label>
                      <select
                        value={role}
                        onChange={(e) =>
                          setRole(normalizeStaffRole(e.target.value))
                        }
                        className={inputCls}
                      >
                        {ROLE_ORDER.map((r) => (
                          <option key={r} value={r}>
                            {getRoleLabel(r, t)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.phoneNumber}
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.username}
                      </label>
                      <input
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        required
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.password}
                      </label>
                      <div className="relative">
                        <input
                          type={showAddPassword ? 'text' : 'password'}
                          value={passwordPlain}
                          onChange={(e) => setPasswordPlain(e.target.value)}
                          required
                          className={`${inputCls} pe-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowAddPassword((p) => !p)}
                          aria-label={
                            showAddPassword ? t.hidePassword : t.showPassword
                          }
                          className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                        >
                          {showAddPassword ? (
                            <EyeOff className="w-4 h-4" aria-hidden />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setAddTeamModalOpen(false)}
                      className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={savingMember}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                    >
                      {savingMember ? (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <UserPlus className="w-4 h-4" aria-hidden />
                      )}
                      <span>{t.saveMember}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {editingMember && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
              <div className="w-full max-w-lg max-h-[90dvh] overflow-y-auto rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black">{t.editMember}</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMember(null);
                      setShowEditPassword(false);
                    }}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <form onSubmit={handleUpdateMember} className="space-y-3">
                  <div>
                    <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                      {t.fullName}
                    </label>
                    <input
                      type="text"
                      value={editingMember.full_name}
                      onChange={(e) =>
                        setEditingMember({
                          ...editingMember,
                          full_name: e.target.value,
                        })
                      }
                      required
                      className={inputCls}
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.role}
                      </label>
                      <select
                        value={normalizeStaffRole(editingMember.role)}
                        onChange={(e) =>
                          setEditingMember({
                            ...editingMember,
                            role: normalizeStaffRole(e.target.value),
                          })
                        }
                        className={inputCls}
                      >
                        {ROLE_ORDER.map((r) => (
                          <option key={r} value={r}>
                            {getRoleLabel(r, t)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.phoneNumber}
                      </label>
                      <input
                        type="tel"
                        value={editingMember.phone || ''}
                        onChange={(e) =>
                          setEditingMember({
                            ...editingMember,
                            phone: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.username}
                      </label>
                      <input
                        type="text"
                        value={editingMember.username}
                        onChange={(e) =>
                          setEditingMember({
                            ...editingMember,
                            username: e.target.value,
                          })
                        }
                        required
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.password}
                      </label>
                      <div className="relative">
                        <input
                          type={showEditPassword ? 'text' : 'password'}
                          value={editingMember.password_plain}
                          onChange={(e) =>
                            setEditingMember({
                              ...editingMember,
                              password_plain: e.target.value,
                            })
                          }
                          required
                          className={`${inputCls} pe-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditPassword((p) => !p)}
                          aria-label={
                            showEditPassword ? t.hidePassword : t.showPassword
                          }
                          className="absolute end-2.5 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                        >
                          {showEditPassword ? (
                            <EyeOff className="w-4 h-4" aria-hidden />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingMember.is_active}
                      onChange={(e) =>
                        setEditingMember({
                          ...editingMember,
                          is_active: e.target.checked,
                        })
                      }
                    />
                    <span>{t.activeAccount}</span>
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMember(null);
                        setShowEditPassword(false);
                      }}
                      className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={updatingMember}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                    >
                      {updatingMember ? (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <Save className="w-4 h-4" aria-hidden />
                      )}
                      <span>{t.updateMember}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {editingCell && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
              <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black notranslate">
                      {staffNameById.get(editingCell.staffId)}
                    </h3>
                    <p className="text-xs text-[rgb(var(--muted))] font-mono notranslate">
                      {editingCell.isoDate}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingCell(null)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <label className="flex items-center gap-2.5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs font-black text-rose-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editDraft.is_day_off_or_leave}
                    onChange={(e) =>
                      setEditDraft((prev) => ({
                        ...prev,
                        is_day_off_or_leave: e.target.checked,
                        day_note_type: e.target.checked
                          ? prev.day_note_type === 'none'
                            ? 'day_off'
                            : prev.day_note_type
                          : 'none',
                      }))
                    }
                  />
                  <span>{t.dayOffRed}</span>
                </label>

                {editDraft.is_day_off_or_leave ? (
                  <div>
                    <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                      {t.leaveType}
                    </label>
                    <select
                      value={
                        editDraft.day_note_type === 'none'
                          ? 'day_off'
                          : editDraft.day_note_type
                      }
                      onChange={(e) =>
                        setEditDraft((prev) => ({
                          ...prev,
                          day_note_type: e.target.value as DayNoteType,
                        }))
                      }
                      className={inputCls}
                    >
                      <option value="day_off">{t.dayOffOption}</option>
                      <option value="vacation">{t.vacationOption}</option>
                      <option value="holiday">{t.holidayOption}</option>
                    </select>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                          {t.start}
                        </label>
                        <input
                          type="time"
                          value={editDraft.start_time}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              start_time: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                          {t.finish}
                        </label>
                        <input
                          type="time"
                          value={editDraft.end_time}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              end_time: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>
                    </div>
                    {isEditDraftOvernight && (
                      <p className="text-[11px] font-bold text-indigo-300 bg-indigo-500/10 border border-indigo-500/25 rounded-xl px-3 py-2">
                        {t.overnightHint}
                      </p>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    {t.note}
                  </label>
                  <input
                    type="text"
                    value={editDraft.owner_note}
                    onChange={(e) =>
                      setEditDraft((prev) => ({
                        ...prev,
                        owner_note: e.target.value,
                      }))
                    }
                    className={inputCls}
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingCell(null)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyCellEdit}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
                  >
                    {t.apply}
                  </button>
                </div>
              </div>
            </div>
          )}

          {editingAttendance && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
              <div className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-black notranslate">
                      {staffNameById.get(editingAttendance.staffId)}
                    </h3>
                    <p className="text-xs text-[rgb(var(--muted))] font-mono notranslate">
                      {editingAttendance.workDate}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingAttendance(null)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <form
                  onSubmit={handleSaveAttendanceRecord}
                  className="space-y-3"
                >
                  <div>
                    <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                      {t.status}
                    </label>
                    <select
                      value={editingAttendance.status}
                      onChange={(e) =>
                        setEditingAttendance((prev) =>
                          prev
                            ? {
                                ...prev,
                                status: e.target.value as AttendanceStatus,
                              }
                            : prev
                        )
                      }
                      className={inputCls}
                    >
                      <option value="present">{t.statusPresent}</option>
                      <option value="late">{t.statusLate}</option>
                      <option value="overtime">{t.statusOvertime}</option>
                      <option value="absent">{t.statusAbsent}</option>
                      <option value="off">{t.statusOff}</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="flex items-center gap-1 text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        <Clock className="w-3.5 h-3.5" aria-hidden />
                        <span>{t.checkIn}</span>
                      </label>
                      <input
                        type="time"
                        value={editingAttendance.checkIn}
                        onChange={(e) =>
                          setEditingAttendance((prev) =>
                            prev ? { ...prev, checkIn: e.target.value } : prev
                          )
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="flex items-center gap-1 text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        <Clock className="w-3.5 h-3.5" aria-hidden />
                        <span>{t.checkOut}</span>
                      </label>
                      <input
                        type="time"
                        value={editingAttendance.checkOut}
                        onChange={(e) =>
                          setEditingAttendance((prev) =>
                            prev ? { ...prev, checkOut: e.target.value } : prev
                          )
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="flex items-center gap-1 text-xs font-bold text-[rgb(var(--muted))] mb-1">
                      <Coffee className="w-3.5 h-3.5" aria-hidden />
                      <span>{t.breakMin}</span>
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={480}
                      value={editingAttendance.breakMinutes}
                      onChange={(e) =>
                        setEditingAttendance((prev) =>
                          prev
                            ? {
                                ...prev,
                                breakMinutes: Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                ),
                              }
                            : prev
                        )
                      }
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                      {t.note}
                    </label>
                    <input
                      type="text"
                      value={editingAttendance.note}
                      onChange={(e) =>
                        setEditingAttendance((prev) =>
                          prev ? { ...prev, note: e.target.value } : prev
                        )
                      }
                      className={inputCls}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditingAttendance(null)}
                      className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={savingAttendance}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                    >
                      {savingAttendance ? (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <Save className="w-4 h-4" aria-hidden />
                      )}
                      <span>{t.saveAttendance}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}