'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useDeferredValue,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import {
  Search,
  Save,
  MessageSquareWarning,
  BadgeCheck,
  CheckCircle2,
  AlertTriangle,
  Ban,
  Loader2,
  Image as ImageIcon,
  ShieldCheck,
  LogOut,
  RefreshCw,
  Building2,
  Globe,
  ChevronDown,
  Check,
  ArrowRight,
  X,
  Mail,
  Copy,
  Eye,
  Clock,
} from 'lucide-react';

type SubscriptionStatus = 'paid' | 'unpaid' | 'suspended';
type StatusFilterValue = 'all' | SubscriptionStatus | 'grace';
type Language = 'en' | 'ar' | 'fr' | 'es' | 'ru';

const PLATFORM_OWNER_RESTAURANT_ID = 'ae98b6f1-01d6-4e2f-8726-7c569ff81509';
const PROOF_BUCKET = 'payment-proofs';
const MEDIA_BUCKET = 'restaurant-media';

interface RestaurantBillingRow {
  id: string;
  owner_id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  country_code: string;
  currency_code: string;
  timezone: string;
  is_active: boolean;
  whatsapp_phone: string | null;
  preferred_language: string;
  subscription_status: SubscriptionStatus;
  subscription_expires_at: string | null;
  grace_period_started_at: string | null;
  delivery_platform_url: string | null;
  payment_proof_url: string | null;
  owner_email: string | null;
}

interface BillingDraftState {
  subscription_status: SubscriptionStatus;
  is_active: boolean;
  subscription_expires_at: string;
  grace_period_started_at: string;
  whatsapp_phone: string;
}

interface BillingTranslations {
  title: string;
  checking_auth: string;
  loading_restaurants: string;
  refresh: string;
  logout: string;
  grace_count_label: string;
  grace_filter_label: string;
  paid_label: string;
  unpaid_label: string;
  suspended_label: string;
  search_placeholder: string;
  all_statuses: string;
  no_results: string;
  email: string;
  copy_email: string;
  copied: string;
  whatsapp: string;
  not_registered: string;
  remind_restaurant_whatsapp: string;
  save: string;
  update_restaurant_payment: string;
  check_payment_proof: string;
  loading_proof: string;
  no_payment_proof: string;
  back_from_proof: string;
  close: string;
  view_controls: string;
  manage_modal_title: string;
  subscription_status: string;
  expires_at: string;
  grace_period: string;
  saved_ok: string;
  auto_unpaid_ok: string;
  no_valid_phone: string;
  proof_alt: string;
}

