'use client';

import {
  useState,
  useEffect,
  useCallback,
  useRef,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  AlertTriangle,
  Lock,
  Calendar,
  Mail,
  Copy,
  Check,
  MessageCircle,
  CreditCard,
  LogOut,
  Loader2,
  X,
} from 'lucide-react';

export type SupportedLanguage = 'en' | 'fr' | 'ru' | 'ar' | 'es';
export type SubscriptionStatus = 'paid' | 'unpaid' | 'suspended';

export interface SubscriptionState {
  status: SubscriptionStatus;
  isActive: boolean;
  daysRemaining: number | null;
  isLocked: boolean;
  isBlocked: boolean;
  showDueModal: boolean;
  dueDateLabel: string | null;
  graceDateLabel: string | null;
  nextBillingDate: string | null;
  language: SupportedLanguage;
  restaurantName: string;
}

export interface AiorTeamContact {
  id: string;
  full_name: string;
  email: string;
  whatsapp: string;
}

const AIOR_TEAM_PROFILE_ID = '2d23d212-3f06-4a6a-828e-dcd7a1f56948';
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const SUPPORTED_LANGS = new Set<SupportedLanguage>(['en', 'fr', 'ru', 'ar', 'es']);

const FALLBACK_AIOR_TEAM: AiorTeamContact = {
  id: AIOR_TEAM_PROFILE_ID,
  full_name: 'AIOR Team',
  email: process.env.NEXT_PUBLIC_OWNER_EMAIL?.trim() || 'owner@aior-system.com',
  whatsapp: process.env.NEXT_PUBLIC_OWNER_WHATSAPP?.trim() || '212600000000',
};

const GATE_TEXT: Record<
  SupportedLanguage,
  {
    dueModalTitle: string;
    dueModalBodyWithGrace: string;
    dueModalBodyNoGrace: string;
    dueDateLabel: string;
    graceDateLabel: string;
    continueToPage: string;
    close: string;
    lockedTitle: string;
    lockedBody: string;
    remainingLabel: string;
    daysUnit: string;
    teamContactTitle: string;
    teamDefaultName: string;
    teamWhatsappLabel: string;
    copyEmail: string;
    copiedEmail: string;
    paymentButton: string;
    logout: string;
    loggingOut: string;
  }
