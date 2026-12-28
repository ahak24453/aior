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
  Lock,
  Eye,
  ArrowUpDown,
  BellRing,
  LayoutGrid,
  Printer,
  Check,
} from 'lucide-react';

import {
  applyDocumentLanguage,
  DEFAULT_LANGUAGE,
  getLanguageDirection,
  normalizeAppLanguage,
  useManagedLanguage,
  type AppLanguage,
  type LanguageTarget,
  type SupabaseLikeClient,
} from '@/components/language';

import {
  buildOrderPrintJobs,
  dispatchInvoicePrint,
  dispatchOrderTickets,
  type BillAudience,
  type InvoicePayload,
  type OrderItemForPrint,
  type PrinterConfigPayload,
} from '@/lib/print-client';

type OrderType = 'dine_in' | 'takeaway' | 'delivery';
type OrdersSortMode = 'updated_at' | 'table_number';
type PrinterSection = 'kitchen' | 'bar' | 'cashier' | 'grill' | 'bakery';

interface RestaurantRow {
  id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  currency_code: string;
  preferred_language: AppLanguage;
  timezone: string;
  has_company_delivery: boolean;
  delivery_platform_name: string | null;
  accepts_whatsapp_orders: boolean;
  is_active: boolean;
  grace_period_started_at?: string | null;
  tax_rate_percent?: number | null;
  trn_number?: string | null;
}

interface RestaurantPrinterRow extends PrinterConfigPayload {
  id: string;
  restaurant_id: string;
  name: string;
  section: PrinterSection;
  connection_type: 'tcp' | 'usb' | 'network_share';
  host: string | null;
  port: number;
  system_printer_name: string | null;
  paper_width_mm: 58 | 80;
  chars_per_line: number;
  encoding: string;
  cut_paper: boolean;
  is_active: boolean;
  is_default_for_section: boolean;
  prints_bills?: boolean;
  bill_audience?: BillAudience;
}

interface MenuItemPrinterLinkRow {
  menu_item_id: string;
  printer_id: string;
  copies: number;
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
  target_audience?: 'everyone' | 'new_customers' | 'returning_customers';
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
  role:
    | 'chef'
    | 'waiter'
    | 'cashier'
    | 'bar'
    | 'hostess'
    | 'manager'
    | 'delivery_driver'
    | 'cleaner';
  username: string;
  password_plain: string;
  preferred_language?: AppLanguage;
}