const TRANSLATIONS: Record<Language, BillingTranslations> = {
  ar: {
    title: 'إدارة الاشتراكات والفوترة — AIOR Billing',
    checking_auth: 'جاري التحقق من صلاحيات مالك المنصة...',
    loading_restaurants: 'جاري تحميل المطاعم...',
    refresh: 'تحديث',
    logout: 'خروج',
    grace_count_label: 'فترة السماح',
    grace_filter_label: 'داخل فترة السماح (Grace)',
    paid_label: 'مدفوع',
    unpaid_label: 'غير مدفوع',
    suspended_label: 'معلّق',
    search_placeholder: 'ابحث باسم المطعم، الإيميل، رقم الواتساب، أو رمز البلد...',
    all_statuses: 'كل الحالات',
    no_results: 'لا توجد مطاعم مطابقة للبحث.',
    email: 'البريد الإلكتروني',
    copy_email: 'نسخ البريد',
    copied: 'تم النسخ',
    whatsapp: 'واتساب',
    not_registered: 'غير مسجل',
    remind_restaurant_whatsapp: 'remind restaurant by whatsapp',
    save: 'save',
    update_restaurant_payment: 'update restaurant payment',
    check_payment_proof: 'Check Payment Proof',
    loading_proof: 'جاري تحميل صورة إثبات الدفع...',
    no_payment_proof: 'لا توجد صورة إثبات دفع مسجلة لهذا المطعم.',
    back_from_proof: 'العودة',
    close: 'إغلاق',
    view_controls: 'عرض وإدارة الاشتراك',
    manage_modal_title: 'إدارة اشتراك المطعم',
    subscription_status: 'Subscription Status',
    expires_at: 'Subscription Expires At',
    grace_period: 'Grace Period',
    saved_ok: 'تم حفظ حالة الاشتراك وبيانات الدفع للمطعم',
    auto_unpaid_ok: 'تم تحويل حالة الاشتراك تلقائياً إلى unpaid لعدد من المطاعم:',
    no_valid_phone: 'لا يتوفر على رقم واتساب صالح.',
    proof_alt: 'إيصال دفع',
  },
  en: {
    title: 'Subscriptions & Billing — AIOR Billing',
    checking_auth: 'Verifying platform owner permissions...',
    loading_restaurants: 'Loading restaurants...',
    refresh: 'Refresh',
    logout: 'Logout',
    grace_count_label: 'Grace Period',
    grace_filter_label: 'In Grace Period',
    paid_label: 'Paid',
    unpaid_label: 'Unpaid',
    suspended_label: 'Suspended',
    search_placeholder: 'Search by restaurant name, email, WhatsApp, or country code...',
    all_statuses: 'All Statuses',
    no_results: 'No restaurants match your filter.',
    email: 'Email',
    copy_email: 'Copy email',
    copied: 'Copied',
    whatsapp: 'WhatsApp',
    not_registered: 'Not set',
    remind_restaurant_whatsapp: 'remind restaurant by whatsapp',
    save: 'save',
    update_restaurant_payment: 'update restaurant payment',
    check_payment_proof: 'Check Payment Proof',
    loading_proof: 'Loading payment proof image...',
    no_payment_proof: 'No payment proof image is registered for this restaurant.',
    back_from_proof: 'Back',
    close: 'Close',
    view_controls: 'View & manage billing',
    manage_modal_title: 'Manage Restaurant Billing',
    subscription_status: 'Subscription Status',
    expires_at: 'Subscription Expires At',
    grace_period: 'Grace Period',
    saved_ok: 'Saved subscription status and billing details for',
    auto_unpaid_ok: 'Automatically switched subscription status to unpaid for:',
    no_valid_phone: 'does not have a valid WhatsApp number.',
    proof_alt: 'Payment proof for',
  },
  fr: {
    title: 'Abonnements & Facturation — AIOR Billing',
    checking_auth: 'Vérification des droits propriétaire...',
    loading_restaurants: 'Chargement des restaurants...',
    refresh: 'Actualiser',
    logout: 'Déconnexion',
    grace_count_label: 'Grace Period',
    grace_filter_label: 'En période de grâce',
    paid_label: 'Payé',
    unpaid_label: 'Impayé',
    suspended_label: 'Suspendu',
    search_placeholder: 'Rechercher par nom, e-mail, WhatsApp ou code pays...',
    all_statuses: 'Tous les statuts',
    no_results: 'Aucun restaurant correspondant.',
    email: 'E-mail',
    copy_email: 'Copier',
    copied: 'Copié',
    whatsapp: 'WhatsApp',
    not_registered: 'Non renseigné',
    remind_restaurant_whatsapp: 'remind restaurant by whatsapp',
    save: 'save',
    update_restaurant_payment: 'update restaurant payment',
    check_payment_proof: 'Check Payment Proof',
    loading_proof: 'Chargement de la preuve de paiement...',
    no_payment_proof: 'Aucune preuve de paiement enregistrée pour ce restaurant.',
    back_from_proof: 'Retour',
    close: 'Fermer',
    view_controls: 'Voir et gérer',
    manage_modal_title: 'Gestion abonnement',
    subscription_status: 'Subscription Status',
    expires_at: 'Subscription Expires At',
    grace_period: 'Grace Period',
    saved_ok: 'Statut enregistré pour',
    auto_unpaid_ok: 'Passage automatique à unpaid pour :',
    no_valid_phone: "n'a pas de numéro WhatsApp valide.",
    proof_alt: 'Preuve de paiement de',
  },
  es: {
    title: 'Suscripciones y Facturación — AIOR Billing',
    checking_auth: 'Verificando permisos del propietario...',
    loading_restaurants: 'Cargando restaurantes...',
    refresh: 'Actualizar',
    logout: 'Salir',
    grace_count_label: 'Grace Period',
    grace_filter_label: 'En período de gracia',
    paid_label: 'Pagado',
    unpaid_label: 'Pendiente',
    suspended_label: 'Suspendido',
    search_placeholder: 'Buscar por nombre, correo, WhatsApp o código de país...',
    all_statuses: 'Todos los estados',
    no_results: 'No hay restaurantes que coincidan.',
    email: 'Correo',
    copy_email: 'Copiar',
    copied: 'Copiado',
    whatsapp: 'WhatsApp',
    not_registered: 'No registrado',
    remind_restaurant_whatsapp: 'remind restaurant by whatsapp',
    save: 'save',
    update_restaurant_payment: 'update restaurant payment',
    check_payment_proof: 'Check Payment Proof',
    loading_proof: 'Cargando comprobante de pago...',
    no_payment_proof: 'No hay comprobante de pago registrado para este restaurante.',
    back_from_proof: 'Volver',
    close: 'Cerrar',
    view_controls: 'Ver y gestionar',
    manage_modal_title: 'Gestionar suscripción',
    subscription_status: 'Subscription Status',
    expires_at: 'Subscription Expires At',
    grace_period: 'Grace Period',
    saved_ok: 'Estado guardado para',
    auto_unpaid_ok: 'Cambio automático a unpaid para:',
    no_valid_phone: 'no tiene un número de WhatsApp válido.',
    proof_alt: 'Comprobante de pago de',
  },
  ru: {
    title: 'Подписки и биллинг — AIOR Billing',
    checking_auth: 'Проверка прав владельца платформы...',
    loading_restaurants: 'Загрузка ресторанов...',
    refresh: 'Обновить',
    logout: 'Выйти',
    grace_count_label: 'Grace Period',
    grace_filter_label: 'В льготном периоде',
    paid_label: 'Оплачено',
    unpaid_label: 'Не оплачено',
    suspended_label: 'Приостановлено',
    search_placeholder: 'Поиск по названию, email, WhatsApp или стране...',
    all_statuses: 'Все статусы',
    no_results: 'Рестораны не найдены.',
    email: 'Email',
    copy_email: 'Копировать',
    copied: 'Скопировано',
    whatsapp: 'WhatsApp',
    not_registered: 'Не указан',
    remind_restaurant_whatsapp: 'remind restaurant by whatsapp',
    save: 'save',
    update_restaurant_payment: 'update restaurant payment',
    check_payment_proof: 'Check Payment Proof',
    loading_proof: 'Загрузка чека об оплате...',
    no_payment_proof: 'Чек об оплате для этого ресторана не загружен.',
    back_from_proof: 'Назад',
    close: 'Закрыть',
    view_controls: 'Открыть управление',
    manage_modal_title: 'Управление подпиской',
    subscription_status: 'Subscription Status',
    expires_at: 'Subscription Expires At',
    grace_period: 'Grace Period',
    saved_ok: 'Статус сохранён для',
    auto_unpaid_ok: 'Автоматически переведено в unpaid:',
    no_valid_phone: 'не имеет корректного номера WhatsApp.',
    proof_alt: 'Чек оплаты',
  },
};

const LANGS: { code: Language; short: string; label: string; flag: string }[] = [
  { code: 'ar', short: 'AR', label: 'العربية', flag: '🇸🇦' },
  { code: 'en', short: 'EN', label: 'English', flag: '🇺🇸' },
  { code: 'fr', short: 'FR', label: 'Français', flag: '🇫🇷' },
  { code: 'es', short: 'ES', label: 'Español', flag: '🇪🇸' },
  { code: 'ru', short: 'RU', label: 'Русский', flag: '🇷🇺' },
];

