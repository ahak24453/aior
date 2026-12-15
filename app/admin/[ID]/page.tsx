'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type ComponentType,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import {
  Users,
  Wallet,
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
  PanelLeftClose,
  PanelLeftOpen,
  Loader2,
  Mail,
  Phone,
  Building2,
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
  {
    slug: 'customers',
    labelEn: 'Customers',
    labelAr: 'العملاء',
    labelFr: 'Clients',
    labelEs: 'Clientes',
    labelRu: 'Клиенты',
    icon: Users,
  },
  {
    slug: 'finances',
    labelEn: 'Finances',
    labelAr: 'المالية',
    labelFr: 'Finances',
    labelEs: 'Finanzas',
    labelRu: 'Финансы',
    icon: Wallet,
  },
  {
    slug: 'help',
    labelEn: 'Help',
    labelAr: 'المساعدة',
    labelFr: 'Aide',
    labelEs: 'Ayuda',
    labelRu: 'Помощь',
    icon: HelpCircle,
  },
  {
    slug: 'integrations',
    labelEn: 'Integrations',
    labelAr: 'التكاملات',
    labelFr: 'Intégrations',
    labelEs: 'Integraciones',
    labelRu: 'Интеграции',
    icon: Plug,
  },
  {
    slug: 'inventory',
    labelEn: 'Inventory',
    labelAr: 'المخزون',
    labelFr: 'Inventaire',
    labelEs: 'Inventario',
    labelRu: 'Склад',
    icon: Warehouse,
  },
  {
    slug: 'loyalty',
    labelEn: 'Loyalty',
    labelAr: 'الولاء',
    labelFr: 'Fidélité',
    labelEs: 'Lealtad',
    labelRu: 'Лояльность',
    icon: Award,
  },
  {
    slug: 'marketing',
    labelEn: 'Marketing',
    labelAr: 'التسويق',
    labelFr: 'Marketing',
    labelEs: 'Marketing',
    labelRu: 'Маркетинг',
    icon: Megaphone,
  },
  {
    slug: 'menu',
    labelEn: 'Menu',
    labelAr: 'المنيو',
    labelFr: 'Menu',
    labelEs: 'Menú',
    labelRu: 'Меню',
    icon: UtensilsCrossed,
  },
  {
    slug: 'offers',
    labelEn: 'Offers',
    labelAr: 'العروض',
    labelFr: 'Offres',
    labelEs: 'Ofertas',
    labelRu: 'Предложения',
    icon: Percent,
  },
  {
    slug: 'orders',
    labelEn: 'Orders',
    labelAr: 'الطلبات',
    labelFr: 'Commandes',
    labelEs: 'Pedidos',
    labelRu: 'Заказы',
    icon: ClipboardList,
  },
  {
    slug: 'pos',
    labelEn: 'POS',
    labelAr: 'نقاط البيع',
    labelFr: 'POS',
    labelEs: 'POS',
    labelRu: 'POS',
    icon: MonitorSmartphone,
  },
  {
    slug: 'purchases',
    labelEn: 'Purchases',
    labelAr: 'المشتريات',
    labelFr: 'Achats',
    labelEs: 'Compras',
    labelRu: 'Закупки',
    icon: ShoppingBag,
  },
  {
    slug: 'recipes',
    labelEn: 'Recipes',
    labelAr: 'الوصفات',
    labelFr: 'Recettes',
    labelEs: 'Recetas',
    labelRu: 'Рецепты',
    icon: BookOpen,
  },
  {
    slug: 'reports',
    labelEn: 'Reports',
    labelAr: 'التقارير',
    labelFr: 'Rapports',
    labelEs: 'Reportes',
    labelRu: 'Отчёты',
    icon: BarChart3,
  },
  {
    slug: 'reservations',
    labelEn: 'Reservations',
    labelAr: 'الحجوزات',
    labelFr: 'Réservations',
    labelEs: 'Reservas',
    labelRu: 'Бронирования',
    icon: CalendarCheck,
  },
  {
    slug: 'reviews',
    labelEn: 'Reviews',
    labelAr: 'التقييمات',
    labelFr: 'Avis',
    labelEs: 'Reseñas',
    labelRu: 'Отзывы',
    icon: Star,
  },
  {
    slug: 'settings',
    labelEn: 'Settings',
    labelAr: 'الإعدادات',
    labelFr: 'Paramètres',
    labelEs: 'Ajustes',
    labelRu: 'Настройки',
    icon: Settings,
  },
  {
    slug: 'staff',
    labelEn: 'Staff',
    labelAr: 'الموظفون',
    labelFr: 'Personnel',
    labelEs: 'Personal',
    labelRu: 'Персонал',
    icon: UserCog,
  },
  {
    slug: 'suppliers',
    labelEn: 'Suppliers',
    labelAr: 'الموردون',
    labelFr: 'Fournisseurs',
    labelEs: 'Proveedores',
    labelRu: 'Поставщики',
    icon: Truck,
  },
  {
    slug: 'waste',
    labelEn: 'Waste',
    labelAr: 'الهدر',
    labelFr: 'Pertes',
    labelEs: 'Mermas',
    labelRu: 'Списания',
    icon: Trash2,
  },
];

