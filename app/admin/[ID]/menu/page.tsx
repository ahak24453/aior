'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type FormEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname, useRouter } from 'next/navigation';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Plus,
  Search,
  Moon,
  Sun,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  UtensilsCrossed,
  Layers,
  Image as ImageIcon,
  CopyCheck,
  Copy,
  QrCode,
  ExternalLink,
  Clock,
  ShoppingBag,
} from 'lucide-react';
import MenuImageUploader from '@/components/MenuImageUploader';

type LangCode = 'ar' | 'en' | 'es' | 'fr' | 'ru';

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
  preparation_time_minutes: number;
  translations: TranslationsMap;
  is_available: boolean;
  sort_order: number;
}

const STORAGE_BUCKET = 'restaurant-media';
const STORAGE_FOLDER = 'menu-images';
const DEFAULT_PREP_MINUTES = 15;

const LANGS: { code: LangCode; label: string; short: string }[] = [
  { code: 'ar', label: 'العربية', short: 'AR' },
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'es', label: 'Español', short: 'ES' },
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'ru', label: 'Русский', short: 'RU' },
];

const SUPPORTED_LANGS: LangCode[] = ['ar', 'en', 'es', 'fr', 'ru'];

function isLangCode(val: unknown): val is LangCode {
  return typeof val === 'string' && SUPPORTED_LANGS.includes(val as LangCode);
}

const emptyTitles = (): TitleI18nMap => ({
  ar: '',
  en: '',
  es: '',
  fr: '',
  ru: '',
});

const emptyTranslations = (): TranslationsMap => ({
  ar: { name: '', badge: '', description: '' },
  en: { name: '', badge: '', description: '' },
  es: { name: '', badge: '', description: '' },
  fr: { name: '', badge: '', description: '' },
  ru: { name: '', badge: '', description: '' },
});

function slugifyKey(raw: string): string {
  return (
    raw
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'category'
  );
}

function normalizePrepMinutes(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_PREP_MINUTES;
  return Math.min(1440, Math.max(0, Math.round(n)));
}

function normalizeTitles(raw: unknown): TitleI18nMap {
  const base = emptyTitles();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  SUPPORTED_LANGS.forEach((k) => {
    if (typeof obj[k] === 'string') base[k] = obj[k] as string;
  });
  return base;
}

function normalizeTranslations(raw: unknown): TranslationsMap {
  const base = emptyTranslations();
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

function extractStoragePath(
  url: string | null | undefined,
  bucketName: string
): string | null {
  if (!url) return null;
  try {
    const marker = `/storage/v1/object/public/${bucketName}/`;
    const idx = url.indexOf(marker);
    if (idx === -1) return null;
    return decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
  } catch {
    return null;
  }
}

function RealQrCodeBox({ value }: { value: string }) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);

    QRCode.toDataURL(value, {
      width: 260,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#020617',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [value]);

  return (
    <div className="inline-flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl bg-white text-slate-950 border border-slate-200 shadow-inner">
      {dataUrl && !failed ? (
        <img
          src={dataUrl}
          alt="QR Menu Code"
          className="w-44 h-44 sm:w-52 sm:h-52 object-contain"
        />
      ) : (
        <div className="w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center text-xs font-bold text-slate-500">
          {failed ? 'QR Error' : 'Generating QR...'}
        </div>
      )}
    </div>
  );
}

function fillEmptyCategoryLangs(
  titles: TitleI18nMap,
  sourceLang: LangCode
): TitleI18nMap {
  const sourceVal = titles[sourceLang]?.trim();
  if (!sourceVal) return { ...titles };

  const next = { ...titles };
  SUPPORTED_LANGS.forEach((lang) => {
    if (lang !== sourceLang && !next[lang]?.trim()) {
      next[lang] = sourceVal;
    }
  });
  return next;
}

function fillEmptyItemLangs(
  translations: TranslationsMap,
  sourceLang: LangCode
): TranslationsMap {
  const src = translations[sourceLang];
  const srcName = src?.name?.trim() || '';
  const srcDesc = src?.description?.trim() || '';
  if (!srcName && !srcDesc) return normalizeTranslations(translations);

  const next = normalizeTranslations(translations);
  SUPPORTED_LANGS.forEach((lang) => {
    if (lang === sourceLang) return;
    if (srcName && !next[lang].name.trim()) {
      next[lang].name = srcName;
    }
    if (srcDesc && !next[lang].description.trim()) {
      next[lang].description = srcDesc;
    }
  });
  return next;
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

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition';

const readOnlyInputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2)/0.65)] border border-[rgb(var(--line)/0.1)] rounded-xl px-3.5 py-2.5 text-xs font-semibold text-[rgb(var(--muted))] select-all cursor-not-allowed';