const SUPPORTED_LANGS = new Set<Language>(['ar', 'en', 'fr', 'es', 'ru']);

const LOCALE_MAP: Record<Language, string> = {
  ar: 'ar-MA',
  en: 'en-US',
  fr: 'fr-FR',
  es: 'es-ES',
  ru: 'ru-RU',
};

const OWNER_EMAILS = new Set(
  (process.env.NEXT_PUBLIC_AIOR_OWNER_EMAIL ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

function normalizeLanguage(value: string | null | undefined): Language {
  const clean = (value ?? '').trim().toLowerCase() as Language;
  return SUPPORTED_LANGS.has(clean) ? clean : 'en';
}

function getCalendarDayKeyInTimezone(
  dateInput: Date | string,
  timeZone?: string | null
): string | null {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return null;

  const safeTz =
    typeof timeZone === 'string' && timeZone.trim().length > 0
      ? timeZone.trim()
      : 'Africa/Casablanca';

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
    // Fallback to UTC
  }
  return date.toISOString().slice(0, 10);
}

/**
 * كارد فترة السماح: كل مطعم وصل اليوم الحالي إلى subscription_expires_at أو بعده،
 * كحد أقصى يوم grace_period_started_at (بدون ربط بأي حالة اشتراك).
 */
function isInGracePeriod(
  expiresAt: string | null | undefined,
  graceStartedAt: string | null | undefined,
  timeZone: string | null | undefined
): boolean {
  if (!expiresAt?.trim()) return false;

  const todayKey = getCalendarDayKeyInTimezone(new Date(), timeZone);
  const expiresKey = getCalendarDayKeyInTimezone(expiresAt, timeZone);
  if (!todayKey || !expiresKey) return false;

  if (todayKey < expiresKey) return false;

  if (graceStartedAt?.trim()) {
    const graceKey = getCalendarDayKeyInTimezone(graceStartedAt, timeZone);
    if (graceKey && todayKey > graceKey) return false;
  }

  return true;
}

/**
 * وميض أحمر + ترتيب أولي: أي مطعم وصل اليوم الحالي إلى grace_period_started_at أو بعده.
 */
function isPastGraceStart(
  graceStartedAt: string | null | undefined,
  timeZone: string | null | undefined
): boolean {
  if (!graceStartedAt?.trim()) return false;

  const todayKey = getCalendarDayKeyInTimezone(new Date(), timeZone);
  const graceKey = getCalendarDayKeyInTimezone(graceStartedAt, timeZone);
  if (!todayKey || !graceKey) return false;

  return todayKey >= graceKey;
}

function getHourInTimezone(timezone: string | null | undefined): number {
  const tz = timezone?.trim() || 'Africa/Casablanca';
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone: tz,
    }).format(new Date());
    const parsed = Number.parseInt(hourStr, 10);
    if (!Number.isNaN(parsed)) return parsed % 24;
  } catch {
    // Fallback to device clock
  }
  return new Date().getHours();
}

function getGreetingByTimezone(
  timezone: string | null | undefined,
  lang: Language
): string {
  const hour = getHourInTimezone(timezone);
  const period: 'morning' | 'afternoon' | 'evening' =
    hour >= 5 && hour < 12
      ? 'morning'
      : hour >= 12 && hour < 18
      ? 'afternoon'
      : 'evening';

  if (lang === 'ar') return period === 'morning' ? 'صباح الخير' : 'مساء الخير';
  if (lang === 'fr') {
    return period === 'morning'
      ? 'Bonjour'
      : period === 'afternoon'
      ? 'Bon après-midi'
      : 'Bonsoir';
  }
  if (lang === 'es') {
    return period === 'morning'
      ? 'Buenos días'
      : period === 'afternoon'
      ? 'Buenas tardes'
      : 'Buenas noches';
  }
  if (lang === 'ru') {
    return period === 'morning'
      ? 'Доброе утро'
      : period === 'afternoon'
      ? 'Добрый день'
      : 'Добрый вечер';
  }
  return period === 'morning'
    ? 'Good morning'
    : period === 'afternoon'
    ? 'Good afternoon'
    : 'Good evening';
}

