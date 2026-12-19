'use client';

import {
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
  Users,
  Wallet,
  CreditCard,
  HelpCircle,
  Plug,
  Warehouse,
  Award,
  Megaphone,
  UtensilsCrossed,
  Percent,
  ClipboardList,
  MonitorSmartphone,
  ShoppingBag,
  BookOpen,
  BarChart3,
  CalendarCheck,
  Star,
  Settings,
  UserCog,
  Truck,
  Trash2,
  ChefHat,
  LogOut,
  User,
  Menu,
  X,
  Moon,
  Sun,
  Globe,
  ChevronDown,
  Check,
  Copy,
  PanelLeftClose,
  PanelLeftOpen,
  Loader2,
  Mail,
  Phone,
  Building2,
  AlertTriangle,
  Lock,
  MessageCircle,
  CheckCircle2,
  Calendar,
} from 'lucide-react';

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
   AIOR TEAM CONTACT & SUBSCRIPTION HELPERS
   ============================================================ */
const AIOR_TEAM_PROFILE_ID = '2d23d212-3f06-4a6a-828e-dcd7a1f56948';

interface AiorTeamContact {
  id: string;
  full_name: string;
  email: string;
  whatsapp: string;
}

const FALLBACK_AIOR_TEAM: AiorTeamContact = {
  id: AIOR_TEAM_PROFILE_ID,
  full_name: 'AIOR Team',
  email: process.env.NEXT_PUBLIC_OWNER_EMAIL?.trim() || 'owner@aior-system.com',
  whatsapp: process.env.NEXT_PUBLIC_OWNER_WHATSAPP?.trim() || '212600000000',
};

function normalizeWhatsappDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

const GRACE_PERIOD_DAYS = 15;
type SubscriptionStatus = 'paid' | 'unpaid' | 'suspended';

interface SubscriptionState {
  status: SubscriptionStatus;
  isActive: boolean;
  daysRemaining: number | null;
  isLocked: boolean;
  nextBillingDate: string | null;
}

