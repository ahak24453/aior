'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, useSearchParams } from 'next/navigation';
import {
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
  Eye,
  Globe,
  Check,
  ChevronLeft,
  ChevronRight,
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
  grace_period_started_at?: string | null;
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

interface PromotionRow {
  id: string;
  restaurant_id: string;
  scope: 'full_menu' | 'selected_items';
  title: string;
  discount_percent: number | string;
  target_audience: 'everyone' | 'new_customers' | 'returning_customers';
  starts_at: string;
  ends_at: string | null;
  schedule_mode: 'full_day_full_week' | 'custom';
  active_days: string[] | null;
  start_time: string | null;
  end_time: string | null;
  is_active: boolean;
  item_ids: string[];
}

interface ResolvedDiscount {
  hasDiscount: boolean;
  discountPercent: number;
  originalPriceText: string;
  discountedPriceText: string;
  scope: 'full_menu' | 'selected_items' | null;
}

interface ResolvedItemContent {
  name: string;
  badge: string;
  description: string;
  priceText: string;
  discount: ResolvedDiscount;
}

interface Dictionary {
  selectLanguage: string;
  restaurantInfo: string;
  toggleTheme: string;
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
  notFound: string;
  viewDetails: string;
  close: string;
  previousItems: string;
  nextItems: string;
  days: Record<string, string>;
}

const STORAGE_BUCKET = 'restaurant-media';
const STORAGE_LANG_KEY = 'allinone_client_lang';
const GOOGTRANS_COOKIE = 'googtrans';
const DEFAULT_LANG: LangCode = 'en';

const SUPPORTED_LANGS: LangCode[] = ['ar', 'en', 'es', 'fr', 'ru'];
const FALLBACK_ORDER: LangCode[] = ['en', 'fr', 'es', 'ar', 'ru'];

const ORDERED_DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

const LANG_OPTIONS: { code: LangCode; label: string; short: string }[] = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'ar', label: 'العربية', short: 'AR' },
  { code: 'es', label: 'Español', short: 'ES' },
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'ru', label: 'Русский', short: 'RU' },
];

const DICTIONARY: Record<LangCode, Dictionary> = {
  ar: {
    selectLanguage: 'اختر اللغة',
    restaurantInfo: 'معلومات المطعم',
    toggleTheme: 'تغيير المظهر',
    openNow: 'مفتوح الآن',
    closedNow: 'مغلق الآن',
    workingHoursTitle: 'أوقات العمل اليومية',
    locationTitle: 'موقع المطعم',
    openInMaps: 'فتح الموقع في الخرائط',
    noLocation: 'الموقع غير متوفر حالياً.',
    allCategories: 'الكل',
    noItems: 'لا توجد أطباق متاحة في هذا التصنيف حالياً.',
    loadingMenu: 'جاري تحميل قائمة الطعام...',
    unavailableBadge: 'غير متوفر',
    loadError: 'تعذر تحميل بيانات المطعم أو القائمة.',
    notFound: 'المطعم غير موجود أو غير متاح.',
    viewDetails: 'عرض التفاصيل',
    close: 'إغلاق',
    previousItems: 'السابق',
    nextItems: 'التالي',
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
    selectLanguage: 'Select language',
    restaurantInfo: 'Restaurant information',
    toggleTheme: 'Toggle theme',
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
    notFound: 'Restaurant not found.',
    viewDetails: 'View details',
    close: 'Close',
    previousItems: 'Previous',
    nextItems: 'Next',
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
    selectLanguage: 'Seleccionar idioma',
    restaurantInfo: 'Información del restaurante',
    toggleTheme: 'Cambiar tema',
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
    notFound: 'Restaurante no encontrado.',
    viewDetails: 'Ver detalles',
    close: 'Cerrar',
    previousItems: 'Anterior',
    nextItems: 'Siguiente',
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
    selectLanguage: 'Choisir la langue',
    restaurantInfo: 'Informations du restaurant',
    toggleTheme: 'Changer le thème',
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
    notFound: 'Restaurant introuvable.',
    viewDetails: 'Voir détails',
    close: 'Fermer',
    previousItems: 'Précédent',
    nextItems: 'Suivant',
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
    selectLanguage: 'Выбрать язык',
    restaurantInfo: 'Информация о ресторане',
    toggleTheme: 'Сменить тему',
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
    notFound: 'Ресторан не найден.',
    viewDetails: 'Подробнее',
    close: 'Закрыть',
    previousItems: 'Назад',
    nextItems: 'Далее',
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

function normalizeLangKey(raw: unknown): LangCode | null {
  if (typeof raw !== 'string') return null;
  const base = raw.trim().toLowerCase().replace('_', '-').split('-')[0];
  if (SUPPORTED_LANGS.includes(base as LangCode)) {
    return base as LangCode;
  }
  return null;
}

function readGoogTransLang(): LangCode | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
  if (!match) return null;
  const parts = decodeURIComponent(match[1]).split('/').filter(Boolean);
  const target = parts[parts.length - 1];
  return normalizeLangKey(target);
}

function setCookieAllScopes(name: string, value: string, maxAgeSeconds?: number) {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const host = window.location.hostname;
  const isDomainHost = Boolean(
    host && host !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(host)
  );
  const agePart =
    typeof maxAgeSeconds === 'number'
      ? `max-age=${maxAgeSeconds}`
      : 'expires=Thu, 01 Jan 1970 00:00:00 GMT';

  document.cookie = `${name}=${value}; ${agePart}; path=/; SameSite=Lax`;
  if (isDomainHost) {
    document.cookie = `${name}=${value}; ${agePart}; path=/; domain=${host}; SameSite=Lax`;
    document.cookie = `${name}=${value}; ${agePart}; path=/; domain=.${host}; SameSite=Lax`;
  }
}

function applyGoogleTranslateLanguage(lang: LangCode, reloadIfChanged = true): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return;
  const prev = readGoogTransLang() ?? DEFAULT_LANG;

  if (lang === DEFAULT_LANG) {
    setCookieAllScopes(GOOGTRANS_COOKIE, '');
  } else {
    setCookieAllScopes(
      GOOGTRANS_COOKIE,
      `/${DEFAULT_LANG}/${lang}`,
      60 * 60 * 24 * 365
    );
  }

  const selectEl = document.querySelector<HTMLSelectElement>('.goog-te-combo');
  if (selectEl) {
    selectEl.value = lang;
    selectEl.dispatchEvent(new Event('change'));
  }

  if (reloadIfChanged && prev !== lang) {
    window.setTimeout(() => {
      window.location.reload();
    }, 100);
  }
}

