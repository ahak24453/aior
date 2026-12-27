'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Image as ImageIcon,
  Loader2,
  ArrowLeft,
  Maximize2,
  X,
  Clock,
  Save,
  Mail,
  Copy,
  Check,
  MessageCircle,
  Hourglass,
  Moon,
  Sun,
  LogOut,
} from 'lucide-react';
import MenuImageUploader from '@/components/MenuImageUploader';
import {
  DEFAULT_LANGUAGE,
  applyDocumentLanguage,
  normalizeAppLanguage,
  type AppLanguage,
} from '@/components/language';
import {
  evaluateSubscription,
  SubscriptionBadge,
  type RestaurantSubscriptionInput,
} from '@/components/subscription';
import {
  buildHomeRedirectUrl,
  performFullSessionCleanupAndLogout,
  useIdleSessionGuard,
} from '@/hooks/useIdleSessionGuard';

type SubscriptionStatus = 'paid' | 'unpaid' | 'suspended';
type PreferredLanguage = AppLanguage;

const PLATFORM_OWNER_ID = '2d23d212-3f06-4a6a-828e-dcd7a1f56948';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface RestaurantPaymentRow extends RestaurantSubscriptionInput {
  id: string;
  owner_id?: string | null;
  name: string;
  logo_url: string | null;
  subscription_status: SubscriptionStatus;
  subscription_expires_at: string | null;
  grace_period_started_at: string | null;
  payment_proof_url: string | null;
  preferred_language: PreferredLanguage;
  is_active: boolean;
}

interface OwnerContactInfo {
  email: string | null;
  mobileNumber: string | null;
}

const MEDIA_BUCKET = 'restaurant-media';
const PROOF_BUCKET = 'payment-proofs';
const GRACE_PERIOD_DAYS = 14;
const MS_PER_DAY = 24 * 60 * 60 * 1000;
const STORAGE_THEME_KEY = 'theme';

const COPY: Record<
  PreferredLanguage,
  {
    dir: 'ltr' | 'rtl';
    back: string;
    logout: string;
    loggingOut: string;
    themeLabel: string;
    loading: string;
    supabaseMissing: string;
    missingRestaurantId: string;
    restaurantNotFound: string;
    loadError: string;
    saveProofError: string;
    noProofSelectedError: string;
    noData: string;
    statusPaid: string;
    statusSuspended: string;
    statusUnpaid: string;
    dueDateLabel: string;
    graceExpired: string;
    daysRemaining: (days: number) => string;
    remainingDaysToPayLabel: string;
    daysValue: (days: number) => string;
    graceDeadlineSuffix: (dateStr: string) => string;
    uploadSectionTitle: string;
    uploadButtonLabel: string;
    saveButtonLabel: string;
    savingProof: string;
    proofSectionTitle: string;
    zoom: string;
    noProofUploaded: string;
    proofAlt: (name: string) => string;
    close: string;
    pendingApproval: string;
    suspendedNotice: string;
    contactTeam: string;
    copyEmail: string;
    copied: string;
    whatsappLabel: string;
    whatsappPrefill: (restaurantName: string, restaurantId: string) => string;
  }