/* ============================================================
   LANGUAGES & UI TEXTS
   ============================================================ */
type Language = 'en' | 'fr' | 'ru' | 'ar' | 'es';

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
}: {
  lang: Language;
  setLang: (l: Language) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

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
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-1 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--fg))] text-xs font-bold rounded-xl px-2.5 py-2 hover:border-[rgb(var(--line)/0.3)] transition cursor-pointer"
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
      {open && (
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

  const handleSave = async (e: React.FormEvent) => {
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
            .update({ name: restaurantName.trim() || txt.restaurantDefault })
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
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={txt.profileModalTitle}
        onClick={(e) => e.stopPropagation()}
        className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-6 relative shadow-2xl max-h-[88dvh] overflow-y-auto"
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

        <h3 className="text-lg font-black text-[rgb(var(--fg))]">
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

  const [lang, setLang] = useState<Language>('en');
  const { theme, toggle: toggleTheme } = useTheme();
  const rtl = lang === 'ar';
  const txt = UI_TEXT[lang];

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState<string>('Restaurant');
  const [restaurantLogo, setRestaurantLogo] = useState<string | null>(null);
  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [lang, rtl]);

  useEffect(() => {
    let active = true;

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

      const prefLang = profile?.preferred_language as Language | undefined;
      if (prefLang && UI_TEXT[prefLang]) {
        setLang(prefLang);
      }

      if (restaurantId) {
        const { data: resto } = await supabase
          .from('restaurants')
          .select('name, logo_url')
          .eq('id', restaurantId)
          .maybeSingle();

        if (!active) return;

        if (resto?.name) {
          setRestaurantName(resto.name);
        }
        if (typeof resto?.logo_url === 'string' && resto.logo_url.trim()) {
          setRestaurantLogo(resto.logo_url.trim());
        }
      }
    }

    loadAdminContext();
    return () => {
      active = false;
    };
  }, [restaurantId, router]);

  const handleModuleNavigate = useCallback(
    (slug: string) => {
      setMobileDrawerOpen(false);
      if (!restaurantId) return;
      router.push(`/admin/${restaurantId}/${slug}`);
    },
    [restaurantId, router]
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
        const portalHref = restaurantId
          ? `${adminBasePath}?module=${m.slug}`
          : adminBasePath;
        return {
          ...m,
          href: portalHref,
          label: getModuleLabel(m, lang),
          active:
            pathname === targetHref || pathname.startsWith(`${targetHref}/`),
        };
      }),
    [adminBasePath, restaurantId, lang, pathname]
  );

  const renderSidebarNav = (compact = false) => (
    <nav
      aria-label={txt.modules}
      className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1"
    >
      {!compact && (
        <div className="px-2.5 pb-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-[rgb(var(--muted))]">
          {txt.modules}
        </div>
      )}

      {moduleLinks.map((item) => {
        const Icon = item.icon;
        return (
          <Link
            key={item.slug}
            href={item.href}
            onClick={(e) => {
              e.preventDefault();
              handleModuleNavigate(item.slug);
            }}
            title={compact ? item.label : undefined}
            className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              item.active
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                : 'text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] hover:bg-[rgb(var(--panel-2))]'
            } ${compact ? 'justify-center px-2' : ''}`}
          >
            <Icon
              className={`w-4 h-4 shrink-0 transition-transform ${
                item.active ? 'text-white' : 'group-hover:scale-105'
              }`}
              aria-hidden
            />
            {!compact && <span className="truncate flex-1">{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip flex flex-col selection:bg-indigo-600 selection:text-white`}
    >
      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:244 245 248; --fg:10 12 20; --muted:92 100 112; --line:0 0 0; }
        .dark { --bg:5 6 10; --panel:11 13 20; --panel-2:15 17 25; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
      `}</style>

      {/* TOP BAR */}
      <header className="sticky top-0 z-30 h-16 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.88)] backdrop-blur-xl">
        <div className="h-full px-3 sm:px-6 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileDrawerOpen((o) => !o)}
              aria-label={txt.menu}
              aria-expanded={mobileDrawerOpen}
              className="lg:hidden w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center text-[rgb(var(--fg))] cursor-pointer shrink-0"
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
              title={desktopCollapsed ? txt.expandSidebar : txt.collapseSidebar}
              className="hidden lg:flex w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
            >
              {desktopCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" aria-hidden />
              ) : (
                <PanelLeftClose className="w-4 h-4" aria-hidden />
              )}
            </button>

            <Link
              href={adminBasePath}
              className="flex items-center gap-2.5 min-w-0"
            >
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shadow-md shadow-indigo-600/25 shrink-0">
                <ChefHat className="w-4 h-4 text-white" aria-hidden />
              </div>
              <span className="text-sm sm:text-base font-black tracking-tight truncate">
                All-In-One
                <span className="text-indigo-500"> Restaurant OS</span>
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-9 h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden />
              ) : (
                <Moon className="w-4 h-4" aria-hidden />
              )}
            </button>
            <LangSwitcher lang={lang} setLang={setLang} />
          </div>
        </div>
      </header>

      {/* MIDDLE WORKSPACE: DESKTOP SIDEBAR + EMPTY MAIN CONTENT */}
      <div className="flex-1 flex min-h-0 pb-16">
        {/* Desktop Sidebar */}
        <aside
          className={`hidden lg:flex flex-col border-e border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel)/0.55)] transition-all duration-200 shrink-0 ${
            desktopCollapsed ? 'w-[4.5rem]' : 'w-64'
          }`}
        >
          {renderSidebarNav(desktopCollapsed)}
        </aside>

        {/* Mobile Drawer Sidebar */}
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-40 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[82vw] h-full bg-[rgb(var(--panel))] border-e border-[rgb(var(--line)/0.12)] flex flex-col pb-16 shadow-2xl">
              <div className="h-14 px-4 border-b border-[rgb(var(--line)/0.08)] flex items-center justify-between">
                <span className="text-xs font-black uppercase tracking-wider text-indigo-500">
                  {txt.modules}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label={txt.close}
                  className="w-8 h-8 rounded-lg bg-[rgb(var(--panel-2))] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>
              </div>
              {renderSidebarNav(false)}
            </aside>
          </div>
        )}

        {/* Main Content Area: Intentionally empty for future charts & quick actions */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8" />
      </div>

      {/* BOTTOM BAR: LOGO + RESTAURANT NAME | EMPTY CENTER | PROFILE + LOGOUT */}
      <footer className="fixed bottom-0 inset-x-0 z-40 h-16 border-t border-[rgb(var(--line)/0.1)] bg-[rgb(var(--panel)/0.94)] backdrop-blur-xl">
        <div className="h-full px-3 sm:px-6 flex items-center justify-between gap-3">
          {/* Left / Start: Restaurant Logo + Name */}
          <div className="flex items-center gap-2.5 min-w-0">
            {restaurantLogo ? (
              <img
                src={restaurantLogo}
                alt={restaurantName}
                className="w-9 h-9 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white shadow-md shadow-indigo-600/25 shrink-0">
                <ChefHat className="w-4 h-4" aria-hidden />
              </div>
            )}
            <span className="text-xs sm:text-sm font-black truncate max-w-[130px] sm:max-w-[240px]">
              {restaurantName || txt.restaurantDefault}
            </span>
          </div>

          {/* Center: Intentionally empty for future additions */}
          <div className="flex-1" aria-hidden="true" />

          {/* Right / End: Profile + Logout */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--fg))] hover:border-indigo-500/40 transition cursor-pointer"
            >
              <User className="w-3.5 h-3.5 text-indigo-500 shrink-0" aria-hidden />
              <span className="hidden sm:inline">{txt.profile}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-rose-500/10 border border-rose-500/25 text-rose-500 hover:bg-rose-500/20 transition cursor-pointer disabled:opacity-60"
            >
              {loggingOut ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden />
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
        open={profileOpen}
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