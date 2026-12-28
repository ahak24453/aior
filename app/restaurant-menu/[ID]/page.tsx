'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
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
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase/client';
import {
  useManagedLanguage,
  LanguageSwitcher,
  type SupabaseLikeClient,
  type AppLanguage,
} from '@/lib/language-manager';

type LangCode = AppLanguage;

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

const STORAGE_BUCKET = 'restaurant-media';
const SUPPORTED_LANGS: LangCode[] = ['en', 'ar', 'es', 'fr', 'ru'];
const FALLBACK_ORDER: LangCode[] = ['en', 'fr', 'es', 'ar', 'ru'];

const ORDERED_DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
] as const;

const DAY_LABELS_EN: Record<string, string> = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
};

function isUuid(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    val
  );
}

function normalizeLangKey(raw: unknown): LangCode | null {
  if (typeof raw !== 'string') return null;
  const base = raw.trim().toLowerCase().replace('_', '-').split('-')[0];
  return SUPPORTED_LANGS.includes(base as LangCode) ? (base as LangCode) : null;
}

function normalizeLocaleMap<T>(raw: unknown): Partial<Record<LangCode, T>> | null {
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
    if (lang && v !== null && v !== undefined) {
      out[lang] = v as T;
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
    // fallback to UTC
  }

  return date.toISOString().slice(0, 10);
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

  if (!graceStartedAt) return false;
  const tz = typeof row.timezone === 'string' ? row.timezone : null;
  const graceDay = getCalendarDayKeyInTimezone(graceStartedAt, tz);
  const todayDay = getCalendarDayKeyInTimezone(new Date(), tz);
  return Boolean(graceDay && todayDay && todayDay >= graceDay);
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

function parseNumericPrice(price: number | string): number {
  if (typeof price === 'number') return Number.isFinite(price) ? price : NaN;
  const num = Number(String(price).replace(',', '.').trim());
  return Number.isFinite(num) ? num : NaN;
}

function formatNumericPrice(num: number, currencyCode: string): string {
  return Number.isFinite(num) ? `${num.toFixed(2)} ${currencyCode}` : currencyCode;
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
    // fallback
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
  if (promo.restaurant_id !== restaurantId || !promo.is_active) return false;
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
    ? bestPct
    : Number(bestPct.toFixed(1));

  return {
    hasDiscount: true,
    discountPercent: formattedPct,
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
  if (restaurant.google_maps_url?.trim()) {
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
}: {
  open: boolean;
  onClose: () => void;
  restaurant: RestaurantRow | null;
  openStatus: boolean | null;
  mapsHref: string | null;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !restaurant) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl p-5 shadow-2xl space-y-4 max-h-[88dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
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
                  className={`text-[11px] font-black ${
                    openStatus ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {openStatus ? 'Open Now' : 'Closed'}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-[rgb(var(--muted))]">
            <Clock className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
            <span>Daily Working Hours</span>
          </div>

          <div className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] rounded-2xl p-3 space-y-2">
            {ORDERED_DAYS.map((dayKey) => {
              const dayObj = restaurant.working_hours?.[dayKey];
              const isDayOpen =
                dayObj?.is_open !== false && Boolean(dayObj?.open && dayObj?.close);

              return (
                <div
                  key={dayKey}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-bold">{DAY_LABELS_EN[dayKey] || dayKey}</span>
                  <span
                    className={`font-black tabular-nums shrink-0 ${
                      isDayOpen ? 'text-[rgb(var(--fg))]' : 'text-rose-500'
                    }`}
                  >
                    {isDayOpen ? `${dayObj?.open} – ${dayObj?.close}` : 'Closed'}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-[rgb(var(--muted))]">
            <MapPin className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
            <span>Restaurant Location</span>
          </div>

          <div className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] rounded-2xl p-3 space-y-2.5">
            {typeof restaurant.latitude === 'number' &&
              typeof restaurant.longitude === 'number' && (
                <div className="text-[11px] font-mono text-[rgb(var(--muted))] tabular-nums">
                  {restaurant.latitude.toFixed(6)}, {restaurant.longitude.toFixed(6)}
                </div>
              )}

            {mapsHref ? (
              <a
                href={mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-2.5 px-4 rounded-xl text-xs font-black transition"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span>Open in Maps</span>
              </a>
            ) : (
              <p className="text-xs text-[rgb(var(--muted))]">
                Location not available.
              </p>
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
}: {
  item: MenuItemRow | null;
  resolved: ResolvedItemContent | null;
  restaurant: RestaurantRow | null;
  onClose: () => void;
}) {
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [item?.image_url]);

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!item || !resolved) return null;

  const hasDiscount = resolved.discount.hasDiscount;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl overflow-hidden shadow-2xl max-h-[90dvh] flex flex-col"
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
            aria-label="Close"
            className="absolute top-3 end-3 w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm transition cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3 overflow-y-auto flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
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
              <div className="flex flex-col items-end shrink-0 gap-1">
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
                Unavailable
              </span>
            )}
          </div>

          {resolved.description && (
            <p className="text-xs text-[rgb(var(--muted))] leading-relaxed whitespace-pre-line">
              {resolved.description}
            </p>
          )}
        </div>

        <div className="px-4 sm:px-5 pb-4 pt-1 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 px-4 rounded-xl bg-[rgb(var(--panel-2))] hover:bg-[rgb(var(--line)/0.1)] border border-[rgb(var(--line)/0.12)] text-xs font-black transition cursor-pointer"
          >
            Close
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
}: {
  item: MenuItemRow;
  resolved: ResolvedItemContent;
  restaurant: RestaurantRow;
  onSelect: () => void;
}) {
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [item.image_url]);

  const { discount } = resolved;

  return (
    <article
      className={`group flex flex-col gap-2 min-w-0 ${
        item.is_available ? '' : 'opacity-60'
      }`}
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={`View details: ${resolved.name}`}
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
          className="absolute bottom-2 end-2 w-7 h-7 rounded-lg bg-black/65 text-white flex items-center justify-center backdrop-blur-sm group-hover:bg-indigo-600 transition"
        >
          <Eye className="w-3.5 h-3.5" />
        </span>

        {!item.is_available && (
          <span className="absolute top-2 start-2 px-1.5 py-0.5 rounded-md bg-rose-600/95 text-white text-[10px] font-black leading-none">
            Unavailable
          </span>
        )}
      </button>

      <div className="flex items-start justify-between gap-1.5 px-0.5 min-w-0">
        <div className="min-w-0 flex-1 space-y-0.5">
          <h3 className="text-xs font-black leading-snug line-clamp-1">
            {resolved.name}
          </h3>
          {discount.hasDiscount ? (
            <div className="text-[10px] font-bold line-through text-[rgb(var(--muted))] tabular-nums truncate">
              {discount.originalPriceText}
            </div>
          ) : (
            <div className="text-[11px] font-extrabold text-indigo-500 dark:text-indigo-400 tabular-nums truncate">
              {resolved.priceText}
            </div>
          )}
        </div>

        {discount.hasDiscount && (
          <div className="flex flex-col items-end shrink-0 gap-0.5">
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-[9px] font-black text-emerald-500 leading-none tabular-nums">
              -{discount.discountPercent}%
            </span>
            <span className="text-[11px] font-black text-indigo-500 dark:text-indigo-400 leading-tight tabular-nums">
              {discount.discountedPriceText}
            </span>
          </div>
        )}
      </div>
    </article>
  );
}

function CategoryShowcase({
  items,
  restaurant,
  lang,
  currencyCode,
  promotions,
  zonedNow,
  rtl,
  onSelectItem,
}: {
  items: MenuItemRow[];
  restaurant: RestaurantRow;
  lang: LangCode;
  currencyCode: string;
  promotions: PromotionRow[];
  zonedNow: { dateStr: string; dayShort: string; dayKey: string; hhmm: string };
  rtl: boolean;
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
    const pos = Math.abs(el.scrollLeft);
    setCanPrev(pos > 4);
    setCanNext(pos < maxScroll - 4);
  }, []);

  useEffect(() => {
    updateScrollButtons();
    window.addEventListener('resize', updateScrollButtons);
    return () => window.removeEventListener('resize', updateScrollButtons);
  }, [updateScrollButtons, items.length]);

  const slideBy = (direction: 'prev' | 'next') => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(240, Math.round(el.clientWidth * 0.75));
    const delta =
      direction === 'next' ? (rtl ? -step : step) : rtl ? step : -step;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  return (
    <div className="space-y-3">
      {/* Mobile horizontal rail; Desktop responsive grid */}
      <div
        ref={trackRef}
        onScroll={updateScrollButtons}
        className="flex md:grid md:grid-cols-3 lg:grid-cols-4 gap-3.5 overflow-x-auto md:overflow-visible no-scrollbar snap-x snap-mandatory scroll-smooth pb-1"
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
            <div
              key={item.id}
              className="w-[144px] sm:w-[164px] md:w-auto shrink-0 snap-start"
            >
              <CompactProductTile
                item={item}
                resolved={resolved}
                restaurant={restaurant}
                onSelect={() => onSelectItem(item.id)}
              />
            </div>
          );
        })}
      </div>

      {(canPrev || canNext) && (
        <div className="flex md:hidden items-center justify-between gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => slideBy('prev')}
            disabled={!canPrev}
            aria-label="Previous"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[11px] font-black disabled:opacity-35 disabled:pointer-events-none transition cursor-pointer"
          >
            {rtl ? (
              <ChevronRight className="w-3.5 h-3.5" aria-hidden />
            ) : (
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden />
            )}
            <span>Previous</span>
          </button>

          <button
            type="button"
            onClick={() => slideBy('next')}
            disabled={!canNext}
            aria-label="Next"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[11px] font-black disabled:opacity-35 disabled:pointer-events-none transition cursor-pointer"
          >
            <span>Next</span>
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

  const supabase = useMemo(() => getSupabaseClient(), []);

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

  const langTarget = useMemo(
    () => ({
      scope: 'client' as const,
      recordId: restaurant?.id ?? (rawParam || null),
    }),
    [restaurant?.id, rawParam]
  );

  const {
    language: lang,
    dir,
    saving: savingLang,
    changeLanguage,
  } = useManagedLanguage({
    supabase: supabase as unknown as SupabaseLikeClient | null,
    target: langTarget,
    askAdminOnOpen: false,
    syncDocument: true,
    syncGoogleTranslateCookie: true,
  });

  const rtl = dir === 'rtl';

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem('theme');
      if (savedTheme === 'light' || savedTheme === 'dark') {
        setTheme(savedTheme);
        document.documentElement.classList.toggle('dark', savedTheme === 'dark');
      }
    } catch {
      // ignore
    }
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

      const normalizedRestaurant: RestaurantRow = {
        id: String(row.id),
        slug: typeof row.slug === 'string' ? row.slug : null,
        name: String(row.name ?? ''),
        logo_url: resolveMediaUrl(
          typeof row.logo_url === 'string' ? row.logo_url : null,
          supabase,
          STORAGE_BUCKET
        ),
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
      setErrorMsg(msg || 'Failed to load restaurant menu.');
    } finally {
      setLoading(false);
    }
  }, [rawParam, supabase]);

  useEffect(() => {
    void loadMenuData();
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
        title: 'All',
        items: orphanItems,
      });
    }

    if (selectedCategoryKey === 'all') {
      return sections.filter((s) => s.items.length > 0);
    }
    return sections.filter((s) => s.key === selectedCategoryKey);
  }, [categories, items, lang, selectedCategoryKey]);

  const handleSelectCategory = (key: string) => {
    setSelectedCategoryKey(key);
    if (key !== 'all') {
      requestAnimationFrame(() => {
        document
          .getElementById(`category-${key}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
      dir={dir}
      lang={lang}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } min-h-dvh w-full overflow-x-clip bg-[rgb(var(--bg))] text-[rgb(var(--fg))] transition-colors duration-200`}
    >
      <div className="w-full max-w-6xl mx-auto min-h-dvh bg-[rgb(var(--bg))] border-x border-[rgb(var(--line)/0.08)] flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-[rgb(var(--panel)/0.96)] backdrop-blur-xl border-b border-[rgb(var(--line)/0.08)] px-3.5 sm:px-6 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandMark
              logoUrl={restaurant?.logo_url}
              name={restaurant?.name || 'Restaurant'}
              sizeClass="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl"
              textClass="text-sm"
            />

            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black truncate leading-tight">
                {restaurant?.name || 'Menu'}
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
                  <span>{openStatus ? 'Open Now' : 'Closed'}</span>
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {restaurant && (
              <button
                type="button"
                onClick={() => setInfoModalOpen(true)}
                aria-label="Restaurant information"
                className="h-8 sm:h-9 px-2.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center gap-1.5 text-indigo-500 dark:text-indigo-400 hover:border-indigo-500/40 transition cursor-pointer shrink-0"
              >
                <Info className="w-4 h-4 shrink-0" aria-hidden />
                <span className="hidden sm:inline text-xs font-bold">Info</span>
              </button>
            )}

            <LanguageSwitcher
              value={lang}
              disabled={savingLang}
              onChange={(nextLang) => void changeLanguage(nextLang)}
            />

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label="Toggle theme"
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600" aria-hidden />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 px-3.5 sm:px-6 py-4 pb-12 flex flex-col space-y-5 min-w-0">
          {loading ? (
            <div className="my-auto bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-10 flex items-center justify-center gap-2 text-xs font-bold text-[rgb(var(--muted))]">
              <Loader2
                className="w-4 h-4 animate-spin text-indigo-500"
                aria-hidden
              />
              <span>Loading menu...</span>
            </div>
          ) : errorMsg ? (
            <div className="bg-rose-500/10 border border-rose-500/25 text-rose-500 rounded-2xl p-4 flex items-center gap-2 text-xs font-bold">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
              <span>{errorMsg}</span>
            </div>
          ) : !restaurant ? (
            <div className="my-auto bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-8 text-center text-xs font-bold text-[rgb(var(--muted))]">
              Restaurant not found.
            </div>
          ) : (
            <>
              <nav
                aria-label="Menu categories"
                className="sticky top-16 z-20 -mx-3.5 sm:-mx-6 px-3.5 sm:px-6 py-2.5 bg-[rgb(var(--bg)/0.92)] backdrop-blur-md border-b border-[rgb(var(--line)/0.06)] flex items-center gap-2 overflow-x-auto no-scrollbar"
              >
                <button
                  type="button"
                  onClick={() => handleSelectCategory('all')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer shrink-0 border ${
                    selectedCategoryKey === 'all'
                      ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/25'
                      : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))] border-[rgb(var(--line)/0.1)] hover:text-[rgb(var(--fg))]'
                  }`}
                >
                  All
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
              </nav>

              {groupedSections.length === 0 ? (
                <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-8 text-center text-xs text-[rgb(var(--muted))]">
                  No menu items available in this category.
                </div>
              ) : (
                <div className="space-y-6">
                  {groupedSections.map((section) => (
                    <section
                      key={section.id}
                      id={`category-${section.key}`}
                      className="scroll-mt-32 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-5 shadow-sm space-y-4 min-w-0"
                    >
                      <div className="pb-3 border-b border-[rgb(var(--line)/0.08)] flex items-center justify-between gap-2">
                        <h2 className="text-sm sm:text-base font-black tracking-tight truncate">
                          {section.title}
                        </h2>
                        <span className="px-2 py-0.5 rounded-lg bg-[rgb(var(--panel-2))] text-[11px] font-black text-[rgb(var(--muted))] tabular-nums shrink-0">
                          {section.items.length}
                        </span>
                      </div>

                      <CategoryShowcase
                        items={section.items}
                        restaurant={restaurant}
                        lang={lang}
                        currencyCode={currencyCode}
                        promotions={promotions}
                        zonedNow={zonedNow}
                        rtl={rtl}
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
          />

          <MenuItemModal
            item={activeItem}
            resolved={activeResolvedItem}
            restaurant={restaurant}
            onClose={() => setSelectedItemId(null)}
          />
        </>
      )}
    </div>
  );
}