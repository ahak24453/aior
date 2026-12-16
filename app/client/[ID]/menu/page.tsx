'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname } from 'next/navigation';
import {
  MapPin,
  Clock,
  Search,
  Moon,
  Sun,
  UtensilsCrossed,
  Loader2,
  AlertCircle,
  ExternalLink,
  X,
  Globe,
  Sparkles,
  Heart,
  Check,
} from 'lucide-react';

/* ============================================================
   TYPES & CONSTANTS
   ============================================================ */
type LangCode = 'ar' | 'en' | 'es' | 'fr' | 'ru';
type DayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

interface DayWorkingHour {
  open: string;
  close: string;
  is_open: boolean;
}

type WorkingHoursMap = Record<DayKey, DayWorkingHour>;

interface RestaurantInfo {
  id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  currency_code: string;
  is_active: boolean;
  google_maps_url: string | null;
  google_maps_lat: number | null;
  google_maps_lng: number | null;
  working_hours: WorkingHoursMap;
}

interface ItemTranslation {
  name: string;
  badge: string;
  description: string;
}

type TranslationsMap = Record<LangCode, ItemTranslation>;
type TitleI18nMap = Record<LangCode, string>;

interface MenuCategory {
  id: string;
  restaurant_id: string;
  category_key: string;
  title_i18n: TitleI18nMap;
  sort_order: number;
  is_active: boolean;
}

interface MenuItem {
  id: string;
  restaurant_id: string;
  category_id: string | null;
  category_key: string;
  price: number;
  price_label: string | null;
  image_url: string | null;
  translations: TranslationsMap;
  is_available: boolean;
  sort_order: number;
}

const LANGS: { code: LangCode; label: string; short: string }[] = [
  { code: 'ar', label: 'العربية', short: 'AR' },
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'es', label: 'Español', short: 'ES' },
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'ru', label: 'Русский', short: 'RU' },
];

const SUPPORTED_LANGS: LangCode[] = ['ar', 'en', 'es', 'fr', 'ru'];

const DEFAULT_WORKING_HOURS: WorkingHoursMap = {
  monday: { open: '09:00', close: '22:00', is_open: true },
  tuesday: { open: '09:00', close: '22:00', is_open: true },
  wednesday: { open: '09:00', close: '22:00', is_open: true },
  thursday: { open: '09:00', close: '23:00', is_open: true },
  friday: { open: '09:00', close: '23:00', is_open: true },
  saturday: { open: '10:00', close: '23:00', is_open: true },
  sunday: { open: '10:00', close: '22:00', is_open: false },
};

