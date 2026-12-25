'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  BellRing,
  CheckCircle2,
  Printer,
  ArrowLeft,
  Clock,
  Utensils,
  ShoppingBag,
  Bike,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Moon,
  Sun,
  Volume2,
  PackageCheck,
  User,
  Phone,
  CheckCheck,
  Languages,
  X,
} from 'lucide-react';

/* ============================================================
   TYPES & CONSTANTS
   ============================================================ */
type LangCode = 'en' | 'ar' | 'fr' | 'es' | 'ru';

type OrderStatus =
  | 'pending'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'completed'
  | 'cancelled';

type KitchenStatus = 'preparing' | 'ready';

type OrderType = 'dine_in' | 'takeaway' | 'delivery';

interface OrderItemEntry {
  id: string;
  dbRowId: string | null;
  menuItemId: string | null;
  name: string;
  quantity: number;
  notes: string | null;
  modifiers: string[];
  ready: boolean;
  lockedReady: boolean;
}

interface KitchenOrderRow {
  id: string;
  restaurant_id: string;
  staff_id: string | null;
  order_number: number;
  order_type: OrderType;
  table_number: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  status: OrderStatus;
  notes: string | null;
  source: string;
  created_at: string;
  updated_at: string;
  guests_count: number | null;
  delivery_platform: string | null;
  edit_items: unknown;
}

interface OrderItemDbRow {
  id: string;
  order_id: string;
  menu_item_id: string | null;
  item_name: string;
  quantity: number;
  notes: string | null;
}

interface MenuItemCatalogRow {
  id: string;
  translations: Record<string, { name?: string }> | null;
}

interface RestaurantInfo {
  id: string;
  name: string;
  logo_url: string | null;
  preferred_language: string | null;
  timezone?: string | null;
  is_active?: boolean | null;
  grace_period_started_at?: string | null;
}

interface EditWarningEntry {
  id: string;
  orderNumber: number;
  tableNumber: string | null;
  itemName: string;
  action: 'edit' | 'delete' | 'void';
}

type ConfirmActionState =
  | {
      kind: 'single_item';
      order: KitchenOrderRow;
      orderItems: OrderItemEntry[];
      item: OrderItemEntry;
    }
  | {
      kind: 'all_items';
      order: KitchenOrderRow;
      orderItems: OrderItemEntry[];
    }
  | null;

const SUPPORTED_LANGS: readonly LangCode[] = ['en', 'ar', 'fr', 'es', 'ru'];
const DEFAULT_LANGUAGE: LangCode = 'en';

const LANG_OPTIONS: Array<{ code: LangCode; label: string; native: string }> = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'ar', label: 'Arabic', native: 'العربية' },
  { code: 'fr', label: 'French', native: 'Français' },
  { code: 'es', label: 'Spanish', native: 'Español' },
  { code: 'ru', label: 'Russian', native: 'Русский' },
];

const I18N: Record<
  LangCode,
  {
    kitchenDisplay: string;
    languages: string;
    preparing: string;
    ready: string;
    loadingOrders: string;
    noActiveOrders: string;
    noActiveOrdersHint: string;
    noItemsListed: string;
    staff: string;
    unassigned: string;
    customer: string;
    phone: string;
    note: string;
    orderNote: string;
    table: string;
    guests: string;
    platform: string;
    dineIn: string;
    takeaway: string;
    delivery: string;
    readyToPickUp: string;
    markAllReady: string;
    newOrder: string;
    moreOrders: string;
    enableSound: string;
    acceptOrder: string;
    printOrder: string;
    close: string;
    kitchenTicket: string;
    clarifyWith: string;
    statusLabel: string;
    warningTitle: string;
    editedItemMsg: string;
    confirmTitle: string;
    confirmItemBody: string;
    confirmAllBody: string;
    confirmBtn: string;
    cancelBtn: string;
    pageUnavailable: string;
  }
