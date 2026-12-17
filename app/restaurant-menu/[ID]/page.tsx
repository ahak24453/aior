'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams } from 'next/navigation';
import {
  UtensilsCrossed,
  Clock,
  Moon,
  Sun,
  Loader2,
  AlertCircle,
  Sparkles,
  Info,
  X,
  MapPin,
  ExternalLink,
} from 'lucide-react';

type LangCode = 'ar' | 'en' | 'es' | 'fr' | 'ru';

interface DayWorkingHour {
  open?: string;
  close?: string;
  is_open?: boolean;
}

interface RestaurantRow {
  id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  currency_code: string;
  is_active: boolean;
  working_hours: Record<string, DayWorkingHour> | null;
  country_code: string;
  timezone: string;
  google_maps_url: string | null;
  latitude: number | null;
  longitude: number | null;
}

interface MenuCategoryRow {
  id: string;
  restaurant_id: string;
  category_key: string;
  title_i18n: Partial<Record<LangCode, string>> | null;
  sort_order: number;
  is_active: boolean;
}

interface ItemTranslation {
  name?: string;
  badge?: string;
  description?: string;
}

interface MenuItemRow {
  id: string;
  restaurant_id: string;
  category_id: string | null;
  category_key: string;
  price: number | string;
  price_label: string | null;
  image_url: string | null;
  translations: Partial<Record<LangCode, ItemTranslation>> | null;
  is_available: boolean;
  sort_order: number;
}

interface Dictionary {
  openNow: string;
  closedNow: string;
  workingHoursTitle: string;
  locationTitle: string;
  openInMaps: string;
  noLocation: string;
  allCategories: string;
  noItems: string;
  loadingMenu: string;
  unavailableBadge: string;
  loadError: string;
  days: Record<string, string>;
}

const DICTIONARY: Record<LangCode, Dictionary> = {
  ar: {
    openNow: 'مفتوح الآن',
    closedNow: 'مغلق الآن',
    workingHoursTitle: 'أوقات العمل اليومية',
    locationTitle: 'موقع المطعم',
    openInMaps: 'فتح الموقع في الخرائط',
    noLocation: 'الموقع غير متوفر حالياً.',
    allCategories: 'الكل',
    noItems: 'لا توجد أطباق متاحة في هذا التصنيف حالياً.',
    loadingMenu: 'جاري تحميل قائمة الطعام...',
    unavailableBadge: 'غير متوفر حالياً',
    loadError: 'تعذر تحميل بيانات المطعم أو القائمة.',
    days: {
      monday: 'الإثنين',
      tuesday: 'الثلاثاء',
      wednesday: 'الأربعاء',
      thursday: 'الخميس',
      friday: 'الجمعة',
      saturday: 'السبت',
      sunday: 'الأحد',
    },
  },
  en: {
    openNow: 'Open Now',
    closedNow: 'Closed',
    workingHoursTitle: 'Daily Working Hours',
    locationTitle: 'Restaurant Location',
    openInMaps: 'Open in Maps',
    noLocation: 'Location not available.',
    allCategories: 'All',
    noItems: 'No menu items available in this category.',
    loadingMenu: 'Loading menu...',
    unavailableBadge: 'Unavailable',
    loadError: 'Failed to load restaurant menu.',
    days: {
      monday: 'Monday',
      tuesday: 'Tuesday',
      wednesday: 'Wednesday',
      thursday: 'Thursday',
      friday: 'Friday',
      saturday: 'Saturday',
      sunday: 'Sunday',
    },
  },
  es: {
    openNow: 'Abierto',
    closedNow: 'Cerrado',
    workingHoursTitle: 'Horario Diario',
    locationTitle: 'Ubicación del Restaurante',
    openInMaps: 'Abrir en Maps',
    noLocation: 'Ubicación no disponible.',
    allCategories: 'Todo',
    noItems: 'No hay platos disponibles en esta categoría.',
    loadingMenu: 'Cargando menú...',
    unavailableBadge: 'No disponible',
    loadError: 'No se pudo cargar el menú.',
    days: {
      monday: 'Lunes',
      tuesday: 'Martes',
      wednesday: 'Miércoles',
      thursday: 'Jueves',
      friday: 'Viernes',
      saturday: 'Sábado',
      sunday: 'Domingo',
    },
  },
  fr: {
    openNow: 'Ouvert',
    closedNow: 'Fermé',
    workingHoursTitle: 'Horaires Quotidiens',
    locationTitle: 'Localisation du Restaurant',
    openInMaps: 'Ouvrir dans Maps',
    noLocation: 'Localisation indisponible.',
    allCategories: 'Tout',
    noItems: 'Aucun plat disponible dans cette catégorie.',
    loadingMenu: 'Chargement du menu...',
    unavailableBadge: 'Indisponible',
    loadError: 'Impossible de charger le menu.',
    days: {
      monday: 'Lundi',
      tuesday: 'Mardi',
      wednesday: 'Mercredi',
      thursday: 'Jeudi',
      friday: 'Vendredi',
      saturday: 'Samedi',
      sunday: 'Dimanche',
    },
  },
  ru: {
    openNow: 'Открыто',
    closedNow: 'Закрыто',
    workingHoursTitle: 'Ежедневные часы работы',
    locationTitle: 'Расположение ресторана',
    openInMaps: 'Открыть на карте',
    noLocation: 'Локация недоступна.',
    allCategories: 'Все',
    noItems: 'В этой категории пока нет блюд.',
    loadingMenu: 'Загрузка меню...',
    unavailableBadge: 'Нет в наличии',
    loadError: 'Не удалось загрузить меню.',
    days: {
      monday: 'Понедельник',
      tuesday: 'Вторник',
      wednesday: 'Среда',
      thursday: 'Четверг',
      friday: 'Пятница',
      saturday: 'Суббота',
      sunday: 'Воскресенье',
    },
  },
};

