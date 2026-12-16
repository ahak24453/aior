'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  type FormEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Settings,
  Save,
  Moon,
  Sun,
  MapPin,
  Clock,
  Globe,
  Coins,
  Radar,
  Timer,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Info,
  ExternalLink,
} from 'lucide-react';
import MenuImageUploader from '@/components/MenuImageUploader';
import {
  extractCoordsFromMapsUrl,
  isAllowedGoogleMapsUrl,
  normalizeGoogleMapsUrlToCoordsLink,
  type ParsedCoords,
} from '@/lib/googleMaps';

type WeekDayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

interface DayWorkingHours {
  open: string;
  close: string;
  is_open: boolean;
}

type WorkingHoursMap = Record<WeekDayKey, DayWorkingHours>;

interface RestaurantRow {
  id: string;
  owner_id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  currency_code: string;
  is_active: boolean;
  working_hours: unknown;
  checkin_checkout_range_meters: number;
  country_code: string;
  timezone: string;
  google_maps_url: string | null;
  latitude: number | null;
  longitude: number | null;
  updated_at?: string;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const DEFAULT_WORKING_HOURS: WorkingHoursMap = {
  monday: { open: '09:00', close: '22:00', is_open: true },
  tuesday: { open: '09:00', close: '22:00', is_open: true },
  wednesday: { open: '09:00', close: '22:00', is_open: true },
  thursday: { open: '09:00', close: '23:00', is_open: true },
  friday: { open: '09:00', close: '23:00', is_open: true },
  saturday: { open: '10:00', close: '23:00', is_open: true },
  sunday: { open: '10:00', close: '22:00', is_open: false },
};

const ORDERED_DAYS: { key: WeekDayKey; ar: string; en: string }[] = [
  { key: 'monday', ar: 'الإثنين', en: 'Monday' },
  { key: 'tuesday', ar: 'الثلاثاء', en: 'Tuesday' },
  { key: 'wednesday', ar: 'الأربعاء', en: 'Wednesday' },
  { key: 'thursday', ar: 'الخميس', en: 'Thursday' },
  { key: 'friday', ar: 'الجمعة', en: 'Friday' },
  { key: 'saturday', ar: 'السبت', en: 'Saturday' },
  { key: 'sunday', ar: 'الأحد', en: 'Sunday' },
];

const COUNTRIES: {
  code: string;
  ar: string;
  en: string;
  defaultCurrency: string;
  defaultTimezone: string;
}[] = [
  {
    code: 'MA',
    ar: 'المغرب',
    en: 'Morocco',
    defaultCurrency: 'MAD',
    defaultTimezone: 'Africa/Casablanca',
  },
  {
    code: 'SA',
    ar: 'السعودية',
    en: 'Saudi Arabia',
    defaultCurrency: 'SAR',
    defaultTimezone: 'Asia/Riyadh',
  },
  {
    code: 'AE',
    ar: 'الإمارات',
    en: 'UAE',
    defaultCurrency: 'AED',
    defaultTimezone: 'Asia/Dubai',
  },
  {
    code: 'EG',
    ar: 'مصر',
    en: 'Egypt',
    defaultCurrency: 'EGP',
    defaultTimezone: 'Africa/Cairo',
  },
  {
    code: 'QA',
    ar: 'قطر',
    en: 'Qatar',
    defaultCurrency: 'QAR',
    defaultTimezone: 'Asia/Qatar',
  },
  {
    code: 'KW',
    ar: 'الكويت',
    en: 'Kuwait',
    defaultCurrency: 'KWD',
    defaultTimezone: 'Asia/Kuwait',
  },
  {
    code: 'JO',
    ar: 'الأردن',
    en: 'Jordan',
    defaultCurrency: 'JOD',
    defaultTimezone: 'Asia/Amman',
  },
  {
    code: 'FR',
    ar: 'فرنسا',
    en: 'France',
    defaultCurrency: 'EUR',
    defaultTimezone: 'Europe/Paris',
  },
  {
    code: 'ES',
    ar: 'إسبانيا',
    en: 'Spain',
    defaultCurrency: 'EUR',
    defaultTimezone: 'Europe/Madrid',
  },
  {
    code: 'GB',
    ar: 'المملكة المتحدة',
    en: 'United Kingdom',
    defaultCurrency: 'GBP',
    defaultTimezone: 'Europe/London',
  },
  {
    code: 'US',
    ar: 'الولايات المتحدة',
    en: 'United States',
    defaultCurrency: 'USD',
    defaultTimezone: 'America/New_York',
  },
  {
    code: 'PE',
    ar: 'البيرو',
    en: 'Peru',
    defaultCurrency: 'PEN',
    defaultTimezone: 'America/Lima',
  },
];

const CURRENCIES: { code: string; label: string }[] = [
  { code: 'MAD', label: 'MAD — درهم مغربي' },
  { code: 'USD', label: 'USD — US Dollar' },
  { code: 'EUR', label: 'EUR — Euro' },
  { code: 'SAR', label: 'SAR — ريال سعودي' },
  { code: 'AED', label: 'AED — درهم إماراتي' },
  { code: 'GBP', label: 'GBP — British Pound' },
  { code: 'QAR', label: 'QAR — ريال قطري' },
  { code: 'KWD', label: 'KWD — دينار كويتي' },
  { code: 'EGP', label: 'EGP — جنيه مصري' },
  { code: 'JOD', label: 'JOD — دينار أردني' },
  { code: 'PEN', label: 'PEN — Sol Peruano' },
];

const TIMEZONES: { value: string; label: string }[] = [
  { value: 'Africa/Casablanca', label: 'Africa/Casablanca (GMT+1)' },
  { value: 'Asia/Riyadh', label: 'Asia/Riyadh (GMT+3)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GMT+4)' },
  { value: 'Africa/Cairo', label: 'Africa/Cairo (GMT+2)' },
  { value: 'Asia/Qatar', label: 'Asia/Qatar (GMT+3)' },
  { value: 'Asia/Kuwait', label: 'Asia/Kuwait (GMT+3)' },
  { value: 'Asia/Amman', label: 'Asia/Amman (GMT+3)' },
  { value: 'Europe/Paris', label: 'Europe/Paris (CET)' },
  { value: 'Europe/Madrid', label: 'Europe/Madrid (CET)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'America/New_York', label: 'America/New_York (EST)' },
  { value: 'America/Lima', label: 'America/Lima (PET -5)' },
  { value: 'UTC', label: 'UTC (GMT+0)' },
];

function normalizeWorkingHours(raw: unknown): WorkingHoursMap {
  const base: WorkingHoursMap = {
    monday: { ...DEFAULT_WORKING_HOURS.monday },
    tuesday: { ...DEFAULT_WORKING_HOURS.tuesday },
    wednesday: { ...DEFAULT_WORKING_HOURS.wednesday },
    thursday: { ...DEFAULT_WORKING_HOURS.thursday },
    friday: { ...DEFAULT_WORKING_HOURS.friday },
    saturday: { ...DEFAULT_WORKING_HOURS.saturday },
    sunday: { ...DEFAULT_WORKING_HOURS.sunday },
  };
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, Record<string, unknown>>;
  ORDERED_DAYS.forEach(({ key }) => {
    const entry = obj[key];
    if (entry && typeof entry === 'object') {
      base[key] = {
        open:
          typeof entry.open === 'string' && entry.open
            ? entry.open.slice(0, 5)
            : base[key].open,
        close:
          typeof entry.close === 'string' && entry.close
            ? entry.close.slice(0, 5)
            : base[key].close,
        is_open:
          typeof entry.is_open === 'boolean'
            ? entry.is_open
            : base[key].is_open,
      };
    }
  });
  return base;
}

function formatLocalTimeInZone(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return '--:--:--';
  }
}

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
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  g.__allinone_supabase__ = client;
  return client;
}

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition';