> = {
  en: {
    kitchenDisplay: 'Kitchen Display',
    languages: 'Languages',
    preparing: 'Preparing',
    ready: 'Ready',
    loadingOrders: 'Loading kitchen orders...',
    noActiveOrders: 'No preparing or ready orders',
    noActiveOrdersHint: 'Accepted orders in preparing or ready state appear here.',
    noItemsListed: 'No items listed',
    staff: 'Staff',
    unassigned: 'Unassigned',
    customer: 'Customer',
    phone: 'Phone',
    note: 'Note',
    orderNote: 'Order Note',
    table: 'Table',
    guests: 'guests',
    platform: 'Platform',
    dineIn: 'Dine In',
    takeaway: 'Takeaway',
    delivery: 'Delivery',
    readyToPickUp: 'Ready to Pick Up',
    markAllReady: 'All Ready',
    newOrder: 'New Order',
    moreOrders: 'more',
    enableSound: 'Tap to enable notification sound',
    acceptOrder: 'Accept Order',
    printOrder: 'Print order',
    close: 'Close',
    kitchenTicket: 'KITCHEN ORDER TICKET',
    clarifyWith: 'Check with',
    statusLabel: 'Status',
    warningTitle: 'Warning: Order Item Edited',
    editedItemMsg: 'has been edited',
    confirmTitle: 'Confirm Ready Status',
    confirmItemBody: 'Mark this item as Ready in the database?',
    confirmAllBody: 'Mark all items and this order as Ready in the database?',
    confirmBtn: 'Confirm',
    cancelBtn: 'Cancel',
    pageUnavailable: 'Kitchen display is currently unavailable. Please try again later.',
  },
  ar: {
    kitchenDisplay: 'شاشة المطبخ',
    languages: 'اللغات',
    preparing: 'قيد التحضير',
    ready: 'جاهز',
    loadingOrders: 'جاري تحميل طلبات المطبخ...',
    noActiveOrders: 'لا توجد طلبات قيد التحضير أو جاهزة',
    noActiveOrdersHint: 'الطلبات المقبولة في حالة التحضير أو الجاهزة تظهر هنا.',
    noItemsListed: 'لا توجد منتجات',
    staff: 'الموظف',
    unassigned: 'غير محدد',
    customer: 'الزبون',
    phone: 'الهاتف',
    note: 'ملاحظة',
    orderNote: 'ملاحظة الطلب',
    table: 'طاولة',
    guests: 'أشخاص',
    platform: 'المنصة',
    dineIn: 'داخل المطعم',
    takeaway: 'سفري',
    delivery: 'توصيل',
    readyToPickUp: 'جاهز للاستلام',
    markAllReady: 'تحديد الكل جاهز',
    newOrder: 'طلب جديد',
    moreOrders: 'إضافية',
    enableSound: 'اضغط لتفعيل صوت التنبيه',
    acceptOrder: 'قبول الطلب',
    printOrder: 'طباعة الطلب',
    close: 'إغلاق',
    kitchenTicket: 'تذكرة طلب المطبخ',
    clarifyWith: 'للاستفسار تواصل مع',
    statusLabel: 'الحالة',
    warningTitle: 'تنبيه: تم تعديل منتج في الطلب',
    editedItemMsg: 'تم تعديله',
    confirmTitle: 'تأكيد الجاهزية',
    confirmItemBody: 'هل تريد اعتماد هذا المنتج كـ جاهز في قاعدة البيانات؟',
    confirmAllBody: 'هل تريد اعتماد جميع المنتجات وتحديث حالة الطلب إلى جاهز؟',
    confirmBtn: 'تأكيد',
    cancelBtn: 'إلغاء',
    pageUnavailable: 'شاشة المطبخ غير متاحة حالياً. يرجى المحاولة لاحقاً.',
  },
  fr: {
    kitchenDisplay: 'Affichage Cuisine',
    languages: 'Langues',
    preparing: 'En préparation',
    ready: 'Prêt',
    loadingOrders: 'Chargement des commandes...',
    noActiveOrders: 'Aucune commande en préparation ou prête',
    noActiveOrdersHint: 'Les commandes acceptées en préparation ou prêtes apparaissent ici.',
    noItemsListed: 'Aucun article',
    staff: 'Employé',
    unassigned: 'Non assigné',
    customer: 'Client',
    phone: 'Téléphone',
    note: 'Note',
    orderNote: 'Note commande',
    table: 'Table',
    guests: 'convives',
    platform: 'Plateforme',
    dineIn: 'Sur place',
    takeaway: 'À emporter',
    delivery: 'Livraison',
    readyToPickUp: 'Prêt à récupérer',
    markAllReady: 'Tout prêt',
    newOrder: 'Nouvelle commande',
    moreOrders: 'de plus',
    enableSound: 'Appuyer pour activer le son',
    acceptOrder: 'Accepter la commande',
    printOrder: 'Imprimer',
    close: 'Fermer',
    kitchenTicket: 'BON DE CUISINE',
    clarifyWith: 'Vérifier avec',
    statusLabel: 'Statut',
    warningTitle: 'Attention : Article modifié',
    editedItemMsg: 'has been edited',
    confirmTitle: 'Confirmer Prêt',
    confirmItemBody: 'Marquer cet article comme Prêt dans la base de données ?',
    confirmAllBody: 'Marquer tous les articles et la commande comme Prêts ?',
    confirmBtn: 'Confirmer',
    cancelBtn: 'Annuler',
    pageUnavailable: 'L’affichage cuisine est actuellement indisponible.',
  },
  es: {
    kitchenDisplay: 'Pantalla de Cocina',
    languages: 'Idiomas',
    preparing: 'Preparando',
    ready: 'Listo',
    loadingOrders: 'Cargando pedidos...',
    noActiveOrders: 'Sin pedidos en preparación o listos',
    noActiveOrdersHint: 'Los pedidos aceptados en preparación o listos aparecen aquí.',
    noItemsListed: 'Sin artículos',
    staff: 'Empleado',
    unassigned: 'Sin asignar',
    customer: 'Cliente',
    phone: 'Teléfono',
    note: 'Nota',
    orderNote: 'Nota del pedido',
    table: 'Mesa',
    guests: 'comensales',
    platform: 'Plataforma',
    dineIn: 'En local',
    takeaway: 'Para llevar',
    delivery: 'Entrega',
    readyToPickUp: 'Listo para recoger',
    markAllReady: 'Todo listo',
    newOrder: 'Nuevo Pedido',
    moreOrders: 'más',
    enableSound: 'Toca para activar el sonido',
    acceptOrder: 'Aceptar Pedido',
    printOrder: 'Imprimir',
    close: 'Cerrar',
    kitchenTicket: 'COMANDA DE COCINA',
    clarifyWith: 'Consultar con',
    statusLabel: 'Estado',
    warningTitle: 'Aviso: Artículo editado',
    editedItemMsg: 'has been edited',
    confirmTitle: 'Confirmar Listo',
    confirmItemBody: '¿Marcar este artículo como Listo en la base de datos?',
    confirmAllBody: '¿Marcar todos los artículos y el pedido como Listos?',
    confirmBtn: 'Confirmar',
    cancelBtn: 'Cancelar',
    pageUnavailable: 'La pantalla de cocina no está disponible actualmente.',
  },
  ru: {
    kitchenDisplay: 'Экран кухни',
    languages: 'Языки',
    preparing: 'Готовится',
    ready: 'Готово',
    loadingOrders: 'Загрузка заказов...',
    noActiveOrders: 'Нет заказов в работе или готовых',
    noActiveOrdersHint: 'Принятые заказы в статусе подготовки или готовности появятся здесь.',
    noItemsListed: 'Нет позиций',
    staff: 'Сотрудник',
    unassigned: 'Не назначен',
    customer: 'Клиент',
    phone: 'Телефон',
    note: 'Заметка',
    orderNote: 'Заметка к заказу',
    table: 'Стол',
    guests: 'гостей',
    platform: 'Платформа',
    dineIn: 'В зале',
    takeaway: 'С собой',
    delivery: 'Доставка',
    readyToPickUp: 'Готово к выдаче',
    markAllReady: 'Всё готово',
    newOrder: 'Новый заказ',
    moreOrders: 'ещё',
    enableSound: 'Нажмите, чтобы включить звук',
    acceptOrder: 'Принять заказ',
    printOrder: 'Печать',
    close: 'Закрыть',
    kitchenTicket: 'КУХОННЫЙ ЧЕК',
    clarifyWith: 'Уточнить у',
    statusLabel: 'Статус',
    warningTitle: 'Внимание: Позиция изменена',
    editedItemMsg: 'has been edited',
    confirmTitle: 'Подтвердить готовность',
    confirmItemBody: 'Отметить позицию как готовую в базе данных?',
    confirmAllBody: 'Отметить все позиции и заказ как готовые?',
    confirmBtn: 'Подтвердить',
    cancelBtn: 'Отмена',
    pageUnavailable: 'Экран кухни сейчас недоступен.',
  },
};

const FETCH_STATUSES: OrderStatus[] = ['pending', 'preparing', 'ready'];
const POLL_INTERVAL_MS = 5000;
const NOTIFICATION_SOUND_PATH = '/sounds/notification.mp3';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ACCEPTED_ORDERS_STORAGE_PREFIX = 'kitchen_accepted_orders_';
const ITEM_READY_STORAGE_PREFIX = 'kitchen_item_ready_';
const KITCHEN_LANG_STORAGE_PREFIX = 'kitchen_lang_';

/* ============================================================
   HELPERS
   ============================================================ */
type GlobalWithSupabase = typeof globalThis & {
  __allinone_supabase__?: SupabaseClient;
};

type GoogleTranslateWindow = Window & {
  __allinone_gt_script_injected__?: boolean;
  googleTranslateElementInit?: () => void;
  google?: {
    translate?: {
      TranslateElement?: {
        new (
          opts: {
            pageLanguage: string;
            includedLanguages?: string;
            autoDisplay?: boolean;
          },
          elementId: string
        ): unknown;
      };
    };
  };
};

function normalizeLangCode(val: unknown): LangCode | null {
  if (typeof val !== 'string') return null;
  const base = val.trim().toLowerCase().split('-')[0] as LangCode;
  return SUPPORTED_LANGS.includes(base) ? base : null;
}

function applyDocumentLanguage(lang: LangCode) {
  if (typeof document === 'undefined') return;
  const isRtl = lang === 'ar';
  document.documentElement.lang = lang;
  document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  try {
    const cookieVal = `/${DEFAULT_LANGUAGE}/${lang}`;
    document.cookie = `googtrans=${cookieVal};path=/;max-age=31536000`;
  } catch {
    // ignore
  }
}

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

function ensureGoogleTranslateScriptLoaded() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const win = window as GoogleTranslateWindow;

  win.googleTranslateElementInit = () => {
    try {
      const TranslateElement = win.google?.translate?.TranslateElement;
      if (TranslateElement) {
        new TranslateElement(
          {
            pageLanguage: DEFAULT_LANGUAGE,
            includedLanguages: 'en,fr,es,ru,ar',
            autoDisplay: false,
          },
          'google_translate_element'
        );
      }
    } catch {
      // ignore
    }
  };

  if (
    win.__allinone_gt_script_injected__ ||
    document.getElementById('google-translate-script')
  ) {
    return;
  }

  win.__allinone_gt_script_injected__ = true;
  const script = document.createElement('script');
  script.id = 'google-translate-script';
  script.src =
    'https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
  script.async = true;
  document.head.appendChild(script);
}