function normalizeLocaleMap<T>(
  raw: unknown
): Partial<Record<LangCode, T>> | null {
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

  const out: Partial<Record<LangCode, T>> = {};
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const lang = normalizeLangKey(k);
    if (lang && v && typeof v === 'object') {
      out[lang] = v as T;
    } else if (lang && typeof v === 'string') {
      out[lang] = v as unknown as T;
    }
  }
  return Object.keys(out).length > 0 ? out : null;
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

function isRestaurantHiddenFromClient(row: {
  is_active?: unknown;
  grace_period_started_at?: unknown;
  timezone?: unknown;
}): boolean {
  const isActive = typeof row.is_active === 'boolean' ? row.is_active : true;
  if (!isActive) return true;

  const graceStartedAt =
    typeof row.grace_period_started_at === 'string' &&
    row.grace_period_started_at.trim()
      ? row.grace_period_started_at.trim()
      : null;
  const tz = typeof row.timezone === 'string' ? row.timezone : null;

  return hasReachedGracePeriodDay(graceStartedAt, tz, new Date());
}

function resolveMediaUrl(
  rawUrl: string | null | undefined,
  supabase: SupabaseClient | null,
  bucketName = STORAGE_BUCKET
): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();

  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }

  const normalizedPath = trimmed
    .replace(/^\/+/, '')
    .replace(new RegExp(`^${bucketName}/`), '');

  if (!supabase) return null;
  const { data } = supabase.storage
    .from(bucketName)
    .getPublicUrl(normalizedPath);
  return data?.publicUrl || null;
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
        open: typeof d.open === 'string' ? d.open.slice(0, 5) : undefined,
        close: typeof d.close === 'string' ? d.close.slice(0, 5) : undefined,
        is_open: typeof d.is_open === 'boolean' ? d.is_open : undefined,
      };
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

function pickFromLocaleOrder<T>(
  map: Partial<Record<LangCode, T>> | null | undefined,
  lang: LangCode,
  extractor: (entry: T) => string | undefined
): string {
  const normalized = normalizeLocaleMap<T>(map);
  if (!normalized) return '';
  const chain = [lang, ...FALLBACK_ORDER.filter((c) => c !== lang)];
  for (const code of chain) {
    const entry = normalized[code];
    if (!entry) continue;
    const val = extractor(entry)?.trim();
    if (val) return val;
  }
  return '';
}

function pickLocalizedTitle(
  map: Partial<Record<LangCode, string>> | null,
  lang: LangCode,
  fallback: string
): string {
  const resolved = pickFromLocaleOrder(map, lang, (v) => v);
  if (resolved) return resolved;
  const normalized = normalizeLocaleMap<string>(map);
  if (normalized) {
    const first = Object.values(normalized).find(
      (v) => typeof v === 'string' && v.trim().length > 0
    );
    if (first) return String(first).trim();
  }
  return fallback;
}

function formatNumericPrice(num: number, currencyCode: string): string {
  if (!Number.isFinite(num)) return currencyCode;
  return `${num.toFixed(2)} ${currencyCode}`;
}

function parseNumericPrice(price: number | string): number {
  if (typeof price === 'number') return Number.isFinite(price) ? price : NaN;
  const cleaned = String(price).replace(',', '.').trim();
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : NaN;
}

function formatPrice(
  price: number | string,
  priceLabel: string | null,
  currencyCode: string
): string {
  const num = parseNumericPrice(price);
  if (Number.isFinite(num)) return formatNumericPrice(num, currencyCode);
  if (priceLabel && priceLabel.trim()) return priceLabel.trim();
  return currencyCode;
}

function normalizeDateIso(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
}

