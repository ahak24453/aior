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
} from 'lucide-react';
import {
  AdminLanguagePromptModal,
  DEFAULT_LANGUAGE,
  LanguageSwitcher,
  normalizeAppLanguage,
  useManagedLanguage,
  type AppLanguage,
  type SupabaseLikeClient,
} from '@/components/language';
import {
  evaluateSubscription,
  SubscriptionBadge,
  SubscriptionGate,
  type RestaurantSubscriptionInput,
} from '@/components/subscription';
import {
  buildHomeRedirectUrl,
  performFullSessionCleanupAndLogout,
  useIdleSessionGuard,
} from '@/hooks/useIdleSessionGuard';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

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
            preferred_language: selectedLang,
          })
          .eq('id', userId);

        if (restaurantId && UUID_REGEX.test(restaurantId)) {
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
            <LanguageSwitcher
              value={selectedLang}
              onChange={(v) => setSelectedLang(normalizeAppLanguage(v))}
              disabled={saving}
            />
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

export default function AdminRestaurantDashboardPage() {
  const params = useParams<{ id?: string | string[] }>();
  const router = useRouter();
  const pathname = usePathname();

  const restaurantId = useMemo(() => {
    const rawParam = Array.isArray(params?.id) ? params.id[0] : params?.id;
    if (rawParam && UUID_REGEX.test(rawParam.trim())) return rawParam.trim();

    const segments = (pathname || '').split('/').filter(Boolean);
    const adminIndex = segments.indexOf('admin');
    if (adminIndex !== -1 && segments[adminIndex + 1] && UUID_REGEX.test(segments[adminIndex + 1])) {
      return segments[adminIndex + 1];
    }
    return '';
  }, [params, pathname]);

  const adminBasePath = restaurantId ? `/admin/${restaurantId}` : '/admin';
  const paymentHref = restaurantId ? `/admin/${restaurantId}/payment` : '/admin';

  const supabase = useMemo(() => getSupabaseClient(), []);

  useIdleSessionGuard(supabase, restaurantId || undefined);

  const [mounted, setMounted] = useState(false);
  const [loadingSub, setLoadingSub] = useState(true);
  const { theme, toggle: toggleTheme } = useTheme();

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [graceModalOpen, setGraceModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [profileLang, setProfileLang] = useState<AppLanguage | null>(null);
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

  const resolvedInitialLang =
    restoRow?.preferred_language ?? profileLang ?? DEFAULT_LANGUAGE;

  const langState = useManagedLanguage({
    supabase: supabase as SupabaseLikeClient | null,
    target: { scope: 'restaurant', recordId: restaurantId || null },
    initialDbLanguage: resolvedInitialLang,
    askAdminOnOpen: Boolean(restaurantId),
    syncDocument: true,
    syncGoogleTranslateCookie: true,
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
          router.replace(buildHomeRedirectUrl('unauthenticated'));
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
        if (profile?.preferred_language) {
          setProfileLang(normalizeAppLanguage(profile.preferred_language));
        }

        if (!restaurantId) {
          router.replace(buildHomeRedirectUrl('missing_restaurant'));
          return;
        }

        const { data: resto } = await supabase
          .from('restaurants')
          .select(
            'id, owner_id, slug, name, logo_url, currency_code, country_code, timezone, whatsapp_phone, preferred_language, is_active, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url, plan_total_price'
          )
          .eq('id', restaurantId)
          .eq('owner_id', user.id)
          .maybeSingle();

        if (!active) return;

        if (!resto) {
          router.replace(
            buildHomeRedirectUrl('unauthorized_restaurant', restaurantId)
          );
          return;
        }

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

        const evalNow = evaluateSubscription(row, { lockOnSuspended: true });
        setGraceModalOpen(evalNow.isInGrace);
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
      try {
        window.localStorage.setItem('aior_force_logout_ts', String(Date.now()));
      } catch {
        // ignore
      }
      await performFullSessionCleanupAndLogout(
        supabase,
        buildHomeRedirectUrl('logout', restaurantId || undefined)
      );
    } finally {
      setLoggingOut(false);
    }
  }, [supabase, restaurantId]);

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
      <header className="fixed top-0 inset-x-0 z-30 h-14 sm:h-16 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.95)] backdrop-blur-xl">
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

            <div className="flex items-center gap-2 min-w-0 select-none">
              <img
                src="/images/aior-logo.png"
                alt="AIOR Operation System"
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-contain bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-0.5 shrink-0"
              />
              <span className="text-xs sm:text-base font-black tracking-tight truncate notranslate" translate="no">
                AIOR OS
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
              <div className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-400 text-[11px] sm:text-xs font-black shrink-0 whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span className="hidden md:inline">{UI_TEXT.nextPaymentLabel}</span>
                <span className="tabular-nums notranslate" translate="no">
                  {subEval.expiresLabel}
                </span>
              </div>
            )}

            {!isBlocked && (
              <button
                type="button"
                onClick={() => langState.setPromptOpen(true)}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-bold hover:border-indigo-500/40 transition cursor-pointer shrink-0 whitespace-nowrap"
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
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-black/65 backdrop-blur-sm"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[82vw] h-full bg-[rgb(var(--panel))] border-e border-[rgb(var(--line)/0.12)] flex flex-col shadow-2xl">
              <div className="h-14 px-4 border-b border-[rgb(var(--line)/0.08)] flex items-center justify-between shrink-0">
                <span className="text-xs font-black uppercase tracking-wider text-indigo-500">
                  {UI_TEXT.modules}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label={UI_TEXT.close}
                  className="w-8 h-8 rounded-lg bg-[rgb(var(--panel-2))] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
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
            <span className="text-xs sm:text-sm font-black truncate max-w-[120px] sm:max-w-[240px]">
              {restaurantName}
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isBlocked && (
              <button
                type="button"
                onClick={() => langState.setPromptOpen(true)}
                aria-label={UI_TEXT.changeLanguageBtn}
                className="sm:hidden w-8 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center text-indigo-400 cursor-pointer shrink-0"
              >
                <Globe className="w-4 h-4" aria-hidden />
              </button>
            )}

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
          if (supabase && userId) {
            await supabase
              .from('profiles')
              .update({ preferred_language: nextLang })
              .eq('id', userId);
          }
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
          setProfileLang(nextLang);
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