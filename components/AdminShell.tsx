'use client';

import {
  useState,
  useEffect,
  useMemo,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  Wallet,
  HelpCircle,
  Plug,
  Boxes,
  Award,
  Megaphone,
  Tag,
  ClipboardList,
  Monitor,
  ShoppingBag,
  UtensilsCrossed,
  BarChart3,
  CalendarCheck,
  Star,
  Settings,
  UserCog,
  Truck,
  Trash2,
  Menu,
  X,
  LogOut,
  User,
  Search,
  Store,
  Loader2,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase/client';
import {
  useManagedLanguage,
  LanguageSwitcher,
  AdminLanguagePromptModal,
  type SupabaseLikeClient,
} from '@/lib/language-manager';
import {
  SubscriptionGate,
  SubscriptionBadge,
  evaluateSubscription,
  type RestaurantSubscriptionInput,
} from '@/components/subscription';
import {
  performFullSessionCleanupAndLogout,
  buildHomeRedirectUrl,
} from '@/lib/session-idle-guard';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface RestaurantInfo extends RestaurantSubscriptionInput {
  id: string;
  owner_id: string;
  name: string;
  logo_url?: string | null;
  preferred_language?: string | null;
}

const SIDEBAR_ITEMS = [
  { slug: '', label: 'Overview', icon: LayoutDashboard },
  { slug: 'customers', label: 'Customers', icon: Users },
  { slug: 'finances', label: 'Finances', icon: Wallet },
  { slug: 'help', label: 'Help', icon: HelpCircle },
  { slug: 'integrations', label: 'Integrations', icon: Plug },
  { slug: 'inventory', label: 'Inventory', icon: Boxes },
  { slug: 'loyalty', label: 'Loyalty', icon: Award },
  { slug: 'marketing', label: 'Marketing', icon: Megaphone },
  { slug: 'menu', label: 'Menu', icon: UtensilsCrossed },
  { slug: 'offers', label: 'Offers', icon: Tag },
  { slug: 'orders', label: 'Orders', icon: ClipboardList },
  { slug: 'pos', label: 'POS', icon: Monitor },
  { slug: 'purchases', label: 'Purchases', icon: ShoppingBag },
  { slug: 'recipes', label: 'Recipes', icon: UtensilsCrossed },
  { slug: 'reports', label: 'Reports', icon: BarChart3 },
  { slug: 'reservations', label: 'Reservations', icon: CalendarCheck },
  { slug: 'reviews', label: 'Reviews', icon: Star },
  { slug: 'settings', label: 'Settings', icon: Settings },
  { slug: 'staff', label: 'Staff', icon: UserCog },
  { slug: 'suppliers', label: 'Suppliers', icon: Truck },
  { slug: 'waste', label: 'Waste', icon: Trash2 },
] as const;

export default function AdminShell({
  restaurantId,
  children,
}: {
  restaurantId: string;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [graceModalOpen, setGraceModalOpen] = useState(false);
  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [userEmail, setUserEmail] = useState<string>('');

  const supabase = useMemo(() => getSupabaseClient(), []);
  const isValidRestaurantId = UUID_REGEX.test(restaurantId);

  useEffect(() => {
    let active = true;

    const loadVenue = async () => {
      if (!supabase || !isValidRestaurantId) {
        if (active) setLoading(false);
        return;
      }

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          router.replace('/');
          return;
        }

        if (active) setUserEmail(user.email ?? '');

        const { data: resto } = await supabase
          .from('restaurants')
          .select(
            'id, owner_id, name, logo_url, preferred_language, timezone, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url'
          )
          .eq('id', restaurantId)
          .eq('owner_id', user.id)
          .maybeSingle();

        if (!resto) {
          router.replace('/');
          return;
        }

        if (active) {
          setRestaurant(resto as RestaurantInfo);
          setLoading(false);
        }
      } catch {
        if (active) setLoading(false);
      }
    };

    loadVenue();
    return () => {
      active = false;
    };
  }, [restaurantId, isValidRestaurantId, router, supabase]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  const langTarget = useMemo(
    () => ({
      scope: 'restaurant' as const,
      recordId: restaurant?.id ?? (isValidRestaurantId ? restaurantId : null),
      ownerId: restaurant?.owner_id ?? null,
    }),
    [restaurant?.id, restaurant?.owner_id, restaurantId, isValidRestaurantId]
  );

  const {
    language,
    dir,
    deviceLanguage,
    saving: savingLang,
    promptOpen,
    setPromptOpen,
    changeLanguage,
  } = useManagedLanguage({
    supabase: supabase as unknown as SupabaseLikeClient | null,
    target: langTarget,
    initialDbLanguage: restaurant?.preferred_language ?? null,
    askAdminOnOpen: Boolean(restaurant?.id),
    syncDocument: true,
    syncGoogleTranslateCookie: true,
  });

  const subscriptionEval = useMemo(
    () => evaluateSubscription(restaurant),
    [restaurant]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return SIDEBAR_ITEMS;
    return SIDEBAR_ITEMS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.slug.toLowerCase().includes(q)
    );
  }, [search]);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await performFullSessionCleanupAndLogout(
        supabase,
        buildHomeRedirectUrl('logout', isValidRestaurantId ? restaurantId : undefined),
        { skipStaffRoutes: false }
      );
    } finally {
      setLoggingOut(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#05060a] text-gray-200 flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-bold">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
          <span>Loading restaurant workspace...</span>
        </div>
      </div>
    );
  }

  if (!isValidRestaurantId) {
    return (
      <div className="min-h-screen bg-[#05060a] text-gray-200 flex items-center justify-center p-4">
        <div className="rounded-2xl border border-rose-500/30 bg-[#0d1019] p-6 text-center space-y-3 max-w-sm">
          <p className="text-sm font-bold text-rose-300">Invalid restaurant ID.</p>
          <Link
            href="/"
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-indigo-600 text-xs font-black text-white"
          >
            Back to Home
          </Link>
        </div>
      </div>
    );
  }

  const basePath = `/admin/${restaurantId}`;
  const paymentHref = `${basePath}/settings?tab=billing`;

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0b0d14] border-e border-white/10 text-gray-200">
      <div className="p-3.5 border-b border-white/10">
        <div className="relative">
          <Search className="w-4 h-4 text-gray-500 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search module..."
            className="w-full bg-[#0f1119] border border-white/10 rounded-xl py-2 ps-9 pe-3 text-xs text-white placeholder:text-gray-500 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </div>

      <nav
        aria-label="Admin sidebar navigation"
        className="flex-1 overflow-y-auto p-2.5 space-y-1"
      >
        {filteredItems.map((item) => {
          const Icon = item.icon;
          const href = item.slug ? `${basePath}/${item.slug}` : basePath;
          const isActive = item.slug
            ? pathname === href || pathname.startsWith(`${href}/`)
            : pathname === basePath;

          return (
            <Link
              key={item.label}
              href={href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
                isActive
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                  : 'text-gray-400 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );

  return (
    <div dir={dir} className="min-h-screen bg-[#05060a] text-gray-100 flex flex-col">
      {/* MOBILE HEADER */}
      <header className="lg:hidden sticky top-0 z-40 h-14 bg-[#0b0d14]/95 backdrop-blur-xl border-b border-white/10 px-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          aria-label="Toggle sidebar"
          className="w-9 h-9 rounded-xl bg-white/[0.05] border border-white/10 flex items-center justify-center text-gray-200 hover:bg-white/10 cursor-pointer"
        >
          {mobileOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
        </button>

        <span className="text-xs font-black tracking-wide text-indigo-400 uppercase truncate">
          {restaurant?.name ?? 'Admin'}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          <SubscriptionBadge
            evaluation={subscriptionEval}
            onClick={() => setGraceModalOpen(true)}
          />
          <LanguageSwitcher
            value={language}
            disabled={savingLang}
            onChange={(nextLang) => void changeLanguage(nextLang)}
          />
        </div>
      </header>

      {/* BODY: SIDEBAR + SUBSCRIPTION GATE + MAIN CONTENT */}
      <div className="flex-1 flex min-h-0 pb-16">
        <aside className="hidden lg:block w-64 shrink-0">{SidebarContent}</aside>

        {mobileOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex pb-16">
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setMobileOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[82vw] h-full">
              {SidebarContent}
            </aside>
          </div>
        )}

        <div className="flex-1 min-w-0">
          <SubscriptionGate
            restaurant={restaurant}
            paymentHref={paymentHref}
            onLogout={() => void handleLogout()}
            loggingOut={loggingOut}
            graceModalOpen={graceModalOpen}
            onGraceModalChange={setGraceModalOpen}
            dir={dir}
          >
            <main className="p-4 sm:p-6 lg:p-8">{children}</main>
          </SubscriptionGate>
        </div>
      </div>

      {/* BOTTOM BAR */}
      <footer className="fixed bottom-0 inset-x-0 z-40 h-16 bg-[#0b0d14]/95 backdrop-blur-xl border-t border-white/10 px-3 sm:px-6 flex items-center justify-between gap-3">
        <Link href={basePath} className="flex items-center gap-2.5 min-w-0">
          {restaurant?.logo_url ? (
            <img
              src={restaurant.logo_url}
              alt={restaurant.name}
              className="w-9 h-9 rounded-xl object-cover border border-white/15 shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-600/25 shrink-0">
              <Store className="w-4 h-4 text-white" />
            </div>
          )}
          <span className="text-xs sm:text-sm font-black text-white truncate max-w-[130px] sm:max-w-[240px]">
            {restaurant?.name ?? 'Restaurant'}
          </span>
        </Link>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden lg:flex items-center gap-2">
            <SubscriptionBadge
              evaluation={subscriptionEval}
              onClick={() => setGraceModalOpen(true)}
            />
            <LanguageSwitcher
              value={language}
              disabled={savingLang}
              onChange={(nextLang) => void changeLanguage(nextLang)}
            />
          </div>

          <Link
            href={`${basePath}/settings`}
            title={userEmail || 'Profile'}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 transition shrink-0"
          >
            <User className="w-3.5 h-3.5 text-indigo-400" />
            <span className="hidden sm:inline">Profile</span>
          </Link>

          <button
            type="button"
            onClick={() => void handleLogout()}
            disabled={loggingOut}
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-bold text-rose-400 transition shrink-0 cursor-pointer disabled:opacity-60"
          >
            {loggingOut ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <LogOut className="w-3.5 h-3.5" />
            )}
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </footer>

      <AdminLanguagePromptModal
        open={promptOpen}
        currentLanguage={language}
        deviceLanguage={deviceLanguage}
        saving={savingLang}
        onSelectAndSave={changeLanguage}
        onClose={() => setPromptOpen(false)}
      />
    </div>
  );
}