function formatNextBillingDate(
  expiresAt?: string | null,
  lastPaidAt?: string | null,
  locale = 'en'
): string | null {
  let targetMs: number | null = null;

  if (expiresAt) {
    const parsed = Date.parse(expiresAt);
    if (!Number.isNaN(parsed)) targetMs = parsed;
  } else if (lastPaidAt) {
    const parsed = Date.parse(lastPaidAt);
    if (!Number.isNaN(parsed)) {
      targetMs = parsed + 30 * 24 * 60 * 60 * 1000;
    }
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

function evaluateSubscription(params: {
  subscriptionStatus?: string | null;
  gracePeriodStartedAt?: string | null;
  subscriptionExpiresAt?: string | null;
  lastPaidAt?: string | null;
  isActive?: boolean | null;
  locale?: string;
}): SubscriptionState {
  const status: SubscriptionStatus =
    params.subscriptionStatus === 'unpaid' ||
    params.subscriptionStatus === 'suspended'
      ? params.subscriptionStatus
      : 'paid';

  const isActive = params.isActive !== false;
  const nextBillingDate = formatNextBillingDate(
    params.subscriptionExpiresAt,
    params.lastPaidAt,
    params.locale
  );

  const msPerDay = 24 * 60 * 60 * 1000;
  const expiresMs = params.subscriptionExpiresAt
    ? Date.parse(params.subscriptionExpiresAt)
    : NaN;
  const hasValidExpiry = !Number.isNaN(expiresMs);

  const expiryDaysRemaining = hasValidExpiry
    ? Math.max(0, Math.ceil((expiresMs - Date.now()) / msPerDay))
    : null;

  if (status === 'suspended' || !isActive) {
    return {
      status,
      isActive,
      daysRemaining: expiryDaysRemaining ?? 0,
      isLocked: true,
      nextBillingDate,
    };
  }

  if (status === 'unpaid') {
    if (hasValidExpiry) {
      const remaining = expiryDaysRemaining ?? 0;
      return {
        status,
        isActive,
        daysRemaining: remaining,
        isLocked: remaining <= 0,
        nextBillingDate,
      };
    }

    const startMs = params.gracePeriodStartedAt
      ? Date.parse(params.gracePeriodStartedAt)
      : NaN;
    if (Number.isNaN(startMs)) {
      return {
        status,
        isActive,
        daysRemaining: 0,
        isLocked: true,
        nextBillingDate,
      };
    }

    const deadlineMs = startMs + GRACE_PERIOD_DAYS * msPerDay;
    const daysRemaining = Math.max(
      0,
      Math.ceil((deadlineMs - Date.now()) / msPerDay)
    );

    return {
      status,
      isActive,
      daysRemaining,
      isLocked: daysRemaining <= 0,
      nextBillingDate,
    };
  }

  return {
    status: 'paid',
    isActive,
    daysRemaining: expiryDaysRemaining,
    isLocked: false,
    nextBillingDate,
  };
}

/* ============================================================
   SIDEBAR MODULES (MATCHING app/admin/[ID] FOLDERS)
   ============================================================ */
interface AdminModuleItem {
  slug: string;
  labelEn: string;
  labelAr: string;
  labelFr: string;
  labelEs: string;
  labelRu: string;
  icon: ComponentType<{ className?: string }>;
}

const ADMIN_MODULES: AdminModuleItem[] = [
  { slug: 'customers', labelEn: 'Customers', labelAr: 'العملاء', labelFr: 'Clients', labelEs: 'Clientes', labelRu: 'Клиенты', icon: Users },
  { slug: 'finances', labelEn: 'Finances', labelAr: 'المالية', labelFr: 'Finances', labelEs: 'Finanzas', labelRu: 'Финансы', icon: Wallet },
  { slug: 'payment', labelEn: 'Payment', labelAr: 'الدفع', labelFr: 'Paiement', labelEs: 'Pago', labelRu: 'Оплата', icon: CreditCard },
  { slug: 'help', labelEn: 'Help', labelAr: 'المساعدة', labelFr: 'Aide', labelEs: 'Ayuda', labelRu: 'Помощь', icon: HelpCircle },
  { slug: 'integrations', labelEn: 'Integrations', labelAr: 'التكاملات', labelFr: 'Intégrations', labelEs: 'Integraciones', labelRu: 'Интеграции', icon: Plug },
  { slug: 'inventory', labelEn: 'Inventory', labelAr: 'المخزون', labelFr: 'Inventaire', labelEs: 'Inventario', labelRu: 'Склад', icon: Warehouse },
  { slug: 'loyalty', labelEn: 'Loyalty', labelAr: 'الولاء', labelFr: 'Fidélité', labelEs: 'Lealtad', labelRu: 'Лояльность', icon: Award },
  { slug: 'marketing', labelEn: 'Marketing', labelAr: 'التسويق', labelFr: 'Marketing', labelEs: 'Marketing', labelRu: 'Маркетинг', icon: Megaphone },
  { slug: 'menu', labelEn: 'Menu', labelAr: 'المنيو', labelFr: 'Menu', labelEs: 'Menú', labelRu: 'Меню', icon: UtensilsCrossed },
  { slug: 'offers', labelEn: 'Offers', labelAr: 'العروض', labelFr: 'Offres', labelEs: 'Ofertas', labelRu: 'Предложения', icon: Percent },
  { slug: 'orders', labelEn: 'Orders', labelAr: 'الطلبات', labelFr: 'Commandes', labelEs: 'Pedidos', labelRu: 'Заказы', icon: ClipboardList },
  { slug: 'pos', labelEn: 'POS', labelAr: 'نقاط البيع', labelFr: 'POS', labelEs: 'POS', labelRu: 'POS', icon: MonitorSmartphone },
  { slug: 'purchases', labelEn: 'Purchases', labelAr: 'المشتريات', labelFr: 'Achats', labelEs: 'Compras', labelRu: 'Закупки', icon: ShoppingBag },
  { slug: 'recipes', labelEn: 'Recipes', labelAr: 'الوصفات', labelFr: 'Recettes', labelEs: 'Recetas', labelRu: 'Рецепты', icon: BookOpen },
  { slug: 'reports', labelEn: 'Reports', labelAr: 'التقارير', labelFr: 'Rapports', labelEs: 'Reportes', labelRu: 'Отчёты', icon: BarChart3 },
  { slug: 'reservations', labelEn: 'Reservations', labelAr: 'الحجوزات', labelFr: 'Réservations', labelEs: 'Reservas', labelRu: 'Бронирования', icon: CalendarCheck },
  { slug: 'reviews', labelEn: 'Reviews', labelAr: 'التقييمات', labelFr: 'Avis', labelEs: 'Reseñas', labelRu: 'Отзывы', icon: Star },
  { slug: 'settings', labelEn: 'Settings', labelAr: 'الإعدادات', labelFr: 'Paramètres', labelEs: 'Ajustes', labelRu: 'Настройки', icon: Settings },
  { slug: 'staff', labelEn: 'Staff', labelAr: 'الموظفون', labelFr: 'Personnel', labelEs: 'Personal', labelRu: 'Персонал', icon: UserCog },
  { slug: 'suppliers', labelEn: 'Suppliers', labelAr: 'الموردون', labelFr: 'Fournisseurs', labelEs: 'Proveedores', labelRu: 'Поставщики', icon: Truck },
  { slug: 'waste', labelEn: 'Waste', labelAr: 'الهدر', labelFr: 'Pertes', labelEs: 'Mermas', labelRu: 'Списания', icon: Trash2 },
];

/* ============================================================
   LANGUAGES & UI TEXTS
   ============================================================ */
type Language = 'en' | 'fr' | 'ru' | 'ar' | 'es';

const SUPPORTED_LANGS = new Set<Language>(['en', 'fr', 'ru', 'ar', 'es']);

function normalizeLanguage(raw: string | null | undefined): Language | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().slice(0, 2) as Language;
  return SUPPORTED_LANGS.has(cleaned) ? cleaned : null;
}

const LANGS: { code: Language; label: string; short: string; flag: string }[] = [
  { code: 'en', label: 'English', short: 'EN', flag: '🇺🇸' },
  { code: 'fr', label: 'Français', short: 'FR', flag: '🇫🇷' },
  { code: 'ru', label: 'Русский', short: 'RU', flag: '🇷🇺' },
  { code: 'ar', label: 'العربية', short: 'AR', flag: '🇸🇦' },
  { code: 'es', label: 'Español', short: 'ES', flag: '🇪🇸' },
];

const UI_TEXT: Record<
  Language,
  {
    modules: string;
    restaurantDefault: string;
    profile: string;
    logout: string;
    loggingOut: string;
    menu: string;
    close: string;
    collapseSidebar: string;
    expandSidebar: string;
    toggleThemeLabel: string;
    profileModalTitle: string;
    profileModalDesc: string;
    fullName: string;
    email: string;
    phone: string;
    restaurantName: string;
    saveProfile: string;
    saving: string;
    savedOk: string;
    notProvided: string;
    paidBadge: string;
    nextBillingLabel: string;
    warningTitle: string;
    warningBody: string;
    lockedTitle: string;
    lockedBody: string;
    remainingLabel: string;
    daysUnit: string;
    copyEmail: string;
    copiedEmail: string;
    teamContactTitle: string;
    teamDefaultName: string;
    teamEmailLabel: string;
    teamWhatsappLabel: string;
    paymentButton: string;
  }
> = {
  en: {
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
    saveProfile: 'Save changes',
    saving: 'Saving...',
    savedOk: 'Profile updated successfully.',
    notProvided: 'Not provided',
    paidBadge: 'Paid',
    nextBillingLabel: 'Next:',
    warningTitle: 'Notice: Subscription unpaid!',
    warningBody:
      'You have {days} day(s) left before your platform and customer menu are locked.',
    lockedTitle: 'Notice: Subscription unpaid!',
    lockedBody:
      'Your subscription is unpaid and modules access is disabled. Contact AIOR Team or proceed to payment.',
    remainingLabel: 'Time remaining',
    daysUnit: 'day(s)',
    copyEmail: 'Copy email',
    copiedEmail: 'Copied',
    teamContactTitle: 'AIOR Team Contact',
    teamDefaultName: 'AIOR Team',
    teamEmailLabel: 'Email',
    teamWhatsappLabel: 'WhatsApp',
    paymentButton: 'Go to Payment',
  },
  ar: {
    modules: 'الوحدات',
    restaurantDefault: 'المطعم',
    profile: 'الملف الشخصي',
    logout: 'تسجيل الخروج',
    loggingOut: 'جاري الخروج...',
    menu: 'القائمة',
    close: 'إغلاق',
    collapseSidebar: 'طي القائمة الجانبية',
    expandSidebar: 'توسيع القائمة الجانبية',
    toggleThemeLabel: 'تبديل المظهر',
    profileModalTitle: 'الملف الشخصي وبيانات المطعم',
    profileModalDesc: 'إدارة بيانات حسابك والمطعم.',
    fullName: 'الاسم الكامل',
    email: 'البريد الإلكتروني',
    phone: 'رقم الهاتف',
    restaurantName: 'اسم المطعم',
    saveProfile: 'حفظ التغييرات',
    saving: 'جاري الحفظ...',
    savedOk: 'تم تحديث الملف الشخصي بنجاح.',
    notProvided: 'غير محدد',
    paidBadge: 'مدفوع',
    nextBillingLabel: 'الاشتراك القادم:',
    warningTitle: 'تنبيه: الاشتراك غير مؤدى!',
    warningBody:
      'باقي لك {days} يوم قبل إغلاق حسابك وحجب المطعم عن الزبناء.',
    lockedTitle: 'تنبيه: الاشتراك غير مؤدى!',
    lockedBody:
      'تم إخفاء الوحدات ومنع الدخول إلى أي قسم باستثناء تسجيل الخروج. تواصل مع فريق AIOR أو انتقل لصفحة الدفع.',
    remainingLabel: 'الوقت المتبقي',
    daysUnit: 'يوم',
    copyEmail: 'نسخ البريد',
    copiedEmail: 'تم النسخ',
    teamContactTitle: 'التواصل مع فريق AIOR',
    teamDefaultName: 'فريق AIOR',
    teamEmailLabel: 'البريد الإلكتروني',
    teamWhatsappLabel: 'واتساب',
    paymentButton: 'الانتقال إلى الدفع',
  },
  fr: {
    modules: 'Modules',
    restaurantDefault: 'Restaurant',
    profile: 'Profil',
    logout: 'Déconnexion',
    loggingOut: 'Déconnexion...',
    menu: 'Menu',
    close: 'Fermer',
    collapseSidebar: 'Réduire le menu',
    expandSidebar: 'Étendre le menu',
    toggleThemeLabel: 'Changer le thème',
    profileModalTitle: 'Profil & Établissement',
    profileModalDesc: 'Gérez les informations de votre compte et restaurant.',
    fullName: 'Nom complet',
    email: 'Adresse email',
    phone: 'Téléphone',
    restaurantName: 'Nom du restaurant',
    saveProfile: 'Enregistrer',
    saving: 'Enregistrement...',
    savedOk: 'Profil mis à jour avec succès.',
    notProvided: 'Non renseigné',
    paidBadge: 'Payé',
    nextBillingLabel: 'Prochain :',
    warningTitle: 'Avis : abonnement impayé !',
    warningBody:
      'Il vous reste {days} jour(s) avant le verrouillage de la plateforme et du menu client.',
    lockedTitle: 'Avis : abonnement impayé !',
    lockedBody:
      'Les modules sont masqués et tout accès est bloqué sauf la déconnexion. Contactez l’équipe AIOR ou réglez le paiement.',
    remainingLabel: 'Temps restant',
    daysUnit: 'jour(s)',
    copyEmail: 'Copier',
    copiedEmail: 'Copié',
    teamContactTitle: 'Contact équipe AIOR',
    teamDefaultName: 'Équipe AIOR',
    teamEmailLabel: 'Email',
    teamWhatsappLabel: 'WhatsApp',
    paymentButton: 'Aller au paiement',
  },
  es: {
    modules: 'Módulos',
    restaurantDefault: 'Restaurante',
    profile: 'Perfil',
    logout: 'Cerrar sesión',
    loggingOut: 'Cerrando sesión...',
    menu: 'Menú',
    close: 'Cerrar',
    collapseSidebar: 'Contraer barra',
    expandSidebar: 'Expandir barra',
    toggleThemeLabel: 'Cambiar tema',
    profileModalTitle: 'Perfil y Local',
    profileModalDesc: 'Administra los datos de tu cuenta y restaurante.',
    fullName: 'Nombre completo',
    email: 'Correo electrónico',
    phone: 'Teléfono',
    restaurantName: 'Nombre del restaurante',
    saveProfile: 'Guardar cambios',
    saving: 'Guardando...',
    savedOk: 'Perfil actualizado correctamente.',
    notProvided: 'No especificado',
    paidBadge: 'Pagado',
    nextBillingLabel: 'Próximo:',
    warningTitle: 'Aviso: ¡suscripción pendiente!',
    warningBody:
      'Te quedan {days} día(s) antes de bloquear la plataforma y el menú para clientes.',
    lockedTitle: 'Aviso: ¡suscripción pendiente!',
    lockedBody:
      'Los módulos están ocultos y el acceso está bloqueado salvo cerrar sesión. Contacta al equipo AIOR o ve a pago.',
    remainingLabel: 'Tiempo restante',
    daysUnit: 'día(s)',
    copyEmail: 'Copiar',
    copiedEmail: 'Copiado',
    teamContactTitle: 'Contacto equipo AIOR',
    teamDefaultName: 'Equipo AIOR',
    teamEmailLabel: 'Correo',
    teamWhatsappLabel: 'WhatsApp',
    paymentButton: 'Ir a pago',
  },
  ru: {
    modules: 'Модули',
    restaurantDefault: 'Ресторан',
    profile: 'Профиль',
    logout: 'Выйти',
    loggingOut: 'Выход...',
    menu: 'Меню',
    close: 'Закрыть',
    collapseSidebar: 'Свернуть панель',
    expandSidebar: 'Развернуть панель',
    toggleThemeLabel: 'Сменить тему',
    profileModalTitle: 'Профиль и заведение',
    profileModalDesc: 'Управление данными аккаунта и ресторана.',
    fullName: 'Полное имя',
    email: 'Эл. почта',
    phone: 'Телефон',
    restaurantName: 'Название ресторана',
    saveProfile: 'Сохранить',
    saving: 'Сохранение...',
    savedOk: 'Профиль успешно обновлён.',
    notProvided: 'Не указано',
    paidBadge: 'Оплачено',
    nextBillingLabel: 'След.:',
    warningTitle: 'Внимание: подписка не оплачена!',
    warningBody:
      'Осталось {days} дн. до блокировки платформы и меню для клиентов.',
    lockedTitle: 'Внимание: подписка не оплачена!',
    lockedBody:
      'Модули скрыты, доступ заблокирован (кроме выхода). Свяжитесь с командой AIOR или перейдите к оплате.',
    remainingLabel: 'Осталось времени',
    daysUnit: 'дн.',
    copyEmail: 'Копировать',
    copiedEmail: 'Скопировано',
    teamContactTitle: 'Контакт команды AIOR',
    teamDefaultName: 'Команда AIOR',
    teamEmailLabel: 'Email',
    teamWhatsappLabel: 'WhatsApp',
    paymentButton: 'Перейти к оплате',
  },
};

function getModuleLabel(item: AdminModuleItem, lang: Language): string {
  switch (lang) {
    case 'ar':
      return item.labelAr;
    case 'fr':
      return item.labelFr;
    case 'es':
      return item.labelEs;
    case 'ru':
      return item.labelRu;
    default:
      return item.labelEn;
  }
}

/* ============================================================
   THEME & LANGUAGE HOOKS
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

function LangSwitcher({
  lang,
  setLang,
  disabled = false,
}: {
  lang: Language;
  setLang: (l: Language) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-1 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--fg))] text-[11px] sm:text-xs font-bold rounded-xl px-2 sm:px-2.5 py-2 hover:border-[rgb(var(--line)/0.3)] transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
      >
        <Globe className="w-3.5 h-3.5 opacity-65 shrink-0" aria-hidden />
        <span>{LANGS.find((l) => l.code === lang)?.short}</span>
        <ChevronDown
          className={`w-3 h-3 opacity-65 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden
        />
      </button>

      {open && !disabled && (
        <div
          role="menu"
          className="absolute end-0 mt-2 w-44 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl p-1.5 shadow-2xl z-50"
        >
          {LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              role="menuitem"
              onClick={() => {
                setLang(l.code);
                setOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                lang === l.code
                  ? 'bg-indigo-500/15 text-indigo-500'
                  : 'text-[rgb(var(--muted))] hover:bg-[rgb(var(--panel-2))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <span className="text-sm shrink-0" aria-hidden>
                {l.flag}
              </span>
              <span className="truncate">{l.label}</span>
              {lang === l.code && (
                <Check className="w-3.5 h-3.5 ms-auto shrink-0" aria-hidden />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================
   PROFILE MODAL
   ============================================================ */
interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  restaurantId: string;
  restaurantName: string;
  setRestaurantName: (v: string) => void;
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
  restaurantId,
  restaurantName,
  setRestaurantName,
  userId,
  fullName,
  setFullName,
  email,
  phone,
  setPhone,
}: ProfileModalProps) {
  const txt = UI_TEXT[lang];
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setSavedBanner(false);
  }, [open]);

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
            preferred_language: lang,
          })
          .eq('id', userId);

        if (restaurantId) {
          await supabase
            .from('restaurants')
            .update({
              name: restaurantName.trim() || txt.restaurantDefault,
              preferred_language: lang,
            })
            .eq('id', restaurantId);
        }
      }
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
        aria-label={txt.profileModalTitle}
        onClick={(e) => e.stopPropagation()}
        className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 sm:p-6 relative shadow-2xl max-h-[85dvh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={txt.close}
          className="absolute top-4 end-4 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] bg-[rgb(var(--panel-2))] w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden />
        </button>

        <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center mb-4 shadow-lg shadow-indigo-600/30">
          <User className="w-5 h-5 text-white" aria-hidden />
        </div>

        <h3 className="text-base sm:text-lg font-black text-[rgb(var(--fg))] pe-8">
          {txt.profileModalTitle}
        </h3>
        <p className="text-xs text-[rgb(var(--muted))] mt-1 mb-5">
          {txt.profileModalDesc}
        </p>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {txt.restaurantName}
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

          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {txt.fullName}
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
              {txt.email}
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 opacity-55 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden
              />
              <input
                type="email"
                readOnly
                value={email || txt.notProvided}
                className="w-full bg-[rgb(var(--panel-2))/0.6] border border-[rgb(var(--line)/0.08)] rounded-xl py-2.5 ps-10 pe-3.5 text-sm text-[rgb(var(--muted))] cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {txt.phone}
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
              {txt.savedOk}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3 rounded-xl text-sm transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
            <span>{saving ? txt.saving : txt.saveProfile}</span>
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

  const [mounted, setMounted] = useState(false);
  const [lang, setLang] = useState<Language>('en');
  const langInitializedRef = useRef(false);
  const { theme, toggle: toggleTheme } = useTheme();
  const rtl = lang === 'ar';
  const txt = UI_TEXT[lang];

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState<string>('Restaurant');
  const [restaurantLogo, setRestaurantLogo] = useState<string | null>(null);
  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [aiorTeamContact, setAiorTeamContact] =
    useState<AiorTeamContact>(FALLBACK_AIOR_TEAM);

  const [subscription, setSubscription] = useState<SubscriptionState>({
    status: 'paid',
    isActive: true,
    daysRemaining: null,
    isLocked: false,
    nextBillingDate: null,
  });

  // Lock everything except Logout when subscription is unpaid or suspended
  const isBlocked = subscription.isLocked || subscription.status === 'unpaid';

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [mounted, lang, rtl]);

  useEffect(() => {
    let active = true;
    langInitializedRef.current = false;

    async function loadAdminContext() {
      const supabase = getSupabaseClient();
      if (!supabase) return;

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
        .select('full_name, mobile_number, preferred_language')
        .eq('id', user.id)
        .maybeSingle();

      if (!active) return;

      setFullName(
        profile?.full_name ||
          (typeof user.user_metadata?.full_name === 'string'
            ? user.user_metadata.full_name
            : '')
      );
      setPhone(
        profile?.mobile_number ||
          (typeof user.user_metadata?.mobile_number === 'string'
            ? user.user_metadata.mobile_number
            : '')
      );

      const profileLang = normalizeLanguage(profile?.preferred_language);

      const { data: teamProfile, error: teamError } = await supabase
        .from('profiles')
        .select('id, full_name, email, mobile_number')
        .eq('id', AIOR_TEAM_PROFILE_ID)
        .maybeSingle();

      if (active && !teamError && teamProfile) {
        setAiorTeamContact({
          id: String(teamProfile.id),
          full_name: String(teamProfile.full_name || '').trim() || 'AIOR Team',
          email:
            String(teamProfile.email || '').trim() ||
            FALLBACK_AIOR_TEAM.email,
          whatsapp:
            String(teamProfile.mobile_number || '').trim() ||
            FALLBACK_AIOR_TEAM.whatsapp,
        });
      }

      let resolvedLang: Language = profileLang ?? 'en';

      if (restaurantId) {
        const { data: resto } = await supabase
          .from('restaurants')
          .select(
            'name, logo_url, preferred_language, is_active, subscription_status, grace_period_started_at, subscription_expires_at, last_paid_at'
          )
          .eq('id', restaurantId)
          .maybeSingle();

        if (!active) return;

        if (resto?.name) {
          setRestaurantName(resto.name);
        }
        if (typeof resto?.logo_url === 'string' && resto.logo_url.trim()) {
          setRestaurantLogo(resto.logo_url.trim());
        }

        const restoLang = normalizeLanguage(resto?.preferred_language);
        resolvedLang = restoLang ?? profileLang ?? 'en';

        const evalSub = evaluateSubscription({
          subscriptionStatus: resto?.subscription_status,
          gracePeriodStartedAt: resto?.grace_period_started_at,
          subscriptionExpiresAt: resto?.subscription_expires_at,
          lastPaidAt: resto?.last_paid_at,
          isActive: resto?.is_active,
          locale: resolvedLang,
        });
        setSubscription(evalSub);

        if (evalSub.isLocked && resto?.is_active !== false) {
          await supabase
            .from('restaurants')
            .update({ is_active: false })
            .eq('id', restaurantId);
        }
      }

      if (active && !langInitializedRef.current) {
        langInitializedRef.current = true;
        setLang(resolvedLang);
      }
    }

    loadAdminContext();
    return () => {
      active = false;
    };
  }, [restaurantId, router]);

  const handleLanguageChange = useCallback(
    async (nextLang: Language) => {
      langInitializedRef.current = true;
      setLang(nextLang);

      const supabase = getSupabaseClient();
      if (!supabase) return;

      if (restaurantId) {
        await supabase
          .from('restaurants')
          .update({ preferred_language: nextLang })
          .eq('id', restaurantId);
      }
      if (userId) {
        await supabase
          .from('profiles')
          .update({ preferred_language: nextLang })
          .eq('id', userId);
      }
    },
    [restaurantId, userId]
  );

  const handleCopyEmail = useCallback(async () => {
    const target = aiorTeamContact.email.trim();
    if (!target) return;

    try {
      await navigator.clipboard.writeText(target);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      const el = document.createElement('textarea');
      el.value = target;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      try {
        document.execCommand('copy');
        setCopiedEmail(true);
        setTimeout(() => setCopiedEmail(false), 1800);
      } finally {
        document.body.removeChild(el);
      }
    }
  }, [aiorTeamContact.email]);

  const handleModuleNavigate = useCallback(
    (slug: string) => {
      if (isBlocked) return;
      setMobileDrawerOpen(false);
      if (!restaurantId) return;
      router.push(`/admin/${restaurantId}/${slug}`);
    },
    [restaurantId, router, isBlocked]
  );

  const handleLogout = async () => {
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
  };

  const moduleLinks = useMemo(
    () =>
      ADMIN_MODULES.map((m) => {
        const targetHref = `${adminBasePath}/${m.slug}`;
        return {
          ...m,
          href: targetHref,
          label: getModuleLabel(m, lang),
          active:
            pathname === targetHref || pathname.startsWith(`${targetHref}/`),
        };
      }),
    [adminBasePath, lang, pathname]
  );

  const renderSidebarNav = (compact = false) => (
    <nav
      aria-label={txt.modules}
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

  const teamWhatsappDigits = normalizeWhatsappDigits(aiorTeamContact.whatsapp);
  const teamWhatsappHref = teamWhatsappDigits
    ? `https://wa.me/${teamWhatsappDigits}`
    : null;

  return (
    <div
      dir={mounted && rtl ? 'rtl' : 'ltr'}
      suppressHydrationWarning
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip flex flex-col selection:bg-indigo-600 selection:text-white`}
    >
      {/* TOP BAR */}
      <header className="fixed top-0 inset-x-0 z-30 h-14 sm:h-16 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
        <div className="h-full px-2.5 sm:px-6 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {!isBlocked && (
              <>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen((o) => !o)}
                  aria-label={txt.menu}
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
                    desktopCollapsed ? txt.expandSidebar : txt.collapseSidebar
                  }
                  title={
                    desktopCollapsed ? txt.expandSidebar : txt.collapseSidebar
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

            {isBlocked ? (
              <div className="flex items-center gap-2.5 min-w-0 pointer-events-none select-none">
                <img
                  src="/images/aior-logo.png"
                  alt="AIOR Operation System"
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-contain bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-0.5 shrink-0"
                />
                <span className="text-xs sm:text-base font-black tracking-tight truncate">
                  AIOR Operation System
                </span>
              </div>
            ) : (
              <Link
                href={adminBasePath}
                className="flex items-center gap-2.5 min-w-0"
              >
                <img
                  src="/images/aior-logo.png"
                  alt="AIOR Operation System"
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-contain bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-0.5 shrink-0"
                />
                <span className="text-xs sm:text-base font-black tracking-tight truncate">
                  AIOR Operation System
                </span>
              </Link>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {subscription.status === 'paid' && !isBlocked && (
              <div className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-400 text-xs font-black">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span>{txt.paidBadge}</span>
                {subscription.nextBillingDate && (
                  <>
                    <span className="opacity-50">•</span>
                    <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden />
                    <span>
                      {txt.nextBillingLabel} {subscription.nextBillingDate}
                    </span>
                  </>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={isBlocked}
              onClick={toggleTheme}
              aria-label={txt.toggleThemeLabel}
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0 disabled:opacity-40 disabled:pointer-events-none"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden />
              ) : (
                <Moon className="w-4 h-4" aria-hidden />
              )}
            </button>
            <LangSwitcher
              lang={lang}
              setLang={handleLanguageChange}
              disabled={isBlocked}
            />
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
                  {txt.modules}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label={txt.close}
                  className="w-7 h-7 rounded-lg bg-[rgb(var(--panel-2))] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>
              </div>
              {renderSidebarNav(false)}
            </aside>
          </div>
        )}

        <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 space-y-4">
          {subscription.status === 'paid' && !isBlocked && subscription.nextBillingDate && (
            <div className="md:hidden rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 flex items-center gap-2 text-xs font-black text-emerald-400">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
              <span>
                {txt.paidBadge} • {txt.nextBillingLabel} {subscription.nextBillingDate}
              </span>
            </div>
          )}

          {isBlocked && (
            <div
              role="alert"
              className="max-w-xl mx-auto mt-6 sm:mt-10 rounded-3xl border border-rose-500/35 bg-[rgb(var(--panel))] p-6 sm:p-8 shadow-2xl space-y-5"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                  {subscription.isLocked ? (
                    <Lock className="w-6 h-6 text-rose-400" aria-hidden />
                  ) : (
                    <AlertTriangle className="w-6 h-6 text-amber-400" aria-hidden />
                  )}
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-lg sm:text-xl font-black text-rose-400">
                    {subscription.isLocked ? txt.lockedTitle : txt.warningTitle}
                  </h1>
                  <p className="text-xs sm:text-sm text-[rgb(var(--muted))] leading-relaxed">
                    {subscription.isLocked
                      ? txt.lockedBody
                      : txt.warningBody.replace(
                          '{days}',
                          String(subscription.daysRemaining ?? 0)
                        )}
                  </p>
                  {subscription.daysRemaining !== null && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-500/30 text-amber-300 text-xs font-bold tabular-nums">
                      <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden />
                      <span>
                        {txt.remainingLabel}: {subscription.daysRemaining} {txt.daysUnit}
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
                    {aiorTeamContact.full_name || txt.teamDefaultName}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
                    {aiorTeamContact.email && (
                      <div className="flex-1 flex items-center gap-1.5 min-w-0">
                        <a
                          href={`mailto:${aiorTeamContact.email}`}
                          className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 transition font-bold min-w-0"
                        >
                          <Mail
                            className="w-4 h-4 text-indigo-400 shrink-0"
                            aria-hidden
                          />
                          <span className="truncate">{aiorTeamContact.email}</span>
                        </a>
                        <button
                          type="button"
                          onClick={handleCopyEmail}
                          aria-label={copiedEmail ? txt.copiedEmail : txt.copyEmail}
                          title={copiedEmail ? txt.copiedEmail : txt.copyEmail}
                          className="px-2.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 text-[rgb(var(--fg))] transition cursor-pointer shrink-0 flex items-center gap-1"
                        >
                          {copiedEmail ? (
                            <Check className="w-4 h-4 text-emerald-400" aria-hidden />
                          ) : (
                            <Copy className="w-4 h-4 text-indigo-400" aria-hidden />
                          )}
                        </button>
                      </div>
                    )}

                    {teamWhatsappHref && (
                      <a
                        href={teamWhatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 flex items-center justify-center sm:justify-start gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 transition font-bold min-w-0"
                      >
                        <MessageCircle
                          className="w-4 h-4 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">
                          {txt.teamWhatsappLabel}: +{teamWhatsappDigits}
                        </span>
                      </a>
                    )}
                  </div>
                </div>
              </div>

              <Link
                href={paymentHref}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3.5 px-5 text-sm shadow-lg shadow-indigo-600/30 transition"
              >
                <CreditCard className="w-4 h-4 shrink-0" aria-hidden />
                <span>{txt.paymentButton}</span>
              </Link>
            </div>
          )}
        </main>
      </div>

      {/* BOTTOM BAR */}
      <footer className="fixed bottom-0 inset-x-0 z-30 h-14 sm:h-16 border-t border-[rgb(var(--line)/0.1)] bg-[rgb(var(--panel)/0.95)] backdrop-blur-xl">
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
              {restaurantName || txt.restaurantDefault}
            </span>
          </div>

          <div className="flex-1" aria-hidden="true" />

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              disabled={isBlocked}
              onClick={() => setProfileOpen(true)}
              aria-label={txt.profile}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--fg))] hover:border-indigo-500/40 transition cursor-pointer shrink-0 disabled:opacity-40 disabled:pointer-events-none"
            >
              <User
                className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                aria-hidden
              />
              <span className="hidden sm:inline">{txt.profile}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label={loggingOut ? txt.loggingOut : txt.logout}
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
                {loggingOut ? txt.loggingOut : txt.logout}
              </span>
            </button>
          </div>
        </div>
      </footer>

      <ProfileModal
        open={!isBlocked && profileOpen}
        onClose={() => setProfileOpen(false)}
        lang={lang}
        restaurantId={restaurantId}
        restaurantName={restaurantName}
        setRestaurantName={setRestaurantName}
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