function getZonedNow(timeZone?: string): {
  dateStr: string;
  dayShort: string;
  dayKey: string;
  hhmm: string;
} {
  const now = new Date();
  try {
    if (timeZone && timeZone.trim()) {
      const tz = timeZone.trim();
      const dateParts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(now);
      const y = dateParts.find((p) => p.type === 'year')?.value ?? '1970';
      const m = dateParts.find((p) => p.type === 'month')?.value ?? '01';
      const d = dateParts.find((p) => p.type === 'day')?.value ?? '01';

      const weekdayShort = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        weekday: 'short',
      })
        .format(now)
        .toLowerCase()
        .slice(0, 3);

      const timeParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(now);
      const hh = timeParts.find((p) => p.type === 'hour')?.value ?? '00';
      const mm = timeParts.find((p) => p.type === 'minute')?.value ?? '00';

      const dayMap: Record<string, string> = {
        sun: 'sunday',
        mon: 'monday',
        tue: 'tuesday',
        wed: 'wednesday',
        thu: 'thursday',
        fri: 'friday',
        sat: 'saturday',
      };

      return {
        dateStr: `${y}-${m}-${d}`,
        dayShort: weekdayShort,
        dayKey: dayMap[weekdayShort] || 'monday',
        hhmm: `${hh}:${mm}`,
      };
    }
  } catch {
    // fallback to local time
  }

  const dayKeys = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];
  const dayShorts = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  const idx = now.getDay();

  return {
    dateStr: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')}`,
    dayShort: dayShorts[idx],
    dayKey: dayKeys[idx],
    hhmm: `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`,
  };
}

function isPromotionValidNow(
  promo: PromotionRow,
  restaurantId: string,
  zoned: { dateStr: string; dayShort: string; hhmm: string }
): boolean {
  if (promo.restaurant_id !== restaurantId) return false;
  if (!promo.is_active) return false;

  const pct = Number(promo.discount_percent);
  if (!Number.isFinite(pct) || pct <= 0 || pct > 100) return false;

  const startIso = normalizeDateIso(promo.starts_at);
  const endIso = normalizeDateIso(promo.ends_at);
  if (startIso && zoned.dateStr < startIso) return false;
  if (endIso && zoned.dateStr > endIso) return false;

  if (promo.schedule_mode === 'custom') {
    if (Array.isArray(promo.active_days) && promo.active_days.length > 0) {
      const normalizedDays = promo.active_days.map((d) =>
        String(d).toLowerCase().slice(0, 3)
      );
      if (!normalizedDays.includes(zoned.dayShort)) return false;
    }
    if (promo.start_time && promo.end_time) {
      const startHM = promo.start_time.slice(0, 5);
      const endHM = promo.end_time.slice(0, 5);
      if (zoned.hhmm < startHM || zoned.hhmm > endHM) return false;
    }
  }

  return true;
}

function resolveItemDiscount(
  item: MenuItemRow,
  promotions: PromotionRow[],
  restaurantId: string,
  currencyCode: string,
  zoned: { dateStr: string; dayShort: string; hhmm: string }
): ResolvedDiscount {
  const originalPriceText = formatPrice(
    item.price,
    item.price_label,
    currencyCode
  );
  const basePrice = parseNumericPrice(item.price);

  const empty: ResolvedDiscount = {
    hasDiscount: false,
    discountPercent: 0,
    originalPriceText,
    discountedPriceText: originalPriceText,
    scope: null,
  };

  if (!Number.isFinite(basePrice) || basePrice <= 0) return empty;

  let bestPromo: PromotionRow | null = null;
  let bestPct = 0;

  for (const promo of promotions) {
    if (!isPromotionValidNow(promo, restaurantId, zoned)) continue;

    const applies =
      promo.scope === 'full_menu' ||
      (promo.scope === 'selected_items' && promo.item_ids.includes(item.id));

    if (!applies) continue;

    const pct = Math.min(100, Math.max(0, Number(promo.discount_percent) || 0));
    if (pct <= 0) continue;

    if (
      !bestPromo ||
      pct > bestPct ||
      (pct === bestPct &&
        promo.scope === 'selected_items' &&
        bestPromo.scope === 'full_menu')
    ) {
      bestPromo = promo;
      bestPct = pct;
    }
  }

  if (!bestPromo || bestPct <= 0) return empty;

  const discountedNum = Number((basePrice * (1 - bestPct / 100)).toFixed(2));
  const formattedPct = Number.isInteger(bestPct)
    ? String(bestPct)
    : bestPct.toFixed(1);

  return {
    hasDiscount: true,
    discountPercent: Number(formattedPct),
    originalPriceText: formatNumericPrice(basePrice, currencyCode),
    discountedPriceText: formatNumericPrice(discountedNum, currencyCode),
    scope: bestPromo.scope,
  };
}

function resolveItemContent(
  item: MenuItemRow,
  lang: LangCode,
  restaurantId: string,
  currencyCode: string,
  promotions: PromotionRow[],
  zoned: { dateStr: string; dayShort: string; hhmm: string }
): ResolvedItemContent {
  const tr = item.translations;
  const name =
    pickFromLocaleOrder(tr, lang, (e) => e.name) || item.category_key;
  const badge = pickFromLocaleOrder(tr, lang, (e) => e.badge);
  const description = pickFromLocaleOrder(tr, lang, (e) => e.description);
  const priceText = formatPrice(item.price, item.price_label, currencyCode);
  const discount = resolveItemDiscount(
    item,
    promotions,
    restaurantId,
    currencyCode,
    zoned
  );
  return { name, badge, description, priceText, discount };
}