interface OrderRow {
  id: string;
  restaurant_id: string;
  staff_id: string | null;
  order_number: number;
  order_type: OrderType;
  table_number: string | null;
  guests_count?: number | null;
  delivery_platform?: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  status: string;
  payment_status: string;
  payment_method: string | null;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  tip_amount?: number | null;
  total_amount: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface OrderItemRow {
  id: string;
  order_id: string;
  restaurant_id: string;
  menu_item_id: string | null;
  item_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  notes: string | null;
  created_at?: string;
}

interface CartItem {
  menuItem: MenuItemRow;
  name: string;
  quantity: number;
  notes: string;
  effectiveUnitPrice: number;
  discountPercent: number;
}

interface QueuedOrderItem {
  menu_item_id: string;
  item_name: string;
  unit_price: number;
  quantity: number;
  line_total: number;
  notes: string | null;
  printer_targets?: string[] | null;
}

interface QueuedOrder {
  clientId: string;
  existingOrderId?: string | null;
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
  items: QueuedOrderItem[];
  createdAt: string;
}

const SECTION_LABELS: Record<PrinterSection, string> = {
  kitchen: 'Kitchen',
  bar: 'Bar',
  cashier: 'Cashier',
  grill: 'Grill',
  bakery: 'Bakery',
};

const POS_LABELS = {
  ar: {
    activeOrders: 'الطلبات النشطة',
    readyOrders: 'Ready',
    newOrder: 'New Order',
    noActiveOrders: 'لا توجد طلبات لليوم مطابقة للطاولات المحددة',
    chooseType: 'اختر نوع الطلب',
    dineIn: 'داخل المطعم',
    takeaway: 'سفري',
    delivery: 'توصيل',
    assignedTablesBtn: 'Assigned Tables',
    assignedTableModalTitle: 'Assigned Table',
    assignedBillPrinterBtn: 'Assigned Bill Printer',
    assignedBillPrinterTitle: 'اختيار طابعة الفواتير للنادل',
    assignedBillPrinterHint:
      'تظهر فقط الطابعات النشطة المفعّلة لطباعة الفواتير والموجهة للنادل (waiter أو both).',
    noWaiterBillPrinters:
      'لا توجد طابعة فواتير مخصصة للنادل حالياً. فعّل Prints Bills و Bill Recipient (Waiter / Both) من إعدادات المطعم.',
    selectPrinterAction: 'اختيار',
    selectedLabel: 'محددة',
    tableNumber: 'رقم الطاولة',
    guestsCount: 'عدد الزبناء',
    customerName: 'اسم الزبون',
    customerPhone: 'رقم الهاتف',
    deliveryPlatform: 'شركة التوصيل',
    start: 'Start',
    back: 'Back',
    categoriesTitle: 'الفئات',
    searchPlaceholder: 'ابحث عن منتج...',
    quantity: 'الكمية',
    itemNotePlaceholder: 'ملاحظة للمطبخ (مثلاً: بدون سكر...)',
    confirmOrder: 'Confirm Order',
    confirmedBtn: 'Confirmed',
    currentOrder: 'Current Order',
    emptyCart: 'لا توجد منتجات جديدة في الطلب الحالي',
    sendToProcess: 'Send to process the order',
    addMoreItems: 'Add items',
    printBill: 'Print Bill',
    billPrinted: 'تم إرسال الفاتورة إلى طابعة النادل',
    billPrintFallback: 'تعذر الوصول لوكيل الطباعة — تم فتح الفاتورة للطباعة',
    sentItemsLocked: 'منتجات مرسلة للمطبخ',
    unpaidAddAllowed: 'الطلب غير مدفوع — يمكنك إضافة منتجات جديدة',
    table: 'طاولة',
    sync: 'مزامنة',
    orderSent: 'تم إرسال الطلب وطباعة التذاكر بنجاح',
    orderSentPrintWarn: 'تم إرسال الطلب، لكن بعض الطابعات لم تستجب',
    queuedOffline: 'تم حفظ الطلب محلياً للمزامنة',
    staffAuthTitle: 'تأكيد هوية الموظف',
    staffPasswordPlaceholder: 'أدخل كلمة السر',
    wrongPassword: 'كلمة السر غير صحيحة',
    unlockStaff: 'تأكيد الدخول',
    orderDetails: 'Order Details',
    sortByUpdated: 'حسب آخر تعديل',
    sortByTable: 'حسب أرقام الطاولات',
    rangeFrom: 'من طاولة',
    rangeTo: 'إلى طاولة',
    addRange: 'إضافة المجال',
    singleTable: 'طاولة إضافية (مثلاً 55 أو 68)',
    addTable: 'إضافة',
    clearTables: 'مسح الكل',
    selectedTablesHint: 'اختر الطاولات ثم اضغط Confirmed لعرض طلباتها فقط.',
    allUnpaidFilter: 'كل غير المدفوعة',
    showAllTablesFilter: 'عرض الكل',
    pageUnavailable: 'هذه الصفحة غير متاحة حالياً. يرجى المحاولة لاحقاً.',
  },
  en: {
    activeOrders: 'Active Orders',
    readyOrders: 'Ready',
    newOrder: 'New Order',
    noActiveOrders: 'No orders today match the assigned tables',
    chooseType: 'Select order type',
    dineIn: 'Dine-in',
    takeaway: 'Takeaway',
    delivery: 'Delivery',
    assignedTablesBtn: 'Assigned Tables',
    assignedTableModalTitle: 'Assigned Table',
    assignedBillPrinterBtn: 'Assigned Bill Printer',
    assignedBillPrinterTitle: 'Assigned Bill Printer',
    assignedBillPrinterHint:
      'Only active printers with Prints Bills enabled for Waiter (waiter or both) are shown.',
    noWaiterBillPrinters:
      'No waiter bill printer configured. Enable Prints Bills and Waiter/Both in Restaurant Settings.',
    selectPrinterAction: 'Select',
    selectedLabel: 'Selected',
    tableNumber: 'Table number',
    guestsCount: 'Guests count',
    customerName: 'Customer name',
    customerPhone: 'Phone number',
    deliveryPlatform: 'Delivery provider',
    start: 'Start',
    back: 'Back',
    categoriesTitle: 'Categories',
    searchPlaceholder: 'Search items...',
    quantity: 'Quantity',
    itemNotePlaceholder: 'Kitchen note (e.g. no sugar...)',
    confirmOrder: 'Confirm Order',
    confirmedBtn: 'Confirmed',
    currentOrder: 'Current Order',
    emptyCart: 'No new items in current order',
    sendToProcess: 'Send to process the order',
    addMoreItems: 'Add items',
    printBill: 'Print Bill',
    billPrinted: 'Bill sent to assigned waiter printer',
    billPrintFallback: 'Print agent unreachable — opened browser print',
    sentItemsLocked: 'Sent to kitchen',
    unpaidAddAllowed: 'Order is unpaid — You can add new items',
    table: 'Table',
    sync: 'Sync',
    orderSent: 'Order sent and tickets dispatched',
    orderSentPrintWarn: 'Order sent, but some printers did not respond',
    queuedOffline: 'Saved offline for sync',
    staffAuthTitle: 'Staff Password Required',
    staffPasswordPlaceholder: 'Enter password',
    wrongPassword: 'Incorrect password',
    unlockStaff: 'Confirm',
    orderDetails: 'Order Details',
    sortByUpdated: 'Last updated',
    sortByTable: 'Table numbers',
    rangeFrom: 'From table',
    rangeTo: 'To table',
    addRange: 'Add range',
    singleTable: 'Extra table (e.g. 55, 68)',
    addTable: 'Add',
    clearTables: 'Clear all',
    selectedTablesHint: 'Pick tables then click Confirmed to show only those tables.',
    allUnpaidFilter: 'All unpaid',
    showAllTablesFilter: 'Show all',
    pageUnavailable: 'This page is currently unavailable. Please try again later.',
  },
  fr: {
    activeOrders: 'Commandes actives',
    readyOrders: 'Ready',
    newOrder: 'New Order',
    noActiveOrders: "Aucune commande aujourd'hui pour les tables assignées",
    chooseType: 'Choisir le type',
    dineIn: 'Sur place',
    takeaway: 'À emporter',
    delivery: 'Livraison',
    assignedTablesBtn: 'Assigned Tables',
    assignedTableModalTitle: 'Assigned Table',
    assignedBillPrinterBtn: 'Assigned Bill Printer',
    assignedBillPrinterTitle: 'Imprimante de facture assignée',
    assignedBillPrinterHint:
      'Seules les imprimantes actives avec impression de factures pour serveur (waiter ou both) sont affichées.',
    noWaiterBillPrinters:
      'Aucune imprimante serveur configurée dans les paramètres du restaurant.',
    selectPrinterAction: 'Choisir',
    selectedLabel: 'Sélectionnée',
    tableNumber: 'Numéro de table',
    guestsCount: 'Nombre de clients',
    customerName: 'Nom du client',
    customerPhone: 'Téléphone',
    deliveryPlatform: 'Plateforme de livraison',
    start: 'Start',
    back: 'Back',
    categoriesTitle: 'Catégories',
    searchPlaceholder: 'Rechercher un produit...',
    quantity: 'Quantité',
    itemNotePlaceholder: 'Note cuisine...',
    confirmOrder: 'Confirm Order',
    confirmedBtn: 'Confirmed',
    currentOrder: 'Current Order',
    emptyCart: 'Aucun nouvel article',
    sendToProcess: 'Send to process the order',
    addMoreItems: 'Add items',
    printBill: 'Print Bill',
    billPrinted: 'Facture envoyée à l’imprimante serveur',
    billPrintFallback: 'Agent indisponible — impression navigateur ouverte',
    sentItemsLocked: 'Envoyés en cuisine',
    unpaidAddAllowed: 'Commande non payée — Ajout autorisé',
    table: 'Table',
    sync: 'Sync',
    orderSent: 'Commande envoyée et tickets imprimés',
    orderSentPrintWarn: 'Commande envoyée, certaines imprimantes ont échoué',
    queuedOffline: 'Enregistré hors ligne',
    staffAuthTitle: 'Mot de passe employé',
    staffPasswordPlaceholder: 'Mot de passe',
    wrongPassword: 'Mot de passe incorrect',
    unlockStaff: 'Valider',
    orderDetails: 'Order Details',
    sortByUpdated: 'Dernière mise à jour',
    sortByTable: 'Numéros de table',
    rangeFrom: 'De la table',
    rangeTo: 'À la table',
    addRange: 'Ajouter plage',
    singleTable: 'Table supp. (ex. 55, 68)',
    addTable: 'Ajouter',
    clearTables: 'Tout effacer',
    selectedTablesHint: 'Sélectionnez des tables puis cliquez sur Confirmed.',
    allUnpaidFilter: 'Toutes non payées',
    showAllTablesFilter: 'Tout afficher',
    pageUnavailable: 'Cette page est actuellement indisponible. Veuillez réessayer plus tard.',
  },
  es: {
    activeOrders: 'Pedidos activos',
    readyOrders: 'Ready',
    newOrder: 'New Order',
    noActiveOrders: 'Sin pedidos hoy para las mesas asignadas',
    chooseType: 'Tipo de pedido',
    dineIn: 'En local',
    takeaway: 'Para llevar',
    delivery: 'Entrega',
    assignedTablesBtn: 'Assigned Tables',
    assignedTableModalTitle: 'Assigned Table',
    assignedBillPrinterBtn: 'Assigned Bill Printer',
    assignedBillPrinterTitle: 'Impresora de cuenta asignada',
    assignedBillPrinterHint:
      'Solo se muestran impresoras activas con cuentas habilitadas para camarero (waiter o both).',
    noWaiterBillPrinters:
      'No hay impresora de cuentas para camarero configurada.',
    selectPrinterAction: 'Seleccionar',
    selectedLabel: 'Seleccionada',
    tableNumber: 'Mesa',
    guestsCount: 'Comensales',
    customerName: 'Nombre',
    customerPhone: 'Teléfono',
    deliveryPlatform: 'Plataforma de entrega',
    start: 'Start',
    back: 'Back',
    categoriesTitle: 'Categorías',
    searchPlaceholder: 'Buscar...',
    quantity: 'Cantidad',
    itemNotePlaceholder: 'Nota cocina...',
    confirmOrder: 'Confirm Order',
    confirmedBtn: 'Confirmed',
    currentOrder: 'Current Order',
    emptyCart: 'Sin artículos nuevos',
    sendToProcess: 'Send to process the order',
    addMoreItems: 'Add items',
    printBill: 'Print Bill',
    billPrinted: 'Cuenta enviada a la impresora asignada',
    billPrintFallback: 'Agente no disponible — impresión abierta',
    sentItemsLocked: 'Enviados a cocina',
    unpaidAddAllowed: 'Pedido sin pagar — Puedes añadir artículos',
    table: 'Mesa',
    sync: 'Sync',
    orderSent: 'Pedido enviado y tickets impresos',
    orderSentPrintWarn: 'Pedido enviado, algunas impresoras fallaron',
    queuedOffline: 'Guardado sin conexión',
    staffAuthTitle: 'Contraseña del empleado',
    staffPasswordPlaceholder: 'Contraseña',
    wrongPassword: 'Contraseña incorrecta',
    unlockStaff: 'Confirmar',
    orderDetails: 'Order Details',
    sortByUpdated: 'Última actualización',
    sortByTable: 'Números de mesa',
    rangeFrom: 'Desde mesa',
    rangeTo: 'Hasta mesa',
    addRange: 'Añadir rango',
    singleTable: 'Mesa extra (ej. 55, 68)',
    addTable: 'Añadir',
    clearTables: 'Limpiar',
    selectedTablesHint: 'Elige mesas y pulsa Confirmed para mostrarlas.',
    allUnpaidFilter: 'Todos sin pagar',
    showAllTablesFilter: 'Mostrar todo',
    pageUnavailable: 'Esta página no está disponible actualmente. Inténtalo más tarde.',
  },
  ru: {
    activeOrders: 'Активные заказы',
    readyOrders: 'Ready',
    newOrder: 'New Order',
    noActiveOrders: 'Сегодня нет заказов для назначенных столов',
    chooseType: 'Тип заказа',
    dineIn: 'В зале',
    takeaway: 'С собой',
    delivery: 'Доставка',
    assignedTablesBtn: 'Assigned Tables',
    assignedTableModalTitle: 'Assigned Table',
    assignedBillPrinterBtn: 'Assigned Bill Printer',
    assignedBillPrinterTitle: 'Назначенный принтер счетов',
    assignedBillPrinterHint:
      'Показаны только активные принтеры счетов для официанта (waiter или both).',
    noWaiterBillPrinters:
      'Принтер счетов для официанта не настроен.',
    selectPrinterAction: 'Выбрать',
    selectedLabel: 'Выбран',
    tableNumber: 'Стол',
    guestsCount: 'Гостей',
    customerName: 'Имя',
    customerPhone: 'Телефон',
    deliveryPlatform: 'Служба доставки',
    start: 'Start',
    back: 'Back',
    categoriesTitle: 'Категории',
    searchPlaceholder: 'Поиск...',
    quantity: 'Количество',
    itemNotePlaceholder: 'Заметка...',
    confirmOrder: 'Confirm Order',
    confirmedBtn: 'Confirmed',
    currentOrder: 'Current Order',
    emptyCart: 'Нет новых блюд',
    sendToProcess: 'Send to process the order',
    addMoreItems: 'Add items',
    printBill: 'Print Bill',
    billPrinted: 'Чек отправлен на принтер официанта',
    billPrintFallback: 'Агент недоступен — открыта печать в браузере',
    sentItemsLocked: 'Отправлено на кухню',
    unpaidAddAllowed: 'Не оплачен — можно добавлять блюда',
    table: 'Стол',
    sync: 'Синхр.',
    orderSent: 'Заказ отправлен и чеки напечатаны',
    orderSentPrintWarn: 'Заказ отправлен, но часть принтеров не ответила',
    queuedOffline: 'Сохранено офлайн',
    staffAuthTitle: 'Пароль сотрудника',
    staffPasswordPlaceholder: 'Введите пароль',
    wrongPassword: 'Неверный пароль',
    unlockStaff: 'Подтвердить',
    orderDetails: 'Order Details',
    sortByUpdated: 'По обновлению',
    sortByTable: 'По номерам столов',
    rangeFrom: 'От стола',
    rangeTo: 'До стола',
    addRange: 'Добавить диапазон',
    singleTable: 'Доп. стол (напр. 55, 68)',
    addTable: 'Добавить',
    clearTables: 'Очистить',
    selectedTablesHint: 'Выберите столы и нажмите Confirmed.',
    allUnpaidFilter: 'Все неоплаченные',
    showAllTablesFilter: 'Показать все',
    pageUnavailable: 'Эта страница сейчас недоступна. Повторите попытку позже.',
  },
} as const;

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

function isUuid(v: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    v.trim()
  );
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

function getTimePartsInTimeZone(
  date: Date,
  timeZone: string
): { dayKey: string; hhmm: string } {
  const tz = safeTimeZone(timeZone);
  const weekdayShort = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'short',
  })
    .format(date)
    .toLowerCase()
    .slice(0, 3);
  const dayMap: Record<string, string> = {
    sun: 'sun',
    mon: 'mon',
    tue: 'tue',
    wed: 'wed',
    thu: 'thu',
    fri: 'fri',
    sat: 'sat',
  };
  const hmParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const hh = hmParts.find((p) => p.type === 'hour')?.value || '00';
  const mm = hmParts.find((p) => p.type === 'minute')?.value || '00';
  return { dayKey: dayMap[weekdayShort] || 'sun', hhmm: `${hh}:${mm}` };
}