> = {
  en: {
    dir: 'ltr',
    back: 'Back',
    logout: 'Logout',
    loggingOut: 'Logging out...',
    themeLabel: 'Theme',
    loading: 'Loading payment details...',
    supabaseMissing: 'Supabase is not configured.',
    missingRestaurantId: 'Restaurant ID is missing.',
    restaurantNotFound: 'Restaurant not found.',
    loadError: 'Failed to load payment details.',
    saveProofError: 'Failed to save payment proof to the database.',
    noProofSelectedError: 'Please upload a payment screenshot first.',
    noData: 'No data available.',
    statusPaid: 'Paid',
    statusSuspended: 'Suspended',
    statusUnpaid: 'Unpaid',
    dueDateLabel: 'Payment Due Date',
    graceExpired: 'Grace period expired',
    daysRemaining: (days) => `${days} days remaining`,
    remainingDaysToPayLabel: 'Remaining Days to Pay',
    daysValue: (days) => `${days} days`,
    graceDeadlineSuffix: (dateStr) => `Until ${dateStr}`,
    uploadSectionTitle: 'Submit Payment Screenshot',
    uploadButtonLabel: 'Upload Payment Proof',
    saveButtonLabel: 'Save Screenshot',
    savingProof: 'Saving screenshot to restaurant account...',
    proofSectionTitle: 'Payment Proof',
    zoom: 'Zoom',
    noProofUploaded: 'No payment screenshot uploaded yet.',
    proofAlt: (name) => `${name} payment proof`,
    close: 'Close',
    pendingApproval:
      'Your request has been submitted and is waiting for the team to approve.',
    suspendedNotice: 'Your payment is suspended.',
    contactTeam: 'Please contact the team.',
    copyEmail: 'Copy email',
    copied: 'Copied',
    whatsappLabel: 'WhatsApp',
    whatsappPrefill: (name, id) =>
      `Hello team, my restaurant "${name}" (${id}) payment is suspended.`,
  },
  fr: {
    dir: 'ltr',
    back: 'Back',
    logout: 'Déconnexion',
    loggingOut: 'Déconnexion...',
    themeLabel: 'Thème',
    loading: 'Chargement des informations de paiement...',
    supabaseMissing: 'Supabase n’est pas configuré.',
    missingRestaurantId: 'Identifiant du restaurant manquant.',
    restaurantNotFound: 'Restaurant introuvable.',
    loadError: 'Impossible de charger les informations de paiement.',
    saveProofError: 'Impossible d’enregistrer la preuve de paiement.',
    noProofSelectedError: 'Veuillez d’abord téléverser une capture de paiement.',
    noData: 'Aucune donnée disponible.',
    statusPaid: 'Payé',
    statusSuspended: 'Suspendu',
    statusUnpaid: 'Impayé',
    dueDateLabel: 'Date limite de paiement',
    graceExpired: 'Période de grâce expirée',
    daysRemaining: (days) => `${days} jours restants`,
    remainingDaysToPayLabel: 'Remaining Days to Pay',
    daysValue: (days) => `${days} jours`,
    graceDeadlineSuffix: (dateStr) => `Jusqu’au ${dateStr}`,
    uploadSectionTitle: 'Submit Payment Screenshot',
    uploadButtonLabel: 'Téléverser la preuve',
    saveButtonLabel: 'Save Screenshot',
    savingProof: 'Enregistrement de la capture...',
    proofSectionTitle: 'Preuve de paiement',
    zoom: 'Agrandir',
    noProofUploaded: 'Aucune capture de paiement téléversée.',
    proofAlt: (name) => `Preuve de paiement ${name}`,
    close: 'Fermer',
    pendingApproval:
      'Your request has been submitted and is waiting for the team to approve.',
    suspendedNotice: 'Your payment is suspended.',
    contactTeam: 'Please contact the team.',
    copyEmail: 'Copier l’e-mail',
    copied: 'Copié',
    whatsappLabel: 'WhatsApp',
    whatsappPrefill: (name, id) =>
      `Bonjour l’équipe, le paiement de mon restaurant "${name}" (${id}) est suspendu.`,
  },
  es: {
    dir: 'ltr',
    back: 'Back',
    logout: 'Cerrar sesión',
    loggingOut: 'Cerrando sesión...',
    themeLabel: 'Tema',
    loading: 'Cargando datos de pago...',
    supabaseMissing: 'Supabase no está configurado.',
    missingRestaurantId: 'Falta el ID del restaurante.',
    restaurantNotFound: 'Restaurante no encontrado.',
    loadError: 'No se pudieron cargar los datos de pago.',
    saveProofError: 'No se pudo guardar el comprobante en la base de datos.',
    noProofSelectedError: 'Sube primero una captura de pago.',
    noData: 'No hay datos disponibles.',
    statusPaid: 'Pagado',
    statusSuspended: 'Suspendido',
    statusUnpaid: 'Pendiente',
    dueDateLabel: 'Fecha límite de pago',
    graceExpired: 'Período de gracia vencido',
    daysRemaining: (days) => `${days} días restantes`,
    remainingDaysToPayLabel: 'Remaining Days to Pay',
    daysValue: (days) => `${days} días`,
    graceDeadlineSuffix: (dateStr) => `Hasta el ${dateStr}`,
    uploadSectionTitle: 'Submit Payment Screenshot',
    uploadButtonLabel: 'Subir comprobante',
    saveButtonLabel: 'Save Screenshot',
    savingProof: 'Guardando captura...',
    proofSectionTitle: 'Comprobante de pago',
    zoom: 'Ampliar',
    noProofUploaded: 'Aún no se ha subido ningún comprobante.',
    proofAlt: (name) => `Comprobante de pago de ${name}`,
    close: 'Cerrar',
    pendingApproval:
      'Your request has been submitted and is waiting for the team to approve.',
    suspendedNotice: 'Your payment is suspended.',
    contactTeam: 'Please contact the team.',
    copyEmail: 'Copiar correo',
    copied: 'Copiado',
    whatsappLabel: 'WhatsApp',
    whatsappPrefill: (name, id) =>
      `Hola equipo, el pago de mi restaurante "${name}" (${id}) está suspendido.`,
  },
  ru: {
    dir: 'ltr',
    back: 'Back',
    logout: 'Выйти',
    loggingOut: 'Выход...',
    themeLabel: 'Тема',
    loading: 'Загрузка данных об оплате...',
    supabaseMissing: 'Supabase не настроен.',
    missingRestaurantId: 'Отсутствует ID ресторана.',
    restaurantNotFound: 'Ресторан не найден.',
    loadError: 'Не удалось загрузить данные об оплате.',
    saveProofError: 'Не удалось сохранить подтверждение оплаты в БД.',
    noProofSelectedError: 'Сначала загрузите скриншот оплаты.',
    noData: 'Нет данных.',
    statusPaid: 'Оплачено',
    statusSuspended: 'Приостановлено',
    statusUnpaid: 'Не оплачено',
    dueDateLabel: 'Срок оплаты',
    graceExpired: 'Льготный период истёк',
    daysRemaining: (days) => `Осталось дней: ${days}`,
    remainingDaysToPayLabel: 'Remaining Days to Pay',
    daysValue: (days) => `${days} дн.`,
    graceDeadlineSuffix: (dateStr) => `До ${dateStr}`,
    uploadSectionTitle: 'Submit Payment Screenshot',
    uploadButtonLabel: 'Загрузить чек',
    saveButtonLabel: 'Save Screenshot',
    savingProof: 'Сохранение скриншота...',
    proofSectionTitle: 'Подтверждение оплаты',
    zoom: 'Увеличить',
    noProofUploaded: 'Скриншот оплаты ещё не загружен.',
    proofAlt: (name) => `Подтверждение оплаты ${name}`,
    close: 'Закрыть',
    pendingApproval:
      'Your request has been submitted and is waiting for the team to approve.',
    suspendedNotice: 'Your payment is suspended.',
    contactTeam: 'Please contact the team.',
    copyEmail: 'Копировать email',
    copied: 'Скопировано',
    whatsappLabel: 'WhatsApp',
    whatsappPrefill: (name, id) =>
      `Здравствуйте, оплата моего ресторана "${name}" (${id}) приостановлена.`,
  },
  ar: {
    dir: 'rtl',
    back: 'Back',
    logout: 'تسجيل الخروج',
    loggingOut: 'جاري الخروج...',
    themeLabel: 'المظهر',
    loading: 'جاري تحميل بيانات الدفع...',
    supabaseMissing: 'إعدادات Supabase غير متوفرة.',
    missingRestaurantId: 'معرف المطعم غير موجود.',
    restaurantNotFound: 'المطعم غير موجود.',
    loadError: 'تعذر تحميل بيانات الدفع.',
    saveProofError: 'تعذر حفظ لقطة الدفع في قاعدة البيانات.',
    noProofSelectedError: 'يرجى رفع لقطة شاشة الدفع أولاً.',
    noData: 'لا توجد بيانات.',
    statusPaid: 'مؤدى',
    statusSuspended: 'موقوف',
    statusUnpaid: 'غير مؤدى',
    dueDateLabel: 'آخر يوم للدفع',
    graceExpired: 'انتهت المهلة',
    daysRemaining: (days) => `متبقي ${days} يوم`,
    remainingDaysToPayLabel: 'Remaining Days to Pay',
    daysValue: (days) => `${days} يوم`,
    graceDeadlineSuffix: (dateStr) => `حتى ${dateStr}`,
    uploadSectionTitle: 'Submit Payment Screenshot',
    uploadButtonLabel: 'رفع لقطة الدفع',
    saveButtonLabel: 'Save Screenshot',
    savingProof: 'جاري حفظ الصورة في قاعدة البيانات...',
    proofSectionTitle: 'صورة الدفع',
    zoom: 'تكبير',
    noProofUploaded: 'لا توجد صورة دفع مرفوعة حالياً.',
    proofAlt: (name) => `إثبات دفع ${name}`,
    close: 'إغلاق',
    pendingApproval:
      'Your request has been submitted and is waiting for the team to approve.',
    suspendedNotice: 'Your payment is suspended.',
    contactTeam: 'Please contact the team.',
    copyEmail: 'نسخ البريد',
    copied: 'تم النسخ',
    whatsappLabel: 'واتساب',
    whatsappPrefill: (name, id) =>
      `مرحباً بالفريق، دفع المطعم "${name}" (${id}) موقوف.`,
  },
};

