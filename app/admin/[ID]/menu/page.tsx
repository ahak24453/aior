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
  Copy,
  QrCode,
  ExternalLink,
  Clock,
  ShoppingBag,
  Printer,
} from 'lucide-react';
import MenuImageUploader from '@/components/MenuImageUploader';
import {
  DEFAULT_LANGUAGE,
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

type LangCode = AppLanguage;
type PrinterSection = 'kitchen' | 'bar' | 'cashier' | 'grill' | 'bakery';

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

interface RestaurantPrinterOption {
  id: string;
  restaurant_id: string;
  name: string;
  section: PrinterSection;
  paper_width_mm: 58 | 80;
  connection_type: 'tcp' | 'usb' | 'network_share';
  host: string | null;
  port: number;
  system_printer_name: string | null;
  is_active: boolean;
  is_default_for_section: boolean;
}

interface MenuItemPrinterLink {
  menu_item_id: string;
  printer_id: string;
  copies: number;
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
  printer_targets: PrinterSection[];
  translations: TranslationsMap;
  is_available: boolean;
  sort_order: number;
}

interface RestaurantRow extends RestaurantSubscriptionInput {
  name?: string | null;
  logo_url?: string | null;
  currency_code?: string | null;
  preferred_language?: string | null;
  is_active?: boolean | null;
}

const STORAGE_BUCKET = 'restaurant-media';
const STORAGE_FOLDER = 'menu-images';
const DEFAULT_PREP_MINUTES = 15;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const LANG_META: { code: LangCode; label: string; short: string }[] = [
  { code: 'ar', label: 'Arabic', short: 'AR' },
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'es', label: 'Spanish', short: 'ES' },
  { code: 'fr', label: 'French', short: 'FR' },
  { code: 'ru', label: 'Russian', short: 'RU' },
];

const SUPPORTED_LANGS: LangCode[] = ['ar', 'en', 'es', 'fr', 'ru'];

const PRINTER_SECTIONS: { value: PrinterSection; label: string }[] = [
  { value: 'kitchen', label: 'Kitchen' },
  { value: 'bar', label: 'Bar' },
  { value: 'cashier', label: 'Cashier' },
  { value: 'grill', label: 'Grill' },
  { value: 'bakery', label: 'Bakery' },
];

const UI_TEXT = {
  close: 'Close',
  menuBuilder: 'Menu Builder',
  back: 'Back',
  ordersPlatforms: 'Orders & Delivery Platforms',
  customerQrMenu: 'Customer QR Menu',
  customerMenu: 'Customer Menu',
  copyLink: 'Copy Link',
  openPlatform: 'Open Platform',
  openMenu: 'Open Menu',
  addCategory: 'Add Category',
  newCategory: 'New Category',
  editCategory: 'Edit Category',
  addItem: 'Add Item',
  newItem: 'New Menu Item',
  editItem: 'Edit Menu Item',
  categories: 'Categories',
  totalItems: 'Total Items',
  availableCount: 'Available',
  loadingMenu: 'Loading menu...',
  noCategories: 'No categories yet.',
  itemsLabel: 'items',
  active: 'Active',
  hidden: 'Hidden',
  searchPlaceholder: 'Search item or description...',
  noItemsInView: 'No menu items in this view.',
  minutesShort: 'min',
  minutesFull: 'min',
  available: 'Available',
  unavailable: 'Unavailable',
  restaurantName: 'Restaurant Name',
  categoryTitles: 'Category Titles',
  categoryActive: 'Category is active',
  saveCategory: 'Save Category',
  category: 'Category',
  noCategory: 'No category',
  price: 'Price',
  priceLabel: 'Price label',
  prepTime: 'Preparation Time (minutes)',
  printerTargets: 'Printer Sections (Targets)',
  specificPrinters: 'Assigned Printers & Copies',
  noPrintersConfigured:
    'No active printers found in Settings. Section targets will still be saved.',
  copiesLabel: 'Copies',
  itemPhoto: 'Item photo',
  deletePhoto: 'Delete Product Image',
  name: 'Name',
  description: 'Description',
  itemAvailable: 'Item is available',
  saveItem: 'Save Item',
  toggleTheme: 'Toggle theme',
  linkCopiedOrders: 'Orders & Delivery Platforms link copied.',
  linkCopiedMenu: 'Menu link copied.',
  copyFailed: 'Failed to copy link.',
  imageDeleted: 'Item image deleted from storage.',
  imageDeleteFailed: 'Failed to delete image.',
  enterCategoryTitle: 'Please enter a category title.',
  categoryUpdated: 'Category updated.',
  categorySaved: 'Category saved.',
  categoryDeleted: 'Category deleted.',
  enterItemName: 'Please enter an item name.',
  itemUpdated: 'Menu item updated.',
  itemSaved: 'Menu item saved.',
  itemDeleted: 'Menu item deleted.',
  rlsCategoryError: 'Category was not updated (check RLS policies).',
  rlsItemError: 'Menu item was not updated (check RLS policies or item ID).',
} as const;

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

function normalizeCopies(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 1;
  return Math.min(10, Math.max(1, Math.round(n)));
}