function resolveItemName(item: MenuItemRow, lang: AppLanguage): string {
  const tr = item.translations || {};
  return (
    tr[lang]?.name?.trim() ||
    tr.en?.name?.trim() ||
    tr.ar?.name?.trim() ||
    item.category_key ||
    'Item'
  );
}

function resolveCategoryTitle(cat: MenuCategoryRow, lang: AppLanguage): string {
  const tMap = cat.title_i18n || {};
  return (
    tMap[lang]?.trim() ||
    tMap.en?.trim() ||
    tMap.ar?.trim() ||
    cat.category_key
  );
}

function isPromotionActiveNow(
  promo: PromotionRow,
  now: Date,
  timeZone: string
): boolean {
  if (!promo.is_active) return false;
  const todayStr = getDateKeyInTimeZone(now, timeZone);
  if (promo.starts_at && todayStr < promo.starts_at) return false;
  if (promo.ends_at && todayStr > promo.ends_at) return false;

  if (promo.schedule_mode === 'custom') {
    const { dayKey, hhmm } = getTimePartsInTimeZone(now, timeZone);
    if (promo.active_days?.length && !promo.active_days.includes(dayKey)) {
      return false;
    }
    if (promo.start_time && promo.end_time) {
      if (
        hhmm < promo.start_time.slice(0, 5) ||
        hhmm > promo.end_time.slice(0, 5)
      ) {
        return false;
      }
    }
  }
  return true;
}

function normalizeTableKey(val: string | null | undefined): string {
  return (val || '').trim().toLowerCase();
}

function compareTableNumbers(a: string | null, b: string | null): number {
  const sa = (a || '').trim();
  const sb = (b || '').trim();
  if (!sa && !sb) return 0;
  if (!sa) return 1;
  if (!sb) return -1;
  return sa.localeCompare(sb, undefined, { numeric: true, sensitivity: 'base' });
}