function formatExpirationDate(
  isoOrDate: string | null | undefined,
  lang: Language
): string {
  if (!isoOrDate?.trim()) return '—';
  const raw = isoOrDate.trim();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T00:00:00.000Z`)
    : new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;

  try {
    return new Intl.DateTimeFormat(LOCALE_MAP[lang], {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

function buildReminderMessageByLang(
  restaurantName: string,
  status: SubscriptionStatus,
  preferredLang: string | null | undefined
): string {
  const lang = normalizeLanguage(preferredLang);

  if (lang === 'ar') {
    const note =
      status === 'suspended'
        ? 'نحيطكم علماً أن الحساب معلّق حالياً إلى حين تسوية الدفع.'
        : 'نرجو منكم إتمام الدفع وإرسال إيصال التحويل في أقرب وقت لتفادي تعليق الخدمة.';
    return [
      `السلام عليكم فريق ${restaurantName}،`,
      'نحن فريق All in One Restaurant Platform (AIOR).',
      'نود تذكيركم بأن اشتراك هذا الشهر لم يتم دفعه بعد.',
      note,
      'شكراً لتعاونكم.',
    ].join('\n');
  }

  if (lang === 'fr') {
    const note =
      status === 'suspended'
        ? 'Votre compte est actuellement suspendu jusqu’à régularisation du paiement.'
        : 'Merci de régler votre abonnement et de nous envoyer le justificatif afin d’éviter toute interruption.';
    return [
      `Bonjour l’équipe ${restaurantName},`,
      'Nous sommes All in One Restaurant Platform (AIOR).',
      'Nous vous rappelons que l’abonnement de ce mois n’a pas encore été réglé.',
      note,
      'Merci pour votre confiance.',
    ].join('\n');
  }

  if (lang === 'es') {
    const note =
      status === 'suspended'
        ? 'Su cuenta está suspendida temporalmente hasta regularizar el pago.'
        : 'Por favor, complete el pago y envíe el comprobante lo antes posible para evitar interrupciones.';
    return [
      `Hola equipo de ${restaurantName},`,
      'Somos All in One Restaurant Platform (AIOR).',
      'Le recordamos que la suscripción de este mes aún no ha sido pagada.',
      note,
      'Gracias por su colaboración.',
    ].join('\n');
  }

  if (lang === 'ru') {
    const note =
      status === 'suspended'
        ? 'Ваш аккаунт временно приостановлен до поступления оплаты.'
        : 'Пожалуйста, оплатите подписку и отправьте подтверждение, чтобы избежать отключения сервиса.';
    return [
      `Здравствуйте, команда ${restaurantName}!`,
      'Это команда All in One Restaurant Platform (AIOR).',
      'Напоминаем, что подписка за этот месяц ещё не оплачена.',
      note,
      'Спасибо за сотрудничество.',
    ].join('\n');
  }

  const note =
    status === 'suspended'
      ? 'Please note your account is currently suspended until payment is settled.'
      : 'Please complete your payment and share the transfer receipt soon to avoid service interruption.';
  return [
    `Hello ${restaurantName} team,`,
    'We are All in One Restaurant Platform (AIOR).',
    'This is a polite reminder that this month’s subscription has not been paid yet.',
    note,
    'Thank you for working with us.',
  ].join('\n');
}

function buildPaymentUpdatedMessageByLang(
  restaurantName: string,
  expiresAtRaw: string | null | undefined,
  timezone: string | null | undefined,
  preferredLang: string | null | undefined
): string {
  const lang = normalizeLanguage(preferredLang);
  const greeting = getGreetingByTimezone(timezone, lang);
  const formattedDate = formatExpirationDate(expiresAtRaw, lang);

  if (lang === 'ar') {
    return [
      `${greeting}، ${restaurantName}`,
      'هذا فريق AIOR',
      'شكراً لكم على الدفع',
      `موعد الدفع القادم هو ${formattedDate}`,
      'يرجى تحميل فاتورتكم من لوحة التحكم',
      'مع التحية',
    ].join('\n');
  }

  if (lang === 'fr') {
    return [
      `${greeting}, ${restaurantName}`,
      "C'est l'équipe AIOR",
      'Merci pour votre paiement',
      `Votre prochain paiement est le ${formattedDate}`,
      'Veuillez télécharger votre facture depuis votre tableau de bord',
      'Cordialement',
    ].join('\n');
  }

  if (lang === 'es') {
    return [
      `${greeting}, ${restaurantName}`,
      'Este es el equipo de AIOR',
      'Gracias por su pago',
      `Su próximo pago es el ${formattedDate}`,
      'Por favor descargue su factura desde su panel',
      'Saludos',
    ].join('\n');
  }

  if (lang === 'ru') {
    return [
      `${greeting}, ${restaurantName}`,
      'Это команда AIOR',
      'Спасибо за оплату',
      `Ваш следующий платёж — ${formattedDate}`,
      'Пожалуйста, скачайте счёт в личном кабинете',
      'С уважением',
    ].join('\n');
  }

  return [
    `${greeting}, ${restaurantName}`,
    'This is AIOR team',
    'Thank you for your payment',
    `You next payment is ${formattedDate}`,
    'Please donwnload your invoice from your dashboard',
    'Regards',
  ].join('\n');
}

function buildWhatsAppUrl(phoneDigits: string, message: string): string {
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
}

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

function extractStorageBucketAndPath(
  rawUrl: string
): { bucket: string; path: string } | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    const normalized = trimmed.replace(/^\/+/, '');
    if (normalized.startsWith(`${PROOF_BUCKET}/`)) {
      return {
        bucket: PROOF_BUCKET,
        path: normalized.slice(PROOF_BUCKET.length + 1),
      };
    }
    if (normalized.startsWith(`${MEDIA_BUCKET}/`)) {
      return {
        bucket: MEDIA_BUCKET,
        path: normalized.slice(MEDIA_BUCKET.length + 1),
      };
    }
    return { bucket: PROOF_BUCKET, path: normalized };
  }

  try {
    const parsed = new URL(trimmed);
    const match = parsed.pathname.match(
      /\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/
    );
    if (!match) return null;
    return {
      bucket: decodeURIComponent(match[1]),
      path: decodeURIComponent(match[2]),
    };
  } catch {
    return null;
  }
}

async function resolvePaymentProofUrl(
  rawUrl: string | null | undefined,
  supabase: SupabaseClient | null
): Promise<string | null> {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();

  const storageRef = extractStorageBucketAndPath(trimmed);
  if (supabase && storageRef?.bucket === PROOF_BUCKET) {
    const { data, error } = await supabase.storage
      .from(PROOF_BUCKET)
      .createSignedUrl(storageRef.path, 60 * 60);
    if (!error && data?.signedUrl) return data.signedUrl;
  }

  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }

  if (!supabase || !storageRef) return null;
  const { data } = supabase.storage
    .from(storageRef.bucket)
    .getPublicUrl(storageRef.path);
  return data?.publicUrl || null;
}

function normalizePhoneForWhatsApp(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.replace(/[^\d]/g, '');
}

function toDateInputValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function StatusBadge({
  status,
  t,
}: {
  status: SubscriptionStatus;
  t: BillingTranslations;
}) {
  if (status === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border bg-emerald-500/15 text-emerald-300 border-emerald-500/30">
        <CheckCircle2 className="w-3.5 h-3.5" />
        {t.paid_label}
      </span>
    );
  }
  if (status === 'unpaid') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border bg-amber-500/15 text-amber-300 border-amber-500/30">
        <AlertTriangle className="w-3.5 h-3.5" />
        {t.unpaid_label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border bg-rose-500/15 text-rose-300 border-rose-500/30">
      <Ban className="w-3.5 h-3.5" />
      {t.suspended_label}
    </span>
  );
}

function TopBarLanguageMenu({
  lang,
  onChange,
}: {
  lang: Language;
  onChange: (next: Language) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const current = LANGS.find((l) => l.code === lang) ?? LANGS[0];

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold cursor-pointer transition"
      >
        <Globe className="w-3.5 h-3.5 text-indigo-400" />
        <span>{current.short}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute end-0 mt-2 w-40 rounded-2xl bg-slate-900 border border-slate-700 p-1.5 shadow-2xl z-50"
        >
          {LANGS.map((item) => (
            <button
              key={item.code}
              type="button"
              role="menuitem"
              onClick={() => {
                onChange(item.code);
                setOpen(false);
              }}
              className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
                lang === item.code
                  ? 'bg-indigo-600/25 text-indigo-300'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              <span>{item.flag}</span>
              <span className="truncate">{item.label}</span>
              {lang === item.code && <Check className="w-3.5 h-3.5 ms-auto" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function BillingPage() {
  const router = useRouter();

  const [lang, setLang] = useState<Language>('ar');
  const t = TRANSLATIONS[lang];
  const isRtl = lang === 'ar';

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authorized, setAuthorized] = useState(false);

  const [loading, setLoading] = useState(true);
  const [restaurants, setRestaurants] = useState<RestaurantBillingRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, BillingDraftState>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [activeManageId, setActiveManageId] = useState<string | null>(null);

  const [proofViewerRow, setProofViewerRow] =
    useState<RestaurantBillingRow | null>(null);
  const [proofViewerUrl, setProofViewerUrl] = useState<string | null>(null);
  const [proofViewerLoading, setProofViewerLoading] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('all');

  const hydrateDrafts = useCallback((rows: RestaurantBillingRow[]) => {
    const next: Record<string, BillingDraftState> = {};
    for (const r of rows) {
      next[r.id] = {
        subscription_status: r.subscription_status,
        is_active: r.is_active,
        subscription_expires_at: toDateInputValue(r.subscription_expires_at),
        grace_period_started_at: toDateInputValue(r.grace_period_started_at),
        whatsapp_phone: r.whatsapp_phone ?? '',
      };
    }
    setDrafts(next);
  }, []);

  const loadRestaurants = useCallback(
    async (options?: { syncGraceOnRefresh?: boolean }) => {
      const supabase = getSupabaseClient();
      if (!supabase) return;

      setLoading(true);
      setFeedback(null);

      try {
        const { data, error } = await supabase
          .from('restaurants')
          .select(
            'id, owner_id, slug, name, logo_url, country_code, currency_code, timezone, is_active, whatsapp_phone, preferred_language, subscription_status, subscription_expires_at, grace_period_started_at, delivery_platform_url, payment_proof_url'
          )
          .neq('id', PLATFORM_OWNER_RESTAURANT_ID)
          .order('created_at', { ascending: false });

        if (error) {
          setFeedback({ type: 'error', text: error.message });
          return;
        }

        let baseRows = (
          (data ?? []) as Omit<RestaurantBillingRow, 'owner_email'>[]
        ).filter((r) => r.id !== PLATFORM_OWNER_RESTAURANT_ID);

        const switchedNames: string[] = [];
        const syncErrors: string[] = [];

        if (options?.syncGraceOnRefresh) {
          const dueRows = baseRows.filter((r) => {
            if (r.subscription_status !== 'paid') return false;
            return isPastGraceStart(r.grace_period_started_at, r.timezone);
          });

          if (dueRows.length > 0) {
            const results = await Promise.all(
              dueRows.map(async (r) => {
                const { error: updateErr } = await supabase
                  .from('restaurants')
                  .update({ subscription_status: 'unpaid' })
                  .eq('id', r.id)
                  .eq('subscription_status', 'paid');
                return { row: r, error: updateErr };
              })
            );

            const updatedIds = new Set<string>();
            for (const res of results) {
              if (res.error) {
                syncErrors.push(`${res.row.name}: ${res.error.message}`);
              } else {
                updatedIds.add(res.row.id);
                switchedNames.push(res.row.name);
              }
            }

            if (updatedIds.size > 0) {
              baseRows = baseRows.map((r) =>
                updatedIds.has(r.id)
                  ? { ...r, subscription_status: 'unpaid' }
                  : r
              );
            }
          }
        }

        const ownerIds = Array.from(
          new Set(baseRows.map((r) => r.owner_id).filter(Boolean))
        );
        const emailByOwnerId = new Map<string, string | null>();

        if (ownerIds.length > 0) {
          const { data: profilesData } = await supabase
            .from('profiles')
            .select('id, email')
            .in('id', ownerIds);

          for (const p of (profilesData ?? []) as {
            id: string;
            email: string | null;
          }[]) {
            emailByOwnerId.set(p.id, p.email?.trim() || null);
          }
        }

        const rows: RestaurantBillingRow[] = baseRows.map((r) => ({
          ...r,
          timezone: r.timezone || 'Africa/Casablanca',
          owner_email: emailByOwnerId.get(r.owner_id) ?? null,
        }));

        setRestaurants(rows);
        hydrateDrafts(rows);

        if (syncErrors.length > 0) {
          setFeedback({ type: 'error', text: syncErrors.join(' | ') });
        } else if (switchedNames.length > 0) {
          setFeedback({
            type: 'success',
            text: `${t.auto_unpaid_ok} ${switchedNames.join('، ')}`,
          });
        }
      } finally {
        setLoading(false);
      }
    },
    [hydrateDrafts, t.auto_unpaid_ok]
  );

  useEffect(() => {
    let active = true;
    (async () => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        setCheckingAuth(false);
        return;
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace('/');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('email, account_type, preferred_language')
        .eq('id', user.id)
        .limit(1)
        .maybeSingle();

      const emailLower = (profile?.email ?? user.email ?? '').toLowerCase();
      const isOwner =
        profile?.account_type === 'AIOR_Owner' ||
        (OWNER_EMAILS.size > 0 && OWNER_EMAILS.has(emailLower));

      if (!active) return;

      if (!isOwner) {
        router.replace('/');
        return;
      }

      if (profile?.preferred_language) {
        setLang(normalizeLanguage(profile.preferred_language));
      }

      setAuthorized(true);
      setCheckingAuth(false);
      await loadRestaurants();
    })();

    return () => {
      active = false;
    };
  }, [router, loadRestaurants]);

  useEffect(() => {
    if (!activeManageId && !proofViewerRow) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (proofViewerRow) {
          setProofViewerRow(null);
          setProofViewerUrl(null);
        } else {
          setActiveManageId(null);
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [activeManageId, proofViewerRow]);

  const closeProofViewer = useCallback(() => {
    setProofViewerRow(null);
    setProofViewerUrl(null);
  }, []);

  const handleOpenProofViewer = useCallback(async (row: RestaurantBillingRow) => {
    setProofViewerRow(row);
    setProofViewerUrl(null);

    const rawProof = row.payment_proof_url?.trim();
    if (!rawProof) {
      setProofViewerLoading(false);
      return;
    }

    setProofViewerLoading(true);
    try {
      const supabase = getSupabaseClient();
      const resolved = await resolvePaymentProofUrl(rawProof, supabase);
      setProofViewerUrl(resolved);
    } finally {
      setProofViewerLoading(false);
    }
  }, []);

  const handleCopyEmail = useCallback(async (row: RestaurantBillingRow) => {
    if (!row.owner_email) return;
    try {
      await navigator.clipboard.writeText(row.owner_email);
      setCopiedId(row.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === row.id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API unavailable
    }
  }, []);

  const updateDraft = useCallback(
    (id: string, patch: Partial<BillingDraftState>) => {
      setDrafts((prev) => ({
        ...prev,
        [id]: {
          ...prev[id],
          ...patch,
        },
      }));
    },
    []
  );

  const handleSave = useCallback(
    async (row: RestaurantBillingRow) => {
      const supabase = getSupabaseClient();
      const draft = drafts[row.id];
      if (!supabase || !draft) return;

      setSavingId(row.id);
      setFeedback(null);

      try {
        const expiresIso = draft.subscription_expires_at
          ? new Date(
              `${draft.subscription_expires_at}T23:59:59.000Z`
            ).toISOString()
          : null;

        const graceStartedIso = draft.grace_period_started_at
          ? new Date(
              `${draft.grace_period_started_at}T00:00:00.000Z`
            ).toISOString()
          : null;

        const isNowPaid = draft.subscription_status === 'paid';
        const payload: Record<string, unknown> = {
          subscription_status: draft.subscription_status,
          is_active: draft.is_active,
          whatsapp_phone: draft.whatsapp_phone.trim() || null,
          subscription_expires_at: expiresIso,
          grace_period_started_at: graceStartedIso,
        };

        if (isNowPaid) {
          payload.payment_proof_url = null;
        }

        const { error } = await supabase
          .from('restaurants')
          .update(payload)
          .eq('id', row.id);

        if (error) {
          setFeedback({ type: 'error', text: error.message });
          return;
        }

        if (isNowPaid && row.payment_proof_url) {
          const storageRef = extractStorageBucketAndPath(row.payment_proof_url);
          if (storageRef?.bucket === PROOF_BUCKET) {
            await supabase.storage.from(PROOF_BUCKET).remove([storageRef.path]);
          }
        }

        const nextProofUrl = isNowPaid ? null : row.payment_proof_url;

        setRestaurants((prev) =>
          prev.map((item) =>
            item.id === row.id
              ? {
                  ...item,
                  subscription_status: draft.subscription_status,
                  is_active: draft.is_active,
                  whatsapp_phone: draft.whatsapp_phone.trim() || null,
                  subscription_expires_at: expiresIso,
                  grace_period_started_at: graceStartedIso,
                  payment_proof_url: nextProofUrl,
                }
              : item
          )
        );

        if (proofViewerRow?.id === row.id && isNowPaid) {
          setProofViewerRow((prev) =>
            prev ? { ...prev, payment_proof_url: null } : prev
          );
          setProofViewerUrl(null);
        }

        setFeedback({
          type: 'success',
          text: `${t.saved_ok} "${row.name}".`,
        });
      } finally {
        setSavingId(null);
      }
    },
    [drafts, proofViewerRow?.id, t.saved_ok]
  );

  const openWhatsAppForRow = useCallback(
    (row: RestaurantBillingRow, mode: 'remind' | 'payment') => {
      const draft = drafts[row.id];
      const phone = normalizePhoneForWhatsApp(
        draft?.whatsapp_phone ?? row.whatsapp_phone
      );

      if (!phone) {
        setFeedback({
          type: 'error',
          text: `"${row.name}" ${t.no_valid_phone}`,
        });
        return;
      }

      const message =
        mode === 'remind'
          ? buildReminderMessageByLang(
              row.name,
              draft?.subscription_status ?? row.subscription_status,
              row.preferred_language
            )
          : buildPaymentUpdatedMessageByLang(
              row.name,
              draft?.subscription_expires_at || row.subscription_expires_at,
              row.timezone,
              row.preferred_language
            );

      window.open(
        buildWhatsAppUrl(phone, message),
        '_blank',
        'noopener,noreferrer'
      );
    },
    [drafts, t.no_valid_phone]
  );

  const handleLogout = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    router.replace('/');
  }, [router]);

  const counts = useMemo(() => {
    let paid = 0;
    let unpaid = 0;
    let suspended = 0;
    let grace = 0;
    for (const r of restaurants) {
      const draft = drafts[r.id];
      const st = draft?.subscription_status ?? r.subscription_status;
      if (st === 'paid') paid++;
      else if (st === 'unpaid') unpaid++;
      else if (st === 'suspended') suspended++;

      const expiresAt =
        draft?.subscription_expires_at || r.subscription_expires_at;
      const graceStarted =
        draft?.grace_period_started_at || r.grace_period_started_at;
      if (isInGracePeriod(expiresAt, graceStarted, r.timezone)) {
        grace++;
      }
    }
    return { grace, paid, unpaid, suspended };
  }, [restaurants, drafts]);

  const filteredRestaurants = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = restaurants.filter((r) => {
      if (r.id === PLATFORM_OWNER_RESTAURANT_ID) return false;
      const draft = drafts[r.id];
      const status = draft?.subscription_status ?? r.subscription_status;

      if (statusFilter === 'grace') {
        const expiresAt =
          draft?.subscription_expires_at || r.subscription_expires_at;
        const graceStarted =
          draft?.grace_period_started_at || r.grace_period_started_at;
        if (!isInGracePeriod(expiresAt, graceStarted, r.timezone)) {
          return false;
        }
      } else if (statusFilter !== 'all' && status !== statusFilter) {
        return false;
      }

      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.owner_email ?? '').toLowerCase().includes(q) ||
        (r.whatsapp_phone ?? '').toLowerCase().includes(q) ||
        r.country_code.toLowerCase().includes(q)
      );
    });

    return list.sort((a, b) => {
      const draftA = drafts[a.id];
      const draftB = drafts[b.id];
      const alertA = isPastGraceStart(
        draftA?.grace_period_started_at || a.grace_period_started_at,
        a.timezone
      )
        ? 1
        : 0;
      const alertB = isPastGraceStart(
        draftB?.grace_period_started_at || b.grace_period_started_at,
        b.timezone
      )
        ? 1
        : 0;
      return alertB - alertA;
    });
  }, [restaurants, drafts, deferredSearch, statusFilter]);

  const activeManageRow = useMemo(
    () =>
      activeManageId
        ? restaurants.find((r) => r.id === activeManageId) ?? null
        : null,
    [restaurants, activeManageId]
  );

  const activeManageDraft = activeManageRow
    ? drafts[activeManageRow.id]
    : undefined;

  if (checkingAuth) {
    return (
      <div
        dir={isRtl ? 'rtl' : 'ltr'}
        className="min-h-dvh bg-slate-950 text-slate-100 flex items-center justify-center gap-2 text-sm px-4 text-center"
      >
        <Loader2 className="w-5 h-5 animate-spin text-indigo-400 shrink-0" />
        <span>{t.checking_auth}</span>
      </div>
    );
  }

  if (!authorized) return null;

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="min-h-dvh bg-slate-950 text-slate-100"
    >
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/95 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-indigo-400" />
            </div>
            <h1 className="text-xs sm:text-base font-black truncate">
              {t.title}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <TopBarLanguageMenu lang={lang} onChange={setLang} />

            <button
              type="button"
              onClick={() => loadRestaurants({ syncGraceOnRefresh: true })}
              className="px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.refresh}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              className="px-2.5 sm:px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>{t.logout}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        <div className="grid grid-cols-4 gap-1.5 sm:gap-3">
          <div className="rounded-xl sm:rounded-2xl bg-indigo-500/10 border border-indigo-500/30 px-2.5 py-2 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 min-w-0">
            <span className="text-[10px] sm:text-xs font-bold text-indigo-300 truncate flex items-center gap-1">
              <Clock className="w-3 h-3 hidden sm:inline shrink-0" />
              {t.grace_count_label}
            </span>
            <span className="text-base sm:text-xl font-black text-indigo-300 tabular-nums">
              {counts.grace}
            </span>
          </div>
          <div className="rounded-xl sm:rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-2 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 min-w-0">
            <span className="text-[10px] sm:text-xs font-bold text-emerald-300 truncate">
              {t.paid_label}
            </span>
            <span className="text-base sm:text-xl font-black text-emerald-400 tabular-nums">
              {counts.paid}
            </span>
          </div>
          <div className="rounded-xl sm:rounded-2xl bg-amber-500/10 border border-amber-500/30 px-2.5 py-2 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 min-w-0">
            <span className="text-[10px] sm:text-xs font-bold text-amber-300 truncate">
              {t.unpaid_label}
            </span>
            <span className="text-base sm:text-xl font-black text-amber-400 tabular-nums">
              {counts.unpaid}
            </span>
          </div>
          <div className="rounded-xl sm:rounded-2xl bg-rose-500/10 border border-rose-500/30 px-2.5 py-2 sm:px-4 sm:py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 min-w-0">
            <span className="text-[10px] sm:text-xs font-bold text-rose-300 truncate">
              {t.suspended_label}
            </span>
            <span className="text-base sm:text-xl font-black text-rose-400 tabular-nums">
              {counts.suspended}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t.search_placeholder}
              className="w-full rounded-xl bg-slate-900 border border-slate-800 ps-10 pe-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilterValue)}
            className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-2.5 text-sm font-bold focus:outline-none focus:border-indigo-500 shrink-0"
          >
            <option value="all">{t.all_statuses}</option>
            <option value="grace">{t.grace_filter_label}</option>
            <option value="paid">{t.paid_label}</option>
            <option value="unpaid">{t.unpaid_label}</option>
            <option value="suspended">{t.suspended_label}</option>
          </select>
        </div>

        {feedback && (
          <div
            role="status"
            className={`rounded-2xl border px-4 py-3 text-sm font-semibold flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span className="break-words">{feedback.text}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-16 gap-2 text-slate-400 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>{t.loading_restaurants}</span>
          </div>
        ) : filteredRestaurants.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
            {t.no_results}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredRestaurants.map((row) => {
              const draft = drafts[row.id];
              if (!draft) return null;
              const isEmailCopied = copiedId === row.id;
              const isLockAlert = isPastGraceStart(
                draft.grace_period_started_at || row.grace_period_started_at,
                row.timezone
              );

              return (
                <article
                  key={row.id}
                  className={`rounded-2xl border p-4 flex items-center justify-between gap-3 min-w-0 transition ${
                    isLockAlert
                      ? 'border-rose-500 bg-rose-950/45 shadow-lg shadow-rose-950/40 animate-pulse'
                      : 'border-slate-800 bg-slate-900/80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {row.logo_url ? (
                      <img
                        src={row.logo_url}
                        alt={row.name}
                        loading="lazy"
                        className="w-12 h-12 rounded-xl object-cover border border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                        <Building2 className="w-6 h-6 text-slate-400" />
                      </div>
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h2 className="text-sm sm:text-base font-black truncate">
                          {row.name}
                        </h2>
                        <StatusBadge
                          status={draft.subscription_status}
                          t={t}
                        />
                        <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                          {normalizeLanguage(row.preferred_language)}
                        </span>
                      </div>

                      <p className="text-xs text-slate-400 truncate">
                        {t.whatsapp}:{' '}
                        <span dir="ltr" className="text-slate-200">
                          {draft.whatsapp_phone || t.not_registered}
                        </span>
                      </p>

                      <div className="flex items-center gap-1.5 text-xs text-slate-400 min-w-0">
                        <Mail className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <span
                          dir="ltr"
                          className="text-slate-200 font-medium truncate"
                        >
                          {row.owner_email || t.not_registered}
                        </span>
                        {row.owner_email && (
                          <button
                            type="button"
                            onClick={() => handleCopyEmail(row)}
                            aria-label={t.copy_email}
                            title={isEmailCopied ? t.copied : t.copy_email}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 shrink-0 cursor-pointer transition"
                          >
                            {isEmailCopied ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-300">
                                  {t.copied}
                                </span>
                              </>
                            ) : (
                              <Copy className="w-3 h-3 text-slate-300" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveManageId(row.id)}
                    aria-label={`${t.view_controls} — ${row.name}`}
                    title={t.view_controls}
                    className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition ${
                      isLockAlert
                        ? 'bg-rose-600/30 hover:bg-rose-600/45 border-rose-400/60 text-rose-100'
                        : 'bg-indigo-600/20 hover:bg-indigo-600/35 border-indigo-500/40 text-indigo-300'
                    }`}
                  >
                    <Eye className="w-5 h-5" />
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {activeManageRow && activeManageDraft && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveManageId(null)}
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-slate-700 bg-slate-900 p-4 sm:p-6 space-y-4 shadow-2xl max-h-[92dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                {activeManageRow.logo_url ? (
                  <img
                    src={activeManageRow.logo_url}
                    alt={activeManageRow.name}
                    className="w-11 h-11 rounded-xl object-cover border border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5 text-slate-400" />
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black truncate">
                    {activeManageRow.name}
                  </h2>
                  <p className="text-xs text-slate-400 truncate" dir="ltr">
                    {activeManageDraft.whatsapp_phone || t.not_registered}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label={t.close}
                onClick={() => setActiveManageId(null)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  {t.subscription_status}
                </label>
                <select
                  value={activeManageDraft.subscription_status}
                  onChange={(e) =>
                    updateDraft(activeManageRow.id, {
                      subscription_status: e.target
                        .value as SubscriptionStatus,
                    })
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs font-bold focus:outline-none focus:border-indigo-500"
                >
                  <option value="paid">{t.paid_label}</option>
                  <option value="unpaid">{t.unpaid_label}</option>
                  <option value="suspended">{t.suspended_label}</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  {t.expires_at}
                </label>
                <input
                  type="date"
                  value={activeManageDraft.subscription_expires_at}
                  onChange={(e) =>
                    updateDraft(activeManageRow.id, {
                      subscription_expires_at: e.target.value,
                    })
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  {t.grace_period}
                </label>
                <input
                  type="date"
                  value={activeManageDraft.grace_period_started_at}
                  onChange={(e) =>
                    updateDraft(activeManageRow.id, {
                      grace_period_started_at: e.target.value,
                    })
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => handleOpenProofViewer(activeManageRow)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <ImageIcon className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>{t.check_payment_proof}</span>
              </button>

              <button
                type="button"
                onClick={() => openWhatsAppForRow(activeManageRow, 'remind')}
                className="w-full px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <MessageSquareWarning className="w-4 h-4 shrink-0" />
                <span>{t.remind_restaurant_whatsapp}</span>
              </button>

              <button
                type="button"
                onClick={() => openWhatsAppForRow(activeManageRow, 'payment')}
                className="w-full px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <BadgeCheck className="w-4 h-4 shrink-0" />
                <span>{t.update_restaurant_payment}</span>
              </button>

              <button
                type="button"
                disabled={savingId === activeManageRow.id}
                onClick={() => handleSave(activeManageRow)}
                className="w-full px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
              >
                {savingId === activeManageRow.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4 shrink-0" />
                )}
                <span>{t.save}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {proofViewerRow && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={closeProofViewer}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl border border-slate-700 bg-slate-900 p-4 sm:p-6 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm sm:text-base font-black truncate">
                {t.check_payment_proof} — {proofViewerRow.name}
              </h2>
              <button
                type="button"
                aria-label={t.close}
                onClick={closeProofViewer}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {proofViewerLoading ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-950/70 py-14 px-4 flex items-center justify-center gap-2 text-sm text-slate-300">
                <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                <span>{t.loading_proof}</span>
              </div>
            ) : proofViewerUrl ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-2 flex items-center justify-center">
                <img
                  src={proofViewerUrl}
                  alt={`${t.proof_alt} ${proofViewerRow.name}`}
                  className="max-h-[62dvh] w-auto max-w-full rounded-xl object-contain"
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/70 py-14 px-4 text-center text-sm text-slate-400">
                {t.no_payment_proof}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={closeProofViewer}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer transition"
              >
                <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                <span>{t.back_from_proof}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}