> = {
  en: {
    dueModalTitle: 'Payment Due Date Reached',
    dueModalBodyWithGrace:
      'Your payment due date has arrived. On {graceDate}, your pages will be locked and customers will no longer see your restaurant.',
    dueModalBodyNoGrace:
      'Your payment due date has arrived. Please complete your payment to avoid locking your pages and hiding your restaurant from customers.',
    dueDateLabel: 'Subscription expires at',
    graceDateLabel: 'Lock date (Grace period started)',
    continueToPage: 'Continue',
    close: 'Close',
    lockedTitle: 'Notice: Subscription locked!',
    lockedBody:
      'Your subscription is unpaid, suspended, or the lock date has been reached. Pages are locked and customers cannot view your restaurant. Contact AIOR Team or proceed to payment.',
    remainingLabel: 'Time remaining',
    daysUnit: 'day(s)',
    teamContactTitle: 'AIOR Team Contact',
    teamDefaultName: 'AIOR Team',
    teamWhatsappLabel: 'WhatsApp',
    copyEmail: 'Copy email',
    copiedEmail: 'Copied',
    paymentButton: 'Go to Payment',
    logout: 'Logout',
    loggingOut: 'Logging out...',
  },
  ar: {
    dueModalTitle: 'وصل موعد الدفع',
    dueModalBodyWithGrace:
      'لقد وصل يوم الدفع. يوم {graceDate} سيتم إغلاق الصفحات ولن يعود الزبناء يرون مطعمك.',
    dueModalBodyNoGrace:
      'لقد وصل يوم الدفع. يرجى إتمام الدفع لتفادي إغلاق الصفحات وحجب المطعم عن الزبناء.',
    dueDateLabel: 'تاريخ انتهاء الاشتراك',
    graceDateLabel: 'تاريخ الإغلاق (بداية فترة السماح)',
    continueToPage: 'متابعة',
    close: 'إغلاق',
    lockedTitle: 'تنبيه: تم إغلاق الصفحة!',
    lockedBody:
      'الاشتراك غير مؤدى أو معلّق أو وصل تاريخ الإغلاق. تم إغلاق الصفحات ولن يرى الزبناء مطعمك. تواصل مع فريق AIOR أو انتقل لصفحة الدفع.',
    remainingLabel: 'الوقت المتبقي',
    daysUnit: 'يوم',
    teamContactTitle: 'التواصل مع فريق AIOR',
    teamDefaultName: 'فريق AIOR',
    teamWhatsappLabel: 'واتساب',
    copyEmail: 'نسخ البريد',
    copiedEmail: 'تم النسخ',
    paymentButton: 'الانتقال إلى الدفع',
    logout: 'تسجيل الخروج',
    loggingOut: 'جاري الخروج...',
  },
  fr: {
    dueModalTitle: 'Date de paiement atteinte',
    dueModalBodyWithGrace:
      'Votre date de paiement est arrivée. Le {graceDate}, vos pages seront verrouillées et les clients ne verront plus votre restaurant.',
    dueModalBodyNoGrace:
      'Votre date de paiement est arrivée. Veuillez régler votre abonnement pour éviter le verrouillage.',
    dueDateLabel: 'Expiration',
    graceDateLabel: 'Date de verrouillage',
    continueToPage: 'Continuer',
    close: 'Fermer',
    lockedTitle: 'Avis : pages verrouillées !',
    lockedBody:
      'Abonnement impayé, suspendu ou date de verrouillage atteinte. Contactez l’équipe AIOR ou passez au paiement.',
    remainingLabel: 'Temps restant',
    daysUnit: 'jour(s)',
    teamContactTitle: 'Contact équipe AIOR',
    teamDefaultName: 'Équipe AIOR',
    teamWhatsappLabel: 'WhatsApp',
    copyEmail: 'Copier',
    copiedEmail: 'Copié',
    paymentButton: 'Aller au paiement',
    logout: 'Déconnexion',
    loggingOut: 'Déconnexion...',
  },
  es: {
    dueModalTitle: 'Fecha de pago alcanzada',
    dueModalBodyWithGrace:
      'Llegó tu fecha de pago. El {graceDate} se bloquearán tus páginas y los clientes ya no verán tu restaurante.',
    dueModalBodyNoGrace:
      'Llegó tu fecha de pago. Completa el pago para evitar el bloqueo.',
    dueDateLabel: 'Vencimiento',
    graceDateLabel: 'Fecha de bloqueo',
    continueToPage: 'Continuar',
    close: 'Cerrar',
    lockedTitle: 'Aviso: ¡páginas bloqueadas!',
    lockedBody:
      'Suscripción impaga, suspendida o fecha de bloqueo alcanzada. Contacta al equipo AIOR o ve a pago.',
    remainingLabel: 'Tiempo restante',
    daysUnit: 'día(s)',
    teamContactTitle: 'Contacto equipo AIOR',
    teamDefaultName: 'Equipo AIOR',
    teamWhatsappLabel: 'WhatsApp',
    copyEmail: 'Copiar',
    copiedEmail: 'Copiado',
    paymentButton: 'Ir a pago',
    logout: 'Cerrar sesión',
    loggingOut: 'Cerrando sesión...',
  },
  ru: {
    dueModalTitle: 'Наступила дата оплаты',
    dueModalBodyWithGrace:
      'Наступил день оплаты. {graceDate} страницы будут заблокированы, и клиенты не смогут видеть ваш ресторан.',
    dueModalBodyNoGrace:
      'Наступил день оплаты. Пожалуйста, оплатите подписку, чтобы избежать блокировки.',
    dueDateLabel: 'Окончание подписки',
    graceDateLabel: 'Дата блокировки',
    continueToPage: 'Продолжить',
    close: 'Закрыть',
    lockedTitle: 'Внимание: страницы заблокированы!',
    lockedBody:
      'Подписка не оплачена, приостановлена или наступила дата блокировки. Свяжитесь с командой AIOR или перейдите к оплате.',
    remainingLabel: 'Осталось времени',
    daysUnit: 'дн.',
    teamContactTitle: 'Контакт команды AIOR',
    teamDefaultName: 'Команда AIOR',
    teamWhatsappLabel: 'WhatsApp',
    copyEmail: 'Копировать',
    copiedEmail: 'Скопировано',
    paymentButton: 'Перейти к оплате',
    logout: 'Выйти',
    loggingOut: 'Выход...',
  },
};