export default function RestaurantSettingsPage() {
  const params = useParams<{ id?: string; ID?: string }>();
  const pathname = usePathname();
  const router = useRouter();

  const routeParamId = useMemo(() => {
    const paramId = params?.id ?? params?.ID;
    if (typeof paramId === 'string' && paramId.trim()) {
      return decodeURIComponent(paramId.trim());
    }
    const match = pathname?.match(/\/admin\/([^/]+)\/settings/);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, params?.ID, pathname]);

  const [restaurantUuid, setRestaurantUuid] = useState<string>('');
  const [restaurantSlug, setRestaurantSlug] = useState<string | null>(null);
  const [ownerId, setOwnerId] = useState<string | null>(null);

  const activeRestaurantId = restaurantUuid || routeParamId;

  const [rtl, setRtl] = useState(true);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [name, setName] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [googleMapsUrl, setGoogleMapsUrl] = useState('');
  const [coords, setCoords] = useState<ParsedCoords | null>(null);

  const [countryCode, setCountryCode] = useState('MA');
  const [currencyCode, setCurrencyCode] = useState('MAD');
  const [timezone, setTimezone] = useState('Africa/Casablanca');
  const [liveLocalClock, setLiveLocalClock] = useState<string>('');
  const [checkinRangeMeters, setCheckinRangeMeters] = useState<string>('150');
  const [workingHours, setWorkingHours] = useState<WorkingHoursMap>(
    normalizeWorkingHours(DEFAULT_WORKING_HOURS)
  );

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resolvingMaps, setResolvingMaps] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    try {
      const savedTheme =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      setTheme(savedTheme);
      const docDir = document.documentElement.dir;
      if (docDir === 'ltr') setRtl(false);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user?.id) {
        setFeedback((cur) =>
          cur?.text.includes('sign in') || cur?.text.includes('تسجيل الدخول')
            ? null
            : cur
        );
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const updateClock = () => setLiveLocalClock(formatLocalTimeInZone(timezone));
    updateClock();
    const id = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(id);
  }, [timezone]);

  const toggleTheme = () => {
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

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  }, []);

  const resolveMapsLink = useCallback(
    async (
      raw: string
    ): Promise<{ url: string | null; coords: ParsedCoords | null }> => {
      const trimmed = raw.trim();
      if (!trimmed) {
        setCoords(null);
        return { url: null, coords: null };
      }

      if (!isAllowedGoogleMapsUrl(trimmed)) {
        throw new Error(
          rtl
            ? 'يرجى إدخال رابط Google Maps صحيح.'
            : 'Please enter a valid Google Maps link.'
        );
      }

      const immediateCoords = extractCoordsFromMapsUrl(trimmed);
      if (immediateCoords) {
        setCoords(immediateCoords);
      }

      setResolvingMaps(true);
      try {
        const normalized = await normalizeGoogleMapsUrlToCoordsLink(trimmed);
        const nextUrl = normalized.url || trimmed;
        const resolvedCoords =
          normalized.coords ?? extractCoordsFromMapsUrl(nextUrl);

        setGoogleMapsUrl(nextUrl);
        setCoords(resolvedCoords);
        return { url: nextUrl, coords: resolvedCoords };
      } finally {
        setResolvingMaps(false);
      }
    },
    [rtl]
  );

  const loadSettings = useCallback(async () => {
    if (!routeParamId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase is not configured.');
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      let query = supabase
        .from('restaurants')
        .select(
          'id, owner_id, slug, name, logo_url, currency_code, is_active, working_hours, checkin_checkout_range_meters, country_code, timezone, google_maps_url, latitude, longitude, updated_at'
        );

      query = UUID_RE.test(routeParamId)
        ? query.eq('id', routeParamId)
        : query.eq('slug', routeParamId);

      const { data, error } = await query.maybeSingle();
      if (error) throw error;

      if (!data) {
        setRestaurantUuid('');
        notify(
          'error',
          rtl
            ? 'تعذر العثور على المطعم في قاعدة البيانات.'
            : 'Restaurant record not found.'
        );
        return;
      }

      const row = data as RestaurantRow;
      setRestaurantUuid(String(row.id));
      setRestaurantSlug(row.slug ?? null);
      setOwnerId(row.owner_id ?? null);

      setName(typeof row.name === 'string' ? row.name : '');
      setLogoUrl(typeof row.logo_url === 'string' ? row.logo_url : null);

      const mapsVal =
        typeof row.google_maps_url === 'string' ? row.google_maps_url : '';
      setGoogleMapsUrl(mapsVal);

      if (
        typeof row.latitude === 'number' &&
        typeof row.longitude === 'number' &&
        Number.isFinite(row.latitude) &&
        Number.isFinite(row.longitude)
      ) {
        setCoords({ lat: row.latitude, lng: row.longitude });
      } else {
        setCoords(extractCoordsFromMapsUrl(mapsVal));
      }

      const nextCountry =
        typeof row.country_code === 'string' && row.country_code
          ? row.country_code
          : 'MA';
      setCountryCode(nextCountry);

      const matchedCountry = COUNTRIES.find((c) => c.code === nextCountry);
      setCurrencyCode(
        typeof row.currency_code === 'string' && row.currency_code
          ? row.currency_code
          : matchedCountry?.defaultCurrency || 'MAD'
      );
      setTimezone(
        typeof row.timezone === 'string' && row.timezone
          ? row.timezone
          : matchedCountry?.defaultTimezone || 'Africa/Casablanca'
      );
      setCheckinRangeMeters(
        String(row.checkin_checkout_range_meters ?? 150)
      );
      setWorkingHours(normalizeWorkingHours(row.working_hours));
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to load settings.'
      );
    } finally {
      setLoading(false);
    }
  }, [routeParamId, rtl, notify]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleCountryChange = (nextCode: string) => {
    setCountryCode(nextCode);
    const matched = COUNTRIES.find((c) => c.code === nextCode);
    if (matched) {
      setCurrencyCode(matched.defaultCurrency);
      setTimezone(matched.defaultTimezone);
    }
  };

  const updateDayHour = (
    day: WeekDayKey,
    patch: Partial<DayWorkingHours>
  ) => {
    setWorkingHours((prev) => ({
      ...prev,
      [day]: {
        ...prev[day],
        ...patch,
      },
    }));
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase client is unavailable.');
      return;
    }

    const targetId = restaurantUuid || routeParamId;
    if (!targetId || !UUID_RE.test(targetId)) {
      notify(
        'error',
        rtl ? 'معرف المطعم غير صالح.' : 'Invalid restaurant ID.'
      );
      return;
    }

    if (!name.trim()) {
      notify(
        'error',
        rtl ? 'يرجى إدخال اسم المطعم.' : 'Please enter restaurant name.'
      );
      return;
    }

    const parsedRange = Number(checkinRangeMeters);
    if (
      !Number.isInteger(parsedRange) ||
      parsedRange <= 0 ||
      parsedRange > 10000
    ) {
      notify(
        'error',
        rtl
          ? 'نطاق Check in-out يجب أن يكون عدداً صحيحاً بين 1 و 10000 متر.'
          : 'Check in-out range must be an integer between 1 and 10000 meters.'
      );
      return;
    }

    setSaving(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const userId =
        session?.user?.id ?? (await supabase.auth.getUser()).data.user?.id;

      if (!userId) {
        throw new Error(
          rtl
            ? 'يجب تسجيل الدخول أولاً لحفظ إعدادات المطعم.'
            : 'Please sign in first to save restaurant settings.'
        );
      }

      if (ownerId && ownerId !== userId) {
        throw new Error(
          rtl
            ? 'ليس لديك صلاحية تعديل إعدادات هذا المطعم.'
            : 'You are not the owner of this restaurant.'
        );
      }

      const { url: normalizedMapsUrl, coords: resolvedCoords } =
        await resolveMapsLink(googleMapsUrl);

      const updatePayload: {
        name: string;
        logo_url: string | null;
        google_maps_url: string | null;
        latitude: number | null;
        longitude: number | null;
        country_code: string;
        currency_code: string;
        timezone: string;
        checkin_checkout_range_meters: number;
        working_hours: WorkingHoursMap;
      } = {
        name: name.trim(),
        logo_url: logoUrl || null,
        google_maps_url: normalizedMapsUrl,
        latitude: resolvedCoords ? resolvedCoords.lat : null,
        longitude: resolvedCoords ? resolvedCoords.lng : null,
        country_code: countryCode,
        currency_code: currencyCode,
        timezone,
        checkin_checkout_range_meters: parsedRange,
        working_hours: workingHours,
      };

      const { data: updatedRows, error } = await supabase
        .from('restaurants')
        .update(updatePayload)
        .eq('id', targetId)
        .eq('owner_id', userId)
        .select('id');

      if (error) throw error;
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error(
          rtl
            ? 'لم يتم حفظ التعديلات (تحقق من صلاحيات RLS على جدول restaurants).'
            : 'No row updated (check RLS policies on public.restaurants).'
        );
      }

      notify(
        'success',
        resolvedCoords
          ? rtl
            ? 'تم حفظ الإعدادات والإحداثيات في قاعدة البيانات بنجاح.'
            : 'Settings and coordinates saved to database.'
          : rtl
          ? 'تم حفظ الإعدادات في قاعدة البيانات بنجاح.'
          : 'Restaurant settings saved to database.'
      );
      await loadSettings();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to save settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:244 245 248; --fg:10 12 20; --muted:92 100 112; --line:0 0 0; }
        .dark { --bg:5 6 10; --panel:11 13 20; --panel-2:15 17 25; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
      `}</style>

      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.88)] backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-3 sm:px-6 h-16 sm:h-20 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => router.push(`/admin/${routeParamId}`)}
              className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" aria-hidden />
              <span>{rtl ? 'رجوع' : 'Back'}</span>
            </button>

            <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-600/25 shrink-0">
              <Settings className="w-4 h-4 text-white" aria-hidden />
            </div>

            <div className="min-w-0 leading-[1.25]">
              <h1 className="text-sm sm:text-base font-black truncate">
                {rtl ? 'إعدادات المطعم' : 'Restaurant Settings'}
              </h1>
              <p className="text-[10px] text-[rgb(var(--muted))] font-mono truncate">
                {restaurantSlug ? `${restaurantSlug} • ` : ''}
                {activeRestaurantId}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setRtl((prev) => !prev)}
              className="px-2.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-black cursor-pointer"
            >
              {rtl ? 'EN' : 'AR'}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-9 h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer"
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

      <main className="max-w-4xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6">
        {feedback && (
          <div
            role="status"
            className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-bold border ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {loading ? (
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-12 flex items-center justify-center gap-3 text-sm font-bold text-[rgb(var(--muted))]">
            <Loader2
              className="w-5 h-5 animate-spin text-indigo-500"
              aria-hidden
            />
            <span>
              {rtl ? 'جاري تحميل الإعدادات...' : 'Loading settings...'}
            </span>
          </div>
        ) : (
          <form onSubmit={handleSave} className="space-y-6">
            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-black">
                {rtl ? 'الهوية الأساسية' : 'Basic Identity'}
              </h2>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  {rtl ? 'اسم المطعم' : 'Restaurant Name'}
                </label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={rtl ? 'أدخل اسم المطعم' : 'Enter restaurant name'}
                  className={inputCls}
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-bold text-[rgb(var(--muted))]">
                  {rtl ? 'اللوغو' : 'Logo'}
                </label>
                <div className="flex items-start gap-2 p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 text-xs font-bold text-indigo-400">
                  <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                  <span>
                    {rtl
                      ? 'تنبيه: يجب أن يكون اللوغو مربعاً بصيغة JPG أو دائرياً بصيغة PNG.'
                      : 'Notice: Logo must be square in JPG format or circular in PNG format.'}
                  </span>
                </div>
                <MenuImageUploader
                  restaurantId={activeRestaurantId}
                  currentImageUrl={logoUrl}
                  onImageChange={setLogoUrl}
                  rtl={rtl}
                />
              </div>
            </section>

            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-sm font-black">
                  {rtl
                    ? 'المنطقة والعملة والوقت المحلي ونطاق الحضور'
                    : 'Region, Currency, Local Time & Range'}
                </h2>
                <span className="text-xs font-mono font-bold px-3 py-1 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] text-indigo-400 tabular-nums">
                  {rtl ? 'الوقت المحلي:' : 'Local Time:'} {liveLocalClock}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                    <Globe className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
                    <span>{rtl ? 'البلد' : 'Country'}</span>
                  </label>
                  <select
                    value={countryCode}
                    onChange={(e) => handleCountryChange(e.target.value)}
                    className={inputCls}
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {rtl ? c.ar : c.en}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                    <Coins className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
                    <span>{rtl ? 'العملة' : 'Currency'}</span>
                  </label>
                  <select
                    value={currencyCode}
                    onChange={(e) => setCurrencyCode(e.target.value)}
                    className={inputCls}
                  >
                    {CURRENCIES.map((curr) => (
                      <option key={curr.code} value={curr.code}>
                        {curr.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                    <Timer className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
                    <span>{rtl ? 'الوقت المحلي' : 'Local Timezone'}</span>
                  </label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className={inputCls}
                  >
                    {TIMEZONES.map((tz) => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                    <Radar className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
                    <span>Check in-out range (m)</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    required
                    value={checkinRangeMeters}
                    onChange={(e) => setCheckinRangeMeters(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>
            </section>

            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-3">
              <h2 className="text-sm font-black flex items-center gap-2">
                <MapPin className="w-4 h-4 text-indigo-500" aria-hidden />
                <span>
                  {rtl ? 'رابط الموقع من Google Maps' : 'Google Maps Link'}
                </span>
              </h2>

              <p className="text-xs text-[rgb(var(--muted))]">
                {rtl
                  ? 'يمكن لصاحب المطعم لصق الرابط المختصر من Google Maps مباشرة، وسيتم تحويله تلقائياً إلى رابط إحداثيات دقيق وحفظ خطوط الطول والعرض.'
                  : 'Paste any Google Maps link; it converts automatically and saves latitude and longitude.'}
              </p>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="url"
                  value={googleMapsUrl}
                  onChange={(e) => {
                    const v = e.target.value;
                    setGoogleMapsUrl(v);
                    setCoords(extractCoordsFromMapsUrl(v));
                  }}
                  onBlur={() => {
                    if (googleMapsUrl.trim()) {
                      resolveMapsLink(googleMapsUrl).catch((err) =>
                        notify(
                          'error',
                          (err as { message?: string })?.message ||
                            'Invalid Google Maps URL'
                        )
                      );
                    }
                  }}
                  placeholder="https://maps.app.goo.gl/... أو رابط Google Maps"
                  className={inputCls}
                />
                {googleMapsUrl.trim() && (
                  <a
                    href={googleMapsUrl.trim()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 text-xs font-bold transition shrink-0"
                  >
                    <ExternalLink
                      className="w-3.5 h-3.5 text-indigo-500"
                      aria-hidden
                    />
                    <span>{rtl ? 'فتح الرابط' : 'Open Link'}</span>
                  </a>
                )}
              </div>

              {(resolvingMaps || coords) && (
                <p className="text-[11px] font-mono text-[rgb(var(--muted))]">
                  {resolvingMaps
                    ? rtl
                      ? 'جاري تحليل الرابط وتحويله...'
                      : 'Resolving and converting link...'
                    : coords
                    ? `GPS: ${coords.lat.toFixed(6)}, ${coords.lng.toFixed(6)}`
                    : null}
                </p>
              )}
            </section>

            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4">
              <h2 className="text-sm font-black flex items-center gap-2">
                <Clock className="w-4 h-4 text-indigo-500" aria-hidden />
                <span>{rtl ? 'أوقات العمل اليومية' : 'Daily Working Hours'}</span>
              </h2>

              <div className="space-y-2.5">
                {ORDERED_DAYS.map((d) => {
                  const slot = workingHours[d.key];
                  return (
                    <div
                      key={d.key}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)]"
                    >
                      <label className="flex items-center gap-2.5 text-xs font-black cursor-pointer min-w-[120px]">
                        <input
                          type="checkbox"
                          checked={slot.is_open}
                          onChange={(e) =>
                            updateDayHour(d.key, { is_open: e.target.checked })
                          }
                          className="accent-indigo-600"
                        />
                        <span>{rtl ? d.ar : d.en}</span>
                      </label>

                      {slot.is_open ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="time"
                            value={slot.open}
                            onChange={(e) =>
                              updateDayHour(d.key, { open: e.target.value })
                            }
                            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3 py-1.5 text-xs font-bold"
                          />
                          <span className="text-xs font-bold text-[rgb(var(--muted))]">
                            —
                          </span>
                          <input
                            type="time"
                            value={slot.close}
                            onChange={(e) =>
                              updateDayHour(d.key, { close: e.target.value })
                            }
                            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3 py-1.5 text-xs font-bold"
                          />
                        </div>
                      ) : (
                        <span className="text-xs font-bold text-rose-500">
                          {rtl ? 'مغلق' : 'Closed'}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            <button
              type="submit"
              disabled={saving || resolvingMaps}
              className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3.5 rounded-2xl text-sm font-black shadow-lg shadow-indigo-600/25 transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
              ) : (
                <Save className="w-4 h-4" aria-hidden />
              )}
              <span>{rtl ? 'حفظ الإعدادات' : 'Save Settings'}</span>
            </button>
          </form>
        )}
      </main>
    </div>
  );
}