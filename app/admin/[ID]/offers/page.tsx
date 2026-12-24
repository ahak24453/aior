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
  Tag,
  Calendar,
  Store,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Moon,
  Sun,
  Search,
  X,
  StopCircle,
  Image as ImageIcon,
  Layers,
  Lock,
  CreditCard,
} from 'lucide-react';
import {
  SubscriptionGate,
  type SubscriptionState,
} from '@/components/SubscriptionGate';

type LangCode = 'ar' | 'en' | 'es' | 'fr' | 'ru';
type PromotionScope = 'full_menu' | 'selected_items';
type AudienceType = 'everyone' | 'new_customers' | 'returning_customers';
type ScheduleMode = 'full_day_full_week' | 'custom';
type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

interface RestaurantRow {
  id: string;
  owner_id: string;
  name: string;
  logo_url: string | null;
  currency_code: string;
  preferred_language: LangCode | null;
}

interface CategoryRow {
  id: string;
  category_key: string;
  title_i18n: Record<string, string> | null;
  sort_order: number;
  is_active: boolean;
}

interface MenuItemRow {
  id: string;
  category_id: string | null;
  category_key: string;
  price: number;
  is_available: boolean;
  translations: Record<string, { name?: string; description?: string }> | null;
}

interface PromotionRow {
  id: string;
  restaurant_id: string;
  scope: PromotionScope;
  title: string;
  discount_percent: number;
  target_audience: AudienceType;
  starts_at: string;
  ends_at: string | null;
  schedule_mode: ScheduleMode;
  active_days: DayKey[] | null;
  is_active: boolean;
  item_ids?: string[];
}

const SUPPORTED_LANGS: LangCode[] = ['ar', 'en', 'es', 'fr', 'ru'];
const ALL_DAYS: { key: DayKey; en: string; ar: string }[] = [
  { key: 'mon', en: 'Monday', ar: 'الإثنين' },
  { key: 'tue', en: 'Tuesday', ar: 'الثلاثاء' },
  { key: 'wed', en: 'Wednesday', ar: 'الأربعاء' },
  { key: 'thu', en: 'Thursday', ar: 'الخميس' },
  { key: 'fri', en: 'Friday', ar: 'الجمعة' },
  { key: 'sat', en: 'Saturday', ar: 'السبت' },
  { key: 'sun', en: 'Sunday', ar: 'الأحد' },
];

function parseLangCode(val: unknown): LangCode | null {
  if (typeof val !== 'string') return null;
  const normalized = val.trim().toLowerCase().slice(0, 2);
  return SUPPORTED_LANGS.includes(normalized as LangCode)
    ? (normalized as LangCode)
    : null;
}

function startOfUtcDayMs(ms: number): number {
  const d = new Date(ms);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}

function isSubscriptionRowLocked(
  row:
    | {
        subscription_status?: string | null;
        grace_period_started_at?: string | null;
      }
    | null
    | undefined
): boolean {
  if (!row) return false;
  const status = (row.subscription_status ?? '').toLowerCase().trim();
  if (status === 'unpaid' || status === 'suspended') return true;
  if (row.grace_period_started_at) {
    const graceMs = Date.parse(row.grace_period_started_at);
    if (
      !Number.isNaN(graceMs) &&
      startOfUtcDayMs(Date.now()) >= startOfUtcDayMs(graceMs)
    ) {
      return true;
    }
  }
  return false;
}

type GlobalWithSupabase = typeof globalThis & {
  __allinone_supabase_default__?: SupabaseClient;
};

function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const g = globalThis as GlobalWithSupabase;
  if (g.__allinone_supabase_default__) return g.__allinone_supabase_default__;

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
  g.__allinone_supabase_default__ = client;
  return client;
}