function safeTimeZone(tz: string | null | undefined): string {
  const candidate = (tz || 'Africa/Casablanca').trim();
  try {
    Intl.DateTimeFormat(undefined, { timeZone: candidate });
    return candidate;
  } catch {
    return 'UTC';
  }
}

function getDateKeyInTimeZone(isoOrDate: string | Date, timeZone: string): string {
  const d = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return '';
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTimeZone(timeZone),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(d);
  const y = parts.find((p) => p.type === 'year')?.value || '';
  const m = parts.find((p) => p.type === 'month')?.value || '';
  const day = parts.find((p) => p.type === 'day')?.value || '';
  return `${y}-${m}-${day}`;
}

function isDateOnOrAfterGraceStart(
  graceStartedAt: string | null | undefined,
  timeZone: string
): boolean {
  if (!graceStartedAt || typeof graceStartedAt !== 'string') return false;
  const trimmed = graceStartedAt.trim();
  if (!trimmed) return false;

  const todayIso = getDateKeyInTimeZone(new Date(), timeZone);
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return todayIso >= trimmed;
  }

  const parsedDate = new Date(trimmed);
  if (Number.isNaN(parsedDate.getTime())) return false;
  const graceDateIso = getDateKeyInTimeZone(parsedDate, timeZone);
  return todayIso >= graceDateIso;
}

function resolveMenuItemName(
  menu: MenuItemCatalogRow | undefined,
  lang: LangCode,
  fallback: string
): string {
  const tr = menu?.translations;
  if (!tr || typeof tr !== 'object') return fallback;
  const candidate =
    tr[lang]?.name ||
    tr.en?.name ||
    tr.ar?.name ||
    tr.fr?.name ||
    tr.es?.name ||
    tr.ru?.name;
  return candidate && candidate.trim() ? candidate.trim() : fallback;
}

function extractEditEntries(rawEditItems: unknown): Array<{
  key: string;
  name: string;
  action: 'edit' | 'delete' | 'void';
}> {
  if (!Array.isArray(rawEditItems)) return [];
  const entries: Array<{
    key: string;
    name: string;
    action: 'edit' | 'delete' | 'void';
  }> = [];

  rawEditItems.forEach((raw, idx) => {
    if (!raw || typeof raw !== 'object') return;
    const obj = raw as Record<string, unknown>;
    const actionRaw = String(
      obj.action ?? obj.type ?? obj.event ?? obj.status ?? ''
    ).toLowerCase();

    let action: 'edit' | 'delete' | 'void' | null = null;
    if (actionRaw.includes('void')) action = 'void';
    else if (actionRaw.includes('del') || actionRaw.includes('remove'))
      action = 'delete';
    else if (
      actionRaw.includes('edit') ||
      actionRaw.includes('updat') ||
      actionRaw.includes('modif') ||
      obj.edited === true
    )
      action = 'edit';

    if (!action) return;

    const itemName =
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim()
        : typeof obj.item_name === 'string' && obj.item_name.trim()
        ? obj.item_name.trim()
        : typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : `Item #${idx + 1}`;

    const idPart =
      typeof obj.id === 'string' || typeof obj.id === 'number'
        ? String(obj.id)
        : String(idx);

    entries.push({
      key: `${idPart}:${action}:${itemName}:${JSON.stringify(obj)}`,
      name: itemName,
      action,
    });
  });

  return entries;
}

function buildOrderItems(
  order: KitchenOrderRow,
  dbItems: OrderItemDbRow[] | undefined,
  catalogMap: Record<string, MenuItemCatalogRow>,
  savedReadyMap: Record<string, boolean>,
  lang: LangCode
): OrderItemEntry[] {
  const orderAlreadyReady = order.status === 'ready';

  if (dbItems && dbItems.length > 0) {
    return dbItems.map((row, index) => {
      const itemKey = `${order.id}:db:${row.id}:${index}`;
      const catalog = row.menu_item_id ? catalogMap[row.menu_item_id] : undefined;
      const name = resolveMenuItemName(catalog, lang, row.item_name);
      const isReady = orderAlreadyReady || Boolean(savedReadyMap[itemKey]);

      return {
        id: itemKey,
        dbRowId: row.id,
        menuItemId: row.menu_item_id,
        name,
        quantity: Math.max(1, Number(row.quantity) || 1),
        notes: row.notes?.trim() || null,
        modifiers: [],
        ready: isReady,
        lockedReady: isReady,
      };
    });
  }

  if (!Array.isArray(order.edit_items)) return [];

  return order.edit_items.map((raw, index) => {
    const obj =
      raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};

    const rawId =
      typeof obj.id === 'string' || typeof obj.id === 'number'
        ? String(obj.id)
        : `item-${index}`;
    const itemKey = `${order.id}:edit:${rawId}:${index}`;

    const menuItemId =
      typeof obj.menu_item_id === 'string' && obj.menu_item_id.trim()
        ? obj.menu_item_id.trim()
        : null;
    const catalog = menuItemId ? catalogMap[menuItemId] : undefined;

    const rawName =
      typeof obj.name === 'string' && obj.name.trim()
        ? obj.name.trim()
        : typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : typeof obj.item_name === 'string' && obj.item_name.trim()
        ? obj.item_name.trim()
        : `Item #${index + 1}`;

    const name = resolveMenuItemName(catalog, lang, rawName);

    const qtyCandidate = Number(obj.quantity ?? obj.qty ?? 1);
    const quantity =
      Number.isFinite(qtyCandidate) && qtyCandidate > 0
        ? Math.round(qtyCandidate)
        : 1;

    const notes =
      typeof obj.notes === 'string' && obj.notes.trim()
        ? obj.notes.trim()
        : typeof obj.note === 'string' && obj.note.trim()
        ? obj.note.trim()
        : null;

    const modifiers = Array.isArray(obj.modifiers)
      ? obj.modifiers
          .map((m) =>
            typeof m === 'string'
              ? m
              : m && typeof m === 'object' && 'name' in m
              ? String((m as { name?: unknown }).name ?? '')
              : ''
          )
          .filter(Boolean)
      : [];

    const dbReady = typeof obj.ready === 'boolean' ? obj.ready : undefined;
    const isReady =
      orderAlreadyReady ||
      (typeof savedReadyMap[itemKey] === 'boolean'
        ? savedReadyMap[itemKey]
        : dbReady ?? false);

    return {
      id: itemKey,
      dbRowId: null,
      menuItemId,
      name,
      quantity,
      notes,
      modifiers,
      ready: isReady,
      lockedReady: isReady,
    };
  });
}

