'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import {
  Search,
  Save,
  MessageSquareWarning,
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
} from 'lucide-react';

type SubscriptionStatus = 'paid' | 'unpaid' | 'suspended';
type Language = 'en' | 'ar' | 'fr' | 'es' | 'ru';

interface RestaurantBillingRow {
  id: string;
  owner_id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  country_code: string;
  currency_code: string;
  is_active: boolean;
  whatsapp_phone: string | null;
  preferred_language: string;
  subscription_status: SubscriptionStatus;
  subscription_expires_at: string | null;
  grace_period_started_at: string | null;
  last_paid_at: string | null;
  delivery_platform_url: string | null;
  payment_proof_url: string | null;
}

interface BillingDraftState {
  subscription_status: SubscriptionStatus;
  is_active: boolean;
  subscription_expires_at: string;
  whatsapp_phone: string;
}

interface BillingTranslations {
  title: string;
  checking_auth: string;
  loading_restaurants: string;
  refresh: string;
  logout: string;
  total_restaurants: string;
  paid_label: string;
  unpaid_label: string;
  suspended_label: string;
  search_placeholder: string;
  all_statuses: string;
  no_results: string;
  country: string;
  currency: string;
  whatsapp: string;
  not_registered: string;
  contact_restaurant: string;
  save: string;
  check_payment_proof: string;
  no_payment_proof: string;
  back_from_proof: string;
  close: string;
  subscription_status: string;
  whatsapp_phone: string;
  expires_at: string;
  activate_restaurant: string;
  saved_ok: string;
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
    total_restaurants: 'إجمالي المطاعم',
    paid_label: 'مدفوع (paid)',
    unpaid_label: 'غير مدفوع (unpaid)',
    suspended_label: 'معلّق (suspended)',
    search_placeholder: 'ابحث باسم المطعم، رقم الواتساب، أو رمز البلد...',
    all_statuses: 'كل الحالات',
    no_results: 'لا توجد مطاعم مطابقة للبحث.',
    country: 'البلد',
    currency: 'العملة',
    whatsapp: 'واتساب',
    not_registered: 'غير مسجل',
    contact_restaurant: 'Contact Restaurant',
    save: 'حفظ',
    check_payment_proof: 'Check Payment Proof',
    no_payment_proof: 'لا توجد صورة إثبات دفع مسجلة لهذا المطعم.',
    back_from_proof: 'العودة',
    close: 'إغلاق',
    subscription_status: 'حالة الاشتراك',
    whatsapp_phone: 'رقم الواتساب',
    expires_at: 'تاريخ انتهاء الاشتراك',
    activate_restaurant: 'تفعيل المطعم (is_active)',
    saved_ok: 'تم حفظ حالة الاشتراك وبيانات الدفع للمطعم',
    no_valid_phone: 'لا يتوفر على رقم واتساب صالح.',
    proof_alt: 'إيصال دفع',
  },
  en: {
    title: 'Subscriptions & Billing — AIOR Billing',
    checking_auth: 'Verifying platform owner permissions...',
    loading_restaurants: 'Loading restaurants...',
    refresh: 'Refresh',
    logout: 'Logout',
    total_restaurants: 'Total Restaurants',
    paid_label: 'Paid',
    unpaid_label: 'Unpaid',
    suspended_label: 'Suspended',
    search_placeholder: 'Search by restaurant name, WhatsApp, or country code...',
    all_statuses: 'All Statuses',
    no_results: 'No restaurants match your filter.',
    country: 'Country',
    currency: 'Currency',
    whatsapp: 'WhatsApp',
    not_registered: 'Not set',
    contact_restaurant: 'Contact Restaurant',
    save: 'Save',
    check_payment_proof: 'Check Payment Proof',
    no_payment_proof: 'No payment proof image is registered for this restaurant.',
    back_from_proof: 'Back',
    close: 'Close',
    subscription_status: 'Subscription Status',
    whatsapp_phone: 'WhatsApp Phone',
    expires_at: 'Subscription Expires At',
    activate_restaurant: 'Active Venue (is_active)',
    saved_ok: 'Saved subscription status and billing details for',
    no_valid_phone: 'does not have a valid WhatsApp number.',
    proof_alt: 'Payment proof for',
  },
  fr: {
    title: 'Abonnements & Facturation — AIOR Billing',
    checking_auth: 'Vérification des droits propriétaire...',
    loading_restaurants: 'Chargement des restaurants...',
    refresh: 'Actualiser',
    logout: 'Déconnexion',
    total_restaurants: 'Total Restaurants',
    paid_label: 'Payé',
    unpaid_label: 'Impayé',
    suspended_label: 'Suspendu',
    search_placeholder: 'Rechercher par nom, WhatsApp ou code pays...',
    all_statuses: 'Tous les statuts',
    no_results: 'Aucun restaurant correspondant.',
    country: 'Pays',
    currency: 'Devise',
    whatsapp: 'WhatsApp',
    not_registered: 'Non renseigné',
    contact_restaurant: 'Contact Restaurant',
    save: 'Enregistrer',
    check_payment_proof: 'Check Payment Proof',
    no_payment_proof: 'Aucune preuve de paiement enregistrée pour ce restaurant.',
    back_from_proof: 'Retour',
    close: 'Fermer',
    subscription_status: 'Statut abonnement',
    whatsapp_phone: 'Numéro WhatsApp',
    expires_at: "Date d'expiration",
    activate_restaurant: 'Actif (is_active)',
    saved_ok: 'Statut enregistré pour',
    no_valid_phone: "n'a pas de numéro WhatsApp valide.",
    proof_alt: 'Preuve de paiement de',
  },
  es: {
    title: 'Suscripciones y Facturación — AIOR Billing',
    checking_auth: 'Verificando permisos del propietario...',
    loading_restaurants: 'Cargando restaurantes...',
    refresh: 'Actualizar',
    logout: 'Salir',
    total_restaurants: 'Total Restaurantes',
    paid_label: 'Pagado',
    unpaid_label: 'Pendiente',
    suspended_label: 'Suspendido',
    search_placeholder: 'Buscar por nombre, WhatsApp o código de país...',
    all_statuses: 'Todos los estados',
    no_results: 'No hay restaurantes que coincidan.',
    country: 'País',
    currency: 'Moneda',
    whatsapp: 'WhatsApp',
    not_registered: 'No registrado',
    contact_restaurant: 'Contact Restaurant',
    save: 'Guardar',
    check_payment_proof: 'Check Payment Proof',
    no_payment_proof: 'No hay comprobante de pago registrado para este restaurante.',
    back_from_proof: 'Volver',
    close: 'Cerrar',
    subscription_status: 'Estado de suscripción',
    whatsapp_phone: 'Teléfono WhatsApp',
    expires_at: 'Vencimiento',
    activate_restaurant: 'Activo (is_active)',
    saved_ok: 'Estado guardado para',
    no_valid_phone: 'no tiene un número de WhatsApp válido.',
    proof_alt: 'Comprobante de pago de',
  },
  ru: {
    title: 'Подписки и биллинг — AIOR Billing',
    checking_auth: 'Проверка прав владельца платформы...',
    loading_restaurants: 'Загрузка ресторанов...',
    refresh: 'Обновить',
    logout: 'Выйти',
    total_restaurants: 'Всего ресторанов',
    paid_label: 'Оплачено',
    unpaid_label: 'Не оплачено',
    suspended_label: 'Приостановлено',
    search_placeholder: 'Поиск по названию, WhatsApp или стране...',
    all_statuses: 'Все статусы',
    no_results: 'Рестораны не найдены.',
    country: 'Страна',
    currency: 'Валюта',
    whatsapp: 'WhatsApp',
    not_registered: 'Не указан',
    contact_restaurant: 'Contact Restaurant',
    save: 'Сохранить',
    check_payment_proof: 'Check Payment Proof',
    no_payment_proof: 'Чек об оплате для этого ресторана не загружен.',
    back_from_proof: 'Назад',
    close: 'Закрыть',
    subscription_status: 'Статус подписки',
    whatsapp_phone: 'Телефон WhatsApp',
    expires_at: 'Дата окончания',
    activate_restaurant: 'Активен (is_active)',
    saved_ok: 'Статус сохранён для',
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

function normalizeLanguage(value: string | null | undefined): Language {
  const clean = (value ?? '').trim().toLowerCase() as Language;
  return SUPPORTED_LANGS.has(clean) ? clean : 'en';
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

const OWNER_EMAILS = new Set(
  (process.env.NEXT_PUBLIC_AIOR_OWNER_EMAIL ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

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
  const [proofViewerRow, setProofViewerRow] =
    useState<RestaurantBillingRow | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SubscriptionStatus>(
    'all'
  );

  const hydrateDrafts = useCallback((rows: RestaurantBillingRow[]) => {
    const next: Record<string, BillingDraftState> = {};
    for (const r of rows) {
      next[r.id] = {
        subscription_status: r.subscription_status,
        is_active: r.is_active,
        subscription_expires_at: toDateInputValue(r.subscription_expires_at),
        whatsapp_phone: r.whatsapp_phone ?? '',
      };
    }
    setDrafts(next);
  }, []);

  const loadRestaurants = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setLoading(true);
    setFeedback(null);

    try {
      const { data, error } = await supabase
        .from('restaurants')
        .select(
          'id, owner_id, slug, name, logo_url, country_code, currency_code, is_active, whatsapp_phone, preferred_language, subscription_status, subscription_expires_at, grace_period_started_at, last_paid_at, delivery_platform_url, payment_proof_url'
        )
        .order('created_at', { ascending: false });

      if (error) {
        setFeedback({ type: 'error', text: error.message });
        return;
      }

      const rows = (data ?? []) as RestaurantBillingRow[];
      setRestaurants(rows);
      hydrateDrafts(rows);
    } finally {
      setLoading(false);
    }
  }, [hydrateDrafts]);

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

  const handleSave = async (row: RestaurantBillingRow) => {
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

      const payload: Record<string, unknown> = {
        subscription_status: draft.subscription_status,
        is_active: draft.is_active,
        whatsapp_phone: draft.whatsapp_phone.trim() || null,
        subscription_expires_at: expiresIso,
      };

      if (
        draft.subscription_status === 'paid' &&
        row.subscription_status !== 'paid'
      ) {
        payload.last_paid_at = new Date().toISOString();
      }

      const { error } = await supabase
        .from('restaurants')
        .update(payload)
        .eq('id', row.id);

      if (error) {
        setFeedback({ type: 'error', text: error.message });
        return;
      }

      setRestaurants((prev) =>
        prev.map((item) =>
          item.id === row.id
            ? {
                ...item,
                subscription_status: draft.subscription_status,
                is_active: draft.is_active,
                whatsapp_phone: draft.whatsapp_phone.trim() || null,
                subscription_expires_at: expiresIso,
                last_paid_at:
                  draft.subscription_status === 'paid' &&
                  row.subscription_status !== 'paid'
                    ? (payload.last_paid_at as string)
                    : item.last_paid_at,
              }
            : item
        )
      );

      setFeedback({
        type: 'success',
        text: `${t.saved_ok} "${row.name}".`,
      });
    } finally {
      setSavingId(null);
    }
  };

  const handleContactRestaurant = (row: RestaurantBillingRow) => {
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

    const status = draft?.subscription_status ?? row.subscription_status;
    const message = buildReminderMessageByLang(
      row.name,
      status,
      row.preferred_language
    );
    const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  const handleLogout = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut();
    }
    router.replace('/');
  };

  const filteredRestaurants = useMemo(() => {
    const q = search.trim().toLowerCase();
    return restaurants.filter((r) => {
      const status = drafts[r.id]?.subscription_status ?? r.subscription_status;
      if (statusFilter !== 'all' && status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.whatsapp_phone ?? '').toLowerCase().includes(q) ||
        r.country_code.toLowerCase().includes(q)
      );
    });
  }, [restaurants, drafts, search, statusFilter]);

  const counts = useMemo(() => {
    let paid = 0;
    let unpaid = 0;
    let suspended = 0;
    for (const r of restaurants) {
      const st = drafts[r.id]?.subscription_status ?? r.subscription_status;
      if (st === 'paid') paid++;
      else if (st === 'unpaid') unpaid++;
      else if (st === 'suspended') suspended++;
    }
    return { total: restaurants.length, paid, unpaid, suspended };
  }, [restaurants, drafts]);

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
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-dvh bg-slate-950 text-slate-100">
      {/* Top Bar */}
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
              onClick={loadRestaurants}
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

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-5 sm:py-6 space-y-5">
        {/* Stats */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4">
            <div className="text-xs text-slate-400">{t.total_restaurants}</div>
            <div className="text-2xl font-black mt-1 tabular-nums">
              {counts.total}
            </div>
          </div>
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-4">
            <div className="text-xs text-emerald-300">{t.paid_label}</div>
            <div className="text-2xl font-black text-emerald-400 mt-1 tabular-nums">
              {counts.paid}
            </div>
          </div>
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 p-4">
            <div className="text-xs text-amber-300">{t.unpaid_label}</div>
            <div className="text-2xl font-black text-amber-400 mt-1 tabular-nums">
              {counts.unpaid}
            </div>
          </div>
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-4">
            <div className="text-xs text-rose-300">{t.suspended_label}</div>
            <div className="text-2xl font-black text-rose-400 mt-1 tabular-nums">
              {counts.suspended}
            </div>
          </div>
        </div>

        {/* Search & Filter */}
        <div className="flex flex-col sm:flex-row gap-3">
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
            onChange={(e) =>
              setStatusFilter(e.target.value as 'all' | SubscriptionStatus)
            }
            className="rounded-xl bg-slate-900 border border-slate-800 px-4 py-2.5 text-sm font-bold focus:outline-none focus:border-indigo-500 shrink-0"
          >
            <option value="all">{t.all_statuses}</option>
            <option value="paid">{t.paid_label}</option>
            <option value="unpaid">{t.unpaid_label}</option>
            <option value="suspended">{t.suspended_label}</option>
          </select>
        </div>

        {/* Feedback */}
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

        {/* Restaurants List */}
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
          <div className="space-y-4">
            {filteredRestaurants.map((row) => {
              const draft = drafts[row.id];
              if (!draft) return null;

              const badge =
                draft.subscription_status === 'paid'
                  ? {
                      text: t.paid_label,
                      cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
                      Icon: CheckCircle2,
                    }
                  : draft.subscription_status === 'unpaid'
                  ? {
                      text: t.unpaid_label,
                      cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
                      Icon: AlertTriangle,
                    }
                  : {
                      text: t.suspended_label,
                      cls: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
                      Icon: Ban,
                    };

              const BadgeIcon = badge.Icon;

              return (
                <article
                  key={row.id}
                  className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 sm:p-5 space-y-4"
                >
                  {/* Top Row */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      {row.logo_url ? (
                        <img
                          src={row.logo_url}
                          alt={row.name}
                          className="w-12 h-12 rounded-xl object-cover border border-slate-700 shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                          <Building2 className="w-6 h-6 text-slate-400" />
                        </div>
                      )}

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className="text-base font-black truncate">
                            {row.name}
                          </h2>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full border ${badge.cls}`}
                          >
                            <BadgeIcon className="w-3.5 h-3.5" />
                            {badge.text}
                          </span>
                          <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-800 text-slate-300">
                            {normalizeLanguage(row.preferred_language)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5 truncate">
                          {t.country}: {row.country_code} · {t.currency}:{' '}
                          {row.currency_code} · {t.whatsapp}:{' '}
                          {draft.whatsapp_phone || t.not_registered}
                        </p>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 lg:flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setProofViewerRow(row)}
                        className="px-3.5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
                      >
                        <ImageIcon className="w-4 h-4 text-indigo-400 shrink-0" />
                        <span>{t.check_payment_proof}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleContactRestaurant(row)}
                        className="px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
                      >
                        <MessageSquareWarning className="w-4 h-4 shrink-0" />
                        <span>{t.contact_restaurant}</span>
                      </button>

                      <button
                        type="button"
                        disabled={savingId === row.id}
                        onClick={() => handleSave(row)}
                        className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
                      >
                        {savingId === row.id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Save className="w-4 h-4 shrink-0" />
                        )}
                        <span>{t.save}</span>
                      </button>
                    </div>
                  </div>

                  {/* Controls Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-800">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        {t.subscription_status}
                      </label>
                      <select
                        value={draft.subscription_status}
                        onChange={(e) =>
                          updateDraft(row.id, {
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
                        {t.whatsapp_phone}
                      </label>
                      <input
                        type="tel"
                        value={draft.whatsapp_phone}
                        onChange={(e) =>
                          updateDraft(row.id, {
                            whatsapp_phone: e.target.value,
                          })
                        }
                        placeholder="+212600000000"
                        className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-400 mb-1">
                        {t.expires_at}
                      </label>
                      <input
                        type="date"
                        value={draft.subscription_expires_at}
                        onChange={(e) =>
                          updateDraft(row.id, {
                            subscription_expires_at: e.target.value,
                          })
                        }
                        className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                      />
                    </div>

                    <div className="flex items-end">
                      <label className="w-full flex items-center justify-between rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs font-bold cursor-pointer">
                        <span>{t.activate_restaurant}</span>
                        <input
                          type="checkbox"
                          checked={draft.is_active}
                          onChange={(e) =>
                            updateDraft(row.id, { is_active: e.target.checked })
                          }
                          className="accent-indigo-500 w-4 h-4"
                        />
                      </label>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {/* Payment Proof Modal */}
      {proofViewerRow && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setProofViewerRow(null)}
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
                onClick={() => setProofViewerRow(null)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {proofViewerRow.payment_proof_url?.trim() ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-2 flex items-center justify-center">
                <img
                  src={proofViewerRow.payment_proof_url.trim()}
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
                onClick={() => setProofViewerRow(null)}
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