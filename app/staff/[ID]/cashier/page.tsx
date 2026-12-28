'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  Search,
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Utensils,
  Package,
  Truck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  WifiOff,
  RefreshCw,
  Moon,
  Sun,
  X,
  UserCheck,
  Users,
  Tag,
  ArrowLeft,
  Sparkles,
  FolderOpen,
  ListOrdered,
  Lock,
  Eye,
  ArrowUpDown,
  CreditCard,
  Banknote,
  Wallet,
  Pencil,
  Printer,
  Power,
  Play,
  Receipt,
  ShieldAlert,
  Save,
  Percent,
  History,
  ChefHat,
} from 'lucide-react';
import {
  buildOrderPrintJobs,
  dispatchInvoicePrint,
  dispatchOrderTickets,
  dispatchReportPrint,
  resolveCashierPrinter,
  type BillAudience,
  type EndOfDayReportPayload,
  type InvoicePayload,
  type MenuItemPrinterLinkRow,
  type OrderItemForPrint,
  type PrinterConfigPayload,
} from '@/lib/print-client';

type OrderType = 'dine_in' | 'takeaway' | 'delivery';
type OrdersSortMode = 'updated_at' | 'table_number';
type PaymentMethod = 'cash' | 'card' | 'other';
type PaymentStatus = 'unpaid' | 'paid' | 'refunded';
type PosViewMode = 'active_orders' | 'all_orders' | 'categories' | 'items';

interface OrderEditLogEntry {
  action:
    | 'qty_changed'
    | 'item_removed'
    | 'payment_reset'
    | 'tips_cleared'
    | 'discount_changed'
    | 'status_changed';
  order_id: string;
  order_number: number;
  item_name?: string;
  from_qty?: number;
  to_qty?: number;
  details?: string;
  by_staff_id?: string | null;
  at: string;
}

interface SplitPaymentEntry {
  id: string;
  method: PaymentMethod;
  amount: number;
}

interface RestaurantRow {
  id: string;
  name: string;
  logo_url: string | null;
  currency_code: string;
  preferred_language: string;
  timezone: string;
  whatsapp_phone?: string | null;
  has_company_delivery: boolean;
  delivery_platform_name: string | null;
  accepts_whatsapp_orders: boolean;
  payment_types?: PaymentMethod[] | null;
  tips_collection_enabled?: boolean | null;
  edit_void_password?: string | null;
  tax_rate_percent?: number | null;
  trn_number?: string | null;
}

interface RestaurantPrinterRow extends Omit<PrinterConfigPayload, 'is_active'> {
  id: string;
  is_active: boolean;
  prints_bills?: boolean;
  bill_audience?: BillAudience;
}

interface ShiftRow {
  id: string;
  restaurant_id: string;
  opened_by_staff_id: string | null;
  closed_by_staff_id: string | null;
  timezone: string;
  business_date: string;
  opening_cash: number;
  closing_cash: number | null;
  expected_cash: number | null;
  cash_revenue: number;
  card_revenue: number;
  other_revenue: number;
  total_revenue: number;
  total_discounts: number;
  total_tips: number;
  orders_count: number;
  status: 'open' | 'closed';
  opened_at: string;
  closed_at: string | null;
}

interface MenuCategoryRow {
  id: string;
  restaurant_id: string;
  category_key: string;
  title_i18n: Record<string, string> | null;
  sort_order: number;
  is_active: boolean;
}

interface MenuItemTranslation {
  name?: string;
  badge?: string;
  description?: string;
}

interface MenuItemRow {
  id: string;
  restaurant_id: string;
  category_id: string | null;
  category_key: string;
  price: number;
  price_label: string | null;
  image_url: string | null;
  translations: Record<string, MenuItemTranslation> | null;
  is_available: boolean;
  sort_order: number;
  preparation_time_minutes: number;
  printer_targets?: string[] | null;
}

interface PromotionRow {
  id: string;
  restaurant_id: string;
  scope: 'full_menu' | 'selected_items';
  title: string;
  discount_percent: number;
  starts_at: string;
  ends_at: string | null;
  schedule_mode: 'full_day_full_week' | 'custom';
  active_days: string[];
  start_time: string | null;
  end_time: string | null;
  is_active: boolean;
}

interface PromotionItemRow {
  promotion_id: string;
  menu_item_id: string;
}

interface StaffOption {
  id: string;
  full_name: string;
  role: 'chef' | 'waiter' | 'cashier';
  username: string;
  password_plain: string;
  preferred_language?: string | null;
}

interface OrderRow {
  id: string;
  order_number: number;
  order_type: OrderType;
  table_number: string | null;
  guests_count?: number | null;
  delivery_platform?: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  status: string;
  payment_status: PaymentStatus;
  payment_method: string | null;
  subtotal: number;
  discount_amount: number;
  tax_amount?: number | null;
  tip_amount?: number | null;
  cash_received?: number | null;
  change_due?: number | null;
  total_amount: number;
  notes: string | null;
  edit_items?: OrderEditLogEntry[] | null;
  created_at: string;
  updated_at: string;
  closed_at?: string | null;
}

interface OrderItemRow {
  id: string;
  order_id: string;
  menu_item_id: string | null;
  item_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  notes: string | null;
}

interface CartItem {
  menuItem: MenuItemRow;
  name: string;
  quantity: number;
  notes: string;
  effectiveUnitPrice: number;
  discountPercent: number;
}

interface QueuedOrder {
  clientId: string;
  restaurant_id: string;
  staff_id: string | null;
  order_type: OrderType;
  table_number: string | null;
  guests_count: number | null;
  delivery_platform: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  items: {
    menu_item_id: string;
    item_name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
    notes: string | null;
    printer_targets?: string[] | null;
  }[];
  createdAt: string;
}

interface EditOrderModalState {
  order: OrderRow;
  items: OrderItemRow[];
  pendingLogs: OrderEditLogEntry[];
  paymentStatus: PaymentStatus;
  paymentMethod: string;
  tipAmount: string;
  discountAmount: string;
  cashReceived: string;
  changeDue: string;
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
    auth: { persistSession: true, autoRefreshToken: true },
  });
  g.__allinone_supabase__ = client;
  return client;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function isCashierBillPrinter(p: RestaurantPrinterRow): boolean {
  if (p.is_active === false) return false;
  if (p.section !== 'cashier') return false;
  if (p.prints_bills === false) return false;
  if (
    p.bill_audience &&
    p.bill_audience !== 'cashier' &&
    p.bill_audience !== 'both'
  ) {
    return false;
  }
  return true;
}

function resolveCashierBillPrinter(
  printers: RestaurantPrinterRow[]
): RestaurantPrinterRow | null {
  const strictMatches = printers.filter(isCashierBillPrinter);
  if (strictMatches.length > 0) {
    return (
      strictMatches.find((p) => p.is_default_for_section) || strictMatches[0]
    );
  }
  const cashierSectionMatches = printers.filter(
    (p) => p.is_active !== false && p.section === 'cashier'
  );
  if (cashierSectionMatches.length > 0) {
    return (
      cashierSectionMatches.find((p) => p.is_default_for_section) ||
      cashierSectionMatches[0]
    );
  }
  const fallback = resolveCashierPrinter(printers);
  if (!fallback || !fallback.id) return null;
  return {
    ...fallback,
    is_active: fallback.is_active ?? true,
  } as RestaurantPrinterRow;
}

function resolveItemName(item: MenuItemRow): string {
  const tr = item.translations || {};
  return (
    tr.en?.name?.trim() ||
    tr.fr?.name?.trim() ||
    tr.es?.name?.trim() ||
    tr.ar?.name?.trim() ||
    item.category_key ||
    'Item'
  );
}

function resolveCategoryTitle(cat: MenuCategoryRow): string {
  const tMap = cat.title_i18n || {};
  return (
    tMap.en?.trim() ||
    tMap.fr?.trim() ||
    tMap.es?.trim() ||
    tMap.ar?.trim() ||
    cat.category_key
  );
}

function isPromotionActiveNow(promo: PromotionRow, now: Date): boolean {
  if (!promo.is_active) return false;
  const todayStr = now.toISOString().slice(0, 10);
  if (promo.starts_at && todayStr < promo.starts_at) return false;
  if (promo.ends_at && todayStr > promo.ends_at) return false;

  if (promo.schedule_mode === 'custom') {
    const dayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const dayKey = dayKeys[now.getDay()];
    if (promo.active_days?.length && !promo.active_days.includes(dayKey)) {
      return false;
    }
    if (promo.start_time && promo.end_time) {
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const curTime = `${hh}:${mm}`;
      if (
        curTime < promo.start_time.slice(0, 5) ||
        curTime > promo.end_time.slice(0, 5)
      ) {
        return false;
      }
    }
  }
  return true;
}

function compareTableNumbers(a: string | null, b: string | null): number {
  const sa = (a || '').trim();
  const sb = (b || '').trim();
  if (!sa && !sb) return 0;
  if (!sa) return 1;
  if (!sb) return -1;
  return sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' });
}