const LANG_OPTIONS: { code: LangCode; label: string }[] = [
  { code: 'ar', label: 'العربية' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'ru', label: 'Русский' },
];

const STORAGE_LANG_KEY = 'allinone_client_lang';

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

function isUuid(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    val
  );
}

function parseWorkingHours(
  raw: unknown
): Record<string, DayWorkingHour> | null {
  if (!raw) return null;
  let obj: unknown = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;

  const result: Record<string, DayWorkingHour> = {};
  for (const [day, val] of Object.entries(obj as Record<string, unknown>)) {
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      const d = val as Record<string, unknown>;
      result[day.toLowerCase()] = {
        open: typeof d.open === 'string' ? d.open : undefined,
        close: typeof d.close === 'string' ? d.close : undefined,
        is_open: typeof d.is_open === 'boolean' ? d.is_open : undefined,
      };
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

function isValidLang(val: unknown): val is LangCode {
  return (
    typeof val === 'string' &&
    (['ar', 'en', 'es', 'fr', 'ru'] as string[]).includes(val)
  );
}

function pickLocalizedTitle(
  map: Partial<Record<LangCode, string>> | null,
  lang: LangCode,
  fallback: string
): string {
  if (!map) return fallback;
  const direct = map[lang]?.trim();
  if (direct) return direct;
  const enVal = map.en?.trim();
  if (enVal) return enVal;
  const arVal = map.ar?.trim();
  if (arVal) return arVal;
  const firstVal = Object.values(map).find(
    (v) => typeof v === 'string' && v.trim().length > 0
  );
  return firstVal ? String(firstVal).trim() : fallback;
}

function pickItemTranslation(
  translations: Partial<Record<LangCode, ItemTranslation>> | null,
  lang: LangCode,
  fallbackName: string
): { name: string; badge: string; description: string } {
  if (!translations) {
    return { name: fallbackName, badge: '', description: '' };
  }

  const order: LangCode[] = [lang, 'en', 'fr', 'es', 'ar', 'ru'];
  let resolvedName = fallbackName;
  let resolvedBadge = '';
  let resolvedDesc = '';

  for (const code of order) {
    const entry = translations[code];
    if (!entry) continue;
    if (!resolvedName && entry.name?.trim()) resolvedName = entry.name.trim();
    if (code === lang && entry.name?.trim()) resolvedName = entry.name.trim();
    if (!resolvedBadge && entry.badge?.trim()) resolvedBadge = entry.badge.trim();
    if (code === lang && entry.badge?.trim()) resolvedBadge = entry.badge.trim();
    if (!resolvedDesc && entry.description?.trim())
      resolvedDesc = entry.description.trim();
    if (code === lang && entry.description?.trim())
      resolvedDesc = entry.description.trim();
  }

  return {
    name: resolvedName || fallbackName,
    badge: resolvedBadge,
    description: resolvedDesc,
  };
}

function isRestaurantOpenNow(
  workingHours: Record<string, DayWorkingHour> | null
): boolean | null {
  if (!workingHours) return null;
  const dayKeys = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];
  const now = new Date();
  const entry = workingHours[dayKeys[now.getDay()]];
  if (!entry) return null;
  if (entry.is_open === false) return false;
  if (!entry.open || !entry.close) return Boolean(entry.is_open);

  const cur = `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  return cur >= entry.open && cur <= entry.close;
}

function formatPrice(
  price: number | string,
  priceLabel: string | null,
  currencyCode: string
): string {
  if (priceLabel && priceLabel.trim()) return priceLabel.trim();
  const num = Number(price);
  if (!Number.isFinite(num)) return currencyCode;
  return `${num.toFixed(2)} ${currencyCode}`;
}

function buildMapsHref(restaurant: RestaurantRow | null): string | null {
  if (!restaurant) return null;
  if (restaurant.google_maps_url && restaurant.google_maps_url.trim()) {
    return restaurant.google_maps_url.trim();
  }
  if (
    typeof restaurant.latitude === 'number' &&
    typeof restaurant.longitude === 'number' &&
    Number.isFinite(restaurant.latitude) &&
    Number.isFinite(restaurant.longitude)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${restaurant.latitude},${restaurant.longitude}`;
  }
  return null;
}