const ORDERED_DAYS: DayKey[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

const JS_DAY_TO_KEY: Record<number, DayKey> = {
  0: 'sunday',
  1: 'monday',
  2: 'tuesday',
  3: 'wednesday',
  4: 'thursday',
  5: 'friday',
  6: 'saturday',
};

const DAY_LABELS: Record<DayKey, { ar: string; en: string }> = {
  monday: { ar: 'الإثنين', en: 'Monday' },
  tuesday: { ar: 'الثلاثاء', en: 'Tuesday' },
  wednesday: { ar: 'الأربعاء', en: 'Wednesday' },
  thursday: { ar: 'الخميس', en: 'Thursday' },
  friday: { ar: 'الجمعة', en: 'Friday' },
  saturday: { ar: 'السبت', en: 'Saturday' },
  sunday: { ar: 'الأحد', en: 'Sunday' },
};

function isLangCode(val: unknown): val is LangCode {
  return typeof val === 'string' && SUPPORTED_LANGS.includes(val as LangCode);
}

function normalizeWorkingHours(raw: unknown): WorkingHoursMap {
  const base: WorkingHoursMap = { ...DEFAULT_WORKING_HOURS };
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, Record<string, unknown>>;
  ORDERED_DAYS.forEach((day) => {
    const entry = obj[day];
    if (entry && typeof entry === 'object') {
      base[day] = {
        open:
          typeof entry.open === 'string' && entry.open
            ? entry.open.slice(0, 5)
            : base[day].open,
        close:
          typeof entry.close === 'string' && entry.close
            ? entry.close.slice(0, 5)
            : base[day].close,
        is_open:
          typeof entry.is_open === 'boolean'
            ? entry.is_open
            : base[day].is_open,
      };
    }
  });
  return base;
}

function normalizeTitles(raw: unknown): TitleI18nMap {
  const base: TitleI18nMap = { ar: '', en: '', es: '', fr: '', ru: '' };
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  SUPPORTED_LANGS.forEach((k) => {
    if (typeof obj[k] === 'string') base[k] = obj[k] as string;
  });
  return base;
}

function normalizeTranslations(raw: unknown): TranslationsMap {
  const base: TranslationsMap = {
    ar: { name: '', badge: '', description: '' },
    en: { name: '', badge: '', description: '' },
    es: { name: '', badge: '', description: '' },
    fr: { name: '', badge: '', description: '' },
    ru: { name: '', badge: '', description: '' },
  };
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, Record<string, unknown>>;
  SUPPORTED_LANGS.forEach((k) => {
    const entry = obj[k];
    if (entry && typeof entry === 'object') {
      base[k] = {
        name: typeof entry.name === 'string' ? entry.name : '',
        badge: typeof entry.badge === 'string' ? entry.badge : '',
        description:
          typeof entry.description === 'string' ? entry.description : '',
      };
    }
  });
  return base;
}

function buildMapsUrl(resto: RestaurantInfo): string | null {
  if (resto.google_maps_url?.trim()) {
    return resto.google_maps_url.trim();
  }
  if (
    typeof resto.google_maps_lat === 'number' &&
    typeof resto.google_maps_lng === 'number' &&
    Number.isFinite(resto.google_maps_lat) &&
    Number.isFinite(resto.google_maps_lng)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${resto.google_maps_lat},${resto.google_maps_lng}`;
  }
  return null;
}

/* ============================================================
   SHARED SINGLETON SUPABASE CLIENT
   ============================================================ */
type GlobalWithSupabase = typeof globalThis & {
  __allinone_supabase__?: SupabaseClient;
};

function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const g = globalThis as GlobalWithSupabase;
  if (g.__allinone_supabase__) return g.__allinone_supabase__;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;

  const client = createClient(url, key, {
    auth: {
      storageKey: 'allinone-restaurant-auth',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  g.__allinone_supabase__ = client;
  return client;
}

/* ============================================================
   CLIENT MOBILE MENU PAGE: app/client/[id]/menu/page.tsx
   ============================================================ */
export default function ClientMenuPage() {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();

  const resolvedIdParam = useMemo(() => {
    if (typeof params?.id === 'string' && params.id.trim()) {
      return decodeURIComponent(params.id.trim());
    }
    const match = pathname?.match(/\/client\/([^/]+)\/menu/);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, pathname]);

  const [lang, setLang] = useState<LangCode>('ar');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  // Top bar popovers / modals
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [hoursModalOpen, setHoursModalOpen] = useState(false);
  const [favoritesModalOpen, setFavoritesModalOpen] = useState(false);
  const langDropdownRef = useRef<HTMLDivElement | null>(null);

  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeItemModal, setActiveItemModal] = useState<MenuItem | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const rtl = lang === 'ar';
  const favoritesStorageKey = useMemo(
    () => `client_menu_favorites_${restaurant?.id || resolvedIdParam}`,
    [restaurant?.id, resolvedIdParam]
  );

  useEffect(() => {
    try {
      const savedTheme =
        (localStorage.getItem('client_menu_theme') as 'light' | 'dark' | null) ??
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ??
        'dark';
      setTheme(savedTheme);

      const savedLang = localStorage.getItem('client_menu_lang');
      if (isLangCode(savedLang)) {
        setLang(savedLang);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    try {
      const rawFavs = localStorage.getItem(favoritesStorageKey);
      if (rawFavs) {
        const parsed = JSON.parse(rawFavs);
        if (Array.isArray(parsed)) {
          setFavoriteIds(parsed.filter((v): v is string => typeof v === 'string'));
        }
      }
    } catch {
      // ignore
    }
  }, [favoritesStorageKey]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
    try {
      localStorage.setItem('client_menu_lang', lang);
    } catch {
      // ignore
    }
  }, [lang, rtl]);

  useEffect(() => {
    if (!langMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        langDropdownRef.current &&
        !langDropdownRef.current.contains(e.target as Node)
      ) {
        setLangMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [langMenuOpen]);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('client_menu_theme', next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  const toggleFavorite = useCallback(
    (itemId: string) => {
      setFavoriteIds((prev) => {
        const exists = prev.includes(itemId);
        const next = exists
          ? prev.filter((id) => id !== itemId)
          : [...prev, itemId];
        try {
          localStorage.setItem(favoritesStorageKey, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    [favoritesStorageKey]
  );

  const loadClientMenu = useCallback(async () => {
    if (!resolvedIdParam) {
      setErrorMsg('معرف المطعم غير موجود.');
      setLoading(false);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg('تعذر الاتصال بقاعدة البيانات.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const uuidRegex =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
      const isUuid = uuidRegex.test(resolvedIdParam);

      const restoQuery = supabase
        .from('restaurants')
        .select(
          'id, slug, name, logo_url, currency_code, is_active, google_maps_url, google_maps_lat, google_maps_lng, working_hours'
        );

      const { data: restoData, error: restoError } = isUuid
        ? await restoQuery.eq('id', resolvedIdParam).maybeSingle()
        : await restoQuery.eq('slug', resolvedIdParam).maybeSingle();

      if (restoError) throw restoError;
      if (!restoData) {
        throw new Error(
          rtl ? 'لم يتم العثور على المطعم.' : 'Restaurant not found.'
        );
      }

      const parsedResto: RestaurantInfo = {
        id: restoData.id,
        slug: restoData.slug ?? null,
        name: restoData.name,
        logo_url: restoData.logo_url ?? null,
        currency_code: restoData.currency_code || 'USD',
        is_active: Boolean(restoData.is_active),
        google_maps_url: restoData.google_maps_url ?? null,
        google_maps_lat:
          typeof restoData.google_maps_lat === 'number'
            ? restoData.google_maps_lat
            : null,
        google_maps_lng:
          typeof restoData.google_maps_lng === 'number'
            ? restoData.google_maps_lng
            : null,
        working_hours: normalizeWorkingHours(restoData.working_hours),
      };

      setRestaurant(parsedResto);

      const [catsRes, itemsRes] = await Promise.all([
        supabase
          .from('menu_categories')
          .select('*')
          .eq('restaurant_id', parsedResto.id)
          .eq('is_active', true)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('menu_items')
          .select('*')
          .eq('restaurant_id', parsedResto.id)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
      ]);

      if (catsRes.error) throw catsRes.error;
      if (itemsRes.error) throw itemsRes.error;

      setCategories(
        (catsRes.data ?? []).map((c) => ({
          id: c.id,
          restaurant_id: c.restaurant_id,
          category_key: c.category_key,
          title_i18n: normalizeTitles(c.title_i18n),
          sort_order: Number(c.sort_order ?? 0),
          is_active: Boolean(c.is_active),
        }))
      );

      setItems(
        (itemsRes.data ?? []).map((m) => ({
          id: m.id,
          restaurant_id: m.restaurant_id,
          category_id: m.category_id,
          category_key: m.category_key,
          price: Number(m.price ?? 0),
          price_label: m.price_label ?? null,
          image_url: m.image_url ?? null,
          translations: normalizeTranslations(m.translations),
          is_available: Boolean(m.is_available),
          sort_order: Number(m.sort_order ?? 0),
        }))
      );
    } catch (err) {
      setErrorMsg(
        (err as { message?: string })?.message ||
          (rtl ? 'حدث خطأ أثناء تحميل المنيو.' : 'Failed to load menu.')
      );
    } finally {
      setLoading(false);
    }
  }, [resolvedIdParam, rtl]);

  useEffect(() => {
    loadClientMenu();
  }, [loadClientMenu]);

  const getCategoryTitle = useCallback(
    (cat: MenuCategory, currentLang: LangCode) => {
      const ordered: LangCode[] = [currentLang, 'en', 'ar', 'es', 'fr', 'ru'];
      for (const k of ordered) {
        if (cat.title_i18n[k]?.trim()) return cat.title_i18n[k].trim();
      }
      return cat.category_key;
    },
    []
  );

  const getItemTranslation = useCallback(
    (item: MenuItem, currentLang: LangCode): ItemTranslation => {
      const ordered: LangCode[] = [currentLang, 'en', 'ar', 'es', 'fr', 'ru'];
      let name = '';
      let description = '';
      for (const k of ordered) {
        if (!name && item.translations[k]?.name?.trim()) {
          name = item.translations[k].name.trim();
        }
        if (!description && item.translations[k]?.description?.trim()) {
          description = item.translations[k].description.trim();
        }
      }
      const badge =
        item.translations[currentLang]?.badge?.trim() ||
        item.translations.en?.badge?.trim() ||
        item.translations.ar?.badge?.trim() ||
        '';
      return { name, badge, description };
    },
    []
  );

  const todayKey: DayKey = useMemo(
    () => JS_DAY_TO_KEY[new Date().getDay()] || 'monday',
    []
  );

  const todaySchedule = useMemo(() => {
    if (!restaurant) return null;
    const dayInfo = restaurant.working_hours[todayKey];
    return {
      dayLabel: rtl ? DAY_LABELS[todayKey].ar : DAY_LABELS[todayKey].en,
      ...dayInfo,
    };
  }, [restaurant, todayKey, rtl]);

  const mapsUrl = useMemo(
    () => (restaurant ? buildMapsUrl(restaurant) : null),
    [restaurant]
  );

  const activeCategoryIds = useMemo(
    () => new Set(categories.map((c) => c.id)),
    [categories]
  );

  const favoriteSet = useMemo(() => new Set(favoriteIds), [favoriteIds]);

  const favoriteItems = useMemo(
    () => items.filter((item) => favoriteSet.has(item.id)),
    [items, favoriteSet]
  );

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (item.category_id && !activeCategoryIds.has(item.category_id)) {
        return false;
      }
      if (
        selectedCategoryId !== 'all' &&
        item.category_id !== selectedCategoryId
      ) {
        return false;
      }
      if (!q) return true;

      const tr = getItemTranslation(item, lang);
      const anyMatch = Object.values(item.translations).some(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.badge.toLowerCase().includes(q)
      );
      return anyMatch || tr.name.toLowerCase().includes(q);
    });
  }, [
    items,
    activeCategoryIds,
    selectedCategoryId,
    searchQuery,
    lang,
    getItemTranslation,
  ]);

  const formatPrice = useCallback(
    (price: number, currencyCode: string) => {
      try {
        return new Intl.NumberFormat(rtl ? 'ar' : 'en', {
          style: 'currency',
          currency: currencyCode || 'USD',
          maximumFractionDigits: 2,
        }).format(price);
      } catch {
        return `${price.toFixed(2)} ${currencyCode || 'USD'}`;
      }
    },
    [rtl]
  );

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full`}
    >
      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:243 245 249; --fg:12 14 22; --muted:96 104 118; --line:0 0 0; }
        .dark { --bg:6 7 12; --panel:13 15 23; --panel-2:19 22 33; --fg:244 246 250; --muted:152 160 176; --line:255 255 255; }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>

      {/* MOBILE CONTAINER (PHONE WIDTH) */}
      <div className="max-w-md mx-auto min-h-dvh flex flex-col border-x border-[rgb(var(--line)/0.06)]">
        {/* STICKY TOP BAR: GLOBE ICON | RESTAURANT NAME IN CENTER | MAP + HOURS + FAVORITES + DARK MODE */}
        <header className="sticky top-0 z-30 h-14 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl px-3 grid grid-cols-[auto_1fr_auto] items-center gap-2">
          {/* LEFT / START: GLOBE LANGUAGE DROPDOWN */}
          <div className="relative" ref={langDropdownRef}>
            <button
              type="button"
              onClick={() => setLangMenuOpen((prev) => !prev)}
              aria-label="Select language"
              aria-expanded={langMenuOpen}
              className="w-8 h-8 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-indigo-500 transition cursor-pointer"
            >
              <Globe className="w-4 h-4" aria-hidden />
            </button>

            {langMenuOpen && (
              <div
                role="menu"
                className="absolute start-0 mt-2 w-40 rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] shadow-2xl p-1.5 z-50 space-y-1"
              >
                {LANGS.map((l) => {
                  const selected = lang === l.code;
                  return (
                    <button
                      key={l.code}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setLang(l.code);
                        setLangMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                        selected
                          ? 'bg-indigo-600 text-white'
                          : 'hover:bg-[rgb(var(--panel-2))] text-[rgb(var(--fg))]'
                      }`}
                    >
                      <span>{l.label}</span>
                      {selected && <Check className="w-3.5 h-3.5" aria-hidden />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* CENTER: LOGO + RESTAURANT NAME */}
          <div className="flex items-center justify-center gap-2 min-w-0 px-1">
            {restaurant?.logo_url ? (
              <img
                src={restaurant.logo_url}
                alt={restaurant.name}
                className="w-7 h-7 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
              />
            ) : restaurant?.name ? (
              <div className="w-7 h-7 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white font-black text-xs shrink-0">
                {restaurant.name.slice(0, 1).toUpperCase()}
              </div>
            ) : null}

            <h1 className="text-sm font-black truncate text-center">
              {restaurant?.name || '...'}
            </h1>
          </div>

          {/* RIGHT / END: GOOGLE MAPS + WORKING HOURS + FAVORITES + DARK MODE */}
          <div className="flex items-center gap-1 shrink-0">
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={rtl ? 'الموقع على الخريطة' : 'Google Maps Location'}
                title={rtl ? 'الموقع على الخريطة' : 'Google Maps Location'}
                className="w-8 h-8 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-indigo-500 hover:border-indigo-500/40 transition"
              >
                <MapPin className="w-3.5 h-3.5" aria-hidden />
              </a>
            )}

            {restaurant && (
              <button
                type="button"
                onClick={() => setHoursModalOpen(true)}
                aria-label={rtl ? 'أوقات العمل' : 'Working hours'}
                title={rtl ? 'أوقات العمل' : 'Working hours'}
                className="w-8 h-8 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-indigo-500 transition cursor-pointer relative"
              >
                <Clock className="w-3.5 h-3.5" aria-hidden />
                {todaySchedule && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full absolute top-1.5 end-1.5 ${
                      todaySchedule.is_open ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setFavoritesModalOpen(true)}
              aria-label={rtl ? 'المفضلة' : 'Favorites'}
              title={rtl ? 'المفضلة' : 'Favorites'}
              className="w-8 h-8 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-rose-500 transition cursor-pointer relative"
            >
              <Heart
                className={`w-3.5 h-3.5 ${
                  favoriteItems.length > 0 ? 'fill-rose-500 text-rose-500' : ''
                }`}
                aria-hidden
              />
              {favoriteItems.length > 0 && (
                <span className="absolute -top-1 -end-1 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-500 text-white text-[9px] font-black flex items-center justify-center tabular-nums">
                  {favoriteItems.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-8 h-8 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5" aria-hidden />
              ) : (
                <Moon className="w-3.5 h-3.5" aria-hidden />
              )}
            </button>
          </div>
        </header>

        {/* STICKY CATEGORIES BAR RIGHT BELOW TOP BAR */}
        {!loading && !errorMsg && restaurant && (
          <div className="sticky top-14 z-20 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl px-3.5 py-2.5">
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className={`px-3.5 py-1.5 rounded-2xl text-xs font-black transition cursor-pointer shrink-0 ${
                  selectedCategoryId === 'all'
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                    : 'bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] text-[rgb(var(--muted))]'
                }`}
              >
                {rtl ? 'الكل' : 'All'}
              </button>

              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategoryId(cat.id)}
                  className={`px-3.5 py-1.5 rounded-2xl text-xs font-black transition cursor-pointer shrink-0 ${
                    selectedCategoryId === cat.id
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                      : 'bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] text-[rgb(var(--muted))]'
                  }`}
                >
                  {getCategoryTitle(cat, lang)}
                </button>
              ))}
            </div>
          </div>
        )}

        <main className="flex-1 px-3.5 py-4 space-y-4">
          {loading ? (
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-12 flex flex-col items-center justify-center gap-3 text-xs font-bold text-[rgb(var(--muted))]">
              <Loader2
                className="w-6 h-6 animate-spin text-indigo-500"
                aria-hidden
              />
              <span>{rtl ? 'جاري تحميل المنيو...' : 'Loading menu...'}</span>
            </div>
          ) : errorMsg || !restaurant ? (
            <div className="bg-[rgb(var(--panel))] border border-rose-500/25 rounded-3xl p-8 text-center space-y-2.5">
              <AlertCircle
                className="w-8 h-8 text-rose-500 mx-auto"
                aria-hidden
              />
              <p className="text-xs font-bold text-rose-500">
                {errorMsg || (rtl ? 'المطعم غير متاح.' : 'Menu unavailable.')}
              </p>
            </div>
          ) : (
            <>
              {/* SEARCH BOX */}
              <div className="relative">
                <Search
                  className="w-4 h-4 opacity-50 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    rtl ? 'ابحث في المنيو...' : 'Search menu items...'
                  }
                  className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl ps-10 pe-3.5 py-2.5 text-xs text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60"
                />
              </div>

              {/* MENU ITEMS LIST */}
              {visibleItems.length === 0 ? (
                <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-9 text-center space-y-2">
                  <UtensilsCrossed
                    className="w-7 h-7 text-indigo-500 mx-auto"
                    aria-hidden
                  />
                  <p className="text-xs font-bold text-[rgb(var(--muted))]">
                    {rtl
                      ? 'لا توجد أصناف مطابقة حالياً.'
                      : 'No menu items match your selection.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleItems.map((item) => {
                    const tr = getItemTranslation(item, lang);
                    const catObj = categories.find(
                      (c) => c.id === item.category_id
                    );
                    const catTitle = catObj
                      ? getCategoryTitle(catObj, lang)
                      : null;
                    const isFav = favoriteSet.has(item.id);

                    return (
                      <article
                        key={item.id}
                        onClick={() => setActiveItemModal(item)}
                        className={`bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 flex items-start gap-3 transition cursor-pointer hover:border-indigo-500/35 ${
                          !item.is_available ? 'opacity-65' : ''
                        }`}
                      >
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={tr.name}
                            className="w-20 h-20 rounded-2xl object-cover border border-[rgb(var(--line)/0.1)] shrink-0"
                          />
                        ) : (
                          <div className="w-20 h-20 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] flex items-center justify-center shrink-0">
                            <UtensilsCrossed
                              className="w-6 h-6 text-[rgb(var(--muted))]"
                              aria-hidden
                            />
                          </div>
                        )}

                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <h2 className="text-sm font-black leading-snug">
                                {tr.name}
                              </h2>
                              {tr.badge && (
                                <span className="mt-1 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-lg text-[10px] font-black bg-amber-500/15 text-amber-500">
                                  <Sparkles
                                    className="w-2.5 h-2.5"
                                    aria-hidden
                                  />
                                  {tr.badge}
                                </span>
                              )}
                            </div>

                            {/* FAVORITE HEART BUTTON NEXT TO ITEM */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(item.id);
                              }}
                              aria-label={
                                isFav
                                  ? rtl
                                    ? 'إزالة من المفضلة'
                                    : 'Remove from favorites'
                                  : rtl
                                  ? 'إضافة إلى المفضلة'
                                  : 'Add to favorites'
                              }
                              className={`w-8 h-8 rounded-xl flex items-center justify-center border transition cursor-pointer shrink-0 ${
                                isFav
                                  ? 'bg-rose-500/15 border-rose-500/30 text-rose-500'
                                  : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.08)] text-[rgb(var(--muted))] hover:text-rose-500'
                              }`}
                            >
                              <Heart
                                className={`w-4 h-4 ${
                                  isFav ? 'fill-rose-500' : ''
                                }`}
                                aria-hidden
                              />
                            </button>
                          </div>

                          {catTitle && (
                            <div className="text-[10px] font-bold text-[rgb(var(--muted))]">
                              {catTitle}
                            </div>
                          )}

                          {tr.description && (
                            <p className="text-[11px] text-[rgb(var(--muted))] line-clamp-2 leading-relaxed">
                              {tr.description}
                            </p>
                          )}

                          <div className="flex items-center justify-between gap-2 pt-1.5">
                            <div className="flex items-baseline gap-1.5 flex-wrap">
                              <span className="text-sm font-black text-indigo-500 tabular-nums">
                                {formatPrice(
                                  item.price,
                                  restaurant.currency_code
                                )}
                              </span>
                              {item.price_label && (
                                <span className="text-[10px] font-bold text-[rgb(var(--muted))]">
                                  • {item.price_label}
                                </span>
                              )}
                            </div>

                            {!item.is_available && (
                              <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-500/15 text-rose-500">
                                {rtl ? 'غير متوفر' : 'Unavailable'}
                              </span>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* WORKING HOURS MODAL */}
      {hoursModalOpen && restaurant && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-end sm:items-center justify-center p-3"
          onClick={() => setHoursModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 relative shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setHoursModalOpen(false)}
              aria-label="Close"
              className="absolute top-3.5 end-3.5 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-indigo-500" aria-hidden />
              <h3 className="text-base font-black">
                {rtl ? 'أوقات العمل' : 'Working Hours'}
              </h3>
            </div>

            <div className="space-y-2">
              {ORDERED_DAYS.map((day) => {
                const info = restaurant.working_hours[day];
                const isToday = day === todayKey;
                return (
                  <div
                    key={day}
                    className={`flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs border ${
                      isToday
                        ? 'bg-indigo-500/10 border-indigo-500/35 font-black'
                        : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.06)] font-semibold'
                    }`}
                  >
                    <span>
                      {rtl ? DAY_LABELS[day].ar : DAY_LABELS[day].en}
                    </span>
                    {info.is_open ? (
                      <span className="text-emerald-500 tabular-nums">
                        {info.open} - {info.close}
                      </span>
                    ) : (
                      <span className="text-rose-500">
                        {rtl ? 'مغلق' : 'Closed'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>

            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full flex items-center justify-center gap-2 py-2.5 rounded-2xl bg-indigo-600 text-white text-xs font-black"
              >
                <MapPin className="w-4 h-4" aria-hidden />
                <span>
                  {rtl ? 'فتح الموقع في Google Maps' : 'Open in Google Maps'}
                </span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden />
              </a>
            )}
          </div>
        </div>
      )}

      {/* FAVORITES MODAL */}
      {favoritesModalOpen && restaurant && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-end sm:items-center justify-center p-3"
          onClick={() => setFavoritesModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 relative shadow-2xl space-y-4 max-h-[85dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setFavoritesModalOpen(false)}
              aria-label="Close"
              className="absolute top-3.5 end-3.5 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="flex items-center gap-2">
              <Heart className="w-4 h-4 text-rose-500 fill-rose-500" aria-hidden />
              <h3 className="text-base font-black">
                {rtl ? 'المفضلة' : 'My Favorites'} ({favoriteItems.length})
              </h3>
            </div>

            {favoriteItems.length === 0 ? (
              <p className="text-xs text-[rgb(var(--muted))] text-center py-8 font-bold">
                {rtl
                  ? 'لم تقم بإضافة أي منتج إلى المفضلة بعد.'
                  : 'No favorite items selected yet.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {favoriteItems.map((fav) => {
                  const tr = getItemTranslation(fav, lang);
                  return (
                    <div
                      key={fav.id}
                      className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)]"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {fav.image_url ? (
                          <img
                            src={fav.image_url}
                            alt={tr.name}
                            className="w-12 h-12 rounded-xl object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-[rgb(var(--panel))] flex items-center justify-center shrink-0">
                            <UtensilsCrossed
                              className="w-4 h-4 text-[rgb(var(--muted))]"
                              aria-hidden
                            />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-black truncate">
                            {tr.name}
                          </div>
                          <div className="text-xs font-bold text-indigo-500 tabular-nums mt-0.5">
                            {formatPrice(fav.price, restaurant.currency_code)}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => toggleFavorite(fav.id)}
                        aria-label="Remove favorite"
                        className="w-8 h-8 rounded-xl bg-rose-500/15 text-rose-500 flex items-center justify-center cursor-pointer shrink-0"
                      >
                        <Heart className="w-4 h-4 fill-rose-500" aria-hidden />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ITEM DETAIL BOTTOM/CENTER SHEET */}
      {activeItemModal && restaurant && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-end sm:items-center justify-center p-3"
          onClick={() => setActiveItemModal(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 relative shadow-2xl space-y-3.5 max-h-[88dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setActiveItemModal(null)}
              aria-label="Close"
              className="absolute top-3.5 end-3.5 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            {activeItemModal.image_url && (
              <img
                src={activeItemModal.image_url}
                alt={getItemTranslation(activeItemModal, lang).name}
                className="w-full h-48 rounded-2xl object-cover border border-[rgb(var(--line)/0.1)]"
              />
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base font-black">
                    {getItemTranslation(activeItemModal, lang).name}
                  </h3>
                  {getItemTranslation(activeItemModal, lang).badge && (
                    <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-amber-500/15 text-amber-500">
                      {getItemTranslation(activeItemModal, lang).badge}
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => toggleFavorite(activeItemModal.id)}
                  aria-label="Toggle favorite"
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border transition cursor-pointer shrink-0 ${
                    favoriteSet.has(activeItemModal.id)
                      ? 'bg-rose-500/15 border-rose-500/30 text-rose-500'
                      : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.1)] text-[rgb(var(--muted))]'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${
                      favoriteSet.has(activeItemModal.id) ? 'fill-rose-500' : ''
                    }`}
                    aria-hidden
                  />
                </button>
              </div>

              {getItemTranslation(activeItemModal, lang).description && (
                <p className="text-xs text-[rgb(var(--muted))] leading-relaxed">
                  {getItemTranslation(activeItemModal, lang).description}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[rgb(var(--line)/0.08)]">
              <div className="flex items-baseline gap-2">
                <span className="text-base font-black text-indigo-500 tabular-nums">
                  {formatPrice(activeItemModal.price, restaurant.currency_code)}
                </span>
                {activeItemModal.price_label && (
                  <span className="text-xs font-bold text-[rgb(var(--muted))]">
                    ({activeItemModal.price_label})
                  </span>
                )}
              </div>

              <span
                className={`px-2.5 py-1 rounded-xl text-[11px] font-bold ${
                  activeItemModal.is_available
                    ? 'bg-emerald-500/15 text-emerald-500'
                    : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                {activeItemModal.is_available
                  ? rtl
                    ? 'متوفر'
                    : 'Available'
                  : rtl
                  ? 'غير متوفر'
                  : 'Unavailable'}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}