type GlobalWithSupabase = typeof globalThis & {
  __allinone_payment_supabase__?: SupabaseClient;
};

function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const g = globalThis as GlobalWithSupabase;
  if (g.__allinone_payment_supabase__) return g.__allinone_payment_supabase__;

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
  g.__allinone_payment_supabase__ = client;
  return client;
}

function toWhatsAppDigits(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D+/g, '');
  return digits.length >= 7 ? digits : null;
}

function extractProofStoragePath(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    const match = trimmed.match(
      new RegExp(`/storage/v1/object/(?:public|sign)/${PROOF_BUCKET}/([^?]+)`)
    );
    if (match?.[1]) {
      return decodeURIComponent(match[1]).replace(/^\/+/, '');
    }
    return null;
  }

  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return null;
  }

  return trimmed
    .replace(/^\/+/, '')
    .replace(new RegExp(`^${PROOF_BUCKET}/`), '');
}

async function resolveMediaUrl(
  rawUrl: string | null | undefined,
  supabase: SupabaseClient | null,
  preferredBucket: string = MEDIA_BUCKET
): Promise<string | null> {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  if (!supabase) return null;

  const normalizedPath = trimmed
    .replace(/^\/+/, '')
    .replace(new RegExp(`^(${PROOF_BUCKET}|${MEDIA_BUCKET})/`), '');

  const bucketToUse = trimmed.startsWith(`${PROOF_BUCKET}/`)
    ? PROOF_BUCKET
    : preferredBucket;

  if (bucketToUse === PROOF_BUCKET) {
    const { data, error } = await supabase.storage
      .from(PROOF_BUCKET)
      .createSignedUrl(normalizedPath, 60 * 60);
    if (!error && data?.signedUrl) return data.signedUrl;
  }

  const { data } = supabase.storage
    .from(bucketToUse)
    .getPublicUrl(normalizedPath);
  return data?.publicUrl || null;
}

