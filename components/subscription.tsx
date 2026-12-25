'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Calendar,
  CreditCard,
  ImagePlus,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  X,
} from 'lucide-react';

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

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export const SUBSCRIPTION_TEXT = {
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

export function normalizeSubscriptionStatus(val: unknown): SubscriptionDbStatus {
  if (val === 'paid' || val === 'unpaid' || val === 'suspended') {
    return val;
  }
  return 'paid';
}

export function getSafeTimezone(timeZone?: string | null): string {
  const clean = typeof timeZone === 'string' ? timeZone.trim() : '';
  return clean || 'Africa/Casablanca';
}

export function getCalendarDayKeyInTimezone(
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

export function dayKeyToUtcMs(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

export function formatSubscriptionDateLabel(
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

/**
 * Smart subscription phase evaluation:
 * 1. Locked: currentDayKey >= graceDayKey (or suspended when lockOnSuspended is true).
 * 2. Grace: !isLocked && expiresDayKey exists && currentDayKey >= expiresDayKey (interval between expiresDayKey and graceDayKey).
 * 3. Active: currentDayKey < expiresDayKey (or no expiration/grace date blocking access).
 */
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

export function SubscriptionBadge({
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

export function SubscriptionGraceModal({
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

export function SubscriptionLockedScreen({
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
            <span className="font-black text-rose-400 uppercase">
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

export function SubscriptionGate({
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