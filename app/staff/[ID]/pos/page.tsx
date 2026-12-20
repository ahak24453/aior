'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname } from 'next/navigation';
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
  Printer,
  WifiOff,
  RefreshCw,
  Moon,
  Sun,
  X,
  UserCheck,
  Receipt,
} from 'lucide-react';

type PreferredLanguage = 'ar' | 'en' | 'fr' | 'es' | 'ru';
type OrderType = 'dine_in' | 'takeaway' | 'delivery';
type PaymentMethod = 'cash' | 'card' | 'transfer';

interface RestaurantRow {
  id: string;
  name: string;
  logo_url: string | null;
  currency_code: string;
  preferred_language: PreferredLanguage;
  timezone: string;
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
}

interface StaffOption {
  id: string;
  full_name: string;
  role: 'chef' | 'waiter' | 'cashier';
  preferred_language?: PreferredLanguage;
}

interface CartItem {
  menuItem: MenuItemRow;
  name: string;
  quantity: number;
  notes: string;
}

interface QueuedOrder {
  clientId: string;
  restaurant_id: string;
  staff_id: string | null;
  order_type: OrderType;
  table_number: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  payment_method: PaymentMethod;
  payment_status: 'paid' | 'unpaid';
  subtotal: number;
  discount_amount: number;
  total_amount: number;
  notes: string | null;
  items: {
    menu_item_id: string;
    item_name: string;
    unit_price: number;
    quantity: number;
    line_total: number;
    notes: string | null;
  }[];
  createdAt: string;
}