function normalizeStatus(raw: unknown): SubscriptionStatus {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'paid' || val === 'unpaid' || val === 'suspended') return val;
  return 'paid';
}

function formatDateLabel(ms: number, locale: PreferredLanguage): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

function computePaymentDatesInfo(
  row: RestaurantPaymentRow,
  locale: PreferredLanguage
): {
  dueDateLabel: string;
  daysRemaining: number | null;
  isExpired: boolean;
  graceTargetMs: number | null;
  remainingDaysToPay: number | null;
  graceDateLabel: string | null;
  isGraceExpired: boolean;
} {
  let dueMs: number | null = null;

  if (row.subscription_expires_at) {
    const parsed = Date.parse(row.subscription_expires_at);
    if (!Number.isNaN(parsed)) dueMs = parsed;
  }

  const graceFromDbMs = row.grace_period_started_at
    ? Date.parse(row.grace_period_started_at)
    : Number.NaN;

  const graceTargetMs =
    dueMs !== null
      ? dueMs + GRACE_PERIOD_DAYS * MS_PER_DAY
      : !Number.isNaN(graceFromDbMs)
      ? graceFromDbMs
      : null;

  const now = Date.now();

  const dueDateLabel = dueMs !== null ? formatDateLabel(dueMs, locale) : '—';
  const daysRemaining =
    dueMs !== null ? Math.ceil((dueMs - now) / MS_PER_DAY) : null;
  const isExpired = dueMs !== null ? now >= dueMs : false;

  const remainingDaysToPay =
    graceTargetMs !== null
      ? Math.ceil((graceTargetMs - now) / MS_PER_DAY)
      : null;
  const graceDateLabel =
    graceTargetMs !== null ? formatDateLabel(graceTargetMs, locale) : null;
  const isGraceExpired = graceTargetMs !== null ? now >= graceTargetMs : false;

  return {
    dueDateLabel,
    daysRemaining,
    isExpired,
    graceTargetMs,
    remainingDaysToPay,
    graceDateLabel,
    isGraceExpired,
  };
}