function formatElapsedTime(createdAt: string, nowMs: number): string {
  const createdMs = new Date(createdAt).getTime();
  if (!Number.isFinite(createdMs)) return '0m';
  const diffSec = Math.max(0, Math.floor((nowMs - createdMs) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  if (mins >= 60) {
    const hrs = Math.floor(mins / 60);
    const remMins = mins % 60;
    return `${hrs}h ${remMins}m`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ============================================================
   COMPONENT
   ============================================================ */
export default function KitchenOrdersPage() {
  const router = useRouter();
  const params = useParams<{ ID?: string; id?: string }>();
  const pathname = usePathname();

  const routeParamId = useMemo(() => {
    const raw = params?.ID ?? params?.id;
    if (typeof raw === 'string' && raw.trim()) {
      return decodeURIComponent(raw.trim());
    }
    const match = pathname?.match(/\/staff\/([^/]+)\/kitchen/i);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.ID, params?.id, pathname]);

  const [langSidebarOpen, setLangSidebarOpen] = useState<boolean>(false);

  const [restaurantId, setRestaurantId] = useState<string>(
    UUID_REGEX.test(routeParamId) ? routeParamId : ''
  );
  const [restaurantInfo, setRestaurantInfo] = useState<RestaurantInfo | null>(
    null
  );
  const [staffNameMap, setStaffNameMap] = useState<Record<string, string>>({});
  const [orderItemsByOrder, setOrderItemsByOrder] = useState<
    Record<string, OrderItemDbRow[]>
  >({});
  const [catalogMap, setCatalogMap] = useState<
    Record<string, MenuItemCatalogRow>
  >({});

  const [lang, setLang] = useState<LangCode>(DEFAULT_LANGUAGE);
  const userSelectedLangRef = useRef<boolean>(false);

  const t = I18N[lang] ?? I18N.en;
  const isRtl = lang === 'ar';

  useEffect(() => {
    ensureGoogleTranslateScriptLoaded();
  }, []);

  useEffect(() => {
    applyDocumentLanguage(lang);
  }, [lang]);

  // Restore saved kitchen language
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const key = restaurantId
        ? `${KITCHEN_LANG_STORAGE_PREFIX}${restaurantId}`
        : `${KITCHEN_LANG_STORAGE_PREFIX}default`;
      const saved = normalizeLangCode(localStorage.getItem(key));
      if (saved && !userSelectedLangRef.current) {
        setLang(saved);
      }
    } catch {
      // ignore
    }
  }, [restaurantId]);

  const handleSelectLanguage = useCallback(
    (nextLang: LangCode) => {
      const norm = normalizeLangCode(nextLang) ?? DEFAULT_LANGUAGE;
      userSelectedLangRef.current = true;
      setLang(norm);
      applyDocumentLanguage(norm);
      setLangSidebarOpen(false);

      try {
        const key = restaurantId
          ? `${KITCHEN_LANG_STORAGE_PREFIX}${restaurantId}`
          : `${KITCHEN_LANG_STORAGE_PREFIX}default`;
        localStorage.setItem(key, norm);
      } catch {
        // ignore
      }

      if (restaurantId) {
        const supabase = getSupabaseClient();
        if (supabase) {
          void supabase
            .from('restaurants')
            .update({ preferred_language: norm })
            .eq('id', restaurantId);
        }
      }
    },
    [restaurantId]
  );

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [orders, setOrders] = useState<KitchenOrderRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [statusFilter, setStatusFilter] = useState<KitchenStatus>('preparing');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [pageUnavailable, setPageUnavailable] = useState<boolean>(false);

  const [editWarnings, setEditWarnings] = useState<EditWarningEntry[]>([]);
  const seenEditKeysRef = useRef<Set<string>>(new Set());

  const [confirmAction, setConfirmAction] = useState<ConfirmActionState>(null);

  const [acceptedOrderIds, setAcceptedOrderIds] = useState<Set<string>>(
    () => new Set()
  );
  const acceptedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    acceptedRef.current = acceptedOrderIds;
  }, [acceptedOrderIds]);

  const [itemReadyMap, setItemReadyMap] = useState<Record<string, boolean>>(
    {}
  );

  const [alertQueue, setAlertQueue] = useState<KitchenOrderRow[]>([]);
  const [audioBlockedNotice, setAudioBlockedNotice] = useState<boolean>(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const initialFetchDoneRef = useRef<boolean>(false);
  const fetchingRef = useRef<boolean>(false);

  const activeAlertOrder = alertQueue[0] ?? null;
  const activeEditWarning = editWarnings[0] ?? null;

  // Theme init
  useEffect(() => {
    try {
      const saved = localStorage.getItem('theme');
      if (saved === 'light' || saved === 'dark') setTheme(saved);
    } catch {
      // ignore
    }
  }, []);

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

  // Elapsed timer
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const computeAvailability = useCallback((info: RestaurantInfo | null): boolean => {
    if (!info) return false;
    const tz = safeTimeZone(info.timezone);
    return (
      info.is_active === false ||
      isDateOnOrAfterGraceStart(info.grace_period_started_at, tz)
    );
  }, []);

  useEffect(() => {
    if (!restaurantInfo) return;
    const checkNow = () => {
      setPageUnavailable(computeAvailability(restaurantInfo));
    };
    checkNow();
    const interval = window.setInterval(checkNow, 60_000);
    return () => window.clearInterval(interval);
  }, [restaurantInfo, computeAvailability]);

  // Load restaurant info
  useEffect(() => {
    if (!routeParamId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let cancelled = false;
    (async () => {
      try {
        const query = supabase
          .from('restaurants')
          .select(
            'id, name, logo_url, preferred_language, timezone, is_active, grace_period_started_at'
          );
        const { data } = UUID_REGEX.test(routeParamId)
          ? await query.eq('id', routeParamId).maybeSingle()
          : await query.eq('slug', routeParamId).maybeSingle();

        if (!cancelled && data?.id) {
          const info = data as RestaurantInfo;
          setRestaurantId(String(info.id));
          setRestaurantInfo(info);
          setPageUnavailable(computeAvailability(info));

          if (!userSelectedLangRef.current) {
            const localSaved = (() => {
              try {
                return normalizeLangCode(
                  localStorage.getItem(`${KITCHEN_LANG_STORAGE_PREFIX}${info.id}`)
                );
              } catch {
                return null;
              }
            })();
            const dbLang = normalizeLangCode(info.preferred_language);
            if (localSaved) setLang(localSaved);
            else if (dbLang) setLang(dbLang);
          }
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [routeParamId, computeAvailability]);

  // Load menu catalog translations
  useEffect(() => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase
          .from('menu_items')
          .select('id, translations')
          .eq('restaurant_id', restaurantId);
        if (!cancelled && Array.isArray(data)) {
          const map: Record<string, MenuItemCatalogRow> = {};
          for (const row of data as MenuItemCatalogRow[]) {
            map[row.id] = row;
          }
          setCatalogMap(map);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [restaurantId]);

  // Restore persisted accepted orders & ready item map
  useEffect(() => {
    if (!restaurantId) return;
    try {
      const rawAccepted = localStorage.getItem(
        `${ACCEPTED_ORDERS_STORAGE_PREFIX}${restaurantId}`
      );
      if (rawAccepted) {
        const parsed = JSON.parse(rawAccepted) as string[];
        if (Array.isArray(parsed)) {
          const set = new Set(parsed);
          setAcceptedOrderIds(set);
          acceptedRef.current = set;
        }
      }
    } catch {
      // ignore
    }

    try {
      const rawReady = localStorage.getItem(
        `${ITEM_READY_STORAGE_PREFIX}${restaurantId}`
      );
      if (rawReady) {
        const parsed = JSON.parse(rawReady) as Record<string, boolean>;
        if (parsed && typeof parsed === 'object') {
          setItemReadyMap(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, [restaurantId]);

  const persistAcceptedOrders = useCallback(
    (nextSet: Set<string>) => {
      if (!restaurantId) return;
      try {
        localStorage.setItem(
          `${ACCEPTED_ORDERS_STORAGE_PREFIX}${restaurantId}`,
          JSON.stringify(Array.from(nextSet))
        );
      } catch {
        // ignore
      }
    },
    [restaurantId]
  );

  const persistItemReadyMap = useCallback(
    (nextMap: Record<string, boolean>) => {
      if (!restaurantId) return;
      try {
        localStorage.setItem(
          `${ITEM_READY_STORAGE_PREFIX}${restaurantId}`,
          JSON.stringify(nextMap)
        );
      } catch {
        // ignore
      }
    },
    [restaurantId]
  );

  // Audio loop controller
  useEffect(() => {
    if (!activeAlertOrder || pageUnavailable) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }
      return;
    }

    let audio = audioRef.current;
    if (!audio) {
      audio = new Audio(NOTIFICATION_SOUND_PATH);
      audio.loop = true;
      audio.preload = 'auto';
      audioRef.current = audio;
    } else {
      audio.loop = true;
    }

    let cancelled = false;
    (async () => {
      try {
        await audio?.play();
        if (!cancelled) setAudioBlockedNotice(false);
      } catch {
        if (!cancelled) setAudioBlockedNotice(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeAlertOrder, pageUnavailable]);

  const unlockAndReplaySound = useCallback(async () => {
    try {
      const audio = audioRef.current ?? new Audio(NOTIFICATION_SOUND_PATH);
      audio.loop = true;
      audioRef.current = audio;
      await audio.play();
      setAudioBlockedNotice(false);
    } catch {
      setAudioBlockedNotice(true);
    }
  }, []);

  const detectEditItemWarnings = useCallback((rows: KitchenOrderRow[]) => {
    const newWarnings: EditWarningEntry[] = [];

    for (const order of rows) {
      const entries = extractEditEntries(order.edit_items);
      for (const entry of entries) {
        const fullKey = `${order.id}:${order.updated_at}:${entry.key}`;
        if (seenEditKeysRef.current.has(fullKey)) continue;
        seenEditKeysRef.current.add(fullKey);

        newWarnings.push({
          id: fullKey,
          orderNumber: order.order_number,
          tableNumber: order.table_number,
          itemName: entry.name,
          action: entry.action,
        });
      }
    }

    if (newWarnings.length > 0) {
      setEditWarnings((prev) => [...prev, ...newWarnings]);
    }
  }, []);

  const dismissActiveWarning = useCallback(() => {
    setEditWarnings((prev) => prev.slice(1));
  }, []);

  // Fetch orders + order_items + staff full_name every 5s
  const fetchOrders = useCallback(async () => {
    if (!restaurantId || fetchingRef.current || pageUnavailable) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg('Supabase configuration is missing.');
      setLoading(false);
      return;
    }

    fetchingRef.current = true;

    try {
      const { data, error } = await supabase
        .from('orders')
        .select(
          'id, restaurant_id, staff_id, order_number, order_type, table_number, customer_name, customer_phone, status, notes, source, created_at, updated_at, guests_count, delivery_platform, edit_items'
        )
        .eq('restaurant_id', restaurantId)
        .in('status', FETCH_STATUSES)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const rows = (data ?? []) as KitchenOrderRow[];
      setOrders(rows);
      setErrorMsg(null);

      detectEditItemWarnings(rows);

      if (rows.length > 0) {
        const orderIds = rows.map((r) => r.id);
        const { data: itemsData } = await supabase
          .from('order_items')
          .select('id, order_id, menu_item_id, item_name, quantity, notes')
          .in('order_id', orderIds);

        if (Array.isArray(itemsData)) {
          const grouped: Record<string, OrderItemDbRow[]> = {};
          for (const item of itemsData as OrderItemDbRow[]) {
            if (!grouped[item.order_id]) grouped[item.order_id] = [];
            grouped[item.order_id].push(item);
          }
          setOrderItemsByOrder(grouped);
        }

        const staffIds = Array.from(
          new Set(
            rows
              .map((r) => r.staff_id)
              .filter((id): id is string => Boolean(id))
          )
        );
        if (staffIds.length > 0) {
          const { data: staffRows } = await supabase
            .from('restaurant_staff')
            .select('id, full_name')
            .in('id', staffIds);
          if (Array.isArray(staffRows)) {
            setStaffNameMap((prev) => {
              const next = { ...prev };
              for (const s of staffRows as Array<{
                id: string;
                full_name?: string | null;
              }>) {
                const fullName = s.full_name?.trim();
                if (fullName) next[s.id] = fullName;
              }
              return next;
            });
          }
        }
      }

      if (initialFetchDoneRef.current) {
        const newlyArrived = rows.filter(
          (r) =>
            r.status === 'pending' &&
            !knownOrderIdsRef.current.has(r.id) &&
            !acceptedRef.current.has(r.id)
        );

        if (newlyArrived.length > 0) {
          setAlertQueue((prev) => {
            const existingIds = new Set(prev.map((o) => o.id));
            const additions = newlyArrived.filter(
              (o) => !existingIds.has(o.id)
            );
            return additions.length > 0 ? [...prev, ...additions] : prev;
          });
        }
      } else {
        const unacceptedPending = rows.filter(
          (r) => r.status === 'pending' && !acceptedRef.current.has(r.id)
        );
        if (unacceptedPending.length > 0) {
          setAlertQueue(unacceptedPending);
        }
        initialFetchDoneRef.current = true;
      }

      const activePendingIds = new Set(
        rows.filter((r) => r.status === 'pending').map((r) => r.id)
      );
      setAlertQueue((prev) =>
        prev.filter(
          (o) => activePendingIds.has(o.id) && !acceptedRef.current.has(o.id)
        )
      );

      knownOrderIdsRef.current = new Set(rows.map((r) => r.id));
    } catch (err) {
      setErrorMsg(
        (err as { message?: string })?.message || 'Failed to load orders.'
      );
    } finally {
      fetchingRef.current = false;
      setLoading(false);
    }
  }, [restaurantId, pageUnavailable, detectEditItemWarnings]);

  useEffect(() => {
    if (!restaurantId || pageUnavailable) return;
    void fetchOrders();
    const id = window.setInterval(() => {
      void fetchOrders();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [restaurantId, pageUnavailable, fetchOrders]);

  const handleAcceptOrder = async (order: KitchenOrderRow) => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setBusyOrderId(order.id);
    try {
      const nextAccepted = new Set(acceptedRef.current);
      nextAccepted.add(order.id);
      setAcceptedOrderIds(nextAccepted);
      acceptedRef.current = nextAccepted;
      persistAcceptedOrders(nextAccepted);

      setAlertQueue((prev) => prev.filter((item) => item.id !== order.id));
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      }

      let q = supabase
        .from('orders')
        .update({ status: 'preparing' })
        .eq('id', order.id);
      if (restaurantId) q = q.eq('restaurant_id', restaurantId);
      const { error } = await q;
      if (error) throw error;

      setOrders((prev) =>
        prev.map((o) =>
          o.id === order.id ? { ...o, status: 'preparing' } : o
        )
      );
    } catch (err) {
      setErrorMsg(
        (err as { message?: string })?.message || 'Failed to accept order.'
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const setOrderStatusReady = useCallback(
    async (orderId: string) => {
      const supabase = getSupabaseClient();
      if (!supabase) return;

      let q = supabase
        .from('orders')
        .update({ status: 'ready' })
        .eq('id', orderId);
      if (restaurantId) q = q.eq('restaurant_id', restaurantId);
      const { error } = await q;
      if (error) throw error;

      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: 'ready' } : o))
      );
    },
    [restaurantId]
  );

  const executeConfirmedAction = async () => {
    if (!confirmAction) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const action = confirmAction;
    setConfirmAction(null);
    setBusyOrderId(action.order.id);

    try {
      if (action.kind === 'single_item') {
        const nextReadyMap = {
          ...itemReadyMap,
          [action.item.id]: true,
        };
        setItemReadyMap(nextReadyMap);
        persistItemReadyMap(nextReadyMap);

        const allReadyNow =
          action.orderItems.length > 0 &&
          action.orderItems.every((it) => Boolean(nextReadyMap[it.id]));

        if (allReadyNow && action.order.status !== 'ready') {
          await setOrderStatusReady(action.order.id);
        }
      } else {
        const nextReadyMap = { ...itemReadyMap };
        for (const it of action.orderItems) nextReadyMap[it.id] = true;
        setItemReadyMap(nextReadyMap);
        persistItemReadyMap(nextReadyMap);

        await setOrderStatusReady(action.order.id);
      }
    } catch (err) {
      setErrorMsg(
        (err as { message?: string })?.message ||
          'Failed to update order status.'
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const getOrderTypeLabel = (orderType: OrderType): string => {
    if (orderType === 'delivery') return t.delivery;
    if (orderType === 'takeaway') return t.takeaway;
    return t.dineIn;
  };

  const getStaffFullName = (order: KitchenOrderRow): string => {
    if (!order.staff_id) return t.unassigned;
    return staffNameMap[order.staff_id] || t.unassigned;
  };

  const handlePrintOrder = (
    order: KitchenOrderRow,
    items: OrderItemEntry[]
  ) => {
    const printWin = window.open('', '_blank', 'width=420,height=720');
    if (!printWin) return;

    const storeName = restaurantInfo?.name || restaurantId;
    const staffFullName = getStaffFullName(order);

    const itemsHtml =
      items.length > 0
        ? items
            .map(
              (it) => `
              <div class="item">
                <div class="item-row">
                  <span class="qty">${it.quantity}x</span>
                  <span class="name">${escapeHtml(it.name)}</span>
                  <span class="tag">${it.ready ? t.ready.toUpperCase() : t.preparing.toUpperCase()}</span>
                </div>
                ${
                  it.modifiers.length
                    ? `<div class="sub">+ ${escapeHtml(it.modifiers.join(', '))}</div>`
                    : ''
                }
                ${
                  it.notes
                    ? `<div class="note">${escapeHtml(t.note)}: ${escapeHtml(it.notes)}</div>`
                    : ''
                }
              </div>
            `
            )
            .join('')
        : `<div class="empty">${escapeHtml(t.noItemsListed)}</div>`;

    printWin.document.write(`
      <!doctype html>
      <html dir="${isRtl ? 'rtl' : 'ltr'}">
        <head>
          <meta charset="utf-8" />
          <title>#${order.order_number}</title>
          <style>
            body { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; padding: 14px; color: #000; width: 320px; margin: 0 auto; }
            .store { text-align: center; font-size: 18px; font-weight: 900; text-transform: uppercase; }
            .ticket-title { text-align: center; font-size: 12px; letter-spacing: 1px; margin: 4px 0 10px; border-bottom: 2px solid #000; padding-bottom: 6px; }
            .order-num { font-size: 24px; font-weight: 900; display: flex; justify-content: space-between; margin-bottom: 6px; }
            .meta { font-size: 12px; line-height: 1.5; border-bottom: 2px dashed #000; padding-bottom: 8px; margin-bottom: 10px; }
            .item { margin-bottom: 10px; border-bottom: 1px dotted #555; padding-bottom: 7px; }
            .item-row { display: flex; align-items: baseline; gap: 8px; font-size: 15px; font-weight: 800; }
            .qty { background: #000; color: #fff; padding: 1px 6px; border-radius: 3px; }
            .name { flex: 1; }
            .tag { font-size: 10px; border: 1px solid #000; padding: 1px 4px; }
            .sub { font-size: 11px; margin-top: 3px; }
            .note { font-size: 12px; font-weight: 700; margin-top: 4px; padding: 4px 6px; border-inline-start: 3px solid #000; background: #f3f3f3; }
            .order-note { margin-top: 10px; padding: 8px; border: 2px solid #000; font-size: 12px; font-weight: 700; }
            .footer { margin-top: 14px; text-align: center; font-size: 11px; border-top: 1px dashed #000; padding-top: 8px; }
          </style>
        </head>
        <body>
          <div class="store">${escapeHtml(storeName)}</div>
          <div class="ticket-title">${escapeHtml(t.kitchenTicket)}</div>
          <div class="order-num">
            <span>#${order.order_number}</span>
            <span>${escapeHtml(getOrderTypeLabel(order.order_type))}</span>
          </div>
          <div class="meta">
            <div><strong>${escapeHtml(t.staff)}:</strong> ${escapeHtml(staffFullName)}</div>
            ${
              order.table_number
                ? `<div><strong>${escapeHtml(t.table)}:</strong> ${escapeHtml(order.table_number)}</div>`
                : ''
            }
            ${
              order.guests_count
                ? `<div><strong>${escapeHtml(t.guests)}:</strong> ${order.guests_count}</div>`
                : ''
            }
            ${
              order.delivery_platform
                ? `<div><strong>${escapeHtml(t.platform)}:</strong> ${escapeHtml(order.delivery_platform)}</div>`
                : ''
            }
            <div><strong>${escapeHtml(t.statusLabel)}:</strong> ${escapeHtml(order.status.toUpperCase())}</div>
            <div>${new Date(order.created_at).toLocaleString()}</div>
          </div>
          ${itemsHtml}
          ${
            order.notes
              ? `<div class="order-note">${escapeHtml(t.orderNote)}: ${escapeHtml(order.notes)}</div>`
              : ''
          }
          <div class="footer">${escapeHtml(t.clarifyWith)} ${escapeHtml(staffFullName)}</div>
          <script>window.onload = function(){ window.print(); window.close(); };</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  const kitchenOrders = useMemo(
    () =>
      orders.filter((o) => o.status === 'preparing' || o.status === 'ready'),
    [orders]
  );

  const filteredOrders = useMemo(
    () => kitchenOrders.filter((o) => o.status === statusFilter),
    [kitchenOrders, statusFilter]
  );

  const counts = useMemo(
    () => ({
      preparing: kitchenOrders.filter((o) => o.status === 'preparing').length,
      ready: kitchenOrders.filter((o) => o.status === 'ready').length,
    }),
    [kitchenOrders]
  );

  const activeAlertItems = useMemo(() => {
    if (!activeAlertOrder) return [];
    return buildOrderItems(
      activeAlertOrder,
      orderItemsByOrder[activeAlertOrder.id],
      catalogMap,
      itemReadyMap,
      lang
    );
  }, [activeAlertOrder, orderItemsByOrder, catalogMap, itemReadyMap, lang]);

  const handleBackToStaff = () => {
    const target = routeParamId
      ? `/staff/${encodeURIComponent(routeParamId)}`
      : '/staff';
    router.push(target);
  };

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      <div id="google_translate_element" className="hidden" aria-hidden="true" />

      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:243 244 247; --fg:10 12 20; --muted:92 100 112; --line:0 0 0; }
        .dark { --bg:5 6 10; --panel:11 13 20; --panel-2:16 19 28; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
        .goog-te-banner-frame.skiptranslate,
        .goog-te-gadget-icon,
        #goog-gt-tt,
        .goog-te-balloon-frame {
          display: none !important;
        }
        body {
          top: 0 !important;
        }
      `}</style>

      {/* TOP BAR */}
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={handleBackToStaff}
              aria-label="Back to staff"
              className="w-8 h-8 rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft
                className={`w-4 h-4 ${isRtl ? 'rotate-180' : ''}`}
                aria-hidden
              />
            </button>

            {restaurantInfo?.logo_url ? (
              <img
                src={restaurantInfo.logo_url}
                alt={restaurantInfo.name}
                className="w-8 h-8 rounded-lg object-cover border border-[rgb(var(--line)/0.12)] shrink-0 bg-[rgb(var(--panel-2))]"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-orange-600 to-amber-500 flex items-center justify-center shrink-0 text-[11px] font-black text-white">
                {(restaurantInfo?.name || 'K').slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <h1 className="text-sm font-black truncate leading-tight">
                {restaurantInfo?.name || 'Kitchen'}
              </h1>
              <p className="text-[10px] text-[rgb(var(--muted))] font-semibold truncate">
                {t.kitchenDisplay}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setLangSidebarOpen(true)}
              aria-label={t.languages}
              className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-black cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5 text-indigo-400" aria-hidden />
              <span className="uppercase">{lang}</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-8 h-8 rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5" aria-hidden />
              ) : (
                <Moon className="w-3.5 h-3.5" aria-hidden />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* LANGUAGES SIDEBAR */}
      {langSidebarOpen && (
        <div className="fixed inset-0 z-50 flex">
          <button
            type="button"
            aria-label={t.close}
            onClick={() => setLangSidebarOpen(false)}
            className="flex-1 bg-black/60 backdrop-blur-sm cursor-pointer"
          />
          <aside className="w-72 max-w-[85vw] bg-[rgb(var(--panel))] border-s border-[rgb(var(--line)/0.12)] p-4 flex flex-col justify-between shadow-2xl">
            <div className="space-y-3">
              <div className="flex items-center justify-between border-b border-[rgb(var(--line)/0.08)] pb-2.5">
                <div className="flex items-center gap-2">
                  <Languages className="w-4 h-4 text-indigo-400" aria-hidden />
                  <h2 className="text-sm font-black">{t.languages}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setLangSidebarOpen(false)}
                  aria-label={t.close}
                  className="w-8 h-8 rounded-lg bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>
              </div>

              <div className="space-y-1.5">
                {LANG_OPTIONS.map((opt) => {
                  const active = lang === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => handleSelectLanguage(opt.code)}
                      className={`w-full px-3.5 py-2.5 rounded-xl border text-xs font-black flex items-center justify-between cursor-pointer transition ${
                        active
                          ? 'bg-indigo-600 border-indigo-500 text-white'
                          : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.08)] hover:border-indigo-500/40'
                      }`}
                    >
                      <span>{opt.native}</span>
                      <span className="uppercase opacity-80">{opt.code}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        </div>
      )}

      <main className="max-w-[1600px] mx-auto px-3 sm:px-5 py-3 sm:py-4 space-y-3.5">
        {pageUnavailable ? (
          <div className="bg-[rgb(var(--panel))] border border-amber-500/30 rounded-2xl p-10 text-center space-y-3 max-w-lg mx-auto my-8">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 mx-auto flex items-center justify-center">
              <AlertCircle className="w-6 h-6 text-amber-400" aria-hidden />
            </div>
            <p className="text-sm font-black">{t.pageUnavailable}</p>
          </div>
        ) : (
          <>
            {errorMsg && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold bg-rose-500/10 border border-rose-500/25 text-rose-400"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* STATUS FILTER BAR: ONLY PREPARING & READY */}
            <div className="grid grid-cols-2 gap-2 max-w-md">
              {(
                [
                  { key: 'preparing', label: t.preparing, count: counts.preparing },
                  { key: 'ready', label: t.ready, count: counts.ready },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-black flex items-center justify-between cursor-pointer transition ${
                    statusFilter === tab.key
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-[rgb(var(--panel))] border-[rgb(var(--line)/0.1)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span className="px-2 py-0.5 rounded-md bg-black/20 tabular-nums">
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            {/* COMPACT ORDERS GRID */}
            {loading ? (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-10 flex items-center justify-center gap-2.5 text-xs font-bold text-[rgb(var(--muted))]">
                <Loader2
                  className="w-4 h-4 animate-spin text-indigo-500"
                  aria-hidden
                />
                <span>{t.loadingOrders}</span>
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-10 text-center space-y-1">
                <p className="text-sm font-black">{t.noActiveOrders}</p>
                <p className="text-xs text-[rgb(var(--muted))]">
                  {t.noActiveOrdersHint}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {filteredOrders.map((order) => {
                  const items = buildOrderItems(
                    order,
                    orderItemsByOrder[order.id],
                    catalogMap,
                    itemReadyMap,
                    lang
                  );
                  const readyCount = items.filter((item) => item.ready).length;
                  const isBusy = busyOrderId === order.id;
                  const staffFullName = getStaffFullName(order);

                  const statusBadgeCls =
                    order.status === 'preparing'
                      ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';

                  const TypeIcon =
                    order.order_type === 'delivery'
                      ? Bike
                      : order.order_type === 'takeaway'
                      ? ShoppingBag
                      : Utensils;

                  return (
                    <article
                      key={order.id}
                      className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl p-3.5 flex flex-col justify-between gap-2.5"
                    >
                      <div className="space-y-2">
                        {/* COMPACT ORDER HEADER */}
                        <div className="flex items-center justify-between gap-2 border-b border-[rgb(var(--line)/0.08)] pb-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span className="text-base font-black tabular-nums">
                              #{order.order_number}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md border text-[10px] font-black uppercase ${statusBadgeCls}`}
                            >
                              {order.status === 'ready' ? t.ready : t.preparing}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[rgb(var(--panel-2))] text-[10px] font-mono font-bold tabular-nums text-[rgb(var(--muted))]">
                              <Clock className="w-3 h-3" aria-hidden />
                              {formatElapsedTime(order.created_at, nowMs)}
                            </span>
                            <button
                              type="button"
                              onClick={() => handlePrintOrder(order, items)}
                              aria-label={t.printOrder}
                              title={t.printOrder}
                              className="w-7 h-7 rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 flex items-center justify-center cursor-pointer"
                            >
                              <Printer className="w-3.5 h-3.5" aria-hidden />
                            </button>
                          </div>
                        </div>

                        {/* META LINE */}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold text-[rgb(var(--muted))]">
                          <span className="inline-flex items-center gap-1 text-[rgb(var(--fg))]">
                            <TypeIcon className="w-3 h-3" aria-hidden />
                            {getOrderTypeLabel(order.order_type)}
                          </span>
                          {order.table_number && (
                            <span>
                              • {t.table} {order.table_number}
                            </span>
                          )}
                          {order.delivery_platform && (
                            <span>• {order.delivery_platform}</span>
                          )}
                          {order.guests_count && (
                            <span>
                              • {order.guests_count} {t.guests}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] bg-[rgb(var(--panel-2))] rounded-lg px-2.5 py-1.5">
                          <span className="inline-flex items-center gap-1 font-bold text-indigo-300 truncate">
                            <User className="w-3 h-3 shrink-0" aria-hidden />
                            {staffFullName}
                          </span>
                          {order.customer_name && (
                            <span className="font-semibold text-[rgb(var(--muted))] truncate">
                              {order.customer_name}
                            </span>
                          )}
                        </div>

                        {order.notes && (
                          <div className="text-[11px] text-amber-300 font-semibold bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1">
                            {t.note}: {order.notes}
                          </div>
                        )}

                        {/* TEXT-ONLY COMPACT ITEMS */}
                        <div className="space-y-1.5">
                          {items.length === 0 ? (
                            <div className="text-[11px] text-[rgb(var(--muted))] py-2 text-center rounded-lg bg-[rgb(var(--panel-2))]">
                              {t.noItemsListed}
                            </div>
                          ) : (
                            items.map((item) => (
                              <div
                                key={item.id}
                                className={`rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-2 ${
                                  item.ready
                                    ? 'bg-emerald-500/10 border-emerald-500/30'
                                    : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.08)]'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-black flex items-center gap-1.5">
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-mono text-[11px] tabular-nums shrink-0">
                                      {item.quantity}x
                                    </span>
                                    <span
                                      className={
                                        item.ready
                                          ? 'line-through opacity-70 truncate'
                                          : 'truncate'
                                      }
                                    >
                                      {item.name}
                                    </span>
                                  </div>
                                  {item.notes && (
                                    <div className="text-[10px] text-amber-400 font-semibold truncate mt-0.5">
                                      {item.notes}
                                    </div>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  disabled={isBusy || item.lockedReady}
                                  onClick={() =>
                                    setConfirmAction({
                                      kind: 'single_item',
                                      order,
                                      orderItems: items,
                                      item,
                                    })
                                  }
                                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10px] font-black shrink-0 transition ${
                                    item.lockedReady
                                      ? 'bg-emerald-600/80 border-emerald-500/60 text-white opacity-75 cursor-not-allowed'
                                      : 'bg-[rgb(var(--panel))] border-[rgb(var(--line)/0.14)] text-[rgb(var(--muted))] hover:text-emerald-400 cursor-pointer disabled:opacity-50'
                                  }`}
                                >
                                  <CheckCircle2 className="w-3 h-3" aria-hidden />
                                  <span>{t.ready}</span>
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      </div>

                      {/* FOOTER ACTION */}
                      {order.status === 'ready' ? (
                        <button
                          type="button"
                          disabled
                          className="w-full py-2 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-black flex items-center justify-center gap-1.5 opacity-80 cursor-not-allowed"
                        >
                          <PackageCheck className="w-3.5 h-3.5" aria-hidden />
                          <span>{t.readyToPickUp}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy || items.length === 0}
                          onClick={() =>
                            setConfirmAction({
                              kind: 'all_items',
                              order,
                              orderItems: items,
                            })
                          }
                          className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 transition"
                        >
                          {isBusy ? (
                            <Loader2
                              className="w-3.5 h-3.5 animate-spin"
                              aria-hidden
                            />
                          ) : (
                            <CheckCheck className="w-3.5 h-3.5" aria-hidden />
                          )}
                          <span>
                            {t.markAllReady} ({readyCount}/{items.length})
                          </span>
                        </button>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {/* EDIT / DELETE / VOID WARNING POPUP */}
      {!pageUnavailable && activeEditWarning && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-[rgb(var(--panel))] border-2 border-rose-500/60 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                  <AlertTriangle className="w-5 h-5" aria-hidden />
                </div>
                <div>
                  <h2 className="text-sm font-black text-rose-300">
                    {t.warningTitle}
                  </h2>
                  <p className="text-[11px] text-[rgb(var(--muted))] font-bold">
                    #{activeEditWarning.orderNumber}
                    {activeEditWarning.tableNumber
                      ? ` • ${t.table} ${activeEditWarning.tableNumber}`
                      : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={dismissActiveWarning}
                aria-label={t.close}
                className="w-8 h-8 rounded-lg bg-[rgb(var(--panel-2))] hover:bg-rose-500/20 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>

            <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-3 text-xs font-bold text-rose-200">
              this items ({activeEditWarning.itemName}
              {activeEditWarning.tableNumber
                ? ` - ${t.table} ${activeEditWarning.tableNumber}`
                : ''}
              ) {t.editedItemMsg}
              <span className="ml-1 uppercase text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                {activeEditWarning.action}
              </span>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={dismissActiveWarning}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                {t.close}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM READY POPUP (DB UPDATE) */}
      {!pageUnavailable && confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.16)] rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-base font-black">{t.confirmTitle}</h2>
              <p className="text-xs text-[rgb(var(--muted))] font-semibold">
                {confirmAction.kind === 'single_item'
                  ? `${t.confirmItemBody} (${confirmAction.item.quantity}x ${confirmAction.item.name})`
                  : `${t.confirmAllBody} (#${confirmAction.order.order_number})`}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-black cursor-pointer"
              >
                {t.cancelBtn}
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
              >
                {t.confirmBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NEW ORDER ALERT MODAL (TEXT-ONLY COMPACT) */}
      {!pageUnavailable && activeAlertOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-order-modal-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-[rgb(var(--panel))] border-2 border-amber-500/60 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 animate-pulse shrink-0">
                  <BellRing className="w-5 h-5" aria-hidden />
                </div>
                <div>
                  <h2
                    id="new-order-modal-title"
                    className="text-lg font-black text-amber-300"
                  >
                    {t.newOrder} #{activeAlertOrder.order_number}
                  </h2>
                  <p className="text-[11px] text-[rgb(var(--muted))] font-bold">
                    {getOrderTypeLabel(activeAlertOrder.order_type)}
                    {activeAlertOrder.table_number
                      ? ` • ${t.table} ${activeAlertOrder.table_number}`
                      : ''}
                    {activeAlertOrder.delivery_platform
                      ? ` • ${activeAlertOrder.delivery_platform}`
                      : ''}
                  </p>
                </div>
              </div>
              {alertQueue.length > 1 && (
                <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 text-[11px] font-black tabular-nums">
                  +{alertQueue.length - 1} {t.moreOrders}
                </span>
              )}
            </div>

            <div className="rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-2.5 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                <span className="inline-flex items-center gap-1 text-indigo-300">
                  <User className="w-3.5 h-3.5" aria-hidden />
                  {t.staff}: {getStaffFullName(activeAlertOrder)}
                </span>
                {activeAlertOrder.customer_name && (
                  <span>
                    {t.customer}: {activeAlertOrder.customer_name}
                  </span>
                )}
              </div>
              {activeAlertOrder.customer_phone && (
                <div className="inline-flex items-center gap-1 text-[rgb(var(--muted))]">
                  <Phone className="w-3.5 h-3.5" aria-hidden />
                  <span>{activeAlertOrder.customer_phone}</span>
                </div>
              )}
              {activeAlertOrder.notes && (
                <div className="text-amber-300 font-bold">
                  {t.orderNote}: {activeAlertOrder.notes}
                </div>
              )}
            </div>

            {audioBlockedNotice && (
              <button
                type="button"
                onClick={() => void unlockAndReplaySound()}
                className="w-full py-2 px-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" aria-hidden />
                <span>{t.enableSound}</span>
              </button>
            )}

            <div className="rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-2.5 max-h-52 overflow-y-auto space-y-1.5">
              {activeAlertItems.map((item) => (
                <div
                  key={item.id}
                  className="text-xs font-bold border-b last:border-b-0 border-[rgb(var(--line)/0.08)] pb-1.5 last:pb-0"
                >
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-mono tabular-nums">
                      {item.quantity}x
                    </span>
                    <span className="truncate">{item.name}</span>
                  </div>
                  {item.notes && (
                    <div className="text-[11px] text-amber-400 mt-0.5">
                      {t.note}: {item.notes}
                    </div>
                  )}
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={busyOrderId === activeAlertOrder.id}
              onClick={() => void handleAcceptOrder(activeAlertOrder)}
              className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busyOrderId === activeAlertOrder.id ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
              ) : (
                <CheckCircle2 className="w-4 h-4" aria-hidden />
              )}
              <span>{t.acceptOrder}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}