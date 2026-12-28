'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type FormEvent,
} from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import {
  UtensilsCrossed,
  Search,
  Navigation,
  MapPin,
  Clock,
  Moon,
  Sun,
  Globe,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Phone,
  SlidersHorizontal,
  Crosshair,
  User,
  LogOut,
  BookOpen,
  CalendarPlus,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase/client';
import {
  DEFAULT_LANGUAGE,
  GOOGTRANS_COOKIE,
  SUPPORTED_LANGUAGES,
  normalizeAppLanguage,
  readGoogleTranslateCookie,
  writeGoogleTranslateCookie,
  type AppLanguage,
  type SupabaseLikeClient,
} from '@/lib/language-manager';
import {
  performFullSessionCleanupAndLogout,
  buildHomeRedirectUrl,
} from '@/lib/session-idle-guard';

type LangCode = AppLanguage;

interface DayWorkingHour {
  open?: string;
  close?: string;
  is_open?: boolean;
}

interface RestaurantRow {
  id: string;
  owner_id?: string | null;
  name: string;
  slug: string | null;
  logo_url: string | null;
  currency_code: string;
  is_active: boolean;
  grace_period_started_at?: string | null;
  working_hours: Record<string, DayWorkingHour> | null;
  country_code: string;
  timezone: string;
  google_maps_url: string | null;
  latitude: number | null;
  longitude: number | null;
}

interface ItemTranslation {
  name?: string;
  badge?: string;
  description?: string;
}

interface MenuItemSearchRow {
  id: string;
  restaurant_id: string;
  category_id: string | null;
  category_key: string;
  price: number | string;
  price_label: string | null;
  is_available: boolean;
  translations: Partial<Record<LangCode, ItemTranslation>> | null;
}

interface MenuCategoryRow {
  id: string;
  restaurant_id: string;
  category_key: string;
  title_i18n: Partial<Record<LangCode, string>> | null;
  is_active: boolean;
}

interface LatLngPoint {
  lat: number;
  lng: number;
}

interface LeafletMapInstance {
  setView: (center: [number, number], zoom?: number) => void;
  on: (
    event: string,
    cb: (e: { latlng: { lat: number; lng: number } }) => void
  ) => void;
  remove: () => void;
}

interface LeafletCircleInstance {
  setLatLng: (center: [number, number]) => void;
  setRadius: (radius: number) => void;
  remove: () => void;
}

interface LeafletMarkerInstance {
  setLatLng: (center: [number, number]) => void;
  bindPopup: (html: string) => LeafletMarkerInstance;
  remove: () => void;
}

interface LeafletGlobal {
  map: (
    el: HTMLElement,
    options?: {
      center?: [number, number];
      zoom?: number;
      zoomControl?: boolean;
    }
  ) => LeafletMapInstance;
  tileLayer: (
    url: string,
    options?: { attribution?: string; maxZoom?: number }
  ) => { addTo: (map: LeafletMapInstance) => void };
  circle: (
    center: [number, number],
    options?: {
      radius?: number;
      color?: string;
      fillColor?: string;
      fillOpacity?: number;
      weight?: number;
    }
  ) => { addTo: (map: LeafletMapInstance) => LeafletCircleInstance };
  circleMarker: (
    center: [number, number],
    options?: {
      radius?: number;
      color?: string;
      fillColor?: string;
      fillOpacity?: number;
      weight?: number;
    }
  ) => { addTo: (map: LeafletMapInstance) => LeafletMarkerInstance };
}

declare global {
  interface Window {
    L?: LeafletGlobal;
  }
}

const PLATFORM_OWNER_ID = 'ae98b6f1-01d6-4e2f-8726-7c569ff81509';
const MIN_RADIUS_METERS = 100;
const MAX_RADIUS_METERS = 50000;
const FALLBACK_LANG_ORDER: LangCode[] = ['en', 'ar', 'fr', 'es', 'ru'];

const STORAGE_LANG_KEY = 'allinone_client_lang';
const STORAGE_CLIENT_PROFILE_KEY = 'allinone_client_profile';

function getCalendarDayKeyInTimezone(
  dateInput: Date | string,
  timeZone?: string | null
): string | null {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return null;

  const safeTz =
    typeof timeZone === 'string' && timeZone.trim().length > 0
      ? timeZone.trim()
      : 'UTC';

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
    // fallback to UTC if invalid timezone string
  }

  return date.toISOString().slice(0, 10);
}

function hasReachedGracePeriodDay(
  gracePeriodStartedAt: string | null | undefined,
  timeZone?: string | null,
  nowDate: Date = new Date()
): boolean {
  if (!gracePeriodStartedAt) return false;
  const graceDayKey = getCalendarDayKeyInTimezone(
    gracePeriodStartedAt,
    timeZone
  );
  const todayDayKey = getCalendarDayKeyInTimezone(nowDate, timeZone);
  if (!graceDayKey || !todayDayKey) return false;
  return todayDayKey >= graceDayKey;
}

function isRestaurantVisibleToCustomer(
  rest: RestaurantRow,
  nowDate: Date = new Date()
): boolean {
  if (rest.owner_id === PLATFORM_OWNER_ID) return false;
  if (rest.is_active !== true) return false;
  if (
    hasReachedGracePeriodDay(rest.grace_period_started_at, rest.timezone, nowDate)
  ) {
    return false;
  }
  return true;
}

function pickDishName(
  translations: Partial<Record<LangCode, ItemTranslation>> | null,
  lang: LangCode,
  fallback: string
): string {
  if (!translations) return fallback;
  const order = [lang, ...FALLBACK_LANG_ORDER.filter((c) => c !== lang)];
  for (const code of order) {
    const name = translations[code]?.name?.trim();
    if (name) return name;
  }
  return fallback;
}