export default function AdminRestaurantPaymentPage() {
  const params = useParams<Record<string, string | string[]>>();
  const searchParams = useSearchParams();
  const router = useRouter();

  const restaurantId = useMemo(() => {
    const fromParams =
      params?.ID ??
      params?.id ??
      params?.restaurantId ??
      Object.values(params ?? {})[0];
    const val = Array.isArray(fromParams) ? fromParams[0] : fromParams;
    return (val || searchParams?.get('id') || '').trim();
  }, [params, searchParams]);

  const supabase = useMemo(() => getSupabaseClient(), []);
  useIdleSessionGuard(supabase, restaurantId || undefined);

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [restaurant, setRestaurant] = useState<RestaurantPaymentRow | null>(null);
  const [ownerContact, setOwnerContact] = useState<OwnerContactInfo>({
    email: null,
    mobileNumber: null,
  });
  const [emailCopied, setEmailCopied] = useState<boolean>(false);
  const [pendingProofValue, setPendingProofValue] = useState<string | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState<string | null>(null);
  const [savingProof, setSavingProof] = useState<boolean>(false);
  const [loggingOut, setLoggingOut] = useState<boolean>(false);
  const [showPendingBanner, setShowPendingBanner] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [logoBroken, setLogoBroken] = useState<boolean>(false);
  const [proofBroken, setProofBroken] = useState<boolean>(false);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);

  const lang: PreferredLanguage = restaurant?.preferred_language ?? DEFAULT_LANGUAGE;
  const t = COPY[lang];
  const isRtl = t.dir === 'rtl';

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'light' || saved === 'dark') {
        setTheme(saved);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    try {
      await performFullSessionCleanupAndLogout(
        supabase,
        buildHomeRedirectUrl('logout', restaurantId || undefined)
      );
    } finally {
      setLoggingOut(false);
    }
  }, [supabase, restaurantId]);

  const loadRestaurant = useCallback(async () => {
    if (!supabase) {
      setErrorMsg(COPY.en.supabaseMissing);
      setLoading(false);
      return;
    }
    if (!restaurantId || !UUID_REGEX.test(restaurantId)) {
      setErrorMsg(COPY.en.missingRestaurantId);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setLogoBroken(false);
    setProofBroken(false);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace(buildHomeRedirectUrl('unauthenticated'));
        return;
      }

      const [restaurantRes, ownerProfileRes] = await Promise.all([
        supabase
          .from('restaurants')
          .select(
            'id, owner_id, name, logo_url, timezone, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url, preferred_language, is_active'
          )
          .eq('id', restaurantId)
          .eq('owner_id', user.id)
          .maybeSingle(),
        supabase
          .from('profiles')
          .select('email, mobile_number')
          .eq('id', PLATFORM_OWNER_ID)
          .maybeSingle(),
      ]);

      if (restaurantRes.error) throw restaurantRes.error;
      if (!restaurantRes.data) {
        router.replace(
          buildHomeRedirectUrl('unauthorized_restaurant', restaurantId)
        );
        return;
      }

      const ownerEmail =
        !ownerProfileRes.error &&
        typeof ownerProfileRes.data?.email === 'string' &&
        ownerProfileRes.data.email.trim()
          ? ownerProfileRes.data.email.trim()
          : null;
      const ownerPhone =
        !ownerProfileRes.error &&
        typeof ownerProfileRes.data?.mobile_number === 'string' &&
        ownerProfileRes.data.mobile_number.trim()
          ? ownerProfileRes.data.mobile_number.trim()
          : null;
      setOwnerContact({ email: ownerEmail, mobileNumber: ownerPhone });

      const row = restaurantRes.data as Record<string, unknown>;
      const resolvedLang = normalizeAppLanguage(row.preferred_language);
      const status = normalizeStatus(row.subscription_status);
      const rawLogo = typeof row.logo_url === 'string' ? row.logo_url : null;
      const rawProof =
        typeof row.payment_proof_url === 'string'
          ? row.payment_proof_url
          : null;
      const expiresAt =
        typeof row.subscription_expires_at === 'string'
          ? row.subscription_expires_at
          : null;
      let graceStartedAt =
        typeof row.grace_period_started_at === 'string'
          ? row.grace_period_started_at
          : null;

      if (expiresAt) {
        const expiresMs = Date.parse(expiresAt);
        if (!Number.isNaN(expiresMs)) {
          const expectedGraceIso = new Date(
            expiresMs + GRACE_PERIOD_DAYS * MS_PER_DAY
          ).toISOString();
          const currentGraceMs = graceStartedAt
            ? Date.parse(graceStartedAt)
            : Number.NaN;
          const expectedGraceMs = Date.parse(expectedGraceIso);

          if (
            Number.isNaN(currentGraceMs) ||
            Math.abs(currentGraceMs - expectedGraceMs) > 1000
          ) {
            const { error: syncErr } = await supabase
              .from('restaurants')
              .update({ grace_period_started_at: expectedGraceIso })
              .eq('id', String(row.id))
              .eq('owner_id', user.id);
            if (!syncErr) {
              graceStartedAt = expectedGraceIso;
            }
          }
        }
      }

      const [resolvedLogo, resolvedProof] = await Promise.all([
        resolveMediaUrl(rawLogo, supabase, MEDIA_BUCKET),
        resolveMediaUrl(rawProof, supabase, PROOF_BUCKET),
      ]);

      applyDocumentLanguage(resolvedLang, {
        syncGoogleTranslateCookie: false,
        forceReload: false,
      });

      setRestaurant({
        id: String(row.id),
        owner_id: typeof row.owner_id === 'string' ? row.owner_id : null,
        timezone: typeof row.timezone === 'string' ? row.timezone : null,
        name: String(row.name ?? 'Restaurant'),
        logo_url: resolvedLogo,
        subscription_status: status,
        subscription_expires_at: expiresAt,
        grace_period_started_at: graceStartedAt,
        payment_proof_url: rawProof,
        preferred_language: resolvedLang,
        is_active: row.is_active !== false,
      });

      setPendingProofValue(rawProof);
      setProofPreviewUrl(resolvedProof);
      setShowPendingBanner(status === 'unpaid' && Boolean(rawProof));
    } catch (err) {
      setErrorMsg(
        (err as { message?: string })?.message || COPY.en.loadError
      );
    } finally {
      setLoading(false);
    }
  }, [restaurantId, supabase, router]);

  useEffect(() => {
    void loadRestaurant();
  }, [loadRestaurant]);

  const handleCopyEmail = useCallback(async () => {
    if (!ownerContact.email) return;
    try {
      await navigator.clipboard.writeText(ownerContact.email);
      setEmailCopied(true);
      setTimeout(() => setEmailCopied(false), 2000);
    } catch {
      setEmailCopied(false);
    }
  }, [ownerContact.email]);

  const handleProofUploaded = useCallback(
    async (storagePathOrUrl: string) => {
      const storedValue = storagePathOrUrl.startsWith('http')
        ? storagePathOrUrl
        : `${PROOF_BUCKET}/${storagePathOrUrl.replace(/^\/+/, '')}`;

      setPendingProofValue(storedValue);
      setProofBroken(false);
      setErrorMsg(null);

      const preview = await resolveMediaUrl(storedValue, supabase, PROOF_BUCKET);
      setProofPreviewUrl(preview);
    },
    [supabase]
  );

  const handleSaveProof = useCallback(async () => {
    if (!restaurant) return;
    const currentCopy = COPY[restaurant.preferred_language];

    if (!pendingProofValue?.trim()) {
      setErrorMsg(currentCopy.noProofSelectedError);
      return;
    }

    if (!supabase) {
      setErrorMsg(currentCopy.supabaseMissing);
      return;
    }

    setSavingProof(true);
    setErrorMsg(null);

    try {
      const previousProof = restaurant.payment_proof_url;
      const previousPath = extractProofStoragePath(previousProof);
      const nextPath = extractProofStoragePath(pendingProofValue);

      if (previousProof && previousProof !== pendingProofValue) {
        await supabase
          .from('restaurants')
          .update({ payment_proof_url: null })
          .eq('id', restaurant.id);

        if (previousPath && previousPath !== nextPath) {
          await supabase.storage.from(PROOF_BUCKET).remove([previousPath]);
        }
      }

      const { error } = await supabase
        .from('restaurants')
        .update({ payment_proof_url: pendingProofValue })
        .eq('id', restaurant.id);

      if (error) throw error;

      setRestaurant((prev) =>
        prev ? { ...prev, payment_proof_url: pendingProofValue } : prev
      );
      setShowPendingBanner(restaurant.subscription_status === 'unpaid');
    } catch (err) {
      setErrorMsg(
        (err as { message?: string })?.message || currentCopy.saveProofError
      );
    } finally {
      setSavingProof(false);
    }
  }, [pendingProofValue, restaurant, supabase]);

  const subEval = useMemo(
    () => evaluateSubscription(restaurant, { lockOnSuspended: true }),
    [restaurant]
  );

  const dueInfo = useMemo(() => {
    if (!restaurant) {
      return {
        dueDateLabel: '—',
        daysRemaining: null,
        isExpired: false,
        graceTargetMs: null,
        remainingDaysToPay: null,
        graceDateLabel: null,
        isGraceExpired: false,
      };
    }
    return computePaymentDatesInfo(restaurant, restaurant.preferred_language);
  }, [restaurant]);

  const statusMeta = useMemo(() => {
    const st = restaurant?.subscription_status ?? 'paid';
    if (st === 'paid') {
      return {
        label: t.statusPaid,
        badgeCls:
          'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30',
        Icon: CheckCircle2,
      };
    }
    if (st === 'suspended') {
      return {
        label: t.statusSuspended,
        badgeCls:
          'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/30',
        Icon: Lock,
      };
    }
    return {
      label: t.statusUnpaid,
      badgeCls:
        'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
      Icon: AlertTriangle,
    };
  }, [restaurant?.subscription_status, t]);

  const StatusIcon = statusMeta.Icon;
  const backHref = restaurantId
    ? `/admin/${encodeURIComponent(restaurantId)}`
    : '/admin';

  const isSuspended = restaurant?.subscription_status === 'suspended';
  const isUnpaid = restaurant?.subscription_status === 'unpaid';
  const hasUnsavedProof =
    Boolean(pendingProofValue) &&
    pendingProofValue !== restaurant?.payment_proof_url;

  const whatsappHref = useMemo(() => {
    const digits = toWhatsAppDigits(ownerContact.mobileNumber);
    if (!digits || !restaurant) return null;
    const text = encodeURIComponent(
      t.whatsappPrefill(restaurant.name, restaurant.id)
    );
    return `https://wa.me/${digits}?text=${text}`;
  }, [ownerContact.mobileNumber, restaurant, t]);

  return (
    <div
      dir={t.dir}
      lang={lang}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } min-h-dvh w-full max-w-full overflow-x-clip bg-[rgb(var(--bg))] text-[rgb(var(--fg))] px-4 py-6 sm:px-6 sm:py-10 transition-colors`}
    >
      <style>{`
        :root { --bg:241 244 249; --panel:255 255 255; --panel-2:245 247 251; --fg:12 15 24; --muted:95 103 118; --line:0 0 0; }
        .dark { --bg:6 8 13; --panel:13 16 25; --panel-2:19 23 36; --fg:244 246 250; --muted:152 161 178; --line:255 255 255; }
      `}</style>

      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={backHref}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] text-xs font-bold text-[rgb(var(--fg))] hover:border-indigo-500/50 transition shrink-0 whitespace-nowrap"
          >
            <ArrowLeft
              className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`}
              aria-hidden
            />
            <span>{t.back}</span>
          </Link>

          <div className="flex items-center gap-2 shrink-0">
            {restaurant && (
              <SubscriptionBadge evaluation={subEval} />
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={t.themeLabel}
              title={t.themeLabel}
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--fg))] hover:border-indigo-500/50 transition cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600" aria-hidden />
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-500 hover:bg-rose-500/20 text-xs font-bold transition cursor-pointer disabled:opacity-60 shrink-0 whitespace-nowrap"
            >
              {loggingOut ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
              ) : (
                <LogOut className="w-3.5 h-3.5" aria-hidden />
              )}
              <span>{loggingOut ? t.loggingOut : t.logout}</span>
            </button>
          </div>
        </div>

        {!loading && restaurant && isSuspended && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-500/15 border border-rose-500/40 px-4 py-3.5 space-y-3 text-sm font-bold text-rose-900 dark:text-rose-100"
          >
            <div className="flex items-start gap-3">
              <Lock className="w-5 h-5 text-rose-600 dark:text-rose-300 shrink-0 mt-0.5" aria-hidden />
              <span>
                {t.suspendedNotice} {t.contactTeam}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {ownerContact.email && (
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-black/10 dark:bg-black/30 border border-rose-500/25 text-xs font-semibold">
                  <Mail className="w-3.5 h-3.5 text-rose-600 dark:text-rose-300 shrink-0" aria-hidden />
                  <span dir="ltr" className="select-all">
                    {ownerContact.email}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyEmail()}
                    aria-label={t.copyEmail}
                    title={emailCopied ? t.copied : t.copyEmail}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-600/20 hover:bg-rose-600/35 text-[11px] font-bold transition cursor-pointer"
                  >
                    {emailCopied ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-500 dark:text-emerald-300" aria-hidden />
                        <span>{t.copied}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden />
                        <span>{t.copyEmail}</span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {ownerContact.mobileNumber && whatsappHref && (
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  dir="ltr"
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-xs font-black text-emerald-900 dark:text-emerald-200 hover:bg-emerald-500/30 transition"
                >
                  <MessageCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-300 shrink-0" aria-hidden />
                  <span>{ownerContact.mobileNumber}</span>
                </a>
              )}
            </div>
          </div>
        )}

        {!loading && restaurant && isUnpaid && showPendingBanner && (
          <div
            role="status"
            className="rounded-2xl bg-indigo-500/15 border border-indigo-400/40 px-4 py-3.5 flex items-start gap-3 text-sm font-bold text-indigo-950 dark:text-indigo-100"
          >
            <Clock className="w-5 h-5 text-indigo-600 dark:text-indigo-300 shrink-0 mt-0.5" aria-hidden />
            <span>{t.pendingApproval}</span>
          </div>
        )}

        {loading ? (
          <div className="rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] p-14 flex items-center justify-center gap-2.5 text-sm text-[rgb(var(--muted))]">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-500 dark:text-indigo-400" aria-hidden />
            <span>{t.loading}</span>
          </div>
        ) : errorMsg && !restaurant ? (
          <div className="rounded-3xl bg-rose-500/10 border border-rose-500/30 p-8 text-center text-sm font-bold text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        ) : !restaurant ? (
          <div className="rounded-3xl bg-rose-500/10 border border-rose-500/30 p-8 text-center text-sm font-bold text-rose-700 dark:text-rose-300">
            {t.noData}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <section className="lg:col-span-6 rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] p-5 sm:p-6 space-y-5 shadow-xl min-w-0">
              <div className="flex items-center gap-4 min-w-0">
                {restaurant.logo_url && !logoBroken ? (
                  <img
                    src={restaurant.logo_url}
                    alt={restaurant.name}
                    onError={() => setLogoBroken(true)}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0 bg-[rgb(var(--panel-2))]"
                  />
                ) : (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-2xl font-black text-indigo-600 dark:text-indigo-400 shrink-0">
                    {restaurant.name.trim().charAt(0).toUpperCase() || 'R'}
                  </div>
                )}

                <div className="min-w-0 space-y-1.5">
                  <h1 className="text-lg sm:text-xl font-black truncate">
                    {restaurant.name}
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-black ${statusMeta.badgeCls}`}
                  >
                    <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden />
                    <span>{statusMeta.label}</span>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-4 space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-[rgb(var(--muted))] font-bold">
                    <Calendar className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" aria-hidden />
                    <span className="truncate">{t.dueDateLabel}</span>
                  </div>
                  <div className="text-base font-black tabular-nums">
                    {dueInfo.dueDateLabel}
                  </div>
                  {dueInfo.daysRemaining !== null && (
                    <div
                      className={`text-[11px] font-bold tabular-nums ${
                        dueInfo.isExpired
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    >
                      {dueInfo.isExpired
                        ? t.graceExpired
                        : t.daysRemaining(dueInfo.daysRemaining)}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-4 space-y-1 min-w-0">
                  <div className="flex items-center gap-1.5 text-xs text-[rgb(var(--muted))] font-bold">
                    <Hourglass className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" aria-hidden />
                    <span className="truncate">{t.remainingDaysToPayLabel}</span>
                  </div>
                  <div className="text-base font-black tabular-nums">
                    {dueInfo.remainingDaysToPay !== null
                      ? dueInfo.isGraceExpired
                        ? t.graceExpired
                        : t.daysValue(Math.max(0, dueInfo.remainingDaysToPay))
                      : '—'}
                  </div>
                  <div className="text-[11px] text-[rgb(var(--muted))] truncate tabular-nums">
                    {dueInfo.graceDateLabel
                      ? t.graceDeadlineSuffix(dueInfo.graceDateLabel)
                      : `ID: ${restaurant.id}`}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-4 space-y-3">
                <div className="text-xs font-black text-[rgb(var(--fg))]">
                  {t.uploadSectionTitle}
                </div>
                <MenuImageUploader
                  rtl={isRtl}
                  bucket={PROOF_BUCKET}
                  storagePath={`${restaurant.id}/proof-${Date.now()}.jpg`}
                  returnPath
                  maxSizeMb={5}
                  currentImageUrl={proofPreviewUrl}
                  label={t.uploadButtonLabel}
                  onChange={(url) => void handleProofUploaded(url)}
                />

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleSaveProof()}
                    disabled={savingProof || !pendingProofValue}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-black text-white transition cursor-pointer"
                  >
                    {savingProof ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                    ) : (
                      <Save className="w-3.5 h-3.5" aria-hidden />
                    )}
                    <span>{savingProof ? t.savingProof : t.saveButtonLabel}</span>
                  </button>

                  {hasUnsavedProof && !savingProof && (
                    <span className="text-[11px] font-bold text-amber-600 dark:text-amber-300">
                      *
                    </span>
                  )}
                </div>

                {errorMsg && (
                  <p className="text-xs font-bold text-rose-600 dark:text-rose-400">
                    {errorMsg}
                  </p>
                )}
              </div>
            </section>

            <section className="lg:col-span-6 rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] p-5 sm:p-6 space-y-4 shadow-xl flex flex-col min-w-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-black">
                  <ImageIcon className="w-4 h-4 text-indigo-500 dark:text-indigo-400" aria-hidden />
                  <span>{t.proofSectionTitle}</span>
                </div>

                {proofPreviewUrl && !proofBroken && (
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-bold text-indigo-600 dark:text-indigo-300 hover:border-indigo-500/50 transition cursor-pointer shrink-0"
                  >
                    <Maximize2 className="w-3.5 h-3.5" aria-hidden />
                    <span>{t.zoom}</span>
                  </button>
                )}
              </div>

              {proofPreviewUrl && !proofBroken ? (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="group relative flex-1 min-h-[240px] rounded-2xl overflow-hidden bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] flex items-center justify-center cursor-pointer"
                >
                  <img
                    src={proofPreviewUrl}
                    alt={t.proofAlt(restaurant.name)}
                    onError={() => setProofBroken(true)}
                    className="w-full h-full max-h-[380px] object-contain group-hover:scale-[1.02] transition duration-300"
                  />
                </button>
              ) : (
                <div className="flex-1 min-h-[240px] rounded-2xl bg-[rgb(var(--panel-2))] border border-dashed border-[rgb(var(--line)/0.18)] flex flex-col items-center justify-center gap-2 p-6 text-center text-xs text-[rgb(var(--muted))]">
                  <ImageIcon className="w-8 h-8 opacity-60" aria-hidden />
                  <span>{t.noProofUploaded}</span>
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {lightboxOpen && proofPreviewUrl && !proofBroken && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.15)] rounded-3xl p-3 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label={t.close}
              className="absolute top-4 end-4 z-10 w-9 h-9 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>
            <img
              src={proofPreviewUrl}
              alt={t.proofAlt(restaurant?.name ?? 'Restaurant')}
              className="w-full max-h-[82dvh] object-contain rounded-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}