function isWaiterBillPrinter(p: RestaurantPrinterRow): boolean {
  if (!p.is_active) return false;
  if (p.prints_bills !== true) return false;
  return p.bill_audience === 'waiter' || p.bill_audience === 'both';
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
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

export default function StaffPosPage() {
  const params = useParams<{ ID?: string; id?: string }>();
  const pathname = usePathname();
  const router = useRouter();

  const routeParam = useMemo(() => {
    const raw = params?.ID ?? params?.id;
    if (typeof raw === 'string' && raw.trim()) return decodeURIComponent(raw.trim());
    const match = (pathname || '').match(/\/staff\/([^/]+)/i);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.ID, params?.id, pathname]);

  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const restaurantId = restaurant?.id || (isUuid(routeParam) ? routeParam : '');

  const [printers, setPrinters] = useState<RestaurantPrinterRow[]>([]);
  const [printerLinks, setPrinterLinks] = useState<MenuItemPrinterLinkRow[]>([]);
  const [selectedBillPrinterId, setSelectedBillPrinterId] = useState<string>('');
  const [billPrinterModalOpen, setBillPrinterModalOpen] = useState<boolean>(false);
  const [printingBill, setPrintingBill] = useState<boolean>(false);

  const [staffList, setStaffList] = useState<StaffOption[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const activeStaff = useMemo(
    () => staffList.find((s) => s.id === selectedStaffId) || null,
    [staffList, selectedStaffId]
  );

  const supabaseClient = useMemo(
    () => getSupabaseClient() as unknown as SupabaseLikeClient | null,
    []
  );

  const staffLanguageTarget = useMemo<LanguageTarget>(() => {
    if (activeStaff) {
      return {
        scope: 'staff',
        recordId: activeStaff.id,
        username: activeStaff.username,
      };
    }
    return {
      scope: 'restaurant',
      recordId: restaurantId || routeParam || null,
    };
  }, [activeStaff, restaurantId, routeParam]);

  const initialManagedDbLanguage = useMemo<AppLanguage | null>(() => {
    if (activeStaff?.preferred_language) {
      return normalizeAppLanguage(activeStaff.preferred_language);
    }
    if (restaurant?.preferred_language) {
      return normalizeAppLanguage(restaurant.preferred_language);
    }
    return null;
  }, [activeStaff?.preferred_language, restaurant?.preferred_language]);

  const { language: managedLang, changeLanguage: changeManagedLanguage } =
    useManagedLanguage({
      supabase: supabaseClient,
      target: staffLanguageTarget,
      initialDbLanguage: initialManagedDbLanguage,
      askAdminOnOpen: false,
      syncDocument: true,
      syncGoogleTranslateCookie: false,
    });

  const lang: AppLanguage = useMemo(() => {
    if (activeStaff?.preferred_language) {
      return normalizeAppLanguage(activeStaff.preferred_language);
    }
    return normalizeAppLanguage(
      managedLang || restaurant?.preferred_language || DEFAULT_LANGUAGE
    );
  }, [activeStaff?.preferred_language, managedLang, restaurant?.preferred_language]);

  const dir = getLanguageDirection(lang);
  const t = POS_LABELS[lang] ?? POS_LABELS.en;

  useEffect(() => {
    applyDocumentLanguage(lang, { syncGoogleTranslateCookie: false });
  }, [lang]);

  const [pageUnavailable, setPageUnavailable] = useState<boolean>(false);
  const [theme, setTheme] = useState<'dark' | 'morning'>('dark');

  const [viewMode, setViewMode] = useState<'orders' | 'categories' | 'items'>(
    'orders'
  );
  const [onlyReadyMode, setOnlyReadyMode] = useState<boolean>(false);
  const [ordersSortMode, setOrdersSortMode] =
    useState<OrdersSortMode>('updated_at');
  const [newOrderModalOpen, setNewOrderModalOpen] = useState(false);

  const [assignedTables, setAssignedTables] = useState<string[]>([]);
  const [filterByAssignedTables, setFilterByAssignedTables] =
    useState<boolean>(false);
  const [tablesModalOpen, setTablesModalOpen] = useState(false);
  const [rangeFrom, setRangeFrom] = useState('1');
  const [rangeTo, setRangeTo] = useState('5');
  const [extraTableInput, setExtraTableInput] = useState('');

  const [pendingStaffSwitch, setPendingStaffSwitch] =
    useState<StaffOption | null>(null);
  const [staffPasswordInput, setStaffPasswordInput] = useState('');
  const [staffAuthError, setStaffAuthError] = useState('');

  const [categories, setCategories] = useState<MenuCategoryRow[]>([]);
  const [selectedCategory, setSelectedCategory] =
    useState<MenuCategoryRow | null>(null);
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);
  const [promoItems, setPromoItems] = useState<PromotionItemRow[]>([]);

  const [unpaidOrders, setUnpaidOrders] = useState<OrderRow[]>([]);
  const [readyOrdersPool, setReadyOrdersPool] = useState<OrderRow[]>([]);
  const [loadingReadyOrders, setLoadingReadyOrders] = useState<boolean>(false);

  const [editingOrder, setEditingOrder] = useState<OrderRow | null>(null);
  const [existingOrderItems, setExistingOrderItems] = useState<OrderItemRow[]>(
    []
  );

  const [detailOrder, setDetailOrder] = useState<{
    order: OrderRow;
    items: OrderItemRow[];
  } | null>(null);

  const [searchQuery, setSearchQuery] = useState<string>('');

  const [orderType, setOrderType] = useState<OrderType>('dine_in');
  const [tableNumber, setTableNumber] = useState<string>('');
  const [guestsCount, setGuestsCount] = useState<number>(2);
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [deliveryPlatform, setDeliveryPlatform] = useState<string>('');

  const [itemModal, setItemModal] = useState<{
    item: MenuItemRow;
    quantity: number;
    note: string;
  } | null>(null);

  const [currentOrderModalOpen, setCurrentOrderModalOpen] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [offlineQueue, setOfflineQueue] = useState<QueuedOrder[]>([]);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const scopeKey = `${restaurantId || routeParam}_${selectedStaffId || 'default'}`;
  const queueStorageKey = `pos_offline_queue_${restaurantId || routeParam}`;
  const tablesStorageKey = `pos_assigned_tables_${scopeKey}`;
  const billPrinterStorageKey = `pos_assigned_bill_printer_${scopeKey}`;

  const feedbackTimerRef = useRef<number | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const restaurantTimeZone = useMemo(
    () => safeTimeZone(restaurant?.timezone),
    [restaurant?.timezone]
  );

  const taxRatePercent = useMemo(
    () => Math.min(100, Math.max(0, Number(restaurant?.tax_rate_percent || 0))),
    [restaurant]
  );

  const trnNumber = useMemo(
    () => restaurant?.trn_number?.trim() || '',
    [restaurant]
  );

  const waiterBillPrinters = useMemo(
    () => printers.filter(isWaiterBillPrinter),
    [printers]
  );

  const selectedBillPrinter = useMemo(
    () => waiterBillPrinters.find((p) => p.id === selectedBillPrinterId) || null,
    [waiterBillPrinters, selectedBillPrinterId]
  );

  useEffect(() => {
    if (!restaurantId || typeof window === 'undefined') return;
    try {
      const savedId = localStorage.getItem(billPrinterStorageKey) || '';
      if (savedId && waiterBillPrinters.some((p) => p.id === savedId)) {
        setSelectedBillPrinterId(savedId);
        return;
      }
      const preferredDefault =
        waiterBillPrinters.find((p) => p.is_default_for_section) ||
        waiterBillPrinters[0] ||
        null;
      setSelectedBillPrinterId(preferredDefault?.id || '');
    } catch {
      setSelectedBillPrinterId(waiterBillPrinters[0]?.id || '');
    }
  }, [restaurantId, billPrinterStorageKey, waiterBillPrinters]);

  const handleSelectBillPrinter = useCallback(
    (printerId: string) => {
      setSelectedBillPrinterId(printerId);
      try {
        localStorage.setItem(billPrinterStorageKey, printerId);
      } catch {
        // ignore
      }
      setBillPrinterModalOpen(false);
    },
    [billPrinterStorageKey]
  );

  const computeAvailability = useCallback(
    (rest: RestaurantRow | null): boolean => {
      if (!rest) return true;
      const tz = safeTimeZone(rest.timezone);
      return (
        rest.is_active === false ||
        isDateOnOrAfterGraceStart(rest.grace_period_started_at, tz)
      );
    },
    []
  );

  useEffect(() => {
    if (!restaurant) return;
    const checkNow = () => {
      const nextUnavailable = computeAvailability(restaurant);
      setPageUnavailable(nextUnavailable);
      if (nextUnavailable) {
        setTablesModalOpen(false);
        setBillPrinterModalOpen(false);
        setPendingStaffSwitch(null);
        setNewOrderModalOpen(false);
        setItemModal(null);
        setCurrentOrderModalOpen(false);
        setDetailOrder(null);
      }
    };
    checkNow();
    const interval = window.setInterval(checkNow, 60_000);
    return () => window.clearInterval(interval);
  }, [restaurant, computeAvailability]);

  useEffect(() => {
    if (!restaurantId || typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(tablesStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const clean = parsed.map((x) => String(x).trim()).filter(Boolean);
          setAssignedTables(clean);
          setFilterByAssignedTables(clean.length > 0);
          return;
        }
      }
      setAssignedTables([]);
      setFilterByAssignedTables(false);
    } catch {
      setAssignedTables([]);
      setFilterByAssignedTables(false);
    }
  }, [restaurantId, tablesStorageKey]);

  const saveAssignedTables = useCallback(
    (next: string[]) => {
      const uniqueSorted = Array.from(
        new Set(next.map((tVal) => tVal.trim()).filter(Boolean))
      ).sort((a, b) => compareTableNumbers(a, b));
      setAssignedTables(uniqueSorted);
      try {
        localStorage.setItem(tablesStorageKey, JSON.stringify(uniqueSorted));
      } catch {
        // ignore
      }
    },
    [tablesStorageKey]
  );

  const handleAddRangeTables = () => {
    const startNum = parseInt(rangeFrom.replace(/\D+/g, ''), 10);
    const endNum = parseInt(rangeTo.replace(/\D+/g, ''), 10);
    if (!Number.isFinite(startNum) || !Number.isFinite(endNum)) return;
    const minN = Math.min(startNum, endNum);
    const maxN = Math.min(500, Math.max(startNum, endNum));
    const added: string[] = [];
    for (let n = minN; n <= maxN; n++) added.push(String(n));
    saveAssignedTables([...assignedTables, ...added]);
  };

  const handleAddSingleTable = () => {
    const val = extraTableInput.trim();
    if (!val) return;
    saveAssignedTables([...assignedTables, val]);
    setExtraTableInput('');
  };

  const handleConfirmAssignedTables = () => {
    setFilterByAssignedTables(assignedTables.length > 0);
    setTablesModalOpen(false);
  };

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

  const fetchReadyOrdersFromDb = useCallback(
    async (targetRestaurantId: string, timeZone: string) => {
      const supabase = getSupabaseClient();
      if (!supabase || !targetRestaurantId) return;
      setLoadingReadyOrders(true);
      try {
        const { data, error } = await supabase
          .from('orders')
          .select('*')
          .eq('restaurant_id', targetRestaurantId)
          .eq('status', 'ready')
          .order('updated_at', { ascending: false });

        if (error) return;
        const todayKey = getDateKeyInTimeZone(new Date(), timeZone);
        const rows = ((data ?? []) as OrderRow[]).filter(
          (o) =>
            o.status === 'ready' &&
            getDateKeyInTimeZone(o.created_at, timeZone) === todayKey
        );
        setReadyOrdersPool(rows);
      } finally {
        setLoadingReadyOrders(false);
      }
    },
    []
  );

  const loadData = useCallback(async () => {
    if (!routeParam) {
      setLoading(false);
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const restQuery = supabase
        .from('restaurants')
        .select(
          'id, slug, name, logo_url, currency_code, preferred_language, timezone, has_company_delivery, delivery_platform_name, accepts_whatsapp_orders, is_active, grace_period_started_at, tax_rate_percent, trn_number'
        );

      const restRes = isUuid(routeParam)
        ? await restQuery.eq('id', routeParam).maybeSingle()
        : await restQuery.eq('slug', routeParam).maybeSingle();

      const restRow = (restRes.data as RestaurantRow | null) ?? null;
      if (!restRow) {
        setRestaurant(null);
        setPageUnavailable(true);
        setLoading(false);
        return;
      }

      const unavailable = computeAvailability(restRow);
      setPageUnavailable(unavailable);

      const resolvedId = restRow.id;
      setRestaurant(restRow);
      setDeliveryPlatform(restRow.delivery_platform_name?.trim() || '');

      if (unavailable) {
        setLoading(false);
        return;
      }

      const [
        catRes,
        itemRes,
        staffRes,
        promoRes,
        ordersRes,
        readyRes,
        printersRes,
      ] = await Promise.all([
        supabase
          .from('menu_categories')
          .select('*')
          .eq('restaurant_id', resolvedId)
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('menu_items')
          .select('*')
          .eq('restaurant_id', resolvedId)
          .eq('is_available', true)
          .order('sort_order', { ascending: true }),
        supabase
          .from('restaurant_staff')
          .select(
            'id, full_name, role, username, password_plain, preferred_language'
          )
          .eq('restaurant_id', resolvedId)
          .eq('is_active', true)
          .order('full_name', { ascending: true }),
        supabase
          .from('restaurant_promotions')
          .select('*')
          .eq('restaurant_id', resolvedId)
          .eq('is_active', true),
        supabase
          .from('orders')
          .select('*')
          .eq('restaurant_id', resolvedId)
          .neq('payment_status', 'paid')
          .order('updated_at', { ascending: false }),
        supabase
          .from('orders')
          .select('*')
          .eq('restaurant_id', resolvedId)
          .eq('status', 'ready')
          .order('updated_at', { ascending: false }),
        supabase
          .from('restaurant_printers')
          .select(
            'id, restaurant_id, name, section, connection_type, host, port, system_printer_name, paper_width_mm, chars_per_line, encoding, cut_paper, is_active, is_default_for_section, prints_bills, bill_audience'
          )
          .eq('restaurant_id', resolvedId)
          .eq('is_active', true),
      ]);

      const activePrinters = (printersRes.data ?? []) as RestaurantPrinterRow[];
      setPrinters(activePrinters);

      const loadedItems = ((itemRes.data ?? []) as MenuItemRow[]).filter(
        (it) => it.is_available === true
      );
      setCategories((catRes.data ?? []) as MenuCategoryRow[]);
      setItems(loadedItems);

      if (loadedItems.length > 0 && activePrinters.length > 0) {
        const activePrinterIds = new Set(activePrinters.map((p) => p.id));
        const { data: linkRows } = await supabase
          .from('menu_item_printers')
          .select('menu_item_id, printer_id, copies')
          .in(
            'menu_item_id',
            loadedItems.map((i) => i.id)
          );

        const validLinks = ((linkRows ?? []) as MenuItemPrinterLinkRow[]).filter(
          (lk) => activePrinterIds.has(lk.printer_id)
        );
        setPrinterLinks(validLinks);
      } else {
        setPrinterLinks([]);
      }

      const allStaff = (staffRes.data ?? []) as StaffOption[];
      const waiterRows = allStaff.filter((s) => s.role === 'waiter');
      const staffRows = waiterRows.length > 0 ? waiterRows : allStaff;
      setStaffList(staffRows);

      const currentStaff =
        staffRows.find((s) => s.id === selectedStaffId) || staffRows[0] || null;
      if (currentStaff && !selectedStaffId) {
        setSelectedStaffId(currentStaff.id);
      }

      const effectiveLang = normalizeAppLanguage(
        currentStaff?.preferred_language || restRow.preferred_language
      );
      applyDocumentLanguage(effectiveLang, { syncGoogleTranslateCookie: false });

      const promoRows = (promoRes.data ?? []) as PromotionRow[];
      setPromotions(promoRows);

      if (promoRows.length > 0) {
        const { data: piRows } = await supabase
          .from('restaurant_promotion_items')
          .select('promotion_id, menu_item_id')
          .in(
            'promotion_id',
            promoRows.map((p) => p.id)
          );
        setPromoItems((piRows ?? []) as PromotionItemRow[]);
      } else {
        setPromoItems([]);
      }

      const restaurantTz = safeTimeZone(restRow.timezone);
      const todayKey = getDateKeyInTimeZone(new Date(), restaurantTz);

      const unpaidTodayRows = ((ordersRes.data ?? []) as OrderRow[]).filter(
        (o) =>
          o.payment_status !== 'paid' &&
          o.status !== 'cancelled' &&
          getDateKeyInTimeZone(o.created_at, restaurantTz) === todayKey
      );
      setUnpaidOrders(unpaidTodayRows);

      const readyTodayRows = ((readyRes.data ?? []) as OrderRow[]).filter(
        (o) =>
          o.status === 'ready' &&
          getDateKeyInTimeZone(o.created_at, restaurantTz) === todayKey
      );
      setReadyOrdersPool(readyTodayRows);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Error loading POS'
      );
    } finally {
      setLoading(false);
    }
  }, [routeParam, selectedStaffId, notify, computeAvailability]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!restaurantId || pageUnavailable) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`pos-ready-orders-${restaurantId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'orders',
          filter: `restaurant_id=eq.${restaurantId}`,
        },
        () => {
          void fetchReadyOrdersFromDb(restaurantId, restaurantTimeZone);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [restaurantId, pageUnavailable, restaurantTimeZone, fetchReadyOrdersFromDb]);

  const dispatchOrderToLinkedPrinters = useCallback(
    async (params: {
      qOrder: QueuedOrder;
      orderNumberLabel: string;
    }): Promise<{ ok: boolean; errors: string[] }> => {
      const { qOrder, orderNumberLabel } = params;
      const orderItemsForPrint: OrderItemForPrint[] = qOrder.items.map((it) => ({
        menu_item_id: it.menu_item_id,
        name: it.item_name,
        quantity: it.quantity,
        unit_price: it.unit_price,
        notes: it.notes,
        printer_targets: it.printer_targets ?? ['kitchen'],
      }));

      const jobs = buildOrderPrintJobs({
        printers,
        links: printerLinks,
        orderItems: orderItemsForPrint,
      });

      if (jobs.length === 0) {
        return { ok: true, errors: [] };
      }

      const tableLabel =
        qOrder.order_type === 'dine_in'
          ? `${t.table} ${qOrder.table_number || '-'}`
          : qOrder.order_type === 'delivery'
            ? qOrder.delivery_platform || t.delivery
            : qOrder.customer_name || t.takeaway;

      return dispatchOrderTickets({
        restaurantName: restaurant?.name || 'Restaurant',
        orderNumber: orderNumberLabel,
        tableLabel,
        jobs,
      });
    },
    [printers, printerLinks, restaurant?.name, t.table, t.delivery, t.takeaway]
  );

  const handleStaffSelectChange = (nextStaffId: string) => {
    if (nextStaffId === selectedStaffId) return;
    const target = staffList.find((s) => s.id === nextStaffId);
    if (!target) return;
    setPendingStaffSwitch(target);
    setStaffPasswordInput('');
    setStaffAuthError('');
  };

  const confirmStaffSwitch = async () => {
    if (!pendingStaffSwitch) return;
    if (staffPasswordInput !== pendingStaffSwitch.password_plain) {
      setStaffAuthError(t.wrongPassword);
      return;
    }
    const nextLang = normalizeAppLanguage(
      pendingStaffSwitch.preferred_language || restaurant?.preferred_language
    );
    setSelectedStaffId(pendingStaffSwitch.id);
    await changeManagedLanguage(nextLang);
    applyDocumentLanguage(nextLang, { syncGoogleTranslateCookie: false });
    setPendingStaffSwitch(null);
    setStaffPasswordInput('');
    setStaffAuthError('');
  };

  const getItemDiscountPercent = useCallback(
    (menuItemId: string): number => {
      const now = new Date();
      const activePromos = promotions.filter((p) =>
        isPromotionActiveNow(p, now, restaurantTimeZone)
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
    [promotions, promoItems, restaurantTimeZone]
  );

  const deliveryPlatformName = useMemo(
    () => restaurant?.delivery_platform_name?.trim() || '',
    [restaurant]
  );

  const assignedTableSet = useMemo(
    () => new Set(assignedTables.map((tVal) => normalizeTableKey(tVal))),
    [assignedTables]
  );

  const readyAssignedOrders = useMemo(() => {
    if (assignedTableSet.size === 0) return [];
    return readyOrdersPool.filter(
      (ord) =>
        ord.status === 'ready' &&
        ord.order_type === 'dine_in' &&
        assignedTableSet.has(normalizeTableKey(ord.table_number))
    );
  }, [readyOrdersPool, assignedTableSet]);

  const readyAssignedCount = readyAssignedOrders.length;

  const scopedOrders = useMemo(() => {
    if (!filterByAssignedTables) return unpaidOrders;
    if (assignedTableSet.size === 0) return [];
    return unpaidOrders.filter((ord) => {
      if (ord.order_type !== 'dine_in') return false;
      return assignedTableSet.has(normalizeTableKey(ord.table_number));
    });
  }, [unpaidOrders, filterByAssignedTables, assignedTableSet]);

  const displayedOrders = useMemo(() => {
    const base = onlyReadyMode ? readyAssignedOrders : scopedOrders;
    const copy = [...base];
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
  }, [onlyReadyMode, readyAssignedOrders, scopedOrders, ordersSortMode]);

  const handleReadyButtonClick = async () => {
    setViewMode('orders');
    setOnlyReadyMode((prev) => !prev);
    if (restaurantId) {
      await fetchReadyOrdersFromDb(restaurantId, restaurantTimeZone);
    }
  };

  const openNewOrderModal = () => {
    setEditingOrder(null);
    setExistingOrderItems([]);
    setOrderType('dine_in');
    setTableNumber(assignedTables[0] || '');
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
      notify('error', `${t.tableNumber} مطلوب`);
      return;
    }
    if (
      orderType === 'takeaway' &&
      (!customerName.trim() || !customerPhone.trim())
    ) {
      notify('error', `${t.customerName} / ${t.customerPhone}`);
      return;
    }
    setNewOrderModalOpen(false);
    setSelectedCategory(null);
    setSearchQuery('');
    setViewMode('categories');
  };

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

  const openOrderDetailsModal = async (ord: OrderRow) => {
    const orderItems = await fetchOrderItems(ord.id);
    setDetailOrder({ order: ord, items: orderItems });
  };

  const printCustomerBillFallbackHtml = (payload: InvoicePayload) => {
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
<html lang="${lang}" dir="${dir}">
<head>
<meta charset="utf-8" />
<title>Bill #${escapeHtml(payload.orderNumber)} - ${escapeHtml(payload.restaurantName)}</title>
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
      <div><strong>Order:</strong> #${escapeHtml(payload.orderNumber)}</div>
      <div><strong>Service:</strong> ${escapeHtml(payload.orderType || 'dine_in')}${payload.tableLabel ? ` · ${escapeHtml(payload.tableLabel)}` : ''}</div>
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
      <div class="row grand"><span>Total</span><span class="num">${payload.total.toFixed(2)} ${escapeHtml(payload.currencyCode)}</span></div>
    </div>
    <div class="footer">${escapeHtml(payload.footerNote || 'Thank you for visiting!')}</div>
  </div>
</body>
</html>`;
    printHtmlDocument(html);
  };

  const handlePrintCustomerBill = async (
    ord: OrderRow,
    orderItems: OrderItemRow[]
  ) => {
    setPrintingBill(true);
    try {
      const subtotal = Number(
        orderItems.reduce((s, i) => s + Number(i.line_total || 0), 0) ||
          ord.subtotal ||
          ord.total_amount ||
          0
      );
      const discount = Math.max(0, Number(ord.discount_amount || 0));
      const taxable = Math.max(0, subtotal - discount);
      const tax =
        Number(ord.tax_amount || 0) > 0
          ? Number(ord.tax_amount || 0)
          : Number(((taxable * taxRatePercent) / 100).toFixed(2));
      const total = Number((taxable + tax).toFixed(2));

      const tableLabel =
        ord.order_type === 'dine_in'
          ? ord.table_number
            ? `${t.table} ${ord.table_number}`
            : null
          : ord.order_type === 'delivery'
            ? ord.delivery_platform || deliveryPlatformName || t.delivery
            : ord.customer_name || t.takeaway;

      const invoicePayload: InvoicePayload = {
        restaurantName: restaurant?.name || 'Restaurant',
        logoUrl: restaurant?.logo_url || null,
        trnNumber: trnNumber || null,
        currencyCode: restaurant?.currency_code || 'USD',
        orderNumber: String(ord.order_number),
        orderType: ord.order_type,
        tableLabel,
        createdAt: new Date().toLocaleString(lang, {
          year: 'numeric',
          month: 'short',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        }),
        items: orderItems
          .filter((i) => i.quantity > 0)
          .map((i) => ({
            name: i.item_name,
            quantity: i.quantity,
            unit_price: Number(i.unit_price),
            line_total: Number(i.line_total),
            notes: i.notes,
          })),
        subtotal: Number(subtotal.toFixed(2)),
        discount,
        taxRatePercent,
        tax,
        tip: Number(ord.tip_amount || 0),
        total,
        footerNote: 'Thank you for visiting!',
      };

      const targetPrinter =
        selectedBillPrinter && isWaiterBillPrinter(selectedBillPrinter)
          ? selectedBillPrinter
          : waiterBillPrinters[0] || null;

      if (!targetPrinter) {
        notify('error', t.noWaiterBillPrinters);
        return;
      }

      const res = await dispatchInvoicePrint({
        printer: targetPrinter,
        invoice: invoicePayload,
        copies: 1,
      });

      if (res.ok) {
        notify('success', `${t.billPrinted} (${targetPrinter.name})`);
        return;
      }

      printCustomerBillFallbackHtml(invoicePayload);
      notify('error', t.billPrintFallback);
    } finally {
      setPrintingBill(false);
    }
  };

  const startAddingItemsToOrder = async (ord: OrderRow) => {
    if (ord.payment_status === 'paid') return;
    const orderItems = await fetchOrderItems(ord.id);
    setDetailOrder(null);
    setEditingOrder(ord);
    setExistingOrderItems(orderItems);
    setCart([]);
    setOrderType(ord.order_type);
    setTableNumber(ord.table_number || '');
    setGuestsCount(ord.guests_count || 2);
    setCustomerName(ord.customer_name || '');
    setCustomerPhone(ord.customer_phone || '');
    setDeliveryPlatform(ord.delivery_platform || deliveryPlatformName);
    setSelectedCategory(null);
    setSearchQuery('');
    setViewMode('categories');
  };

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (!item.is_available) return false;
      if (q) {
        const name = resolveItemName(item, lang).toLowerCase();
        const desc = (
          item.translations?.[lang]?.description || ''
        ).toLowerCase();
        return name.includes(q) || desc.includes(q);
      }
      if (!selectedCategory) return false;
      return (
        item.category_id === selectedCategory.id ||
        item.category_key === selectedCategory.category_key
      );
    });
  }, [items, selectedCategory, searchQuery, lang]);

  const handleOpenItemModal = (menuItem: MenuItemRow) => {
    if (editingOrder?.payment_status === 'paid') return;
    setItemModal({ item: menuItem, quantity: 1, note: '' });
  };

  const handleConfirmItemModal = () => {
    if (!itemModal) return;
    const { item, quantity, note } = itemModal;
    const cleanNote = note.trim();
    const name = resolveItemName(item, lang);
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
    let targetOrderId = qOrder.existingOrderId || null;
    let orderNumber: number | null = editingOrder?.order_number ?? null;

    if (targetOrderId) {
      const existingSub = existingOrderItems.reduce(
        (s, r) => s + Number(r.line_total || 0),
        0
      );
      const newSubtotal = Number((existingSub + qOrder.subtotal).toFixed(2));
      const newDiscount = Number(
        ((editingOrder?.discount_amount || 0) + qOrder.discount_amount).toFixed(
          2
        )
      );
      const taxable = Math.max(0, Number((newSubtotal - newDiscount).toFixed(2)));
      const newTax = Number(((taxable * taxRatePercent) / 100).toFixed(2));
      const newTotal = Number((taxable + newTax).toFixed(2));

      const { error: updErr } = await supabase
        .from('orders')
        .update({
          subtotal: newSubtotal,
          discount_amount: newDiscount,
          tax_amount: newTax,
          total_amount: newTotal,
        })
        .eq('id', targetOrderId);
      if (updErr) throw updErr;
    } else {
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
          source: 'pos',
        })
        .select('id, order_number')
        .single();

      if (ordErr || !created)
        throw ordErr || new Error('Failed creating order');
      targetOrderId = created.id as string;
      orderNumber = (created as { order_number?: number }).order_number ?? null;
    }

    if (qOrder.items.length > 0) {
      const { error: itemsErr } = await supabase.from('order_items').insert(
        qOrder.items.map((it) => ({
          order_id: targetOrderId,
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

    return orderNumber;
  };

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
      notify('success', `${t.sync}: ${synced}`);
      await loadData();
    }
  }, [
    offlineQueue,
    persistQueue,
    notify,
    loadData,
    t.sync,
    dispatchOrderToLinkedPrinters,
  ]);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0) void syncOfflineQueue();
  }, [isOnline, offlineQueue.length, syncOfflineQueue]);

  const handleSendToProcessOrder = async () => {
    if (cart.length === 0 || !restaurantId || pageUnavailable) return;
    if (editingOrder?.payment_status === 'paid') return;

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
      existingOrderId: editingOrder?.id || null,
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
    const supabase = getSupabaseClient();

    try {
      let orderNumberLabel = editingOrder
        ? String(editingOrder.order_number)
        : 'NEW';
      if (!navigator.onLine || !supabase) {
        persistQueue([...offlineQueue, qOrder]);
        notify('success', t.queuedOffline);
      } else {
        const createdNum = await sendQueuedOrder(supabase, qOrder);
        if (createdNum != null) orderNumberLabel = String(createdNum);
        await loadData();
      }

      const printResult = await dispatchOrderToLinkedPrinters({
        qOrder,
        orderNumberLabel,
      });

      if (navigator.onLine && supabase) {
        notify(
          printResult.ok ? 'success' : 'error',
          printResult.ok ? t.orderSent : t.orderSentPrintWarn
        );
      }

      setCart([]);
      setEditingOrder(null);
      setExistingOrderItems([]);
      setCurrentOrderModalOpen(false);
      setViewMode('orders');
    } catch {
      persistQueue([...offlineQueue, qOrder]);
      notify('error', t.queuedOffline);
    } finally {
      setSubmitting(false);
    }
  };

  const itemImageById = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const it of items) map.set(it.id, it.image_url);
    return map;
  }, [items]);

  const currency = restaurant?.currency_code || 'USD';

  return (
    <div
      dir={dir}
      lang={lang}
      className={`${
        theme === 'dark' ? 'dark' : 'morning'
      } min-h-dvh bg-[rgb(var(--bg))] text-[rgb(var(--fg))] transition-colors overflow-x-clip`}
    >
      <style>{`
        .morning { --bg:248 247 242; --panel:255 255 255; --panel-2:241 239 232; --fg:18 20 26; --muted:95 102 115; --line:18 20 26; }
        .dark { --bg:6 7 11; --panel:13 15 23; --panel-2:20 23 34; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
      `}</style>

      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.12)] bg-[rgb(var(--bg)/0.95)] backdrop-blur-xl">
        <div className="max-w-[1440px] mx-auto px-2.5 sm:px-5 min-h-14 py-1.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => router.push(`/staff/${routeParam}`)}
              className="inline-flex items-center gap-1 px-2 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-black cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
              <span className="hidden sm:inline">{t.back}</span>
            </button>

            {restaurant?.logo_url ? (
              <img
                src={restaurant.logo_url}
                alt={restaurant.name}
                className="w-8 h-8 rounded-xl object-cover border border-[rgb(var(--line)/0.14)] shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-xl bg-indigo-600/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
                <Utensils className="w-4 h-4 text-indigo-400" />
              </div>
            )}

            <div className="min-w-0">
              <h1 className="text-xs sm:text-sm font-black truncate leading-tight">
                {restaurant?.name || routeParam}
              </h1>
              <div className="flex items-center gap-1 text-[11px] text-[rgb(var(--muted))]">
                <UserCheck className="w-3 h-3 text-indigo-400 shrink-0" />
                <select
                  value={selectedStaffId}
                  onChange={(e) => handleStaffSelectChange(e.target.value)}
                  className="bg-transparent font-bold text-[rgb(var(--fg))] focus:outline-none truncate max-w-[125px] sm:max-w-[190px] notranslate"
                >
                  {staffList.map((s) => (
                    <option
                      key={s.id}
                      value={s.id}
                      className="bg-[rgb(var(--panel))]"
                    >
                      {s.full_name} ({s.role})
                    </option>
                  ))}
                </select>
                {!isOnline && (
                  <WifiOff className="w-3 h-3 text-amber-500 shrink-0" />
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap shrink-0">
            {offlineQueue.length > 0 && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                className="inline-flex items-center gap-1 px-2 h-8 rounded-xl bg-amber-500/15 text-amber-500 border border-amber-500/30 text-xs font-black cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="tabular-nums">{offlineQueue.length}</span>
              </button>
            )}

            {!pageUnavailable && (
              <>
                <button
                  type="button"
                  onClick={() => setTablesModalOpen(true)}
                  className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl border text-xs font-black cursor-pointer ${
                    filterByAssignedTables && assignedTables.length > 0
                      ? 'bg-indigo-600 text-white border-indigo-500'
                      : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.14)] hover:border-indigo-500/50'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden md:inline">{t.assignedTablesBtn}</span>
                  {assignedTables.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-md bg-black/25 text-[10px] tabular-nums leading-none">
                      {assignedTables.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setBillPrinterModalOpen(true)}
                  title={
                    selectedBillPrinter
                      ? `${t.assignedBillPrinterBtn}: ${selectedBillPrinter.name}`
                      : t.assignedBillPrinterBtn
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl border text-xs font-black cursor-pointer max-w-[190px] sm:max-w-[240px] ${
                    selectedBillPrinter
                      ? 'bg-violet-600/20 text-violet-300 border-violet-500/50'
                      : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.14)] hover:border-violet-500/50'
                  }`}
                >
                  <Printer className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">
                    {selectedBillPrinter
                      ? selectedBillPrinter.name
                      : t.assignedBillPrinterBtn}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleReadyButtonClick()}
                  className={`inline-flex items-center gap-1.5 px-2.5 h-8 rounded-xl border text-xs font-black cursor-pointer transition ${
                    readyAssignedCount > 0
                      ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300 animate-pulse'
                      : onlyReadyMode
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.14)]'
                  }`}
                >
                  {loadingReadyOrders ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <BellRing className="w-3.5 h-3.5" />
                  )}
                  <span>{t.readyOrders}</span>
                  <span className="px-1.5 py-0.5 rounded-md bg-black/25 text-[10px] tabular-nums leading-none">
                    {readyAssignedCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={openNewOrderModal}
                  className="inline-flex items-center gap-1 px-2.5 sm:px-3 h-8 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{t.newOrder}</span>
                </button>
              </>
            )}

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

      <main className="max-w-[1440px] mx-auto px-2.5 sm:px-5 py-3 pb-24 space-y-3">
        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold border ${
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

        {pageUnavailable ? (
          <div className="max-w-md mx-auto mt-8 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl p-7 text-center space-y-4 shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 mx-auto flex items-center justify-center">
              <AlertCircle className="w-6 h-6 text-amber-400" />
            </div>
            <h2 className="text-base sm:text-lg font-black">
              {t.pageUnavailable}
            </h2>
          </div>
        ) : (
          <>
            {editingOrder &&
              (viewMode === 'categories' || viewMode === 'items') && (
                <div className="rounded-xl px-3 py-2 text-xs font-black bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 flex items-center justify-between flex-wrap gap-2">
                  <span>
                    #{editingOrder.order_number} ({editingOrder.status}) —{' '}
                    {t.unpaidAddAllowed}
                  </span>
                  {existingOrderItems.length > 0 && (
                    <span className="inline-flex items-center gap-1 text-[11px] opacity-90">
                      <Lock className="w-3.5 h-3.5" /> {existingOrderItems.length}{' '}
                      {t.sentItemsLocked}
                    </span>
                  )}
                </div>
              )}

            {loading ? (
              <div className="bg-[rgb(var(--panel))] rounded-2xl p-12 flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
              </div>
            ) : viewMode === 'orders' ? (
              <section className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h2 className="text-xs sm:text-sm font-black flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                      <span>
                        {onlyReadyMode ? t.readyOrders : t.activeOrders} (
                        {displayedOrders.length})
                      </span>
                    </h2>
                    {onlyReadyMode && (
                      <button
                        type="button"
                        onClick={() => setOnlyReadyMode(false)}
                        className="px-2 py-0.5 rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[11px] font-bold cursor-pointer"
                      >
                        {t.allUnpaidFilter}
                      </button>
                    )}
                    {filterByAssignedTables && (
                      <button
                        type="button"
                        onClick={() => setFilterByAssignedTables(false)}
                        className="px-2 py-0.5 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-[11px] font-bold text-indigo-400 cursor-pointer"
                      >
                        {t.showAllTablesFilter}
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {assignedTables.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setTablesModalOpen(true)}
                        className="px-2 py-1 rounded-lg bg-indigo-500/10 border border-indigo-500/30 text-[11px] font-black text-indigo-400 cursor-pointer"
                      >
                        {assignedTables.join(', ')}
                      </button>
                    )}
                    <div className="inline-flex items-center gap-1 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-lg px-2 py-1 text-[11px] font-bold">
                      <ArrowUpDown className="w-3 h-3 text-indigo-400" />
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
                          {t.sortByUpdated}
                        </option>
                        <option
                          value="table_number"
                          className="bg-[rgb(var(--panel))]"
                        >
                          {t.sortByTable}
                        </option>
                      </select>
                    </div>
                  </div>
                </div>

                {displayedOrders.length === 0 ? (
                  <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl p-8 text-center">
                    <p className="text-xs sm:text-sm text-[rgb(var(--muted))]">
                      {t.noActiveOrders}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2">
                    {displayedOrders.map((ord) => {
                      const isReady = ord.status === 'ready';
                      return (
                        <div
                          key={ord.id}
                          className={`rounded-xl bg-[rgb(var(--panel))] border p-2.5 flex flex-col gap-1.5 transition ${
                            isReady
                              ? 'border-emerald-500/70 bg-emerald-500/5'
                              : 'border-[rgb(var(--line)/0.12)]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="text-xs font-black tabular-nums">
                                #{ord.order_number}
                              </span>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase truncate ${
                                  isReady
                                    ? 'bg-emerald-500/20 text-emerald-300 animate-pulse'
                                    : 'bg-amber-500/15 text-amber-400'
                                }`}
                              >
                                {ord.status}
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => void openOrderDetailsModal(ord)}
                              aria-label={t.orderDetails}
                              title={t.orderDetails}
                              className="w-6 h-6 rounded-md bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500 flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Eye className="w-3.5 h-3.5 text-indigo-400" />
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-1 text-[11px] font-bold">
                            <span className="inline-flex items-center gap-1 truncate">
                              {ord.order_type === 'dine_in' && (
                                <>
                                  <Utensils className="w-3 h-3 text-indigo-400 shrink-0" />
                                  {t.table} {ord.table_number}
                                  {ord.guests_count
                                    ? ` • ${ord.guests_count}`
                                    : ''}
                                </>
                              )}
                              {ord.order_type === 'takeaway' && (
                                <>
                                  <Package className="w-3 h-3 text-emerald-400 shrink-0" />
                                  {ord.customer_name || t.takeaway}
                                </>
                              )}
                              {ord.order_type === 'delivery' && (
                                <>
                                  <Truck className="w-3 h-3 text-sky-400 shrink-0" />
                                  {ord.delivery_platform ||
                                    deliveryPlatformName ||
                                    t.delivery}
                                </>
                              )}
                            </span>

                            <span className="font-black text-indigo-400 tabular-nums shrink-0">
                              {Number(ord.total_amount).toFixed(2)} {currency}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <section className="space-y-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCart([]);
                      setEditingOrder(null);
                      setExistingOrderItems([]);
                      setViewMode('orders');
                    }}
                    className="px-3 py-2 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] text-xs font-black cursor-pointer shrink-0"
                  >
                    {t.activeOrders}
                  </button>
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={searchQuery}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSearchQuery(val);
                        if (val.trim()) setViewMode('items');
                        else if (!selectedCategory) setViewMode('categories');
                      }}
                      placeholder={t.searchPlaceholder}
                      className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-xl ps-9 pe-3 py-2 text-xs sm:text-sm"
                    />
                  </div>
                </div>

                {viewMode === 'categories' && !searchQuery.trim() ? (
                  <div className="space-y-2.5">
                    <h2 className="text-sm font-black flex items-center gap-1.5">
                      <FolderOpen className="w-4 h-4 text-indigo-500" />
                      <span>{t.categoriesTitle}</span>
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                      {categories.map((cat) => {
                        const count = items.filter(
                          (it) =>
                            it.is_available &&
                            (it.category_id === cat.id ||
                              it.category_key === cat.category_key)
                        ).length;
                        return (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => {
                              setSelectedCategory(cat);
                              setViewMode('items');
                            }}
                            className="rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500 p-3 text-start flex items-center justify-between gap-2 transition cursor-pointer"
                          >
                            <span className="text-xs font-black truncate">
                              {resolveCategoryTitle(cat, lang)}
                            </span>
                            <span className="text-[11px] font-bold text-[rgb(var(--muted))] tabular-nums">
                              {count}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-black">
                        {searchQuery.trim()
                          ? `${t.searchPlaceholder} (${visibleItems.length})`
                          : selectedCategory
                            ? resolveCategoryTitle(selectedCategory, lang)
                            : t.categoriesTitle}
                      </h2>
                      {!searchQuery.trim() && (
                        <button
                          type="button"
                          onClick={() => setViewMode('categories')}
                          className="text-xs font-black text-indigo-400 hover:underline cursor-pointer"
                        >
                          {t.categoriesTitle}
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2">
                      {visibleItems.map((item) => {
                        const name = resolveItemName(item, lang);
                        const discountPct = getItemDiscountPercent(item.id);
                        const finalPrice = Number(
                          (Number(item.price) * (1 - discountPct / 100)).toFixed(
                            2
                          )
                        );

                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => handleOpenItemModal(item)}
                            className="group text-start rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500 p-2 flex items-center gap-2 transition cursor-pointer relative"
                          >
                            {discountPct > 0 && (
                              <span className="absolute -top-1.5 start-2 z-10 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-black">
                                <Tag className="w-2 h-2" /> -{discountPct}%
                              </span>
                            )}
                            <div className="w-10 h-10 rounded-lg bg-[rgb(var(--panel-2))] overflow-hidden shrink-0">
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
                            <div className="min-w-0 flex-1">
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
          </>
        )}
      </main>

      {/* Fixed Bottom Centered Blinking "Confirm Order" Button */}
      {!pageUnavailable &&
        (viewMode === 'categories' || viewMode === 'items') &&
        totalCount > 0 && (
          <div className="fixed bottom-4 left-0 right-0 z-40 flex justify-center px-4 pointer-events-none">
            <button
              type="button"
              onClick={() => setCurrentOrderModalOpen(true)}
              className="pointer-events-auto inline-flex items-center gap-2.5 px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-black shadow-2xl shadow-emerald-600/40 ring-4 ring-emerald-500/30 animate-pulse cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>
                {t.confirmOrder} ({totalCount})
              </span>
            </button>
          </div>
        )}

      {/* Assigned Bill Printer Modal */}
      {!pageUnavailable && billPrinterModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setBillPrinterModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <Printer className="w-4 h-4 text-violet-400" />
                <span>{t.assignedBillPrinterTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setBillPrinterModalOpen(false)}
                className="p-1.5 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[rgb(var(--muted))]">
              {t.assignedBillPrinterHint}
            </p>

            {waiterBillPrinters.length === 0 ? (
              <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3.5 text-xs font-bold text-amber-300">
                {t.noWaiterBillPrinters}
              </div>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto">
                {waiterBillPrinters.map((pr) => {
                  const isSelected = pr.id === selectedBillPrinterId;
                  return (
                    <button
                      key={pr.id}
                      type="button"
                      onClick={() => handleSelectBillPrinter(pr.id)}
                      className={`w-full text-start rounded-xl p-3 border transition flex items-center justify-between gap-2 cursor-pointer ${
                        isSelected
                          ? 'bg-violet-600/15 border-violet-500 text-[rgb(var(--fg))]'
                          : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.12)] hover:border-violet-500/50'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-black truncate">
                          {pr.name}
                        </div>
                        <div className="text-[11px] text-[rgb(var(--muted))] flex items-center gap-1.5 flex-wrap mt-0.5">
                          <span className="px-1.5 py-0.5 rounded bg-[rgb(var(--panel))] font-bold">
                            {SECTION_LABELS[pr.section] ?? pr.section}
                          </span>
                          <span className="uppercase font-mono text-[10px]">
                            {pr.connection_type}
                          </span>
                          <span className="font-mono text-[10px]">
                            {pr.connection_type === 'tcp'
                              ? `${pr.host || '-'}:${pr.port}`
                              : pr.system_printer_name || '-'}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-black shrink-0 ${
                          isSelected
                            ? 'bg-violet-600 text-white'
                            : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))]'
                        }`}
                      >
                        {isSelected ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>{t.selectedLabel}</span>
                          </>
                        ) : (
                          <span>{t.selectPrinterAction}</span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Assigned Table Modal */}
      {!pageUnavailable && tablesModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setTablesModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <LayoutGrid className="w-4 h-4 text-indigo-400" />
                <span>{t.assignedTableModalTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setTablesModalOpen(false)}
                className="p-1.5 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[rgb(var(--muted))]">
              {t.selectedTablesHint}
            </p>

            <div className="grid grid-cols-3 gap-2 items-end">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[rgb(var(--muted))]">
                  {t.rangeFrom}
                </label>
                <input
                  type="number"
                  min={1}
                  value={rangeFrom}
                  onChange={(e) => setRangeFrom(e.target.value)}
                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-2.5 py-1.5 text-xs font-bold tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-[rgb(var(--muted))]">
                  {t.rangeTo}
                </label>
                <input
                  type="number"
                  min={1}
                  value={rangeTo}
                  onChange={(e) => setRangeTo(e.target.value)}
                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-2.5 py-1.5 text-xs font-bold tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={handleAddRangeTables}
                className="h-[32px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
              >
                {t.addRange}
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={extraTableInput}
                onChange={(e) => setExtraTableInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleAddSingleTable()}
                placeholder={t.singleTable}
                className="flex-1 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-1.5 text-xs font-bold"
              />
              <button
                type="button"
                onClick={handleAddSingleTable}
                className="px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> {t.addTable}
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 min-h-[40px] max-h-36 overflow-y-auto p-2 rounded-xl bg-[rgb(var(--panel-2))]">
              {assignedTables.length === 0 ? (
                <span className="text-xs text-[rgb(var(--muted))]">—</span>
              ) : (
                assignedTables.map((tbl) => (
                  <span
                    key={tbl}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-xs font-black"
                  >
                    {tbl}
                    <button
                      type="button"
                      onClick={() =>
                        saveAssignedTables(
                          assignedTables.filter((x) => x !== tbl)
                        )
                      }
                      className="hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  saveAssignedTables([]);
                  setFilterByAssignedTables(false);
                }}
                className="px-3 py-2 rounded-xl bg-rose-500/10 text-rose-400 text-xs font-black cursor-pointer"
              >
                {t.clearTables}
              </button>
              <button
                type="button"
                onClick={handleConfirmAssignedTables}
                className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
              >
                {t.confirmedBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Staff Password Modal */}
      {!pageUnavailable && pendingStaffSwitch && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPendingStaffSwitch(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <Lock className="w-4 h-4 text-indigo-500" />
                <span>{t.staffAuthTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setPendingStaffSwitch(null)}
                className="p-1.5 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[rgb(var(--muted))]">
              {pendingStaffSwitch.full_name} ({pendingStaffSwitch.username})
            </p>
            <input
              type="password"
              value={staffPasswordInput}
              onChange={(e) => {
                setStaffPasswordInput(e.target.value);
                setStaffAuthError('');
              }}
              onKeyDown={(e) => e.key === 'Enter' && void confirmStaffSwitch()}
              placeholder={t.staffPasswordPlaceholder}
              autoFocus
              className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-sm"
            />
            {staffAuthError && (
              <p className="text-xs font-bold text-rose-500">{staffAuthError}</p>
            )}
            <button
              type="button"
              onClick={() => void confirmStaffSwitch()}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
            >
              {t.unlockStaff}
            </button>
          </div>
        </div>
      )}

      {/* New Order Modal */}
      {!pageUnavailable && newOrderModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setNewOrderModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">{t.chooseType}</h3>
              <button
                type="button"
                onClick={() => setNewOrderModalOpen(false)}
                className="p-1.5 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['dine_in', t.dineIn, Utensils],
                  ['takeaway', t.takeaway, Package],
                  ['delivery', t.delivery, Truck],
                ] as const
              ).map(([type, label, Icon]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setOrderType(type)}
                  className={`flex flex-col items-center gap-1 py-3 rounded-xl text-xs font-black border cursor-pointer ${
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
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[rgb(var(--muted))]">
                    {t.tableNumber}
                  </label>
                  <input
                    type="text"
                    value={tableNumber}
                    onChange={(e) => setTableNumber(e.target.value)}
                    placeholder="1"
                    className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-sm font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[rgb(var(--muted))] inline-flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> {t.guestsCount}
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={guestsCount}
                    onChange={(e) =>
                      setGuestsCount(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-sm font-bold tabular-nums"
                  />
                </div>
              </div>
            )}

            {orderType === 'takeaway' && (
              <div className="space-y-2.5">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={t.customerName}
                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-sm"
                />
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder={t.customerPhone}
                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-sm"
                />
              </div>
            )}

            {orderType === 'delivery' && (
              <div className="space-y-1">
                <label className="text-xs font-bold text-[rgb(var(--muted))]">
                  {t.deliveryPlatform}
                </label>
                <div className="rounded-xl bg-[rgb(var(--panel-2))] border border-sky-500/40 px-3 py-2 text-xs font-black text-sky-400">
                  {deliveryPlatformName || '-'}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleStartOrder}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black cursor-pointer"
            >
              {t.start}
            </button>
          </div>
        </div>
      )}

      {/* Item Quantity + Note Modal */}
      {!pageUnavailable && itemModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setItemModal(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">
                {resolveItemName(itemModal.item, lang)}
              </h3>
              <button
                type="button"
                onClick={() => setItemModal(null)}
                className="p-1.5 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between bg-[rgb(var(--panel-2))] rounded-xl p-2.5">
              <span className="text-xs font-black">{t.quantity}</span>
              <div className="inline-flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    setItemModal((m) =>
                      m ? { ...m, quantity: Math.max(1, m.quantity - 1) } : null
                    )
                  }
                  className="w-8 h-8 rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-7 text-center text-sm font-black tabular-nums">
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
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <textarea
              rows={3}
              value={itemModal.note}
              onChange={(e) =>
                setItemModal((m) => (m ? { ...m, note: e.target.value } : null))
              }
              placeholder={t.itemNotePlaceholder}
              className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl p-3 text-xs sm:text-sm"
            />

            <button
              type="button"
              onClick={handleConfirmItemModal}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black cursor-pointer"
            >
              {t.confirmOrder}
            </button>
          </div>
        </div>
      )}

      {/* Current Order Modal */}
      {!pageUnavailable && currentOrderModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setCurrentOrderModalOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[88dvh] rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3.5 border-b border-[rgb(var(--line)/0.12)] flex items-center justify-between">
              <h3 className="text-sm font-black">{t.currentOrder}</h3>
              <button
                type="button"
                onClick={() => setCurrentOrderModalOpen(false)}
                className="p-1.5 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
              {existingOrderItems.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[11px] font-black text-[rgb(var(--muted))] flex items-center gap-1">
                    <Lock className="w-3 h-3" /> {t.sentItemsLocked}
                  </div>
                  {existingOrderItems.map((oi) => (
                    <div
                      key={oi.id}
                      className="rounded-xl bg-[rgb(var(--panel-2)/0.6)] border border-[rgb(var(--line)/0.1)] p-2.5 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-black">{oi.item_name}</span>
                        {oi.notes && (
                          <div className="text-[11px] text-[rgb(var(--muted))]">
                            {oi.notes}
                          </div>
                        )}
                      </div>
                      <span className="font-black tabular-nums">
                        x{oi.quantity}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {cart.length === 0 ? (
                <div className="py-6 text-center text-xs sm:text-sm text-[rgb(var(--muted))]">
                  {t.emptyCart}
                </div>
              ) : (
                cart.map((c, idx) => (
                  <div
                    key={`${c.menuItem.id}-${idx}`}
                    className="rounded-xl bg-[rgb(var(--panel-2))] p-3 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-black">
                        {c.name}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div className="inline-flex items-center gap-1 bg-[rgb(var(--panel))] rounded-lg p-0.5">
                          <button
                            type="button"
                            onClick={() => updateCartQty(idx, -1)}
                            className="w-7 h-7 rounded-md bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-6 text-center text-xs font-black tabular-nums">
                            {c.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(idx, 1)}
                            className="w-7 h-7 rounded-md bg-indigo-600 text-white flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() => updateCartQty(idx, -c.quantity)}
                          className="p-1.5 text-rose-500 hover:bg-rose-500/10 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <input
                      type="text"
                      value={c.notes}
                      onChange={(e) => updateCartNote(idx, e.target.value)}
                      placeholder={t.itemNotePlaceholder}
                      className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-lg px-3 py-1.5 text-xs"
                    />
                  </div>
                ))
              )}
            </div>

            <div className="p-3.5 border-t border-[rgb(var(--line)/0.12)]">
              <button
                type="button"
                disabled={
                  cart.length === 0 ||
                  submitting ||
                  editingOrder?.payment_status === 'paid'
                }
                onClick={() => void handleSendToProcessOrder()}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{t.sendToProcess}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Details Modal */}
      {!pageUnavailable && detailOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDetailOrder(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-4 space-y-3.5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">
                {t.orderDetails} #{detailOrder.order.order_number}
              </h3>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="p-1.5 rounded-lg bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-2 flex-wrap text-xs font-black">
              <div className="flex items-center gap-2">
                <span
                  className={`px-2 py-0.5 rounded-full uppercase ${
                    detailOrder.order.status === 'ready'
                      ? 'bg-emerald-500/20 text-emerald-300 animate-pulse'
                      : 'bg-indigo-500/15 text-indigo-400'
                  }`}
                >
                  {detailOrder.order.status}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 uppercase">
                  {detailOrder.order.payment_status}
                </span>
              </div>

              {selectedBillPrinter && (
                <span className="inline-flex items-center gap-1 text-[11px] text-violet-300">
                  <Printer className="w-3 h-3" /> {selectedBillPrinter.name}
                </span>
              )}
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
                          <div className="text-[11px] text-[rgb(var(--muted))] truncate">
                            {oi.notes}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="font-black tabular-nums shrink-0">
                      x{oi.quantity} — {Number(oi.line_total).toFixed(2)}{' '}
                      {currency}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-2.5 border-t border-[rgb(var(--line)/0.12)] flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs sm:text-sm font-black tabular-nums">
                Total: {Number(detailOrder.order.total_amount).toFixed(2)}{' '}
                {currency}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  disabled={printingBill}
                  onClick={() =>
                    void handlePrintCustomerBill(
                      detailOrder.order,
                      detailOrder.items
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-500/40 text-violet-200 text-xs font-black cursor-pointer disabled:opacity-50"
                >
                  {printingBill ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Printer className="w-3.5 h-3.5" />
                  )}
                  <span>{t.printBill}</span>
                </button>

                {detailOrder.order.payment_status !== 'paid' && (
                  <button
                    type="button"
                    onClick={() =>
                      void startAddingItemsToOrder(detailOrder.order)
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{t.addMoreItems}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}