'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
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
  X,
  RefreshCw,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase/client';
import {
  DEFAULT_LANGUAGE,
  normalizeAppLanguage,
  readGoogleTranslateCookie,
  writeGoogleTranslateCookie,
  type AppLanguage,
} from '@/lib/language-manager';
import {
  buildOrderPrintJobs,
  dispatchOrderTickets,
  type MenuItemPrinterLinkRow,
  type OrderItemForPrint,
  type PrinterConfigPayload,
} from '@/lib/print-client';

/* ============================================================
   TYPES & CONSTANTS
   ============================================================ */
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
  printer_targets?: string[] | null;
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

interface StaffProfileRow {
  id: string;
  full_name: string | null;
  preferred_language: string | null;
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

const FETCH_STATUSES: OrderStatus[] = ['pending', 'preparing', 'ready'];
const POLL_INTERVAL_MS = 5000;
const AUTO_ACCEPT_SECONDS = 5;
const NOTIFICATION_SOUND_PATH = '/sounds/notification.mp3';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ACCEPTED_ORDERS_STORAGE_PREFIX = 'kitchen_accepted_orders_';
const ITEM_READY_STORAGE_PREFIX = 'kitchen_item_ready_';
const KITCHEN_STAFF_LANG_STORAGE_PREFIX = 'kitchen_staff_lang_';

/* ============================================================
   HELPERS
   ============================================================ */
function syncGoogleTranslateTarget(preferredLang: string | null | undefined) {
  if (typeof document === 'undefined') return;
  const normalized: AppLanguage = normalizeAppLanguage(
    preferredLang || DEFAULT_LANGUAGE
  );
  const currentCookie = readGoogleTranslateCookie();
  if (currentCookie !== normalized) {
    writeGoogleTranslateCookie(normalized);
  }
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
  fallback: string
): string {
  const tr = menu?.translations;
  if (!tr || typeof tr !== 'object') return fallback;
  const candidate = tr.en?.name;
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
  savedReadyMap: Record<string, boolean>
): OrderItemEntry[] {
  const orderAlreadyReady = order.status === 'ready';

  if (dbItems && dbItems.length > 0) {
    return dbItems.map((row, index) => {
      const itemKey = `${order.id}:db:${row.id}:${index}`;
      const catalog = row.menu_item_id ? catalogMap[row.menu_item_id] : undefined;
      const name = resolveMenuItemName(catalog, row.item_name);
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

    const name = resolveMenuItemName(catalog, rawName);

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

function chunkArray<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

function normalizeActivePrinters(rows: unknown): PrinterConfigPayload[] {
  if (!Array.isArray(rows)) return [];
  return (rows as Array<Partial<PrinterConfigPayload>>).filter(
    (p): p is PrinterConfigPayload =>
      typeof p.id === 'string' && p.id.trim().length > 0 && p.is_active !== false
  );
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

  const [restaurantId, setRestaurantId] = useState<string>(
    UUID_REGEX.test(routeParamId) ? routeParamId : ''
  );
  const [restaurantInfo, setRestaurantInfo] = useState<RestaurantInfo | null>(
    null
  );
  const [printers, setPrinters] = useState<PrinterConfigPayload[]>([]);
  const [printerLinks, setPrinterLinks] = useState<MenuItemPrinterLinkRow[]>([]);
  const [staffNameMap, setStaffNameMap] = useState<Record<string, string>>({});
  const [orderItemsByOrder, setOrderItemsByOrder] = useState<
    Record<string, OrderItemDbRow[]>
  >({});
  const [catalogMap, setCatalogMap] = useState<
    Record<string, MenuItemCatalogRow>
  >({});

  const staffLangSyncedRef = useRef<boolean>(false);

  const syncStaffPreferredLanguage = useCallback(
    async (
      supabase: SupabaseClient,
      restId: string,
      fallbackStaffId?: string | null
    ) => {
      let staffRow: StaffProfileRow | null = null;

      try {
        const { data: authData } = await supabase.auth.getUser();
        const user = authData?.user;
        const metaStaffId =
          typeof user?.user_metadata?.staff_id === 'string'
            ? user.user_metadata.staff_id
            : null;
        const metaUsername =
          typeof user?.user_metadata?.username === 'string'
            ? user.user_metadata.username
            : null;

        if (metaStaffId) {
          const { data } = await supabase
            .from('restaurant_staff')
            .select('id, full_name, preferred_language')
            .eq('id', metaStaffId)
            .maybeSingle();
          if (data) staffRow = data as StaffProfileRow;
        } else if (metaUsername) {
          const { data } = await supabase
            .from('restaurant_staff')
            .select('id, full_name, preferred_language')
            .eq('username', metaUsername)
            .eq('restaurant_id', restId)
            .maybeSingle();
          if (data) staffRow = data as StaffProfileRow;
        }
      } catch {
        // ignore
      }

      if (!staffRow && fallbackStaffId) {
        const { data } = await supabase
          .from('restaurant_staff')
          .select('id, full_name, preferred_language')
          .eq('id', fallbackStaffId)
          .maybeSingle();
        if (data) staffRow = data as StaffProfileRow;
      }

      if (!staffRow) {
        const { data } = await supabase
          .from('restaurant_staff')
          .select('id, full_name, preferred_language')
          .eq('restaurant_id', restId)
          .eq('role', 'chef')
          .eq('is_active', true)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (data) staffRow = data as StaffProfileRow;
      }

      if (!staffRow) return;

      if (staffRow.full_name?.trim()) {
        setStaffNameMap((prev) => ({
          ...prev,
          [staffRow!.id]: staffRow!.full_name!.trim(),
        }));
      }

      const staffLang = normalizeAppLanguage(staffRow.preferred_language);
      try {
        localStorage.setItem(
          `${KITCHEN_STAFF_LANG_STORAGE_PREFIX}${staffRow.id}`,
          staffLang
        );
      } catch {
        // ignore
      }

      if (!staffLangSyncedRef.current) {
        staffLangSyncedRef.current = true;
        syncGoogleTranslateTarget(staffLang);
      }
    },
    []
  );

  const fetchPrinterLinksForItems = useCallback(
    async (
      supabase: SupabaseClient,
      itemIds: string[],
      activePrinterIds: Set<string>
    ): Promise<MenuItemPrinterLinkRow[]> => {
      if (itemIds.length === 0 || activePrinterIds.size === 0) return [];
      const uniqueIds = Array.from(new Set(itemIds.filter(Boolean)));
      const chunks = chunkArray(uniqueIds, 100);
      const collected: MenuItemPrinterLinkRow[] = [];

      for (const batch of chunks) {
        const { data, error } = await supabase
          .from('menu_item_printers')
          .select('menu_item_id, printer_id, copies')
          .in('menu_item_id', batch);
        if (!error && Array.isArray(data)) {
          for (const row of data as MenuItemPrinterLinkRow[]) {
            if (activePrinterIds.has(row.printer_id)) {
              collected.push({
                menu_item_id: row.menu_item_id,
                printer_id: row.printer_id,
                copies: Math.min(10, Math.max(1, Number(row.copies) || 1)),
              });
            }
          }
        }
      }

      return collected;
    },
    []
  );

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [orders, setOrders] = useState<KitchenOrderRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [statusFilter, setStatusFilter] = useState<KitchenStatus>('preparing');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [printNotice, setPrintNotice] = useState<{
    type: 'ok' | 'warn';
    text: string;
  } | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [printingOrderId, setPrintingOrderId] = useState<string | null>(null);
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
  const [autoAcceptSecondsLeft, setAutoAcceptSecondsLeft] =
    useState<number>(AUTO_ACCEPT_SECONDS);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const knownOrderIdsRef = useRef<Set<string>>(new Set());
  const initialFetchDoneRef = useRef<boolean>(false);
  const fetchingRef = useRef<boolean>(false);
  const autoAcceptedIdsRef = useRef<Set<string>>(new Set());
  const noticeTimerRef = useRef<number | null>(null);

  const showPrintNotice = useCallback((type: 'ok' | 'warn', text: string) => {
    setPrintNotice({ type, text });
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setPrintNotice((cur) => (cur?.text === text ? null : cur));
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const activeAlertOrder = alertQueue[0] ?? null;
  const activeEditWarning = editWarnings[0] ?? null;

  useEffect(() => {
    try {
      const saved = localStorage.getItem('theme');
      const resolved: 'dark' | 'light' =
        saved === 'light' || saved === 'dark' ? saved : 'dark';
      setTheme(resolved);
      document.documentElement.classList.toggle('dark', resolved === 'dark');
    } catch {
      // ignore
    }
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => {
      const next: 'dark' | 'light' = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('theme', next);
      } catch {
        // ignore
      }
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  };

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

  // Load restaurant info + active printers + menu catalog + menu_item_printers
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
          const resolvedId = String(info.id);
          setRestaurantId(resolvedId);
          setRestaurantInfo(info);
          setPageUnavailable(computeAvailability(info));

          const [printersRes, menuRes] = await Promise.all([
            supabase
              .from('restaurant_printers')
              .select('*')
              .eq('restaurant_id', resolvedId)
              .eq('is_active', true),
            supabase
              .from('menu_items')
              .select('id, translations, printer_targets')
              .eq('restaurant_id', resolvedId),
          ]);

          if (cancelled) return;

          const activePrinters = normalizeActivePrinters(printersRes.data);
          setPrinters(activePrinters);

          const menuRows = (menuRes.data ?? []) as MenuItemCatalogRow[];
          const map: Record<string, MenuItemCatalogRow> = {};
          for (const row of menuRows) map[row.id] = row;
          setCatalogMap(map);

          const activePrinterIds = new Set(activePrinters.map((p) => p.id));
          const links = await fetchPrinterLinksForItems(
            supabase,
            menuRows.map((r) => r.id),
            activePrinterIds
          );
          if (!cancelled) setPrinterLinks(links);

          await syncStaffPreferredLanguage(supabase, resolvedId);
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    routeParamId,
    computeAvailability,
    syncStaffPreferredLanguage,
    fetchPrinterLinksForItems,
  ]);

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
        const itemsChunks = chunkArray(orderIds, 100);
        const grouped: Record<string, OrderItemDbRow[]> = {};
        const discoveredItemIds: string[] = [];

        for (const batch of itemsChunks) {
          const { data: itemsData } = await supabase
            .from('order_items')
            .select('id, order_id, menu_item_id, item_name, quantity, notes')
            .in('order_id', batch);

          if (Array.isArray(itemsData)) {
            for (const item of itemsData as OrderItemDbRow[]) {
              if (!grouped[item.order_id]) grouped[item.order_id] = [];
              grouped[item.order_id].push(item);
              if (item.menu_item_id) discoveredItemIds.push(item.menu_item_id);
            }
          }
        }
        setOrderItemsByOrder(grouped);

        const missingItemIds = discoveredItemIds.filter(
          (id) => !printerLinks.some((lk) => lk.menu_item_id === id)
        );
        if (missingItemIds.length > 0 && printers.length > 0) {
          const activePrinterIds = new Set(printers.map((p) => p.id));
          const extraLinks = await fetchPrinterLinksForItems(
            supabase,
            missingItemIds,
            activePrinterIds
          );
          if (extraLinks.length > 0) {
            setPrinterLinks((prev) => {
              const seen = new Set(
                prev.map((x) => `${x.menu_item_id}:${x.printer_id}`)
              );
              const next = [...prev];
              for (const lk of extraLinks) {
                const k = `${lk.menu_item_id}:${lk.printer_id}`;
                if (!seen.has(k)) {
                  seen.add(k);
                  next.push(lk);
                }
              }
              return next;
            });
          }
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
            .select('id, full_name, preferred_language')
            .in('id', staffIds);
          if (Array.isArray(staffRows)) {
            setStaffNameMap((prev) => {
              const next = { ...prev };
              for (const s of staffRows as StaffProfileRow[]) {
                const fullName = s.full_name?.trim();
                if (fullName) next[s.id] = fullName;
              }
              return next;
            });
          }
        }

        if (!staffLangSyncedRef.current) {
          const firstStaffId = rows.find((r) => r.staff_id)?.staff_id ?? null;
          await syncStaffPreferredLanguage(supabase, restaurantId, firstStaffId);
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
  }, [
    restaurantId,
    pageUnavailable,
    detectEditItemWarnings,
    syncStaffPreferredLanguage,
    fetchPrinterLinksForItems,
    printerLinks,
    printers,
  ]);

  useEffect(() => {
    if (!restaurantId || pageUnavailable) return;
    void fetchOrders();
    const id = window.setInterval(() => {
      void fetchOrders();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [restaurantId, pageUnavailable, fetchOrders]);

  const handleAcceptOrder = useCallback(
    async (order: KitchenOrderRow) => {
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
    },
    [restaurantId, persistAcceptedOrders]
  );

  useEffect(() => {
    if (!activeAlertOrder || pageUnavailable) {
      setAutoAcceptSecondsLeft(AUTO_ACCEPT_SECONDS);
      return;
    }

    const orderId = activeAlertOrder.id;
    if (autoAcceptedIdsRef.current.has(orderId)) return;

    setAutoAcceptSecondsLeft(AUTO_ACCEPT_SECONDS);

    const interval = window.setInterval(() => {
      setAutoAcceptSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(interval);
          if (!autoAcceptedIdsRef.current.has(orderId)) {
            autoAcceptedIdsRef.current.add(orderId);
            void handleAcceptOrder(activeAlertOrder);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(interval);
  }, [activeAlertOrder, pageUnavailable, handleAcceptOrder]);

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
    if (orderType === 'delivery') return 'Delivery';
    if (orderType === 'takeaway') return 'Takeaway';
    return 'Dine In';
  };

  const getStaffFullName = (order: KitchenOrderRow): string => {
    if (!order.staff_id) return 'Unassigned';
    return staffNameMap[order.staff_id] || 'Unassigned';
  };

  const printTicketFallbackHtml = (
    order: KitchenOrderRow,
    items: OrderItemEntry[]
  ) => {
    if (typeof window === 'undefined') return;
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
                  <span class="tag">${it.ready ? 'READY' : 'PREPARING'}</span>
                </div>
                ${
                  it.modifiers.length
                    ? `<div class="sub">+ ${escapeHtml(it.modifiers.join(', '))}</div>`
                    : ''
                }
                ${
                  it.notes
                    ? `<div class="note">Note: ${escapeHtml(it.notes)}</div>`
                    : ''
                }
              </div>
            `
            )
            .join('')
        : '<div class="empty">No items listed</div>';

    printWin.document.open();
    printWin.document.write(`
      <!doctype html>
      <html>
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
            .note { font-size: 12px; font-weight: 700; margin-top: 4px; padding: 4px 6px; border-left: 3px solid #000; background: #f3f3f3; }
            .footer { margin-top: 14px; text-align: center; font-size: 11px; border-top: 1px dashed #000; padding-top: 8px; }
          </style>
        </head>
        <body>
          <div class="store">${escapeHtml(storeName)}</div>
          <div class="ticket-title">KITCHEN ORDER TICKET</div>
          <div class="order-num">
            <span>#${order.order_number}</span>
            <span>${escapeHtml(getOrderTypeLabel(order.order_type))}</span>
          </div>
          <div class="meta">
            <div><strong>Staff:</strong> ${escapeHtml(staffFullName)}</div>
            ${order.table_number ? `<div><strong>Table:</strong> ${escapeHtml(order.table_number)}</div>` : ''}
            <div><strong>Status:</strong> ${escapeHtml(order.status.toUpperCase())}</div>
          </div>
          ${itemsHtml}
          <div class="footer">Check with ${escapeHtml(staffFullName)}</div>
          <script>window.onload = function(){ setTimeout(function(){ window.print(); }, 180); };</script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  const handlePrintOrder = async (
    order: KitchenOrderRow,
    items: OrderItemEntry[]
  ) => {
    setPrintingOrderId(order.id);
    try {
      const supabase = getSupabaseClient();
      let effectiveLinks = printerLinks;
      let effectivePrinters: PrinterConfigPayload[] = printers;

      if (supabase && restaurantId) {
        const itemIds = items
          .map((it) => it.menuItemId)
          .filter((id): id is string => Boolean(id));

        const [freshPrintersRes, freshLinks] = await Promise.all([
          supabase
            .from('restaurant_printers')
            .select('*')
            .eq('restaurant_id', restaurantId)
            .eq('is_active', true),
          itemIds.length > 0
            ? supabase
                .from('menu_item_printers')
                .select('menu_item_id, printer_id, copies')
                .in('menu_item_id', Array.from(new Set(itemIds)))
            : Promise.resolve({ data: [] as MenuItemPrinterLinkRow[] }),
        ]);

        if (Array.isArray(freshPrintersRes.data)) {
          const normalized = normalizeActivePrinters(freshPrintersRes.data);
          setPrinters(normalized);
          effectivePrinters = normalized;
        }

        const activePrinterIds = new Set(effectivePrinters.map((p) => p.id));

        if (Array.isArray(freshLinks.data)) {
          effectiveLinks = (freshLinks.data as MenuItemPrinterLinkRow[])
            .filter((lk) => activePrinterIds.has(lk.printer_id))
            .map((lk) => ({
              menu_item_id: lk.menu_item_id,
              printer_id: lk.printer_id,
              copies: Math.min(10, Math.max(1, Number(lk.copies) || 1)),
            }));
          setPrinterLinks(effectiveLinks);
        }
      }

      const printItems: OrderItemForPrint[] = items.map((it) => ({
        menu_item_id: it.menuItemId ?? '',
        name: it.name,
        quantity: it.quantity,
        unit_price: 0,
        notes: it.notes,
        printer_targets: it.menuItemId
          ? catalogMap[it.menuItemId]?.printer_targets ?? []
          : [],
      }));

      const jobs = buildOrderPrintJobs({
        printers: effectivePrinters,
        links: effectiveLinks,
        orderItems: printItems,
      });

      if (jobs.length > 0) {
        const tableLabel = order.table_number
          ? `Table ${order.table_number}`
          : order.delivery_platform ||
            order.customer_name ||
            getOrderTypeLabel(order.order_type);

        const result = await dispatchOrderTickets({
          restaurantName: restaurantInfo?.name || restaurantId,
          orderNumber: String(order.order_number),
          tableLabel,
          jobs,
        });

        if (result.ok) {
          showPrintNotice(
            'ok',
            `#${order.order_number} · Sent to linked item printers`
          );
          return;
        }
      }

      printTicketFallbackHtml(order, items);
      showPrintNotice(
        'warn',
        `#${order.order_number} · Printer fallback used`
      );
    } finally {
      setPrintingOrderId(null);
    }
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
      itemReadyMap
    );
  }, [activeAlertOrder, orderItemsByOrder, catalogMap, itemReadyMap]);

  const handleBackToStaff = () => {
    const target = routeParamId
      ? `/staff/${encodeURIComponent(routeParamId)}`
      : '/staff';
    router.push(target);
  };

  return (
    <div
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:243 244 247; --fg:10 12 20; --muted:92 100 112; --line:0 0 0; }
        .dark { --bg:5 6 10; --panel:11 13 20; --panel-2:16 19 28; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
      `}</style>

      {/* TOP BAR */}
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.94)] backdrop-blur-xl">
        <div className="max-w-[1600px] mx-auto px-2.5 sm:px-5 min-h-14 py-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={handleBackToStaff}
              aria-label="Back to staff"
              className="w-8 h-8 rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" aria-hidden />
            </button>

            {restaurantInfo?.logo_url ? (
              <img
                src={restaurantInfo.logo_url}
                alt={restaurantInfo.name}
                className="w-8 h-8 rounded-lg object-cover border border-[rgb(var(--line)/0.12)] shrink-0 bg-[rgb(var(--panel-2))]"
              />
            ) : (
              <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-orange-600 to-amber-500 flex items-center justify-center shrink-0 text-[11px] font-black text-white notranslate">
                {(restaurantInfo?.name || 'K').slice(0, 2).toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-black truncate leading-tight notranslate">
                {restaurantInfo?.name || 'Kitchen'}
              </h1>
              <p className="text-[10px] text-[rgb(var(--muted))] font-semibold truncate">
                Kitchen Display
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void fetchOrders()}
              aria-label="Refresh orders"
              className="w-8 h-8 rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                aria-hidden
              />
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

      <main className="max-w-[1600px] mx-auto px-2.5 sm:px-5 py-3 sm:py-4 space-y-3">
        {pageUnavailable ? (
          <div className="bg-[rgb(var(--panel))] border border-amber-500/30 rounded-2xl p-6 sm:p-10 text-center space-y-3 max-w-lg mx-auto my-8">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 mx-auto flex items-center justify-center">
              <AlertCircle className="w-6 h-6 text-amber-400" aria-hidden />
            </div>
            <p className="text-sm font-black">
              Kitchen display is currently unavailable. Please try again later.
            </p>
          </div>
        ) : (
          <>
            {errorMsg && (
              <div
                role="alert"
                className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold bg-rose-500/10 border border-rose-500/25 text-rose-400"
              >
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                <span className="break-words min-w-0">{errorMsg}</span>
              </div>
            )}

            {printNotice && (
              <div
                className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold border ${
                  printNotice.type === 'ok'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                    : 'bg-amber-500/10 border-amber-500/25 text-amber-300'
                }`}
              >
                <Printer className="w-4 h-4 shrink-0" aria-hidden />
                <span className="break-words min-w-0">{printNotice.text}</span>
              </div>
            )}

            {/* STATUS FILTER BAR */}
            <div className="grid grid-cols-2 gap-2 w-full sm:max-w-md">
              {(
                [
                  { key: 'preparing', label: 'Preparing', count: counts.preparing },
                  { key: 'ready', label: 'Ready', count: counts.ready },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-3 py-2 rounded-xl border text-xs font-black flex items-center justify-between gap-1.5 cursor-pointer transition min-w-0 ${
                    statusFilter === tab.key
                      ? 'bg-indigo-600 border-indigo-500 text-white'
                      : 'bg-[rgb(var(--panel))] border-[rgb(var(--line)/0.1)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                  }`}
                >
                  <span className="truncate">{tab.label}</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-black/20 tabular-nums shrink-0 notranslate">
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>

            {/* ORDERS GRID */}
            {loading ? (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-8 sm:p-10 flex items-center justify-center gap-2.5 text-xs font-bold text-[rgb(var(--muted))]">
                <Loader2
                  className="w-4 h-4 animate-spin text-indigo-500"
                  aria-hidden
                />
                <span>Loading kitchen orders...</span>
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-8 sm:p-10 text-center space-y-1">
                <p className="text-sm font-black">No preparing or ready orders</p>
                <p className="text-xs text-[rgb(var(--muted))]">
                  Accepted orders in preparing or ready state appear here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-3">
                {filteredOrders.map((order) => {
                  const items = buildOrderItems(
                    order,
                    orderItemsByOrder[order.id],
                    catalogMap,
                    itemReadyMap
                  );
                  const readyCount = items.filter((item) => item.ready).length;
                  const isBusy = busyOrderId === order.id;
                  const isPrinting = printingOrderId === order.id;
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
                      className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl p-3 sm:p-3.5 flex flex-col justify-between gap-2.5 min-w-0"
                    >
                      <div className="space-y-2 min-w-0">
                        <div className="flex items-center justify-between gap-1.5 border-b border-[rgb(var(--line)/0.08)] pb-2">
                          <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                            <span className="text-sm sm:text-base font-black tabular-nums notranslate">
                              #{order.order_number}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded-md border text-[10px] font-black uppercase ${statusBadgeCls}`}
                            >
                              {order.status === 'ready' ? 'Ready' : 'Preparing'}
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-[rgb(var(--panel-2))] text-[10px] font-mono font-bold tabular-nums text-[rgb(var(--muted))] notranslate">
                              <Clock className="w-3 h-3" aria-hidden />
                              {formatElapsedTime(order.created_at, nowMs)}
                            </span>
                            <button
                              type="button"
                              disabled={isPrinting}
                              onClick={() => void handlePrintOrder(order, items)}
                              aria-label="Print order"
                              title="Print order"
                              className="w-7 h-7 rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 flex items-center justify-center cursor-pointer disabled:opacity-50"
                            >
                              {isPrinting ? (
                                <Loader2
                                  className="w-3.5 h-3.5 animate-spin"
                                  aria-hidden
                                />
                              ) : (
                                <Printer className="w-3.5 h-3.5" aria-hidden />
                              )}
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-bold text-[rgb(var(--muted))]">
                          <span className="inline-flex items-center gap-1 text-[rgb(var(--fg))]">
                            <TypeIcon className="w-3 h-3 shrink-0" aria-hidden />
                            {getOrderTypeLabel(order.order_type)}
                          </span>
                          {order.table_number && (
                            <span className="notranslate">
                              • Table {order.table_number}
                            </span>
                          )}
                          {order.delivery_platform && (
                            <span className="truncate">
                              • {order.delivery_platform}
                            </span>
                          )}
                          {order.guests_count && (
                            <span>• {order.guests_count} guests</span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] bg-[rgb(var(--panel-2))] rounded-lg px-2.5 py-1.5 min-w-0">
                          <span className="inline-flex items-center gap-1 font-bold text-indigo-300 truncate notranslate">
                            <User className="w-3 h-3 shrink-0" aria-hidden />
                            {staffFullName}
                          </span>
                          {order.customer_name && (
                            <span className="font-semibold text-[rgb(var(--muted))] truncate notranslate">
                              {order.customer_name}
                            </span>
                          )}
                        </div>

                        {order.notes && (
                          <div className="text-[11px] text-amber-300 font-semibold bg-amber-500/10 border border-amber-500/20 rounded-lg px-2.5 py-1 break-words">
                            Note: {order.notes}
                          </div>
                        )}

                        <div className="space-y-1.5">
                          {items.length === 0 ? (
                            <div className="text-[11px] text-[rgb(var(--muted))] py-2 text-center rounded-lg bg-[rgb(var(--panel-2))]">
                              No items listed
                            </div>
                          ) : (
                            items.map((item) => (
                              <div
                                key={item.id}
                                className={`rounded-xl border px-2.5 py-1.5 flex items-center justify-between gap-2 min-w-0 ${
                                  item.ready
                                    ? 'bg-emerald-500/10 border-emerald-500/30'
                                    : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.08)]'
                                }`}
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="text-xs font-black flex items-center gap-1.5 min-w-0">
                                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-mono text-[11px] tabular-nums shrink-0 notranslate">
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
                                  <span>Ready</span>
                                </button>
                              </div>
                            ))
                          )}
                        </div>
                      </div>

                      {order.status === 'ready' ? (
                        <button
                          type="button"
                          disabled
                          className="w-full py-2 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-black flex items-center justify-center gap-1.5 opacity-80 cursor-not-allowed"
                        >
                          <PackageCheck className="w-3.5 h-3.5" aria-hidden />
                          <span>Ready to Pick Up</span>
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
                            All Ready ({readyCount}/{items.length})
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
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-[rgb(var(--panel))] border-2 border-rose-500/60 rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-5 shadow-2xl space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400 shrink-0">
                  <AlertTriangle className="w-5 h-5" aria-hidden />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-black text-rose-300 truncate">
                    Warning: Order Item Edited
                  </h2>
                  <p className="text-[11px] text-[rgb(var(--muted))] font-bold truncate notranslate">
                    #{activeEditWarning.orderNumber}
                    {activeEditWarning.tableNumber
                      ? ` • Table ${activeEditWarning.tableNumber}`
                      : ''}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={dismissActiveWarning}
                aria-label="Close"
                className="w-8 h-8 rounded-lg bg-[rgb(var(--panel-2))] hover:bg-rose-500/20 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>

            <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3.5 py-3 text-xs font-bold text-rose-200 break-words">
              This item ({activeEditWarning.itemName}
              {activeEditWarning.tableNumber
                ? ` - Table ${activeEditWarning.tableNumber}`
                : ''}
              ) has been edited
              <span className="mx-1 uppercase text-[10px] px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 notranslate">
                {activeEditWarning.action}
              </span>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={dismissActiveWarning}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM READY POPUP */}
      {!pageUnavailable && confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.16)] rounded-2xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-5 shadow-2xl space-y-4">
            <div className="space-y-1.5">
              <h2 className="text-base font-black">Confirm Ready Status</h2>
              <p className="text-xs text-[rgb(var(--muted))] font-semibold break-words">
                {confirmAction.kind === 'single_item'
                  ? `Mark this item as Ready in the database? (${confirmAction.item.quantity}x ${confirmAction.item.name})`
                  : `Mark all items and this order as Ready in the database? (#${confirmAction.order.order_number})`}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-black cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedAction()}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* NEW ORDER ALERT MODAL (AUTO-ACCEPTS AFTER 5 SECONDS) */}
      {!pageUnavailable && activeAlertOrder && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-order-modal-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
        >
          <div className="bg-[rgb(var(--panel))] border-2 border-amber-500/60 rounded-2xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-5 shadow-2xl space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center text-amber-400 animate-pulse shrink-0">
                  <BellRing className="w-5 h-5" aria-hidden />
                </div>
                <div className="min-w-0">
                  <h2
                    id="new-order-modal-title"
                    className="text-sm sm:text-lg font-black text-amber-300 truncate notranslate"
                  >
                    New Order #{activeAlertOrder.order_number}
                  </h2>
                  <p className="text-[11px] text-[rgb(var(--muted))] font-bold truncate">
                    {getOrderTypeLabel(activeAlertOrder.order_type)}
                    {activeAlertOrder.table_number
                      ? ` • Table ${activeAlertOrder.table_number}`
                      : ''}
                    {activeAlertOrder.delivery_platform
                      ? ` • ${activeAlertOrder.delivery_platform}`
                      : ''}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0 notranslate">
                <span className="px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 text-[11px] font-black tabular-nums">
                  {autoAcceptSecondsLeft}s
                </span>
                {alertQueue.length > 1 && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 text-[11px] font-black tabular-nums">
                    +{alertQueue.length - 1} more
                  </span>
                )}
              </div>
            </div>

            <div className="rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-2.5 text-xs space-y-1">
              <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
                <span className="inline-flex items-center gap-1 text-indigo-300 truncate notranslate">
                  <User className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  Staff: {getStaffFullName(activeAlertOrder)}
                </span>
                {activeAlertOrder.customer_name && (
                  <span className="truncate notranslate">
                    Customer: {activeAlertOrder.customer_name}
                  </span>
                )}
              </div>
              {activeAlertOrder.customer_phone && (
                <div className="inline-flex items-center gap-1 text-[rgb(var(--muted))] notranslate">
                  <Phone className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span>{activeAlertOrder.customer_phone}</span>
                </div>
              )}
              {activeAlertOrder.notes && (
                <div className="text-amber-300 font-bold break-words">
                  Order Note: {activeAlertOrder.notes}
                </div>
              )}
            </div>

            {audioBlockedNotice && (
              <button
                type="button"
                onClick={() => void unlockAndReplaySound()}
                className="w-full py-2 px-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Volume2 className="w-4 h-4 shrink-0" aria-hidden />
                <span>Tap to enable notification sound</span>
              </button>
            )}

            <div className="rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-2.5 max-h-48 overflow-y-auto space-y-1.5">
              {activeAlertItems.map((item) => (
                <div
                  key={item.id}
                  className="text-xs font-bold border-b last:border-b-0 border-[rgb(var(--line)/0.08)] pb-1.5 last:pb-0"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 font-mono tabular-nums shrink-0 notranslate">
                      {item.quantity}x
                    </span>
                    <span className="truncate">{item.name}</span>
                  </div>
                  {item.notes && (
                    <div className="text-[11px] text-amber-400 mt-0.5 break-words">
                      Note: {item.notes}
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
              <span>
                Accept Order (Auto-accept in {autoAcceptSecondsLeft}s)
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}