function isRestaurantOpenNow(
  workingHours: Record<string, DayWorkingHour> | null,
  zoned: { dayKey: string; hhmm: string }
): boolean | null {
  if (!workingHours) return null;
  const entry = workingHours[zoned.dayKey];
  if (!entry) return null;
  if (entry.is_open === false) return false;
  if (!entry.open || !entry.close) return Boolean(entry.is_open);
  return zoned.hhmm >= entry.open && zoned.hhmm <= entry.close;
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

function LanguageMenuButton({
  lang,
  ariaLabel,
  onSelect,
}: {
  lang: LangCode;
  ariaLabel: string;
  onSelect: (nextLang: LangCode) => void;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0 notranslate" translate="no">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-haspopup="menu"
        className="h-8 px-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center gap-1 text-indigo-500 dark:text-indigo-400 hover:border-indigo-500/40 transition cursor-pointer shrink-0"
      >
        <Globe className="w-4 h-4 shrink-0" aria-hidden />
        <span className="text-[10px] font-black uppercase">{lang}</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute end-0 mt-1.5 w-40 rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] shadow-2xl p-1.5 z-50 space-y-0.5"
        >
          {LANG_OPTIONS.map((opt) => {
            const active = lang === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  onSelect(opt.code);
                  setOpen(false);
                }}
                className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-[rgb(var(--fg))] hover:bg-[rgb(var(--panel-2))]'
                }`}
              >
                <span>{opt.label}</span>
                {active ? (
                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden />
                ) : (
                  <span className="text-[10px] opacity-60">{opt.short}</span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function BrandMark({
  logoUrl,
  name,
  sizeClass = 'w-11 h-11 rounded-2xl',
  textClass = 'text-sm',
}: {
  logoUrl: string | null | undefined;
  name: string;
  sizeClass?: string;
  textClass?: string;
}) {
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [logoUrl]);

  const initial = name.trim().charAt(0).toUpperCase() || 'R';

  if (logoUrl && !imgBroken) {
    return (
      <img
        src={logoUrl}
        alt={name}
        onError={() => setImgBroken(true)}
        className={`${sizeClass} object-cover border border-[rgb(var(--line)/0.14)] shrink-0 shadow-sm`}
      />
    );
  }

  return (
    <div
      aria-hidden
      className={`${sizeClass} bg-indigo-500/15 border border-indigo-500/25 flex items-center justify-center shrink-0 font-black text-indigo-500 dark:text-indigo-400 ${textClass}`}
    >
      {initial}
    </div>
  );
}

function RestaurantInfoModal({
  open,
  onClose,
  restaurant,
  openStatus,
  mapsHref,
  t,
}: {
  open: boolean;
  onClose: () => void;
  restaurant: RestaurantRow | null;
  openStatus: boolean | null;
  mapsHref: string | null;
  t: Dictionary;
}) {
  if (!open || !restaurant) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3.5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl p-4 relative shadow-2xl space-y-4 max-h-[88dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-2 pe-1">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark
              logoUrl={restaurant.logo_url}
              name={restaurant.name}
              sizeClass="w-11 h-11 rounded-2xl"
              textClass="text-sm"
            />
            <div className="min-w-0">
              <h2 className="text-sm font-black truncate">{restaurant.name}</h2>
              {openStatus !== null && (
                <span
                  className={`text-[10px] font-black ${
                    openStatus ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {openStatus ? t.openNow : t.closedNow}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-[rgb(var(--muted))]">
            <Clock className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
            <span>{t.workingHoursTitle}</span>
          </div>

          <div className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] rounded-2xl p-3 space-y-2">
            {ORDERED_DAYS.map((dayKey) => {
              const dayObj = restaurant.working_hours?.[dayKey];
              const isDayOpen =
                dayObj?.is_open !== false &&
                Boolean(dayObj?.open && dayObj?.close);

              return (
                <div
                  key={dayKey}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-bold">{t.days[dayKey] || dayKey}</span>
                  <span
                    className={`font-black tabular-nums ${
                      isDayOpen ? 'text-[rgb(var(--fg))]' : 'text-rose-500'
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

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-[rgb(var(--muted))]">
            <MapPin className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
            <span>{t.locationTitle}</span>
          </div>

          <div className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] rounded-2xl p-3 space-y-2.5">
            {typeof restaurant.latitude === 'number' &&
              typeof restaurant.longitude === 'number' && (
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
              <p className="text-xs text-[rgb(var(--muted))]">{t.noLocation}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function MenuItemModal({
  item,
  resolved,
  restaurant,
  onClose,
  t,
}: {
  item: MenuItemRow | null;
  resolved: ResolvedItemContent | null;
  restaurant: RestaurantRow | null;
  onClose: () => void;
  t: Dictionary;
}) {
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [item?.image_url]);

  if (!item || !resolved) return null;

  const hasDiscount = resolved.discount.hasDiscount;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3.5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl overflow-hidden shadow-2xl max-h-[90dvh] flex flex-col"
      >
        <div className="relative w-full aspect-[4/3] bg-[rgb(var(--panel-2))] shrink-0 flex items-center justify-center overflow-hidden">
          {item.image_url && !imgBroken ? (
            <img
              src={item.image_url}
              alt={resolved.name}
              onError={() => setImgBroken(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <BrandMark
              logoUrl={restaurant?.logo_url}
              name={restaurant?.name || resolved.name}
              sizeClass="w-24 h-24 rounded-2xl"
              textClass="text-2xl"
            />
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="absolute top-3 end-3 w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm transition cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <h2 className="text-base font-black leading-snug break-words">
                {resolved.name}
              </h2>
              {hasDiscount ? (
                <div className="text-xs font-bold line-through text-[rgb(var(--muted))] tabular-nums">
                  {resolved.discount.originalPriceText}
                </div>
              ) : (
                <div className="text-xs font-black text-indigo-500 dark:text-indigo-400 tabular-nums">
                  {resolved.priceText}
                </div>
              )}
            </div>

            {hasDiscount && (
              <div className="flex flex-col items-end shrink-0 gap-0.5">
                <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-500 text-[10px] font-black tabular-nums">
                  -{resolved.discount.discountPercent}%
                </span>
                <span className="px-2.5 py-1 rounded-xl bg-indigo-500/15 text-indigo-500 dark:text-indigo-400 text-xs font-black tabular-nums">
                  {resolved.discount.discountedPriceText}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {resolved.badge && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-500 text-[10px] font-black">
                <Sparkles className="w-3 h-3" aria-hidden />
                <span>{resolved.badge}</span>
              </span>
            )}
            {!item.is_available && (
              <span className="px-2 py-0.5 rounded-lg bg-rose-500/15 text-rose-500 text-[10px] font-black">
                {t.unavailableBadge}
              </span>
            )}
          </div>

          {resolved.description && (
            <p className="text-xs text-[rgb(var(--muted))] leading-relaxed whitespace-pre-line">
              {resolved.description}
            </p>
          )}
        </div>

        <div className="px-4 pb-4 pt-1 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 rounded-xl bg-[rgb(var(--panel-2))] hover:bg-[rgb(var(--line)/0.1)] border border-[rgb(var(--line)/0.12)] text-xs font-black transition cursor-pointer"
          >
            {t.close}
          </button>
        </div>
      </div>
    </div>
  );
}

function CompactProductTile({
  item,
  resolved,
  restaurant,
  onSelect,
  unavailableText,
  viewDetailsText,
}: {
  item: MenuItemRow;
  resolved: ResolvedItemContent;
  restaurant: RestaurantRow;
  onSelect: () => void;
  unavailableText: string;
  viewDetailsText: string;
}) {
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [item.image_url]);

  const { discount } = resolved;

  return (
    <div
      className={`group flex flex-col gap-1.5 w-[124px] sm:w-[130px] shrink-0 snap-start ${
        item.is_available ? '' : 'opacity-60'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={`${viewDetailsText}: ${resolved.name}`}
        className="relative w-full aspect-square rounded-2xl overflow-hidden bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/50 transition cursor-pointer flex items-center justify-center"
      >
        {item.image_url && !imgBroken ? (
          <img
            src={item.image_url}
            alt={resolved.name}
            onError={() => setImgBroken(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
          />
        ) : (
          <BrandMark
            logoUrl={restaurant.logo_url}
            name={restaurant.name || resolved.name}
            sizeClass="w-12 h-12 rounded-xl"
            textClass="text-sm"
          />
        )}

        <span
          aria-hidden
          className="absolute bottom-1.5 end-1.5 w-6 h-6 rounded-lg bg-black/60 text-white flex items-center justify-center backdrop-blur-sm opacity-90 group-hover:bg-indigo-600 transition"
        >
          <Eye className="w-3.5 h-3.5" />
        </span>

        {!item.is_available && (
          <span className="absolute top-1.5 start-1.5 px-1.5 py-0.5 rounded-md bg-rose-600/90 text-white text-[9px] font-black leading-none">
            {unavailableText}
          </span>
        )}
      </button>

      <div className="flex items-start justify-between gap-1 px-0.5 min-w-0">
        <div className="min-w-0 flex-1 space-y-0.5">
          <h3 className="text-[10.5px] font-black leading-tight line-clamp-1">
            {resolved.name}
          </h3>
          {discount.hasDiscount ? (
            <div className="text-[9.5px] font-bold line-through text-[rgb(var(--muted))] tabular-nums truncate">
              {discount.originalPriceText}
            </div>
          ) : (
            <div className="text-[10px] font-extrabold text-indigo-500 dark:text-indigo-400 tabular-nums truncate">
              {resolved.priceText}
            </div>
          )}
        </div>

        {discount.hasDiscount && (
          <div className="flex flex-col items-end shrink-0 space-y-0.5">
            <span className="px-1 py-0.2 rounded bg-emerald-500/15 text-[8.5px] font-black text-emerald-500 leading-tight tabular-nums">
              -{discount.discountPercent}%
            </span>
            <span className="text-[10px] font-black text-indigo-500 dark:text-indigo-400 leading-tight tabular-nums">
              {discount.discountedPriceText}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

function CategorySlider({
  items,
  restaurant,
  lang,
  currencyCode,
  promotions,
  zonedNow,
  rtl,
  unavailableText,
  viewDetailsText,
  previousText,
  nextText,
  onSelectItem,
}: {
  items: MenuItemRow[];
  restaurant: RestaurantRow;
  lang: LangCode;
  currencyCode: string;
  promotions: PromotionRow[];
  zonedNow: { dateStr: string; dayShort: string; dayKey: string; hhmm: string };
  rtl: boolean;
  unavailableText: string;
  viewDetailsText: string;
  previousText: string;
  nextText: string;
  onSelectItem: (itemId: string) => void;
}) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const updateScrollButtons = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 4) {
      setCanPrev(false);
      setCanNext(false);
      return;
    }

    if (rtl) {
      const current =
        el.scrollLeft <= 0
          ? Math.abs(el.scrollLeft)
          : maxScroll - el.scrollLeft;
      setCanNext(current > 4);
      setCanPrev(current < maxScroll - 4);
    } else {
      const pos = Math.abs(el.scrollLeft);
      setCanPrev(pos > 4);
      setCanNext(pos < maxScroll - 4);
    }
  }, [rtl]);

  useEffect(() => {
    updateScrollButtons();
    window.addEventListener('resize', updateScrollButtons);
    return () => window.removeEventListener('resize', updateScrollButtons);
  }, [updateScrollButtons, items.length]);

  const slideBy = (direction: 'prev' | 'next') => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(220, Math.round(el.clientWidth * 0.78));
    const delta =
      direction === 'next' ? (rtl ? -step : step) : rtl ? step : -step;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <div className="relative">
      <div
        ref={trackRef}
        onScroll={updateScrollButtons}
        className="flex items-stretch gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-smooth pb-1"
      >
        {items.map((item) => {
          const resolved = resolveItemContent(
            item,
            lang,
            restaurant.id,
            currencyCode,
            promotions,
            zonedNow
          );
          return (
            <CompactProductTile
              key={item.id}
              item={item}
              resolved={resolved}
              restaurant={restaurant}
              onSelect={() => onSelectItem(item.id)}
              unavailableText={unavailableText}
              viewDetailsText={viewDetailsText}
            />
          );
        })}
      </div>

      {(canPrev || canNext) && (
        <div className="mt-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => slideBy('prev')}
            disabled={!canPrev}
            aria-label={previousText}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[11px] font-black text-[rgb(var(--fg))] hover:border-indigo-500/40 disabled:opacity-35 disabled:pointer-events-none transition cursor-pointer"
          >
            {rtl ? (
              <ChevronRight className="w-3.5 h-3.5" aria-hidden />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden />
            )}
            <span>{previousText}</span>
          </button>

          <button
            type="button"
            onClick={() => slideBy('next')}
            disabled={!canNext}
            aria-label={nextText}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[11px] font-black text-[rgb(var(--fg))] hover:border-indigo-500/40 disabled:opacity-35 disabled:pointer-events-none transition cursor-pointer"
          >
            <span>{nextText}</span>
            {rtl ? (
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" aria-hidden />
            )}
          </button>
        </div>
      )}
    </div>
  );
}

export default function RestaurantMenuPage() {
  const params = useParams<Record<string, string | string[]>>();
  const searchParams = useSearchParams();

  const rawParam = useMemo(() => {
    const fromParams =
      params?.id ??
      params?.slug ??
      params?.restaurantId ??
      Object.values(params ?? {})[0];
    const paramStr = Array.isArray(fromParams) ? fromParams[0] : fromParams;
    const fromQuery =
      searchParams?.get('id') ??
      searchParams?.get('slug') ??
      searchParams?.get('restaurant');
    const chosen = (paramStr || fromQuery || '').trim();
    if (!chosen) return '';
    try {
      return decodeURIComponent(chosen).trim();
    } catch {
      return chosen;
    }
  }, [params, searchParams]);

  const [lang, setLang] = useState<LangCode>(DEFAULT_LANG);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const [categories, setCategories] = useState<MenuCategoryRow[]>([]);
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string>('all');

  const [infoModalOpen, setInfoModalOpen] = useState<boolean>(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const t = DICTIONARY[lang];
  const rtl = lang === 'ar';

  useEffect(() => {
    let resolvedTheme: 'light' | 'dark' = 'dark';
    let resolvedLang: LangCode = DEFAULT_LANG;
    try {
      const cookieLang = readGoogTransLang();
      const savedLang = normalizeLangKey(localStorage.getItem(STORAGE_LANG_KEY));
      resolvedLang = cookieLang ?? savedLang ?? DEFAULT_LANG;

      const savedTheme = localStorage.getItem('theme');
      if (savedTheme === 'light' || savedTheme === 'dark') {
        resolvedTheme = savedTheme;
      }
    } catch {
      // ignore
    }
    setLang(resolvedLang);
    setTheme(resolvedTheme);
    document.documentElement.lang = resolvedLang;
    document.documentElement.dir = resolvedLang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');
  }, []);

  useEffect(() => {
    if (!infoModalOpen && !selectedItemId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInfoModalOpen(false);
        setSelectedItemId(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [infoModalOpen, selectedItemId]);

  const handleLanguageChange = useCallback((nextLang: LangCode) => {
    setLang(nextLang);
    document.documentElement.lang = nextLang;
    document.documentElement.dir = nextLang === 'ar' ? 'rtl' : 'ltr';
    try {
      localStorage.setItem(STORAGE_LANG_KEY, nextLang);
    } catch {
      // ignore
    }
    applyGoogleTranslateLanguage(nextLang, true);
  }, []);

  const handleToggleTheme = () => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('theme', next);
      } catch {
        // ignore
      }
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  };

  const loadMenuData = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg('Supabase is not configured.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      let restQuery = supabase
        .from('restaurants')
        .select(
          'id, slug, name, logo_url, currency_code, is_active, grace_period_started_at, working_hours, country_code, timezone, google_maps_url, latitude, longitude'
        );

      if (rawParam) {
        const filterColumn = isUuid(rawParam) ? 'id' : 'slug';
        restQuery = restQuery.eq(filterColumn, rawParam);
      } else {
        restQuery = restQuery.eq('is_active', true).limit(1);
      }

      const { data: restData, error: restError } = await restQuery.maybeSingle();
      if (restError) throw restError;

      if (!restData) {
        setRestaurant(null);
        setCategories([]);
        setItems([]);
        setPromotions([]);
        setInfoModalOpen(false);
        setSelectedItemId(null);
        return;
      }

      const row = restData as Record<string, unknown>;

      if (isRestaurantHiddenFromClient(row)) {
        setRestaurant(null);
        setCategories([]);
        setItems([]);
        setPromotions([]);
        setInfoModalOpen(false);
        setSelectedItemId(null);
        return;
      }

      const resolvedLogoUrl = resolveMediaUrl(
        typeof row.logo_url === 'string' ? row.logo_url : null,
        supabase,
        STORAGE_BUCKET
      );
      const resolvedName = String(row.name ?? '');

      const normalizedRestaurant: RestaurantRow = {
        id: String(row.id),
        slug: typeof row.slug === 'string' ? row.slug : null,
        name: resolvedName,
        logo_url: resolvedLogoUrl,
        currency_code:
          typeof row.currency_code === 'string' && row.currency_code
            ? row.currency_code
            : 'USD',
        is_active: true,
        grace_period_started_at:
          typeof row.grace_period_started_at === 'string'
            ? row.grace_period_started_at
            : null,
        working_hours: parseWorkingHours(row.working_hours),
        country_code:
          typeof row.country_code === 'string' ? row.country_code : 'US',
        timezone:
          typeof row.timezone === 'string' ? row.timezone : 'Africa/Casablanca',
        google_maps_url:
          typeof row.google_maps_url === 'string' ? row.google_maps_url : null,
        latitude: typeof row.latitude === 'number' ? row.latitude : null,
        longitude: typeof row.longitude === 'number' ? row.longitude : null,
      };

      const [catRes, itemRes, promoRes] = await Promise.all([
        supabase
          .from('menu_categories')
          .select(
            'id, restaurant_id, category_key, title_i18n, sort_order, is_active'
          )
          .eq('restaurant_id', normalizedRestaurant.id)
          .eq('is_active', true)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('menu_items')
          .select(
            'id, restaurant_id, category_id, category_key, price, price_label, image_url, translations, is_available, sort_order'
          )
          .eq('restaurant_id', normalizedRestaurant.id)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('restaurant_promotions')
          .select(
            'id, restaurant_id, scope, title, discount_percent, target_audience, starts_at, ends_at, schedule_mode, active_days, start_time, end_time, is_active'
          )
          .eq('restaurant_id', normalizedRestaurant.id)
          .eq('is_active', true),
      ]);

      if (catRes.error) throw catRes.error;
      if (itemRes.error) throw itemRes.error;

      const rawPromos = (promoRes.data ?? []) as Omit<PromotionRow, 'item_ids'>[];
      const promoIds = rawPromos.map((p) => p.id);

      const itemsByPromo = new Map<string, string[]>();
      if (promoIds.length > 0) {
        const { data: promoItemsData } = await supabase
          .from('restaurant_promotion_items')
          .select('promotion_id, menu_item_id')
          .in('promotion_id', promoIds);

        for (const link of (promoItemsData ?? []) as {
          promotion_id: string;
          menu_item_id: string;
        }[]) {
          const list = itemsByPromo.get(link.promotion_id) ?? [];
          list.push(link.menu_item_id);
          itemsByPromo.set(link.promotion_id, list);
        }
      }

      const normalizedPromos: PromotionRow[] = rawPromos.map((p) => ({
        ...p,
        item_ids: itemsByPromo.get(p.id) ?? [],
      }));

      const normalizedCategories: MenuCategoryRow[] = (
        (catRes.data ?? []) as MenuCategoryRow[]
      ).map((cat) => ({
        ...cat,
        title_i18n: normalizeLocaleMap<string>(cat.title_i18n),
      }));

      const normalizedItems: MenuItemRow[] = (
        (itemRes.data ?? []) as MenuItemRow[]
      ).map((item) => ({
        ...item,
        image_url: resolveMediaUrl(item.image_url, supabase, STORAGE_BUCKET),
        translations: normalizeLocaleMap<ItemTranslation>(item.translations),
      }));

      setRestaurant(normalizedRestaurant);
      setCategories(normalizedCategories);
      setItems(normalizedItems);
      setPromotions(normalizedPromos);
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: string }).message || '')
          : '';
      setErrorMsg(msg || DICTIONARY[lang].loadError);
    } finally {
      setLoading(false);
    }
  }, [rawParam, lang]);

  useEffect(() => {
    loadMenuData();
  }, [loadMenuData]);

  const zonedNow = useMemo(
    () => getZonedNow(restaurant?.timezone),
    [restaurant?.timezone]
  );

  const openStatus = useMemo(
    () => isRestaurantOpenNow(restaurant?.working_hours ?? null, zonedNow),
    [restaurant?.working_hours, zonedNow]
  );

  const mapsHref = useMemo(() => buildMapsHref(restaurant), [restaurant]);
  const currencyCode = restaurant?.currency_code || 'USD';

  const groupedSections = useMemo(() => {
    const usedItemIds = new Set<string>();

    const sections = categories.map((cat) => {
      const catItems = items.filter((item) => {
        const matches =
          item.category_id === cat.id ||
          (!item.category_id && item.category_key === cat.category_key);
        if (matches) usedItemIds.add(item.id);
        return matches;
      });
      return {
        id: cat.id,
        key: cat.category_key,
        title: pickLocalizedTitle(cat.title_i18n, lang, cat.category_key),
        items: catItems,
      };
    });

    const orphanItems = items.filter((item) => !usedItemIds.has(item.id));
    if (orphanItems.length > 0) {
      sections.push({
        id: 'other',
        key: 'other',
        title: t.allCategories,
        items: orphanItems,
      });
    }

    if (selectedCategoryKey === 'all') {
      return sections.filter((s) => s.items.length > 0);
    }

    return sections.filter((s) => s.key === selectedCategoryKey);
  }, [categories, items, lang, selectedCategoryKey, t.allCategories]);

  const handleSelectCategory = (key: string) => {
    setSelectedCategoryKey(key);
    if (key !== 'all') {
      requestAnimationFrame(() => {
        const el = document.getElementById(`category-${key}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const activeItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) ?? null,
    [items, selectedItemId]
  );

  const activeResolvedItem = useMemo(
    () =>
      activeItem && restaurant
        ? resolveItemContent(
            activeItem,
            lang,
            restaurant.id,
            currencyCode,
            promotions,
            zonedNow
          )
        : null,
    [activeItem, lang, restaurant, currencyCode, promotions, zonedNow]
  );

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      lang={lang}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } min-h-dvh w-full bg-[rgb(var(--bg))] text-[rgb(var(--fg))] flex justify-center transition-colors duration-200`}
    >
      <style>{`
        :root { --bg:241 244 249; --panel:255 255 255; --panel-2:244 246 250; --fg:12 15 24; --muted:95 103 118; --line:0 0 0; }
        .dark { --bg:6 8 13; --panel:13 16 25; --panel-2:19 23 36; --fg:244 246 250; --muted:152 161 178; --line:255 255 255; }
      `}</style>

      <div className="w-full max-w-[460px] min-h-dvh bg-[rgb(var(--bg))] border-x border-[rgb(var(--line)/0.08)] flex flex-col shadow-2xl">
        <header className="sticky top-0 z-30 bg-[rgb(var(--panel)/0.96)] backdrop-blur-xl border-b border-[rgb(var(--line)/0.08)] px-3.5 py-2.5 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark
              logoUrl={restaurant?.logo_url}
              name={restaurant?.name || ''}
              sizeClass="w-11 h-11 rounded-2xl"
              textClass="text-sm"
            />

            <div className="min-w-0">
              <h1 className="text-sm font-black truncate leading-tight">
                {restaurant?.name || ''}
              </h1>
              {restaurant && openStatus !== null && (
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-black leading-tight ${
                    openStatus ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      openStatus ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
                  <span>{openStatus ? t.openNow : t.closedNow}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {restaurant && (
              <button
                type="button"
                onClick={() => setInfoModalOpen(true)}
                aria-label={t.restaurantInfo}
                className="w-8 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center text-indigo-500 dark:text-indigo-400 hover:border-indigo-500/40 transition cursor-pointer shrink-0"
              >
                <Info className="w-4 h-4" aria-hidden />
              </button>
            )}

            <LanguageMenuButton
              lang={lang}
              ariaLabel={t.selectLanguage}
              onSelect={handleLanguageChange}
            />

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={t.toggleTheme}
              className="w-8 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600" aria-hidden />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 px-3.5 py-3.5 pb-10 flex flex-col space-y-5">
          {loading ? (
            <div className="my-auto bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-10 flex items-center justify-center gap-2 text-xs font-bold text-[rgb(var(--muted))]">
              <Loader2
                className="w-4 h-4 animate-spin text-indigo-500"
                aria-hidden
              />
              <span>{t.loadingMenu}</span>
            </div>
          ) : errorMsg ? (
            <div className="bg-rose-500/10 border border-rose-500/25 text-rose-500 rounded-2xl p-4 flex items-center gap-2 text-xs font-bold">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
              <span>{errorMsg}</span>
            </div>
          ) : !restaurant ? (
            <div className="my-auto bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-8 text-center text-xs font-bold text-[rgb(var(--muted))]">
              {t.notFound}
            </div>
          ) : (
            <>
              <div className="sticky top-[64px] z-20 -mx-3.5 px-3.5 py-2 bg-[rgb(var(--bg)/0.92)] backdrop-blur-md border-b border-[rgb(var(--line)/0.06)] flex items-center gap-2 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => handleSelectCategory('all')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer shrink-0 border ${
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
                      onClick={() => handleSelectCategory(cat.category_key)}
                      className={`px-3.5 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer shrink-0 border ${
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

              {groupedSections.length === 0 ? (
                <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-8 text-center text-xs text-[rgb(var(--muted))]">
                  {t.noItems}
                </div>
              ) : (
                <div className="space-y-6">
                  {groupedSections.map((section) => (
                    <section
                      key={section.id}
                      id={`category-${section.key}`}
                      className="scroll-mt-28 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 shadow-sm space-y-3.5"
                    >
                      <div className="pb-3 border-b border-[rgb(var(--line)/0.08)] flex items-center justify-between gap-2">
                        <h2 className="text-sm font-black tracking-tight">
                          {section.title}
                        </h2>
                        <span className="text-[10px] font-black text-[rgb(var(--muted))] tabular-nums">
                          {section.items.length}
                        </span>
                      </div>

                      <CategorySlider
                        items={section.items}
                        restaurant={restaurant}
                        lang={lang}
                        currencyCode={currencyCode}
                        promotions={promotions}
                        zonedNow={zonedNow}
                        rtl={rtl}
                        unavailableText={t.unavailableBadge}
                        viewDetailsText={t.viewDetails}
                        previousText={t.previousItems}
                        nextText={t.nextItems}
                        onSelectItem={(itemId) => setSelectedItemId(itemId)}
                      />
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {restaurant && (
        <>
          <RestaurantInfoModal
            open={infoModalOpen}
            onClose={() => setInfoModalOpen(false)}
            restaurant={restaurant}
            openStatus={openStatus}
            mapsHref={mapsHref}
            t={t}
          />

          <MenuItemModal
            item={activeItem}
            resolved={activeResolvedItem}
            restaurant={restaurant}
            onClose={() => setSelectedItemId(null)}
            t={t}
          />
        </>
      )}
    </div>
  );
}