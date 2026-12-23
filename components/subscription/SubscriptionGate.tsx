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
} from 'lucide-react';

export type SupportedLanguage = 'en' | 'fr' | 'ru' | 'ar' | 'es';
export type SubscriptionStatus = 'paid' | 'unpaid' | 'suspended';

export interface SubscriptionState {
  status: SubscriptionStatus;
  isActive: boolean;
  daysRemaining: number | null;
  isLocked: boolean;
  isBlocked: boolean;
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
const GRACE_PERIOD_DAYS = 15;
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
    warningTitle: string;
    warningBody: string;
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
    warningTitle: 'Notice: Subscription unpaid!',
    warningBody:
      'You have {days} day(s) left before your platform and customer menu are locked.',
    lockedTitle: 'Notice: Subscription unpaid!',
    lockedBody:
      'Your subscription is unpaid and modules access is disabled. Contact AIOR Team or proceed to payment.',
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
    warningTitle: 'تنبيه: الاشتراك غير مؤدى!',
    warningBody:
      'باقي لك {days} يوم قبل إغلاق حسابك وحجب المطعم عن الزبناء.',
    lockedTitle: 'تنبيه: الاشتراك غير مؤدى!',
    lockedBody:
      'تم إخفاء الوحدات ومنع الدخول إلى أي قسم باستثناء تسجيل الخروج. تواصل مع فريق AIOR أو انتقل لصفحة الدفع.',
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
    warningTitle: 'Avis : abonnement impayé !',
    warningBody:
      'Il vous reste {days} jour(s) avant le verrouillage de la plateforme et du menu client.',
    lockedTitle: 'Avis : abonnement impayé !',
    lockedBody:
      'Les modules sont masqués et tout accès est bloqué sauf la déconnexion. Contactez l’équipe AIOR ou réglez le paiement.',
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
    warningTitle: 'Aviso: ¡suscripción pendiente!',
    warningBody:
      'Te quedan {days} día(s) antes de bloquear la plataforma y el menú para clientes.',
    lockedTitle: 'Aviso: ¡suscripción pendiente!',
    lockedBody:
      'Los módulos están ocultos y el acceso está bloqueado salvo cerrar sesión. Contacta al equipo AIOR o ve a pago.',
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
    warningTitle: 'Внимание: подписка не оплачена!',
    warningBody:
      'Осталось {days} дн. до блокировки платформы и меню для клиентов.',
    lockedTitle: 'Внимание: подписка не оплачена!',
    lockedBody:
      'Модули скрыты, доступ заблокирован (кроме выхода). Свяжитесь с командой AIOR или перейдите к оплате.',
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

function formatNextBillingDate(
  expiresAt?: string | null,
  lastPaidAt?: string | null,
  locale = 'ar'
): string | null {
  let targetMs: number | null = null;
  if (expiresAt) {
    const parsed = Date.parse(expiresAt);
    if (!Number.isNaN(parsed)) targetMs = parsed;
  } else if (lastPaidAt) {
    const parsed = Date.parse(lastPaidAt);
    if (!Number.isNaN(parsed)) targetMs = parsed + 30 * 24 * 60 * 60 * 1000;
  }
  if (!targetMs) return null;

  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(targetMs));
  } catch {
    return new Date(targetMs).toISOString().slice(0, 10);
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
  const nextBillingDate = formatNextBillingDate(
    row.subscription_expires_at,
    row.last_paid_at,
    language
  );

  const msPerDay = 24 * 60 * 60 * 1000;
  const expiresMs = row.subscription_expires_at
    ? Date.parse(row.subscription_expires_at)
    : NaN;
  const hasValidExpiry = !Number.isNaN(expiresMs);
  const expiryDaysRemaining = hasValidExpiry
    ? Math.max(0, Math.ceil((expiresMs - Date.now()) / msPerDay))
    : null;

  let daysRemaining: number | null = expiryDaysRemaining;
  let isLocked = false;

  if (status === 'suspended' || !isActive) {
    daysRemaining = expiryDaysRemaining ?? 0;
    isLocked = true;
  } else if (status === 'unpaid') {
    if (hasValidExpiry) {
      daysRemaining = expiryDaysRemaining ?? 0;
      isLocked = daysRemaining <= 0;
    } else {
      const startMs = row.grace_period_started_at
        ? Date.parse(row.grace_period_started_at)
        : NaN;
      if (Number.isNaN(startMs)) {
        daysRemaining = 0;
        isLocked = true;
      } else {
        const deadlineMs = startMs + GRACE_PERIOD_DAYS * msPerDay;
        daysRemaining = Math.max(0, Math.ceil((deadlineMs - Date.now()) / msPerDay));
        isLocked = daysRemaining <= 0;
      }
    }
  }

  return {
    status,
    isActive,
    daysRemaining,
    isLocked,
    isBlocked: isLocked || status === 'unpaid',
    nextBillingDate,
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
  const [teamContact, setTeamContact] = useState<AiorTeamContact>(FALLBACK_AIOR_TEAM);
  const onStateChangeRef = useRef(onStateChange);
  onStateChangeRef.current = onStateChange;

  const [subState, setSubState] = useState<SubscriptionState>({
    status: 'paid',
    isActive: true,
    daysRemaining: null,
    isLocked: false,
    isBlocked: false,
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
          full_name: String(teamRes.data.full_name || '').trim() || FALLBACK_AIOR_TEAM.full_name,
          email: String(teamRes.data.email || '').trim() || FALLBACK_AIOR_TEAM.email,
          whatsapp: String(teamRes.data.mobile_number || '').trim() || FALLBACK_AIOR_TEAM.whatsapp,
        });
      }

      if (restoRes.data) {
        const evaluated = evaluateRestaurantSubscription(restoRes.data);
        setSubState(evaluated);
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

  if (!subState.isBlocked) {
    return <>{children}</>;
  }

  const txt = GATE_TEXT[subState.language];
  const isRtl = subState.language === 'ar';
  const whatsappDigits = normalizeWhatsappDigits(teamContact.whatsapp);
  const whatsappHref = whatsappDigits ? `https://wa.me/${whatsappDigits}` : null;

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="w-full px-3 sm:px-6 py-6 sm:py-10">
      <div
        role="alert"
        className="max-w-xl mx-auto rounded-3xl border border-rose-500/35 bg-[rgb(var(--panel))] p-5 sm:p-8 shadow-2xl space-y-5"
      >
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
            {subState.isLocked ? (
              <Lock className="w-5 h-5 sm:w-6 sm:h-6 text-rose-400" aria-hidden />
            ) : (
              <AlertTriangle className="w-5 h-5 sm:w-6 sm:h-6 text-amber-400" aria-hidden />
            )}
          </div>

          <div className="space-y-1.5 min-w-0">
            <h1 className="text-base sm:text-xl font-black text-rose-400">
              {subState.isLocked ? txt.lockedTitle : txt.warningTitle}
            </h1>
            <p className="text-xs sm:text-sm text-[rgb(var(--muted))] leading-relaxed">
              {subState.isLocked
                ? txt.lockedBody
                : txt.warningBody.replace('{days}', String(subState.daysRemaining ?? 0))}
            </p>
            {subState.daysRemaining !== null && (
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-500/30 text-amber-300 text-xs font-bold tabular-nums">
                <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span>
                  {txt.remainingLabel}: {subState.daysRemaining} {txt.daysUnit}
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