const ORDERED_DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

export default function RestaurantMenuPage() {
  const params = useParams<{ id?: string }>();
  const rawParam = typeof params?.id === 'string' ? decodeURIComponent(params.id).trim() : '';

  const [lang, setLang] = useState<LangCode>('en');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const [categories, setCategories] = useState<MenuCategoryRow[]>([]);
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string>('all');
  const [infoModalOpen, setInfoModalOpen] = useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const t = DICTIONARY[lang];
  const rtl = lang === 'ar';

  useEffect(() => {
    try {
      const savedLang = localStorage.getItem(STORAGE_LANG_KEY);
      if (isValidLang(savedLang)) setLang(savedLang);

      const savedTheme = localStorage.getItem('theme');
      if (savedTheme === 'light' || savedTheme === 'dark') setTheme(savedTheme);
    } catch {
      // ignore
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    (async () => {
      try {
        const { data: authData } = await supabase.auth.getUser();
        const uid = authData?.user?.id;
        if (!uid) return;
        const { data: clientRow } = await supabase
          .from('clients')
          .select('preferred_language')
          .eq('user_id', uid)
          .maybeSingle();

        if (clientRow && isValidLang(clientRow.preferred_language)) {
          setLang(clientRow.preferred_language);
          try {
            localStorage.setItem(STORAGE_LANG_KEY, clientRow.preferred_language);
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore
      }
    })();
  }, []);

  useEffect(() => {
    if (!infoModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInfoModalOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [infoModalOpen]);

  const handleLanguageChange = (nextLang: LangCode) => {
    setLang(nextLang);
    try {
      localStorage.setItem(STORAGE_LANG_KEY, nextLang);
    } catch {
      // ignore
    }
  };

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('theme', next);
      } catch {
        // ignore
      }
      return next;
    });
  };

  const loadMenuData = useCallback(async () => {
    if (!rawParam) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg(t.loadError);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const filterColumn = isUuid(rawParam) ? 'id' : 'slug';
      const { data: restData, error: restError } = await supabase
        .from('restaurants')
        .select(
          'id, slug, name, logo_url, currency_code, is_active, working_hours, country_code, timezone, google_maps_url, latitude, longitude'
        )
        .eq(filterColumn, rawParam)
        .maybeSingle();

      if (restError) throw restError;
      if (!restData) {
        setRestaurant(null);
        setCategories([]);
        setItems([]);
        setLoading(false);
        return;
      }

      const normalizedRestaurant: RestaurantRow = {
        id: restData.id,
        slug: restData.slug ?? null,
        name: restData.name,
        logo_url: restData.logo_url ?? null,
        currency_code: restData.currency_code || 'USD',
        is_active: Boolean(restData.is_active),
        working_hours: parseWorkingHours(restData.working_hours),
        country_code: restData.country_code || 'US',
        timezone: restData.timezone || 'Africa/Casablanca',
        google_maps_url: restData.google_maps_url ?? null,
        latitude:
          typeof restData.latitude === 'number' ? restData.latitude : null,
        longitude:
          typeof restData.longitude === 'number' ? restData.longitude : null,
      };

      const [catRes, itemRes] = await Promise.all([
        supabase
          .from('menu_categories')
          .select(
            'id, restaurant_id, category_key, title_i18n, sort_order, is_active'
          )
          .eq('restaurant_id', normalizedRestaurant.id)
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('menu_items')
          .select(
            'id, restaurant_id, category_id, category_key, price, price_label, image_url, translations, is_available, sort_order'
          )
          .eq('restaurant_id', normalizedRestaurant.id)
          .order('sort_order', { ascending: true }),
      ]);

      if (catRes.error) throw catRes.error;
      if (itemRes.error) throw itemRes.error;

      setRestaurant(normalizedRestaurant);
      setCategories((catRes.data ?? []) as MenuCategoryRow[]);
      setItems((itemRes.data ?? []) as MenuItemRow[]);
    } catch {
      setErrorMsg(t.loadError);
    } finally {
      setLoading(false);
    }
  }, [rawParam, t.loadError]);

  useEffect(() => {
    loadMenuData();
  }, [loadMenuData]);

  const openStatus = useMemo(
    () => isRestaurantOpenNow(restaurant?.working_hours ?? null),
    [restaurant?.working_hours]
  );

  const mapsHref = useMemo(() => buildMapsHref(restaurant), [restaurant]);

  const visibleItems = useMemo(() => {
    if (selectedCategoryKey === 'all') return items;
    return items.filter((item) => item.category_key === selectedCategoryKey);
  }, [items, selectedCategoryKey]);

  const currencyCode = restaurant?.currency_code || 'USD';

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      lang={lang}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } min-h-dvh w-full bg-[rgb(var(--bg))] text-[rgb(var(--fg))] flex justify-center`}
    >
      <style>{`
        :root { --bg:241 244 249; --panel:255 255 255; --panel-2:245 247 251; --fg:12 15 24; --muted:95 103 118; --line:0 0 0; }
        .dark { --bg:6 8 13; --panel:13 16 25; --panel-2:19 23 36; --fg:244 246 250; --muted:152 161 178; --line:255 255 255; }
      `}</style>

      {/* MOBILE-ONLY FRAME */}
      <div className="w-full max-w-[430px] min-h-dvh bg-[rgb(var(--bg))] border-x border-[rgb(var(--line)/0.08)] flex flex-col shadow-2xl">
        {/* TOP BAR: INFO LEFT + LOGO & NAME CENTER + LANG & THEME RIGHT */}
        <header className="sticky top-0 z-30 bg-[rgb(var(--panel)/0.96)] backdrop-blur-xl border-b border-[rgb(var(--line)/0.08)] px-3 py-2 grid grid-cols-[auto_1fr_auto] items-center gap-2 min-w-0">
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setInfoModalOpen(true)}
              aria-label="Restaurant information"
              className="w-8 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center text-indigo-400 hover:border-indigo-500/40 transition cursor-pointer shrink-0"
            >
              <Info className="w-4 h-4" aria-hidden />
            </button>
          </div>

          <div className="flex items-center justify-center gap-2 min-w-0 px-1">
            {restaurant?.logo_url ? (
              <img
                src={restaurant.logo_url}
                alt={restaurant.name}
                className="w-7 h-7 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
              />
            ) : (
              <div className="w-7 h-7 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                <UtensilsCrossed
                  className="w-3.5 h-3.5 text-indigo-400"
                  aria-hidden
                />
              </div>
            )}

            <div className="min-w-0 text-center">
              <h1 className="text-xs font-black truncate leading-tight">
                {restaurant?.name || ''}
              </h1>
              {openStatus !== null && (
                <span
                  className={`inline-flex items-center justify-center gap-1 text-[10px] font-black leading-tight ${
                    openStatus ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      openStatus ? 'bg-emerald-400' : 'bg-rose-400'
                    }`}
                  />
                  <span>{openStatus ? t.openNow : t.closedNow}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => handleLanguageChange(e.target.value as LangCode)}
              className="px-2 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-[11px] font-black cursor-pointer max-w-[88px]"
            >
              {LANG_OPTIONS.map((opt) => (
                <option key={opt.code} value={opt.code}>
                  {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Toggle theme"
              className="w-8 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden />
              ) : (
                <Moon className="w-4 h-4" aria-hidden />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 px-3.5 py-3.5 pb-8 space-y-4">
          {loading ? (
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-10 flex items-center justify-center gap-2 text-xs font-bold text-[rgb(var(--muted))]">
              <Loader2
                className="w-4 h-4 animate-spin text-indigo-400"
                aria-hidden
              />
              <span>{t.loadingMenu}</span>
            </div>
          ) : errorMsg ? (
            <div className="bg-rose-500/10 border border-rose-500/25 text-rose-400 rounded-2xl p-4 flex items-center gap-2 text-xs font-bold">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
              <span>{errorMsg}</span>
            </div>
          ) : (
            <>
              {/* CATEGORY TABS */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryKey('all')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer shrink-0 border ${
                    selectedCategoryKey === 'all'
                      ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/25'
                      : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))] border-[rgb(var(--line)/0.1)] hover:text-[rgb(var(--fg))]'
                  }`}
                >
                  {t.allCategories}
                </button>

                {categories.map((cat) => {
                  const title = pickLocalizedTitle(
                    cat.title_i18n,
                    lang,
                    cat.category_key
                  );
                  const active = selectedCategoryKey === cat.category_key;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategoryKey(cat.category_key)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer shrink-0 border ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/25'
                          : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))] border-[rgb(var(--line)/0.1)] hover:text-[rgb(var(--fg))]'
                      }`}
                    >
                      {title}
                    </button>
                  );
                })}
              </div>

              {/* MENU ITEMS LIST */}
              {visibleItems.length === 0 ? (
                <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-8 text-center text-xs text-[rgb(var(--muted))]">
                  {t.noItems}
                </div>
              ) : (
                <div className="space-y-3">
                  {visibleItems.map((item) => {
                    const tr = pickItemTranslation(
                      item.translations,
                      lang,
                      item.category_key
                    );
                    const priceText = formatPrice(
                      item.price,
                      item.price_label,
                      currencyCode
                    );

                    return (
                      <article
                        key={item.id}
                        className={`bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 flex items-start gap-3 shadow-sm ${
                          item.is_available ? '' : 'opacity-65'
                        }`}
                      >
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={tr.name}
                            className="w-20 h-20 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
                          />
                        ) : (
                          <div className="w-20 h-20 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                            <UtensilsCrossed
                              className="w-6 h-6 text-indigo-400"
                              aria-hidden
                            />
                          </div>
                        )}

                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-start justify-between gap-2">
                            <h2 className="text-sm font-black leading-snug break-words">
                              {tr.name}
                            </h2>
                            <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-400 text-xs font-black tabular-nums shrink-0">
                              {priceText}
                            </span>
                          </div>

                          {tr.description && (
                            <p className="text-[11px] text-[rgb(var(--muted))] leading-relaxed line-clamp-2">
                              {tr.description}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {tr.badge && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-400 text-[10px] font-black">
                                <Sparkles className="w-3 h-3" aria-hidden />
                                <span>{tr.badge}</span>
                              </span>
                            )}
                            {!item.is_available && (
                              <span className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-400 text-[10px] font-black">
                                {t.unavailableBadge}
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

      {/* RESTAURANT INFO MODAL: DAILY HOURS + LOCATION */}
      {infoModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3.5"
          onClick={() => setInfoModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-[390px] bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl p-4 relative shadow-2xl space-y-4 max-h-[88dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2 pe-1">
              <div className="flex items-center gap-2.5 min-w-0">
                {restaurant?.logo_url ? (
                  <img
                    src={restaurant.logo_url}
                    alt={restaurant.name}
                    className="w-10 h-10 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                    <UtensilsCrossed
                      className="w-5 h-5 text-indigo-400"
                      aria-hidden
                    />
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-sm font-black truncate">
                    {restaurant?.name || ''}
                  </h2>
                  {openStatus !== null && (
                    <span
                      className={`text-[10px] font-black ${
                        openStatus ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {openStatus ? t.openNow : t.closedNow}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setInfoModalOpen(false)}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>

            {/* DAILY WORKING HOURS */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-black text-[rgb(var(--muted))]">
                <Clock className="w-3.5 h-3.5 text-indigo-400" aria-hidden />
                <span>{t.workingHoursTitle}</span>
              </div>

              <div className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] rounded-2xl p-3 space-y-2">
                {ORDERED_DAYS.map((dayKey) => {
                  const dayObj = restaurant?.working_hours?.[dayKey];
                  const isDayOpen =
                    dayObj?.is_open !== false &&
                    Boolean(dayObj?.open && dayObj?.close);

                  return (
                    <div
                      key={dayKey}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="font-bold">
                        {t.days[dayKey] || dayKey}
                      </span>
                      <span
                        className={`font-black tabular-nums ${
                          isDayOpen
                            ? 'text-[rgb(var(--fg))]'
                            : 'text-rose-400'
                        }`}
                      >
                        {isDayOpen
                          ? `${dayObj?.open} – ${dayObj?.close}`
                          : t.closedNow}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* RESTAURANT LOCATION */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-black text-[rgb(var(--muted))]">
                <MapPin className="w-3.5 h-3.5 text-indigo-400" aria-hidden />
                <span>{t.locationTitle}</span>
              </div>

              <div className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] rounded-2xl p-3 space-y-2.5">
                {typeof restaurant?.latitude === 'number' &&
                  typeof restaurant?.longitude === 'number' && (
                    <div className="text-[11px] font-mono text-[rgb(var(--muted))] tabular-nums">
                      {restaurant.latitude.toFixed(6)},{' '}
                      {restaurant.longitude.toFixed(6)}
                    </div>
                  )}

                {mapsHref ? (
                  <a
                    href={mapsHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-2.5 px-3.5 rounded-xl text-xs font-black transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden />
                    <span>{t.openInMaps}</span>
                  </a>
                ) : (
                  <p className="text-xs text-[rgb(var(--muted))]">
                    {t.noLocation}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}