export default function MenuBuilderPage() {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const router = useRouter();

  const resolvedRestaurantId = useMemo(() => {
    if (typeof params?.id === 'string' && params.id.trim()) {
      return params.id.trim();
    }
    const match = pathname?.match(/\/admin\/([^/]+)\/menu/);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, pathname]);

  const customerMenuPath = useMemo(
    () => `/restaurant-menu/${encodeURIComponent(resolvedRestaurantId)}`,
    [resolvedRestaurantId]
  );

  const ordersPlatformsPath = useMemo(
    () => `/whatsapp-orders/${encodeURIComponent(resolvedRestaurantId)}`,
    [resolvedRestaurantId]
  );

  const [mounted, setMounted] = useState(false);
  const [accountLang, setAccountLang] = useState<LangCode>('en');
  const [modalLangTab, setModalLangTab] = useState<LangCode>('en');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [menuDropdownOpen, setMenuDropdownOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [ordersModalOpen, setOrdersModalOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const [restaurantName, setRestaurantName] = useState<string>('');
  const [restaurantLogoUrl, setRestaurantLogoUrl] = useState<string | null>(
    null
  );
  const [currencyCode, setCurrencyCode] = useState<string>('USD');

  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [deletingImage, setDeletingImage] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<MenuCategory | null>(null);
  const [catTitles, setCatTitles] = useState<TitleI18nMap>(emptyTitles());
  const [catActive, setCatActive] = useState(true);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [initialItemImageUrl, setInitialItemImageUrl] = useState<string | null>(
    null
  );
  const [itemCategoryId, setItemCategoryId] = useState<string>('');
  const [itemPrice, setItemPrice] = useState<string>('0');
  const [itemPriceLabel, setItemPriceLabel] = useState<string>('');
  const [itemPrepMinutes, setItemPrepMinutes] = useState<string>(
    String(DEFAULT_PREP_MINUTES)
  );
  const [itemImageUrl, setItemImageUrl] = useState<string | null>(null);
  const [itemAvailable, setItemAvailable] = useState<boolean>(true);
  const [itemTranslations, setItemTranslations] =
    useState<TranslationsMap>(emptyTranslations());

  const rtl = accountLang === 'ar';

  useEffect(() => {
    setMounted(true);
    try {
      const saved =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      setTheme(saved);
      document.documentElement.classList.toggle('dark', saved === 'dark');
    } catch {
      setTheme('dark');
      document.documentElement.classList.add('dark');
    }
  }, []);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.lang = accountLang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [mounted, accountLang, rtl]);

  useEffect(() => {
    if (!menuDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setMenuDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuDropdownOpen]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuDropdownOpen(false);
      setQrModalOpen(false);
      setOrdersModalOpen(false);
      setCatModalOpen(false);
      setItemModalOpen(false);
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, []);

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

  const getFullCustomerMenuUrl = useCallback(() => {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}${customerMenuPath}`;
    }
    return customerMenuPath;
  }, [customerMenuPath]);

  const getFullOrdersPlatformsUrl = useCallback(() => {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}${ordersPlatformsPath}`;
    }
    return ordersPlatformsPath;
  }, [ordersPlatformsPath]);

  const handleCopyOrdersPlatformsLink = async () => {
    setMenuDropdownOpen(false);
    const fullUrl = getFullOrdersPlatformsUrl();
    try {
      await navigator.clipboard.writeText(fullUrl);
      notify(
        'success',
        rtl
          ? 'تم نسخ رابط الطلبات والمنصات.'
          : 'Orders & Delivery Platforms link copied.'
      );
    } catch {
      notify('error', rtl ? 'تعذر نسخ الرابط.' : 'Failed to copy link.');
    }
  };

  const handleOpenPlatform = () => {
    setOrdersModalOpen(false);
    router.push(ordersPlatformsPath);
  };

  const handleOpenOrdersModal = () => {
    setMenuDropdownOpen(false);
    setQrModalOpen(false);
    setCatModalOpen(false);
    setItemModalOpen(false);
    setOrdersModalOpen(true);
  };

  const handleOpenQrModal = () => {
    setMenuDropdownOpen(false);
    setOrdersModalOpen(false);
    setCatModalOpen(false);
    setItemModalOpen(false);
    setQrModalOpen(true);
  };

  const deleteStorageImageIfExists = useCallback(
    async (url: string | null | undefined) => {
      const storagePath = extractStoragePath(url, STORAGE_BUCKET);
      if (!storagePath) return;
      const supabase = getSupabaseClient();
      if (!supabase) return;
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove([storagePath]);
      if (error) {
        console.warn('Failed to remove image from bucket:', error.message);
      }
    },
    []
  );

  const handleDeleteCurrentItemImage = async () => {
    if (!itemImageUrl) return;
    setDeletingImage(true);
    try {
      await deleteStorageImageIfExists(itemImageUrl);
      if (itemImageUrl === initialItemImageUrl) {
        setInitialItemImageUrl(null);
      }
      setItemImageUrl(null);

      if (editingItem && resolvedRestaurantId) {
        const supabase = getSupabaseClient();
        if (supabase) {
          await supabase
            .from('menu_items')
            .update({
              image_url: null,
              updated_at: new Date().toISOString(),
            })
            .eq('id', editingItem.id);

          setItems((prev) =>
            prev.map((m) =>
              m.id === editingItem.id ? { ...m, image_url: null } : m
            )
          );
        }
      }

      notify(
        'success',
        rtl ? 'تم حذف صورة الصنف من التخزين.' : 'Item image deleted from storage.'
      );
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          (rtl ? 'تعذر حذف الصورة.' : 'Failed to delete image.')
      );
    } finally {
      setDeletingImage(false);
    }
  };

  const loadMenuData = useCallback(async () => {
    if (!resolvedRestaurantId) return;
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

      let resolvedLang: LangCode = isLangCode(
        user?.user_metadata?.preferred_language
      )
        ? user.user_metadata.preferred_language
        : 'en';

      if (user?.id) {
        const { data: profile } = await supabase
          .from('profiles')
          .select('preferred_language')
          .eq('id', user.id)
          .maybeSingle();

        if (isLangCode(profile?.preferred_language)) {
          resolvedLang = profile.preferred_language;
        }
      }

      setAccountLang(resolvedLang);
      setModalLangTab(resolvedLang);

      const [restoRes, catsRes, itemsRes] = await Promise.all([
        supabase
          .from('restaurants')
          .select('name, logo_url, currency_code')
          .eq('id', resolvedRestaurantId)
          .maybeSingle(),
        supabase
          .from('menu_categories')
          .select('*')
          .eq('restaurant_id', resolvedRestaurantId)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('menu_items')
          .select('*')
          .eq('restaurant_id', resolvedRestaurantId)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
      ]);

      if (restoRes.error) throw restoRes.error;
      if (restoRes.data) {
        setRestaurantName(
          typeof restoRes.data.name === 'string' ? restoRes.data.name : ''
        );
        setRestaurantLogoUrl(
          typeof restoRes.data.logo_url === 'string' && restoRes.data.logo_url
            ? restoRes.data.logo_url
            : null
        );
        if (
          typeof restoRes.data.currency_code === 'string' &&
          restoRes.data.currency_code
        ) {
          setCurrencyCode(restoRes.data.currency_code);
        }
      }

      if (catsRes.error) throw catsRes.error;
      if (itemsRes.error) throw itemsRes.error;

      const parsedCats: MenuCategory[] = (catsRes.data ?? []).map((c) => ({
        id: c.id,
        restaurant_id: c.restaurant_id,
        category_key: c.category_key,
        title_i18n: normalizeTitles(c.title_i18n),
        sort_order: Number(c.sort_order ?? 0),
        is_active: Boolean(c.is_active),
      }));

      const parsedItems: MenuItem[] = (itemsRes.data ?? []).map((m) => ({
        id: m.id,
        restaurant_id: m.restaurant_id,
        category_id: m.category_id,
        category_key: m.category_key,
        price: Number(m.price ?? 0),
        price_label: m.price_label ?? null,
        image_url: m.image_url ?? null,
        preparation_time_minutes: normalizePrepMinutes(
          m.preparation_time_minutes
        ),
        translations: normalizeTranslations(m.translations),
        is_available: Boolean(m.is_available),
        sort_order: Number(m.sort_order ?? 0),
      }));

      setCategories(parsedCats);
      setItems(parsedItems);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to load menu data.'
      );
    } finally {
      setLoading(false);
    }
  }, [resolvedRestaurantId, notify]);

  useEffect(() => {
    loadMenuData();
  }, [loadMenuData]);

  const getCategoryTitle = useCallback((cat: MenuCategory, lang: LangCode) => {
    const ordered: LangCode[] = [lang, 'en', 'ar', 'es', 'fr', 'ru'];
    for (const k of ordered) {
      if (cat.title_i18n[k]?.trim()) return cat.title_i18n[k].trim();
    }
    return cat.category_key;
  }, []);

  const getItemTranslation = useCallback(
    (item: MenuItem, lang: LangCode): ItemTranslation => {
      const ordered: LangCode[] = [lang, 'en', 'ar', 'es', 'fr', 'ru'];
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
      return {
        name,
        badge: item.translations[lang]?.badge || '',
        description,
      };
    },
    []
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const matchesCat =
        selectedCategoryId === 'all' || item.category_id === selectedCategoryId;
      if (!matchesCat) return false;
      if (!q) return true;

      const tr = getItemTranslation(item, accountLang);
      const anyMatch = Object.values(item.translations).some(
        (t) =>
          t.name.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
      );
      return (
        anyMatch ||
        tr.name.toLowerCase().includes(q) ||
        item.category_key.toLowerCase().includes(q)
      );
    });
  }, [items, selectedCategoryId, searchQuery, accountLang, getItemTranslation]);

  const openNewCategoryModal = () => {
    setFeedback(null);
    setMenuDropdownOpen(false);
    setQrModalOpen(false);
    setOrdersModalOpen(false);
    setItemModalOpen(false);
    setEditingCat(null);
    setCatTitles(emptyTitles());
    setCatActive(true);
    setCatModalOpen(true);
  };

  const openEditCategoryModal = (cat: MenuCategory) => {
    setFeedback(null);
    setMenuDropdownOpen(false);
    setQrModalOpen(false);
    setOrdersModalOpen(false);
    setItemModalOpen(false);
    setEditingCat(cat);
    setCatTitles({ ...cat.title_i18n });
    setCatActive(cat.is_active);
    setCatModalOpen(true);
  };

  const saveCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase client is unavailable.');
      return;
    }
    if (!resolvedRestaurantId) {
      notify('error', 'Missing restaurant_id.');
      return;
    }

    const sourceTitle =
      catTitles[accountLang]?.trim() ||
      catTitles.en?.trim() ||
      catTitles.ar?.trim() ||
      catTitles.es?.trim() ||
      catTitles.fr?.trim() ||
      catTitles.ru?.trim() ||
      '';

    if (!sourceTitle) {
      notify(
        'error',
        rtl ? 'يرجى إدخال عنوان القسم.' : 'Please enter a category title.'
      );
      return;
    }

    const baseKey = slugifyKey(sourceTitle);
    const finalKey = editingCat
      ? editingCat.category_key
      : `${baseKey}_${Date.now().toString(36)}`;

    setSaving(true);
    try {
      if (editingCat) {
        const { data: updatedCat, error } = await supabase
          .from('menu_categories')
          .update({
            title_i18n: catTitles,
            is_active: catActive,
          })
          .eq('id', editingCat.id)
          .select('id')
          .maybeSingle();

        if (error) throw error;
        if (!updatedCat) {
          throw new Error(
            rtl
              ? 'لم يتم تحديث القسم (تحقق من صلاحيات RLS).'
              : 'Category was not updated (check RLS policies).'
          );
        }
        notify('success', rtl ? 'تم تحديث القسم بنجاح.' : 'Category updated.');
      } else {
        const nextOrder =
          categories.length > 0
            ? Math.max(...categories.map((c) => c.sort_order)) + 1
            : 0;

        const { data: inserted, error } = await supabase
          .from('menu_categories')
          .insert({
            restaurant_id: resolvedRestaurantId,
            category_key: finalKey,
            title_i18n: catTitles,
            sort_order: nextOrder,
            is_active: catActive,
          })
          .select()
          .single();

        if (error) throw error;
        if (inserted) {
          setSelectedCategoryId(inserted.id);
        }
        notify('success', rtl ? 'تم حفظ القسم بنجاح.' : 'Category saved.');
      }

      setCatModalOpen(false);
      await loadMenuData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to save category.'
      );
    } finally {
      setSaving(false);
    }
  };

  const moveCategory = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const reordered = [...categories];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    const updated = reordered.map((c, idx) => ({ ...c, sort_order: idx }));
    setCategories(updated);

    try {
      for (const c of updated) {
        const { error } = await supabase
          .from('menu_categories')
          .update({ sort_order: c.sort_order })
          .eq('id', c.id);
        if (error) throw error;
      }
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to reorder category.'
      );
      await loadMenuData();
    }
  };

  const toggleCategoryActive = async (cat: MenuCategory) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const nextVal = !cat.is_active;
    setCategories((prev) =>
      prev.map((c) => (c.id === cat.id ? { ...c, is_active: nextVal } : c))
    );
    const { error } = await supabase
      .from('menu_categories')
      .update({ is_active: nextVal })
      .eq('id', cat.id);
    if (error) {
      notify('error', error.message);
      await loadMenuData();
    }
  };

  const deleteCategory = async (cat: MenuCategory) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('menu_categories')
        .delete()
        .eq('id', cat.id);
      if (error) throw error;
      if (selectedCategoryId === cat.id) setSelectedCategoryId('all');
      notify('success', rtl ? 'تم حذف القسم.' : 'Category deleted.');
      await loadMenuData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to delete category.'
      );
    } finally {
      setSaving(false);
    }
  };

  const openNewItemModal = () => {
    setFeedback(null);
    setMenuDropdownOpen(false);
    setQrModalOpen(false);
    setOrdersModalOpen(false);
    setCatModalOpen(false);
    const defaultCat =
      selectedCategoryId !== 'all'
        ? categories.find((c) => c.id === selectedCategoryId)
        : categories[0];
    setEditingItem(null);
    setInitialItemImageUrl(null);
    setModalLangTab(accountLang);
    setItemCategoryId(defaultCat?.id ?? '');
    setItemPrice('0');
    setItemPriceLabel('');
    setItemPrepMinutes(String(DEFAULT_PREP_MINUTES));
    setItemImageUrl(null);
    setItemAvailable(true);
    setItemTranslations(emptyTranslations());
    setItemModalOpen(true);
  };

  const openEditItemModal = (item: MenuItem) => {
    setFeedback(null);
    setMenuDropdownOpen(false);
    setQrModalOpen(false);
    setOrdersModalOpen(false);
    setCatModalOpen(false);
    setEditingItem(item);
    setInitialItemImageUrl(item.image_url ?? null);
    setModalLangTab(accountLang);
    setItemCategoryId(item.category_id ?? '');
    setItemPrice(String(item.price ?? 0));
    setItemPriceLabel(item.price_label ?? '');
    setItemPrepMinutes(
      String(normalizePrepMinutes(item.preparation_time_minutes))
    );
    setItemImageUrl(item.image_url ?? null);
    setItemAvailable(item.is_available);
    setItemTranslations(normalizeTranslations(item.translations));
    setItemModalOpen(true);
  };

  const saveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase client is unavailable.');
      return;
    }

    const targetRestaurantId = editingItem?.restaurant_id || resolvedRestaurantId;
    if (!targetRestaurantId) {
      notify('error', 'Missing restaurant_id.');
      return;
    }

    const normalizedTr = normalizeTranslations(itemTranslations);
    const hasAnyName = SUPPORTED_LANGS.some(
      (l) => normalizedTr[l]?.name?.trim().length > 0
    );
    if (!hasAnyName) {
      notify(
        'error',
        rtl ? 'يرجى إدخال اسم الصنف.' : 'Please enter an item name.'
      );
      return;
    }

    const chosenCat = categories.find((c) => c.id === itemCategoryId) ?? null;
    const fallbackKey =
      chosenCat?.category_key ||
      editingItem?.category_key ||
      (selectedCategoryId !== 'all'
        ? categories.find((c) => c.id === selectedCategoryId)?.category_key
        : categories[0]?.category_key) ||
      'general';

    const parsedNum = Number(itemPrice);
    const numericPrice = Number.isFinite(parsedNum)
      ? Math.max(0, Number(parsedNum.toFixed(2)))
      : 0;

    const prepMinutes = normalizePrepMinutes(itemPrepMinutes);

    setSaving(true);
    try {
      const nextImageUrl = itemImageUrl?.trim() || null;

      if (editingItem) {
        const updatePayload = {
          category_id: chosenCat ? chosenCat.id : null,
          category_key: fallbackKey,
          price: numericPrice,
          price_label: itemPriceLabel.trim() || null,
          image_url: nextImageUrl,
          preparation_time_minutes: prepMinutes,
          translations: normalizedTr,
          is_available: itemAvailable,
          updated_at: new Date().toISOString(),
        };

        const { data: updatedRow, error } = await supabase
          .from('menu_items')
          .update(updatePayload)
          .eq('id', editingItem.id)
          .select()
          .maybeSingle();

        if (error) throw error;
        if (!updatedRow) {
          throw new Error(
            rtl
              ? 'لم يتم تحديث الصنف (تحقق من صلاحيات RLS أو معرف الصنف).'
              : 'Menu item was not updated (check RLS policies or item ID).'
          );
        }

        if (initialItemImageUrl && initialItemImageUrl !== nextImageUrl) {
          await deleteStorageImageIfExists(initialItemImageUrl);
        }

        setItems((prev) =>
          prev.map((m) =>
            m.id === editingItem.id
              ? {
                  ...m,
                  category_id: updatePayload.category_id,
                  category_key: updatePayload.category_key,
                  price: updatePayload.price,
                  price_label: updatePayload.price_label,
                  image_url: updatePayload.image_url,
                  preparation_time_minutes:
                    updatePayload.preparation_time_minutes,
                  translations: normalizeTranslations(updatePayload.translations),
                  is_available: updatePayload.is_available,
                }
              : m
          )
        );

        notify('success', rtl ? 'تم تحديث الصنف بنجاح.' : 'Menu item updated.');
      } else {
        const nextOrder =
          items.length > 0 ? Math.max(...items.map((m) => m.sort_order)) + 1 : 0;

        const insertPayload = {
          restaurant_id: targetRestaurantId,
          category_id: chosenCat ? chosenCat.id : null,
          category_key: fallbackKey,
          price: numericPrice,
          price_label: itemPriceLabel.trim() || null,
          image_url: nextImageUrl,
          preparation_time_minutes: prepMinutes,
          translations: normalizedTr,
          is_available: itemAvailable,
          sort_order: nextOrder,
        };

        const { data: inserted, error } = await supabase
          .from('menu_items')
          .insert(insertPayload)
          .select()
          .single();

        if (error) throw error;
        if (inserted) {
          setItems((prev) => [
            ...prev,
            {
              id: inserted.id,
              restaurant_id: inserted.restaurant_id,
              category_id: inserted.category_id,
              category_key: inserted.category_key,
              price: Number(inserted.price ?? 0),
              price_label: inserted.price_label ?? null,
              image_url: inserted.image_url ?? null,
              preparation_time_minutes: normalizePrepMinutes(
                inserted.preparation_time_minutes
              ),
              translations: normalizeTranslations(inserted.translations),
              is_available: Boolean(inserted.is_available),
              sort_order: Number(inserted.sort_order ?? 0),
            },
          ]);
        }

        notify('success', rtl ? 'تم حفظ الصنف بنجاح.' : 'Menu item saved.');
      }

      setItemModalOpen(false);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to save menu item.'
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleItemAvailable = async (item: MenuItem) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const nextVal = !item.is_available;
    setItems((prev) =>
      prev.map((m) => (m.id === item.id ? { ...m, is_available: nextVal } : m))
    );
    const { error } = await supabase
      .from('menu_items')
      .update({
        is_available: nextVal,
        updated_at: new Date().toISOString(),
      })
      .eq('id', item.id);
    if (error) {
      notify('error', error.message);
      await loadMenuData();
    }
  };

  const deleteItem = async (item: MenuItem) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('menu_items')
        .delete()
        .eq('id', item.id);
      if (error) throw error;

      await deleteStorageImageIfExists(item.image_url);

      setItems((prev) => prev.filter((m) => m.id !== item.id));
      notify('success', rtl ? 'تم حذف الصنف.' : 'Menu item deleted.');
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to delete item.'
      );
    } finally {
      setSaving(false);
    }
  };

  const displayRestaurantName = restaurantName.trim() || resolvedRestaurantId;

  return (
    <div
      dir={mounted && rtl ? 'rtl' : 'ltr'}
      suppressHydrationWarning
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 h-14 sm:h-20 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => router.push(`/admin/${resolvedRestaurantId}`)}
              className="inline-flex items-center gap-1 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
            >
              <ArrowLeft
                className="w-4 h-4 rtl:rotate-180 shrink-0"
                aria-hidden
              />
              <span className="hidden sm:inline">{rtl ? 'رجوع' : 'Back'}</span>
            </button>

            {restaurantLogoUrl ? (
              <img
                src={restaurantLogoUrl}
                alt={displayRestaurantName}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl object-cover border border-[rgb(var(--line)/0.12)] shadow-sm shrink-0"
              />
            ) : (
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                <ImageIcon
                  className="w-4 h-4 text-[rgb(var(--muted))]"
                  aria-hidden
                />
              </div>
            )}

            <div className="min-w-0 leading-[1.25]">
              <h1 className="text-xs sm:text-base font-black truncate max-w-[110px] sm:max-w-[260px]">
                {displayRestaurantName}
              </h1>
              <p className="text-[10px] text-[rgb(var(--muted))] font-semibold truncate">
                Menu Builder
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setMenuDropdownOpen((prev) => !prev)}
                aria-label="Customer Menu options"
                aria-expanded={menuDropdownOpen}
                className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] hover:border-indigo-500/40 transition cursor-pointer shrink-0"
              >
                <QrCode className="w-4 h-4" aria-hidden />
              </button>

              {menuDropdownOpen && (
                <div
                  role="menu"
                  className="absolute end-0 mt-2 w-60 rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] shadow-2xl p-1.5 z-50 space-y-1"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleOpenOrdersModal}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-start hover:bg-[rgb(var(--panel-2))] transition cursor-pointer"
                  >
                    <ShoppingBag
                      className="w-4 h-4 text-indigo-500 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">Orders & Delivery Platforms</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleOpenQrModal}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-start hover:bg-[rgb(var(--panel-2))] transition cursor-pointer"
                  >
                    <QrCode
                      className="w-4 h-4 text-emerald-500 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">Customer QR Menu</span>
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden />
              ) : (
                <Moon className="w-4 h-4" aria-hidden />
              )}
            </button>

            <button
              type="button"
              onClick={openNewCategoryModal}
              className="hidden sm:inline-flex items-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
            >
              <Layers className="w-4 h-4 text-indigo-500" aria-hidden />
              <span>{rtl ? 'قسم جديد' : 'Add Category'}</span>
            </button>

            <button
              type="button"
              onClick={openNewItemModal}
              className="inline-flex items-center gap-1 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black shadow-lg shadow-indigo-600/25 transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden />
              <span>{rtl ? 'صنف' : 'Add Item'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5 sm:space-y-6">
        {feedback && !itemModalOpen && !catModalOpen && (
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

        <div className="grid grid-cols-3 gap-2.5 sm:gap-4">
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 sm:p-4 min-w-0">
            <div className="text-[10px] sm:text-[11px] font-bold text-[rgb(var(--muted))] truncate">
              {rtl ? 'الأقسام' : 'Categories'}
            </div>
            <div className="text-lg sm:text-2xl font-black mt-1 tabular-nums">
              {categories.length}
            </div>
          </div>
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 sm:p-4 min-w-0">
            <div className="text-[10px] sm:text-[11px] font-bold text-[rgb(var(--muted))] truncate">
              {rtl ? 'إجمالي الأصناف' : 'Total Items'}
            </div>
            <div className="text-lg sm:text-2xl font-black mt-1 tabular-nums">
              {items.length}
            </div>
          </div>
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 sm:p-4 min-w-0">
            <div className="text-[10px] sm:text-[11px] font-bold text-[rgb(var(--muted))] truncate">
              {rtl ? 'المتوفرة حالياً' : 'Available'}
            </div>
            <div className="text-lg sm:text-2xl font-black text-emerald-500 mt-1 tabular-nums">
              {items.filter((i) => i.is_available).length}
            </div>
          </div>
        </div>

        <div className="flex sm:hidden gap-2">
          <button
            type="button"
            onClick={openNewCategoryModal}
            className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] py-2.5 rounded-xl text-xs font-bold cursor-pointer"
          >
            <Layers className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden />
            <span>{rtl ? 'إضافة قسم' : 'New Category'}</span>
          </button>
        </div>

        {loading ? (
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-12 flex items-center justify-center gap-3 text-sm font-bold text-[rgb(var(--muted))]">
            <Loader2
              className="w-5 h-5 animate-spin text-indigo-500"
              aria-hidden
            />
            <span>{rtl ? 'جاري تحميل المنيو...' : 'Loading menu...'}</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
            <aside className="lg:col-span-4 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-5 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-[rgb(var(--line)/0.08)]">
                <h2 className="text-sm font-black flex items-center gap-2 min-w-0">
                  <Layers
                    className="w-4 h-4 text-indigo-500 shrink-0"
                    aria-hidden
                  />
                  <span className="truncate">
                    {rtl ? 'أقسام المنيو' : 'Categories'}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={openNewCategoryModal}
                  className="text-xs font-bold text-indigo-500 hover:underline cursor-pointer shrink-0"
                >
                  + {rtl ? 'إضافة' : 'Add'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setSelectedCategoryId('all')}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-2xl text-xs font-bold transition cursor-pointer ${
                  selectedCategoryId === 'all'
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <span className="truncate">
                  {rtl ? 'كل الأصناف' : 'All Items'}
                </span>
                <span className="tabular-nums shrink-0">{items.length}</span>
              </button>

              {categories.length === 0 ? (
                <p className="text-xs text-[rgb(var(--muted))] py-6 text-center">
                  {rtl ? 'لا توجد أقسام بعد.' : 'No categories yet.'}
                </p>
              ) : (
                <div className="space-y-2">
                  {categories.map((cat, idx) => {
                    const count = items.filter(
                      (i) => i.category_id === cat.id
                    ).length;
                    const active = selectedCategoryId === cat.id;
                    return (
                      <div
                        key={cat.id}
                        className={`rounded-2xl border p-3 transition ${
                          active
                            ? 'bg-indigo-500/10 border-indigo-500/40'
                            : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.08)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => setSelectedCategoryId(cat.id)}
                            className="flex-1 text-start min-w-0 cursor-pointer"
                          >
                            <div className="text-xs font-black truncate">
                              {getCategoryTitle(cat, accountLang)}
                            </div>
                            <div className="text-[10px] text-[rgb(var(--muted))] truncate">
                              {count} {rtl ? 'أصناف' : 'items'}
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => toggleCategoryActive(cat)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer shrink-0 ${
                              cat.is_active
                                ? 'bg-emerald-500/15 text-emerald-500'
                                : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))]'
                            }`}
                          >
                            {cat.is_active
                              ? rtl
                                ? 'نشط'
                                : 'Active'
                              : rtl
                              ? 'مخفي'
                              : 'Hidden'}
                          </button>
                        </div>

                        <div className="flex items-center justify-end gap-1 mt-2 pt-2 border-t border-[rgb(var(--line)/0.06)]">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => moveCategory(idx, -1)}
                            aria-label="Move category up"
                            className="p-1.5 rounded-lg hover:bg-[rgb(var(--panel))] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowUp className="w-3.5 h-3.5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            disabled={idx === categories.length - 1}
                            onClick={() => moveCategory(idx, 1)}
                            aria-label="Move category down"
                            className="p-1.5 rounded-lg hover:bg-[rgb(var(--panel))] disabled:opacity-30 cursor-pointer"
                          >
                            <ArrowDown className="w-3.5 h-3.5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditCategoryModal(cat)}
                            aria-label="Edit category"
                            className="p-1.5 rounded-lg hover:bg-[rgb(var(--panel))] text-indigo-500 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteCategory(cat)}
                            aria-label="Delete category"
                            className="p-1.5 rounded-lg hover:bg-[rgb(var(--panel))] text-rose-500 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>

            <section className="lg:col-span-8 space-y-4 min-w-0">
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
                <div className="relative flex-1 min-w-0">
                  <Search
                    className="w-4 h-4 opacity-50 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      rtl
                        ? 'ابحث عن صنف أو وصف...'
                        : 'Search item or description...'
                    }
                    className={`${inputCls} ps-10`}
                  />
                </div>
                <button
                  type="button"
                  onClick={openNewItemModal}
                  className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4 shrink-0" aria-hidden />
                  <span>{rtl ? 'إضافة صنف' : 'New Item'}</span>
                </button>
              </div>

              {filteredItems.length === 0 ? (
                <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-10 text-center space-y-3">
                  <UtensilsCrossed
                    className="w-8 h-8 text-indigo-500 mx-auto"
                    aria-hidden
                  />
                  <p className="text-sm font-bold text-[rgb(var(--muted))]">
                    {rtl
                      ? 'لا توجد أصناف في هذا العرض حالياً.'
                      : 'No menu items in this view.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {filteredItems.map((item) => {
                    const tr = getItemTranslation(item, accountLang);
                    const catObj = categories.find(
                      (c) => c.id === item.category_id
                    );
                    const catLabel = catObj
                      ? getCategoryTitle(catObj, accountLang)
                      : item.category_key;
                    const prepMins = normalizePrepMinutes(
                      item.preparation_time_minutes
                    );

                    return (
                      <article
                        key={item.id}
                        className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 flex flex-col justify-between gap-3.5 min-w-0"
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={tr.name}
                              className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border border-[rgb(var(--line)/0.1)] shrink-0"
                            />
                          ) : (
                            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] flex items-center justify-center shrink-0">
                              <ImageIcon
                                className="w-5 h-5 sm:w-6 sm:h-6 text-[rgb(var(--muted))]"
                                aria-hidden
                              />
                            </div>
                          )}

                          <div className="flex-1 min-w-0">
                            <h3 className="text-sm font-black truncate">
                              {tr.name}
                            </h3>
                            <div className="flex items-center gap-2 flex-wrap text-[11px] text-[rgb(var(--muted))] mt-0.5">
                              <span className="truncate">{catLabel}</span>
                              <span className="inline-flex items-center gap-1 font-bold text-amber-500 tabular-nums shrink-0">
                                <Clock className="w-3 h-3" aria-hidden />
                                {prepMins} {rtl ? 'د' : 'min'}
                              </span>
                            </div>
                            {tr.description && (
                              <p className="text-xs text-[rgb(var(--muted))] mt-1.5 line-clamp-2 leading-[1.55]">
                                {tr.description}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between flex-wrap gap-2 pt-3 border-t border-[rgb(var(--line)/0.08)] min-w-0">
                          <div className="flex items-baseline gap-1.5 min-w-0">
                            <span className="text-sm font-black text-indigo-500 tabular-nums shrink-0">
                              {Number(item.price).toFixed(2)} {currencyCode}
                            </span>
                            {item.price_label && (
                              <span className="text-[11px] font-bold text-[rgb(var(--muted))] truncate">
                                ({item.price_label})
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => toggleItemAvailable(item)}
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                                item.is_available
                                  ? 'bg-emerald-500/15 text-emerald-500'
                                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
                              }`}
                            >
                              {item.is_available
                                ? rtl
                                  ? 'متوفر'
                                  : 'Available'
                                : rtl
                                ? 'غير متوفر'
                                : 'Unavailable'}
                            </button>

                            <button
                              type="button"
                              onClick={() => openEditItemModal(item)}
                              aria-label="Edit item"
                              className="p-2 rounded-xl bg-[rgb(var(--panel-2))] hover:text-indigo-500 transition cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden />
                            </button>

                            <button
                              type="button"
                              onClick={() => deleteItem(item)}
                              aria-label="Delete item"
                              className="p-2 rounded-xl bg-[rgb(var(--panel-2))] hover:text-rose-500 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {ordersModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setOrdersModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-sm w-full p-5 sm:p-6 relative shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setOrdersModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="space-y-1 pe-8">
              <h3 className="text-base font-black">
                Orders & Delivery Platforms
              </h3>
              <p className="text-[11px] text-[rgb(var(--muted))] font-mono break-all">
                {getFullOrdersPlatformsUrl()}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleCopyOrdersPlatformsLink}
                className="inline-flex items-center justify-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                <Copy
                  className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                  aria-hidden
                />
                <span className="truncate">Copy Link</span>
              </button>

              <button
                type="button"
                onClick={handleOpenPlatform}
                className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-2.5 rounded-xl text-xs font-black transition cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span className="truncate">Open Platform</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {qrModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-sm w-full p-5 sm:p-7 relative shadow-2xl text-center space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setQrModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="space-y-1 pe-6">
              <h3 className="text-base sm:text-lg font-black"> Customer Menu</h3>
              <p className="text-[11px] text-[rgb(var(--muted))] font-mono break-all">
                {getFullCustomerMenuUrl()}
              </p>
            </div>

            <div className="flex justify-center">
              <RealQrCodeBox value={getFullCustomerMenuUrl()} />
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(getFullCustomerMenuUrl());
                    notify(
                      'success',
                      rtl ? 'تم نسخ رابط المنيو.' : 'Menu link copied.'
                    );
                  } catch {
                    notify('error', rtl ? 'تعذر نسخ الرابط.' : 'Copy failed.');
                  }
                }}
                className="inline-flex items-center justify-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer"
              >
                <Copy
                  className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                  aria-hidden
                />
                <span className="truncate">Copy Link</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  window.open(customerMenuPath, '_blank', 'noopener,noreferrer')
                }
                className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-2.5 rounded-xl text-xs font-black transition cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span className="truncate">Open Menu</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {catModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setCatModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-lg w-full p-5 sm:p-7 relative shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <h3 className="text-base sm:text-lg font-black mb-4 pe-8">
              {editingCat
                ? rtl
                  ? 'تعديل القسم'
                  : 'Edit Category'
                : rtl
                ? 'إضافة قسم جديد'
                : 'New Category'}
            </h3>

            {feedback && (
              <div
                role="status"
                className={`mb-4 flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-bold border ${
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

            <form onSubmit={saveCategory} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-[rgb(var(--panel-2)/0.5)] border border-[rgb(var(--line)/0.08)]">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'اسم المطعم' : 'Restaurant Name'}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={displayRestaurantName}
                    className={readOnlyInputCls}
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    Restaurant ID
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={resolvedRestaurantId}
                    className={readOnlyInputCls}
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <label className="text-[11px] font-bold text-[rgb(var(--muted))]">
                    {rtl ? 'عناوين القسم' : 'Category Titles'}
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setCatTitles((prev) =>
                        fillEmptyCategoryLangs(prev, accountLang)
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-500 hover:underline cursor-pointer"
                  >
                    <CopyCheck className="w-3 h-3 shrink-0" aria-hidden />
                    <span>
                      {rtl
                        ? 'نسخ للحقول الفارغة'
                        : 'Copy to empty languages'}
                    </span>
                  </button>
                </div>

                {LANGS.map((l) => (
                  <div key={l.code} className="flex items-center gap-2 min-w-0">
                    <span className="w-9 text-center text-[11px] font-black bg-[rgb(var(--panel-2))] py-2 rounded-lg shrink-0">
                      {l.short}
                    </span>
                    <input
                      value={catTitles[l.code]}
                      onChange={(e) =>
                        setCatTitles((prev) => ({
                          ...prev,
                          [l.code]: e.target.value,
                        }))
                      }
                      placeholder={l.label}
                      className={inputCls}
                    />
                  </div>
                ))}
              </div>

              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={catActive}
                  onChange={(e) => setCatActive(e.target.checked)}
                  className="accent-indigo-600"
                />
                <span>{rtl ? 'القسم نشط' : 'Category is active'}</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {saving && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>{rtl ? 'حفظ القسم' : 'Save Category'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {itemModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setItemModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-xl w-full p-5 sm:p-7 relative shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <h3 className="text-base sm:text-lg font-black mb-4 pe-8">
              {editingItem
                ? rtl
                  ? 'تعديل الصنف'
                  : 'Edit Menu Item'
                : rtl
                ? 'إضافة صنف جديد'
                : 'New Menu Item'}
            </h3>

            {feedback && (
              <div
                role="status"
                className={`mb-4 flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-bold border ${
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

            <form onSubmit={saveItem} noValidate className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-[rgb(var(--panel-2)/0.5)] border border-[rgb(var(--line)/0.08)]">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'اسم المطعم' : 'Restaurant Name'}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={displayRestaurantName}
                    className={readOnlyInputCls}
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    Restaurant ID
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={editingItem?.restaurant_id || resolvedRestaurantId}
                    className={readOnlyInputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                    {rtl ? 'القسم' : 'Category'}
                  </label>
                  <select
                    value={itemCategoryId}
                    onChange={(e) => setItemCategoryId(e.target.value)}
                    className={inputCls}
                  >
                    <option value="">
                      {rtl ? 'بدون قسم' : 'No category'}
                    </option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {getCategoryTitle(c, accountLang)}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                    {rtl ? 'السعر' : 'Price'} ({currencyCode})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={itemPrice}
                    onChange={(e) => setItemPrice(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                    {rtl ? 'تسمية السعر' : 'Price label'}
                  </label>
                  <input
                    value={itemPriceLabel}
                    onChange={(e) => setItemPriceLabel(e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div className="min-w-0">
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                    <Clock
                      className="w-3.5 h-3.5 text-amber-500 shrink-0"
                      aria-hidden
                    />
                    <span>
                      {rtl
                        ? 'مدة التحضير (بالدقائق)'
                        : 'Preparation Time (minutes)'}
                    </span>
                  </label>
                  <div className="relative flex items-center">
                    <input
                      type="number"
                      step="1"
                      min="0"
                      max="1440"
                      value={itemPrepMinutes}
                      onChange={(e) => setItemPrepMinutes(e.target.value)}
                      className={`${inputCls} pe-14 tabular-nums`}
                    />
                    <span className="pointer-events-none absolute end-3 text-[11px] font-black text-[rgb(var(--muted))]">
                      {rtl ? 'دقائق' : 'min'}
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                  {rtl ? 'صورة الصنف' : 'Item photo'}
                </label>
                <div className="flex items-center gap-3 flex-wrap">
                  <MenuImageUploader
                    restaurantId={
                      editingItem?.restaurant_id || resolvedRestaurantId
                    }
                    currentImageUrl={itemImageUrl}
                    onImageChange={setItemImageUrl}
                    rtl={rtl}
                    bucket={STORAGE_BUCKET}
                    folder={STORAGE_FOLDER}
                  />
                  {itemImageUrl && (
                    <button
                      type="button"
                      disabled={deletingImage}
                      onClick={handleDeleteCurrentItemImage}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-500 bg-rose-500/10 hover:bg-rose-500/15 transition cursor-pointer disabled:opacity-60"
                    >
                      {deletingImage ? (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" aria-hidden />
                      )}
                      <span>
                        {rtl ? 'حذف صورة المنتج' : 'Delete Product Image'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-3 pt-2 border-t border-[rgb(var(--line)/0.08)]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <button
                    type="button"
                    onClick={() =>
                      setItemTranslations((prev) =>
                        fillEmptyItemLangs(prev, modalLangTab)
                      )
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-500 hover:underline cursor-pointer"
                  >
                    <CopyCheck className="w-3 h-3 shrink-0" aria-hidden />
                    <span>
                      {rtl ? 'نسخ للحقول الفارغة' : 'Copy to empty languages'}
                    </span>
                  </button>

                  <div className="flex items-center gap-1 flex-wrap">
                    {LANGS.map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => setModalLangTab(l.code)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
                          modalLangTab === l.code
                            ? 'bg-indigo-600 text-white'
                            : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
                        }`}
                      >
                        {l.short}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'الاسم' : 'Name'} ({modalLangTab.toUpperCase()})
                  </label>
                  <input
                    value={itemTranslations[modalLangTab].name}
                    onChange={(e) =>
                      setItemTranslations((prev) => ({
                        ...prev,
                        [modalLangTab]: {
                          ...prev[modalLangTab],
                          name: e.target.value,
                        },
                      }))
                    }
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'الوصف' : 'Description'} (
                    {modalLangTab.toUpperCase()})
                  </label>
                  <textarea
                    rows={2}
                    value={itemTranslations[modalLangTab].description}
                    onChange={(e) =>
                      setItemTranslations((prev) => ({
                        ...prev,
                        [modalLangTab]: {
                          ...prev[modalLangTab],
                          description: e.target.value,
                        },
                      }))
                    }
                    className={inputCls}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={itemAvailable}
                  onChange={(e) => setItemAvailable(e.target.checked)}
                  className="accent-indigo-600"
                />
                <span>{rtl ? 'الصنف متوفر للطلب' : 'Item is available'}</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {saving && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>{rtl ? 'حفظ الصنف' : 'Save Item'}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}