function getBusinessDateInTimezone(timeZone: string): string {
  try {
    const fmt = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'Africa/Casablanca',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return fmt.format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

function printHtmlDocument(html: string) {
  if (typeof window === 'undefined') return;
  const printWin = window.open('', '_blank', 'width=900,height=700');
  if (!printWin) return;
  printWin.document.open();
  printWin.document.write(html);
  printWin.document.close();
  printWin.focus();
  window.setTimeout(() => {
    printWin.print();
  }, 300);
}

function paymentBadgeClass(status: PaymentStatus): string {
  if (status === 'paid') {
    return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
  }
  if (status === 'refunded') {
    return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
  }
  return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
}

export default function CashierPosPage() {
  const params = useParams<{ ID?: string; id?: string }>();
  const pathname = usePathname();
  const router = useRouter();

  const restaurantId = useMemo(() => {
    const raw = params?.ID ?? params?.id;
    if (typeof raw === 'string' && raw.trim()) {
      return decodeURIComponent(raw.trim());
    }
    const match = (pathname || '').match(/\/staff\/([^/]+)/i);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.ID, params?.id, pathname]);

  const activeStaffStorageKey = `pos_active_staff_${restaurantId}`;
  const queueStorageKey = `pos_offline_queue_${restaurantId}`;

  const [theme, setTheme] = useState<'dark' | 'morning'>('dark');
  const selectedStaffIdRef = useRef<string>('');
  const feedbackTimerRef = useRef<number | null>(null);
  const mountedRef = useRef<boolean>(true);

  const [viewMode, setViewMode] = useState<PosViewMode>('active_orders');
  const [ordersSortMode, setOrdersSortMode] =
    useState<OrdersSortMode>('updated_at');
  const [newOrderModalOpen, setNewOrderModalOpen] = useState(false);

  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const [printers, setPrinters] = useState<RestaurantPrinterRow[]>([]);
  const [printerLinks, setPrinterLinks] = useState<MenuItemPrinterLinkRow[]>([]);
  const [cashierList, setCashierList] = useState<StaffOption[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [unauthorizedRole, setUnauthorizedRole] = useState<boolean>(false);

  // Shift state
  const [currentShift, setCurrentShift] = useState<ShiftRow | null>(null);
  const [startDayModalOpen, setStartDayModalOpen] = useState(false);
  const [openingCashInput, setOpeningCashInput] = useState<string>('0');
  const [closeRestaurantModalOpen, setCloseRestaurantModalOpen] = useState(false);
  const [confirmCloseRestaurantOpen, setConfirmCloseRestaurantOpen] =
    useState(false);
  const [closingCashInput, setClosingCashInput] = useState<string>('');
  const [unpaidBlockOrders, setUnpaidBlockOrders] = useState<OrderRow[] | null>(
    null
  );

  // Kitchen sent & overpayment modals
  const [orderSentModalOpen, setOrderSentModalOpen] = useState(false);
  const [lastKotWarnings, setLastKotWarnings] = useState<string[]>([]);
  const [overpayTipModalOpen, setOverpayTipModalOpen] = useState(false);

  // Auth modals
  const [pendingStaffSwitch, setPendingStaffSwitch] =
    useState<StaffOption | null>(null);
  const [staffPasswordInput, setStaffPasswordInput] = useState('');
  const [staffAuthError, setStaffAuthError] = useState('');

  const [pendingEditOrder, setPendingEditOrder] = useState<OrderRow | null>(
    null
  );
  const [editPasswordInput, setEditPasswordInput] = useState('');
  const [editPasswordError, setEditPasswordError] = useState('');

  // Edit Order modal
  const [editOrderModal, setEditOrderModal] = useState<EditOrderModalState | null>(
    null
  );

  // Pay / Close Bill modal
  const [payOrderModal, setPayOrderModal] = useState<{
    order: OrderRow;
    items: OrderItemRow[];
  } | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [splitMode, setSplitMode] = useState<boolean>(false);
  const [splitPayments, setSplitPayments] = useState<SplitPaymentEntry[]>([]);
  const [hasTip, setHasTip] = useState<boolean>(false);
  const [tipInput, setTipInput] = useState<string>('0');
  const [cashReceivedInput, setCashReceivedInput] = useState<string>('');
  const [discountMode, setDiscountMode] = useState<
    'none' | 'whole_bill' | 'selected_items'
  >('none');
  const [discountPercentInput, setDiscountPercentInput] = useState<string>('0');
  const [selectedDiscountItemIds, setSelectedDiscountItemIds] = useState<
    string[]
  >([]);

  // Catalog & orders
  const [categories, setCategories] = useState<MenuCategoryRow[]>([]);
  const [selectedCategory, setSelectedCategory] =
    useState<MenuCategoryRow | null>(null);
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);
  const [promoItems, setPromoItems] = useState<PromotionItemRow[]>([]);
  const [activeOrders, setActiveOrders] = useState<OrderRow[]>([]);
  const [allOrders, setAllOrders] = useState<OrderRow[]>([]);
  const [detailOrder, setDetailOrder] = useState<{
    order: OrderRow;
    items: OrderItemRow[];
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // New order draft
  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableNumber, setTableNumber] = useState<string>('');
  const [guestsCount, setGuestsCount] = useState<number>(2);
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [deliveryPlatform, setDeliveryPlatform] = useState<string>('');

  // Item & cart
  const [itemModal, setItemModal] = useState<{
    item: MenuItemRow;
    quantity: number;
    note: string;
  } | null>(null);
  const [currentOrderModalOpen, setCurrentOrderModalOpen] = useState(false);
  const [cart, setCart] = useState<CartItem[]>([]);

  // System status
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [offlineQueue, setOfflineQueue] = useState<QueuedOrder[]>([]);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    if (!mountedRef.current) return;
    setFeedback({ type, text });
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      if (!mountedRef.current) return;
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    selectedStaffIdRef.current = selectedStaffId;
  }, [selectedStaffId]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dir = 'ltr';
    document.documentElement.lang = 'en';
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsOnline(navigator.onLine);
    const onUp = () => setIsOnline(true);
    const onDown = () => setIsOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
    };
  }, []);

  useEffect(() => {
    if (!restaurantId || typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(queueStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as QueuedOrder[];
        if (Array.isArray(parsed)) setOfflineQueue(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, [restaurantId, queueStorageKey]);

  const persistQueue = useCallback(
    (next: QueuedOrder[]) => {
      setOfflineQueue(next);
      try {
        localStorage.setItem(queueStorageKey, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
    },
    [queueStorageKey]
  );

  const loadData = useCallback(async () => {
    if (!restaurantId) return;
    const supabase: SupabaseClient | null = getSupabaseClient();
    if (!supabase) {
      if (mountedRef.current) setLoading(false);
      return;
    }

    if (mountedRef.current) setLoading(true);
    try {
      const [
        restRes,
        catRes,
        itemRes,
        staffRes,
        promoRes,
        ordersRes,
        shiftRes,
        printersRes,
      ] = await Promise.all([
        supabase
          .from('restaurants')
          .select(
            'id, name, logo_url, currency_code, preferred_language, timezone, whatsapp_phone, has_company_delivery, delivery_platform_name, accepts_whatsapp_orders, payment_types, tips_collection_enabled, edit_void_password, tax_rate_percent, trn_number'
          )
          .eq('id', restaurantId)
          .maybeSingle(),
        supabase
          .from('menu_categories')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('menu_items')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .eq('is_available', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('restaurant_staff')
          .select(
            'id, full_name, role, username, password_plain, preferred_language'
          )
          .eq('restaurant_id', restaurantId)
          .eq('is_active', true)
          .order('full_name', { ascending: true }),
        supabase
          .from('restaurant_promotions')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .eq('is_active', true),
        supabase
          .from('orders')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .order('updated_at', { ascending: false }),
        supabase
          .from('restaurant_shifts')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .eq('status', 'open')
          .order('opened_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('restaurant_printers')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .eq('is_active', true),
      ]);

      if (!mountedRef.current) return;

      const restData = (restRes.data as RestaurantRow | null) || null;
      if (restData) {
        setRestaurant(restData);
        setDeliveryPlatform(restData.delivery_platform_name?.trim() || '');
        const methods =
          Array.isArray(restData.payment_types) &&
          restData.payment_types.length > 0
            ? restData.payment_types
            : (['cash', 'card', 'other'] as PaymentMethod[]);
        setPaymentMethod(methods[0]);
      }

      const printerRows = (
        (printersRes.data ?? []) as Array<
          Partial<RestaurantPrinterRow> & { id?: unknown; section?: unknown }
        >
      )
        .filter(
          (p): p is Omit<RestaurantPrinterRow, 'is_active'> & { is_active?: boolean } =>
            typeof p.id === 'string' &&
            p.id.length > 0 &&
            typeof p.section === 'string' &&
            p.section.length > 0
        )
        .map((p) => ({
          ...p,
          is_active: p.is_active ?? true,
        }));
      setPrinters(printerRows);

      const loadedItems = ((itemRes.data ?? []) as MenuItemRow[]).filter(
        (it) => it.is_available === true
      );
      setCategories((catRes.data ?? []) as MenuCategoryRow[]);
      setItems(loadedItems);

      if (loadedItems.length > 0 && printerRows.length > 0) {
        const activePrinterIds = new Set(printerRows.map((p) => p.id));
        const itemIds = loadedItems.map((i) => i.id);
        const { data: linkRows } = await supabase
          .from('menu_item_printers')
          .select('menu_item_id, printer_id, copies')
          .in('menu_item_id', itemIds);
        if (!mountedRef.current) return;
        const validLinks = ((linkRows ?? []) as MenuItemPrinterLinkRow[]).filter(
          (lk) => activePrinterIds.has(lk.printer_id)
        );
        setPrinterLinks(validLinks);
      } else {
        setPrinterLinks([]);
      }

      const allStaff = (staffRes.data ?? []) as StaffOption[];
      const cashiersOnly = allStaff.filter((s) => s.role === 'cashier');
      setCashierList(cashiersOnly);
      setUnauthorizedRole(allStaff.length > 0 && cashiersOnly.length === 0);

      let persistedStaffId = '';
      if (typeof window !== 'undefined') {
        try {
          persistedStaffId = localStorage.getItem(activeStaffStorageKey) || '';
        } catch {
          persistedStaffId = '';
        }
      }

      const currentStaffId = selectedStaffIdRef.current || persistedStaffId;
      const activeCashier =
        cashiersOnly.find((s) => s.id === currentStaffId) || cashiersOnly[0];

      if (activeCashier) {
        setSelectedStaffId(activeCashier.id);
        selectedStaffIdRef.current = activeCashier.id;
        if (typeof window !== 'undefined') {
          try {
            localStorage.setItem(activeStaffStorageKey, activeCashier.id);
          } catch {
            // ignore
          }
        }
      }

      const promoRows = (promoRes.data ?? []) as PromotionRow[];
      setPromotions(promoRows);
      if (promoRows.length > 0) {
        const promoIds = promoRows.map((p) => p.id);
        const { data: piRows } = await supabase
          .from('restaurant_promotion_items')
          .select('promotion_id, menu_item_id')
          .in('promotion_id', promoIds);
        if (!mountedRef.current) return;
        setPromoItems((piRows ?? []) as PromotionItemRow[]);
      } else {
        setPromoItems([]);
      }

      const allOrderRows = (ordersRes.data ?? []) as OrderRow[];
      setAllOrders(allOrderRows);
      setActiveOrders(
        allOrderRows.filter(
          (o) => !['completed', 'cancelled'].includes(o.status)
        )
      );

      const openShift = (shiftRes.data as ShiftRow | null) || null;
      setCurrentShift(openShift);
      if (!openShift) setStartDayModalOpen(true);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'An error occurred'
      );
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [restaurantId, activeStaffStorageKey, notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const deliveryPlatformName = useMemo(
    () => restaurant?.delivery_platform_name?.trim() || '',
    [restaurant]
  );

  const taxRatePercent = useMemo(
    () =>
      Math.min(100, Math.max(0, Number(restaurant?.tax_rate_percent || 0))),
    [restaurant]
  );

  const trnNumber = useMemo(
    () => restaurant?.trn_number?.trim() || '',
    [restaurant]
  );

  const cashierBillPrinter = useMemo(
    () => resolveCashierBillPrinter(printers),
    [printers]
  );

  const availablePaymentTypes = useMemo<PaymentMethod[]>(() => {
    const raw = restaurant?.payment_types;
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.filter(
        (m): m is PaymentMethod => m === 'cash' || m === 'card' || m === 'other'
      );
    }
    return ['cash', 'card', 'other'];
  }, [restaurant]);

  const tipsEnabled = restaurant?.tips_collection_enabled !== false;

  const formatPaymentStatus = useCallback((status: PaymentStatus) => {
    if (status === 'paid') return 'Paid';
    if (status === 'refunded') return 'Refunded';
    return 'Unpaid';
  }, []);

  const formatPaymentMethod = useCallback((m: PaymentMethod) => {
    if (m === 'cash') return 'Cash';
    if (m === 'card') return 'Card';
    return 'Split / Other';
  }, []);

  const handleStaffSelectChange = (nextStaffId: string) => {
    if (nextStaffId === selectedStaffId) return;
    const target = cashierList.find((s) => s.id === nextStaffId);
    if (!target) return;
    setPendingStaffSwitch(target);
    setStaffPasswordInput('');
    setStaffAuthError('');
  };

  const confirmStaffSwitch = () => {
    if (!pendingStaffSwitch) return;
    if (staffPasswordInput !== pendingStaffSwitch.password_plain) {
      setStaffAuthError('Wrong password');
      return;
    }
    setSelectedStaffId(pendingStaffSwitch.id);
    selectedStaffIdRef.current = pendingStaffSwitch.id;
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(activeStaffStorageKey, pendingStaffSwitch.id);
      } catch {
        // ignore
      }
    }
    setPendingStaffSwitch(null);
    setStaffPasswordInput('');
    setStaffAuthError('');
  };

  const getItemDiscountPercent = useCallback(
    (menuItemId: string): number => {
      const now = new Date();
      const activePromos = promotions.filter((p) =>
        isPromotionActiveNow(p, now)
      );
      let best = 0;
      for (const p of activePromos) {
        if (p.scope === 'full_menu') {
          best = Math.max(best, Number(p.discount_percent) || 0);
        } else {
          const matched = promoItems.some(
            (pi) => pi.promotion_id === p.id && pi.menu_item_id === menuItemId
          );
          if (matched) best = Math.max(best, Number(p.discount_percent) || 0);
        }
      }
      return Math.min(100, Math.max(0, best));
    },
    [promotions, promoItems]
  );

  const fetchOrderItems = async (orderId: string): Promise<OrderItemRow[]> => {
    const supabase = getSupabaseClient();
    if (!supabase) return [];
    const { data } = await supabase
      .from('order_items')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: true });
    return (data ?? []) as OrderItemRow[];
  };

  const openNewOrderModal = () => {
    if (!currentShift) {
      setStartDayModalOpen(true);
      return;
    }
    setOrderType('dine_in');
    setTableNumber('');
    setGuestsCount(2);
    setCustomerName('');
    setCustomerPhone('');
    setDeliveryPlatform(deliveryPlatformName);
    setCart([]);
    setSelectedCategory(null);
    setSearchQuery('');
    setNewOrderModalOpen(true);
  };

  const handleStartOrder = () => {
    if (orderType === 'dine_in' && !tableNumber.trim()) {
      notify('error', 'Table number is required');
      return;
    }
    if (
      orderType === 'takeaway' &&
      (!customerName.trim() || !customerPhone.trim())
    ) {
      notify('error', 'Customer name and phone are required');
      return;
    }
    setNewOrderModalOpen(false);
    setSelectedCategory(null);
    setSearchQuery('');
    setViewMode('categories');
  };

  const requestEditOrder = (ord: OrderRow) => {
    setPendingEditOrder(ord);
    setEditPasswordInput('');
    setEditPasswordError('');
  };

  const confirmEditOrderPassword = async () => {
    if (!pendingEditOrder) return;
    const expectedPwd = (restaurant?.edit_void_password || '').trim();
    if (!expectedPwd || editPasswordInput !== expectedPwd) {
      setEditPasswordError('Wrong password');
      return;
    }
    const ord = pendingEditOrder;
    const orderItems = await fetchOrderItems(ord.id);
    setPendingEditOrder(null);
    setEditPasswordInput('');
    setEditPasswordError('');

    setEditOrderModal({
      order: ord,
      items: orderItems,
      pendingLogs: [],
      paymentStatus: ord.payment_status || 'unpaid',
      paymentMethod: ord.payment_method || availablePaymentTypes[0] || 'cash',
      tipAmount: String(Number(ord.tip_amount || 0)),
      discountAmount: String(Number(ord.discount_amount || 0)),
      cashReceived: ord.cash_received != null ? String(ord.cash_received) : '',
      changeDue: ord.change_due != null ? String(ord.change_due) : '',
    });
  };

  const handleRemoveEditItem = (itemId: string) => {
    setEditOrderModal((prev) => {
      if (!prev) return null;
      const target = prev.items.find((i) => i.id === itemId);
      if (!target) return prev;
      const logEntry: OrderEditLogEntry = {
        action: 'item_removed',
        order_id: prev.order.id,
        order_number: prev.order.order_number,
        item_name: target.item_name || 'Item',
        from_qty: target.quantity,
        to_qty: 0,
        by_staff_id: selectedStaffId || null,
        at: new Date().toISOString(),
      };
      return {
        ...prev,
        items: prev.items.map((i) =>
          i.id === itemId ? { ...i, quantity: 0, line_total: 0 } : i
        ),
        pendingLogs: [...prev.pendingLogs, logEntry],
      };
    });
  };

  const handleUpdateEditItemQty = (itemId: string, delta: number) => {
    setEditOrderModal((prev) => {
      if (!prev) return null;
      const target = prev.items.find((i) => i.id === itemId);
      if (!target) return prev;
      const nextQty = Math.max(0, target.quantity + delta);
      const logEntry: OrderEditLogEntry = {
        action: nextQty === 0 ? 'item_removed' : 'qty_changed',
        order_id: prev.order.id,
        order_number: prev.order.order_number,
        item_name: target.item_name,
        from_qty: target.quantity,
        to_qty: nextQty,
        by_staff_id: selectedStaffId || null,
        at: new Date().toISOString(),
      };
      return {
        ...prev,
        items: prev.items.map((i) =>
          i.id === itemId
            ? {
                ...i,
                quantity: nextQty,
                line_total: Number(
                  (Number(i.unit_price || 0) * nextQty).toFixed(2)
                ),
              }
            : i
        ),
        pendingLogs: [...prev.pendingLogs, logEntry],
      };
    });
  };

  const handleSaveEditOrder = async () => {
    if (!editOrderModal) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSubmitting(true);
    try {
      const { order, items: nextItems, pendingLogs } = editOrderModal;

      for (const it of nextItems) {
        if (it.quantity > 0) {
          const { error: itErr } = await supabase
            .from('order_items')
            .update({
              quantity: it.quantity,
              line_total: Number(
                (Number(it.unit_price || 0) * it.quantity).toFixed(2)
              ),
              notes: it.notes,
            })
            .eq('id', it.id);
          if (itErr) throw itErr;
        } else {
          const { error: voidErr } = await supabase
            .from('order_items')
            .update({
              line_total: 0,
              notes: `[VOIDED] ${it.notes || ''}`.trim(),
            })
            .eq('id', it.id);
          if (voidErr) throw voidErr;
        }
      }

      const subtotal = Number(
        nextItems
          .reduce((s, i) => s + Number(i.unit_price || 0) * i.quantity, 0)
          .toFixed(2)
      );
      const discountAmount = Math.max(
        0,
        Number(editOrderModal.discountAmount) || 0
      );
      const tipAmount = Math.max(0, Number(editOrderModal.tipAmount) || 0);
      const taxableAmount = Math.max(0, subtotal - discountAmount);
      const taxAmount = Number(
        ((taxableAmount * taxRatePercent) / 100).toFixed(2)
      );
      const totalAmount = Math.max(
        0,
        Number((taxableAmount + taxAmount).toFixed(2))
      );
      const cashReceived =
        editOrderModal.cashReceived.trim() === ''
          ? null
          : Math.max(0, Number(editOrderModal.cashReceived) || 0);
      const changeDue =
        editOrderModal.changeDue.trim() === ''
          ? null
          : Math.max(0, Number(editOrderModal.changeDue) || 0);

      const extraLogs: OrderEditLogEntry[] = [...pendingLogs];
      if (editOrderModal.paymentStatus !== order.payment_status) {
        extraLogs.push({
          action:
            editOrderModal.paymentStatus === 'unpaid'
              ? 'payment_reset'
              : 'status_changed',
          order_id: order.id,
          order_number: order.order_number,
          details: `${order.payment_status} -> ${editOrderModal.paymentStatus}`,
          by_staff_id: selectedStaffId || null,
          at: new Date().toISOString(),
        });
      }
      if (tipAmount === 0 && Number(order.tip_amount || 0) > 0) {
        extraLogs.push({
          action: 'tips_cleared',
          order_id: order.id,
          order_number: order.order_number,
          details: `-${Number(order.tip_amount || 0).toFixed(2)}`,
          by_staff_id: selectedStaffId || null,
          at: new Date().toISOString(),
        });
      }

      const existingLogs = Array.isArray(order.edit_items)
        ? order.edit_items
        : [];
      const mergedEditItems = [...existingLogs, ...extraLogs];

      const { error: ordErr } = await supabase
        .from('orders')
        .update({
          subtotal,
          discount_amount: discountAmount,
          tax_amount: taxAmount,
          tip_amount: tipAmount,
          total_amount: totalAmount,
          payment_status: editOrderModal.paymentStatus,
          payment_method:
            editOrderModal.paymentStatus === 'unpaid'
              ? null
              : editOrderModal.paymentMethod,
          cash_received:
            editOrderModal.paymentStatus === 'unpaid' ? null : cashReceived,
          change_due:
            editOrderModal.paymentStatus === 'unpaid' ? null : changeDue,
          edit_items: mergedEditItems,
          closed_at:
            editOrderModal.paymentStatus === 'paid'
              ? order.closed_at || new Date().toISOString()
              : null,
        })
        .eq('id', order.id);

      if (ordErr) throw ordErr;

      notify('success', 'Order updated');
      setEditOrderModal(null);
      await loadData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'An error occurred'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openOrderDetailsModal = async (ord: OrderRow) => {
    const orderItems = await fetchOrderItems(ord.id);
    setDetailOrder({ order: ord, items: orderItems });
  };

  const openPayModal = async (ord: OrderRow) => {
    const orderItems = await fetchOrderItems(ord.id);
    const defaultMethod = availablePaymentTypes[0] || 'cash';
    const subtotal = Number(
      orderItems.reduce((s, i) => s + Number(i.line_total || 0), 0) ||
        ord.subtotal ||
        ord.total_amount ||
        0
    );
    const taxAmt = Number(((subtotal * taxRatePercent) / 100).toFixed(2));
    const initialTotal = Number((subtotal + taxAmt).toFixed(2));

    setPayOrderModal({ order: ord, items: orderItems });
    setPaymentMethod(defaultMethod);
    setSplitMode(false);
    setSplitPayments([{ id: 'sp-1', method: 'cash', amount: initialTotal }]);
    setHasTip(false);
    setTipInput('0');
    setCashReceivedInput(initialTotal.toFixed(2));
    setDiscountMode('none');
    setDiscountPercentInput('0');
    setSelectedDiscountItemIds([]);
    setOverpayTipModalOpen(false);
  };

  const toggleDiscountItem = (itemId: string) => {
    setDiscountMode('selected_items');
    setSelectedDiscountItemIds((prev) =>
      prev.includes(itemId)
        ? prev.filter((id) => id !== itemId)
        : [...prev, itemId]
    );
  };

  const payCalculation = useMemo(() => {
    if (!payOrderModal) {
      return {
        subtotal: 0,
        discountPercent: 0,
        manualDiscount: 0,
        taxableAmount: 0,
        taxAmount: 0,
        finalBill: 0,
        tip: 0,
        grandTotal: 0,
        totalPaid: 0,
        remainingDue: 0,
        extraAmount: 0,
        cashReceived: 0,
        changeDue: 0,
        isEnoughPaid: false,
      };
    }

    const subtotal = Number(
      payOrderModal.items.reduce((s, i) => s + Number(i.line_total || 0), 0) ||
        payOrderModal.order.subtotal ||
        payOrderModal.order.total_amount ||
        0
    );

    const pct = Math.min(100, Math.max(0, Number(discountPercentInput) || 0));
    let manualDiscount = 0;

    if (discountMode === 'whole_bill') {
      manualDiscount = Number(((subtotal * pct) / 100).toFixed(2));
    } else if (discountMode === 'selected_items') {
      const selectedSum = payOrderModal.items
        .filter((i) => selectedDiscountItemIds.includes(i.id))
        .reduce((s, i) => s + Number(i.line_total || 0), 0);
      manualDiscount = Number(((selectedSum * pct) / 100).toFixed(2));
    }

    const taxableAmount = Math.max(
      0,
      Number((subtotal - manualDiscount).toFixed(2))
    );
    const taxAmount = Number(
      ((taxableAmount * taxRatePercent) / 100).toFixed(2)
    );
    const finalBill = Number((taxableAmount + taxAmount).toFixed(2));
    const tip = tipsEnabled && hasTip ? Math.max(0, Number(tipInput) || 0) : 0;
    const grandTotal = Number((finalBill + tip).toFixed(2));

    let totalPaid = 0;
    let cashReceived = 0;

    if (splitMode) {
      totalPaid = Number(
        splitPayments
          .reduce((s, p) => s + Math.max(0, Number(p.amount) || 0), 0)
          .toFixed(2)
      );
      cashReceived = Number(
        splitPayments
          .filter((p) => p.method === 'cash')
          .reduce((s, p) => s + Math.max(0, Number(p.amount) || 0), 0)
          .toFixed(2)
      );
    } else {
      const entered = Math.max(0, Number(cashReceivedInput) || 0);
      totalPaid = entered;
      cashReceived = paymentMethod === 'cash' ? entered : 0;
    }

    const remainingDue = Math.max(
      0,
      Number((grandTotal - totalPaid).toFixed(2))
    );
    const extraAmount = Math.max(0, Number((totalPaid - grandTotal).toFixed(2)));
    const changeDue =
      !splitMode && paymentMethod === 'cash'
        ? extraAmount
        : splitMode && cashReceived > 0 && totalPaid > grandTotal
          ? extraAmount
          : 0;

    const isEnoughPaid = totalPaid + 0.009 >= grandTotal;

    return {
      subtotal: Number(subtotal.toFixed(2)),
      discountPercent: pct,
      manualDiscount,
      taxableAmount,
      taxAmount,
      finalBill,
      tip,
      grandTotal,
      totalPaid,
      remainingDue,
      extraAmount,
      cashReceived,
      changeDue,
      isEnoughPaid,
    };
  }, [
    payOrderModal,
    discountMode,
    discountPercentInput,
    selectedDiscountItemIds,
    taxRatePercent,
    tipsEnabled,
    hasTip,
    tipInput,
    splitMode,
    splitPayments,
    cashReceivedInput,
    paymentMethod,
  ]);

  const addSplitPaymentRow = () => {
    const remaining = payCalculation.remainingDue;
    const nextMethod: PaymentMethod = splitPayments.some(
      (p) => p.method === 'cash'
    )
      ? 'card'
      : 'cash';
    setSplitPayments((prev) => [
      ...prev,
      {
        id: `sp-${Date.now()}-${prev.length + 1}`,
        method: nextMethod,
        amount: Number(remaining.toFixed(2)),
      },
    ]);
  };

  const printInvoiceFallbackHtml = (payload: InvoicePayload) => {
    const rows = payload.items
      .filter((i) => i.quantity > 0)
      .map(
        (i) => `
        <tr>
          <td>${escapeHtml(i.name)}${i.notes ? `<div class="note">${escapeHtml(i.notes)}</div>` : ''}</td>
          <td class="num">${i.quantity}</td>
          <td class="num">${Number(i.unit_price).toFixed(2)}</td>
          <td class="num">${Number(i.line_total).toFixed(2)}</td>
        </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Invoice #${escapeHtml(payload.orderNumber)} - ${escapeHtml(payload.restaurantName)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 14px; color: #0f172a; background: #fff; }
  .receipt { max-width: 340px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 12px; padding: 18px; }
  .header { text-align: center; border-bottom: 1px dashed #cbd5e1; padding-bottom: 12px; margin-bottom: 12px; }
  .header img { width: 64px; height: 64px; border-radius: 12px; object-fit: cover; margin-bottom: 8px; }
  .header h1 { margin: 0; font-size: 19px; font-weight: 800; }
  .header .trn { margin-top: 4px; font-size: 11px; font-weight: 700; color: #334155; }
  .header .dt { margin-top: 2px; font-size: 11px; color: #64748b; }
  .meta { font-size: 12px; margin-bottom: 12px; display: grid; gap: 3px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; margin-bottom: 12px; }
  th { text-align: left; border-bottom: 1px solid #cbd5e1; padding: 5px 0; font-size: 10px; text-transform: uppercase; color: #475569; }
  td { padding: 6px 0; border-bottom: 1px dashed #e2e8f0; vertical-align: top; }
  .note { font-size: 10px; color: #64748b; }
  .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .totals { border-top: 1px dashed #cbd5e1; padding-top: 10px; font-size: 12px; display: grid; gap: 4px; }
  .row { display: flex; justify-content: space-between; }
  .grand { font-size: 15px; font-weight: 800; border-top: 1.5px solid #0f172a; padding-top: 6px; margin-top: 4px; }
  .footer { text-align: center; margin-top: 14px; font-size: 11px; color: #64748b; border-top: 1px dashed #cbd5e1; padding-top: 10px; }
  @media print { body { padding: 0; } .receipt { border: none; max-width: 100%; } }
</style>
</head>
<body>
  <div class="receipt">
    <div class="header">
      ${payload.logoUrl ? `<img src="${escapeHtml(payload.logoUrl)}" alt="${escapeHtml(payload.restaurantName)}" />` : ''}
      <h1>${escapeHtml(payload.restaurantName)}</h1>
      ${payload.trnNumber ? `<div class="trn">TRN / VAT ID: ${escapeHtml(payload.trnNumber)}</div>` : ''}
      <div class="dt">${escapeHtml(payload.createdAt)}</div>
    </div>
    <div class="meta">
      <div><strong>Invoice / Order:</strong> #${escapeHtml(payload.orderNumber)}</div>
      <div><strong>Service:</strong> ${escapeHtml(payload.orderType || 'dine_in')}${payload.tableLabel ? ` · ${escapeHtml(payload.tableLabel)}` : ''}</div>
      ${payload.paymentMethod ? `<div><strong>Payment:</strong> ${escapeHtml(payload.paymentMethod)}</div>` : ''}
    </div>
    <table>
      <thead>
        <tr>
          <th>Item</th>
          <th class="num">Qty</th>
          <th class="num">Price</th>
          <th class="num">Total</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
    <div class="totals">
      <div class="row"><span>Subtotal</span><span class="num">${payload.subtotal.toFixed(2)} ${escapeHtml(payload.currencyCode)}</span></div>
      ${(payload.discount || 0) > 0 ? `<div class="row"><span>Discount</span><span class="num">-${(payload.discount || 0).toFixed(2)} ${escapeHtml(payload.currencyCode)}</span></div>` : ''}
      <div class="row"><span>Tax (${(payload.taxRatePercent || 0).toFixed(2)}%)</span><span class="num">+${(payload.tax || 0).toFixed(2)} ${escapeHtml(payload.currencyCode)}</span></div>
      ${(payload.tip || 0) > 0 ? `<div class="row"><span>Tips</span><span class="num">+${(payload.tip || 0).toFixed(2)} ${escapeHtml(payload.currencyCode)}</span></div>` : ''}
      <div class="row grand"><span>Total</span><span class="num">${payload.total.toFixed(2)} ${escapeHtml(payload.currencyCode)}</span></div>
      ${typeof payload.paidAmount === 'number' ? `<div class="row"><span>Paid</span><span class="num">${payload.paidAmount.toFixed(2)} ${escapeHtml(payload.currencyCode)}</span></div>` : ''}
      ${(payload.changeDue || 0) > 0 ? `<div class="row"><span>Change Due</span><span class="num">${(payload.changeDue || 0).toFixed(2)} ${escapeHtml(payload.currencyCode)}</span></div>` : ''}
    </div>
    <div class="footer">${escapeHtml(payload.footerNote || 'Thank you for visiting!')}</div>
  </div>
</body>
</html>`;
    printHtmlDocument(html);
  };

  const executeCloseBill = async (recordExtraAsTip: boolean) => {
    if (!payOrderModal || !restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSubmitting(true);
    setOverpayTipModalOpen(false);
    try {
      const ord = payOrderModal.order;
      const totalDiscount = Number(
        ((ord.discount_amount || 0) + payCalculation.manualDiscount).toFixed(2)
      );
      const finalTip = recordExtraAsTip
        ? Number((payCalculation.tip + payCalculation.extraAmount).toFixed(2))
        : payCalculation.tip;
      const finalChangeDue = recordExtraAsTip ? 0 : payCalculation.changeDue;
      const grandTotal = Number((payCalculation.finalBill + finalTip).toFixed(2));

      const methodSummary = splitMode
        ? `split:${splitPayments
            .filter((p) => Number(p.amount) > 0)
            .map((p) => `${p.method}=${Number(p.amount).toFixed(2)}`)
            .join('+')}`
        : paymentMethod;

      const { error } = await supabase
        .from('orders')
        .update({
          status: 'completed',
          payment_status: 'paid',
          payment_method: methodSummary,
          subtotal: payCalculation.subtotal,
          discount_amount: totalDiscount,
          tax_amount: payCalculation.taxAmount,
          tip_amount: finalTip,
          cash_received:
            payCalculation.cashReceived > 0 ? payCalculation.cashReceived : null,
          change_due: finalChangeDue > 0 ? finalChangeDue : null,
          total_amount: grandTotal,
          closed_at: new Date().toISOString(),
        })
        .eq('id', ord.id);

      if (error) throw error;

      const invoicePayload: InvoicePayload = {
        restaurantName: restaurant?.name || 'Restaurant',
        logoUrl: restaurant?.logo_url || null,
        trnNumber: trnNumber || null,
        currencyCode: restaurant?.currency_code || 'USD',
        orderNumber: String(ord.order_number),
        orderType: ord.order_type,
        tableLabel: ord.table_number
          ? `Table ${ord.table_number}`
          : ord.customer_name || null,
        createdAt: new Date().toLocaleString('en-US', {
          year: 'numeric',
          month: 'short',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
        items: payOrderModal.items
          .filter((i) => i.quantity > 0)
          .map((i) => ({
            name: i.item_name,
            quantity: i.quantity,
            unit_price: Number(i.unit_price),
            line_total: Number(i.line_total),
            notes: i.notes,
          })),
        subtotal: payCalculation.subtotal,
        discount: totalDiscount,
        taxRatePercent,
        tax: payCalculation.taxAmount,
        tip: finalTip,
        total: grandTotal,
        paidAmount: payCalculation.totalPaid,
        changeDue: finalChangeDue,
        paymentMethod: methodSummary,
        footerNote: 'Thank you for visiting!',
      };

      if (cashierBillPrinter) {
        const res = await dispatchInvoicePrint({
          printer: cashierBillPrinter,
          invoice: invoicePayload,
          copies: 1,
        });
        if (!res.ok) {
          printInvoiceFallbackHtml(invoicePayload);
          notify(
            'error',
            `Bill closed · Cashier printer fallback: ${res.error || 'Agent error'}`
          );
        } else {
          notify(
            'success',
            `Bill closed & printed on ${cashierBillPrinter.name}`
          );
        }
      } else {
        printInvoiceFallbackHtml(invoicePayload);
        notify('success', 'Bill closed');
      }

      setPayOrderModal(null);
      await loadData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'An error occurred'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseBillClick = () => {
    if (!payOrderModal) return;
    if (!payCalculation.isEnoughPaid) {
      notify('error', 'Paid amount is less than the bill total');
      return;
    }
    if (payCalculation.extraAmount > 0.009) {
      setOverpayTipModalOpen(true);
      return;
    }
    void executeCloseBill(false);
  };

  const handleStartDay = async () => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSubmitting(true);
    try {
      const tz = restaurant?.timezone || 'Africa/Casablanca';
      const openingCash = Math.max(0, Number(openingCashInput) || 0);
      const { data, error } = await supabase
        .from('restaurant_shifts')
        .insert({
          restaurant_id: restaurantId,
          opened_by_staff_id: selectedStaffId || null,
          timezone: tz,
          business_date: getBusinessDateInTimezone(tz),
          opening_cash: openingCash,
          status: 'open',
        })
        .select('*')
        .single();

      if (error) throw error;
      setCurrentShift(data as ShiftRow);
      setStartDayModalOpen(false);
      notify('success', 'Day started');
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'An error occurred'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const shiftSummary = useMemo(() => {
    const shiftStartMs = currentShift?.opened_at
      ? new Date(currentShift.opened_at).getTime()
      : 0;
    const shiftOrders = allOrders.filter((o) => {
      const tMs = new Date(
        o.closed_at || o.updated_at || o.created_at
      ).getTime();
      return tMs >= shiftStartMs;
    });
    const paidOrders = shiftOrders.filter((o) => o.payment_status === 'paid');

    let cashRevenue = 0;
    let cardRevenue = 0;
    let otherRevenue = 0;
    let totalDiscounts = 0;
    let totalTips = 0;
    let totalTax = 0;
    let subtotalSum = 0;

    for (const o of paidOrders) {
      const amt = Number(o.total_amount || 0);
      const pm = String(o.payment_method || '');
      if (pm.startsWith('split:')) {
        const parts = pm.replace('split:', '').split('+');
        for (const part of parts) {
          const [m, valStr] = part.split('=');
          const val = Number(valStr || 0);
          if (m === 'cash') cashRevenue += val;
          else if (m === 'card') cardRevenue += val;
          else otherRevenue += val;
        }
      } else if (pm === 'cash') {
        cashRevenue += amt;
      } else if (pm === 'card') {
        cardRevenue += amt;
      } else {
        otherRevenue += amt;
      }
      totalDiscounts += Number(o.discount_amount || 0);
      totalTips += Number(o.tip_amount || 0);
      totalTax += Number(o.tax_amount || 0);
      subtotalSum += Number(o.subtotal || 0);
    }

    const editLogs: OrderEditLogEntry[] = [];
    for (const o of shiftOrders) {
      if (Array.isArray(o.edit_items)) {
        for (const entry of o.edit_items) editLogs.push(entry);
      }
      if (o.status === 'cancelled' || o.payment_status === 'refunded') {
        editLogs.push({
          action: 'status_changed',
          order_id: o.id,
          order_number: o.order_number,
          details: `${o.status} / ${o.payment_status}`,
          at: o.updated_at || o.created_at,
        });
      }
    }

    const totalRevenue = Number(
      (cashRevenue + cardRevenue + otherRevenue).toFixed(2)
    );
    const openingCash = Number(currentShift?.opening_cash || 0);
    const expectedCash = Number(
      (openingCash + cashRevenue + totalTips).toFixed(2)
    );

    return {
      paidOrders,
      editLogs,
      subtotalSum: Number(subtotalSum.toFixed(2)),
      totalTax: Number(totalTax.toFixed(2)),
      cashRevenue: Number(cashRevenue.toFixed(2)),
      cardRevenue: Number(cardRevenue.toFixed(2)),
      otherRevenue: Number(otherRevenue.toFixed(2)),
      totalRevenue,
      totalDiscounts: Number(totalDiscounts.toFixed(2)),
      totalTips: Number(totalTips.toFixed(2)),
      openingCash,
      expectedCash,
    };
  }, [allOrders, currentShift]);

  const handleCloseRestaurantClick = () => {
    const unpaidOrders = allOrders.filter(
      (o) => o.payment_status === 'unpaid' && o.status !== 'cancelled'
    );
    if (unpaidOrders.length > 0) {
      setUnpaidBlockOrders(unpaidOrders);
      return;
    }
    setClosingCashInput(String(shiftSummary.expectedCash));
    setCloseRestaurantModalOpen(true);
  };

  // Print Executive End-of-Day Report (Cashier printer exclusively, fallback to HTML)
  const printExecutiveReport = async () => {
    const closingCash = Number(closingCashInput || shiftSummary.expectedCash);
    const variance = Number((closingCash - shiftSummary.expectedCash).toFixed(2));
    const tz = restaurant?.timezone || 'Africa/Casablanca';
    const bizDate = getBusinessDateInTimezone(tz);
    const currencyCode = restaurant?.currency_code || 'USD';
    const rName = restaurant?.name || 'Restaurant';

    const reportPayload: EndOfDayReportPayload = {
      restaurantName: rName,
      logoUrl: restaurant?.logo_url || null,
      trnNumber: trnNumber || null,
      currencyCode,
      timezone: tz,
      businessDate: bizDate,
      printedAt: new Date().toISOString(),
      ordersCount: shiftSummary.paidOrders.length,
      subtotal: shiftSummary.subtotalSum,
      totalDiscounts: shiftSummary.totalDiscounts,
      totalTax: shiftSummary.totalTax,
      totalTips: shiftSummary.totalTips,
      totalRevenue: shiftSummary.totalRevenue,
      cashRevenue: shiftSummary.cashRevenue,
      cardRevenue: shiftSummary.cardRevenue,
      otherRevenue: shiftSummary.otherRevenue,
      openingCash: shiftSummary.openingCash,
      expectedCash: shiftSummary.expectedCash,
      closingCash,
      variance,
      editLogsCount: shiftSummary.editLogs.length,
    };

    if (cashierBillPrinter) {
      const res = await dispatchReportPrint({
        printer: cashierBillPrinter,
        report: reportPayload,
        copies: 1,
      });
      if (res.ok) {
        notify('success', `EOD report sent to ${cashierBillPrinter.name}`);
        return;
      }
      notify(
        'error',
        `Cashier printer fallback: ${res.error || 'Agent unreachable'}`
      );
    }

    const ordersRows = shiftSummary.paidOrders
      .map(
        (o) =>
          `<tr>
            <td>#${o.order_number}</td>
            <td>${escapeHtml(o.order_type)}</td>
            <td>${escapeHtml(o.table_number || o.customer_name || o.delivery_platform || '-')}</td>
            <td>${escapeHtml(o.payment_method || '-')}</td>
            <td class="num">${Number(o.discount_amount || 0).toFixed(2)}</td>
            <td class="num">${Number(o.tax_amount || 0).toFixed(2)}</td>
            <td class="num">${Number(o.tip_amount || 0).toFixed(2)}</td>
            <td class="num bold">${Number(o.total_amount || 0).toFixed(2)} ${escapeHtml(currencyCode)}</td>
          </tr>`
      )
      .join('');

    const editsRows = shiftSummary.editLogs
      .map(
        (e) =>
          `<tr>
            <td>#${e.order_number}</td>
            <td>${escapeHtml(e.action)}</td>
            <td>${escapeHtml(e.item_name ? `${e.item_name} (${e.from_qty ?? ''} -> ${e.to_qty ?? ''})` : e.details || '-')}</td>
            <td>${escapeHtml(new Date(e.at).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }))}</td>
          </tr>`
      )
      .join('');

    const html = `<!doctype html>
<html dir="ltr" lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(rName)} — EOD Report (${escapeHtml(bizDate)})</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; margin: 0; padding: 28px; background: #fff; color: #0f172a; }
  .sheet { max-width: 920px; margin: 0 auto; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden; }
  .head { background: #0f172a; color: #fff; padding: 24px 28px; display: flex; justify-content: space-between; align-items: center; gap: 16px; }
  .brand { display: flex; align-items: center; gap: 14px; }
  .brand img { width: 52px; height: 52px; border-radius: 12px; object-fit: cover; border: 1px solid rgba(255,255,255,.2); }
  .brand h1 { margin: 0; font-size: 20px; letter-spacing: .2px; }
  .brand p { margin: 2px 0 0; font-size: 12px; color: #94a3b8; }
  .meta { text-align: right; font-size: 12px; color: #cbd5e1; }
  .body { padding: 24px 28px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; background: #f8fafc; }
  .kpi .lbl { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; }
  .kpi .val { font-size: 18px; font-weight: 800; margin-top: 4px; font-variant-numeric: tabular-nums; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 22px; }
  .box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px 16px; }
  .box h3 { margin: 0 0 10px; font-size: 12px; text-transform: uppercase; color: #475569; letter-spacing: .4px; }
  .row { display: flex; justify-content: space-between; padding: 5px 0; border-bottom: 1px dashed #e2e8f0; font-size: 13px; }
  .row:last-child { border-bottom: none; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .bold { font-weight: 700; }
  h2 { font-size: 13px; text-transform: uppercase; color: #334155; margin: 20px 0 8px; letter-spacing: .4px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th { text-align: left; padding: 8px 10px; background: #f1f5f9; color: #334155; border-bottom: 1px solid #cbd5e1; }
  td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; }
  .foot { padding: 14px 28px; background: #f8fafc; border-top: 1px solid #e2e8f0; font-size: 11px; color: #64748b; display: flex; justify-content: space-between; }
  @media print { body { padding: 0; } .sheet { border: none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="head">
      <div class="brand">
        ${restaurant?.logo_url ? `<img src="${escapeHtml(restaurant.logo_url)}" alt="${escapeHtml(rName)}" />` : ''}
        <div>
          <h1>${escapeHtml(rName)}</h1>
          <p>Executive End-of-Day Financial & Audit Report${trnNumber ? ` · TRN: ${escapeHtml(trnNumber)}` : ''}</p>
        </div>
      </div>
      <div class="meta">
        <div class="bold">${escapeHtml(bizDate)}</div>
        <div>Timezone: ${escapeHtml(tz)}</div>
        <div>Currency: ${escapeHtml(currencyCode)}</div>
      </div>
    </div>
    <div class="body">
      <div class="kpis">
        <div class="kpi"><div class="lbl">Gross Revenue</div><div class="val">${shiftSummary.totalRevenue.toFixed(2)} ${escapeHtml(currencyCode)}</div></div>
        <div class="kpi"><div class="lbl">Tax Collected</div><div class="val">${shiftSummary.totalTax.toFixed(2)} ${escapeHtml(currencyCode)}</div></div>
        <div class="kpi"><div class="lbl">Discounts</div><div class="val">${shiftSummary.totalDiscounts.toFixed(2)} ${escapeHtml(currencyCode)}</div></div>
        <div class="kpi"><div class="lbl">Tips</div><div class="val">${shiftSummary.totalTips.toFixed(2)} ${escapeHtml(currencyCode)}</div></div>
      </div>
      <div class="grid2">
        <div class="box">
          <h3>Payment Breakdown</h3>
          <div class="row"><span>Cash</span><span class="bold num">${shiftSummary.cashRevenue.toFixed(2)} ${escapeHtml(currencyCode)}</span></div>
          <div class="row"><span>Card</span><span class="bold num">${shiftSummary.cardRevenue.toFixed(2)} ${escapeHtml(currencyCode)}</span></div>
          <div class="row"><span>Split / Other</span><span class="bold num">${shiftSummary.otherRevenue.toFixed(2)} ${escapeHtml(currencyCode)}</span></div>
        </div>
        <div class="box">
          <h3>Drawer Reconciliation</h3>
          <div class="row"><span>Opening Drawer</span><span class="bold num">${shiftSummary.openingCash.toFixed(2)} ${escapeHtml(currencyCode)}</span></div>
          <div class="row"><span>Expected Drawer</span><span class="bold num">${shiftSummary.expectedCash.toFixed(2)} ${escapeHtml(currencyCode)}</span></div>
          <div class="row"><span>Closing Count</span><span class="bold num">${closingCash.toFixed(2)} ${escapeHtml(currencyCode)}</span></div>
          <div class="row"><span>Variance</span><span class="bold num">${variance >= 0 ? '+' : ''}${variance.toFixed(2)} ${escapeHtml(currencyCode)}</span></div>
        </div>
      </div>
      <h2>Settled Orders (${shiftSummary.paidOrders.length})</h2>
      <table>
        <thead><tr><th>#</th><th>Type</th><th>Reference</th><th>Method</th><th class="num">Discount</th><th class="num">Tax</th><th class="num">Tip</th><th class="num">Total</th></tr></thead>
        <tbody>${ordersRows || '<tr><td colspan="8">No settled orders</td></tr>'}</tbody>
      </table>
      <h2>Edit & Void Audit Trail (${shiftSummary.editLogs.length})</h2>
      <table>
        <thead><tr><th>#</th><th>Action</th><th>Details</th><th>Time</th></tr></thead>
        <tbody>${editsRows || '<tr><td colspan="4">No edits recorded</td></tr>'}</tbody>
      </table>
    </div>
    <div class="foot">
      <span>${escapeHtml(rName)} — Confidential Management Copy</span>
      <span>Generated ${escapeHtml(new Date().toLocaleString('en-US'))}</span>
    </div>
  </div>
</body>
</html>`;

    printHtmlDocument(html);
  };

  const handleConfirmCloseRestaurant = async () => {
    if (!currentShift || !restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSubmitting(true);
    try {
      const closingCash = Number(closingCashInput || shiftSummary.expectedCash);
      const { error } = await supabase
        .from('restaurant_shifts')
        .update({
          status: 'closed',
          closed_by_staff_id: selectedStaffId || null,
          closing_cash: closingCash,
          expected_cash: shiftSummary.expectedCash,
          cash_revenue: shiftSummary.cashRevenue,
          card_revenue: shiftSummary.cardRevenue,
          other_revenue: shiftSummary.otherRevenue,
          total_revenue: shiftSummary.totalRevenue,
          total_discounts: shiftSummary.totalDiscounts,
          total_tips: shiftSummary.totalTips,
          orders_count: shiftSummary.paidOrders.length,
          closed_at: new Date().toISOString(),
        })
        .eq('id', currentShift.id);

      if (error) throw error;

      setConfirmCloseRestaurantOpen(false);
      setCloseRestaurantModalOpen(false);
      setCurrentShift(null);
      setOpeningCashInput(String(closingCash));
      setStartDayModalOpen(true);
      notify('success', 'Day closed successfully');
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'An error occurred'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (!item.is_available) return false;
      if (q) {
        const name = resolveItemName(item).toLowerCase();
        const desc = (
          item.translations?.en?.description || ''
        ).toLowerCase();
        return name.includes(q) || desc.includes(q);
      }
      if (!selectedCategory) return false;
      return (
        item.category_id === selectedCategory.id ||
        item.category_key === selectedCategory.category_key
      );
    });
  }, [items, selectedCategory, searchQuery]);

  const handleOpenItemModal = (menuItem: MenuItemRow) => {
    setItemModal({ item: menuItem, quantity: 1, note: '' });
  };

  const handleConfirmItemModal = () => {
    if (!itemModal) return;
    const { item, quantity, note } = itemModal;
    const cleanNote = note.trim();
    const name = resolveItemName(item);
    const discountPercent = getItemDiscountPercent(item.id);
    const basePrice = Number(item.price || 0);
    const effectiveUnitPrice = Number(
      (basePrice * (1 - discountPercent / 100)).toFixed(2)
    );

    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.menuItem.id === item.id && c.notes.trim() === cleanNote
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + quantity };
        return copy;
      }
      return [
        ...prev,
        {
          menuItem: item,
          name,
          quantity,
          notes: cleanNote,
          effectiveUnitPrice,
          discountPercent,
        },
      ];
    });
    setItemModal(null);
  };

  const updateCartQty = (index: number, delta: number) => {
    setCart((prev) => {
      const next = [...prev];
      const target = next[index];
      if (!target) return prev;
      const q = target.quantity + delta;
      if (q <= 0) next.splice(index, 1);
      else next[index] = { ...target, quantity: q };
      return next;
    });
  };

  const updateCartNote = (index: number, notes: string) => {
    setCart((prev) => {
      const next = [...prev];
      if (!next[index]) return prev;
      next[index] = { ...next[index], notes };
      return next;
    });
  };

  const totalCount = useMemo(
    () => cart.reduce((s, c) => s + c.quantity, 0),
    [cart]
  );

  const sendQueuedOrder = async (
    supabase: SupabaseClient,
    qOrder: QueuedOrder
  ): Promise<number | null> => {
    const { data: created, error: ordErr } = await supabase
      .from('orders')
      .insert({
        restaurant_id: qOrder.restaurant_id,
        staff_id: qOrder.staff_id,
        order_type: qOrder.order_type,
        table_number: qOrder.table_number,
        guests_count: qOrder.guests_count,
        delivery_platform: qOrder.delivery_platform,
        customer_name: qOrder.customer_name,
        customer_phone: qOrder.customer_phone,
        status: 'pending',
        payment_status: 'unpaid',
        subtotal: qOrder.subtotal,
        discount_amount: qOrder.discount_amount,
        tax_amount: qOrder.tax_amount,
        total_amount: qOrder.total_amount,
        edit_items: [],
        source: 'pos',
      })
      .select('id, order_number')
      .single();

    if (ordErr || !created) throw ordErr || new Error('Failed creating order');

    if (qOrder.items.length > 0) {
      const { error: itemsErr } = await supabase.from('order_items').insert(
        qOrder.items.map((it) => ({
          order_id: created.id,
          restaurant_id: qOrder.restaurant_id,
          menu_item_id: it.menu_item_id,
          item_name: it.item_name,
          unit_price: it.unit_price,
          quantity: it.quantity,
          line_total: it.line_total,
          notes: it.notes,
        }))
      );
      if (itemsErr) throw itemsErr;
    }

    return (created as { order_number?: number }).order_number ?? null;
  };

  const dispatchOrderToLinkedPrinters = useCallback(
    async (params: {
      qOrder: QueuedOrder;
      orderNumberLabel: string;
    }): Promise<{ ok: boolean; errors: string[] }> => {
      const { qOrder, orderNumberLabel } = params;
      const printItems: OrderItemForPrint[] = qOrder.items.map((it) => ({
        menu_item_id: it.menu_item_id,
        name: it.item_name,
        quantity: it.quantity,
        unit_price: it.unit_price,
        notes: it.notes,
        printer_targets: it.printer_targets ?? ['kitchen'],
      }));

      const kotJobs = buildOrderPrintJobs({
        printers,
        links: printerLinks,
        orderItems: printItems,
      });

      if (kotJobs.length === 0) {
        return { ok: true, errors: [] };
      }

      const tableLabel =
        qOrder.order_type === 'dine_in'
          ? `Table ${qOrder.table_number || '-'}`
          : qOrder.order_type === 'delivery'
            ? qOrder.delivery_platform || 'Delivery'
            : qOrder.customer_name || 'Takeaway';

      return dispatchOrderTickets({
        restaurantName: restaurant?.name || 'Restaurant',
        orderNumber: orderNumberLabel,
        tableLabel,
        jobs: kotJobs,
      });
    },
    [printers, printerLinks, restaurant?.name]
  );

  const syncOfflineQueue = useCallback(async () => {
    if (offlineQueue.length === 0) return;
    const supabase = getSupabaseClient();
    if (!supabase || !navigator.onLine) return;

    const remaining: QueuedOrder[] = [];
    let synced = 0;

    for (const qOrder of offlineQueue) {
      try {
        const orderNum = await sendQueuedOrder(supabase, qOrder);
        await dispatchOrderToLinkedPrinters({
          qOrder,
          orderNumberLabel: orderNum != null ? String(orderNum) : 'SYNC',
        });
        synced++;
      } catch {
        remaining.push(qOrder);
      }
    }

    persistQueue(remaining);
    if (synced > 0) {
      notify('success', `Synced: ${synced}`);
      await loadData();
    }
  }, [
    offlineQueue,
    persistQueue,
    notify,
    loadData,
    dispatchOrderToLinkedPrinters,
  ]);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0) void syncOfflineQueue();
  }, [isOnline, offlineQueue.length, syncOfflineQueue]);

  const handleSendToProcessOrder = async () => {
    if (cart.length === 0 || !restaurantId) return;

    const rawSubtotal = cart.reduce(
      (s, c) => s + Number(c.menuItem.price || 0) * c.quantity,
      0
    );
    const discountedSubtotal = cart.reduce(
      (s, c) => s + c.effectiveUnitPrice * c.quantity,
      0
    );
    const promoDiscount = Math.max(
      0,
      Number((rawSubtotal - discountedSubtotal).toFixed(2))
    );
    const taxAmount = Number(
      ((discountedSubtotal * taxRatePercent) / 100).toFixed(2)
    );
    const totalAmount = Number((discountedSubtotal + taxAmount).toFixed(2));

    const qOrder: QueuedOrder = {
      clientId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      restaurant_id: restaurantId,
      staff_id: selectedStaffId || null,
      order_type: orderType,
      table_number: orderType === 'dine_in' ? tableNumber.trim() : null,
      guests_count: orderType === 'dine_in' ? guestsCount : null,
      delivery_platform:
        orderType === 'delivery'
          ? deliveryPlatform || deliveryPlatformName || null
          : null,
      customer_name:
        orderType === 'takeaway' ? customerName.trim() || null : null,
      customer_phone:
        orderType === 'takeaway' ? customerPhone.trim() || null : null,
      subtotal: Number(rawSubtotal.toFixed(2)),
      discount_amount: promoDiscount,
      tax_amount: taxAmount,
      total_amount: totalAmount,
      items: cart.map((c) => ({
        menu_item_id: c.menuItem.id,
        item_name: c.name,
        unit_price: c.effectiveUnitPrice,
        quantity: c.quantity,
        line_total: Number((c.effectiveUnitPrice * c.quantity).toFixed(2)),
        notes: c.notes.trim() || null,
        printer_targets: c.menuItem.printer_targets ?? ['kitchen'],
      })),
      createdAt: new Date().toISOString(),
    };

    setSubmitting(true);
    setLastKotWarnings([]);
    const supabase = getSupabaseClient();

    try {
      let orderNumberLabel = 'NEW';
      if (!navigator.onLine || !supabase) {
        persistQueue([...offlineQueue, qOrder]);
        notify('success', 'Saved offline for sync');
      } else {
        const createdOrderNum = await sendQueuedOrder(supabase, qOrder);
        if (createdOrderNum != null) orderNumberLabel = String(createdOrderNum);
        await loadData();
      }

      const kotRes = await dispatchOrderToLinkedPrinters({
        qOrder,
        orderNumberLabel,
      });
      if (!kotRes.ok) {
        setLastKotWarnings(kotRes.errors);
      }

      setOrderSentModalOpen(true);
      setCart([]);
      setCurrentOrderModalOpen(false);
      setViewMode('active_orders');
    } catch {
      persistQueue([...offlineQueue, qOrder]);
      notify('error', 'Saved offline for sync');
    } finally {
      setSubmitting(false);
    }
  };

  const displayedOrders = useMemo(() => {
    const source = viewMode === 'active_orders' ? activeOrders : allOrders;
    const copy = [...source];
    if (ordersSortMode === 'table_number') {
      return copy.sort((a, b) =>
        compareTableNumbers(a.table_number, b.table_number)
      );
    }
    return copy.sort(
      (a, b) =>
        new Date(b.updated_at || b.created_at).getTime() -
        new Date(a.updated_at || a.created_at).getTime()
    );
  }, [activeOrders, allOrders, ordersSortMode, viewMode]);

  const itemImageById = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const it of items) map.set(it.id, it.image_url);
    return map;
  }, [items]);

  const currency = restaurant?.currency_code || 'USD';
  const restaurantTitle = restaurant?.name || '';

  return (
    <div
      dir="ltr"
      lang="en"
      className={`${
        theme === 'dark' ? 'dark' : 'morning'
      } min-h-dvh bg-[rgb(var(--bg))] text-[rgb(var(--fg))] transition-colors overflow-x-clip`}
    >
      <style>{`
        .morning { --bg:248 247 242; --panel:255 255 255; --panel-2:241 239 232; --fg:18 20 26; --muted:95 102 115; --line:18 20 26; }
        .dark { --bg:6 7 11; --panel:13 15 23; --panel-2:20 23 34; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
      `}</style>

      {/* Responsive Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.12)] bg-[rgb(var(--bg)/0.95)] backdrop-blur-xl">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 min-h-14 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => router.push(`/staff/${restaurantId}`)}
              className="inline-flex items-center gap-1 px-2.5 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-black cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back</span>
            </button>

            {restaurant?.logo_url ? (
              <img
                src={restaurant.logo_url}
                alt={restaurantTitle}
                className="w-8 h-8 rounded-xl object-cover border border-[rgb(var(--line)/0.14)] shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-xl bg-indigo-600/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
                <Utensils className="w-4 h-4 text-indigo-400" />
              </div>
            )}

            <div className="min-w-0 leading-tight">
              <h1 className="text-xs sm:text-sm font-black truncate">
                {restaurantTitle}
              </h1>
              <div className="flex items-center gap-2 text-[10px] sm:text-[11px] text-[rgb(var(--muted))]">
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="w-3 h-3 text-indigo-400 shrink-0" />
                  <select
                    value={selectedStaffId}
                    onChange={(e) => handleStaffSelectChange(e.target.value)}
                    className="bg-transparent font-bold text-[rgb(var(--fg))] focus:outline-none max-w-[120px] sm:max-w-[190px] lg:max-w-[220px] truncate"
                  >
                    {cashierList.map((s) => (
                      <option
                        key={s.id}
                        value={s.id}
                        className="bg-[rgb(var(--panel))]"
                      >
                        {s.full_name}
                      </option>
                    ))}
                  </select>
                </span>
                {cashierBillPrinter && (
                  <span className="hidden md:inline-flex items-center gap-1 text-violet-300 font-bold truncate max-w-[200px]">
                    <Printer className="w-3 h-3 shrink-0" />
                    <span className="truncate">{cashierBillPrinter.name}</span>
                  </span>
                )}
                {!isOnline && (
                  <span className="inline-flex items-center gap-0.5 text-amber-500 font-bold">
                    <WifiOff className="w-3 h-3" /> Offline
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap shrink-0">
            {offlineQueue.length > 0 && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                className="inline-flex items-center gap-1 px-2.5 h-8 rounded-xl bg-amber-500/15 text-amber-500 border border-amber-500/30 text-xs font-black cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="tabular-nums">{offlineQueue.length}</span>
              </button>
            )}

            {!currentShift ? (
              <button
                type="button"
                onClick={() => setStartDayModalOpen(true)}
                className="inline-flex items-center gap-1 px-3 h-8 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Start Day</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCloseRestaurantClick}
                className="inline-flex items-center gap-1 px-3 h-8 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                <Power className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Close Restaurant</span>
                <span className="sm:hidden">Close</span>
              </button>
            )}

            <button
              type="button"
              onClick={openNewOrderModal}
              className="inline-flex items-center gap-1 px-3 h-8 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Order</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setViewMode((prev) =>
                  prev === 'all_orders' ? 'active_orders' : 'all_orders'
                )
              }
              className={`inline-flex items-center gap-1 px-2.5 h-8 rounded-xl text-xs font-black border cursor-pointer ${
                viewMode === 'all_orders'
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.14)]'
              }`}
            >
              <ListOrdered className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">All Orders</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setTheme((prev) => (prev === 'dark' ? 'morning' : 'dark'))
              }
              aria-label="Toggle theme"
              className="w-8 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5 text-amber-400" />
              ) : (
                <Moon className="w-3.5 h-3.5 text-indigo-500" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1600px] mx-auto px-3 sm:px-5 lg:px-6 py-4 pb-24 space-y-3">
        {unauthorizedRole && (
          <div className="rounded-xl px-3.5 py-2.5 text-xs font-black bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Cashier role only.</span>
          </div>
        )}

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold border ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {loading ? (
          <div className="bg-[rgb(var(--panel))] rounded-2xl p-12 flex items-center justify-center">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
          </div>
        ) : viewMode === 'active_orders' || viewMode === 'all_orders' ? (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black flex items-center gap-2">
                {viewMode === 'active_orders' ? (
                  <Sparkles className="w-4 h-4 text-indigo-500" />
                ) : (
                  <ListOrdered className="w-4 h-4 text-amber-500" />
                )}
                <span>
                  {viewMode === 'active_orders'
                    ? 'Active Orders'
                    : 'All Orders'}{' '}
                  ({displayedOrders.length})
                </span>
              </h2>
              <div className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-xl px-2.5 py-1.5 text-xs font-bold">
                <ArrowUpDown className="w-3.5 h-3.5 text-indigo-400" />
                <select
                  value={ordersSortMode}
                  onChange={(e) =>
                    setOrdersSortMode(e.target.value as OrdersSortMode)
                  }
                  className="bg-transparent focus:outline-none"
                >
                  <option
                    value="updated_at"
                    className="bg-[rgb(var(--panel))]"
                  >
                    Updated
                  </option>
                  <option
                    value="table_number"
                    className="bg-[rgb(var(--panel))]"
                  >
                    Table
                  </option>
                </select>
              </div>
            </div>

            {displayedOrders.length === 0 ? (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl p-10 text-center space-y-3">
                <p className="text-xs sm:text-sm text-[rgb(var(--muted))]">
                  {viewMode === 'active_orders'
                    ? 'No active orders'
                    : 'No orders'}
                </p>
                {viewMode === 'active_orders' && (
                  <button
                    type="button"
                    onClick={openNewOrderModal}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>New Order</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3">
                {displayedOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] p-3.5 space-y-2.5 flex flex-col justify-between"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-sm font-black tabular-nums">
                          #{ord.order_number}
                        </span>
                        <div className="flex items-center gap-1">
                          <span className="px-1.5 py-0.5 rounded-md text-[10px] font-black uppercase bg-indigo-500/15 text-indigo-400">
                            {ord.status}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded-md text-[10px] font-black border ${paymentBadgeClass(
                              ord.payment_status
                            )}`}
                          >
                            {formatPaymentStatus(ord.payment_status)}
                          </span>
                        </div>
                      </div>

                      <div className="text-xs font-bold flex items-center justify-between gap-2 text-[rgb(var(--muted))]">
                        <span className="inline-flex items-center gap-1.5 text-[rgb(var(--fg))] truncate">
                          {ord.order_type === 'dine_in' && (
                            <>
                              <Utensils className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                              <span className="truncate">
                                Table {ord.table_number}
                                {ord.guests_count
                                  ? ` · ${ord.guests_count} guests`
                                  : ''}
                              </span>
                            </>
                          )}
                          {ord.order_type === 'takeaway' && (
                            <>
                              <Package className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                              <span className="truncate">
                                {ord.customer_name || 'Takeaway'}
                              </span>
                            </>
                          )}
                          {ord.order_type === 'delivery' && (
                            <>
                              <Truck className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                              <span className="truncate">
                                {ord.delivery_platform ||
                                  deliveryPlatformName ||
                                  'Delivery'}
                              </span>
                            </>
                          )}
                        </span>
                        <span className="text-xs font-black text-indigo-500 tabular-nums shrink-0">
                          {Number(ord.total_amount).toFixed(2)} {currency}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 pt-2 border-t border-[rgb(var(--line)/0.08)]">
                      {ord.payment_status === 'unpaid' && (
                        <button
                          type="button"
                          onClick={() => void openPayModal(ord)}
                          className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" /> Pay
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => requestEditOrder(ord)}
                        className="py-1.5 px-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => void openOrderDetailsModal(ord)}
                        aria-label="Details"
                        className="py-1.5 px-2.5 rounded-lg bg-[rgb(var(--panel-2))] text-xs font-black inline-flex items-center justify-center cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setViewMode('active_orders');
                }}
                className="px-3.5 py-2.5 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] text-xs font-black cursor-pointer shrink-0"
              >
                Active Orders
              </button>
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[rgb(var(--muted))] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchQuery(val);
                    if (val.trim()) setViewMode('items');
                    else if (!selectedCategory) setViewMode('categories');
                  }}
                  placeholder="Search..."
                  className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-xl pl-9 pr-3 py-2 text-xs sm:text-sm"
                />
              </div>
            </div>

            {viewMode === 'categories' && !searchQuery.trim() ? (
              <div className="space-y-2.5">
                <h2 className="text-sm sm:text-base font-black flex items-center gap-1.5">
                  <FolderOpen className="w-4 h-4 text-indigo-500" />
                  <span>Categories</span>
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5">
                  {categories.map((cat) => {
                    const count = items.filter(
                      (it) =>
                        it.is_available &&
                        (it.category_id === cat.id ||
                          it.category_key === cat.category_key)
                    ).length;
                    const title = resolveCategoryTitle(cat);
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat);
                          setViewMode('items');
                        }}
                        className="rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500 p-3.5 text-left flex items-center justify-between gap-2 transition cursor-pointer"
                      >
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-black truncate">
                            {title}
                          </div>
                          <div className="text-[11px] text-[rgb(var(--muted))]">
                            {count}
                          </div>
                        </div>
                        <Utensils className="w-4 h-4 text-indigo-500 shrink-0" />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm sm:text-base font-black">
                    {searchQuery.trim()
                      ? `Search (${visibleItems.length})`
                      : selectedCategory
                        ? resolveCategoryTitle(selectedCategory)
                        : 'Categories'}
                  </h2>
                  {!searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => setViewMode('categories')}
                      className="text-xs font-black text-indigo-400 hover:underline cursor-pointer"
                    >
                      Categories
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2">
                  {visibleItems.map((item) => {
                    const name = resolveItemName(item);
                    const discountPct = getItemDiscountPercent(item.id);
                    const finalPrice = Number(
                      (Number(item.price) * (1 - discountPct / 100)).toFixed(2)
                    );
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleOpenItemModal(item)}
                        className="group text-left rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500 p-2 flex items-center gap-2.5 transition cursor-pointer relative"
                      >
                        {discountPct > 0 && (
                          <span className="absolute -top-1.5 left-2 z-10 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-black">
                            <Tag className="w-2 h-2" /> -{discountPct}%
                          </span>
                        )}
                        <div className="w-11 h-11 rounded-lg bg-[rgb(var(--panel-2))] overflow-hidden shrink-0">
                          {item.image_url ? (
                            <img
                              src={item.image_url}
                              alt={name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[rgb(var(--muted))]">
                              <Utensils className="w-4 h-4 opacity-40" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1 leading-tight">
                          <div className="text-xs font-black truncate">
                            {name}
                          </div>
                          <div className="text-[11px] font-black text-indigo-500 tabular-nums">
                            {finalPrice.toFixed(2)} {currency}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        )}
      </main>

      {/* Fixed Bottom Floating Confirm Order Button */}
      {totalCount > 0 && (
        <div className="fixed bottom-4 left-0 right-0 z-40 flex justify-center px-4 pointer-events-none">
          <button
            type="button"
            onClick={() => setCurrentOrderModalOpen(true)}
            className="pointer-events-auto inline-flex items-center gap-2.5 px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-black shadow-2xl shadow-emerald-600/40 ring-4 ring-emerald-500/30 animate-pulse cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Confirm Order ({totalCount})</span>
          </button>
        </div>
      )}

      {/* Order Sent Modal */}
      {orderSentModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setOrderSentModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[rgb(var(--panel))] border border-emerald-500/30 p-5 text-center space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 text-emerald-500 flex items-center justify-center mx-auto">
              <ChefHat className="w-6 h-6" />
            </div>
            <h3 className="text-base font-black">Order Sent & KOT Dispatched</h3>
            <p className="text-xs text-[rgb(var(--muted))]">
              The order has been sent and KOT tickets were routed to their
              target printers.
            </p>
            {lastKotWarnings.length > 0 && (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-2.5 text-left text-[11px] text-amber-400 space-y-1">
                {lastKotWarnings.map((w, i) => (
                  <div key={i}>• {w}</div>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => setOrderSentModalOpen(false)}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
            >
              OK
            </button>
          </div>
        </div>
      )}

      {/* Overpayment Warning Modal */}
      {overpayTipModalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setOverpayTipModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[rgb(var(--panel))] border border-amber-500/40 p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-amber-400 flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Overpayment Warning</span>
              </h3>
              <button
                type="button"
                onClick={() => setOverpayTipModalOpen(false)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[rgb(var(--muted))] leading-relaxed">
              The amount entered exceeds the bill total by{' '}
              <span className="font-black text-[rgb(var(--fg))] tabular-nums">
                {payCalculation.extraAmount.toFixed(2)} {currency}
              </span>
              . Do you want to record the extra amount as{' '}
              <span className="font-black text-emerald-400">Tips</span>?
            </p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void executeCloseBill(false)}
                className="py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-black cursor-pointer"
              >
                No, Return Change
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void executeCloseBill(true)}
                className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
              >
                Yes, Add as Tips
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unpaid Orders Block Modal */}
      {unpaidBlockOrders && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setUnpaidBlockOrders(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[rgb(var(--panel))] border border-rose-500/30 p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-black text-rose-400 flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Unpaid orders remaining</span>
              </h3>
              <button
                type="button"
                onClick={() => setUnpaidBlockOrders(null)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-[rgb(var(--muted))]">
              Settle these orders before closing:
            </p>
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {unpaidBlockOrders.map((o) => (
                <div
                  key={o.id}
                  className="rounded-xl bg-[rgb(var(--panel-2))] px-3 py-2 flex items-center justify-between text-xs font-black"
                >
                  <span>
                    #{o.order_number}{' '}
                    <span className="text-[rgb(var(--muted))] font-bold">
                      {o.order_type === 'dine_in'
                        ? `Table ${o.table_number || '-'}`
                        : o.customer_name ||
                          o.delivery_platform ||
                          o.order_type}
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums">
                      {Number(o.total_amount).toFixed(2)} {currency}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setUnpaidBlockOrders(null);
                        void openPayModal(o);
                      }}
                      className="px-2 py-1 rounded-lg bg-emerald-600 text-white cursor-pointer"
                    >
                      Pay
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Pay & Close Bill Modal */}
      {payOrderModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setPayOrderModal(null)}
        >
          <div
            className="w-full max-w-lg max-h-[90dvh] rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[rgb(var(--line)/0.12)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black">
                  Close Bill #{payOrderModal.order.order_number}
                </h3>
                <p className="text-[10px] text-[rgb(var(--muted))]">
                  {cashierBillPrinter
                    ? `Printer: ${cashierBillPrinter.name}`
                    : 'Browser fallback'}
                  {trnNumber ? ` · TRN: ${trnNumber}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayOrderModal(null)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 overflow-y-auto space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-black text-[rgb(var(--muted))]">
                  Payment Method
                </label>
                <div className="grid grid-cols-3 gap-1.5">
                  {availablePaymentTypes.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        if (m === 'other') {
                          setSplitMode(true);
                          if (splitPayments.length < 2) {
                            const half = Number(
                              (payCalculation.grandTotal / 2).toFixed(2)
                            );
                            setSplitPayments([
                              { id: 'sp-1', method: 'cash', amount: half },
                              {
                                id: 'sp-2',
                                method: 'card',
                                amount: Number(
                                  (payCalculation.grandTotal - half).toFixed(2)
                                ),
                              },
                            ]);
                          }
                        } else {
                          setSplitMode(false);
                          setPaymentMethod(m);
                        }
                      }}
                      className={`py-2.5 rounded-xl font-black border flex items-center justify-center gap-1.5 cursor-pointer ${
                        (m === 'other' && splitMode) ||
                        (!splitMode && paymentMethod === m)
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.12)]'
                      }`}
                    >
                      {m === 'cash' && <Banknote className="w-4 h-4" />}
                      {m === 'card' && <CreditCard className="w-4 h-4" />}
                      {m === 'other' && <Wallet className="w-4 h-4" />}
                      <span>{formatPaymentMethod(m)}</span>
                    </button>
                  ))}
                </div>
              </div>

              {splitMode && (
                <div className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-black">Split Payments</span>
                    <button
                      type="button"
                      onClick={addSplitPaymentRow}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-600 text-white font-black cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> Add
                    </button>
                  </div>
                  {splitPayments.map((sp) => (
                    <div key={sp.id} className="flex items-center gap-1.5">
                      <select
                        value={sp.method}
                        onChange={(e) =>
                          setSplitPayments((prev) =>
                            prev.map((row) =>
                              row.id === sp.id
                                ? {
                                    ...row,
                                    method: e.target.value as PaymentMethod,
                                  }
                                : row
                            )
                          )
                        }
                        className="rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] px-2 py-1.5 font-black"
                      >
                        <option value="cash">Cash</option>
                        <option value="card">Card</option>
                        <option value="other">Other</option>
                      </select>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={sp.amount}
                        onChange={(e) =>
                          setSplitPayments((prev) =>
                            prev.map((row) =>
                              row.id === sp.id
                                ? {
                                    ...row,
                                    amount: Math.max(
                                      0,
                                      Number(e.target.value) || 0
                                    ),
                                  }
                                : row
                            )
                          )
                        }
                        className="flex-1 rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] px-2.5 py-1.5 font-black tabular-nums"
                      />
                      {splitPayments.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSplitPayments((prev) =>
                              prev.filter((row) => row.id !== sp.id)
                            )
                          }
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                  <div className="flex items-center justify-between text-[11px] font-black pt-1 border-t border-[rgb(var(--line)/0.1)]">
                    <span>
                      Paid: {payCalculation.totalPaid.toFixed(2)} {currency}
                    </span>
                    <span
                      className={
                        payCalculation.remainingDue > 0
                          ? 'text-amber-400'
                          : 'text-emerald-500'
                      }
                    >
                      Due: {payCalculation.remainingDue.toFixed(2)} {currency}
                    </span>
                  </div>
                </div>
              )}

              <div className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5 space-y-2">
                <div className="font-black flex items-center gap-1">
                  <Percent className="w-3.5 h-3.5 text-amber-500" />
                  Discount (%)
                </div>
                <div className="grid grid-cols-3 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode('none');
                      setSelectedDiscountItemIds([]);
                      setDiscountPercentInput('0');
                    }}
                    className={`py-1.5 rounded-lg font-black border cursor-pointer ${
                      discountMode === 'none'
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-[rgb(var(--panel))] border-[rgb(var(--line)/0.12)]'
                    }`}
                  >
                    None
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode('whole_bill');
                      setSelectedDiscountItemIds([]);
                    }}
                    className={`py-1.5 rounded-lg font-black border cursor-pointer ${
                      discountMode === 'whole_bill'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-[rgb(var(--panel))] border-[rgb(var(--line)/0.12)]'
                    }`}
                  >
                    Bill (%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountMode('selected_items')}
                    className={`py-1.5 rounded-lg font-black border cursor-pointer ${
                      discountMode === 'selected_items'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-[rgb(var(--panel))] border-[rgb(var(--line)/0.12)]'
                    }`}
                  >
                    Items (%)
                  </button>
                </div>
                {discountMode !== 'none' && (
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={discountPercentInput}
                    onChange={(e) => setDiscountPercentInput(e.target.value)}
                    className="w-full rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] px-2.5 py-1.5 font-black tabular-nums"
                  />
                )}
                <div className="space-y-1">
                  {payOrderModal.items.map((oi) => {
                    const checked =
                      discountMode === 'selected_items' &&
                      selectedDiscountItemIds.includes(oi.id);
                    const disabled = discountMode === 'whole_bill';
                    return (
                      <label
                        key={oi.id}
                        className={`rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] px-2.5 py-1.5 flex items-center justify-between gap-2 ${
                          disabled
                            ? 'opacity-50 cursor-not-allowed'
                            : 'cursor-pointer'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggleDiscountItem(oi.id)}
                            className="w-3.5 h-3.5 accent-amber-500"
                          />
                          <span className="font-black truncate">
                            {oi.item_name} x{oi.quantity}
                          </span>
                        </span>
                        <span className="font-black tabular-nums shrink-0">
                          {Number(oi.line_total).toFixed(2)} {currency}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {tipsEnabled && (
                <div className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5 space-y-1.5">
                  <label className="flex items-center justify-between font-black cursor-pointer">
                    <span>Tips?</span>
                    <input
                      type="checkbox"
                      checked={hasTip}
                      onChange={(e) => setHasTip(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600"
                    />
                  </label>
                  {hasTip && (
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      value={tipInput}
                      onChange={(e) => setTipInput(e.target.value)}
                      placeholder="Tip amount"
                      className="w-full rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] px-2.5 py-1.5 font-black tabular-nums"
                    />
                  )}
                </div>
              )}

              {!splitMode && paymentMethod === 'cash' && (
                <div className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5 space-y-1.5">
                  <label className="font-black block">Cash received</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={cashReceivedInput}
                    onChange={(e) => setCashReceivedInput(e.target.value)}
                    className="w-full rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] px-2.5 py-1.5 font-black tabular-nums"
                  />
                  <div className="flex items-center justify-between text-emerald-500 font-black">
                    <span>Change</span>
                    <span className="tabular-nums">
                      {payCalculation.changeDue.toFixed(2)} {currency}
                    </span>
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-[rgb(var(--line)/0.12)] p-2.5 space-y-1 font-black">
                <div className="flex justify-between text-[rgb(var(--muted))]">
                  <span>Subtotal</span>
                  <span className="tabular-nums">
                    {payCalculation.subtotal.toFixed(2)} {currency}
                  </span>
                </div>
                <div className="flex justify-between text-amber-500">
                  <span>Discounts ({payCalculation.discountPercent}%)</span>
                  <span className="tabular-nums">
                    -{payCalculation.manualDiscount.toFixed(2)} {currency}
                  </span>
                </div>
                <div className="flex justify-between text-indigo-400">
                  <span>Tax ({taxRatePercent.toFixed(2)}%)</span>
                  <span className="tabular-nums">
                    +{payCalculation.taxAmount.toFixed(2)} {currency}
                  </span>
                </div>
                <div className="flex justify-between text-sky-400">
                  <span>Tips</span>
                  <span className="tabular-nums">
                    +{payCalculation.tip.toFixed(2)} {currency}
                  </span>
                </div>
                <div className="flex justify-between text-sm pt-1 border-t border-[rgb(var(--line)/0.12)]">
                  <span>Total</span>
                  <span className="tabular-nums">
                    {payCalculation.grandTotal.toFixed(2)} {currency}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-3 border-t border-[rgb(var(--line)/0.12)]">
              <button
                type="button"
                disabled={submitting || !payCalculation.isEnoughPaid}
                onClick={handleCloseBillClick}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <Printer className="w-3.5 h-3.5" />
                <span>Close Bill</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Order Modal */}
      {editOrderModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setEditOrderModal(null)}
        >
          <div
            className="w-full max-w-xl max-h-[90dvh] rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[rgb(var(--line)/0.12)] flex items-center justify-between">
              <h3 className="text-sm font-black">
                Edit Order #{editOrderModal.order.order_number}
              </h3>
              <button
                type="button"
                onClick={() => setEditOrderModal(null)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 overflow-y-auto space-y-3 text-xs">
              <div className="space-y-1.5">
                {editOrderModal.items.map((oi) => (
                  <div
                    key={oi.id}
                    className={`rounded-xl bg-[rgb(var(--panel-2))] px-3 py-2 flex items-center justify-between gap-2 ${
                      oi.quantity === 0 ? 'opacity-50 line-through' : ''
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="font-black truncate">{oi.item_name}</div>
                      <div className="text-[10px] text-[rgb(var(--muted))] tabular-nums">
                        {Number(oi.unit_price).toFixed(2)} {currency}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUpdateEditItemQty(oi.id, -1)}
                        className="w-6 h-6 rounded-md bg-[rgb(var(--panel))] flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center font-black tabular-nums">
                        {oi.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleUpdateEditItemQty(oi.id, 1)}
                        className="w-6 h-6 rounded-md bg-indigo-600 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemoveEditItem(oi.id)}
                        title="Void item"
                        className="p-1 rounded-md text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="font-black text-[rgb(var(--muted))]">
                    Payment Status
                  </label>
                  <select
                    value={editOrderModal.paymentStatus}
                    onChange={(e) =>
                      setEditOrderModal((prev) =>
                        prev
                          ? {
                              ...prev,
                              paymentStatus: e.target.value as PaymentStatus,
                            }
                          : null
                      )
                    }
                    className="w-full rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] px-2.5 py-2 font-black"
                  >
                    <option value="unpaid">Unpaid</option>
                    <option value="paid">Paid</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-black text-[rgb(var(--muted))]">
                    Payment Method
                  </label>
                  <select
                    value={editOrderModal.paymentMethod}
                    onChange={(e) =>
                      setEditOrderModal((prev) =>
                        prev
                          ? { ...prev, paymentMethod: e.target.value }
                          : null
                      )
                    }
                    className="w-full rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] px-2.5 py-2 font-black"
                  >
                    {availablePaymentTypes.map((m) => (
                      <option key={m} value={m}>
                        {formatPaymentMethod(m)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="font-black text-[rgb(var(--muted))]">
                    Tip amount
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editOrderModal.tipAmount}
                    onChange={(e) =>
                      setEditOrderModal((prev) =>
                        prev ? { ...prev, tipAmount: e.target.value } : null
                      )
                    }
                    className="w-full rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] px-2.5 py-2 font-black tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-black text-[rgb(var(--muted))]">
                    Discounts
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editOrderModal.discountAmount}
                    onChange={(e) =>
                      setEditOrderModal((prev) =>
                        prev
                          ? { ...prev, discountAmount: e.target.value }
                          : null
                      )
                    }
                    className="w-full rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] px-2.5 py-2 font-black tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setEditOrderModal((prev) =>
                      prev
                        ? {
                            ...prev,
                            paymentStatus: 'unpaid',
                            cashReceived: '',
                            changeDue: '',
                          }
                        : null
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 text-amber-400 font-black cursor-pointer"
                >
                  Reset Unpaid
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditOrderModal((prev) =>
                      prev ? { ...prev, tipAmount: '0' } : null
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 text-sky-400 font-black cursor-pointer"
                >
                  Clear Tips
                </button>
              </div>
            </div>

            <div className="p-3 border-t border-[rgb(var(--line)/0.12)] flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditOrderModal(null)}
                className="px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-black cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSaveEditOrder()}
                className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Password Modal */}
      {pendingEditOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setPendingEditOrder(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-indigo-500" />
                <span>Edit Password</span>
              </h3>
              <button
                type="button"
                onClick={() => setPendingEditOrder(null)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="password"
              value={editPasswordInput}
              onChange={(e) => {
                setEditPasswordInput(e.target.value);
                setEditPasswordError('');
              }}
              onKeyDown={(e) =>
                e.key === 'Enter' && void confirmEditOrderPassword()
              }
              placeholder="Password"
              autoFocus
              className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs"
            />
            {editPasswordError && (
              <p className="text-[11px] font-bold text-rose-500">
                {editPasswordError}
              </p>
            )}
            <button
              type="button"
              onClick={() => void confirmEditOrderPassword()}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
            >
              Unlock
            </button>
          </div>
        </div>
      )}

      {/* Start Day Modal */}
      {startDayModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setStartDayModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-1.5">
                <Play className="w-4 h-4 text-emerald-500" />
                <span>Opening Drawer Cash</span>
              </h3>
              <button
                type="button"
                onClick={() => setStartDayModalOpen(false)}
                aria-label="Close"
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-bold text-[rgb(var(--muted))]">
                Opening cash
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                autoFocus
                className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs font-black tabular-nums"
              />
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleStartDay()}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
            >
              Start Day
            </button>
          </div>
        </div>
      )}

      {/* Close Restaurant Modal */}
      {closeRestaurantModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setCloseRestaurantModalOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90dvh] rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[rgb(var(--line)/0.12)] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black">End of Day Summary</h3>
                {cashierBillPrinter && (
                  <p className="text-[10px] text-violet-300">
                    Cashier Printer: {cashierBillPrinter.name}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCloseRestaurantModalOpen(false)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 overflow-y-auto space-y-2.5 text-xs font-black">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                <div className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5">
                  <div className="text-[10px] text-[rgb(var(--muted))]">
                    Revenue
                  </div>
                  <div className="text-sm tabular-nums">
                    {shiftSummary.totalRevenue.toFixed(2)} {currency}
                  </div>
                </div>
                <div className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5">
                  <div className="text-[10px] text-[rgb(var(--muted))]">
                    Tax
                  </div>
                  <div className="text-sm text-indigo-400 tabular-nums">
                    {shiftSummary.totalTax.toFixed(2)} {currency}
                  </div>
                </div>
                <div className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5">
                  <div className="text-[10px] text-[rgb(var(--muted))]">
                    Discounts
                  </div>
                  <div className="text-sm text-amber-500 tabular-nums">
                    {shiftSummary.totalDiscounts.toFixed(2)} {currency}
                  </div>
                </div>
                <div className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5">
                  <div className="text-[10px] text-[rgb(var(--muted))]">
                    Tips
                  </div>
                  <div className="text-sm text-sky-400 tabular-nums">
                    {shiftSummary.totalTips.toFixed(2)} {currency}
                  </div>
                </div>
                <div className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5">
                  <div className="text-[10px] text-[rgb(var(--muted))]">
                    Cash
                  </div>
                  <div className="text-sm text-emerald-500 tabular-nums">
                    {shiftSummary.cashRevenue.toFixed(2)} {currency}
                  </div>
                </div>
                <div className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5">
                  <div className="text-[10px] text-[rgb(var(--muted))]">
                    Expected Drawer
                  </div>
                  <div className="text-sm tabular-nums">
                    {shiftSummary.expectedCash.toFixed(2)} {currency}
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5 space-y-1.5">
                <div className="flex items-center gap-1 text-[11px] text-[rgb(var(--muted))]">
                  <History className="w-3.5 h-3.5 text-amber-500" />
                  <span>Audit Log ({shiftSummary.editLogs.length})</span>
                </div>
                {shiftSummary.editLogs.length === 0 ? (
                  <p className="text-[11px] text-[rgb(var(--muted))] font-normal">
                    No edits recorded
                  </p>
                ) : (
                  <div className="space-y-1 max-h-28 overflow-y-auto text-[11px]">
                    {shiftSummary.editLogs.map((log, i) => (
                      <div
                        key={`${log.order_id}-${log.at}-${i}`}
                        className="rounded-lg bg-[rgb(var(--panel))] px-2 py-1 flex items-center justify-between gap-2"
                      >
                        <span className="truncate">
                          #{log.order_number} · {log.action}
                          {log.item_name
                            ? ` (${log.item_name} ${log.from_qty ?? ''}→${log.to_qty ?? ''})`
                            : log.details
                              ? ` [${log.details}]`
                              : ''}
                        </span>
                        <span className="text-[rgb(var(--muted))] shrink-0">
                          {new Date(log.at).toLocaleTimeString('en-US', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl bg-[rgb(var(--panel-2))] px-3 py-2">
                <label className="text-[11px] text-[rgb(var(--muted))]">
                  Closing count
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={closingCashInput}
                  onChange={(e) => setClosingCashInput(e.target.value)}
                  className="w-32 rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] px-2.5 py-1.5 text-xs text-right tabular-nums"
                />
              </div>

              <button
                type="button"
                onClick={() => void printExecutiveReport()}
                className="w-full py-2 rounded-xl bg-[rgb(var(--panel-2))] hover:bg-[rgb(var(--panel-2)/0.8)] border border-[rgb(var(--line)/0.14)] inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-indigo-400" />
                <span>Print Report</span>
              </button>
            </div>

            <div className="p-3 border-t border-[rgb(var(--line)/0.12)]">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmCloseRestaurantOpen(true)}
                className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Power className="w-4 h-4" />
                <span>Close Restaurant</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Closing Restaurant Modal */}
      {confirmCloseRestaurantOpen && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setConfirmCloseRestaurantOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[rgb(var(--panel))] border border-rose-500/40 p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-rose-400 flex items-center gap-1.5">
                <Power className="w-4 h-4" />
                <span>Close Restaurant?</span>
              </h3>
              <button
                type="button"
                onClick={() => setConfirmCloseRestaurantOpen(false)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[rgb(var(--muted))]">
              Are you sure you want to close the restaurant and end the current
              shift?
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmCloseRestaurantOpen(false)}
                className="px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-black cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmCloseRestaurant()}
                className="flex-1 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Confirm Closing Restaurant</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Staff Password Modal */}
      {pendingStaffSwitch && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setPendingStaffSwitch(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-indigo-500" />
                <span>Cashier Auth</span>
              </h3>
              <button
                type="button"
                onClick={() => setPendingStaffSwitch(null)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-[11px] text-[rgb(var(--muted))]">
              {pendingStaffSwitch.full_name} ({pendingStaffSwitch.username})
            </p>
            <input
              type="password"
              value={staffPasswordInput}
              onChange={(e) => {
                setStaffPasswordInput(e.target.value);
                setStaffAuthError('');
              }}
              onKeyDown={(e) => e.key === 'Enter' && confirmStaffSwitch()}
              placeholder="Password"
              autoFocus
              className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs"
            />
            {staffAuthError && (
              <p className="text-[11px] font-bold text-rose-500">
                {staffAuthError}
              </p>
            )}
            <button
              type="button"
              onClick={confirmStaffSwitch}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
            >
              Unlock
            </button>
          </div>
        </div>
      )}

      {/* New Order Modal */}
      {newOrderModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setNewOrderModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">Order type</h3>
              <button
                type="button"
                onClick={() => setNewOrderModalOpen(false)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['dine_in', 'Dine-in', Utensils],
                  ['takeaway', 'Takeaway', Package],
                  ['delivery', 'Delivery', Truck],
                ] as const
              ).map(([type, label, Icon]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setOrderType(type)}
                  className={`flex flex-col items-center gap-1 py-2.5 rounded-xl text-xs font-black border cursor-pointer ${
                    orderType === type
                      ? 'bg-indigo-600 text-white border-indigo-500'
                      : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {orderType === 'dine_in' && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[rgb(var(--muted))]">
                    Table
                  </label>
                  <input
                    type="text"
                    value={tableNumber}
                    onChange={(e) => setTableNumber(e.target.value)}
                    placeholder="T-01"
                    className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[rgb(var(--muted))] inline-flex items-center gap-1">
                    <Users className="w-3 h-3" /> Guests
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={guestsCount}
                    onChange={(e) =>
                      setGuestsCount(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs font-bold tabular-nums"
                  />
                </div>
              </div>
            )}

            {orderType === 'takeaway' && (
              <div className="space-y-2">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Customer Name"
                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs"
                />
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="Phone"
                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs"
                />
              </div>
            )}

            {orderType === 'delivery' && (
              <div className="rounded-xl bg-[rgb(var(--panel-2))] border border-sky-500/40 px-3 py-2 text-xs font-black text-sky-400">
                {deliveryPlatformName || '-'}
              </div>
            )}

            <button
              type="button"
              onClick={handleStartOrder}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
            >
              Start
            </button>
          </div>
        </div>
      )}

      {/* Item Quantity + Note Modal */}
      {itemModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setItemModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">
                {resolveItemName(itemModal.item)}
              </h3>
              <button
                type="button"
                onClick={() => setItemModal(null)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between bg-[rgb(var(--panel-2))] rounded-xl px-3 py-2">
              <span className="text-xs font-black">Qty</span>
              <div className="inline-flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setItemModal((m) =>
                      m
                        ? { ...m, quantity: Math.max(1, m.quantity - 1) }
                        : null
                    )
                  }
                  className="w-8 h-8 rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-6 text-center text-sm font-black tabular-nums">
                  {itemModal.quantity}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setItemModal((m) =>
                      m ? { ...m, quantity: m.quantity + 1 } : null
                    )
                  }
                  className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <textarea
              rows={2}
              value={itemModal.note}
              onChange={(e) =>
                setItemModal((m) => (m ? { ...m, note: e.target.value } : null))
              }
              placeholder="Kitchen note..."
              className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl p-2.5 text-xs"
            />

            <button
              type="button"
              onClick={handleConfirmItemModal}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {/* Confirm Order Modal */}
      {currentOrderModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setCurrentOrderModalOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[88dvh] rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-[rgb(var(--line)/0.12)] flex items-center justify-between">
              <h3 className="text-sm font-black">Confirm Order</h3>
              <button
                type="button"
                onClick={() => setCurrentOrderModalOpen(false)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {cart.length === 0 ? (
                <div className="py-6 text-center text-xs text-[rgb(var(--muted))]">
                  No items
                </div>
              ) : (
                cart.map((c, idx) => (
                  <div
                    key={`${c.menuItem.id}-${idx}`}
                    className="rounded-xl bg-[rgb(var(--panel-2))] p-2.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-black">{c.name}</span>
                      <div className="flex items-center gap-1.5">
                        <div className="inline-flex items-center gap-1 bg-[rgb(var(--panel))] rounded-lg p-0.5">
                          <button
                            type="button"
                            onClick={() => updateCartQty(idx, -1)}
                            className="w-6 h-6 rounded-md bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-5 text-center text-xs font-black tabular-nums">
                            {c.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(idx, 1)}
                            className="w-6 h-6 rounded-md bg-indigo-600 text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateCartQty(idx, -c.quantity)}
                          className="p-1 text-rose-500 hover:bg-rose-500/10 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={c.notes}
                      onChange={(e) => updateCartNote(idx, e.target.value)}
                      placeholder="Kitchen note..."
                      className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-lg px-2.5 py-1.5 text-[11px]"
                    />
                  </div>
                ))
              )}
            </div>

            <div className="p-3 border-t border-[rgb(var(--line)/0.12)]">
              <button
                type="button"
                disabled={cart.length === 0 || submitting}
                onClick={() => void handleSendToProcessOrder()}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Send Order</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Details Modal */}
      {detailOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3"
          onClick={() => setDetailOrder(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">
                Order Details #{detailOrder.order.order_number}
              </h3>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1.5 text-[11px] font-black">
              <span className="px-2 py-0.5 rounded-md bg-indigo-500/15 text-indigo-400 uppercase">
                {detailOrder.order.status}
              </span>
              <span
                className={`px-2 py-0.5 rounded-md border ${paymentBadgeClass(
                  detailOrder.order.payment_status
                )}`}
              >
                {formatPaymentStatus(detailOrder.order.payment_status)}
              </span>
            </div>

            <div className="space-y-1.5 max-h-60 overflow-y-auto">
              {detailOrder.items.map((oi) => {
                const imgUrl = oi.menu_item_id
                  ? itemImageById.get(oi.menu_item_id)
                  : null;
                return (
                  <div
                    key={oi.id}
                    className="rounded-xl bg-[rgb(var(--panel-2))] p-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-9 h-9 rounded-lg bg-[rgb(var(--panel))] overflow-hidden shrink-0">
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={oi.item_name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[rgb(var(--muted))]">
                            <Utensils className="w-3.5 h-3.5 opacity-40" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-black truncate">{oi.item_name}</div>
                        {oi.notes && (
                          <div className="text-[10px] text-[rgb(var(--muted))] truncate">
                            {oi.notes}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="font-black tabular-nums shrink-0">
                      x{oi.quantity} · {Number(oi.line_total).toFixed(2)}{' '}
                      {currency}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-2 border-t border-[rgb(var(--line)/0.12)] flex items-center justify-between text-xs font-black">
              <span>Total</span>
              <span className="tabular-nums">
                {Number(detailOrder.order.total_amount).toFixed(2)} {currency}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}