function normalizePrinterTargets(raw: unknown): PrinterSection[] {
  const valid = new Set<PrinterSection>([
    'kitchen',
    'bar',
    'cashier',
    'grill',
    'bakery',
  ]);
  if (!Array.isArray(raw)) return ['kitchen'];
  const list = Array.from(
    new Set(
      raw
        .map((v) => String(v).trim().toLowerCase() as PrinterSection)
        .filter((v) => valid.has(v))
    )
  );
  return list.length > 0 ? list : ['kitchen'];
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

function FeedbackBanner({
  feedback,
  className = '',
}: {
  feedback: { type: 'success' | 'error'; text: string } | null;
  className?: string;
}) {
  if (!feedback) return null;
  return (
    <div
      role="status"
      className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-bold border ${
        feedback.type === 'success'
          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
          : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
      } ${className}`}
    >
      {feedback.type === 'success' ? (
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
      ) : (
        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
      )}
      <span className="break-words">{feedback.text}</span>
    </div>
  );
}

export default function MenuBuilderPage() {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const router = useRouter();

  const resolvedRestaurantId = useMemo(() => {
    const raw =
      typeof params?.id === 'string' && params.id.trim()
        ? params.id.trim()
        : pathname?.match(/\/admin\/([^/]+)\/menu/)?.[1]
        ? decodeURIComponent(pathname.match(/\/admin\/([^/]+)\/menu/)![1])
        : '';
    return raw && UUID_REGEX.test(raw) ? raw : raw;
  }, [params?.id, pathname]);

  const supabase = useMemo(() => getSupabaseClient(), []);
  useIdleSessionGuard(supabase, resolvedRestaurantId || undefined);

  const paymentHref = useMemo(
    () =>
      resolvedRestaurantId
        ? `/admin/${encodeURIComponent(resolvedRestaurantId)}/payment`
        : '/admin',
    [resolvedRestaurantId]
  );

  const customerMenuPath = useMemo(
    () => `/restaurant-menu/${encodeURIComponent(resolvedRestaurantId)}`,
    [resolvedRestaurantId]
  );

  const ordersPlatformsPath = useMemo(
    () => `/whatsapp-orders/${encodeURIComponent(resolvedRestaurantId)}`,
    [resolvedRestaurantId]
  );

  const [mounted, setMounted] = useState(false);
  const [modalLangTab, setModalLangTab] = useState<LangCode>(DEFAULT_LANGUAGE);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [restoSub, setRestoSub] = useState<RestaurantRow | null>(null);
  const [graceModalOpen, setGraceModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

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
  const [printers, setPrinters] = useState<RestaurantPrinterOption[]>([]);
  const [itemPrinterLinks, setItemPrinterLinks] = useState<
    Record<string, Record<string, number>>
  >({});

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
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
  const [itemPrinterTargets, setItemPrinterTargets] = useState<
    PrinterSection[]
  >(['kitchen']);
  const [selectedPrinterCopies, setSelectedPrinterCopies] = useState<
    Record<string, number>
  >({});
  const [itemImageUrl, setItemImageUrl] = useState<string | null>(null);
  const [itemAvailable, setItemAvailable] = useState<boolean>(true);
  const [itemTranslations, setItemTranslations] =
    useState<TranslationsMap>(emptyTranslations());

  const langState = useManagedLanguage({
    supabase: supabase as SupabaseLikeClient | null,
    target: { scope: 'restaurant', recordId: resolvedRestaurantId || null },
    initialDbLanguage: restoSub?.preferred_language ?? DEFAULT_LANGUAGE,
    askAdminOnOpen: false,
    syncDocument: true,
    syncGoogleTranslateCookie: true,
  });

  const effectiveLang = langState.language;
  const dir = langState.dir;
  const rtl = dir === 'rtl';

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
    const anyModalOpen =
      qrModalOpen ||
      ordersModalOpen ||
      catModalOpen ||
      itemModalOpen ||
      graceModalOpen;
    if (!anyModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [qrModalOpen, ordersModalOpen, catModalOpen, itemModalOpen, graceModalOpen]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuDropdownOpen(false);
      setQrModalOpen(false);
      setOrdersModalOpen(false);
      setCatModalOpen(false);
      setItemModalOpen(false);
      setGraceModalOpen(false);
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

  const subEval = useMemo(
    () => evaluateSubscription(restoSub, { lockOnSuspended: true }),
    [restoSub]
  );

  const subscriptionLocked = subEval.isLocked;

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    try {
      await performFullSessionCleanupAndLogout(
        supabase,
        buildHomeRedirectUrl('logout', resolvedRestaurantId || undefined)
      );
    } finally {
      setLoggingOut(false);
    }
  }, [supabase, resolvedRestaurantId]);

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

  const closeAllModals = () => {
    setMenuDropdownOpen(false);
    setQrModalOpen(false);
    setOrdersModalOpen(false);
    setCatModalOpen(false);
    setItemModalOpen(false);
  };

  const handleCopyOrdersPlatformsLink = async () => {
    setMenuDropdownOpen(false);
    try {
      await navigator.clipboard.writeText(getFullOrdersPlatformsUrl());
      notify('success', UI_TEXT.linkCopiedOrders);
    } catch {
      notify('error', UI_TEXT.copyFailed);
    }
  };

  const deleteStorageImageIfExists = useCallback(
    async (url: string | null | undefined) => {
      const storagePath = extractStoragePath(url, STORAGE_BUCKET);
      if (!storagePath || !supabase) return;
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove([storagePath]);
      if (error) {
        console.warn('Failed to remove image from bucket:', error.message);
      }
    },
    [supabase]
  );

  const handleDeleteCurrentItemImage = async () => {
    if (!itemImageUrl || subscriptionLocked) return;
    setDeletingImage(true);
    try {
      await deleteStorageImageIfExists(itemImageUrl);
      if (itemImageUrl === initialItemImageUrl) {
        setInitialItemImageUrl(null);
      }
      setItemImageUrl(null);

      if (editingItem && resolvedRestaurantId && supabase) {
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

      notify('success', UI_TEXT.imageDeleted);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || UI_TEXT.imageDeleteFailed
      );
    } finally {
      setDeletingImage(false);
    }
  };

  const loadMenuData = useCallback(async () => {
    if (!resolvedRestaurantId || !UUID_REGEX.test(resolvedRestaurantId)) {
      setLoading(false);
      return;
    }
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

      if (!user) {
        router.replace(buildHomeRedirectUrl('unauthenticated'));
        return;
      }

      const [restoRes, catsRes, itemsRes, printersRes] = await Promise.all([
        supabase
          .from('restaurants')
          .select(
            'name, logo_url, currency_code, preferred_language, timezone, is_active, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url'
          )
          .eq('id', resolvedRestaurantId)
          .eq('owner_id', user.id)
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
        supabase
          .from('restaurant_printers')
          .select(
            'id, restaurant_id, name, section, paper_width_mm, connection_type, host, port, system_printer_name, is_active, is_default_for_section'
          )
          .eq('restaurant_id', resolvedRestaurantId)
          .eq('is_active', true)
          .order('section', { ascending: true })
          .order('name', { ascending: true }),
      ]);

      if (restoRes.error) throw restoRes.error;
      if (!restoRes.data) {
        router.replace(
          buildHomeRedirectUrl('unauthorized_restaurant', resolvedRestaurantId)
        );
        return;
      }

      const row = (restoRes.data ?? {}) as RestaurantRow;
      setRestoSub(row);
      setModalLangTab(DEFAULT_LANGUAGE);

      const evalNow = evaluateSubscription(row, { lockOnSuspended: true });
      setGraceModalOpen(evalNow.isInGrace);

      if (typeof row.name === 'string') {
        setRestaurantName(row.name);
      }
      setRestaurantLogoUrl(
        typeof row.logo_url === 'string' && row.logo_url ? row.logo_url : null
      );
      if (typeof row.currency_code === 'string' && row.currency_code) {
        setCurrencyCode(row.currency_code);
      }

      if (catsRes.error) throw catsRes.error;
      if (itemsRes.error) throw itemsRes.error;

      if (!printersRes.error) {
        setPrinters((printersRes.data as RestaurantPrinterOption[]) ?? []);
      }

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
        printer_targets: normalizePrinterTargets(m.printer_targets),
        translations: normalizeTranslations(m.translations),
        is_available: Boolean(m.is_available),
        sort_order: Number(m.sort_order ?? 0),
      }));

      setCategories(parsedCats);
      setItems(parsedItems);

      if (parsedItems.length > 0) {
        const itemIds = parsedItems.map((i) => i.id);
        const { data: linksData, error: linksError } = await supabase
          .from('menu_item_printers')
          .select('menu_item_id, printer_id, copies')
          .in('menu_item_id', itemIds);

        if (!linksError && Array.isArray(linksData)) {
          const map: Record<string, Record<string, number>> = {};
          (linksData as MenuItemPrinterLink[]).forEach((lnk) => {
            if (!map[lnk.menu_item_id]) map[lnk.menu_item_id] = {};
            map[lnk.menu_item_id][lnk.printer_id] = normalizeCopies(lnk.copies);
          });
          setItemPrinterLinks(map);
        }
      } else {
        setItemPrinterLinks({});
      }

      setSelectedCategoryId((prev) =>
        prev && parsedCats.some((c) => c.id === prev)
          ? prev
          : parsedCats[0]?.id ?? ''
      );
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to load menu data.'
      );
    } finally {
      setLoading(false);
    }
  }, [resolvedRestaurantId, supabase, router, notify]);

  useEffect(() => {
    void loadMenuData();
  }, [loadMenuData]);

  const getCategoryTitle = useCallback((cat: MenuCategory) => {
    const ordered: LangCode[] = ['en', 'ar', 'fr', 'es', 'ru'];
    for (const k of ordered) {
      if (cat.title_i18n[k]?.trim()) return cat.title_i18n[k].trim();
    }
    return cat.category_key;
  }, []);

  const getItemTranslation = useCallback((item: MenuItem): ItemTranslation => {
    const ordered: LangCode[] = ['en', 'ar', 'fr', 'es', 'ru'];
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
      badge: item.translations.en?.badge || '',
      description,
    };
  }, []);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const matchesCat =
        !selectedCategoryId || item.category_id === selectedCategoryId;
      if (!matchesCat) return false;
      if (!q) return true;

      const tr = getItemTranslation(item);
      const anyMatch = Object.values(item.translations).some(
        (entry) =>
          entry.name.toLowerCase().includes(q) ||
          entry.description.toLowerCase().includes(q)
      );
      return (
        anyMatch ||
        tr.name.toLowerCase().includes(q) ||
        item.category_key.toLowerCase().includes(q)
      );
    });
  }, [items, selectedCategoryId, searchQuery, getItemTranslation]);

  const openNewCategoryModal = () => {
    if (subscriptionLocked) return;
    setFeedback(null);
    closeAllModals();
    setEditingCat(null);
    setCatTitles(emptyTitles());
    setCatActive(true);
    setCatModalOpen(true);
  };

  const openEditCategoryModal = (cat: MenuCategory) => {
    if (subscriptionLocked) return;
    setFeedback(null);
    closeAllModals();
    setEditingCat(cat);
    setCatTitles({ ...cat.title_i18n });
    setCatActive(cat.is_active);
    setCatModalOpen(true);
  };

  const saveCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || subscriptionLocked) return;
    if (!supabase || !resolvedRestaurantId) {
      notify('error', 'Supabase or restaurant_id is missing.');
      return;
    }

    const sourceTitle =
      catTitles.en?.trim() ||
      SUPPORTED_LANGS.map((l) => catTitles[l]?.trim()).find(Boolean) ||
      '';

    if (!sourceTitle) {
      notify('error', UI_TEXT.enterCategoryTitle);
      return;
    }

    setSaving(true);
    try {
      if (editingCat) {
        const { data: updatedCat, error } = await supabase
          .from('menu_categories')
          .update({ title_i18n: catTitles, is_active: catActive })
          .eq('id', editingCat.id)
          .select('id')
          .maybeSingle();

        if (error) throw error;
        if (!updatedCat) throw new Error(UI_TEXT.rlsCategoryError);
        notify('success', UI_TEXT.categoryUpdated);
      } else {
        const nextOrder =
          categories.length > 0
            ? Math.max(...categories.map((c) => c.sort_order)) + 1
            : 0;
        const finalKey = `${slugifyKey(sourceTitle)}_${Date.now().toString(36)}`;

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
        if (inserted) setSelectedCategoryId(inserted.id);
        notify('success', UI_TEXT.categorySaved);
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
    if (subscriptionLocked || !supabase) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;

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
    if (subscriptionLocked || !supabase) return;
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
    if (subscriptionLocked || !supabase) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('menu_categories')
        .delete()
        .eq('id', cat.id);
      if (error) throw error;
      if (selectedCategoryId === cat.id) setSelectedCategoryId('');
      notify('success', UI_TEXT.categoryDeleted);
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
    if (subscriptionLocked) return;
    setFeedback(null);
    closeAllModals();
    const defaultCat =
      categories.find((c) => c.id === selectedCategoryId) ?? categories[0];
    setEditingItem(null);
    setInitialItemImageUrl(null);
    setModalLangTab(DEFAULT_LANGUAGE);
    setItemCategoryId(defaultCat?.id ?? '');
    setItemPrice('0');
    setItemPriceLabel('');
    setItemPrepMinutes(String(DEFAULT_PREP_MINUTES));
    setItemPrinterTargets(['kitchen']);

    const defaultKitchenPrinter = printers.find(
      (p) => p.section === 'kitchen' && p.is_default_for_section
    );
    setSelectedPrinterCopies(
      defaultKitchenPrinter ? { [defaultKitchenPrinter.id]: 1 } : {}
    );

    setItemImageUrl(null);
    setItemAvailable(true);
    setItemTranslations(emptyTranslations());
    setItemModalOpen(true);
  };

  const openEditItemModal = (item: MenuItem) => {
    if (subscriptionLocked) return;
    setFeedback(null);
    closeAllModals();
    setEditingItem(item);
    setInitialItemImageUrl(item.image_url ?? null);
    setModalLangTab(DEFAULT_LANGUAGE);
    setItemCategoryId(item.category_id ?? '');
    setItemPrice(String(item.price ?? 0));
    setItemPriceLabel(item.price_label ?? '');
    setItemPrepMinutes(
      String(normalizePrepMinutes(item.preparation_time_minutes))
    );
    setItemPrinterTargets(normalizePrinterTargets(item.printer_targets));
    setSelectedPrinterCopies({ ...(itemPrinterLinks[item.id] ?? {}) });
    setItemImageUrl(item.image_url ?? null);
    setItemAvailable(item.is_available);
    setItemTranslations(normalizeTranslations(item.translations));
    setItemModalOpen(true);
  };

  const togglePrinterTargetSection = (section: PrinterSection) => {
    setItemPrinterTargets((prev) => {
      if (prev.includes(section)) {
        if (prev.length === 1) return prev; // Keep at least one target
        return prev.filter((s) => s !== section);
      }
      return [...prev, section];
    });
  };

  const toggleAssignedPrinter = (printerId: string) => {
    setSelectedPrinterCopies((prev) => {
      const next = { ...prev };
      if (printerId in next) {
        delete next[printerId];
      } else {
        next[printerId] = 1;
      }
      return next;
    });
  };

  const setPrinterCopiesValue = (printerId: string, copies: number) => {
    setSelectedPrinterCopies((prev) => ({
      ...prev,
      [printerId]: normalizeCopies(copies),
    }));
  };

  const syncItemPrinterLinks = async (
    menuItemId: string,
    copiesMap: Record<string, number>
  ) => {
    if (!supabase) return;
    const desiredIds = Object.keys(copiesMap);

    const { data: existingRows } = await supabase
      .from('menu_item_printers')
      .select('printer_id')
      .eq('menu_item_id', menuItemId);

    const existingIds = (existingRows ?? []).map(
      (r) => (r as { printer_id: string }).printer_id
    );
    const toRemove = existingIds.filter((id) => !desiredIds.includes(id));

    if (toRemove.length > 0) {
      const { error: delErr } = await supabase
        .from('menu_item_printers')
        .delete()
        .eq('menu_item_id', menuItemId)
        .in('printer_id', toRemove);
      if (delErr) throw delErr;
    }

    if (desiredIds.length > 0) {
      const rowsToUpsert = desiredIds.map((printerId) => ({
        menu_item_id: menuItemId,
        printer_id: printerId,
        copies: normalizeCopies(copiesMap[printerId]),
      }));

      const { error: upsErr } = await supabase
        .from('menu_item_printers')
        .upsert(rowsToUpsert, { onConflict: 'menu_item_id,printer_id' });
      if (upsErr) throw upsErr;
    }

    setItemPrinterLinks((prev) => {
      const next = { ...prev };
      if (desiredIds.length === 0) {
        delete next[menuItemId];
      } else {
        next[menuItemId] = { ...copiesMap };
      }
      return next;
    });
  };

  const saveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || subscriptionLocked) return;

    const targetRestaurantId =
      editingItem?.restaurant_id || resolvedRestaurantId;
    if (!supabase || !targetRestaurantId) {
      notify('error', 'Supabase or restaurant_id is missing.');
      return;
    }

    const normalizedTr = normalizeTranslations(itemTranslations);
    const hasAnyName = SUPPORTED_LANGS.some(
      (l) => normalizedTr[l]?.name?.trim().length > 0
    );
    if (!hasAnyName) {
      notify('error', UI_TEXT.enterItemName);
      return;
    }

    const chosenCat = categories.find((c) => c.id === itemCategoryId) ?? null;
    const fallbackKey =
      chosenCat?.category_key ||
      editingItem?.category_key ||
      categories.find((c) => c.id === selectedCategoryId)?.category_key ||
      categories[0]?.category_key ||
      'general';

    const parsedNum = Number(itemPrice);
    const numericPrice = Number.isFinite(parsedNum)
      ? Math.max(0, Number(parsedNum.toFixed(2)))
      : 0;
    const prepMinutes = normalizePrepMinutes(itemPrepMinutes);
    const targets = normalizePrinterTargets(itemPrinterTargets);
    const nextImageUrl = itemImageUrl?.trim() || null;

    setSaving(true);
    try {
      if (editingItem) {
        const updatePayload = {
          category_id: chosenCat ? chosenCat.id : null,
          category_key: fallbackKey,
          price: numericPrice,
          price_label: itemPriceLabel.trim() || null,
          image_url: nextImageUrl,
          preparation_time_minutes: prepMinutes,
          printer_targets: targets,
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
        if (!updatedRow) throw new Error(UI_TEXT.rlsItemError);

        await syncItemPrinterLinks(editingItem.id, selectedPrinterCopies);

        if (initialItemImageUrl && initialItemImageUrl !== nextImageUrl) {
          await deleteStorageImageIfExists(initialItemImageUrl);
        }

        setItems((prev) =>
          prev.map((m) =>
            m.id === editingItem.id
              ? {
                  ...m,
                  ...updatePayload,
                  translations: normalizeTranslations(updatePayload.translations),
                }
              : m
          )
        );
        notify('success', UI_TEXT.itemUpdated);
      } else {
        const nextOrder =
          items.length > 0 ? Math.max(...items.map((m) => m.sort_order)) + 1 : 0;

        const { data: inserted, error } = await supabase
          .from('menu_items')
          .insert({
            restaurant_id: targetRestaurantId,
            category_id: chosenCat ? chosenCat.id : null,
            category_key: fallbackKey,
            price: numericPrice,
            price_label: itemPriceLabel.trim() || null,
            image_url: nextImageUrl,
            preparation_time_minutes: prepMinutes,
            printer_targets: targets,
            translations: normalizedTr,
            is_available: itemAvailable,
            sort_order: nextOrder,
          })
          .select()
          .single();

        if (error) throw error;
        if (inserted) {
          await syncItemPrinterLinks(inserted.id, selectedPrinterCopies);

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
              printer_targets: normalizePrinterTargets(inserted.printer_targets),
              translations: normalizeTranslations(inserted.translations),
              is_available: Boolean(inserted.is_available),
              sort_order: Number(inserted.sort_order ?? 0),
            },
          ]);
        }
        notify('success', UI_TEXT.itemSaved);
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
    if (subscriptionLocked || !supabase) return;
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
    if (subscriptionLocked || !supabase) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('menu_items')
        .delete()
        .eq('id', item.id);
      if (error) throw error;

      await deleteStorageImageIfExists(item.image_url);
      setItems((prev) => prev.filter((m) => m.id !== item.id));
      setItemPrinterLinks((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      notify('success', UI_TEXT.itemDeleted);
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
      dir={mounted ? dir : 'ltr'}
      translate="yes"
      suppressHydrationWarning
      className="bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip"
    >
      <SubscriptionGate
        restaurant={restoSub}
        paymentHref={paymentHref}
        onLogout={handleLogout}
        loggingOut={loggingOut}
        lockOnSuspended={true}
        graceModalOpen={graceModalOpen}
        onGraceModalChange={setGraceModalOpen}
        dir={dir}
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
                <span className="hidden sm:inline">{UI_TEXT.back}</span>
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
                <h1
                  className="text-xs sm:text-base font-black truncate max-w-[105px] sm:max-w-[260px] notranslate"
                  translate="no"
                >
                  {displayRestaurantName}
                </h1>
                <p className="text-[10px] text-[rgb(var(--muted))] font-semibold truncate">
                  {UI_TEXT.menuBuilder}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <SubscriptionBadge
                evaluation={subEval}
                onClick={() => setGraceModalOpen(true)}
              />

              <div className="relative" ref={dropdownRef}>
                <button
                  type="button"
                  onClick={() => setMenuDropdownOpen((prev) => !prev)}
                  aria-label={UI_TEXT.customerQrMenu}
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
                      onClick={() => {
                        closeAllModals();
                        setOrdersModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-start hover:bg-[rgb(var(--panel-2))] transition cursor-pointer"
                    >
                      <ShoppingBag
                        className="w-4 h-4 text-indigo-500 shrink-0"
                        aria-hidden
                      />
                      <span className="truncate">{UI_TEXT.ordersPlatforms}</span>
                    </button>

                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeAllModals();
                        setQrModalOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-start hover:bg-[rgb(var(--panel-2))] transition cursor-pointer"
                    >
                      <QrCode
                        className="w-4 h-4 text-emerald-500 shrink-0"
                        aria-hidden
                      />
                      <span className="truncate">{UI_TEXT.customerQrMenu}</span>
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={UI_TEXT.toggleTheme}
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
                <span>{UI_TEXT.addCategory}</span>
              </button>

              <button
                type="button"
                onClick={openNewItemModal}
                className="inline-flex items-center gap-1 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black shadow-lg shadow-indigo-600/25 transition cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden />
                <span>{UI_TEXT.addItem}</span>
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">
          {!itemModalOpen && !catModalOpen && (
            <FeedbackBanner feedback={feedback} />
          )}

          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 sm:p-3.5 min-w-0">
              <div className="text-[10px] sm:text-[11px] font-bold text-[rgb(var(--muted))] truncate">
                {UI_TEXT.categories}
              </div>
              <div className="text-lg sm:text-2xl font-black mt-0.5 tabular-nums">
                {categories.length}
              </div>
            </div>
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 sm:p-3.5 min-w-0">
              <div className="text-[10px] sm:text-[11px] font-bold text-[rgb(var(--muted))] truncate">
                {UI_TEXT.totalItems}
              </div>
              <div className="text-lg sm:text-2xl font-black mt-0.5 tabular-nums">
                {items.length}
              </div>
            </div>
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 sm:p-3.5 min-w-0">
              <div className="text-[10px] sm:text-[11px] font-bold text-[rgb(var(--muted))] truncate">
                {UI_TEXT.availableCount}
              </div>
              <div className="text-lg sm:text-2xl font-black text-emerald-500 mt-0.5 tabular-nums">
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
              <Layers
                className="w-4 h-4 text-indigo-500 shrink-0"
                aria-hidden
              />
              <span>{UI_TEXT.addCategory}</span>
            </button>
          </div>

          {loading ? (
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-12 flex items-center justify-center gap-3 text-sm font-bold text-[rgb(var(--muted))]">
              <Loader2
                className="w-5 h-5 animate-spin text-indigo-500"
                aria-hidden
              />
              <span>{UI_TEXT.loadingMenu}</span>
            </div>
          ) : (
            <div className="space-y-4 sm:space-y-5">
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-4 space-y-3">
                <h2 className="text-xs sm:text-sm font-black flex items-center gap-2">
                  <Layers
                    className="w-4 h-4 text-indigo-500 shrink-0"
                    aria-hidden
                  />
                  <span>{UI_TEXT.categories}</span>
                </h2>

                {categories.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-3 text-center">
                    {UI_TEXT.noCategories}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {categories.map((cat, idx) => {
                      const count = items.filter(
                        (i) => i.category_id === cat.id
                      ).length;
                      const active = selectedCategoryId === cat.id;
                      return (
                        <div
                          key={cat.id}
                          className={`rounded-2xl border p-2.5 transition flex flex-col justify-between gap-2 min-w-0 ${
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
                                {getCategoryTitle(cat)}
                              </div>
                              <div className="text-[10px] text-[rgb(var(--muted))] truncate">
                                {count} {UI_TEXT.itemsLabel}
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleCategoryActive(cat)}
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer shrink-0 ${
                                cat.is_active
                                  ? 'bg-emerald-500/15 text-emerald-500'
                                  : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))]'
                              }`}
                            >
                              {cat.is_active ? UI_TEXT.active : UI_TEXT.hidden}
                            </button>
                          </div>

                          <div className="flex items-center justify-end gap-1 pt-1.5 border-t border-[rgb(var(--line)/0.06)]">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveCategory(idx, -1)}
                              aria-label="Move category up"
                              className="p-1 rounded-lg hover:bg-[rgb(var(--panel))] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" aria-hidden />
                            </button>
                            <button
                              type="button"
                              disabled={idx === categories.length - 1}
                              onClick={() => moveCategory(idx, 1)}
                              aria-label="Move category down"
                              className="p-1 rounded-lg hover:bg-[rgb(var(--panel))] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" aria-hidden />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditCategoryModal(cat)}
                              aria-label="Edit category"
                              className="p-1 rounded-lg hover:bg-[rgb(var(--panel))] text-indigo-500 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteCategory(cat)}
                              aria-label="Delete category"
                              className="p-1 rounded-lg hover:bg-[rgb(var(--panel))] text-rose-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="space-y-3 min-w-0">
                <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-2.5 sm:p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <div className="relative flex-1 min-w-0">
                    <Search
                      className="w-4 h-4 opacity-50 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden
                    />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={UI_TEXT.searchPlaceholder}
                      className={`${inputCls} ps-10`}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={openNewItemModal}
                    className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4 shrink-0" aria-hidden />
                    <span>{UI_TEXT.addItem}</span>
                  </button>
                </div>

                {filteredItems.length === 0 ? (
                  <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-10 text-center space-y-2.5">
                    <UtensilsCrossed
                      className="w-8 h-8 text-indigo-500 mx-auto"
                      aria-hidden
                    />
                    <p className="text-sm font-bold text-[rgb(var(--muted))]">
                      {UI_TEXT.noItemsInView}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {filteredItems.map((item) => {
                      const tr = getItemTranslation(item);
                      const catObj = categories.find(
                        (c) => c.id === item.category_id
                      );
                      const catLabel = catObj
                        ? getCategoryTitle(catObj)
                        : item.category_key;
                      const prepMins = normalizePrepMinutes(
                        item.preparation_time_minutes
                      );
                      const linkedMap = itemPrinterLinks[item.id] ?? {};
                      const linkedCount = Object.keys(linkedMap).length;

                      return (
                        <article
                          key={item.id}
                          className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 flex flex-col justify-between gap-2.5 min-w-0"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            {item.image_url ? (
                              <img
                                src={item.image_url}
                                alt={tr.name}
                                className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover border border-[rgb(var(--line)/0.1)] shrink-0"
                              />
                            ) : (
                              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] flex items-center justify-center shrink-0">
                                <ImageIcon
                                  className="w-5 h-5 text-[rgb(var(--muted))]"
                                  aria-hidden
                                />
                              </div>
                            )}

                            <div className="flex-1 min-w-0">
                              <h3 className="text-xs sm:text-sm font-black truncate">
                                {tr.name}
                              </h3>
                              <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-[rgb(var(--muted))] mt-0.5">
                                <span className="truncate">{catLabel}</span>
                                <span className="inline-flex items-center gap-0.5 font-bold text-amber-500 tabular-nums shrink-0">
                                  <Clock className="w-3 h-3" aria-hidden />
                                  {prepMins} {UI_TEXT.minutesShort}
                                </span>
                              </div>

                              <div className="flex items-center gap-1 flex-wrap mt-1">
                                {item.printer_targets.map((sec) => (
                                  <span
                                    key={sec}
                                    className="px-1.5 py-0.5 rounded-md text-[9px] font-black uppercase bg-indigo-500/15 text-indigo-400"
                                  >
                                    {sec}
                                  </span>
                                ))}
                                {linkedCount > 0 && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md text-[9px] font-black bg-emerald-500/15 text-emerald-400">
                                    <Printer className="w-2.5 h-2.5" aria-hidden />
                                    {linkedCount}
                                  </span>
                                )}
                              </div>

                              {tr.description && (
                                <p className="text-[11px] text-[rgb(var(--muted))] mt-1 line-clamp-2 leading-[1.45]">
                                  {tr.description}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[rgb(var(--line)/0.08)] min-w-0">
                            <div className="flex items-baseline gap-1 min-w-0">
                              <span
                                className="text-xs sm:text-sm font-black text-indigo-500 tabular-nums shrink-0 notranslate"
                                translate="no"
                              >
                                {Number(item.price).toFixed(2)} {currencyCode}
                              </span>
                              {item.price_label && (
                                <span className="text-[10px] font-bold text-[rgb(var(--muted))] truncate">
                                  ({item.price_label})
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => toggleItemAvailable(item)}
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                                  item.is_available
                                    ? 'bg-emerald-500/15 text-emerald-500'
                                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
                                }`}
                              >
                                {item.is_available
                                  ? UI_TEXT.available
                                  : UI_TEXT.unavailable}
                              </button>

                              <button
                                type="button"
                                onClick={() => openEditItemModal(item)}
                                aria-label="Edit item"
                                className="p-1.5 rounded-lg bg-[rgb(var(--panel-2))] hover:text-indigo-500 transition cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden />
                              </button>

                              <button
                                type="button"
                                onClick={() => deleteItem(item)}
                                aria-label="Delete item"
                                className="p-1.5 rounded-lg bg-[rgb(var(--panel-2))] hover:text-rose-500 transition cursor-pointer"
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
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-sm w-full p-5 sm:p-6 relative shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto"
            >
              <button
                type="button"
                onClick={() => setOrdersModalOpen(false)}
                aria-label={UI_TEXT.close}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <div className="space-y-1 pe-8">
                <h3 className="text-base font-black">{UI_TEXT.ordersPlatforms}</h3>
                <p
                  className="text-[11px] text-[rgb(var(--muted))] font-mono break-all notranslate"
                  translate="no"
                >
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
                  <span className="truncate">{UI_TEXT.copyLink}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setOrdersModalOpen(false);
                    router.push(ordersPlatformsPath);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-2.5 rounded-xl text-xs font-black transition cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{UI_TEXT.openPlatform}</span>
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
                aria-label={UI_TEXT.close}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <div className="space-y-1 pe-6">
                <h3 className="text-base sm:text-lg font-black">
                  {UI_TEXT.customerMenu}
                </h3>
                <p
                  className="text-[11px] text-[rgb(var(--muted))] font-mono break-all notranslate"
                  translate="no"
                >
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
                      await navigator.clipboard.writeText(
                        getFullCustomerMenuUrl()
                      );
                      notify('success', UI_TEXT.linkCopiedMenu);
                    } catch {
                      notify('error', UI_TEXT.copyFailed);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  <Copy
                    className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                    aria-hidden
                  />
                  <span className="truncate">{UI_TEXT.copyLink}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    window.open(
                      customerMenuPath,
                      '_blank',
                      'noopener,noreferrer'
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-2.5 rounded-xl text-xs font-black transition cursor-pointer"
                >
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span className="truncate">{UI_TEXT.openMenu}</span>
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
                aria-label={UI_TEXT.close}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <h3 className="text-base sm:text-lg font-black mb-4 pe-8">
                {editingCat ? UI_TEXT.editCategory : UI_TEXT.newCategory}
              </h3>

              <FeedbackBanner feedback={feedback} className="mb-4" />

              <form onSubmit={saveCategory} noValidate className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-[rgb(var(--panel-2)/0.5)] border border-[rgb(var(--line)/0.08)]">
                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                      {UI_TEXT.restaurantName}
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={displayRestaurantName}
                      className={`${readOnlyInputCls} notranslate`}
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
                      className={`${readOnlyInputCls} notranslate`}
                    />
                  </div>
                </div>

                <div className="space-y-2.5">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))]">
                    {UI_TEXT.categoryTitles}
                  </label>

                  {LANG_META.map((l) => (
                    <div key={l.code} className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-9 text-center text-[11px] font-black bg-[rgb(var(--panel-2))] py-2 rounded-lg shrink-0 notranslate"
                        translate="no"
                      >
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
                  <span>{UI_TEXT.categoryActive}</span>
                </label>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {saving && (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                  )}
                  <span>{UI_TEXT.saveCategory}</span>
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
                aria-label={UI_TEXT.close}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <h3 className="text-base sm:text-lg font-black mb-4 pe-8">
                {editingItem ? UI_TEXT.editItem : UI_TEXT.newItem}
              </h3>

              <FeedbackBanner feedback={feedback} className="mb-4" />

              <form onSubmit={saveItem} noValidate className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-[rgb(var(--panel-2)/0.5)] border border-[rgb(var(--line)/0.08)]">
                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                      {UI_TEXT.restaurantName}
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={displayRestaurantName}
                      className={`${readOnlyInputCls} notranslate`}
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
                      className={`${readOnlyInputCls} notranslate`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                      {UI_TEXT.category}
                    </label>
                    <select
                      value={itemCategoryId}
                      onChange={(e) => setItemCategoryId(e.target.value)}
                      className={inputCls}
                    >
                      <option value="">{UI_TEXT.noCategory}</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {getCategoryTitle(c)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                      {UI_TEXT.price}{' '}
                      <span className="notranslate" translate="no">
                        ({currencyCode})
                      </span>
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
                      {UI_TEXT.priceLabel}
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
                      <span>{UI_TEXT.prepTime}</span>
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
                        {UI_TEXT.minutesFull}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Printer Targets (menu_items.printer_targets) */}
                <div className="space-y-2 p-3 rounded-2xl bg-[rgb(var(--panel-2)/0.6)] border border-[rgb(var(--line)/0.08)]">
                  <label className="flex items-center gap-1.5 text-[11px] font-bold text-[rgb(var(--muted))]">
                    <Printer
                      className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                      aria-hidden
                    />
                    <span>{UI_TEXT.printerTargets}</span>
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {PRINTER_SECTIONS.map((sec) => {
                      const active = itemPrinterTargets.includes(sec.value);
                      return (
                        <button
                          key={sec.value}
                          type="button"
                          onClick={() => togglePrinterTargetSection(sec.value)}
                          className={`px-2.5 py-1.5 rounded-xl text-xs font-black transition cursor-pointer ${
                            active
                              ? 'bg-indigo-600 text-white'
                              : 'bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))]'
                          }`}
                        >
                          {sec.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Specific Printers & Copies (menu_item_printers) */}
                <div className="space-y-2 p-3 rounded-2xl bg-[rgb(var(--panel-2)/0.6)] border border-[rgb(var(--line)/0.08)]">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))]">
                    {UI_TEXT.specificPrinters}
                  </label>

                  {printers.length === 0 ? (
                    <p className="text-[11px] text-[rgb(var(--muted))]">
                      {UI_TEXT.noPrintersConfigured}
                    </p>
                  ) : (
                    <div className="space-y-1.5 max-h-40 overflow-y-auto pr-1">
                      {printers.map((pr) => {
                        const checked = pr.id in selectedPrinterCopies;
                        const copies = selectedPrinterCopies[pr.id] ?? 1;
                        return (
                          <div
                            key={pr.id}
                            className="flex items-center justify-between gap-2 p-2 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.08)]"
                          >
                            <label className="flex items-center gap-2 min-w-0 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleAssignedPrinter(pr.id)}
                                className="accent-indigo-600 shrink-0"
                              />
                              <span className="text-xs font-bold truncate notranslate">
                                {pr.name}
                              </span>
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-indigo-500/15 text-indigo-400 shrink-0">
                                {pr.section}
                              </span>
                            </label>

                            {checked && (
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[10px] font-bold text-[rgb(var(--muted))]">
                                  {UI_TEXT.copiesLabel}
                                </span>
                                <input
                                  type="number"
                                  min={1}
                                  max={10}
                                  value={copies}
                                  onChange={(e) =>
                                    setPrinterCopiesValue(
                                      pr.id,
                                      Number(e.target.value)
                                    )
                                  }
                                  className="w-14 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-lg px-2 py-1 text-xs font-mono text-center tabular-nums"
                                />
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                    {UI_TEXT.itemPhoto}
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
                        <span>{UI_TEXT.deletePhoto}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-3 pt-2 border-t border-[rgb(var(--line)/0.08)]">
                  <div className="flex items-center justify-end gap-1 flex-wrap">
                    {LANG_META.map((l) => (
                      <button
                        key={l.code}
                        type="button"
                        onClick={() => setModalLangTab(l.code)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-black cursor-pointer notranslate ${
                          modalLangTab === l.code
                            ? 'bg-indigo-600 text-white'
                            : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
                        }`}
                      >
                        {l.short}
                      </button>
                    ))}
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                      {UI_TEXT.name}{' '}
                      <span className="notranslate" translate="no">
                        ({modalLangTab.toUpperCase()})
                      </span>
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
                      {UI_TEXT.description}{' '}
                      <span className="notranslate" translate="no">
                        ({modalLangTab.toUpperCase()})
                      </span>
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
                  <span>{UI_TEXT.itemAvailable}</span>
                </label>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {saving && (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                  )}
                  <span>{UI_TEXT.saveItem}</span>
                </button>
              </form>
            </div>
          </div>
        )}
      </SubscriptionGate>
    </div>
  );
}