let cachedSupabase: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient | null {
  if (cachedSupabase) return cachedSupabase;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;

  cachedSupabase = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cachedSupabase;
}

export function normalizeLanguage(raw?: string | null): SupportedLanguage {
  if (!raw) return 'ar';
  const code = raw.trim().toLowerCase().slice(0, 2) as SupportedLanguage;
  return SUPPORTED_LANGS.has(code) ? code : 'ar';
}

function normalizeWhatsappDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

function startOfUtcDayMs(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function formatDateLabel(
  iso: string | null | undefined,
  locale: SupportedLanguage
): string | null {
  if (!iso) return null;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return null;
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(parsed));
  } catch {
    return new Date(parsed).toISOString().slice(0, 10);
  }
}

export function evaluateRestaurantSubscription(row: {
  name?: string | null;
  preferred_language?: string | null;
  subscription_status?: string | null;
  grace_period_started_at?: string | null;
  subscription_expires_at?: string | null;
  last_paid_at?: string | null;
  is_active?: boolean | null;
}): SubscriptionState {
  const language = normalizeLanguage(row.preferred_language);
  const status: SubscriptionStatus =
    row.subscription_status === 'unpaid' || row.subscription_status === 'suspended'
      ? row.subscription_status
      : 'paid';
  const isActive = row.is_active !== false;

  const now = Date.now();
  const todayStartMs = startOfUtcDayMs(now);

  const expiresMs = row.subscription_expires_at
    ? Date.parse(row.subscription_expires_at)
    : NaN;
  const hasValidExpiry = !Number.isNaN(expiresMs);

  const graceMs = row.grace_period_started_at
    ? Date.parse(row.grace_period_started_at)
    : NaN;
  const hasValidGrace = !Number.isNaN(graceMs);

  const dueDateLabel = formatDateLabel(row.subscription_expires_at, language);
  const graceDateLabel = formatDateLabel(row.grace_period_started_at, language);

  // 1) إغلاق فوري إذا كانت الحالة unpaid أو suspended
  const isUnpaidOrSuspended = status === 'unpaid' || status === 'suspended';

  // 2) إغلاق إذا وصل يوم grace_period_started_at أو فاتو
  const isGraceReached = hasValidGrace
    ? todayStartMs >= startOfUtcDayMs(graceMs)
    : false;

  const isLocked = isUnpaidOrSuspended || isGraceReached;

  // 3) نافذة منبثقة فقط إذا وصل يوم subscription_expires_at (أو فاتو) ولم يُغلق بعد
  const isExpiryReached = hasValidExpiry
    ? todayStartMs >= startOfUtcDayMs(expiresMs)
    : false;
  const showDueModal = !isLocked && isExpiryReached;

  const daysRemaining = hasValidGrace
    ? Math.max(0, Math.ceil((startOfUtcDayMs(graceMs) - todayStartMs) / MS_PER_DAY))
    : null;

  return {
    status,
    isActive,
    daysRemaining,
    isLocked,
    isBlocked: isLocked,
    showDueModal,
    dueDateLabel,
    graceDateLabel,
    nextBillingDate: dueDateLabel,
    language,
    restaurantName: row.name?.trim() || 'Restaurant',
  };
}

interface SubscriptionGateProps {
  restaurantId: string;
  paymentHref: string;
  children: ReactNode;
  showLogout?: boolean;
  onLogout?: () => Promise<void> | void;
  onStateChange?: (state: SubscriptionState) => void;
}