function formatDateDMY(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getCategoryTitle(cat: CategoryRow, lang: LangCode): string {
  const t = cat.title_i18n ?? {};
  const order: LangCode[] = [lang, 'en', 'ar', 'fr', 'es', 'ru'];
  for (const code of order) {
    const val = t[code]?.trim();
    if (val) return val;
  }
  return cat.category_key || 'Category';
}

function getItemName(item: MenuItemRow, preferredLang: LangCode): string {
  const tr = item.translations ?? {};
  const order: LangCode[] = [preferredLang, 'en', 'ar', 'fr', 'es', 'ru'];
  for (const code of order) {
    const val = tr[code]?.name?.trim();
    if (val) return val;
  }
  return 'Untitled item';
}

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition';

export default function OffersAndDiscountsPage() {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const router = useRouter();

  const restaurantId = useMemo(() => {
    if (typeof params?.id === 'string' && params.id.trim()) {
      return params.id.trim();
    }
    const match = pathname?.match(/\/admin\/([^/]+)\/offers/);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, pathname]);

  const paymentHref = useMemo(
    () =>
      restaurantId
        ? `/admin/${encodeURIComponent(restaurantId)}/payment`
        : '/admin',
    [restaurantId]
  );

  const [ownerLang, setOwnerLang] = useState<LangCode>('ar');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [todayIso, setTodayIso] = useState<string>('2026-12-18');
  const [subscriptionLocked, setSubscriptionLocked] = useState<boolean>(false);

  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItemRow[]>([]);
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Full menu promotion state
  const [fullDiscount, setFullDiscount] = useState('15');
  const [fullStartDate, setFullStartDate] = useState('2026-12-18');
  const [fullEndDate, setFullEndDate] = useState('');
  const [fullScheduleMode, setFullScheduleMode] =
    useState<ScheduleMode>('full_day_full_week');
  const [fullCustomDays, setFullCustomDays] = useState<DayKey[]>([
    'mon',
    'tue',
    'wed',
    'thu',
    'fri',
  ]);

  // Selected items / categories promotion state
  const [itemDiscount, setItemDiscount] = useState('20');
  const [itemStartDate, setItemStartDate] = useState('2026-12-18');
  const [itemEndDate, setItemEndDate] = useState('');
  const [itemScheduleMode, setItemScheduleMode] =
    useState<ScheduleMode>('full_day_full_week');
  const [itemCustomDays, setItemCustomDays] = useState<DayKey[]>([
    'mon',
    'tue',
    'wed',
    'thu',
    'fri',
  ]);
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [itemSearch, setItemSearch] = useState('');

  // Custom days modal state
  const [daysModalTarget, setDaysModalTarget] = useState<
    null | 'full_menu' | 'selected_items'
  >(null);
  const [draftDays, setDraftDays] = useState<DayKey[]>([]);

  // Bulk stop/delete selection
  const [selectedPromoIds, setSelectedPromoIds] = useState<string[]>([]);

  const rtl = ownerLang === 'ar';

  const handleSubscriptionStateChange = useCallback(
    (state: SubscriptionState) => {
      const gateLang = parseLangCode(state.language);
      if (gateLang) {
        setOwnerLang(gateLang);
      }
      const status = (state.status ?? '').toLowerCase().trim();
      setSubscriptionLocked(
        Boolean(state.isLocked) ||
          Boolean(state.isBlocked) ||
          status === 'unpaid' ||
          status === 'suspended'
      );
    },
    []
  );

  useEffect(() => {
    const localToday = getLocalTodayIso();
    setTodayIso(localToday);
    setFullStartDate((prev) => (prev === '2026-12-18' ? localToday : prev));
    setItemStartDate((prev) => (prev === '2026-12-18' ? localToday : prev));

    try {
      const saved =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      setTheme(saved);
      document.documentElement.classList.toggle('dark', saved === 'dark');
    } catch {
      setTheme('dark');
    }
  }, []);

  useEffect(() => {
    const prevLang = document.documentElement.lang;
    const prevDir = document.documentElement.dir;

    document.documentElement.lang = ownerLang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';

    return () => {
      if (prevLang) document.documentElement.lang = prevLang;
      if (prevDir) document.documentElement.dir = prevDir;
    };
  }, [ownerLang, rtl]);

  useEffect(() => {
    if (!daysModalTarget) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDaysModalTarget(null);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [daysModalTarget]);

  const toggleTheme = () => {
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

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  }, []);

  const loadData = useCallback(async () => {
    if (!restaurantId) {
      setLoading(false);
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase is not configured.');
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const [restoRes, catsRes, itemsRes, promosRes, promoItemsRes] =
        await Promise.all([
          supabase
            .from('restaurants')
            .select(
              'id, owner_id, name, logo_url, currency_code, preferred_language, subscription_status, grace_period_started_at'
            )
            .eq('id', restaurantId)
            .maybeSingle(),
          supabase
            .from('menu_categories')
            .select('id, category_key, title_i18n, sort_order, is_active')
            .eq('restaurant_id', restaurantId)
            .order('sort_order', { ascending: true }),
          supabase
            .from('menu_items')
            .select(
              'id, category_id, category_key, price, is_available, translations'
            )
            .eq('restaurant_id', restaurantId)
            .order('sort_order', { ascending: true }),
          supabase
            .from('restaurant_promotions')
            .select('*')
            .eq('restaurant_id', restaurantId)
            .order('created_at', { ascending: false }),
          supabase
            .from('restaurant_promotion_items')
            .select('promotion_id, menu_item_id'),
        ]);

      if (restoRes.error) throw restoRes.error;
      if (catsRes.error) throw catsRes.error;
      if (itemsRes.error) throw itemsRes.error;
      if (promosRes.error) throw promosRes.error;

      const resto = (restoRes.data as RestaurantRow | null) ?? null;
      setRestaurant(resto);
      setSubscriptionLocked(isSubscriptionRowLocked(restoRes.data));

      let resolvedLang: LangCode = 'ar';
      const restoLang = parseLangCode(resto?.preferred_language);
      if (restoLang) {
        resolvedLang = restoLang;
      } else {
        const profileLookupId = resto?.owner_id || user?.id;
        if (profileLookupId) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('preferred_language')
            .eq('id', profileLookupId)
            .maybeSingle();

          const profileLang = parseLangCode(profile?.preferred_language);
          const metaLang = parseLangCode(user?.user_metadata?.preferred_language);
          if (profileLang) {
            resolvedLang = profileLang;
          } else if (metaLang) {
            resolvedLang = metaLang;
          }
        } else {
          const metaLang = parseLangCode(user?.user_metadata?.preferred_language);
          if (metaLang) resolvedLang = metaLang;
        }
      }
      setOwnerLang(resolvedLang);

      setCategories((catsRes.data ?? []) as CategoryRow[]);
      setMenuItems((itemsRes.data ?? []) as MenuItemRow[]);

      const mapByPromo = new Map<string, string[]>();
      (
        promoItemsRes.data ?? []
      ).forEach((row: { promotion_id: string; menu_item_id: string }) => {
        const list = mapByPromo.get(row.promotion_id) ?? [];
        list.push(row.menu_item_id);
        mapByPromo.set(row.promotion_id, list);
      });

      const parsedPromos = ((promosRes.data ?? []) as PromotionRow[]).map(
        (p) => ({
          ...p,
          item_ids: mapByPromo.get(p.id) ?? [],
        })
      );
      setPromotions(parsedPromos);
      setSelectedPromoIds((prev) =>
        prev.filter((id) => parsedPromos.some((p) => p.id === id))
      );
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to load offers.'
      );
    } finally {
      setLoading(false);
    }
  }, [restaurantId, notify]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const openDaysModal = (target: 'full_menu' | 'selected_items') => {
    if (subscriptionLocked) return;
    setDaysModalTarget(target);
    setDraftDays(
      target === 'full_menu' ? [...fullCustomDays] : [...itemCustomDays]
    );
  };

  const handleScheduleSelectChange = (
    target: 'full_menu' | 'selected_items',
    nextMode: ScheduleMode
  ) => {
    if (subscriptionLocked) return;
    if (target === 'full_menu') {
      setFullScheduleMode(nextMode);
      if (nextMode === 'custom') openDaysModal('full_menu');
    } else {
      setItemScheduleMode(nextMode);
      if (nextMode === 'custom') openDaysModal('selected_items');
    }
  };

  const toggleDraftDay = (day: DayKey) => {
    setDraftDays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day]
    );
  };

  const confirmCustomDays = () => {
    const chosen: DayKey[] =
      draftDays.length > 0 ? draftDays : ['mon', 'tue', 'wed', 'thu', 'fri'];
    if (daysModalTarget === 'full_menu') {
      setFullCustomDays(chosen);
      setFullScheduleMode('custom');
    } else if (daysModalTarget === 'selected_items') {
      setItemCustomDays(chosen);
      setItemScheduleMode('custom');
    }
    setDaysModalTarget(null);
  };

  const groupedCategories = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    const groups: {
      id: string;
      title: string;
      items: MenuItemRow[];
    }[] = [];

    for (const cat of categories) {
      const catItems = menuItems.filter((item) => {
        const belongs =
          item.category_id === cat.id ||
          (!item.category_id && item.category_key === cat.category_key);
        if (!belongs) return false;
        if (!q) return true;
        return (
          getItemName(item, ownerLang).toLowerCase().includes(q) ||
          getCategoryTitle(cat, ownerLang).toLowerCase().includes(q)
        );
      });
      if (catItems.length > 0 || !q) {
        groups.push({
          id: cat.id,
          title: getCategoryTitle(cat, ownerLang),
          items: catItems,
        });
      }
    }

    const uncategorized = menuItems.filter((item) => {
      const matchesAnyCat = categories.some(
        (cat) =>
          item.category_id === cat.id ||
          (!item.category_id && item.category_key === cat.category_key)
      );
      if (matchesAnyCat) return false;
      if (!q) return true;
      return getItemName(item, ownerLang).toLowerCase().includes(q);
    });

    if (uncategorized.length > 0) {
      groups.push({
        id: '__uncategorized__',
        title: rtl ? 'بدون قسم' : 'Uncategorized',
        items: uncategorized,
      });
    }

    return groups;
  }, [categories, menuItems, itemSearch, ownerLang, rtl]);

  const toggleItemSelection = (id: string) => {
    if (subscriptionLocked) return;
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleCategorySelection = (groupItems: MenuItemRow[]) => {
    if (subscriptionLocked) return;
    const ids = groupItems.map((i) => i.id);
    if (ids.length === 0) return;
    const allSelected = ids.every((id) => selectedItemIds.includes(id));
    setSelectedItemIds((prev) =>
      allSelected
        ? prev.filter((id) => !ids.includes(id))
        : Array.from(new Set([...prev, ...ids]))
    );
  };

  const handleCreateFullMenuPromo = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || subscriptionLocked || !restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const pct = Number(fullDiscount);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      notify(
        'error',
        rtl
          ? 'نسبة التخفيض يجب أن تكون بين 1% و 100%.'
          : 'Discount must be between 1% and 100%.'
      );
      return;
    }

    if (fullEndDate && fullStartDate && fullEndDate < fullStartDate) {
      notify(
        'error',
        rtl
          ? 'تاريخ النهاية يجب أن يكون بعد تاريخ البداية أو مساوياً له.'
          : 'End date must be on or after start date.'
      );
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('restaurant_promotions').insert({
        restaurant_id: restaurantId,
        scope: 'full_menu',
        title: rtl
          ? `تخفيض المنيو كامل ${pct}%`
          : `Full menu ${pct}% off`,
        discount_percent: pct,
        target_audience: 'everyone',
        starts_at: fullStartDate || todayIso,
        ends_at: fullEndDate || null,
        schedule_mode: fullScheduleMode,
        active_days:
          fullScheduleMode === 'custom'
            ? fullCustomDays
            : ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
        is_active: true,
      });
      if (error) throw error;
      notify(
        'success',
        rtl ? 'تم إنشاء عرض المنيو كامل.' : 'Full menu promotion created.'
      );
      await loadData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to create promotion.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSelectedItemsPromo = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || subscriptionLocked || !restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (selectedItemIds.length === 0) {
      notify(
        'error',
        rtl
          ? 'يجب اختيار صنف واحد على الأقل من المنيو.'
          : 'You need to select at least one menu item.'
      );
      return;
    }

    const pct = Number(itemDiscount);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      notify(
        'error',
        rtl
          ? 'نسبة التخفيض يجب أن تكون بين 1% و 100%.'
          : 'Discount must be between 1% and 100%.'
      );
      return;
    }

    if (itemEndDate && itemStartDate && itemEndDate < itemStartDate) {
      notify(
        'error',
        rtl
          ? 'تاريخ النهاية يجب أن يكون بعد تاريخ البداية أو مساوياً له.'
          : 'End date must be on or after start date.'
      );
      return;
    }

    setSaving(true);
    try {
      const { data: created, error } = await supabase
        .from('restaurant_promotions')
        .insert({
          restaurant_id: restaurantId,
          scope: 'selected_items',
          title: rtl
            ? `تخفيض أصناف مختارة ${pct}%`
            : `Selected items ${pct}% off`,
          discount_percent: pct,
          target_audience: 'everyone',
          starts_at: itemStartDate || todayIso,
          ends_at: itemEndDate || null,
          schedule_mode: itemScheduleMode,
          active_days:
            itemScheduleMode === 'custom'
              ? itemCustomDays
              : ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
          is_active: true,
        })
        .select('id')
        .single();

      if (error) throw error;

      const linkRows = selectedItemIds.map((menu_item_id) => ({
        promotion_id: created.id,
        menu_item_id,
      }));
      const { error: linkError } = await supabase
        .from('restaurant_promotion_items')
        .insert(linkRows);
      if (linkError) throw linkError;

      setSelectedItemIds([]);
      notify(
        'success',
        rtl
          ? 'تم إنشاء عرض الأصناف المختارة.'
          : 'Selected items promotion created.'
      );
      await loadData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to create promotion.'
      );
    } finally {
      setSaving(false);
    }
  };

  const togglePromoSelection = (id: string) => {
    if (subscriptionLocked) return;
    setSelectedPromoIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleStopSelectedPromotions = async () => {
    if (selectedPromoIds.length === 0 || saving || subscriptionLocked) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSaving(true);
    try {
      const { error } = await supabase
        .from('restaurant_promotions')
        .delete()
        .in('id', selectedPromoIds)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;

      setPromotions((prev) =>
        prev.filter((p) => !selectedPromoIds.includes(p.id))
      );
      setSelectedPromoIds([]);
      notify(
        'success',
        rtl
          ? 'تم إيقاف وحذف العروض المحددة.'
          : 'Selected promotions stopped and deleted.'
      );
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Failed to stop selected promotions.'
      );
    } finally {
      setSaving(false);
    }
  };

  const togglePromotionActive = async (promo: PromotionRow) => {
    if (subscriptionLocked) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const nextVal = !promo.is_active;
    setPromotions((prev) =>
      prev.map((p) => (p.id === promo.id ? { ...p, is_active: nextVal } : p))
    );
    const { error } = await supabase
      .from('restaurant_promotions')
      .update({ is_active: nextVal })
      .eq('id', promo.id);
    if (error) {
      notify('error', error.message);
      await loadData();
    }
  };

  const deletePromotion = async (id: string) => {
    if (subscriptionLocked) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { error } = await supabase
      .from('restaurant_promotions')
      .delete()
      .eq('id', id);
    if (error) {
      notify('error', error.message);
      return;
    }
    setPromotions((prev) => prev.filter((p) => p.id !== id));
    setSelectedPromoIds((prev) => prev.filter((x) => x !== id));
    notify('success', rtl ? 'تم حذف العرض.' : 'Promotion deleted.');
  };

  const storeLabel = restaurant?.name?.trim() || restaurantId;
  const currency = restaurant?.currency_code || 'USD';

  const formatScheduleSummary = (
    startDate: string,
    endDate: string | null,
    mode: ScheduleMode,
    days: DayKey[] | null
  ) => {
    const range = endDate
      ? `${rtl ? 'من' : 'From'} ${formatDateDMY(startDate)} ${
          rtl ? 'إلى' : 'to'
        } ${formatDateDMY(endDate)}`
      : `${rtl ? 'من' : 'From'} ${formatDateDMY(startDate)}`;

    if (mode === 'full_day_full_week') {
      return `${range}, ${
        rtl ? 'طوال اليوم، طوال الأسبوع' : 'Full day, Full week'
      }`;
    }
    const dayLabels = (
      days && days.length > 0 ? days : ['mon', 'tue', 'wed', 'thu', 'fri']
    )
      .map((k) => ALL_DAYS.find((d) => d.key === k)?.[rtl ? 'ar' : 'en'] || k)
      .join(', ');
    return `${range}, ${
      rtl ? 'أيام مخصصة:' : 'Custom days:'
    } ${dayLabels}`;
  };

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      suppressHydrationWarning
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      <SubscriptionGate
        restaurantId={restaurantId}
        paymentHref={paymentHref}
        onStateChange={handleSubscriptionStateChange}
      >
        {subscriptionLocked ? (
          <main className="max-w-xl mx-auto px-3 sm:px-6 py-10 sm:py-14">
            <div
              role="alert"
              className="rounded-3xl border border-rose-500/35 bg-[rgb(var(--panel))] p-5 sm:p-8 shadow-2xl space-y-5 text-center"
            >
              <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto">
                <Lock className="w-7 h-7 text-rose-400" aria-hidden />
              </div>
              <div className="space-y-2">
                <h1 className="text-base sm:text-xl font-black text-rose-400">
                  {rtl
                    ? 'الاشتراك غير مؤدى أو متوقف'
                    : 'Subscription Inactive or Unpaid'}
                </h1>
                <p className="text-xs sm:text-sm text-[rgb(var(--muted))] leading-relaxed">
                  {rtl
                    ? 'صفحة العروض والتخفيضات مقفلة حتى يتم تفعيل الاشتراك وإتمام الدفع.'
                    : 'Offers & Discounts is locked until the subscription is active and paid.'}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
                <button
                  type="button"
                  onClick={() => router.push(`/admin/${restaurantId}`)}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] font-bold py-3 px-4 text-xs cursor-pointer"
                >
                  <ArrowLeft
                    className="w-4 h-4 rtl:rotate-180"
                    aria-hidden
                  />
                  <span>{rtl ? 'رجوع' : 'Back'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => router.push(paymentHref)}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3 px-5 text-xs shadow-lg shadow-indigo-600/30 cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" aria-hidden />
                  <span>{rtl ? 'الانتقال إلى الدفع' : 'Go to Payment'}</span>
                </button>
              </div>
            </div>
          </main>
        ) : (
          <>
            <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
              <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-2.5 min-w-0">
                <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => router.push(`/admin/${restaurantId}`)}
                    aria-label={rtl ? 'رجوع' : 'Back'}
                    className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] px-3 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0"
                  >
                    <ArrowLeft
                      className="w-4 h-4 rtl:rotate-180 shrink-0"
                      aria-hidden
                    />
                    <span className="hidden sm:inline">
                      {rtl ? 'رجوع' : 'Back'}
                    </span>
                  </button>

                  {restaurant?.logo_url ? (
                    <img
                      src={restaurant.logo_url}
                      alt={storeLabel}
                      className="w-9 h-9 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                      <ImageIcon
                        className="w-4 h-4 text-[rgb(var(--muted))]"
                        aria-hidden
                      />
                    </div>
                  )}

                  <div className="min-w-0">
                    <h1 className="text-sm sm:text-lg font-black truncate">
                      {storeLabel}
                    </h1>
                    <p className="text-[11px] text-[rgb(var(--muted))] truncate">
                      {rtl ? 'العروض والتخفيضات' : 'Offers & Discounts'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label="Toggle theme"
                  className="w-9 h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] cursor-pointer shrink-0"
                >
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4" aria-hidden />
                  ) : (
                    <Moon className="w-4 h-4" aria-hidden />
                  )}
                </button>
              </div>
            </header>

            <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-6">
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
                  <span className="break-words">{feedback.text}</span>
                </div>
              )}

              {loading ? (
                <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-12 flex items-center justify-center gap-2.5 text-sm font-bold text-[rgb(var(--muted))]">
                  <Loader2
                    className="w-5 h-5 animate-spin text-indigo-500"
                    aria-hidden
                  />
                  <span>
                    {rtl ? 'جاري التحميل...' : 'Loading offers...'}
                  </span>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                    {/* Full menu promotion */}
                    <form
                      onSubmit={handleCreateFullMenuPromo}
                      className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4 min-w-0"
                    >
                      <div>
                        <span className="inline-flex items-center text-[11px] font-black uppercase tracking-wider text-indigo-500">
                          {rtl ? 'المنيو كامل' : 'Full menu'}
                        </span>
                        <h2 className="text-base sm:text-lg font-black mt-1">
                          {rtl
                            ? 'إنشاء عرض على المنيو بالكامل'
                            : 'Create a full menu promotion'}
                        </h2>
                      </div>

                      <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 border border-[rgb(var(--line)/0.08)] min-w-0">
                        <div className="text-[11px] font-bold text-[rgb(var(--muted))] flex items-center gap-1.5">
                          <Store
                            className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                            aria-hidden
                          />
                          <span>
                            {rtl ? 'الفروع المختارة' : 'Selected stores'}
                          </span>
                        </div>
                        <div className="text-xs font-black mt-1 truncate">
                          {storeLabel}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                            {rtl ? 'نسبة التخفيض' : 'Discount (%)'}
                          </label>
                          <div className="relative flex items-center">
                            <input
                              type="number"
                              min="1"
                              max="100"
                              step="0.5"
                              value={fullDiscount}
                              onChange={(e) => setFullDiscount(e.target.value)}
                              className={`${inputCls} pe-9 tabular-nums`}
                            />
                            <span className="absolute end-3 text-xs font-black text-indigo-500">
                              %
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                            {rtl ? 'تاريخ البداية' : 'Start date'}
                          </label>
                          <input
                            type="date"
                            value={fullStartDate}
                            onChange={(e) => setFullStartDate(e.target.value)}
                            className={inputCls}
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                            {rtl ? 'تاريخ النهاية' : 'End date'}
                          </label>
                          <input
                            type="date"
                            value={fullEndDate}
                            min={fullStartDate || undefined}
                            onChange={(e) => setFullEndDate(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      </div>

                      <div className="rounded-2xl bg-[rgb(var(--panel-2)/0.7)] border border-[rgb(var(--line)/0.08)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="text-xs font-bold flex items-center gap-2 min-w-0">
                          <Calendar
                            className="w-4 h-4 text-emerald-500 shrink-0"
                            aria-hidden
                          />
                          <span className="truncate">
                            {formatScheduleSummary(
                              fullStartDate,
                              fullEndDate || null,
                              fullScheduleMode,
                              fullCustomDays
                            )}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            value={fullScheduleMode}
                            onChange={(e) =>
                              handleScheduleSelectChange(
                                'full_menu',
                                e.target.value as ScheduleMode
                              )
                            }
                            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                          >
                            <option value="full_day_full_week">
                              {rtl ? 'طوال الأسبوع' : 'Full week'}
                            </option>
                            <option value="custom">
                              {rtl ? 'مخصص' : 'Custom'}
                            </option>
                          </select>
                          {fullScheduleMode === 'custom' && (
                            <button
                              type="button"
                              onClick={() => openDaysModal('full_menu')}
                              className="px-2.5 py-1.5 rounded-lg bg-indigo-500/15 text-indigo-400 text-[11px] font-black cursor-pointer"
                            >
                              {rtl ? 'الأيام' : 'Days'}
                            </button>
                          )}
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={saving}
                        className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer disabled:opacity-60"
                      >
                        {saving && (
                          <Loader2
                            className="w-4 h-4 animate-spin"
                            aria-hidden
                          />
                        )}
                        <span>
                          {rtl
                            ? 'إنشاء عرض المنيو كامل'
                            : 'Create full menu promotion'}
                        </span>
                      </button>
                    </form>

                    {/* Selected items / categories promotion */}
                    <form
                      onSubmit={handleCreateSelectedItemsPromo}
                      className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4 min-w-0"
                    >
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-500">
                          <Tag className="w-3.5 h-3.5" aria-hidden />
                          {rtl ? 'أصناف أو أقسام مختارة' : 'Selected items'}
                        </span>
                        <h2 className="text-base sm:text-lg font-black mt-1">
                          {rtl
                            ? 'إنشاء عرض على مستوى الأصناف أو الأقسام'
                            : 'Create an item level promotion'}
                        </h2>
                      </div>

                      <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 border border-[rgb(var(--line)/0.08)] min-w-0">
                        <div className="text-[11px] font-bold text-[rgb(var(--muted))] flex items-center gap-1.5">
                          <Store
                            className="w-3.5 h-3.5 text-amber-500 shrink-0"
                            aria-hidden
                          />
                          <span>
                            {rtl ? 'الفروع المختارة' : 'Selected stores'}
                          </span>
                        </div>
                        <div className="text-xs font-black mt-1 truncate">
                          {storeLabel}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                            {rtl ? 'نسبة التخفيض' : 'Discount (%)'}
                          </label>
                          <div className="relative flex items-center">
                            <input
                              type="number"
                              min="1"
                              max="100"
                              step="0.5"
                              value={itemDiscount}
                              onChange={(e) => setItemDiscount(e.target.value)}
                              className={`${inputCls} pe-9 tabular-nums`}
                            />
                            <span className="absolute end-3 text-xs font-black text-amber-500">
                              %
                            </span>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                            {rtl ? 'تاريخ البداية' : 'Start date'}
                          </label>
                          <input
                            type="date"
                            value={itemStartDate}
                            onChange={(e) => setItemStartDate(e.target.value)}
                            className={inputCls}
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                            {rtl ? 'تاريخ النهاية' : 'End date'}
                          </label>
                          <input
                            type="date"
                            value={itemEndDate}
                            min={itemStartDate || undefined}
                            onChange={(e) => setItemEndDate(e.target.value)}
                            className={inputCls}
                          />
                        </div>
                      </div>

                      {/* Categories with nested menu items */}
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <label className="text-[11px] font-bold text-[rgb(var(--muted))]">
                            {rtl
                              ? `الأقسام والمنتجات (${selectedItemIds.length} مختار)`
                              : `Categories & items (${selectedItemIds.length} selected)`}
                          </label>
                          {selectedItemIds.length === 0 && (
                            <span className="text-[11px] font-bold text-rose-500">
                              {rtl
                                ? 'يجب اختيار صنف واحد على الأقل.'
                                : 'You need to select at least one menu item.'}
                            </span>
                          )}
                        </div>

                        <div className="relative">
                          <Search
                            className="w-4 h-4 opacity-50 absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden
                          />
                          <input
                            type="search"
                            value={itemSearch}
                            onChange={(e) => setItemSearch(e.target.value)}
                            placeholder={
                              rtl
                                ? 'ابحث عن قسم أو منتج...'
                                : 'Search category or item...'
                            }
                            className={`${inputCls} ps-9 py-2 text-xs`}
                          />
                        </div>

                        <div className="max-h-60 overflow-y-auto rounded-2xl border border-[rgb(var(--line)/0.1)] bg-[rgb(var(--panel-2)/0.5)] p-2.5 space-y-2.5">
                          {groupedCategories.length === 0 ? (
                            <p className="text-xs text-[rgb(var(--muted))] text-center py-4">
                              {rtl
                                ? 'لا توجد أقسام أو منتجات.'
                                : 'No items found.'}
                            </p>
                          ) : (
                            groupedCategories.map((group) => {
                              const groupIds = group.items.map((i) => i.id);
                              const allChecked =
                                groupIds.length > 0 &&
                                groupIds.every((id) =>
                                  selectedItemIds.includes(id)
                                );

                              return (
                                <div
                                  key={group.id}
                                  className="rounded-xl border border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel))] overflow-hidden"
                                >
                                  <label className="flex items-center justify-between gap-2 px-3 py-2 bg-[rgb(var(--panel-2)/0.85)] cursor-pointer border-b border-[rgb(var(--line)/0.06)]">
                                    <span className="flex items-center gap-2 min-w-0">
                                      <input
                                        type="checkbox"
                                        checked={allChecked}
                                        disabled={group.items.length === 0}
                                        onChange={() =>
                                          toggleCategorySelection(group.items)
                                        }
                                        className="accent-indigo-600 shrink-0"
                                      />
                                      <Layers
                                        className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                                        aria-hidden
                                      />
                                      <span className="text-xs font-black truncate">
                                        {group.title}
                                      </span>
                                    </span>
                                    <span className="text-[10px] font-bold text-[rgb(var(--muted))] shrink-0">
                                      {group.items.length}
                                    </span>
                                  </label>

                                  <div className="p-1.5 space-y-1">
                                    {group.items.length === 0 ? (
                                      <p className="text-[11px] text-[rgb(var(--muted))] px-2 py-1">
                                        {rtl ? 'لا توجد منتجات' : 'No items'}
                                      </p>
                                    ) : (
                                      group.items.map((item) => {
                                        const checked = selectedItemIds.includes(
                                          item.id
                                        );
                                        return (
                                          <label
                                            key={item.id}
                                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition ${
                                              checked
                                                ? 'bg-indigo-500/15 text-indigo-400'
                                                : 'hover:bg-[rgb(var(--panel-2))]'
                                            }`}
                                          >
                                            <span className="flex items-center gap-2 min-w-0">
                                              <input
                                                type="checkbox"
                                                checked={checked}
                                                onChange={() =>
                                                  toggleItemSelection(item.id)
                                                }
                                                className="accent-indigo-600 shrink-0"
                                              />
                                              <span className="truncate">
                                                {getItemName(item, ownerLang)}
                                              </span>
                                            </span>
                                            <span className="tabular-nums text-[11px] text-[rgb(var(--muted))] shrink-0">
                                              {Number(item.price).toFixed(2)}{' '}
                                              {currency}
                                            </span>
                                          </label>
                                        );
                                      })
                                    )}
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>

                      <div className="rounded-2xl bg-[rgb(var(--panel-2)/0.7)] border border-[rgb(var(--line)/0.08)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="text-xs font-bold flex items-center gap-2 min-w-0">
                          <Calendar
                            className="w-4 h-4 text-emerald-500 shrink-0"
                            aria-hidden
                          />
                          <span className="truncate">
                            {formatScheduleSummary(
                              itemStartDate,
                              itemEndDate || null,
                              itemScheduleMode,
                              itemCustomDays
                            )}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            value={itemScheduleMode}
                            onChange={(e) =>
                              handleScheduleSelectChange(
                                'selected_items',
                                e.target.value as ScheduleMode
                              )
                            }
                            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-lg px-2.5 py-1.5 text-[11px] font-bold cursor-pointer"
                          >
                            <option value="full_day_full_week">
                              {rtl ? 'طوال الأسبوع' : 'Full week'}
                            </option>
                            <option value="custom">
                              {rtl ? 'مخصص' : 'Custom'}
                            </option>
                          </select>
                          {itemScheduleMode === 'custom' && (
                            <button
                              type="button"
                              onClick={() => openDaysModal('selected_items')}
                              className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-400 text-[11px] font-black cursor-pointer"
                            >
                              {rtl ? 'الأيام' : 'Days'}
                            </button>
                          )}
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={saving || selectedItemIds.length === 0}
                        className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer disabled:opacity-50"
                      >
                        {saving && (
                          <Loader2
                            className="w-4 h-4 animate-spin"
                            aria-hidden
                          />
                        )}
                        <span>
                          {rtl
                            ? 'إنشاء عرض على مستوى الأصناف'
                            : 'Create item level promotion'}
                        </span>
                      </button>
                    </form>
                  </div>

                  {/* Active promotions + bulk Stop promotion */}
                  <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between gap-3 flex-wrap">
                      <h3 className="text-base font-black">
                        {rtl
                          ? 'العروض النشطة والمجدولة'
                          : 'Active & Scheduled Promotions'}
                      </h3>

                      {selectedPromoIds.length > 0 && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={handleStopSelectedPromotions}
                          className="inline-flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer disabled:opacity-60"
                        >
                          <StopCircle
                            className="w-4 h-4 shrink-0"
                            aria-hidden
                          />
                          <span>
                            {rtl
                              ? `إيقاف العروض (${selectedPromoIds.length})`
                              : `Stop promotion (${selectedPromoIds.length})`}
                          </span>
                        </button>
                      )}
                    </div>

                    {promotions.length === 0 ? (
                      <p className="text-xs text-[rgb(var(--muted))] py-4">
                        {rtl ? 'لا توجد عروض حالياً.' : 'No promotions yet.'}
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                        {promotions.map((promo) => {
                          const checked = selectedPromoIds.includes(promo.id);
                          return (
                            <div
                              key={promo.id}
                              className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 min-w-0 transition ${
                                checked
                                  ? 'bg-rose-500/5 border-rose-500/40'
                                  : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.08)]'
                              }`}
                            >
                              <div className="space-y-1.5 min-w-0">
                                <div className="flex items-center justify-between gap-2">
                                  <label className="inline-flex items-center gap-2 cursor-pointer min-w-0">
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() =>
                                        togglePromoSelection(promo.id)
                                      }
                                      className="accent-rose-600 shrink-0"
                                    />
                                    <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-400 truncate">
                                      {promo.scope === 'full_menu'
                                        ? rtl
                                          ? 'المنيو كامل'
                                          : 'Full menu'
                                        : rtl
                                        ? 'أصناف مختارة'
                                        : 'Selected items'}
                                    </span>
                                  </label>
                                  <span className="text-sm font-black text-emerald-500 tabular-nums shrink-0">
                                    {promo.discount_percent}%{' '}
                                    {rtl ? 'خصم' : 'off'}
                                  </span>
                                </div>

                                <div className="text-sm font-black truncate">
                                  {promo.title}
                                </div>
                                <div className="text-[11px] text-[rgb(var(--muted))]">
                                  {formatScheduleSummary(
                                    promo.starts_at,
                                    promo.ends_at,
                                    promo.schedule_mode,
                                    promo.active_days
                                  )}
                                </div>
                                {promo.scope === 'selected_items' && (
                                  <div className="text-[11px] text-[rgb(var(--muted))]">
                                    {rtl ? 'الأصناف:' : 'Items:'}{' '}
                                    {promo.item_ids?.length ?? 0}
                                  </div>
                                )}
                              </div>

                              <div className="flex items-center justify-between pt-2 border-t border-[rgb(var(--line)/0.08)]">
                                <button
                                  type="button"
                                  onClick={() => togglePromotionActive(promo)}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                                    promo.is_active
                                      ? 'bg-emerald-500/15 text-emerald-500'
                                      : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))]'
                                  }`}
                                >
                                  {promo.is_active
                                    ? rtl
                                      ? 'نشط'
                                      : 'Active'
                                    : rtl
                                    ? 'متوقف'
                                    : 'Paused'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deletePromotion(promo.id)}
                                  aria-label="Delete promotion"
                                  className="p-1.5 rounded-lg hover:bg-[rgb(var(--panel))] text-rose-500 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                </>
              )}
            </main>

            {/* Custom days modal */}
            {daysModalTarget && (
              <div
                className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
                onClick={() => setDaysModalTarget(null)}
              >
                <div
                  role="dialog"
                  aria-modal="true"
                  onClick={(e) => e.stopPropagation()}
                  className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-sm w-full p-5 sm:p-6 relative shadow-2xl space-y-4"
                >
                  <button
                    type="button"
                    onClick={() => setDaysModalTarget(null)}
                    aria-label="Close"
                    className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>

                  <div className="pe-8">
                    <h3 className="text-base font-black">
                      {rtl ? 'اختر أيام العرض' : 'Select custom days'}
                    </h3>
                    <p className="text-xs text-[rgb(var(--muted))] mt-0.5">
                      {rtl
                        ? 'حدد الأيام التي سيكون فيها العرض مفعّلاً.'
                        : 'Choose which days of the week the promotion runs.'}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    {ALL_DAYS.map((d) => {
                      const active = draftDays.includes(d.key);
                      return (
                        <button
                          key={d.key}
                          type="button"
                          onClick={() => toggleDraftDay(d.key)}
                          className={`px-3 py-2.5 rounded-xl text-xs font-black border transition cursor-pointer text-start ${
                            active
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.1)] text-[rgb(var(--fg))]'
                          }`}
                        >
                          {rtl ? d.ar : d.en}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setDaysModalTarget(null)}
                      className="flex-1 py-2.5 rounded-xl text-xs font-bold bg-[rgb(var(--panel-2))] cursor-pointer"
                    >
                      {rtl ? 'إلغاء' : 'Cancel'}
                    </button>
                    <button
                      type="button"
                      onClick={confirmCustomDays}
                      className="flex-1 py-2.5 rounded-xl text-xs font-black bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer"
                    >
                      {rtl ? 'تأكيد الأيام' : 'Save days'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </SubscriptionGate>
    </div>
  );
}