function pickCategoryTitle(
  titleI18n: Partial<Record<LangCode, string>> | null,
  lang: LangCode,
  fallback: string
): string {
  if (!titleI18n) return fallback;
  const order = [lang, ...FALLBACK_LANG_ORDER.filter((c) => c !== lang)];
  for (const code of order) {
    const title = titleI18n[code]?.trim();
    if (title) return title;
  }
  return fallback;
}

function parseCoordsFromMapsUrl(url: string | null): LatLngPoint | null {
  if (!url) return null;
  const decoded = (() => {
    try {
      return decodeURIComponent(url);
    } catch {
      return url;
    }
  })();

  const atMatch = decoded.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }

  const qMatch = decoded.match(
    /[?&](?:q|ll|query|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/
  );
  if (qMatch) {
    const lat = Number(qMatch[1]);
    const lng = Number(qMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }

  return null;
}

function haversineMeters(a: LatLngPoint, b: LatLngPoint): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sLat = Math.sin(dLat / 2);
  const sLng = Math.sin(dLng / 2);
  const h =
    sLat * sLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sLng * sLng;
  return Math.round(2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

function isOpenNow(
  workingHours: Record<string, DayWorkingHour> | null
): boolean | null {
  if (!workingHours) return null;
  const days = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];
  const now = new Date();
  const entry = workingHours[days[now.getDay()]];
  if (!entry) return null;
  if (entry.is_open === false) return false;
  if (!entry.open || !entry.close) return Boolean(entry.is_open);

  const cur = `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  return cur >= entry.open && cur <= entry.close;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60 transition';

export default function CustomerRestaurantsPage() {
  const router = useRouter();

  const [lang, setLang] = useState<LangCode>(DEFAULT_LANGUAGE);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [restaurants, setRestaurants] = useState<RestaurantRow[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemSearchRow[]>([]);
  const [menuCategories, setMenuCategories] = useState<MenuCategoryRow[]>([]);
  const [loadingRestaurants, setLoadingRestaurants] = useState<boolean>(false);

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [searchFocused, setSearchFocused] = useState<boolean>(false);

  const [gpsEnabled, setGpsEnabled] = useState<boolean>(false);
  const [showGpsNotice, setShowGpsNotice] = useState<boolean>(true);

  const [searchRadiusMeters, setSearchRadiusMeters] = useState<number>(5000);
  const [radiusFilterApplied, setRadiusFilterApplied] =
    useState<boolean>(false);
  const [locatingGps, setLocatingGps] = useState<boolean>(false);

  const [searchCenter, setSearchCenter] = useState<LatLngPoint>({
    lat: 33.5731,
    lng: -7.5898,
  });
  const [appliedCenter, setAppliedCenter] = useState<LatLngPoint>({
    lat: 33.5731,
    lng: -7.5898,
  });
  const [appliedRadiusMeters, setAppliedRadiusMeters] = useState<number>(5000);
  const [appliedQuery, setAppliedQuery] = useState<string>('');

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<LeafletMapInstance | null>(null);
  const circleLayerRef = useRef<LeafletCircleInstance | null>(null);
  const centerMarkerRef = useRef<LeafletMarkerInstance | null>(null);
  const restaurantMarkersRef = useRef<LeafletMarkerInstance[]>([]);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const [leafletReady, setLeafletReady] = useState<boolean>(false);

  const [clientUserId, setClientUserId] = useState<string | null>(null);
  const [clientRecordId, setClientRecordId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [savingProfile, setSavingProfile] = useState<boolean>(false);
  const [loggingOut, setLoggingOut] = useState<boolean>(false);

  const [bookingRestaurant, setBookingRestaurant] =
    useState<RestaurantRow | null>(null);
  const [bookingDate, setBookingDate] = useState<string>(getTodayIso());
  const [bookingTime, setBookingTime] = useState<string>('19:30');
  const [bookingGuests, setBookingGuests] = useState<number>(2);
  const [bookingNote, setBookingNote] = useState<string>('');
  const [submittingBooking, setSubmittingBooking] = useState<boolean>(false);

  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const rtl = lang === 'ar';

  const persistLangLocal = useCallback((nextLang: LangCode) => {
    try {
      localStorage.setItem(STORAGE_LANG_KEY, nextLang);
    } catch {
      // ignore
    }
  }, []);

  const applySharedLanguage = useCallback(
    (nextLang: LangCode, options?: { reload?: boolean }) => {
      const normalized = normalizeAppLanguage(nextLang);
      setLang(normalized);
      persistLangLocal(normalized);
      document.documentElement.lang = normalized;
      document.documentElement.dir = normalized === 'ar' ? 'rtl' : 'ltr';
      writeGoogleTranslateCookie(normalized, {
        forceReload: Boolean(options?.reload),
        explicitUserChange: Boolean(options?.reload),
      });
    },
    [persistLangLocal]
  );

  const formatDistance = useCallback((meters: number | null) => {
    if (meters === null) return null;
    if (meters < 1000) return `${meters} m`;
    const km = meters / 1000;
    const formatted = Number.isInteger(km) ? String(km) : km.toFixed(1);
    return `${formatted} km`;
  }, []);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (
        searchBoxRef.current &&
        !searchBoxRef.current.contains(e.target as Node)
      ) {
        setSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.L) {
      setLeafletReady(true);
      return;
    }

    if (!document.querySelector('link[data-leaflet-css="true"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      link.setAttribute('data-leaflet-css', 'true');
      document.head.appendChild(link);
    }

    const onScriptLoad = () => setLeafletReady(true);
    const existingScript = document.querySelector(
      'script[data-leaflet-js="true"]'
    ) as HTMLScriptElement | null;
    if (existingScript) {
      existingScript.addEventListener('load', onScriptLoad);
      return () => existingScript.removeEventListener('load', onScriptLoad);
    }

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.setAttribute('data-leaflet-js', 'true');
    script.addEventListener('load', onScriptLoad);
    document.body.appendChild(script);
    return () => script.removeEventListener('load', onScriptLoad);
  }, []);

  const fetchClientPreferredLanguage = useCallback(
    async (supabase: SupabaseClient, userId: string): Promise<LangCode> => {
      const { data: clientRow, error } = await supabase
        .from('clients')
        .select('id, user_id, full_name, mobile_number, preferred_language')
        .eq('user_id', userId)
        .maybeSingle();

      if (error || !clientRow) return DEFAULT_LANGUAGE;

      setClientRecordId(String(clientRow.id));
      if (clientRow.full_name) setCustomerName(String(clientRow.full_name));
      if (clientRow.mobile_number) {
        setCustomerPhone(String(clientRow.mobile_number));
      }

      const dbLang = normalizeAppLanguage(clientRow.preferred_language);
      const cookieLang = readGoogleTranslateCookie();
      if (!cookieLang) {
        setLang(dbLang);
        persistLangLocal(dbLang);
      }
      return dbLang;
    },
    [persistLangLocal]
  );

  useEffect(() => {
    let active = true;

    const cookieLang = readGoogleTranslateCookie();
    const initialLang =
      cookieLang ??
      (() => {
        try {
          const saved = localStorage.getItem(STORAGE_LANG_KEY);
          return saved ? normalizeAppLanguage(saved) : DEFAULT_LANGUAGE;
        } catch {
          return DEFAULT_LANGUAGE;
        }
      })();

    setLang(initialLang);
    document.documentElement.lang = initialLang;
    document.documentElement.dir = initialLang === 'ar' ? 'rtl' : 'ltr';

    try {
      const savedTheme = localStorage.getItem('theme');
      if (savedTheme === 'light' || savedTheme === 'dark') setTheme(savedTheme);

      const savedProfile = localStorage.getItem(STORAGE_CLIENT_PROFILE_KEY);
      if (savedProfile) {
        const parsed = JSON.parse(savedProfile) as {
          full_name?: string;
          mobile_number?: string;
        };
        if (parsed.full_name) setCustomerName(parsed.full_name);
        if (parsed.mobile_number) setCustomerPhone(parsed.mobile_number);
      }
    } catch {
      // ignore
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const hydrateClientProfile = async (userId: string) => {
      if (!active) return;
      setClientUserId(userId);
      await fetchClientPreferredLanguage(supabase, userId);
    };

    void (async () => {
      try {
        const { data: authData } = await supabase.auth.getUser();
        const uid = authData?.user?.id;
        if (uid) await hydrateClientProfile(uid);
      } catch {
        // ignore
      }
    })();

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        const uid = session?.user?.id;
        if (uid) {
          void hydrateClientProfile(uid);
        } else {
          setClientUserId(null);
          setClientRecordId(null);
        }
      }
    );

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [fetchClientPreferredLanguage]);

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

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      const supabase = getSupabaseClient();
      const cleaned = await performFullSessionCleanupAndLogout(
        supabase,
        buildHomeRedirectUrl('logout'),
        { skipStaffRoutes: false }
      );
      if (!cleaned) {
        router.replace('/');
      }
    } finally {
      setLoggingOut(false);
    }
  };

  const fetchVisibleCatalog = useCallback(async (supabase: SupabaseClient) => {
    const now = new Date();
    const utcTodayStartIso = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
    ).toISOString();

    const [restRes, itemsRes, catsRes] = await Promise.all([
      supabase
        .from('restaurants')
        .select(
          'id, owner_id, name, slug, logo_url, currency_code, is_active, grace_period_started_at, working_hours, country_code, timezone, google_maps_url, latitude, longitude'
        )
        .eq('is_active', true)
        .neq('owner_id', PLATFORM_OWNER_ID)
        .or(
          `grace_period_started_at.is.null,grace_period_started_at.gt.${utcTodayStartIso}`
        )
        .order('name', { ascending: true }),
      supabase
        .from('menu_items')
        .select(
          'id, restaurant_id, category_id, category_key, price, price_label, is_available, translations'
        )
        .eq('is_available', true)
        .order('sort_order', { ascending: true }),
      supabase
        .from('menu_categories')
        .select('id, restaurant_id, category_key, title_i18n, is_active')
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
    ]);

    if (restRes.error) throw restRes.error;

    const visibleRestaurants = ((restRes.data ?? []) as RestaurantRow[]).filter(
      (r) => isRestaurantVisibleToCustomer(r, now)
    );
    const visibleIds = new Set(visibleRestaurants.map((r) => r.id));

    const visibleItems =
      !itemsRes.error && itemsRes.data
        ? (itemsRes.data as MenuItemSearchRow[]).filter((item) =>
            visibleIds.has(item.restaurant_id)
          )
        : [];

    const visibleCategories =
      !catsRes.error && catsRes.data
        ? (catsRes.data as MenuCategoryRow[]).filter((cat) =>
            visibleIds.has(cat.restaurant_id)
          )
        : [];

    return { visibleRestaurants, visibleItems, visibleCategories };
  }, []);

  const loadRestaurantsAndItems = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setLoadingRestaurants(true);
    try {
      const { data: authData } = await supabase.auth.getUser().catch(() => ({
        data: { user: null },
      }));
      if (authData?.user?.id) {
        await fetchClientPreferredLanguage(supabase, authData.user.id);
      }

      const { visibleRestaurants, visibleItems, visibleCategories } =
        await fetchVisibleCatalog(supabase);
      setRestaurants(visibleRestaurants);
      setMenuItems(visibleItems);
      setMenuCategories(visibleCategories);

      const firstCoord = visibleRestaurants
        .map((r) =>
          typeof r.latitude === 'number' && typeof r.longitude === 'number'
            ? { lat: r.latitude, lng: r.longitude }
            : parseCoordsFromMapsUrl(r.google_maps_url)
        )
        .find((c): c is LatLngPoint => Boolean(c));

      if (firstCoord) {
        setSearchCenter(firstCoord);
        setAppliedCenter(firstCoord);
      }
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Could not get GPS location. Please enable location.'
      );
    } finally {
      setLoadingRestaurants(false);
    }
  }, [fetchClientPreferredLanguage, fetchVisibleCatalog, notify]);

  useEffect(() => {
    void loadRestaurantsAndItems();
  }, [loadRestaurantsAndItems]);

  const handleNearMeClick = useCallback(() => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      notify('error', 'Geolocation is not supported on this browser.');
      return;
    }

    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };

        const supabase = getSupabaseClient();
        if (supabase) {
          try {
            const { data: authData } = await supabase.auth.getUser();
            if (authData?.user?.id) {
              await fetchClientPreferredLanguage(supabase, authData.user.id);
            }
            const { visibleRestaurants, visibleItems, visibleCategories } =
              await fetchVisibleCatalog(supabase);
            setRestaurants(visibleRestaurants);
            setMenuItems(visibleItems);
            setMenuCategories(visibleCategories);
          } catch {
            // keep existing verified state if transient error
          }
        }

        setGpsEnabled(true);
        setShowGpsNotice(false);
        setSearchCenter(coords);
        setAppliedCenter(coords);
        setAppliedRadiusMeters(searchRadiusMeters);
        setAppliedQuery(searchQuery);
        setRadiusFilterApplied(true);
        setLocatingGps(false);
        if (mapInstanceRef.current) {
          mapInstanceRef.current.setView([coords.lat, coords.lng], 14);
        }
      },
      () => {
        setLocatingGps(false);
        setShowGpsNotice(true);
        notify(
          'error',
          'Could not get GPS location. Please enable location.'
        );
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  }, [
    notify,
    searchRadiusMeters,
    searchQuery,
    fetchClientPreferredLanguage,
    fetchVisibleCatalog,
  ]);

  const handleSearchClick = async () => {
    const supabase = getSupabaseClient();
    setLoadingRestaurants(true);
    setSearchFocused(false);
    try {
      if (supabase) {
        const { data: authData } = await supabase.auth.getUser().catch(() => ({
          data: { user: null },
        }));
        if (authData?.user?.id) {
          await fetchClientPreferredLanguage(supabase, authData.user.id);
        }

        const { visibleRestaurants, visibleItems, visibleCategories } =
          await fetchVisibleCatalog(supabase);
        setRestaurants(visibleRestaurants);
        setMenuItems(visibleItems);
        setMenuCategories(visibleCategories);
      }

      setAppliedCenter(searchCenter);
      setAppliedRadiusMeters(searchRadiusMeters);
      setAppliedQuery(searchQuery);
      setRadiusFilterApplied(true);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Could not get GPS location. Please enable location.'
      );
    } finally {
      setLoadingRestaurants(false);
    }
  };

  const restaurantMap = useMemo(() => {
    const now = new Date();
    const map = new Map<string, RestaurantRow>();
    for (const r of restaurants) {
      if (isRestaurantVisibleToCustomer(r, now)) {
        map.set(r.id, r);
      }
    }
    return map;
  }, [restaurants]);

  const categoryMap = useMemo(() => {
    const map = new Map<string, MenuCategoryRow>();
    for (const c of menuCategories) {
      if (restaurantMap.has(c.restaurant_id)) {
        map.set(c.id, c);
      }
    }
    return map;
  }, [menuCategories, restaurantMap]);

  const searchSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) {
      return {
        matchedRestaurants: [] as RestaurantRow[],
        matchedDishes: [] as {
          item: MenuItemSearchRow;
          name: string;
          restaurant: RestaurantRow;
        }[],
      };
    }

    const now = new Date();
    const matchedRestaurants = restaurants
      .filter(
        (r) =>
          isRestaurantVisibleToCustomer(r, now) &&
          (r.name.toLowerCase().includes(q) ||
            (r.slug || '').toLowerCase().includes(q))
      )
      .slice(0, 5);

    const matchedDishes: {
      item: MenuItemSearchRow;
      name: string;
      restaurant: RestaurantRow;
    }[] = [];

    for (const item of menuItems) {
      const rest = restaurantMap.get(item.restaurant_id);
      if (!rest) continue;
      const dishName = pickDishName(item.translations, lang, item.category_key);
      const cat = item.category_id ? categoryMap.get(item.category_id) : null;
      const catTitle = cat
        ? pickCategoryTitle(cat.title_i18n, lang, cat.category_key)
        : '';

      const matches =
        dishName.toLowerCase().includes(q) ||
        catTitle.toLowerCase().includes(q) ||
        Object.values(item.translations ?? {}).some((tr) =>
          tr?.name?.toLowerCase().includes(q)
        );
      if (matches) {
        matchedDishes.push({ item, name: dishName, restaurant: rest });
        if (matchedDishes.length >= 6) break;
      }
    }

    return { matchedRestaurants, matchedDishes };
  }, [searchQuery, restaurants, menuItems, restaurantMap, categoryMap, lang]);

  const restaurantsMatchingDishQuery = useMemo(() => {
    const q = (radiusFilterApplied ? appliedQuery : searchQuery)
      .trim()
      .toLowerCase();
    if (!q) return new Set<string>();
    const ids = new Set<string>();
    for (const item of menuItems) {
      if (!restaurantMap.has(item.restaurant_id)) continue;
      const cat = item.category_id ? categoryMap.get(item.category_id) : null;
      const catMatch = cat
        ? Object.values(cat.title_i18n ?? {}).some((val) =>
            val?.toLowerCase().includes(q)
          )
        : false;
      const dishMatch = Object.values(item.translations ?? {}).some((tr) =>
        tr?.name?.toLowerCase().includes(q)
      );
      if (dishMatch || catMatch) ids.add(item.restaurant_id);
    }
    return ids;
  }, [
    menuItems,
    restaurantMap,
    categoryMap,
    radiusFilterApplied,
    appliedQuery,
    searchQuery,
  ]);

  const restaurantsWithMetrics = useMemo(() => {
    const now = new Date();
    const refPoint = radiusFilterApplied ? appliedCenter : searchCenter;
    return restaurants
      .filter((r) => isRestaurantVisibleToCustomer(r, now))
      .map((r) => {
        const coords =
          typeof r.latitude === 'number' && typeof r.longitude === 'number'
            ? { lat: r.latitude, lng: r.longitude }
            : parseCoordsFromMapsUrl(r.google_maps_url);

        const distanceMeters = coords
          ? haversineMeters(refPoint, coords)
          : null;

        return {
          ...r,
          coords,
          distanceMeters,
          openNow: isOpenNow(r.working_hours),
        };
      });
  }, [restaurants, radiusFilterApplied, appliedCenter, searchCenter]);

  const filteredRestaurants = useMemo(() => {
    const activeQuery = (radiusFilterApplied ? appliedQuery : searchQuery)
      .trim()
      .toLowerCase();

    return restaurantsWithMetrics
      .filter((r) => {
        const textMatch =
          !activeQuery ||
          r.name.toLowerCase().includes(activeQuery) ||
          (r.slug || '').toLowerCase().includes(activeQuery) ||
          r.country_code.toLowerCase().includes(activeQuery) ||
          restaurantsMatchingDishQuery.has(r.id);

        if (!textMatch) return false;

        if (radiusFilterApplied) {
          return (
            r.distanceMeters !== null && r.distanceMeters <= appliedRadiusMeters
          );
        }

        return true;
      })
      .sort((a, b) => {
        if (a.distanceMeters === null && b.distanceMeters === null) return 0;
        if (a.distanceMeters === null) return 1;
        if (b.distanceMeters === null) return -1;
        return a.distanceMeters - b.distanceMeters;
      });
  }, [
    restaurantsWithMetrics,
    radiusFilterApplied,
    appliedQuery,
    searchQuery,
    restaurantsMatchingDishQuery,
    appliedRadiusMeters,
  ]);

  useEffect(() => {
    if (!leafletReady || !mapContainerRef.current || !window.L) return;

    const L = window.L;
    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [searchCenter.lat, searchCenter.lng],
        zoom: 13,
        zoomControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: 'OpenStreetMap',
        maxZoom: 19,
      }).addTo(map);

      map.on('click', (e) => {
        setSearchCenter({ lat: e.latlng.lat, lng: e.latlng.lng });
      });

      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;

    if (!centerMarkerRef.current) {
      centerMarkerRef.current = L.circleMarker(
        [searchCenter.lat, searchCenter.lng],
        {
          radius: 8,
          color: '#ffffff',
          fillColor: '#4f46e5',
          fillOpacity: 1,
          weight: 2,
        }
      ).addTo(map);
    } else {
      centerMarkerRef.current.setLatLng([searchCenter.lat, searchCenter.lng]);
    }

    if (!circleLayerRef.current) {
      circleLayerRef.current = L.circle([searchCenter.lat, searchCenter.lng], {
        radius: searchRadiusMeters,
        color: '#6366f1',
        fillColor: '#6366f1',
        fillOpacity: 0.14,
        weight: 2,
      }).addTo(map);
    } else {
      circleLayerRef.current.setLatLng([searchCenter.lat, searchCenter.lng]);
      circleLayerRef.current.setRadius(searchRadiusMeters);
    }

    restaurantMarkersRef.current.forEach((m) => m.remove());
    restaurantMarkersRef.current = [];

    filteredRestaurants.forEach((r) => {
      if (!r.coords) return;
      const distText = formatDistance(r.distanceMeters);
      const marker = L.circleMarker([r.coords.lat, r.coords.lng], {
        radius: 6,
        color: '#ffffff',
        fillColor: '#10b981',
        fillOpacity: 0.95,
        weight: 2,
      })
        .addTo(map)
        .bindPopup(
          `<strong>${r.name}</strong>${distText ? `<br/>${distText}` : ''}`
        );
      restaurantMarkersRef.current.push(marker);
    });
  }, [
    leafletReady,
    searchCenter,
    searchRadiusMeters,
    filteredRestaurants,
    formatDistance,
  ]);

  useEffect(() => {
    return () => {
      restaurantMarkersRef.current.forEach((m) => m.remove());
      restaurantMarkersRef.current = [];
      circleLayerRef.current?.remove();
      circleLayerRef.current = null;
      centerMarkerRef.current?.remove();
      centerMarkerRef.current = null;
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
  }, []);

  const handleOpenProfileModal = async () => {
    setProfileModalOpen(true);
    const supabase = getSupabaseClient();
    if (!supabase) return;
    try {
      const { data: authData } = await supabase.auth.getUser();
      const uid = authData?.user?.id ?? clientUserId;
      if (uid) {
        setClientUserId(uid);
        await fetchClientPreferredLanguage(supabase, uid);
      }
    } catch {
      // ignore
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      persistLangLocal(lang);
      try {
        localStorage.setItem(
          STORAGE_CLIENT_PROFILE_KEY,
          JSON.stringify({
            full_name: customerName.trim(),
            mobile_number: customerPhone.trim(),
          })
        );
      } catch {
        // ignore
      }

      const supabase = getSupabaseClient();
      if (supabase) {
        const { data: authData } = await supabase.auth.getUser();
        const uid = authData?.user?.id ?? clientUserId;
        if (uid) {
          setClientUserId(uid);
          const { data, error } = await supabase
            .from('clients')
            .upsert(
              {
                user_id: uid,
                full_name: customerName.trim() || null,
                mobile_number: customerPhone.trim() || null,
                preferred_language: lang,
              },
              { onConflict: 'user_id' }
            )
            .select('id, preferred_language')
            .maybeSingle();

          if (error) throw error;
          if (data?.id) setClientRecordId(String(data.id));
          const verifiedLang = normalizeAppLanguage(data?.preferred_language);
          setLang(verifiedLang);
          persistLangLocal(verifiedLang);
        }
      }

      const prevCookieLang = readGoogleTranslateCookie() ?? DEFAULT_LANGUAGE;
      writeGoogleTranslateCookie(lang, {
        forceReload: prevCookieLang !== lang,
        explicitUserChange: prevCookieLang !== lang,
      });

      setProfileModalOpen(false);
      notify('success', 'Profile saved.');
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Please fill name, phone, date, and time.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const handleConfirmBooking = async (e: FormEvent) => {
    e.preventDefault();
    if (
      !bookingRestaurant ||
      !isRestaurantVisibleToCustomer(bookingRestaurant, new Date())
    ) {
      setBookingRestaurant(null);
      return;
    }

    if (
      !customerName.trim() ||
      !customerPhone.trim() ||
      !bookingDate ||
      !bookingTime
    ) {
      notify('error', 'Please fill name, phone, date, and time.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSubmittingBooking(true);
    try {
      const { data: freshRest, error: freshErr } = await supabase
        .from('restaurants')
        .select(
          'id, owner_id, name, slug, logo_url, currency_code, is_active, grace_period_started_at, working_hours, country_code, timezone, google_maps_url, latitude, longitude'
        )
        .eq('id', bookingRestaurant.id)
        .maybeSingle();

      if (
        freshErr ||
        !freshRest ||
        !isRestaurantVisibleToCustomer(freshRest as RestaurantRow, new Date())
      ) {
        setBookingRestaurant(null);
        await loadRestaurantsAndItems();
        return;
      }

      const reservedAtIso = new Date(
        `${bookingDate}T${bookingTime}:00`
      ).toISOString();

      const { error } = await supabase.from('reservations').insert({
        restaurant_id: bookingRestaurant.id,
        client_id: clientRecordId || null,
        guest_name: customerName.trim(),
        guest_phone: customerPhone.trim(),
        party_size: Math.max(1, Number(bookingGuests) || 2),
        reserved_at: reservedAtIso,
        status: 'pending',
        notes: bookingNote.trim() || null,
      });

      if (error) throw error;

      try {
        localStorage.setItem(
          STORAGE_CLIENT_PROFILE_KEY,
          JSON.stringify({
            full_name: customerName.trim(),
            mobile_number: customerPhone.trim(),
          })
        );
      } catch {
        // ignore
      }

      setBookingNote('');
      setBookingRestaurant(null);
      notify('success', 'Your reservation has been saved.');
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Please fill name, phone, date, and time.'
      );
    } finally {
      setSubmittingBooking(false);
    }
  };

  const hasSuggestions =
    searchFocused &&
    searchQuery.trim().length > 0 &&
    (searchSuggestions.matchedRestaurants.length > 0 ||
      searchSuggestions.matchedDishes.length > 0);

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      lang={lang}
      data-googtrans-cookie={GOOGTRANS_COOKIE}
      data-lang-bridge={String(Boolean(getSupabaseClient() as unknown as SupabaseLikeClient))}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } min-h-dvh w-full overflow-x-clip bg-[rgb(var(--bg))] text-[rgb(var(--fg))] flex flex-col`}
    >
      <div className="w-full max-w-7xl mx-auto flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-[rgb(var(--panel)/0.95)] backdrop-blur-xl border-b border-[rgb(var(--line)/0.1)] px-4 sm:px-6 py-3.5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white shrink-0 shadow-md shadow-indigo-600/25">
                <UtensilsCrossed className="w-4 h-4" aria-hidden />
              </div>
              <h1 className="text-sm sm:text-base font-black truncate">
                Restaurant Platforms
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleOpenProfileModal}
                aria-label="Profile"
                title="Profile"
                className="h-9 px-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--fg))] hover:border-indigo-500/50 transition cursor-pointer shrink-0"
              >
                <User className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden />
                <span className="hidden sm:inline">Profile</span>
              </button>

              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label="Theme"
                title="Theme"
                className="w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4" aria-hidden />
                ) : (
                  <Moon className="w-4 h-4" aria-hidden />
                )}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                aria-label="Logout"
                title="Logout"
                className="h-9 px-3 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center gap-1.5 text-xs font-bold text-rose-400 hover:bg-rose-500/20 transition cursor-pointer shrink-0 disabled:opacity-60"
              >
                {loggingOut ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                ) : (
                  <LogOut className="w-4 h-4 shrink-0" aria-hidden />
                )}
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div ref={searchBoxRef} className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-[rgb(var(--muted))] absolute top-1/2 -translate-y-1/2 start-3.5 pointer-events-none"
                aria-hidden
              />
              <input
                type="search"
                value={searchQuery}
                onFocus={() => setSearchFocused(true)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  setSearchFocused(true);
                  if (!radiusFilterApplied) setAppliedQuery(val);
                }}
                placeholder="Search dish or restaurant..."
                className="w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl ps-10 pe-9 py-2.5 text-xs sm:text-sm font-semibold text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/70 focus:outline-none focus:border-indigo-500/60"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setAppliedQuery('');
                    setSearchFocused(false);
                  }}
                  aria-label="Clear search"
                  title="Clear search"
                  className="absolute top-1/2 -translate-y-1/2 end-3 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>
              )}

              {hasSuggestions && (
                <div className="absolute top-full mt-1.5 inset-x-0 z-40 rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] shadow-2xl max-h-72 overflow-y-auto p-2.5 space-y-2.5">
                  {searchSuggestions.matchedRestaurants.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2 py-0.5 text-[10px] font-black uppercase text-indigo-400">
                        Restaurants
                      </div>
                      {searchSuggestions.matchedRestaurants.map((rest) => (
                        <button
                          key={rest.id}
                          type="button"
                          onClick={() => {
                            setSearchQuery(rest.name);
                            setAppliedQuery(rest.name);
                            setSearchFocused(false);
                          }}
                          className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-[rgb(var(--panel-2))] text-start text-xs font-bold cursor-pointer"
                        >
                          <span className="truncate">{rest.name}</span>
                          <span className="text-[10px] text-[rgb(var(--muted))] shrink-0">
                            {rest.country_code}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {searchSuggestions.matchedDishes.length > 0 && (
                    <div className="space-y-1">
                      <div className="px-2 py-0.5 text-[10px] font-black uppercase text-emerald-400">
                        Dishes
                      </div>
                      {searchSuggestions.matchedDishes.map(
                        ({ item, name, restaurant }) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setSearchFocused(false);
                              window.open(
                                `/restaurant-menu/${encodeURIComponent(
                                  restaurant.id
                                )}`,
                                '_blank',
                                'noopener,noreferrer'
                              );
                            }}
                            className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-[rgb(var(--panel-2))] text-start cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="text-xs font-black truncate">
                                {name}
                              </div>
                              <div className="text-[10px] text-[rgb(var(--muted))] truncate">
                                {restaurant.name}
                              </div>
                            </div>
                            <span className="text-[11px] font-extrabold text-indigo-400 tabular-nums shrink-0">
                              {item.price_label?.trim() ||
                                `${Number(item.price).toFixed(2)} ${
                                  restaurant.currency_code
                                }`}
                            </span>
                          </button>
                        )
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={handleNearMeClick}
              disabled={locatingGps}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer shrink-0 shadow-md shadow-indigo-600/25 disabled:opacity-60"
            >
              {locatingGps ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
              ) : (
                <Navigation className="w-4 h-4" aria-hidden />
              )}
              <span>{locatingGps ? 'Locating...' : 'Restaurants near me'}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 py-5 pb-10 space-y-5 min-w-0">
          {!gpsEnabled && showGpsNotice && (
            <div
              role="alert"
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs font-bold border bg-indigo-500/12 border-indigo-500/30 text-indigo-300"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Navigation
                  className="w-4 h-4 shrink-0 text-indigo-400"
                  aria-hidden
                />
                <span className="leading-snug">
                  Please enable GPS so distance and nearby search work smoothly.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={handleNearMeClick}
                  disabled={locatingGps}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                >
                  Enable GPS
                </button>
                <button
                  type="button"
                  onClick={() => setShowGpsNotice(false)}
                  aria-label="Dismiss"
                  title="Dismiss"
                  className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>
              </div>
            </div>
          )}

          {banner && (
            <div
              role="status"
              className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-bold border ${
                banner.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/25 text-rose-400'
              }`}
            >
              {banner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
              )}
              <span className="break-words">{banner.text}</span>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <section className="lg:col-span-5 lg:sticky lg:top-28 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-4 space-y-3.5 shadow-sm min-w-0">
              <div className="flex items-center gap-2 text-xs text-[rgb(var(--muted))] font-bold">
                <Crosshair
                  className="w-4 h-4 text-indigo-400 shrink-0"
                  aria-hidden
                />
                <span className="leading-snug">
                  Tap on the map to pick another place, then press Search
                </span>
              </div>

              <div
                ref={mapContainerRef}
                className="w-full h-56 sm:h-64 rounded-xl overflow-hidden border border-[rgb(var(--line)/0.12)] bg-[rgb(var(--panel-2))] z-10"
              />

              <div className="space-y-1.5 pt-0.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 font-black">
                    <SlidersHorizontal
                      className="w-3.5 h-3.5 text-indigo-400"
                      aria-hidden
                    />
                    <span>Search Range:</span>
                    <span className="text-indigo-400 tabular-nums">
                      {formatDistance(searchRadiusMeters)}
                    </span>
                  </span>
                  <span className="text-[11px] font-bold text-[rgb(var(--muted))] tabular-nums">
                    100m – 50km
                  </span>
                </div>

                <input
                  type="range"
                  min={MIN_RADIUS_METERS}
                  max={MAX_RADIUS_METERS}
                  step={100}
                  value={searchRadiusMeters}
                  onChange={(e) => setSearchRadiusMeters(Number(e.target.value))}
                  aria-label="Search Range"
                  className="w-full accent-indigo-600 cursor-pointer"
                />

                <div className="flex items-center justify-between text-[11px] font-bold text-[rgb(var(--muted))] tabular-nums">
                  <span>100 m</span>
                  <span>50 km</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                <span className="text-xs text-[rgb(var(--muted))] font-semibold truncate tabular-nums">
                  Search Pin: {searchCenter.lat.toFixed(4)},{' '}
                  {searchCenter.lng.toFixed(4)}
                </span>

                <button
                  type="button"
                  onClick={handleSearchClick}
                  disabled={loadingRestaurants}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer shrink-0 shadow-md shadow-indigo-600/25 disabled:opacity-60"
                >
                  {loadingRestaurants ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Search className="w-3.5 h-3.5" aria-hidden />
                  )}
                  <span>Search</span>
                </button>
              </div>
            </section>

            <section className="lg:col-span-7 space-y-3.5 min-w-0">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <span className="text-xs font-black text-[rgb(var(--muted))] uppercase tracking-wider">
                  Restaurant Platforms
                </span>
                <span className="text-xs font-bold text-[rgb(var(--muted))] tabular-nums">
                  {filteredRestaurants.length} restaurants
                </span>
              </div>

              {loadingRestaurants ? (
                <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-10 flex items-center justify-center gap-2.5 text-xs sm:text-sm font-bold text-[rgb(var(--muted))]">
                  <Loader2
                    className="w-4 h-4 animate-spin text-indigo-400"
                    aria-hidden
                  />
                  <span>Loading restaurants...</span>
                </div>
              ) : filteredRestaurants.length === 0 ? (
                <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-10 text-center text-xs sm:text-sm text-[rgb(var(--muted))]">
                  No restaurants found in this range.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                  {filteredRestaurants.map((rest) => {
                    const distLabel = formatDistance(rest.distanceMeters);
                    return (
                      <article
                        key={rest.id}
                        className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-4 flex flex-col justify-between gap-3.5 min-w-0"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          {rest.logo_url ? (
                            <img
                              src={rest.logo_url}
                              alt={rest.name}
                              className="w-12 h-12 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
                            />
                          ) : (
                            <div className="w-12 h-12 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                              <UtensilsCrossed
                                className="w-5 h-5 text-indigo-400"
                                aria-hidden
                              />
                            </div>
                          )}

                          <div className="min-w-0 flex-1 space-y-1.5">
                            <h2 className="text-sm font-black truncate">
                              {rest.name}
                            </h2>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {distLabel && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-[11px] font-black tabular-nums">
                                  <MapPin className="w-3 h-3" aria-hidden />
                                  <span>{distLabel}</span>
                                </span>
                              )}
                              {rest.openNow !== null && (
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold ${
                                    rest.openNow
                                      ? 'bg-indigo-500/15 text-indigo-400'
                                      : 'bg-rose-500/15 text-rose-400'
                                  }`}
                                >
                                  <Clock className="w-3 h-3" aria-hidden />
                                  <span>{rest.openNow ? 'Open' : 'Closed'}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setBookingRestaurant(rest)}
                            className="py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer inline-flex items-center justify-center gap-1.5 min-w-0"
                          >
                            <CalendarPlus
                              className="w-3.5 h-3.5 shrink-0"
                              aria-hidden
                            />
                            <span className="truncate">Book</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              window.open(
                                `/restaurant-menu/${encodeURIComponent(
                                  rest.id
                                )}`,
                                '_blank',
                                'noopener,noreferrer'
                              );
                            }}
                            className="py-2.5 px-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-xs font-bold transition cursor-pointer inline-flex items-center justify-center gap-1.5 min-w-0"
                          >
                            <BookOpen
                              className="w-3.5 h-3.5 text-indigo-400 shrink-0"
                              aria-hidden
                            />
                            <span className="truncate">View Menu</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </main>
      </div>

      {profileModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setProfileModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 relative shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setProfileModalOpen(false)}
              aria-label="Close"
              className="absolute top-5 end-5 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <h3 className="text-base font-black pe-10">Profile</h3>

            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <div className="notranslate" translate="no">
                <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  <Globe className="w-3.5 h-3.5 text-indigo-400" aria-hidden />
                  <span>Display Language</span>
                </label>
                <select
                  value={lang}
                  onChange={(e) => {
                    const next = normalizeAppLanguage(e.target.value);
                    applySharedLanguage(next, { reload: false });
                  }}
                  className={inputCls}
                >
                  {SUPPORTED_LANGUAGES.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.nativeLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  Customer Name
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  <Phone className="w-3.5 h-3.5 text-indigo-400" aria-hidden />
                  <span>Phone Number</span>
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className={inputCls}
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-black cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {savingProfile && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>Save</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {bookingRestaurant && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setBookingRestaurant(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-6 relative shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setBookingRestaurant(null)}
              aria-label="Close"
              className="absolute top-5 end-5 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="pe-10 flex items-center gap-3 min-w-0">
              {bookingRestaurant.logo_url ? (
                <img
                  src={bookingRestaurant.logo_url}
                  alt={bookingRestaurant.name}
                  className="w-11 h-11 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                  <UtensilsCrossed
                    className="w-5 h-5 text-indigo-400"
                    aria-hidden
                  />
                </div>
              )}

              <div className="min-w-0">
                <h3 className="text-base font-black truncate">
                  Reserve a Table
                </h3>
                <p className="text-xs text-[rgb(var(--muted))] font-bold truncate">
                  {bookingRestaurant.name}
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmBooking} className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  Customer Name
                </label>
                <input
                  required
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  Phone Number
                </label>
                <input
                  required
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                    Reservation Date
                  </label>
                  <input
                    required
                    type="date"
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                    Time
                  </label>
                  <input
                    required
                    type="time"
                    value={bookingTime}
                    onChange={(e) => setBookingTime(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  Guests
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  max={50}
                  value={bookingGuests}
                  onChange={(e) =>
                    setBookingGuests(Math.max(1, Number(e.target.value)))
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  Note
                </label>
                <textarea
                  rows={2}
                  value={bookingNote}
                  onChange={(e) => setBookingNote(e.target.value)}
                  placeholder="Write a note..."
                  className={inputCls}
                />
              </div>

              <button
                type="submit"
                disabled={submittingBooking}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs sm:text-sm font-black cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {submittingBooking && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>Confirm Booking</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}