export function SubscriptionGate({
  restaurantId,
  paymentHref,
  children,
  showLogout = false,
  onLogout,
  onStateChange,
}: SubscriptionGateProps) {
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [dueModalOpen, setDueModalOpen] = useState(false);
  const [teamContact, setTeamContact] =
    useState<AiorTeamContact>(FALLBACK_AIOR_TEAM);
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;

  const [subState, setSubState] = useState<SubscriptionState>({
    status: 'paid',
    isActive: true,
    daysRemaining: null,
    isLocked: false,
    isBlocked: false,
    showDueModal: false,
    dueDateLabel: null,
    graceDateLabel: null,
    nextBillingDate: null,
    language: 'ar',
    restaurantName: 'Restaurant',
  });

  useEffect(() => {
    let active = true;

    async function load() {
      const supabase = getSupabaseClient();
      if (!supabase || !restaurantId) {
        if (active) setLoading(false);
        return;
      }

      const [restoRes, teamRes] = await Promise.all([
        supabase
          .from('restaurants')
          .select(
            'name, preferred_language, is_active, subscription_status, grace_period_started_at, subscription_expires_at, last_paid_at'
          )
          .eq('id', restaurantId)
          .maybeSingle(),
        supabase
          .from('profiles')
          .select('id, full_name, email, mobile_number')
          .eq('id', AIOR_TEAM_PROFILE_ID)
          .maybeSingle(),
      ]);

      if (!active) return;

      if (!teamRes.error && teamRes.data) {
        setTeamContact({
          id: String(teamRes.data.id),
          full_name:
            String(teamRes.data.full_name || '').trim() ||
            FALLBACK_AIOR_TEAM.full_name,
          email:
            String(teamRes.data.email || '').trim() || FALLBACK_AIOR_TEAM.email,
          whatsapp:
            String(teamRes.data.mobile_number || '').trim() ||
            FALLBACK_AIOR_TEAM.whatsapp,
        });
      }

      if (restoRes.data) {
        const evaluated = evaluateRestaurantSubscription(restoRes.data);
        setSubState(evaluated);
        setDueModalOpen(evaluated.showDueModal);
        onStateChangeRef.current?.(evaluated);

        if (evaluated.isLocked && restoRes.data.is_active !== false) {
          await supabase
            .from('restaurants')
            .update({ is_active: false })
            .eq('id', restaurantId);
        }
      }

      setLoading(false);
    }

    load();
    return () => {
      active = false;
    };
  }, [restaurantId]);

  const handleCopyEmail = useCallback(async () => {
    const target = teamContact.email.trim();
    if (!target) return;
    try {
      await navigator.clipboard.writeText(target);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  }, [teamContact.email]);

  const handleLogoutClick = useCallback(async () => {
    if (!onLogout) return;
    setLoggingOut(true);
    try {
      await onLogout();
    } finally {
      setLoggingOut(false);
    }
  }, [onLogout]);

  if (loading) {
    return (
      <div className="min-h-[60dvh] flex items-center justify-center p-4">
        <Loader2 className="w-6 h-6 animate-spin text-indigo-500" aria-hidden />
      </div>
    );
  }

  const txt = GATE_TEXT[subState.language];
  const isRtl = subState.language === 'ar';
  const whatsappDigits = normalizeWhatsappDigits(teamContact.whatsapp);
  const whatsappHref = whatsappDigits
    ? `https://wa.me/${whatsappDigits}`
    : null;

  if (subState.isBlocked) {
    return (
      <div dir={isRtl ? 'rtl' : 'ltr'} className="w-full px-3 sm:px-6 py-6 sm:py-10">
        <div
          role="alert"
          className="max-w-xl mx-auto rounded-3xl border border-rose-500/35 bg-[rgb(var(--panel))] p-5 sm:p-8 shadow-2xl space-y-5"
        >
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5 sm:w-6 sm:h-6 text-rose-400" aria-hidden />
            </div>

            <div className="space-y-1.5 min-w-0">
              <h1 className="text-base sm:text-xl font-black text-rose-400">
                {txt.lockedTitle}
              </h1>
              <p className="text-xs sm:text-sm text-[rgb(var(--muted))] leading-relaxed">
                {txt.lockedBody}
              </p>
              {subState.graceDateLabel && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-500/12 border border-rose-500/30 text-rose-300 text-xs font-bold tabular-nums">
                  <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span>
                    {txt.graceDateLabel}: {subState.graceDateLabel}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-4 space-y-3">
            <div className="text-xs font-black text-[rgb(var(--fg))]">
              {txt.teamContactTitle}
            </div>

            <div className="rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] p-3 space-y-2.5">
              <div className="text-xs font-black text-[rgb(var(--fg))]">
                {teamContact.full_name || txt.teamDefaultName}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
                {teamContact.email && (
                  <div className="flex-1 flex items-center gap-1.5 min-w-0">
                    <a
                      href={`mailto:${teamContact.email}`}
                      className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 transition font-bold min-w-0"
                    >
                      <Mail className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden />
                      <span className="truncate">{teamContact.email}</span>
                    </a>
                    <button
                      type="button"
                      onClick={handleCopyEmail}
                      aria-label={copiedEmail ? txt.copiedEmail : txt.copyEmail}
                      title={copiedEmail ? txt.copiedEmail : txt.copyEmail}
                      className="px-2.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
                    >
                      {copiedEmail ? (
                        <Check className="w-4 h-4 text-emerald-400" aria-hidden />
                      ) : (
                        <Copy className="w-4 h-4 text-indigo-400" aria-hidden />
                      )}
                    </button>
                  </div>
                )}

                {whatsappHref && (
                  <a
                    href={whatsappHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 flex items-center justify-center sm:justify-start gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 transition font-bold min-w-0"
                  >
                    <MessageCircle className="w-4 h-4 shrink-0" aria-hidden />
                    <span className="truncate">
                      {txt.teamWhatsappLabel}: +{whatsappDigits}
                    </span>
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <Link
              href={paymentHref}
              className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3.5 px-5 text-sm shadow-lg shadow-indigo-600/30 transition"
            >
              <CreditCard className="w-4 h-4 shrink-0" aria-hidden />
              <span>{txt.paymentButton}</span>
            </Link>

            {showLogout && onLogout && (
              <button
                type="button"
                onClick={handleLogoutClick}
                disabled={loggingOut}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-400 hover:bg-rose-500/20 font-bold py-3.5 px-5 text-sm transition cursor-pointer disabled:opacity-60"
              >
                {loggingOut ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                ) : (
                  <LogOut className="w-4 h-4" aria-hidden />
                )}
                <span>{loggingOut ? txt.loggingOut : txt.logout}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const modalBody = subState.graceDateLabel
    ? txt.dueModalBodyWithGrace.replace('{graceDate}', subState.graceDateLabel)
    : txt.dueModalBodyNoGrace;

  return (
    <>
      {children}

      {dueModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          dir={isRtl ? 'rtl' : 'ltr'}
          onClick={() => setDueModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-amber-400/35 bg-[rgb(var(--panel))] p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-amber-300" aria-hidden />
                </div>
                <h2 className="text-base font-black text-amber-300 truncate">
                  {txt.dueModalTitle}
                </h2>
              </div>
              <button
                type="button"
                aria-label={txt.close}
                onClick={() => setDueModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[rgb(var(--muted))] leading-relaxed">
              {modalBody}
            </p>

            <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3 space-y-1.5 text-xs">
              {subState.dueDateLabel && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[rgb(var(--muted))] font-bold">
                    {txt.dueDateLabel}
                  </span>
                  <span className="font-black tabular-nums">
                    {subState.dueDateLabel}
                  </span>
                </div>
              )}
              {subState.graceDateLabel && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-amber-300 font-bold">
                    {txt.graceDateLabel}
                  </span>
                  <span className="font-black text-amber-300 tabular-nums">
                    {subState.graceDateLabel}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Link
                href={paymentHref}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3 px-4 text-xs sm:text-sm transition"
              >
                <CreditCard className="w-4 h-4 shrink-0" aria-hidden />
                <span>{txt.paymentButton}</span>
              </Link>
              <button
                type="button"
                onClick={() => setDueModalOpen(false)}
                className="rounded-2xl bg-white/10 hover:bg-white/15 font-bold py-3 px-4 text-xs sm:text-sm transition cursor-pointer"
              >
                {txt.continueToPage}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}