interface RecentOrderSummary {
  id: string;
  order_number: number;
  order_type: OrderType;
  table_number: string | null;
  status: string;
  payment_status: string;
  total_amount: number;
  created_at: string;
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

function normalizeLang(v: unknown): PreferredLanguage {
  if (v === 'en' || v === 'fr' || v === 'es' || v === 'ru' || v === 'ar') {
    return v;
  }
  return 'ar';
}

function resolveItemName(
  item: MenuItemRow,
  lang: PreferredLanguage
): string {
  const tr = item.translations || {};
  return (
    tr[lang]?.name?.trim() ||
    tr.ar?.name?.trim() ||
    tr.en?.name?.trim() ||
    item.category_key ||
    'Item'
  );
}

function resolveCategoryTitle(
  cat: MenuCategoryRow,
  lang: PreferredLanguage
): string {
  const tMap = cat.title_i18n || {};
  return (
    tMap[lang]?.trim() ||
    tMap.ar?.trim() ||
    tMap.en?.trim() ||
    cat.category_key
  );
}

export default function StaffPosPage() {
  const params = useParams<{ ID?: string; id?: string }>();
  const pathname = usePathname();

  const restaurantId = useMemo(() => {
    const raw = params?.ID ?? params?.id;
    if (typeof raw === 'string' && raw.trim()) return decodeURIComponent(raw.trim());
    const match = (pathname || '').match(/\/staff\/([^/]+)/i);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.ID, params?.id, pathname]);

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [lang, setLang] = useState<PreferredLanguage>('ar');
  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [categories, setCategories] = useState<MenuCategoryRow[]>([]);
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [recentOrders, setRecentOrders] = useState<RecentOrderSummary[]>([]);

  const [activeCategory, setActiveCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableNumber, setTableNumber] = useState<string>('');
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [markAsPaid, setMarkAsPaid] = useState<boolean>(true);
  const [discountPct, setDiscountPct] = useState<number>(0);
  const [orderNotes, setOrderNotes] = useState<string>('');

  const [cart, setCart] = useState<CartItem[]>([]);
  const [mobileCartOpen, setMobileCartOpen] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [offlineQueue, setOfflineQueue] = useState<QueuedOrder[]>([]);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [lastReceipt, setLastReceipt] = useState<{
    orderNumber: number | string;
    type: OrderType;
    table: string;
    items: CartItem[];
    subtotal: number;
    discount: number;
    total: number;
    paymentMethod: PaymentMethod;
    createdAt: string;
  } | null>(null);

  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const queueStorageKey = `pos_offline_queue_${restaurantId}`;

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  }, []);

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
      // ignore
    }
  }, [restaurantId, queueStorageKey]);

  const persistQueue = useCallback(
    (next: QueuedOrder[]) => {
      setOfflineQueue(next);
      try {
        localStorage.setItem(queueStorageKey, JSON.stringify(next));
      } catch {
        // ignore
      }
    },
    [queueStorageKey]
  );

  const loadPosData = useCallback(async () => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [restRes, catRes, itemRes, staffRes, ordRes] = await Promise.all([
        supabase
          .from('restaurants')
          .select('id, name, logo_url, currency_code, preferred_language, timezone')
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
          .select('id, full_name, role, preferred_language')
          .eq('restaurant_id', restaurantId)
          .eq('is_active', true)
          .order('full_name', { ascending: true }),
        supabase
          .from('orders')
          .select('id, order_number, order_type, table_number, status, payment_status, total_amount, created_at')
          .eq('restaurant_id', restaurantId)
          .order('created_at', { ascending: false })
          .limit(8),
      ]);

      if (restRes.data) {
        const r = restRes.data as RestaurantRow;
        setRestaurant(r);
        setLang(normalizeLang(r.preferred_language));
      }
      setCategories((catRes.data ?? []) as MenuCategoryRow[]);
      setItems((itemRes.data ?? []) as MenuItemRow[]);

      const staffRows = (staffRes.data ?? []) as StaffOption[];
      setStaffList(staffRows);
      if (staffRows.length > 0 && !selectedStaffId) {
        setSelectedStaffId(staffRows[0].id);
      }

      if (!ordRes.error && ordRes.data) {
        setRecentOrders(ordRes.data as RecentOrderSummary[]);
      }
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'تعذر تحميل بيانات POS'
      );
    } finally {
      setLoading(false);
    }
  }, [restaurantId, selectedStaffId, notify]);

  useEffect(() => {
    loadPosData();
  }, [loadPosData]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const catMatch =
        activeCategory === 'all' ||
        item.category_id === activeCategory ||
        item.category_key === activeCategory;
      if (!catMatch) return false;
      if (!q) return true;
      const name = resolveItemName(item, lang).toLowerCase();
      const desc = (item.translations?.[lang]?.description || '').toLowerCase();
      return name.includes(q) || desc.includes(q);
    });
  }, [items, activeCategory, searchQuery, lang]);

  const addToCart = (menuItem: MenuItemRow) => {
    const name = resolveItemName(menuItem, lang);
    setCart((prev) => {
      const idx = prev.findIndex(
        (c) => c.menuItem.id === menuItem.id && !c.notes
      );
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [...prev, { menuItem, name, quantity: 1, notes: '' }];
    });
  };

  const updateQty = (index: number, delta: number) => {
    setCart((prev) => {
      const next = [...prev];
      const target = next[index];
      if (!target) return prev;
      const q = target.quantity + delta;
      if (q <= 0) {
        next.splice(index, 1);
      } else {
        next[index] = { ...target, quantity: q };
      }
      return next;
    });
  };

  const subtotal = useMemo(
    () =>
      cart.reduce(
        (sum, c) => sum + Number(c.menuItem.price || 0) * c.quantity,
        0
      ),
    [cart]
  );

  const discountAmount = useMemo(
    () => Number(((subtotal * Math.max(0, Math.min(100, discountPct))) / 100).toFixed(2)),
    [subtotal, discountPct]
  );

  const totalAmount = useMemo(
    () => Math.max(0, Number((subtotal - discountAmount).toFixed(2))),
    [subtotal, discountAmount]
  );

  const totalCount = useMemo(
    () => cart.reduce((sum, c) => sum + c.quantity, 0),
    [cart]
  );

  const sendQueuedOrderToSupabase = async (
    supabase: SupabaseClient,
    qOrder: QueuedOrder
  ) => {
    const { data: createdOrder, error: orderErr } = await supabase
      .from('orders')
      .insert({
        restaurant_id: qOrder.restaurant_id,
        staff_id: qOrder.staff_id,
        order_type: qOrder.order_type,
        table_number: qOrder.table_number,
        customer_name: qOrder.customer_name,
        customer_phone: qOrder.customer_phone,
        status: 'pending',
        payment_status: qOrder.payment_status,
        payment_method: qOrder.payment_method,
        subtotal: qOrder.subtotal,
        discount_amount: qOrder.discount_amount,
        tax_amount: 0,
        total_amount: qOrder.total_amount,
        notes: qOrder.notes,
        source: 'pos',
      })
      .select('id, order_number')
      .single();

    if (orderErr || !createdOrder) throw orderErr || new Error('Order insert failed');

    const lineRows = qOrder.items.map((it) => ({
      order_id: createdOrder.id,
      restaurant_id: qOrder.restaurant_id,
      menu_item_id: it.menu_item_id,
      item_name: it.item_name,
      unit_price: it.unit_price,
      quantity: it.quantity,
      line_total: it.line_total,
      notes: it.notes,
    }));

    const { error: itemsErr } = await supabase.from('order_items').insert(lineRows);
    if (itemsErr) throw itemsErr;

    return createdOrder.order_number as number;
  };

  const syncOfflineQueue = useCallback(async () => {
    if (offlineQueue.length === 0) return;
    const supabase = getSupabaseClient();
    if (!supabase || !navigator.onLine) return;

    const remaining: QueuedOrder[] = [];
    let synced = 0;

    for (const qOrder of offlineQueue) {
      try {
        await sendQueuedOrderToSupabase(supabase, qOrder);
        synced++;
      } catch {
        remaining.push(qOrder);
      }
    }

    persistQueue(remaining);
    if (synced > 0) {
      notify('success', `تمت مزامنة ${synced} طلب من وضع الأوفلاين`);
      await loadPosData();
    }
  }, [offlineQueue, persistQueue, notify, loadPosData]);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0) {
      syncOfflineQueue();
    }
  }, [isOnline, offlineQueue.length, syncOfflineQueue]);

  const handleSubmitOrder = async () => {
    if (cart.length === 0 || !restaurantId) return;
    if (orderType === 'dine_in' && !tableNumber.trim()) {
      notify('error', 'دخل رقم الطاولة قبل إرسال الطلب');
      return;
    }

    const qOrder: QueuedOrder = {
      clientId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      restaurant_id: restaurantId,
      staff_id: selectedStaffId || null,
      order_type: orderType,
      table_number: orderType === 'dine_in' ? tableNumber.trim() : null,
      customer_name: customerName.trim() || null,
      customer_phone: customerPhone.trim() || null,
      payment_method: paymentMethod,
      payment_status: markAsPaid ? 'paid' : 'unpaid',
      subtotal,
      discount_amount: discountAmount,
      total_amount: totalAmount,
      notes: orderNotes.trim() || null,
      items: cart.map((c) => ({
        menu_item_id: c.menuItem.id,
        item_name: c.name,
        unit_price: Number(c.menuItem.price || 0),
        quantity: c.quantity,
        line_total: Number((Number(c.menuItem.price || 0) * c.quantity).toFixed(2)),
        notes: c.notes.trim() || null,
      })),
      createdAt: new Date().toISOString(),
    };

    setSubmitting(true);
    const supabase = getSupabaseClient();

    try {
      if (!navigator.onLine || !supabase) {
        persistQueue([...offlineQueue, qOrder]);
        notify('success', 'تم حفظ الطلب محلياً (Offline) وسيُرسل تلقائياً');
      } else {
        const orderNumber = await sendQueuedOrderToSupabase(supabase, qOrder);
        notify('success', `تم إرسال الطلب #${orderNumber} بنجاح`);
        setLastReceipt({
          orderNumber,
          type: orderType,
          table: tableNumber,
          items: cart,
          subtotal,
          discount: discountAmount,
          total: totalAmount,
          paymentMethod,
          createdAt: new Date().toLocaleTimeString(),
        });
        await loadPosData();
      }

      setCart([]);
      setTableNumber('');
      setCustomerName('');
      setCustomerPhone('');
      setOrderNotes('');
      setDiscountPct(0);
      setMobileCartOpen(false);
    } catch {
      persistQueue([...offlineQueue, qOrder]);
      notify('error', 'تعذر الإرسال المباشر — تم حفظ الطلب في قائمة الانتظار');
    } finally {
      setSubmitting(false);
    }
  };

  const currency = restaurant?.currency_code || 'USD';

  const cartPanel = (
    <div className="flex flex-col h-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl overflow-hidden">
      <div className="p-4 border-b border-[rgb(var(--line)/0.1)] space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-indigo-400" />
            <h2 className="text-sm font-black">الطلب الحالي ({totalCount})</h2>
          </div>
          {cart.length > 0 && (
            <button
              type="button"
              onClick={() => setCart([])}
              className="text-xs font-bold text-rose-400 hover:underline cursor-pointer"
            >
              تفريغ
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              ['dine_in', 'طاولة', Utensils],
              ['takeaway', 'سفري', Package],
              ['delivery', 'توصيل', Truck],
            ] as const
          ).map(([type, label, Icon]) => (
            <button
              key={type}
              type="button"
              onClick={() => setOrderType(type)}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                orderType === type
                  ? 'bg-indigo-600 text-white'
                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {orderType === 'dine_in' && (
          <input
            type="text"
            value={tableNumber}
            onChange={(e) => setTableNumber(e.target.value)}
            placeholder="رقم الطاولة (مثال: T-04)"
            className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs font-bold"
          />
        )}

        {orderType === 'delivery' && (
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="اسم الزبون"
              className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs"
            />
            <input
              type="tel"
              value={customerPhone}
              onChange={(e) => setCustomerPhone(e.target.value)}
              placeholder="الهاتف"
              className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs"
            />
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2 min-h-[180px]">
        {cart.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center text-xs text-[rgb(var(--muted))] py-10">
            <Receipt className="w-8 h-8 mb-2 opacity-40" />
            <p>اضغط على أي طبق لإضافته للطلب</p>
          </div>
        ) : (
          cart.map((c, idx) => (
            <div
              key={`${c.menuItem.id}-${idx}`}
              className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-black">{c.name}</div>
                  <div className="text-[11px] text-[rgb(var(--muted))] tabular-nums">
                    {Number(c.menuItem.price).toFixed(2)} {currency}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => updateQty(idx, -c.quantity)}
                  aria-label="حذف العنصر"
                  className="p-1 text-rose-400 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel))] rounded-xl p-1">
                  <button
                    type="button"
                    onClick={() => updateQty(idx, -1)}
                    className="w-7 h-7 rounded-lg bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-6 text-center text-xs font-black tabular-nums">
                    {c.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateQty(idx, 1)}
                    className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
                <span className="text-xs font-black tabular-nums">
                  {(Number(c.menuItem.price) * c.quantity).toFixed(2)} {currency}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="p-4 border-t border-[rgb(var(--line)/0.1)] space-y-3 bg-[rgb(var(--panel-2)/0.5)]">
        <input
          type="text"
          value={orderNotes}
          onChange={(e) => setOrderNotes(e.target.value)}
          placeholder="ملاحظة للمطبخ (بدون حار، عاجل...)"
          className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs"
        />

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              ['cash', 'نقداً'],
              ['card', 'بطاقة'],
              ['transfer', 'تحويل'],
            ] as const
          ).map(([m, lbl]) => (
            <button
              key={m}
              type="button"
              onClick={() => setPaymentMethod(m)}
              className={`py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                paymentMethod === m
                  ? 'bg-emerald-600 text-white'
                  : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))]'
              }`}
            >
              {lbl}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between text-xs">
          <label className="inline-flex items-center gap-2 font-bold cursor-pointer">
            <input
              type="checkbox"
              checked={markAsPaid}
              onChange={(e) => setMarkAsPaid(e.target.checked)}
            />
            <span>تم الدفع</span>
          </label>
          <div className="flex items-center gap-1.5">
            <span className="text-[rgb(var(--muted))]">خصم %</span>
            <input
              type="number"
              min={0}
              max={100}
              value={discountPct}
              onChange={(e) => setDiscountPct(Number(e.target.value) || 0)}
              className="w-16 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-lg px-2 py-1 text-center font-bold tabular-nums"
            />
          </div>
        </div>

        <div className="space-y-1 text-xs pt-1 border-t border-[rgb(var(--line)/0.1)]">
          <div className="flex justify-between text-[rgb(var(--muted))]">
            <span>المجموع الفرعي</span>
            <span className="tabular-nums">
              {subtotal.toFixed(2)} {currency}
            </span>
          </div>
          {discountAmount > 0 && (
            <div className="flex justify-between text-emerald-400">
              <span>الخصم</span>
              <span className="tabular-nums">
                -{discountAmount.toFixed(2)} {currency}
              </span>
            </div>
          )}
          <div className="flex justify-between text-base font-black pt-1">
            <span>الإجمالي</span>
            <span className="tabular-nums text-indigo-400">
              {totalAmount.toFixed(2)} {currency}
            </span>
          </div>
        </div>

        <button
          type="button"
          disabled={cart.length === 0 || submitting}
          onClick={handleSubmitOrder}
          className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
        >
          {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>إرسال الطلب للمطبخ</span>
        </button>
      </div>
    </div>
  );

  return (
    <div
      dir={dir}
      className={`${theme === 'dark' ? 'dark' : ''} min-h-dvh bg-[rgb(var(--bg))] text-[rgb(var(--fg))]`}
    >
      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:244 245 248; --fg:10 12 20; --muted:92 100 112; --line:0 0 0; }
        .dark { --bg:5 6 10; --panel:11 13 20; --panel-2:15 17 25; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
      `}</style>

      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.1)] bg-[rgb(var(--bg)/0.95)] backdrop-blur-xl">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {restaurant?.logo_url && (
              <img
                src={restaurant.logo_url}
                alt={restaurant.name}
                className="w-9 h-9 rounded-xl object-cover border border-[rgb(var(--line)/0.14)]"
              />
            )}
            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black truncate">
                POS — {restaurant?.name || restaurantId}
              </h1>
              <div className="flex items-center gap-2 text-[11px] text-[rgb(var(--muted))]">
                <span className="inline-flex items-center gap-1">
                  <UserCheck className="w-3 h-3 text-indigo-400" />
                  <select
                    aria-label="الموظف"
                    value={selectedStaffId}
                    onChange={(e) => setSelectedStaffId(e.target.value)}
                    className="bg-transparent font-bold text-[rgb(var(--fg))] focus:outline-none"
                  >
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id} className="bg-[rgb(var(--panel))]">
                        {s.full_name} ({s.role})
                      </option>
                    ))}
                  </select>
                </span>
                {!isOnline && (
                  <span className="inline-flex items-center gap-1 text-amber-400 font-bold">
                    <WifiOff className="w-3 h-3" /> Offline
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {offlineQueue.length > 0 && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 text-xs font-black cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>مزامنة ({offlineQueue.length})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              aria-label="تبديل الوضع"
              className="w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-3 sm:px-6 py-4 pb-24 lg:pb-6 space-y-4">
        {feedback && (
          <div
            role="status"
            className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold border ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-400'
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

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Menu Area */}
          <section className="lg:col-span-8 space-y-3">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="ابحث عن طبق..."
                  className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl ps-10 pe-4 py-2.5 text-sm"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`px-4 py-2 rounded-2xl text-xs font-black whitespace-nowrap cursor-pointer ${
                  activeCategory === 'all'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] text-[rgb(var(--muted))]'
                }`}
              >
                الكل ({items.length})
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setActiveCategory(cat.id)}
                  className={`px-4 py-2 rounded-2xl text-xs font-black whitespace-nowrap cursor-pointer ${
                    activeCategory === cat.id
                      ? 'bg-indigo-600 text-white'
                      : 'bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] text-[rgb(var(--muted))]'
                  }`}
                >
                  {resolveCategoryTitle(cat, lang)}
                </button>
              ))}
            </div>

            {loading ? (
              <div className="bg-[rgb(var(--panel))] rounded-3xl p-12 flex items-center justify-center gap-2 text-xs text-[rgb(var(--muted))]">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                <span>جاري تحميل القائمة...</span>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {filteredItems.map((item) => {
                  const name = resolveItemName(item, lang);
                  const inCart = cart.find((c) => c.menuItem.id === item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => addToCart(item)}
                      className="group text-start rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/60 overflow-hidden flex flex-col transition cursor-pointer relative"
                    >
                      {inCart && (
                        <span className="absolute top-2 end-2 z-10 px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[10px] font-black shadow">
                          x{inCart.quantity}
                        </span>
                      )}
                      <div className="aspect-[4/3] w-full bg-[rgb(var(--panel-2))] overflow-hidden">
                        {item.image_url ? (
                          <img
                            src={item.image_url}
                            alt={name}
                            className="w-full h-full object-cover group-hover:scale-105 transition"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[rgb(var(--muted))]">
                            <Utensils className="w-6 h-6 opacity-40" />
                          </div>
                        )}
                      </div>
                      <div className="p-3 flex-1 flex flex-col justify-between gap-1.5">
                        <div className="text-xs sm:text-sm font-black line-clamp-2">
                          {name}
                        </div>
                        <div className="flex items-center justify-between text-xs font-black text-indigo-400 tabular-nums">
                          <span>
                            {item.price_label ||
                              `${Number(item.price).toFixed(2)} ${currency}`}
                          </span>
                          <span className="text-[10px] text-[rgb(var(--muted))]">
                            {item.preparation_time_minutes}m
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Recent orders strip */}
            {recentOrders.length > 0 && (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 space-y-2.5">
                <h3 className="text-xs font-black text-[rgb(var(--muted))]">
                  آخر الطلبات المسجلة
                </h3>
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {recentOrders.map((o) => (
                    <div
                      key={o.id}
                      className="shrink-0 rounded-2xl bg-[rgb(var(--panel-2))] px-3.5 py-2 text-xs space-y-0.5"
                    >
                      <div className="font-black tabular-nums">
                        #{o.order_number}{' '}
                        {o.table_number ? `• ${o.table_number}` : ''}
                      </div>
                      <div className="text-[10px] text-[rgb(var(--muted))] uppercase">
                        {o.status} • {Number(o.total_amount).toFixed(2)}{' '}
                        {currency}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Cart Sidebar (Desktop/Tablet) */}
          <aside className="hidden lg:block lg:col-span-4 lg:sticky lg:top-20 h-[calc(100dvh-6.5rem)]">
            {cartPanel}
          </aside>
        </div>
      </main>

      {/* Mobile Bottom Checkout Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 p-3 bg-[rgb(var(--bg)/0.95)] backdrop-blur-xl border-t border-[rgb(var(--line)/0.12)]">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="w-full py-3.5 px-4 rounded-2xl bg-indigo-600 text-white font-black text-sm flex items-center justify-between cursor-pointer"
        >
          <span>عرض الطلب ({totalCount})</span>
          <span className="tabular-nums">
            {totalAmount.toFixed(2)} {currency}
          </span>
        </button>
      </div>

      {/* Mobile Cart Drawer */}
      {mobileCartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end"
          onClick={() => setMobileCartOpen(false)}
        >
          <div
            className="w-full h-[88dvh] relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setMobileCartOpen(false)}
              aria-label="إغلاق"
              className="absolute top-3 end-3 z-10 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            {cartPanel}
          </div>
        </div>
      )}

      {/* Quick Receipt Modal */}
      {lastReceipt && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setLastReceipt(null)}
        >
          <div
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-sm w-full p-5 space-y-3 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">
                إيصال الطلب #{lastReceipt.orderNumber}
              </h3>
              <button
                type="button"
                onClick={() => setLastReceipt(null)}
                className="p-1 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-[rgb(var(--muted))]">
              {lastReceipt.type}{' '}
              {lastReceipt.table ? `• ${lastReceipt.table}` : ''} •{' '}
              {lastReceipt.createdAt}
            </div>
            <div className="divide-y divide-[rgb(var(--line)/0.1)] border-y border-[rgb(var(--line)/0.1)] py-2 space-y-1.5">
              {lastReceipt.items.map((it, i) => (
                <div key={i} className="flex justify-between pt-1.5">
                  <span>
                    {it.quantity} × {it.name}
                  </span>
                  <span className="tabular-nums font-bold">
                    {(Number(it.menuItem.price) * it.quantity).toFixed(2)}{' '}
                    {currency}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex justify-between text-sm font-black">
              <span>الإجمالي</span>
              <span className="tabular-nums">
                {lastReceipt.total.toFixed(2)} {currency}
              </span>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="flex-1 py-2.5 rounded-xl bg-[rgb(var(--panel-2))] font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" /> طباعة
              </button>
              <button
                type="button"
                onClick={() => setLastReceipt(null)}
                className="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white font-black cursor-pointer"
              >
                تم
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}