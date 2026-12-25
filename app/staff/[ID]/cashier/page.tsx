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
  Download,
  Power,
  Play,
  Receipt,
  ShieldAlert,
  Save,
  Percent,
  History,
  Send,
  Languages,
} from 'lucide-react';
import {
  DEFAULT_LANGUAGE,
  SUPPORTED_LANGUAGES,
  applyDocumentLanguage,
  normalizeAppLanguage,
  readCachedLanguage,
  readGoogleTranslateCookie,
  updateLanguageInDatabase,
  writeCachedLanguage,
  type AppLanguage,
  type LanguageTarget,
} from '@/components/language';

type PreferredLanguage = AppLanguage;
type OrderType = 'dine_in' | 'takeaway' | 'delivery';
type OrdersSortMode = 'updated_at' | 'table_number';
type PaymentMethod = 'cash' | 'card' | 'other';
type PaymentStatus = 'unpaid' | 'paid' | 'refunded';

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
  preferred_language: PreferredLanguage;
  timezone: string;
  whatsapp_phone?: string | null;
  has_company_delivery: boolean;
  delivery_platform_name: string | null;
  accepts_whatsapp_orders: boolean;
  payment_types?: PaymentMethod[] | null;
  tips_collection_enabled?: boolean | null;
  edit_void_password?: string | null;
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
  preferred_language?: PreferredLanguage;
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
  total_amount: number;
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

interface I18nStrings {
  activeOrders: string;
  allOrders: string;
  newOrder: string;
  noActiveOrders: string;
  noOrders: string;
  chooseType: string;
  dineIn: string;
  takeaway: string;
  delivery: string;
  tableNumber: string;
  guestsCount: string;
  customerName: string;
  customerPhone: string;
  deliveryPlatform: string;
  start: string;
  back: string;
  categoriesTitle: string;
  searchPlaceholder: string;
  quantity: string;
  itemNotePlaceholder: string;
  confirmOrder: string;
  currentOrder: string;
  emptyCart: string;
  sendToProcess: string;
  guests: string;
  table: string;
  sync: string;
  offline: string;
  orderSent: string;
  queuedOffline: string;
  staffAuthTitle: string;
  staffPasswordPlaceholder: string;
  wrongPassword: string;
  unlockStaff: string;
  viewDetails: string;
  orderDetails: string;
  sortByUpdated: string;
  sortByTable: string;
  cashierOnly: string;
  pay: string;
  edit: string;
  editPasswordTitle: string;
  editOrderModalTitle: string;
  saveEdit: string;
  orderUpdated: string;
  removeItem: string;
  clearPayment: string;
  clearTips: string;
  paymentStatusLabel: string;
  paymentMethodLabel: string;
  unpaid: string;
  paid: string;
  refunded: string;
  paymentTitle: string;
  cash: string;
  card: string;
  other: string;
  addPayment: string;
  splitPaymentsTitle: string;
  remainingDue: string;
  totalPaid: string;
  tipPrompt: string;
  tipAmount: string;
  cashReceived: string;
  changeDue: string;
  insufficientCash: string;
  discountScope: string;
  noDiscount: string;
  discountWholeBill: string;
  discountSelectedItems: string;
  discountPercentLabel: string;
  exclusiveDiscountNote: string;
  closeBill: string;
  startDay: string;
  startDayTitle: string;
  openingCash: string;
  closingCash: string;
  closeRestaurant: string;
  closeRestaurantTitle: string;
  editAuditLog: string;
  noEditsRecorded: string;
  cannotCloseUnpaidTitle: string;
  cannotCloseUnpaidDesc: string;
  printReport: string;
  downloadReport: string;
  confirmCloseRestaurant: string;
  revenue: string;
  discounts: string;
  tips: string;
  expectedDrawer: string;
  shiftClosed: string;
  shiftOpened: string;
  billClosed: string;
  tableRequired: string;
  customerRequired: string;
  subtotal: string;
  total: string;
  errorGeneric: string;
  orderItemsCount: string;
  whatsappNoPhone: string;
}

const I18N: Record<PreferredLanguage, I18nStrings> = {
  ar: {
    activeOrders: 'الطلبات النشطة',
    allOrders: 'جميع الطلبات',
    newOrder: 'طلب جديد',
    noActiveOrders: 'لا توجد طلبات نشطة حالياً',
    noOrders: 'لا توجد طلبات',
    chooseType: 'اختر نوع الطلب',
    dineIn: 'داخل المطعم',
    takeaway: 'سفري',
    delivery: 'توصيل',
    tableNumber: 'رقم الطاولة',
    guestsCount: 'عدد الزبناء',
    customerName: 'اسم الزبون',
    customerPhone: 'رقم الهاتف',
    deliveryPlatform: 'شركة التوصيل',
    start: 'بدء',
    back: 'رجوع',
    categoriesTitle: 'الفئات',
    searchPlaceholder: 'ابحث عن منتج...',
    quantity: 'الكمية',
    itemNotePlaceholder: 'ملاحظة للمطبخ (مثلاً: بدون سكر...)',
    confirmOrder: 'تأكيد المنتج',
    currentOrder: 'الطلب الحالي',
    emptyCart: 'لا توجد منتجات جديدة في الطلب الحالي',
    sendToProcess: 'إرسال الطلب للتنفيذ',
    guests: 'زبناء',
    table: 'طاولة',
    sync: 'مزامنة',
    offline: 'بدون إنترنت',
    orderSent: 'تم إرسال الطلب بنجاح',
    queuedOffline: 'تم حفظ الطلب محلياً للمزامنة',
    staffAuthTitle: 'تأكيد هوية الكاشير',
    staffPasswordPlaceholder: 'أدخل كلمة السر',
    wrongPassword: 'كلمة السر غير صحيحة',
    unlockStaff: 'تأكيد الدخول',
    viewDetails: 'تفاصيل الطلب',
    orderDetails: 'تفاصيل الطلب',
    sortByUpdated: 'حسب آخر تعديل',
    sortByTable: 'حسب أرقام الطاولات',
    cashierOnly: 'هذه الصفحة مخصصة للكاشير فقط.',
    pay: 'دفع',
    edit: 'تعديل',
    editPasswordTitle: 'كلمة مرور التعديل / الإلغاء',
    editOrderModalTitle: 'تعديل الطلب',
    saveEdit: 'حفظ التعديل',
    orderUpdated: 'تم حفظ تعديلات الطلب بنجاح',
    removeItem: 'حذف العنصر',
    clearPayment: 'إلغاء الدفع (Unpaid)',
    clearTips: 'تصفير البقشيش (Tips)',
    paymentStatusLabel: 'حالة الدفع',
    paymentMethodLabel: 'طريقة الدفع',
    unpaid: 'غير مدفوع',
    paid: 'مدفوع',
    refunded: 'مسترجع',
    paymentTitle: 'إتمام الدفع وإغلاق الفاتورة',
    cash: 'نقداً',
    card: 'بطاقة',
    other: 'تقسيم / أخرى',
    addPayment: 'إضافة دفعة',
    splitPaymentsTitle: 'الدفعات المقسمة (Split Payment)',
    remainingDue: 'المتبقي على الفاتورة',
    totalPaid: 'إجمالي المدفوع',
    tipPrompt: 'هل أضاف الزبون بقشيشاً؟',
    tipAmount: 'قيمة البقشيش',
    cashReceived: 'المبلغ المستلم نقداً',
    changeDue: 'الباقي للزبون',
    insufficientCash: 'مجموع المدفوع أقل من إجمالي الفاتورة',
    discountScope: 'الخصم اليدوي (نسبة مئوية %)',
    noDiscount: 'بدون خصم',
    discountWholeBill: 'خصم على الفاتورة كاملة (%)',
    discountSelectedItems: 'خصم على منتجات محددة (%)',
    discountPercentLabel: 'نسبة الخصم %',
    exclusiveDiscountNote: 'لا يمكن الجمع بين خصم الفاتورة كاملة وخصم المنتجات المحددة',
    closeBill: 'إغلاق الفاتورة (Close Bill)',
    startDay: 'بدء اليوم',
    startDayTitle: 'بدء يوم جديد — رصيد الصندوق الافتتاحي',
    openingCash: 'المبلغ الموجود في الكاش',
    closingCash: 'جرد الكاش عند الإغلاق',
    closeRestaurant: 'إغلاق المطعم',
    closeRestaurantTitle: 'تقرير إغلاق اليوم والمطعم',
    editAuditLog: 'سجل التعديلات والحذف (Edit / Delete / Void)',
    noEditsRecorded: 'لا توجد تعديلات أو حذف مسجل في هذا الشفت',
    cannotCloseUnpaidTitle: 'لا يمكن إغلاق المطعم لوجود طلبات غير مدفوعة',
    cannotCloseUnpaidDesc: 'يرجى دفع أو تسوية الطلبات التالية أولاً قبل إغلاق المطعم:',
    printReport: 'طباعة 80mm',
    downloadReport: 'تحميل 80mm',
    confirmCloseRestaurant: 'إغلاق المطعم، إرسال واتساب وبدء يوم جديد',
    revenue: 'الإيرادات',
    discounts: 'الخصومات',
    tips: 'البقشيش',
    expectedDrawer: 'المتوقع في الصندوق',
    shiftClosed: 'تم إغلاق اليوم بنجاح',
    shiftOpened: 'تم بدء اليوم بنجاح',
    billClosed: 'تم تحصيل الفاتورة وإغلاقها (Paid)',
    tableRequired: 'رقم الطاولة مطلوب',
    customerRequired: 'اسم الزبون ورقم الهاتف مطلوبان',
    subtotal: 'المجموع الفرعي',
    total: 'الإجمالي',
    errorGeneric: 'حدث خطأ أثناء تنفيذ العملية',
    orderItemsCount: 'عناصر الطلب',
    whatsappNoPhone: 'رقم واتساب صاحب المطعم غير مضبوط',
  },
  en: {
    activeOrders: 'Active Orders',
    allOrders: 'All Orders',
    newOrder: 'New Order',
    noActiveOrders: 'No active orders right now',
    noOrders: 'No orders found',
    chooseType: 'Select order type',
    dineIn: 'Dine-in',
    takeaway: 'Takeaway',
    delivery: 'Delivery',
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
    itemNotePlaceholder: 'Kitchen note...',
    confirmOrder: 'Confirm Item',
    currentOrder: 'Current Order',
    emptyCart: 'No new items in current order',
    sendToProcess: 'Send to process the order',
    guests: 'guests',
    table: 'Table',
    sync: 'Sync',
    offline: 'Offline',
    orderSent: 'Order sent successfully',
    queuedOffline: 'Saved offline for sync',
    staffAuthTitle: 'Cashier Password Required',
    staffPasswordPlaceholder: 'Enter password',
    wrongPassword: 'Incorrect password',
    unlockStaff: 'Confirm',
    viewDetails: 'Order Details',
    orderDetails: 'Order Details',
    sortByUpdated: 'Last updated',
    sortByTable: 'Table numbers',
    cashierOnly: 'This page is restricted to cashier staff only.',
    pay: 'Pay',
    edit: 'Edit',
    editPasswordTitle: 'Edit / Void Password',
    editOrderModalTitle: 'Edit Order',
    saveEdit: 'Save Edit',
    orderUpdated: 'Order updated successfully',
    removeItem: 'Remove item',
    clearPayment: 'Reset Payment (Unpaid)',
    clearTips: 'Clear Tips',
    paymentStatusLabel: 'Payment Status',
    paymentMethodLabel: 'Payment Method',
    unpaid: 'Unpaid',
    paid: 'Paid',
    refunded: 'Refunded',
    paymentTitle: 'Payment & Close Bill',
    cash: 'Cash',
    card: 'Card',
    other: 'Split / Other',
    addPayment: 'Add Payment',
    splitPaymentsTitle: 'Split Payments',
    remainingDue: 'Remaining Due',
    totalPaid: 'Total Paid',
    tipPrompt: 'Did the customer leave Tips?',
    tipAmount: 'Tip amount',
    cashReceived: 'Cash received',
    changeDue: 'Change due',
    insufficientCash: 'Total paid is less than total bill',
    discountScope: 'Manual Discount (%)',
    noDiscount: 'No Discount',
    discountWholeBill: 'Whole Bill (%)',
    discountSelectedItems: 'Selected Items (%)',
    discountPercentLabel: 'Discount %',
    exclusiveDiscountNote: 'Whole bill discount and item discounts cannot be combined',
    closeBill: 'Close Bill',
    startDay: 'Start Day',
    startDayTitle: 'Start Day — Opening Drawer Cash',
    openingCash: 'Opening cash in drawer',
    closingCash: 'Closing drawer count',
    closeRestaurant: 'Close Restaurant',
    closeRestaurantTitle: 'End of Day Summary',
    editAuditLog: 'Edit / Delete / Void Audit Log',
    noEditsRecorded: 'No edits or deletions recorded in this shift',
    cannotCloseUnpaidTitle: 'Cannot close restaurant while unpaid orders remain',
    cannotCloseUnpaidDesc: 'Please pay or settle the following open orders before closing:',
    printReport: 'Print 80mm',
    downloadReport: 'Download 80mm',
    confirmCloseRestaurant: 'Close Restaurant, Send WhatsApp & Start Day',
    revenue: 'Revenue',
    discounts: 'Discounts',
    tips: 'Tips',
    expectedDrawer: 'Expected in Drawer',
    shiftClosed: 'Day closed successfully',
    shiftOpened: 'Day started successfully',
    billClosed: 'Bill paid and closed (Paid)',
    tableRequired: 'Table number is required',
    customerRequired: 'Customer name and phone are required',
    subtotal: 'Subtotal',
    total: 'Total',
    errorGeneric: 'An error occurred',
    orderItemsCount: 'Order items',
    whatsappNoPhone: 'Owner WhatsApp phone is not configured',
  },
  fr: {
    activeOrders: 'Commandes actives',
    allOrders: 'Toutes les commandes',
    newOrder: 'Nouvelle commande',
    noActiveOrders: 'Aucune commande active',
    noOrders: 'Aucune commande',
    chooseType: 'Choisir le type',
    dineIn: 'Sur place',
    takeaway: 'À emporter',
    delivery: 'Livraison',
    tableNumber: 'Numéro de table',
    guestsCount: 'Nombre de clients',
    customerName: 'Nom du client',
    customerPhone: 'Téléphone',
    deliveryPlatform: 'Plateforme de livraison',
    start: 'Démarrer',
    back: 'Retour',
    categoriesTitle: 'Catégories',
    searchPlaceholder: 'Rechercher un produit...',
    quantity: 'Quantité',
    itemNotePlaceholder: 'Note cuisine...',
    confirmOrder: 'Confirmer',
    currentOrder: 'Commande actuelle',
    emptyCart: 'Aucun nouvel article',
    sendToProcess: 'Envoyer en préparation',
    guests: 'pers.',
    table: 'Table',
    sync: 'Sync',
    offline: 'Hors ligne',
    orderSent: 'Commande envoyée',
    queuedOffline: 'Enregistré hors ligne',
    staffAuthTitle: 'Mot de passe caissier',
    staffPasswordPlaceholder: 'Mot de passe',
    wrongPassword: 'Mot de passe incorrect',
    unlockStaff: 'Valider',
    viewDetails: 'Détails',
    orderDetails: 'Détails de la commande',
    sortByUpdated: 'Dernière mise à jour',
    sortByTable: 'Numéros de table',
    cashierOnly: 'Page réservée au rôle cashier uniquement.',
    pay: 'Payer',
    edit: 'Modifier',
    editPasswordTitle: 'Mot de passe modification / annulation',
    editOrderModalTitle: 'Modifier la commande',
    saveEdit: 'Enregistrer',
    orderUpdated: 'Commande mise à jour',
    removeItem: 'Supprimer',
    clearPayment: 'Annuler paiement (Unpaid)',
    clearTips: 'Supprimer pourboire',
    paymentStatusLabel: 'Statut paiement',
    paymentMethodLabel: 'Mode de paiement',
    unpaid: 'Unpaid',
    paid: 'Paid',
    refunded: 'Refunded',
    paymentTitle: 'Paiement & Clôture',
    cash: 'Espèces',
    card: 'Carte',
    other: 'Partagé / Autre',
    addPayment: 'Ajouter paiement',
    splitPaymentsTitle: 'Paiements multiples',
    remainingDue: 'Reste à payer',
    totalPaid: 'Total payé',
    tipPrompt: 'Pourboire (Tips) ?',
    tipAmount: 'Montant pourboire',
    cashReceived: 'Espèces reçues',
    changeDue: 'Monnaie à rendre',
    insufficientCash: 'Total payé inférieur au montant de la facture',
    discountScope: 'Remise manuelle (%)',
    noDiscount: 'Sans remise',
    discountWholeBill: 'Facture complète (%)',
    discountSelectedItems: 'Articles sélectionnés (%)',
    discountPercentLabel: 'Remise %',
    exclusiveDiscountNote: 'Remise globale et remise par article sont exclusives',
    closeBill: 'Clôturer facture',
    startDay: 'Démarrer journée',
    startDayTitle: 'Démarrer journée — Fond de caisse',
    openingCash: 'Fond de caisse initial',
    closingCash: 'Comptage de clôture',
    closeRestaurant: 'Fermer restaurant',
    closeRestaurantTitle: 'Clôture journalière',
    editAuditLog: 'Journal modifications / suppressions',
    noEditsRecorded: 'Aucune modification enregistrée',
    cannotCloseUnpaidTitle: 'Impossible de clôturer : commandes impayées',
    cannotCloseUnpaidDesc: 'Veuillez régler ces commandes avant de clôturer :',
    printReport: 'Imprimer 80mm',
    downloadReport: 'Télécharger 80mm',
    confirmCloseRestaurant: 'Clôturer, WhatsApp & Nouveau jour',
    revenue: 'Revenus',
    discounts: 'Remises',
    tips: 'Pourboires',
    expectedDrawer: 'Attendu en caisse',
    shiftClosed: 'Journée clôturée',
    shiftOpened: 'Journée démarrée',
    billClosed: 'Facture payée et clôturée (Paid)',
    tableRequired: 'Numéro de table requis',
    customerRequired: 'Nom et téléphone requis',
    subtotal: 'Sous-total',
    total: 'Total',
    errorGeneric: 'Une erreur est survenue',
    orderItemsCount: 'Articles',
    whatsappNoPhone: 'Numéro WhatsApp propriétaire non configuré',
  },
  es: {
    activeOrders: 'Pedidos activos',
    allOrders: 'Todos los pedidos',
    newOrder: 'Nuevo pedido',
    noActiveOrders: 'No hay pedidos activos',
    noOrders: 'Sin pedidos',
    chooseType: 'Tipo de pedido',
    dineIn: 'En local',
    takeaway: 'Para llevar',
    delivery: 'Entrega',
    tableNumber: 'Mesa',
    guestsCount: 'Comensales',
    customerName: 'Nombre',
    customerPhone: 'Teléfono',
    deliveryPlatform: 'Plataforma de entrega',
    start: 'Iniciar',
    back: 'Volver',
    categoriesTitle: 'Categorías',
    searchPlaceholder: 'Buscar...',
    quantity: 'Cantidad',
    itemNotePlaceholder: 'Nota cocina...',
    confirmOrder: 'Confirmar',
    currentOrder: 'Pedido actual',
    emptyCart: 'Sin artículos nuevos',
    sendToProcess: 'Enviar a cocina',
    guests: 'pers.',
    table: 'Mesa',
    sync: 'Sync',
    offline: 'Sin conexión',
    orderSent: 'Pedido enviado',
    queuedOffline: 'Guardado sin conexión',
    staffAuthTitle: 'Contraseña de cajero',
    staffPasswordPlaceholder: 'Contraseña',
    wrongPassword: 'Contraseña incorrecta',
    unlockStaff: 'Confirmar',
    viewDetails: 'Detalles',
    orderDetails: 'Detalles del pedido',
    sortByUpdated: 'Última actualización',
    sortByTable: 'Números de mesa',
    cashierOnly: 'Solo para personal cashier.',
    pay: 'Pagar',
    edit: 'Editar',
    editPasswordTitle: 'Contraseña de edición / anulación',
    editOrderModalTitle: 'Editar pedido',
    saveEdit: 'Guardar',
    orderUpdated: 'Pedido actualizado',
    removeItem: 'Eliminar',
    clearPayment: 'Quitar pago (Unpaid)',
    clearTips: 'Quitar propina',
    paymentStatusLabel: 'Estado de pago',
    paymentMethodLabel: 'Método de pago',
    unpaid: 'Unpaid',
    paid: 'Paid',
    refunded: 'Refunded',
    paymentTitle: 'Pago y cierre',
    cash: 'Efectivo',
    card: 'Tarjeta',
    other: 'Dividir / Otro',
    addPayment: 'Añadir pago',
    splitPaymentsTitle: 'Pagos divididos',
    remainingDue: 'Restante',
    totalPaid: 'Total pagado',
    tipPrompt: '¿Dejó propina?',
    tipAmount: 'Propina',
    cashReceived: 'Efectivo recibido',
    changeDue: 'Cambio',
    insufficientCash: 'El total pagado es menor que la cuenta',
    discountScope: 'Descuento manual (%)',
    noDiscount: 'Sin descuento',
    discountWholeBill: 'Factura completa (%)',
    discountSelectedItems: 'Productos seleccionados (%)',
    discountPercentLabel: 'Descuento %',
    exclusiveDiscountNote: 'No se puede combinar descuento global y por producto',
    closeBill: 'Cerrar cuenta',
    startDay: 'Iniciar día',
    startDayTitle: 'Iniciar día — Caja inicial',
    openingCash: 'Efectivo inicial',
    closingCash: 'Cierre de caja',
    closeRestaurant: 'Cerrar restaurante',
    closeRestaurantTitle: 'Cierre del día',
    editAuditLog: 'Registro de ediciones / eliminaciones',
    noEditsRecorded: 'Sin ediciones registradas',
    cannotCloseUnpaidTitle: 'No se puede cerrar con pedidos sin pagar',
    cannotCloseUnpaidDesc: 'Paga o cierra estos pedidos antes de cerrar el restaurante:',
    printReport: 'Imprimir 80mm',
    downloadReport: 'Descargar 80mm',
    confirmCloseRestaurant: 'Cerrar, WhatsApp y empezar día',
    revenue: 'Ingresos',
    discounts: 'Descuentos',
    tips: 'Propinas',
    expectedDrawer: 'Esperado en caja',
    shiftClosed: 'Día cerrado',
    shiftOpened: 'Día iniciado',
    billClosed: 'Cuenta cerrada (Paid)',
    tableRequired: 'Mesa requerida',
    customerRequired: 'Nombre y teléfono requeridos',
    subtotal: 'Subtotal',
    total: 'Total',
    errorGeneric: 'Ocurrió un error',
    orderItemsCount: 'Productos',
    whatsappNoPhone: 'Teléfono WhatsApp del dueño no configurado',
  },
  ru: {
    activeOrders: 'Активные заказы',
    allOrders: 'Все заказы',
    newOrder: 'Новый заказ',
    noActiveOrders: 'Нет активных заказов',
    noOrders: 'Заказов нет',
    chooseType: 'Тип заказа',
    dineIn: 'В зале',
    takeaway: 'С собой',
    delivery: 'Доставка',
    tableNumber: 'Стол',
    guestsCount: 'Гостей',
    customerName: 'Имя',
    customerPhone: 'Телефон',
    deliveryPlatform: 'Служба доставки',
    start: 'Начать',
    back: 'Назад',
    categoriesTitle: 'Категории',
    searchPlaceholder: 'Поиск...',
    quantity: 'Количество',
    itemNotePlaceholder: 'Заметка...',
    confirmOrder: 'Подтвердить',
    currentOrder: 'Текущий заказ',
    emptyCart: 'Нет новых блюд',
    sendToProcess: 'Отправить в работу',
    guests: 'гост.',
    table: 'Стол',
    sync: 'Синхр.',
    offline: 'Офлайн',
    orderSent: 'Заказ отправлен',
    queuedOffline: 'Сохранено офлайн',
    staffAuthTitle: 'Пароль кассира',
    staffPasswordPlaceholder: 'Введите пароль',
    wrongPassword: 'Неверный пароль',
    unlockStaff: 'Подтвердить',
    viewDetails: 'Детали',
    orderDetails: 'Детали заказа',
    sortByUpdated: 'По обновлению',
    sortByTable: 'По столам',
    cashierOnly: 'Доступно только для роли cashier.',
    pay: 'Оплата',
    edit: 'Изменить',
    editPasswordTitle: 'Пароль редактирования / отмены',
    editOrderModalTitle: 'Редактирование заказа',
    saveEdit: 'Сохранить',
    orderUpdated: 'Заказ обновлён',
    removeItem: 'Удалить',
    clearPayment: 'Сбросить оплату (Unpaid)',
    clearTips: 'Убрать чаевые',
    paymentStatusLabel: 'Статус оплаты',
    paymentMethodLabel: 'Способ оплаты',
    unpaid: 'Unpaid',
    paid: 'Paid',
    refunded: 'Refunded',
    paymentTitle: 'Оплата и закрытие чека',
    cash: 'Наличные',
    card: 'Карта',
    other: 'Разделить / Другое',
    addPayment: 'Добавить платёж',
    splitPaymentsTitle: 'Раздельные платежи',
    remainingDue: 'Остаток',
    totalPaid: 'Оплачено всего',
    tipPrompt: 'Есть чаевые?',
    tipAmount: 'Чаевые',
    cashReceived: 'Получено наличными',
    changeDue: 'Сдача',
    insufficientCash: 'Сумма оплат меньше чека',
    discountScope: 'Ручная скидка (%)',
    noDiscount: 'Без скидки',
    discountWholeBill: 'Весь чек (%)',
    discountSelectedItems: 'Выбранные позиции (%)',
    discountPercentLabel: 'Скидка %',
    exclusiveDiscountNote: 'Нельзя совмещать скидку на весь чек и на позиции',
    closeBill: 'Закрыть чек',
    startDay: 'Начать день',
    startDayTitle: 'Начать день — Касса на начало дня',
    openingCash: 'Наличные в кассе',
    closingCash: 'Наличные при закрытии',
    closeRestaurant: 'Закрыть ресторан',
    closeRestaurantTitle: 'Закрытие смены',
    editAuditLog: 'Журнал правок / удалений',
    noEditsRecorded: 'Правок не зафиксировано',
    cannotCloseUnpaidTitle: 'Нельзя закрыть смену при неоплаченных заказах',
    cannotCloseUnpaidDesc: 'Оплатите или закройте эти заказы перед закрытием:',
    printReport: 'Печать 80mm',
    downloadReport: 'Скачать 80mm',
    confirmCloseRestaurant: 'Закрыть, WhatsApp и новый день',
    revenue: 'Выручка',
    discounts: 'Скидки',
    tips: 'Чаевые',
    expectedDrawer: 'Ожидаемо в кассе',
    shiftClosed: 'Смена закрыта',
    shiftOpened: 'Смена открыта',
    billClosed: 'Чек оплачен и закрыт (Paid)',
    tableRequired: 'Укажите номер стола',
    customerRequired: 'Укажите имя и телефон',
    subtotal: 'Подытог',
    total: 'Итого',
    errorGeneric: 'Произошла ошибка',
    orderItemsCount: 'Позиции',
    whatsappNoPhone: 'Телефон WhatsApp владельца не задан',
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
    auth: { persistSession: true, autoRefreshToken: true },
  });
  g.__allinone_supabase__ = client;
  return client;
}

const SMART_CACHE_KEY = 'pos_smart_translations_v1';

function readTranslationCache(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SMART_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeTranslationCache(cache: Record<string, string>) {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(cache);
    const trimmed = entries.length > 600 ? Object.fromEntries(entries.slice(-600)) : cache;
    localStorage.setItem(SMART_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore
  }
}

function buildStaffTarget(recordId?: string | null): LanguageTarget {
  return recordId
    ? { scope: 'staff', recordId }
    : { scope: 'staff' };
}

function resolveItemName(item: MenuItemRow, lang: PreferredLanguage): string {
  const tr = item.translations || {};
  return (
    tr[lang]?.name?.trim() ||
    tr.en?.name?.trim() ||
    tr.ar?.name?.trim() ||
    item.category_key ||
    'Item'
  );
}

function resolveCategoryTitle(cat: MenuCategoryRow, lang: PreferredLanguage): string {
  const tMap = cat.title_i18n || {};
  return tMap[lang]?.trim() || tMap.en?.trim() || tMap.ar?.trim() || cat.category_key;
}

function isPromotionActiveNow(promo: PromotionRow, now: Date): boolean {
  if (!promo.is_active) return false;
  const todayStr = now.toISOString().slice(0, 10);
  if (promo.starts_at && todayStr < promo.starts_at) return false;
  if (promo.ends_at && todayStr > promo.ends_at) return false;

  if (promo.schedule_mode === 'custom') {
    const dayKeys = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const dayKey = dayKeys[now.getDay()];
    if (promo.active_days?.length && !promo.active_days.includes(dayKey)) return false;
    if (promo.start_time && promo.end_time) {
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const curTime = `${hh}:${mm}`;
      if (curTime < promo.start_time.slice(0, 5) || curTime > promo.end_time.slice(0, 5)) {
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

function formatOwnerWhatsAppReport(params: {
  lang: PreferredLanguage;
  restaurantName: string;
  businessDate: string;
  openingCash: number;
  closingCash: number;
  expectedCash: number;
  cashRevenue: number;
  cardRevenue: number;
  otherRevenue: number;
  totalRevenue: number;
  totalDiscounts: number;
  totalTips: number;
  ordersCount: number;
  editsCount: number;
  currency: string;
}): string {
  const {
    lang,
    restaurantName,
    businessDate,
    openingCash,
    closingCash,
    expectedCash,
    cashRevenue,
    cardRevenue,
    otherRevenue,
    totalRevenue,
    totalDiscounts,
    totalTips,
    ordersCount,
    editsCount,
    currency,
  } = params;
  const diff = Number((closingCash - expectedCash).toFixed(2));

  if (lang === 'en') {
    return [
      `📊 *END OF DAY EXECUTIVE REPORT*`,
      `🏪 *${restaurantName}*`,
      `📅 Date: ${businessDate}`,
      `────────────────────`,
      `🧾 Paid Orders: *${ordersCount}*`,
      `💰 Total Revenue: *${totalRevenue.toFixed(2)} ${currency}*`,
      `  • Cash: ${cashRevenue.toFixed(2)} ${currency}`,
      `  • Card: ${cardRevenue.toFixed(2)} ${currency}`,
      `  • Split/Other: ${otherRevenue.toFixed(2)} ${currency}`,
      `🏷️ Discounts: ${totalDiscounts.toFixed(2)} ${currency}`,
      `🎁 Tips: ${totalTips.toFixed(2)} ${currency}`,
      `────────────────────`,
      `💵 Opening Drawer: ${openingCash.toFixed(2)} ${currency}`,
      `🧮 Expected Drawer: ${expectedCash.toFixed(2)} ${currency}`,
      `📥 Closing Count: ${closingCash.toFixed(2)} ${currency}`,
      `⚖️ Variance: ${diff >= 0 ? '+' : ''}${diff.toFixed(2)} ${currency}`,
      `🛠️ Edits / Deletions: *${editsCount}*`,
    ].join('\n');
  }

  if (lang === 'fr') {
    return [
      `📊 *RAPPORT DE CLÔTURE JOURNALIÈRE*`,
      `🏪 *${restaurantName}*`,
      `📅 Date : ${businessDate}`,
      `────────────────────`,
      `🧾 Commandes payées : *${ordersCount}*`,
      `💰 Chiffre d'affaires : *${totalRevenue.toFixed(2)} ${currency}*`,
      `  • Espèces : ${cashRevenue.toFixed(2)} ${currency}`,
      `  • Carte : ${cardRevenue.toFixed(2)} ${currency}`,
      `  • Partagé/Autre : ${otherRevenue.toFixed(2)} ${currency}`,
      `🏷️ Remises : ${totalDiscounts.toFixed(2)} ${currency}`,
      `🎁 Pourboires : ${totalTips.toFixed(2)} ${currency}`,
      `────────────────────`,
      `💵 Fond initial : ${openingCash.toFixed(2)} ${currency}`,
      `🧮 Attendu en caisse : ${expectedCash.toFixed(2)} ${currency}`,
      `📥 Comptage clôture : ${closingCash.toFixed(2)} ${currency}`,
      `⚖️ Écart : ${diff >= 0 ? '+' : ''}${diff.toFixed(2)} ${currency}`,
      `🛠️ Modifications / Suppressions : *${editsCount}*`,
    ].join('\n');
  }

  if (lang === 'es') {
    return [
      `📊 *REPORTE EJECUTIVO DE CIERRE*`,
      `🏪 *${restaurantName}*`,
      `📅 Fecha: ${businessDate}`,
      `────────────────────`,
      `🧾 Pedidos pagados: *${ordersCount}*`,
      `💰 Ingresos totales: *${totalRevenue.toFixed(2)} ${currency}*`,
      `  • Efectivo: ${cashRevenue.toFixed(2)} ${currency}`,
      `  • Tarjeta: ${cardRevenue.toFixed(2)} ${currency}`,
      `  • Dividido/Otro: ${otherRevenue.toFixed(2)} ${currency}`,
      `🏷️ Descuentos: ${totalDiscounts.toFixed(2)} ${currency}`,
      `🎁 Propinas: ${totalTips.toFixed(2)} ${currency}`,
      `────────────────────`,
      `💵 Caja inicial: ${openingCash.toFixed(2)} ${currency}`,
      `🧮 Esperado en caja: ${expectedCash.toFixed(2)} ${currency}`,
      `📥 Cierre físico: ${closingCash.toFixed(2)} ${currency}`,
      `⚖️ Diferencia: ${diff >= 0 ? '+' : ''}${diff.toFixed(2)} ${currency}`,
      `🛠️ Ediciones / Eliminaciones: *${editsCount}*`,
    ].join('\n');
  }

  if (lang === 'ru') {
    return [
      `📊 *ОТЧЁТ О ЗАКРЫТИИ СМЕНЫ*`,
      `🏪 *${restaurantName}*`,
      `📅 Дата: ${businessDate}`,
      `────────────────────`,
      `🧾 Оплачено заказов: *${ordersCount}*`,
      `💰 Выручка: *${totalRevenue.toFixed(2)} ${currency}*`,
      `  • Наличные: ${cashRevenue.toFixed(2)} ${currency}`,
      `  • Карта: ${cardRevenue.toFixed(2)} ${currency}`,
      `  • Раздельно/Другое: ${otherRevenue.toFixed(2)} ${currency}`,
      `🏷️ Скидки: ${totalDiscounts.toFixed(2)} ${currency}`,
      `🎁 Чаевые: ${totalTips.toFixed(2)} ${currency}`,
      `────────────────────`,
      `💵 Касса на старт: ${openingCash.toFixed(2)} ${currency}`,
      `🧮 Ожидаемо в кассе: ${expectedCash.toFixed(2)} ${currency}`,
      `📥 Факт при закрытии: ${closingCash.toFixed(2)} ${currency}`,
      `⚖️ Расхождение: ${diff >= 0 ? '+' : ''}${diff.toFixed(2)} ${currency}`,
      `🛠️ Правки / Удаления: *${editsCount}*`,
    ].join('\n');
  }

  return [
    `📊 *التقرير الختامي لإغلاق اليوم*`,
    `🏪 *${restaurantName}*`,
    `📅 التاريخ: ${businessDate}`,
    `────────────────────`,
    `🧾 عدد الطلبات المدفوعة: *${ordersCount}*`,
    `💰 إجمالي الإيرادات: *${totalRevenue.toFixed(2)} ${currency}*`,
    `  • نقداً (Cash): ${cashRevenue.toFixed(2)} ${currency}`,
    `  • بطاقة (Card): ${cardRevenue.toFixed(2)} ${currency}`,
    `  • مقسم/أخرى: ${otherRevenue.toFixed(2)} ${currency}`,
    `🏷️ الخصومات: ${totalDiscounts.toFixed(2)} ${currency}`,
    `🎁 البقشيش (Tips): ${totalTips.toFixed(2)} ${currency}`,
    `────────────────────`,
    `💵 رصيد الصندوق الافتتاحي: ${openingCash.toFixed(2)} ${currency}`,
    `🧮 المتوقع في الصندوق: ${expectedCash.toFixed(2)} ${currency}`,
    `📥 الجرد الفعلي عند الإغلاق: ${closingCash.toFixed(2)} ${currency}`,
    `⚖️ الفارق: ${diff >= 0 ? '+' : ''}${diff.toFixed(2)} ${currency}`,
    `🛠️ التعديلات والحذف (Edit/Delete): *${editsCount}*`,
  ].join('\n');
}

export default function CashierPosPage() {
  const params = useParams<{ ID?: string; id?: string }>();
  const pathname = usePathname();
  const router = useRouter();

  const restaurantId = useMemo(() => {
    const raw = params?.ID ?? params?.id;
    if (typeof raw === 'string' && raw.trim()) return decodeURIComponent(raw.trim());
    const match = (pathname || '').match(/\/staff\/([^/]+)/i);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.ID, params?.id, pathname]);

  const [theme, setTheme] = useState<'dark' | 'morning'>('dark');
  const [lang, setLang] = useState<PreferredLanguage>(() => {
    if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
    return (
      readGoogleTranslateCookie() ||
      readCachedLanguage('staff', buildStaffTarget()) ||
      DEFAULT_LANGUAGE
    );
  });

  const t: I18nStrings = I18N[lang] ?? I18N.en;
  const dir = lang === 'ar' ? 'rtl' : 'ltr';

  // Smart Translation Cache + API fallback
  const [smartCache, setSmartCache] = useState<Record<string, string>>(() => readTranslationCache());
  const inflightTranslationsRef = useRef<Set<string>>(new Set());
  const selectedStaffIdRef = useRef<string>('');

  const applyStaffLanguage = useCallback(
    (
      nextLang: PreferredLanguage,
      options?: { staffId?: string; persistDb?: boolean; forceReload?: boolean }
    ) => {
      const norm = normalizeAppLanguage(nextLang);
      setLang(norm);
      const staffId = options?.staffId || selectedStaffIdRef.current || null;
      const target = buildStaffTarget(staffId);
      writeCachedLanguage(norm, 'staff', target);
      applyDocumentLanguage(norm, {
        syncGoogleTranslateCookie: true,
        forceReload: Boolean(options?.forceReload),
      });

      if (options?.persistDb && staffId) {
        const supabase = getSupabaseClient();
        if (supabase) {
          const persistLanguage = updateLanguageInDatabase as unknown as (
            client: SupabaseClient,
            target: LanguageTarget,
            language: PreferredLanguage
          ) => unknown;
          void persistLanguage(supabase, target, norm);
        }
      }
    },
    []
  );

  const smartTranslate = useCallback(
    (text: string | null | undefined): string => {
      const raw = (text || '').trim();
      if (!raw) return '';
      const key = `${lang}:${raw}`;
      if (smartCache[key]) return smartCache[key];

      if (
        !inflightTranslationsRef.current.has(key) &&
        typeof window !== 'undefined' &&
        navigator.onLine
      ) {
        inflightTranslationsRef.current.add(key);
        fetch('/api/translate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: raw, targetLang: lang }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            const translated =
              typeof data?.translatedText === 'string' ? data.translatedText.trim() : '';
            if (translated) {
              setSmartCache((prev) => {
                const updated = { ...prev, [key]: translated };
                writeTranslationCache(updated);
                return updated;
              });
            }
          })
          .catch(() => {
            // silent fallback to raw text
          })
          .finally(() => {
            inflightTranslationsRef.current.delete(key);
          });
      }
      return raw;
    },
    [lang, smartCache]
  );

  const [viewMode, setViewMode] = useState<'active_orders' | 'all_orders' | 'categories' | 'items'>('active_orders');
  const [ordersSortMode, setOrdersSortMode] = useState<OrdersSortMode>('updated_at');
  const [newOrderModalOpen, setNewOrderModalOpen] = useState(false);

  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const [cashierList, setCashierList] = useState<StaffOption[]>([]);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [unauthorizedRole, setUnauthorizedRole] = useState<boolean>(false);

  // Shift (Start Day / Close Restaurant)
  const [currentShift, setCurrentShift] = useState<ShiftRow | null>(null);
  const [startDayModalOpen, setStartDayModalOpen] = useState(false);
  const [openingCashInput, setOpeningCashInput] = useState<string>('0');
  const [closeRestaurantModalOpen, setCloseRestaurantModalOpen] = useState(false);
  const [closingCashInput, setClosingCashInput] = useState<string>('');
  const [unpaidBlockOrders, setUnpaidBlockOrders] = useState<OrderRow[] | null>(null);

  // Staff switch auth
  const [pendingStaffSwitch, setPendingStaffSwitch] = useState<StaffOption | null>(null);
  const [staffPasswordInput, setStaffPasswordInput] = useState('');
  const [staffAuthError, setStaffAuthError] = useState('');

  // Edit / Void password modal
  const [pendingEditOrder, setPendingEditOrder] = useState<OrderRow | null>(null);
  const [editPasswordInput, setEditPasswordInput] = useState('');
  const [editPasswordError, setEditPasswordError] = useState('');

  // Full Edit Order Modal
  const [editOrderModal, setEditOrderModal] = useState<{
    order: OrderRow;
    items: OrderItemRow[];
    removedItemIds: string[];
    pendingLogs: OrderEditLogEntry[];
    paymentStatus: PaymentStatus;
    paymentMethod: string;
    tipAmount: string;
    discountAmount: string;
    cashReceived: string;
    changeDue: string;
  } | null>(null);

  // Pay / Close Bill modal (supports Split Payments via `other` / Add Payment)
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
  const [discountMode, setDiscountMode] = useState<'none' | 'whole_bill' | 'selected_items'>('none');
  const [discountPercentInput, setDiscountPercentInput] = useState<string>('0');
  const [selectedDiscountItemIds, setSelectedDiscountItemIds] = useState<string[]>([]);

  const [categories, setCategories] = useState<MenuCategoryRow[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<MenuCategoryRow | null>(null);
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [promotions, setPromotions] = useState<PromotionRow[]>([]);
  const [promoItems, setPromoItems] = useState<PromotionItemRow[]>([]);

  const [activeOrders, setActiveOrders] = useState<OrderRow[]>([]);
  const [allOrders, setAllOrders] = useState<OrderRow[]>([]);

  const [detailOrder, setDetailOrder] = useState<{ order: OrderRow; items: OrderItemRow[] } | null>(null);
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
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const queueStorageKey = `pos_offline_queue_${restaurantId}`;

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  }, []);

  useEffect(() => {
    selectedStaffIdRef.current = selectedStaffId;
  }, [selectedStaffId]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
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

  const loadData = useCallback(async () => {
    if (!restaurantId) return;
    const supabase: SupabaseClient | null = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [restRes, catRes, itemRes, staffRes, promoRes, ordersRes, shiftRes] = await Promise.all([
        supabase
          .from('restaurants')
          .select(
            'id, name, logo_url, currency_code, preferred_language, timezone, whatsapp_phone, has_company_delivery, delivery_platform_name, accepts_whatsapp_orders, payment_types, tips_collection_enabled, edit_void_password'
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
          .select('id, full_name, role, username, password_plain, preferred_language')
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
      ]);

      const restData = (restRes.data as RestaurantRow | null) || null;
      if (restData) {
        setRestaurant(restData);
        setDeliveryPlatform(restData.delivery_platform_name?.trim() || '');
        const methods =
          Array.isArray(restData.payment_types) && restData.payment_types.length > 0
            ? restData.payment_types
            : (['cash', 'card', 'other'] as PaymentMethod[]);
        setPaymentMethod(methods[0]);
      }

      setCategories((catRes.data ?? []) as MenuCategoryRow[]);
      setItems(((itemRes.data ?? []) as MenuItemRow[]).filter((it) => it.is_available === true));

      const allStaff = (staffRes.data ?? []) as StaffOption[];
      const cashiersOnly = allStaff.filter((s) => s.role === 'cashier');
      setCashierList(cashiersOnly);
      setUnauthorizedRole(allStaff.length > 0 && cashiersOnly.length === 0);

      const currentStaffId = selectedStaffIdRef.current;
      const activeCashier =
        cashiersOnly.find((s) => s.id === currentStaffId) || cashiersOnly[0];

      if (activeCashier) {
        if (!currentStaffId) {
          setSelectedStaffId(activeCashier.id);
          selectedStaffIdRef.current = activeCashier.id;
        }
        const cookieLang = readGoogleTranslateCookie();
        const staffLang = normalizeAppLanguage(
          activeCashier.preferred_language ||
            restData?.preferred_language ||
            DEFAULT_LANGUAGE
        );
        const resolvedLang = cookieLang ?? staffLang;
        setLang(resolvedLang);
        writeCachedLanguage(staffLang, 'staff', buildStaffTarget(activeCashier.id));
        applyDocumentLanguage(resolvedLang, {
          syncGoogleTranslateCookie: false,
          forceReload: false,
        });
      } else if (restData?.preferred_language) {
        const restLang = normalizeAppLanguage(restData.preferred_language);
        const resolvedLang = readGoogleTranslateCookie() ?? restLang;
        setLang(resolvedLang);
        applyDocumentLanguage(resolvedLang, {
          syncGoogleTranslateCookie: false,
          forceReload: false,
        });
      }

      const promoRows = (promoRes.data ?? []) as PromotionRow[];
      setPromotions(promoRows);
      if (promoRows.length > 0) {
        const promoIds = promoRows.map((p) => p.id);
        const { data: piRows } = await supabase
          .from('restaurant_promotion_items')
          .select('promotion_id, menu_item_id')
          .in('promotion_id', promoIds);
        setPromoItems((piRows ?? []) as PromotionItemRow[]);
      } else {
        setPromoItems([]);
      }

      const allOrderRows = (ordersRes.data ?? []) as OrderRow[];
      setAllOrders(allOrderRows);
      setActiveOrders(allOrderRows.filter((o) => !['completed', 'cancelled'].includes(o.status)));

      const openShift = (shiftRes.data as ShiftRow | null) || null;
      setCurrentShift(openShift);
      if (!openShift) {
        setStartDayModalOpen(true);
      }
    } catch (err) {
      notify('error', (err as { message?: string })?.message || t.errorGeneric);
    } finally {
      setLoading(false);
    }
  }, [restaurantId, notify, t.errorGeneric]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const deliveryPlatformName = useMemo(
    () => restaurant?.delivery_platform_name?.trim() || '',
    [restaurant]
  );

  const availablePaymentTypes = useMemo<PaymentMethod[]>(() => {
    const raw = restaurant?.payment_types;
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.filter((m): m is PaymentMethod => m === 'cash' || m === 'card' || m === 'other');
    }
    return ['cash', 'card', 'other'];
  }, [restaurant]);

  const tipsEnabled = restaurant?.tips_collection_enabled !== false;

  const formatPaymentStatus = useCallback(
    (status: PaymentStatus) => {
      if (status === 'paid') return t.paid;
      if (status === 'refunded') return t.refunded;
      return t.unpaid;
    },
    [t.paid, t.refunded, t.unpaid]
  );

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
      setStaffAuthError(t.wrongPassword);
      return;
    }
    setSelectedStaffId(pendingStaffSwitch.id);
    selectedStaffIdRef.current = pendingStaffSwitch.id;
    const nextStaffLang = normalizeAppLanguage(
      pendingStaffSwitch.preferred_language ||
        restaurant?.preferred_language ||
        DEFAULT_LANGUAGE
    );
    applyStaffLanguage(nextStaffLang, {
      staffId: pendingStaffSwitch.id,
      persistDb: false,
      forceReload: true,
    });
    setPendingStaffSwitch(null);
    setStaffPasswordInput('');
    setStaffAuthError('');
  };

  const getItemDiscountPercent = useCallback(
    (menuItemId: string): number => {
      const now = new Date();
      const activePromos = promotions.filter((p) => isPromotionActiveNow(p, now));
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
      notify('error', t.tableRequired);
      return;
    }
    if (orderType === 'takeaway' && (!customerName.trim() || !customerPhone.trim())) {
      notify('error', t.customerRequired);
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
      setEditPasswordError(t.wrongPassword);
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
      removedItemIds: [],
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
      const logEntry: OrderEditLogEntry = {
        action: 'item_removed',
        order_id: prev.order.id,
        order_number: prev.order.order_number,
        item_name: target?.item_name || 'Item',
        from_qty: target?.quantity || 0,
        to_qty: 0,
        by_staff_id: selectedStaffId || null,
        at: new Date().toISOString(),
      };
      return {
        ...prev,
        items: prev.items.filter((i) => i.id !== itemId),
        removedItemIds: [...prev.removedItemIds, itemId],
        pendingLogs: [...prev.pendingLogs, logEntry],
      };
    });
  };

  const handleUpdateEditItemQty = (itemId: string, delta: number) => {
    setEditOrderModal((prev) => {
      if (!prev) return null;
      const target = prev.items.find((i) => i.id === itemId);
      if (!target) return prev;
      const nextQty = target.quantity + delta;
      const logEntry: OrderEditLogEntry = {
        action: nextQty <= 0 ? 'item_removed' : 'qty_changed',
        order_id: prev.order.id,
        order_number: prev.order.order_number,
        item_name: target.item_name,
        from_qty: target.quantity,
        to_qty: Math.max(0, nextQty),
        by_staff_id: selectedStaffId || null,
        at: new Date().toISOString(),
      };
      const nextItems = prev.items
        .map((i) => {
          if (i.id !== itemId) return i;
          if (nextQty <= 0) return null;
          return {
            ...i,
            quantity: nextQty,
            line_total: Number((Number(i.unit_price || 0) * nextQty).toFixed(2)),
          };
        })
        .filter((x): x is OrderItemRow => x !== null);

      const removed = nextItems.some((i) => i.id === itemId)
        ? prev.removedItemIds
        : [...prev.removedItemIds, itemId];
      return {
        ...prev,
        items: nextItems,
        removedItemIds: removed,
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
      const { order, items: nextItems, removedItemIds, pendingLogs } = editOrderModal;

      if (removedItemIds.length > 0) {
        const { error: delErr } = await supabase.from('order_items').delete().in('id', removedItemIds);
        if (delErr) throw delErr;
      }

      for (const it of nextItems) {
        const { error: itErr } = await supabase
          .from('order_items')
          .update({
            quantity: it.quantity,
            line_total: Number((Number(it.unit_price || 0) * it.quantity).toFixed(2)),
            notes: it.notes,
          })
          .eq('id', it.id);
        if (itErr) throw itErr;
      }

      const subtotal = Number(
        nextItems.reduce((s, i) => s + Number(i.unit_price || 0) * i.quantity, 0).toFixed(2)
      );
      const discountAmount = Math.max(0, Number(editOrderModal.discountAmount) || 0);
      const tipAmount = Math.max(0, Number(editOrderModal.tipAmount) || 0);
      const totalAmount = Math.max(0, Number((subtotal - discountAmount).toFixed(2)));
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
          action: editOrderModal.paymentStatus === 'unpaid' ? 'payment_reset' : 'status_changed',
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

      const existingLogs = Array.isArray(order.edit_items) ? order.edit_items : [];
      const mergedEditItems = [...existingLogs, ...extraLogs];

      const { error: ordErr } = await supabase
        .from('orders')
        .update({
          subtotal,
          discount_amount: discountAmount,
          tip_amount: tipAmount,
          total_amount: totalAmount,
          payment_status: editOrderModal.paymentStatus,
          payment_method:
            editOrderModal.paymentStatus === 'unpaid' ? null : editOrderModal.paymentMethod,
          cash_received: editOrderModal.paymentStatus === 'unpaid' ? null : cashReceived,
          change_due: editOrderModal.paymentStatus === 'unpaid' ? null : changeDue,
          edit_items: mergedEditItems,
          closed_at:
            editOrderModal.paymentStatus === 'paid' ? order.closed_at || new Date().toISOString() : null,
        })
        .eq('id', order.id);

      if (ordErr) throw ordErr;

      notify('success', t.orderUpdated);
      setEditOrderModal(null);
      await loadData();
    } catch (err) {
      notify('error', (err as { message?: string })?.message || t.errorGeneric);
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
    const initialTotal = Number(ord.total_amount || 0);
    setPayOrderModal({ order: ord, items: orderItems });
    setPaymentMethod(defaultMethod);
    setSplitMode(false);
    setSplitPayments([{ id: 'sp-1', method: 'cash', amount: Number(initialTotal.toFixed(2)) }]);
    setHasTip(false);
    setTipInput('0');
    setCashReceivedInput(initialTotal.toFixed(2));
    setDiscountMode('none');
    setDiscountPercentInput('0');
    setSelectedDiscountItemIds([]);
  };

  const toggleDiscountItem = (itemId: string) => {
    setDiscountMode('selected_items');
    setSelectedDiscountItemIds((prev) =>
      prev.includes(itemId) ? prev.filter((id) => id !== itemId) : [...prev, itemId]
    );
  };

  const payCalculation = useMemo(() => {
    if (!payOrderModal) {
      return {
        subtotal: 0,
        discountPercent: 0,
        manualDiscount: 0,
        finalBill: 0,
        tip: 0,
        grandTotal: 0,
        totalPaid: 0,
        remainingDue: 0,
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

    const finalBill = Math.max(0, Number((subtotal - manualDiscount).toFixed(2)));
    const tip = tipsEnabled && hasTip ? Math.max(0, Number(tipInput) || 0) : 0;
    const grandTotal = Number((finalBill + tip).toFixed(2));

    let totalPaid = 0;
    let cashReceived = 0;

    if (splitMode) {
      totalPaid = Number(
        splitPayments.reduce((s, p) => s + Math.max(0, Number(p.amount) || 0), 0).toFixed(2)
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

    const remainingDue = Math.max(0, Number((grandTotal - totalPaid).toFixed(2)));
    const changeDue =
      !splitMode && paymentMethod === 'cash'
        ? Math.max(0, Number((totalPaid - grandTotal).toFixed(2)))
        : splitMode && cashReceived > 0 && totalPaid > grandTotal
          ? Math.max(0, Number((totalPaid - grandTotal).toFixed(2)))
          : 0;

    const isEnoughPaid = totalPaid + 0.009 >= grandTotal;

    return {
      subtotal: Number(subtotal.toFixed(2)),
      discountPercent: pct,
      manualDiscount,
      finalBill,
      tip,
      grandTotal,
      totalPaid,
      remainingDue,
      cashReceived,
      changeDue,
      isEnoughPaid,
    };
  }, [
    payOrderModal,
    discountMode,
    discountPercentInput,
    selectedDiscountItemIds,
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
    const nextMethod: PaymentMethod = splitPayments.some((p) => p.method === 'cash') ? 'card' : 'cash';
    setSplitPayments((prev) => [
      ...prev,
      {
        id: `sp-${Date.now()}-${prev.length + 1}`,
        method: nextMethod,
        amount: Number(remaining.toFixed(2)),
      },
    ]);
  };

  const handleCloseBill = async () => {
    if (!payOrderModal || !restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (!payCalculation.isEnoughPaid) {
      notify('error', t.insufficientCash);
      return;
    }

    setSubmitting(true);
    try {
      const ord = payOrderModal.order;
      const totalDiscount = Number(((ord.discount_amount || 0) + payCalculation.manualDiscount).toFixed(2));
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
          tip_amount: payCalculation.tip,
          cash_received: payCalculation.cashReceived > 0 ? payCalculation.cashReceived : null,
          change_due: payCalculation.changeDue > 0 ? payCalculation.changeDue : null,
          total_amount: payCalculation.finalBill,
          closed_at: new Date().toISOString(),
        })
        .eq('id', ord.id);

      if (error) throw error;

      notify('success', t.billClosed);
      setPayOrderModal(null);
      await loadData();
    } catch (err) {
      notify('error', (err as { message?: string })?.message || t.errorGeneric);
    } finally {
      setSubmitting(false);
    }
  };

  // Start Day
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
      notify('success', t.shiftOpened);
    } catch (err) {
      notify('error', (err as { message?: string })?.message || t.errorGeneric);
    } finally {
      setSubmitting(false);
    }
  };

  // Shift summary + Edit/Delete/Void Audit Log for Close Restaurant
  const shiftSummary = useMemo(() => {
    const shiftStartMs = currentShift?.opened_at ? new Date(currentShift.opened_at).getTime() : 0;
    const shiftOrders = allOrders.filter((o) => {
      const tMs = new Date(o.closed_at || o.updated_at || o.created_at).getTime();
      return tMs >= shiftStartMs;
    });
    const paidOrders = shiftOrders.filter((o) => o.payment_status === 'paid');

    let cashRevenue = 0;
    let cardRevenue = 0;
    let otherRevenue = 0;
    let totalDiscounts = 0;
    let totalTips = 0;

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
    }

    const editLogs: OrderEditLogEntry[] = [];
    for (const o of shiftOrders) {
      if (Array.isArray(o.edit_items)) {
        for (const entry of o.edit_items) {
          editLogs.push(entry);
        }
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

    const totalRevenue = Number((cashRevenue + cardRevenue + otherRevenue).toFixed(2));
    const openingCash = Number(currentShift?.opening_cash || 0);
    const expectedCash = Number((openingCash + cashRevenue + totalTips).toFixed(2));

    return {
      paidOrders,
      editLogs,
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

  const build80mmReceiptHtml = useCallback(
    (closingCash: number) => {
      const bizDate = getBusinessDateInTimezone(restaurant?.timezone || 'Africa/Casablanca');
      const currencyCode = restaurant?.currency_code || 'USD';
      const rName = restaurant?.name || restaurantId;
      const logoHtml = restaurant?.logo_url
        ? `<img src="${restaurant.logo_url}" alt="${rName}" style="width:56px;height:56px;object-fit:cover;border-radius:8px;margin:0 auto 6px;display:block;" />`
        : '';

      const ordersRows = shiftSummary.paidOrders
        .map(
          (o) =>
            `<tr><td>#${o.order_number}</td><td>${o.payment_method || '-'}</td><td style="text-align:right;">${Number(o.total_amount).toFixed(2)}</td></tr>`
        )
        .join('');

      const editsRows = shiftSummary.editLogs
        .map(
          (e) =>
            `<li>#${e.order_number} — ${e.action}${e.item_name ? ` (${e.item_name} ${e.from_qty ?? ''}→${e.to_qty ?? ''})` : ''}${e.details ? ` [${e.details}]` : ''}</li>`
        )
        .join('');

      return `<!doctype html>
<html dir="${dir}">
<head>
<meta charset="utf-8" />
<title>80mm Report - ${bizDate}</title>
<style>
  @page { size: 80mm auto; margin: 3mm; }
  body { width: 74mm; margin: 0 auto; font-family: monospace, sans-serif; font-size: 11px; color: #000; }
  .center { text-align: center; }
  .line { border-top: 1px dashed #000; margin: 6px 0; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 2px 0; }
  ul { padding-inline-start: 14px; margin: 4px 0; }
</style>
</head>
<body>
  <div class="center">
    ${logoHtml}
    <div style="font-weight:bold;font-size:13px;">${rName}</div>
    <div>${bizDate}</div>
  </div>
  <div class="line"></div>
  <div>Opening Cash: ${shiftSummary.openingCash.toFixed(2)} ${currencyCode}</div>
  <div>Cash: ${shiftSummary.cashRevenue.toFixed(2)} ${currencyCode}</div>
  <div>Card: ${shiftSummary.cardRevenue.toFixed(2)} ${currencyCode}</div>
  <div>Split/Other: ${shiftSummary.otherRevenue.toFixed(2)} ${currencyCode}</div>
  <div>Discounts: ${shiftSummary.totalDiscounts.toFixed(2)} ${currencyCode}</div>
  <div>Tips: ${shiftSummary.totalTips.toFixed(2)} ${currencyCode}</div>
  <div style="font-weight:bold;">Total Revenue: ${shiftSummary.totalRevenue.toFixed(2)} ${currencyCode}</div>
  <div>Expected Drawer: ${shiftSummary.expectedCash.toFixed(2)} ${currencyCode}</div>
  <div>Closing Count: ${closingCash.toFixed(2)} ${currencyCode}</div>
  <div class="line"></div>
  <div style="font-weight:bold;">Orders (${shiftSummary.paidOrders.length})</div>
  <table>${ordersRows || '<tr><td colspan="3">-</td></tr>'}</table>
  <div class="line"></div>
  <div style="font-weight:bold;">Edit / Delete / Void (${shiftSummary.editLogs.length})</div>
  <ul>${editsRows || '<li>-</li>'}</ul>
</body>
</html>`;
    },
    [restaurant, restaurantId, shiftSummary, dir]
  );

  const print80mmReport = () => {
    const closingCash = Number(closingCashInput || shiftSummary.expectedCash);
    const html = build80mmReceiptHtml(closingCash);
    const win = window.open('', '_blank', 'width=360,height=640');
    if (!win) return;
    win.document.write(html);
    win.document.close();
    win.focus();
    win.print();
  };

  const download80mmReport = () => {
    const closingCash = Number(closingCashInput || shiftSummary.expectedCash);
    const html = build80mmReceiptHtml(closingCash);
    const bizDate = getBusinessDateInTimezone(restaurant?.timezone || 'Africa/Casablanca');
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `80mm-report-${bizDate}.html`;
    a.click();
    URL.revokeObjectURL(url);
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

      const ownerLang = normalizeAppLanguage(restaurant?.preferred_language || lang);
      const msg = formatOwnerWhatsAppReport({
        lang: ownerLang,
        restaurantName: restaurant?.name || restaurantId,
        businessDate: getBusinessDateInTimezone(restaurant?.timezone || 'Africa/Casablanca'),
        openingCash: shiftSummary.openingCash,
        closingCash,
        expectedCash: shiftSummary.expectedCash,
        cashRevenue: shiftSummary.cashRevenue,
        cardRevenue: shiftSummary.cardRevenue,
        otherRevenue: shiftSummary.otherRevenue,
        totalRevenue: shiftSummary.totalRevenue,
        totalDiscounts: shiftSummary.totalDiscounts,
        totalTips: shiftSummary.totalTips,
        ordersCount: shiftSummary.paidOrders.length,
        editsCount: shiftSummary.editLogs.length,
        currency: restaurant?.currency_code || 'USD',
      });

      const cleanPhone = (restaurant?.whatsapp_phone || '').replace(/[^\d]/g, '');
      if (cleanPhone) {
        window.open(
          `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`,
          '_blank',
          'noopener,noreferrer'
        );
      } else {
        notify('error', t.whatsappNoPhone);
      }

      setCloseRestaurantModalOpen(false);
      setCurrentShift(null);
      setOpeningCashInput(String(closingCash));
      setStartDayModalOpen(true);
      notify('success', t.shiftClosed);
    } catch (err) {
      notify('error', (err as { message?: string })?.message || t.errorGeneric);
    } finally {
      setSubmitting(false);
    }
  };

  // Cart & order sending
  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (!item.is_available) return false;
      if (q) {
        const name = resolveItemName(item, lang).toLowerCase();
        const desc = (item.translations?.[lang]?.description || '').toLowerCase();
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
    setItemModal({ item: menuItem, quantity: 1, note: '' });
  };

  const handleConfirmItemModal = () => {
    if (!itemModal) return;
    const { item, quantity, note } = itemModal;
    const cleanNote = note.trim();
    const name = resolveItemName(item, lang);
    const discountPercent = getItemDiscountPercent(item.id);
    const basePrice = Number(item.price || 0);
    const effectiveUnitPrice = Number((basePrice * (1 - discountPercent / 100)).toFixed(2));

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
        { menuItem: item, name, quantity, notes: cleanNote, effectiveUnitPrice, discountPercent },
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

  const totalCount = useMemo(() => cart.reduce((s, c) => s + c.quantity, 0), [cart]);

  const sendQueuedOrder = async (supabase: SupabaseClient, qOrder: QueuedOrder) => {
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
        tax_amount: 0,
        total_amount: qOrder.total_amount,
        edit_items: [],
        source: 'pos',
      })
      .select('id')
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
  };

  const syncOfflineQueue = useCallback(async () => {
    if (offlineQueue.length === 0) return;
    const supabase = getSupabaseClient();
    if (!supabase || !navigator.onLine) return;

    const remaining: QueuedOrder[] = [];
    let synced = 0;

    for (const qOrder of offlineQueue) {
      try {
        await sendQueuedOrder(supabase, qOrder);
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
  }, [offlineQueue, persistQueue, notify, loadData, t.sync]);

  useEffect(() => {
    if (isOnline && offlineQueue.length > 0) void syncOfflineQueue();
  }, [isOnline, offlineQueue.length, syncOfflineQueue]);

  const handleSendToProcessOrder = async () => {
    if (cart.length === 0 || !restaurantId) return;

    const rawSubtotal = cart.reduce((s, c) => s + Number(c.menuItem.price || 0) * c.quantity, 0);
    const discountedSubtotal = cart.reduce((s, c) => s + c.effectiveUnitPrice * c.quantity, 0);
    const promoDiscount = Math.max(0, Number((rawSubtotal - discountedSubtotal).toFixed(2)));

    const qOrder: QueuedOrder = {
      clientId: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      restaurant_id: restaurantId,
      staff_id: selectedStaffId || null,
      order_type: orderType,
      table_number: orderType === 'dine_in' ? tableNumber.trim() : null,
      guests_count: orderType === 'dine_in' ? guestsCount : null,
      delivery_platform:
        orderType === 'delivery' ? deliveryPlatform || deliveryPlatformName || null : null,
      customer_name: orderType === 'takeaway' ? customerName.trim() || null : null,
      customer_phone: orderType === 'takeaway' ? customerPhone.trim() || null : null,
      subtotal: Number(rawSubtotal.toFixed(2)),
      discount_amount: promoDiscount,
      total_amount: Number(discountedSubtotal.toFixed(2)),
      items: cart.map((c) => ({
        menu_item_id: c.menuItem.id,
        item_name: c.name,
        unit_price: c.effectiveUnitPrice,
        quantity: c.quantity,
        line_total: Number((c.effectiveUnitPrice * c.quantity).toFixed(2)),
        notes: c.notes.trim() || null,
      })),
      createdAt: new Date().toISOString(),
    };

    setSubmitting(true);
    const supabase = getSupabaseClient();

    try {
      if (!navigator.onLine || !supabase) {
        persistQueue([...offlineQueue, qOrder]);
        notify('success', t.queuedOffline);
      } else {
        await sendQueuedOrder(supabase, qOrder);
        notify('success', t.orderSent);
        await loadData();
      }
      setCart([]);
      setCurrentOrderModalOpen(false);
      setViewMode('active_orders');
    } catch {
      persistQueue([...offlineQueue, qOrder]);
      notify('error', t.queuedOffline);
    } finally {
      setSubmitting(false);
    }
  };

  const sortedActiveOrders = useMemo(() => {
    const copy = [...activeOrders];
    if (ordersSortMode === 'table_number') {
      return copy.sort((a, b) => compareTableNumbers(a.table_number, b.table_number));
    }
    return copy.sort(
      (a, b) =>
        new Date(b.updated_at || b.created_at).getTime() -
        new Date(a.updated_at || a.created_at).getTime()
    );
  }, [activeOrders, ordersSortMode]);

  const sortedAllOrders = useMemo(() => {
    const copy = [...allOrders];
    if (ordersSortMode === 'table_number') {
      return copy.sort((a, b) => compareTableNumbers(a.table_number, b.table_number));
    }
    return copy.sort(
      (a, b) =>
        new Date(b.updated_at || b.created_at).getTime() -
        new Date(a.updated_at || a.created_at).getTime()
    );
  }, [allOrders, ordersSortMode]);

  const itemImageById = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const it of items) map.set(it.id, it.image_url);
    return map;
  }, [items]);

  const currency = restaurant?.currency_code || 'USD';

  const paymentBadgeClass = (status: PaymentStatus) => {
    if (status === 'paid') return 'bg-emerald-500/15 text-emerald-500 border-emerald-500/30';
    if (status === 'refunded') return 'bg-rose-500/15 text-rose-400 border-rose-500/30';
    return 'bg-amber-500/15 text-amber-400 border-amber-500/30';
  };

  return (
    <div
      dir={dir}
      lang={lang}
      className={`${theme === 'dark' ? 'dark' : 'morning'} min-h-dvh bg-[rgb(var(--bg))] text-[rgb(var(--fg))] transition-colors`}
    >
      <style>{`
        .morning { --bg:248 247 242; --panel:255 255 255; --panel-2:241 239 232; --fg:18 20 26; --muted:95 102 115; --line:18 20 26; }
        .dark { --bg:6 7 11; --panel:13 15 23; --panel-2:20 23 34; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
      `}</style>

      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.12)] bg-[rgb(var(--bg)/0.94)] backdrop-blur-xl">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => router.push(`/staff/${restaurantId}`)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-black cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{t.back}</span>
            </button>

            {restaurant?.logo_url ? (
              <img
                src={restaurant.logo_url}
                alt={restaurant.name}
                className="w-10 h-10 rounded-xl object-cover border border-[rgb(var(--line)/0.14)] shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-indigo-600/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
                <Utensils className="w-5 h-5 text-indigo-400" />
              </div>
            )}

            <div className="min-w-0">
              <h1 className="text-sm sm:text-base font-black truncate">
                {restaurant?.name || restaurantId}
              </h1>
              <div className="flex items-center gap-2 text-[11px] text-[rgb(var(--muted))]">
                <span className="inline-flex items-center gap-1 notranslate" translate="no">
                  <UserCheck className="w-3 h-3 text-indigo-400" />
                  <select
                    value={selectedStaffId}
                    onChange={(e) => handleStaffSelectChange(e.target.value)}
                    className="bg-transparent font-bold text-[rgb(var(--fg))] focus:outline-none"
                  >
                    {cashierList.map((s) => (
                      <option key={s.id} value={s.id} className="bg-[rgb(var(--panel))]">
                        {s.full_name}
                      </option>
                    ))}
                  </select>
                </span>
                {!isOnline && (
                  <span className="inline-flex items-center gap-1 text-amber-500 font-bold">
                    <WifiOff className="w-3 h-3" /> {t.offline}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {offlineQueue.length > 0 && (
              <button
                type="button"
                onClick={syncOfflineQueue}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/15 text-amber-500 border border-amber-500/30 text-xs font-black cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>
                  {t.sync} ({offlineQueue.length})
                </span>
              </button>
            )}

            {!currentShift ? (
              <button
                type="button"
                onClick={() => setStartDayModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
              >
                <Play className="w-4 h-4" />
                <span>{t.startDay}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleCloseRestaurantClick}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer"
              >
                <Power className="w-4 h-4" />
                <span>{t.closeRestaurant}</span>
              </button>
            )}

            {(viewMode === 'categories' || viewMode === 'items') && (
              <button
                type="button"
                onClick={() => setCurrentOrderModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>
                  {t.currentOrder} ({totalCount})
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={openNewOrderModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>{t.newOrder}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setViewMode((prev) => (prev === 'all_orders' ? 'active_orders' : 'all_orders'))
              }
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black border cursor-pointer ${
                viewMode === 'all_orders'
                  ? 'bg-amber-500 text-slate-950 border-amber-400'
                  : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.14)]'
              }`}
            >
              <ListOrdered className="w-4 h-4" />
              <span>{t.allOrders}</span>
            </button>

            {/* Staff Language Selector (Synced with restaurant_staff.preferred_language & googtrans) */}
            <div
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-black notranslate"
              translate="no"
            >
              <Languages className="w-4 h-4 text-indigo-400" />
              <select
                aria-label="Language"
                value={lang}
                onChange={(e) =>
                  applyStaffLanguage(normalizeAppLanguage(e.target.value), {
                    persistDb: true,
                    forceReload: true,
                  })
                }
                className="bg-transparent uppercase focus:outline-none cursor-pointer"
              >
                {SUPPORTED_LANGUAGES.map((opt) => (
                  <option
                    key={opt.code}
                    value={opt.code}
                    className="bg-[rgb(var(--panel))]"
                  >
                    {opt.nativeLabel} ({opt.code.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'morning' : 'dark'))}
              aria-label="Toggle theme"
              className="p-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] cursor-pointer"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-500" />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1440px] mx-auto px-3 sm:px-6 py-4 pb-24 space-y-4">
        {unauthorizedRole && (
          <div className="rounded-2xl px-4 py-3 text-xs font-black bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{t.cashierOnly}</span>
          </div>
        )}

        {feedback && (
          <div
            className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold border ${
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
          <div className="bg-[rgb(var(--panel))] rounded-3xl p-14 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
          </div>
        ) : viewMode === 'active_orders' ? (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-500" />
                <span>
                  {t.activeOrders} ({sortedActiveOrders.length})
                </span>
              </h2>
              <div className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-xl px-2.5 py-1.5 text-xs font-bold">
                <ArrowUpDown className="w-3.5 h-3.5 text-indigo-400" />
                <select
                  value={ordersSortMode}
                  onChange={(e) => setOrdersSortMode(e.target.value as OrdersSortMode)}
                  className="bg-transparent focus:outline-none"
                >
                  <option value="updated_at" className="bg-[rgb(var(--panel))]">
                    {t.sortByUpdated}
                  </option>
                  <option value="table_number" className="bg-[rgb(var(--panel))]">
                    {t.sortByTable}
                  </option>
                </select>
              </div>
            </div>

            {sortedActiveOrders.length === 0 ? (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl p-12 text-center space-y-3">
                <p className="text-sm text-[rgb(var(--muted))]">{t.noActiveOrders}</p>
                <button
                  type="button"
                  onClick={openNewOrderModal}
                  className="inline-flex items-center gap-1.5 px-5 py-3 rounded-2xl bg-indigo-600 text-white text-sm font-black cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t.newOrder}</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {sortedActiveOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-black tabular-nums">#{ord.order_number}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-500/15 text-indigo-400">
                          {smartTranslate(ord.status)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${paymentBadgeClass(
                            ord.payment_status
                          )}`}
                        >
                          {formatPaymentStatus(ord.payment_status)}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs font-bold flex items-center justify-between text-[rgb(var(--muted))]">
                      {ord.order_type === 'dine_in' && (
                        <span className="inline-flex items-center gap-1 text-[rgb(var(--fg))]">
                          <Utensils className="w-3.5 h-3.5 text-indigo-500" />
                          {t.table} {ord.table_number}
                          {ord.guests_count ? ` • ${ord.guests_count} ${t.guests}` : ''}
                        </span>
                      )}
                      {ord.order_type === 'takeaway' && (
                        <span className="inline-flex items-center gap-1 text-[rgb(var(--fg))]">
                          <Package className="w-3.5 h-3.5 text-emerald-500" />
                          {smartTranslate(ord.customer_name) || t.takeaway}
                        </span>
                      )}
                      {ord.order_type === 'delivery' && (
                        <span className="inline-flex items-center gap-1 text-[rgb(var(--fg))]">
                          <Truck className="w-3.5 h-3.5 text-sky-500" />
                          {smartTranslate(ord.delivery_platform || deliveryPlatformName) || t.delivery}
                        </span>
                      )}
                      <span className="text-sm font-black text-indigo-500 tabular-nums">
                        {Number(ord.total_amount).toFixed(2)} {currency}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-[rgb(var(--line)/0.1)]">
                      {ord.payment_status === 'unpaid' && (
                        <button
                          type="button"
                          onClick={() => openPayModal(ord)}
                          className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <Receipt className="w-3.5 h-3.5" /> {t.pay}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => requestEditOrder(ord)}
                        className="py-2 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" /> {t.edit}
                      </button>
                      <button
                        type="button"
                        onClick={() => openOrderDetailsModal(ord)}
                        className="py-2 px-3 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : viewMode === 'all_orders' ? (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-black flex items-center gap-2">
                <ListOrdered className="w-4 h-4 text-amber-500" />
                <span>
                  {t.allOrders} ({sortedAllOrders.length})
                </span>
              </h2>
              <div className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-xl px-2.5 py-1.5 text-xs font-bold">
                <ArrowUpDown className="w-3.5 h-3.5 text-indigo-400" />
                <select
                  value={ordersSortMode}
                  onChange={(e) => setOrdersSortMode(e.target.value as OrdersSortMode)}
                  className="bg-transparent focus:outline-none"
                >
                  <option value="updated_at" className="bg-[rgb(var(--panel))]">
                    {t.sortByUpdated}
                  </option>
                  <option value="table_number" className="bg-[rgb(var(--panel))]">
                    {t.sortByTable}
                  </option>
                </select>
              </div>
            </div>

            {sortedAllOrders.length === 0 ? (
              <div className="bg-[rgb(var(--panel))] rounded-3xl p-10 text-center text-sm text-[rgb(var(--muted))]">
                {t.noOrders}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {sortedAllOrders.map((ord) => (
                  <div
                    key={ord.id}
                    className="rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-base font-black tabular-nums">#{ord.order_number}</span>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-indigo-500/15 text-indigo-400">
                          {smartTranslate(ord.status)}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${paymentBadgeClass(
                            ord.payment_status
                          )}`}
                        >
                          {formatPaymentStatus(ord.payment_status)}
                        </span>
                      </div>
                    </div>

                    <div className="text-xs text-[rgb(var(--muted))] flex items-center justify-between">
                      <span>
                        {ord.order_type === 'dine_in'
                          ? `${t.table} ${ord.table_number || '-'}`
                          : ord.order_type === 'takeaway'
                            ? smartTranslate(ord.customer_name) || t.takeaway
                            : smartTranslate(ord.delivery_platform || deliveryPlatformName) || t.delivery}
                      </span>
                      <span className="font-black text-[rgb(var(--fg))] tabular-nums">
                        {Number(ord.total_amount).toFixed(2)} {currency}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-[rgb(var(--line)/0.1)]">
                      <button
                        type="button"
                        onClick={() => openOrderDetailsModal(ord)}
                        className="flex-1 py-2 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-black inline-flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" /> {t.viewDetails}
                      </button>
                      {ord.payment_status === 'unpaid' && (
                        <button
                          type="button"
                          onClick={() => openPayModal(ord)}
                          className="py-2 px-3 rounded-xl bg-emerald-600 text-white text-xs font-black cursor-pointer"
                        >
                          {t.pay}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => requestEditOrder(ord)}
                        className="py-2 px-3 rounded-xl bg-indigo-600 text-white text-xs font-black cursor-pointer"
                      >
                        {t.edit}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section className="space-y-4">
            <div className="relative">
              <Search className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3.5 top-1/2 -translate-y-1/2" />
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
                className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-2xl ps-10 pe-4 py-3 text-sm"
              />
            </div>

            {viewMode === 'categories' && !searchQuery.trim() ? (
              <div className="space-y-3">
                <h2 className="text-base font-black flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-indigo-500" />
                  <span>{t.categoriesTitle}</span>
                </h2>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                  {categories.map((cat) => {
                    const count = items.filter(
                      (it) =>
                        it.is_available &&
                        (it.category_id === cat.id || it.category_key === cat.category_key)
                    ).length;
                    const title = smartTranslate(resolveCategoryTitle(cat, lang));
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => {
                          setSelectedCategory(cat);
                          setViewMode('items');
                        }}
                        className="rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500 p-4 text-start flex flex-col justify-between gap-2 transition cursor-pointer"
                      >
                        <div className="w-8 h-8 rounded-xl bg-indigo-600/15 text-indigo-500 flex items-center justify-center">
                          <Utensils className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-sm font-black">{title}</div>
                          <div className="text-[11px] text-[rgb(var(--muted))]">{count}</div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-black">
                    {searchQuery.trim()
                      ? `${t.searchPlaceholder} (${visibleItems.length})`
                      : selectedCategory
                        ? smartTranslate(resolveCategoryTitle(selectedCategory, lang))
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
                    const name = smartTranslate(resolveItemName(item, lang));
                    const discountPct = getItemDiscountPercent(item.id);
                    const finalPrice = Number((Number(item.price) * (1 - discountPct / 100)).toFixed(2));
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleOpenItemModal(item)}
                        className="group text-start rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500 p-2 flex items-center gap-2.5 transition cursor-pointer relative"
                      >
                        {discountPct > 0 && (
                          <span className="absolute -top-1.5 start-2 z-10 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-600 text-white text-[9px] font-black">
                            <Tag className="w-2 h-2" /> -{discountPct}%
                          </span>
                        )}
                        <div className="w-12 h-12 rounded-xl bg-[rgb(var(--panel-2))] overflow-hidden shrink-0">
                          {item.image_url ? (
                            <img src={item.image_url} alt={name} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-[rgb(var(--muted))]">
                              <Utensils className="w-4 h-4 opacity-40" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-black truncate">{name}</div>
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

      {/* Unpaid Orders Block Modal for Close Restaurant */}
      {unpaidBlockOrders && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setUnpaidBlockOrders(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[rgb(var(--panel))] border border-rose-500/30 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-black text-rose-400 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>{t.cannotCloseUnpaidTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setUnpaidBlockOrders(null)}
                className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[rgb(var(--muted))]">{t.cannotCloseUnpaidDesc}</p>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {unpaidBlockOrders.map((o) => (
                <div
                  key={o.id}
                  className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 flex items-center justify-between text-xs font-black"
                >
                  <div>
                    <span>#{o.order_number}</span>
                    <span className="text-[rgb(var(--muted))] mx-2">
                      {o.order_type === 'dine_in'
                        ? `${t.table} ${o.table_number || '-'}`
                        : smartTranslate(o.customer_name || o.delivery_platform) || o.order_type}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="tabular-nums">
                      {Number(o.total_amount).toFixed(2)} {currency}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setUnpaidBlockOrders(null);
                        openPayModal(o);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white cursor-pointer"
                    >
                      {t.pay}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Pay & Close Bill Modal (with Split Payments via `other` / Add Payment) */}
      {payOrderModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPayOrderModal(null)}
        >
          <div
            className="w-full max-w-lg max-h-[90dvh] rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-[rgb(var(--line)/0.12)] flex items-center justify-between">
              <h3 className="text-base font-black">
                {t.paymentTitle} #{payOrderModal.order.order_number}
              </h3>
              <button
                type="button"
                onClick={() => setPayOrderModal(null)}
                className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              <div className="space-y-1.5">
                <label className="font-black text-[rgb(var(--muted))]">{t.paymentMethodLabel}</label>
                <div className="grid grid-cols-3 gap-2">
                  {availablePaymentTypes.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => {
                        if (m === 'other') {
                          setSplitMode(true);
                          if (splitPayments.length < 2) {
                            const half = Number((payCalculation.grandTotal / 2).toFixed(2));
                            setSplitPayments([
                              { id: 'sp-1', method: 'cash', amount: half },
                              {
                                id: 'sp-2',
                                method: 'card',
                                amount: Number((payCalculation.grandTotal - half).toFixed(2)),
                              },
                            ]);
                          }
                        } else {
                          setSplitMode(false);
                          setPaymentMethod(m);
                        }
                      }}
                      className={`py-3 rounded-2xl font-black border flex items-center justify-center gap-1.5 cursor-pointer ${
                        (m === 'other' && splitMode) || (!splitMode && paymentMethod === m)
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.12)]'
                      }`}
                    >
                      {m === 'cash' && <Banknote className="w-4 h-4" />}
                      {m === 'card' && <CreditCard className="w-4 h-4" />}
                      {m === 'other' && <Wallet className="w-4 h-4" />}
                      <span>{t[m]}</span>
                    </button>
                  ))}
                </div>
              </div>

              {splitMode && (
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="font-black">{t.splitPaymentsTitle}</span>
                    <button
                      type="button"
                      onClick={addSplitPaymentRow}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600 text-white font-black cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> {t.addPayment}
                    </button>
                  </div>

                  {splitPayments.map((sp) => (
                    <div key={sp.id} className="flex items-center gap-2">
                      <select
                        value={sp.method}
                        onChange={(e) =>
                          setSplitPayments((prev) =>
                            prev.map((row) =>
                              row.id === sp.id
                                ? { ...row, method: e.target.value as PaymentMethod }
                                : row
                            )
                          )
                        }
                        className="rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] px-2.5 py-2 font-black"
                      >
                        <option value="cash">{t.cash}</option>
                        <option value="card">{t.card}</option>
                        <option value="other">{t.other}</option>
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
                                ? { ...row, amount: Math.max(0, Number(e.target.value) || 0) }
                                : row
                            )
                          )
                        }
                        className="flex-1 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] px-3 py-2 font-black tabular-nums"
                      />
                      {splitPayments.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setSplitPayments((prev) => prev.filter((row) => row.id !== sp.id))
                          }
                          className="p-2 rounded-xl text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}

                  <div className="flex items-center justify-between text-[11px] font-black pt-1 border-t border-[rgb(var(--line)/0.1)]">
                    <span>
                      {t.totalPaid}: {payCalculation.totalPaid.toFixed(2)} {currency}
                    </span>
                    <span
                      className={payCalculation.remainingDue > 0 ? 'text-amber-400' : 'text-emerald-500'}
                    >
                      {t.remainingDue}: {payCalculation.remainingDue.toFixed(2)} {currency}
                    </span>
                  </div>
                </div>
              )}

              {/* Manual Percentage Discount (Mutually Exclusive) */}
              <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 space-y-3">
                <div className="font-black flex items-center gap-1">
                  <Percent className="w-3.5 h-3.5 text-amber-500" />
                  {t.discountScope}
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode('none');
                      setSelectedDiscountItemIds([]);
                      setDiscountPercentInput('0');
                    }}
                    className={`py-2 rounded-xl font-black border cursor-pointer ${
                      discountMode === 'none'
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-[rgb(var(--panel))] border-[rgb(var(--line)/0.12)]'
                    }`}
                  >
                    {t.noDiscount}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDiscountMode('whole_bill');
                      setSelectedDiscountItemIds([]);
                    }}
                    className={`py-2 rounded-xl font-black border cursor-pointer ${
                      discountMode === 'whole_bill'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-[rgb(var(--panel))] border-[rgb(var(--line)/0.12)]'
                    }`}
                  >
                    {t.discountWholeBill}
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiscountMode('selected_items')}
                    className={`py-2 rounded-xl font-black border cursor-pointer ${
                      discountMode === 'selected_items'
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-[rgb(var(--panel))] border-[rgb(var(--line)/0.12)]'
                    }`}
                  >
                    {t.discountSelectedItems}
                  </button>
                </div>

                <p className="text-[11px] text-[rgb(var(--muted))]">{t.exclusiveDiscountNote}</p>

                {discountMode !== 'none' && (
                  <input
                    type="number"
                    min={0}
                    max={100}
                    step="0.5"
                    value={discountPercentInput}
                    onChange={(e) => setDiscountPercentInput(e.target.value)}
                    className="w-full rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] px-3 py-2 font-black tabular-nums"
                  />
                )}

                <div className="space-y-1.5 pt-1">
                  {payOrderModal.items.map((oi) => {
                    const checked =
                      discountMode === 'selected_items' && selectedDiscountItemIds.includes(oi.id);
                    const disabled = discountMode === 'whole_bill';
                    return (
                      <label
                        key={oi.id}
                        className={`rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] px-3 py-2 flex items-center justify-between gap-2 ${
                          disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
                        }`}
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={() => toggleDiscountItem(oi.id)}
                            className="w-4 h-4 accent-amber-500"
                          />
                          <span className="font-black truncate">
                            {smartTranslate(oi.item_name)} x{oi.quantity}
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
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 space-y-2">
                  <label className="flex items-center justify-between font-black cursor-pointer">
                    <span>{t.tipPrompt}</span>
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
                      placeholder={t.tipAmount}
                      className="w-full rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] px-3 py-2 font-black tabular-nums"
                    />
                  )}
                </div>
              )}

              {!splitMode && paymentMethod === 'cash' && (
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 space-y-2">
                  <label className="font-black block">{t.cashReceived}</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={cashReceivedInput}
                    onChange={(e) => setCashReceivedInput(e.target.value)}
                    className="w-full rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] px-3 py-2 font-black tabular-nums"
                  />
                  <div className="flex items-center justify-between pt-1 text-emerald-500 font-black">
                    <span>{t.changeDue}</span>
                    <span className="tabular-nums">
                      {payCalculation.changeDue.toFixed(2)} {currency}
                    </span>
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-[rgb(var(--line)/0.12)] p-3 space-y-1.5 font-black">
                <div className="flex justify-between text-[rgb(var(--muted))]">
                  <span>{t.subtotal}</span>
                  <span className="tabular-nums">
                    {payCalculation.subtotal.toFixed(2)} {currency}
                  </span>
                </div>
                <div className="flex justify-between text-amber-500">
                  <span>
                    {t.discounts} ({payCalculation.discountPercent}%)
                  </span>
                  <span className="tabular-nums">
                    -{payCalculation.manualDiscount.toFixed(2)} {currency}
                  </span>
                </div>
                <div className="flex justify-between text-sky-400">
                  <span>{t.tips}</span>
                  <span className="tabular-nums">
                    +{payCalculation.tip.toFixed(2)} {currency}
                  </span>
                </div>
                <div className="flex justify-between text-sm pt-1.5 border-t border-[rgb(var(--line)/0.12)]">
                  <span>{t.total}</span>
                  <span className="tabular-nums">
                    {payCalculation.grandTotal.toFixed(2)} {currency}
                  </span>
                </div>
              </div>
            </div>

            <div className="p-4 border-t border-[rgb(var(--line)/0.12)]">
              <button
                type="button"
                disabled={submitting || !payCalculation.isEnoughPaid}
                onClick={handleCloseBill}
                className="w-full py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{t.closeBill}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full Edit Order Modal */}
      {editOrderModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setEditOrderModal(null)}
        >
          <div
            className="w-full max-w-xl max-h-[90dvh] rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-[rgb(var(--line)/0.12)] flex items-center justify-between">
              <h3 className="text-base font-black">
                {t.editOrderModalTitle} #{editOrderModal.order.order_number}
              </h3>
              <button
                type="button"
                onClick={() => setEditOrderModal(null)}
                className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-4 text-xs">
              <div className="space-y-2">
                <div className="font-black text-[rgb(var(--muted))]">{t.orderItemsCount}</div>
                {editOrderModal.items.length === 0 ? (
                  <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-4 text-center text-[rgb(var(--muted))]">
                    {t.noOrders}
                  </div>
                ) : (
                  editOrderModal.items.map((oi) => (
                    <div
                      key={oi.id}
                      className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-black truncate">{smartTranslate(oi.item_name)}</div>
                        <div className="text-[11px] text-[rgb(var(--muted))] tabular-nums">
                          {Number(oi.unit_price).toFixed(2)} {currency}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleUpdateEditItemQty(oi.id, -1)}
                          className="w-7 h-7 rounded-lg bg-[rgb(var(--panel))] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-6 text-center font-black tabular-nums">{oi.quantity}</span>
                        <button
                          type="button"
                          onClick={() => handleUpdateEditItemQty(oi.id, 1)}
                          className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRemoveEditItem(oi.id)}
                          title={t.removeItem}
                          className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-black text-[rgb(var(--muted))]">{t.paymentStatusLabel}</label>
                  <select
                    value={editOrderModal.paymentStatus}
                    onChange={(e) =>
                      setEditOrderModal((prev) =>
                        prev ? { ...prev, paymentStatus: e.target.value as PaymentStatus } : null
                      )
                    }
                    className="w-full rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] px-3 py-2.5 font-black"
                  >
                    <option value="unpaid">{t.unpaid}</option>
                    <option value="paid">{t.paid}</option>
                    <option value="refunded">{t.refunded}</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-black text-[rgb(var(--muted))]">{t.paymentMethodLabel}</label>
                  <select
                    value={editOrderModal.paymentMethod}
                    onChange={(e) =>
                      setEditOrderModal((prev) =>
                        prev ? { ...prev, paymentMethod: e.target.value } : null
                      )
                    }
                    className="w-full rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] px-3 py-2.5 font-black"
                  >
                    {availablePaymentTypes.map((m) => (
                      <option key={m} value={m}>
                        {t[m]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-black text-[rgb(var(--muted))]">{t.tipAmount}</label>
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
                    className="w-full rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] px-3 py-2.5 font-black tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-black text-[rgb(var(--muted))]">{t.discounts}</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={editOrderModal.discountAmount}
                    onChange={(e) =>
                      setEditOrderModal((prev) =>
                        prev ? { ...prev, discountAmount: e.target.value } : null
                      )
                    }
                    className="w-full rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] px-3 py-2.5 font-black tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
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
                  className="px-3 py-2 rounded-xl bg-amber-500/15 text-amber-400 font-black cursor-pointer"
                >
                  {t.clearPayment}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditOrderModal((prev) => (prev ? { ...prev, tipAmount: '0' } : null))
                  }
                  className="px-3 py-2 rounded-xl bg-sky-500/15 text-sky-400 font-black cursor-pointer"
                >
                  {t.clearTips}
                </button>
              </div>
            </div>

            <div className="p-4 border-t border-[rgb(var(--line)/0.12)] flex items-center gap-2">
              <button
                type="button"
                onClick={() => setEditOrderModal(null)}
                className="px-4 py-3 rounded-2xl bg-[rgb(var(--panel-2))] text-xs font-black cursor-pointer"
              >
                {t.back}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleSaveEditOrder}
                className="flex-1 py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span>{t.saveEdit}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit / Void Password Modal */}
      {pendingEditOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPendingEditOrder(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black flex items-center gap-2">
                <Lock className="w-4 h-4 text-indigo-500" />
                <span>{t.editPasswordTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setPendingEditOrder(null)}
                className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] cursor-pointer"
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
              onKeyDown={(e) => e.key === 'Enter' && confirmEditOrderPassword()}
              placeholder={t.staffPasswordPlaceholder}
              autoFocus
              className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3.5 py-2.5 text-sm"
            />
            {editPasswordError && (
              <p className="text-xs font-bold text-rose-500">{editPasswordError}</p>
            )}
            <button
              type="button"
              onClick={confirmEditOrderPassword}
              className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black cursor-pointer"
            >
              {t.unlockStaff}
            </button>
          </div>
        </div>
      )}

      {/* Start Day Modal (with X close button) */}
      {startDayModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setStartDayModalOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black flex items-center gap-2">
                <Play className="w-4 h-4 text-emerald-500" />
                <span>{t.startDayTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setStartDayModalOpen(false)}
                aria-label="Close"
                className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-[rgb(var(--muted))]">{t.openingCash}</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={openingCashInput}
                onChange={(e) => setOpeningCashInput(e.target.value)}
                autoFocus
                className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3.5 py-2.5 text-sm font-black tabular-nums"
              />
            </div>
            <button
              type="button"
              disabled={submitting}
              onClick={handleStartDay}
              className="w-full py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-black cursor-pointer"
            >
              {t.startDay}
            </button>
          </div>
        </div>
      )}

      {/* Close Restaurant Report Modal */}
      {closeRestaurantModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setCloseRestaurantModalOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[90dvh] rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-[rgb(var(--line)/0.12)] flex items-center justify-between">
              <h3 className="text-base font-black">{t.closeRestaurantTitle}</h3>
              <button
                type="button"
                onClick={() => setCloseRestaurantModalOpen(false)}
                className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto space-y-3 text-xs font-black">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3">
                  <div className="text-[rgb(var(--muted))]">{t.revenue}</div>
                  <div className="text-base tabular-nums">
                    {shiftSummary.totalRevenue.toFixed(2)} {currency}
                  </div>
                </div>
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3">
                  <div className="text-[rgb(var(--muted))]">{t.discounts}</div>
                  <div className="text-base text-amber-500 tabular-nums">
                    {shiftSummary.totalDiscounts.toFixed(2)} {currency}
                  </div>
                </div>
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3">
                  <div className="text-[rgb(var(--muted))]">{t.cash}</div>
                  <div className="text-base text-emerald-500 tabular-nums">
                    {shiftSummary.cashRevenue.toFixed(2)} {currency}
                  </div>
                </div>
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3">
                  <div className="text-[rgb(var(--muted))]">{t.card}</div>
                  <div className="text-base text-indigo-400 tabular-nums">
                    {shiftSummary.cardRevenue.toFixed(2)} {currency}
                  </div>
                </div>
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3">
                  <div className="text-[rgb(var(--muted))]">{t.tips}</div>
                  <div className="text-base text-sky-400 tabular-nums">
                    {shiftSummary.totalTips.toFixed(2)} {currency}
                  </div>
                </div>
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3">
                  <div className="text-[rgb(var(--muted))]">{t.expectedDrawer}</div>
                  <div className="text-base tabular-nums">
                    {shiftSummary.expectedCash.toFixed(2)} {currency}
                  </div>
                </div>
              </div>

              <div className="rounded-2xl bg-[rgb(var(--panel-2))] p-3 space-y-2">
                <div className="flex items-center gap-1.5 text-[rgb(var(--muted))]">
                  <History className="w-3.5 h-3.5 text-amber-500" />
                  <span>
                    {t.editAuditLog} ({shiftSummary.editLogs.length})
                  </span>
                </div>
                {shiftSummary.editLogs.length === 0 ? (
                  <p className="text-[11px] text-[rgb(var(--muted))] font-normal">
                    {t.noEditsRecorded}
                  </p>
                ) : (
                  <div className="space-y-1 max-h-32 overflow-y-auto text-[11px]">
                    {shiftSummary.editLogs.map((log, i) => (
                      <div
                        key={`${log.order_id}-${log.at}-${i}`}
                        className="rounded-xl bg-[rgb(var(--panel))] px-2.5 py-1.5 flex items-center justify-between gap-2"
                      >
                        <span className="truncate">
                          #{log.order_number} • {log.action}
                          {log.item_name
                            ? ` (${smartTranslate(log.item_name)} ${log.from_qty ?? ''}→${log.to_qty ?? ''})`
                            : ''}
                          {log.details ? ` [${log.details}]` : ''}
                        </span>
                        <span className="text-[rgb(var(--muted))] shrink-0">
                          {new Date(log.at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <label className="text-[rgb(var(--muted))]">{t.closingCash}</label>
                <input
                  type="number"
                  step="0.01"
                  value={closingCashInput}
                  onChange={(e) => setClosingCashInput(e.target.value)}
                  className="w-full rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] px-3 py-2.5 text-sm tabular-nums"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={print80mmReport}
                  className="flex-1 py-2.5 rounded-xl bg-[rgb(var(--panel-2))] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-4 h-4" /> {t.printReport}
                </button>
                <button
                  type="button"
                  onClick={download80mmReport}
                  className="flex-1 py-2.5 rounded-xl bg-[rgb(var(--panel-2))] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" /> {t.downloadReport}
                </button>
              </div>
            </div>

            <div className="p-4 border-t border-[rgb(var(--line)/0.12)]">
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmCloseRestaurant}
                className="w-full py-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-black inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>{t.confirmCloseRestaurant}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Staff Password Modal */}
      {pendingStaffSwitch && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPendingStaffSwitch(null)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black flex items-center gap-2">
                <Lock className="w-4 h-4 text-indigo-500" />
                <span>{t.staffAuthTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setPendingStaffSwitch(null)}
                className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] cursor-pointer"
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
              onKeyDown={(e) => e.key === 'Enter' && confirmStaffSwitch()}
              placeholder={t.staffPasswordPlaceholder}
              autoFocus
              className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3.5 py-2.5 text-sm"
            />
            {staffAuthError && (
              <p className="text-xs font-bold text-rose-500">{staffAuthError}</p>
            )}
            <button
              type="button"
              onClick={confirmStaffSwitch}
              className="w-full py-3 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black cursor-pointer"
            >
              {t.unlockStaff}
            </button>
          </div>
        </div>
      )}

      {/* New Order Modal */}
      {newOrderModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setNewOrderModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">{t.chooseType}</h3>
              <button
                type="button"
                onClick={() => setNewOrderModalOpen(false)}
                className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] cursor-pointer"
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
                  className={`flex flex-col items-center gap-1.5 py-3.5 rounded-2xl text-xs font-black border cursor-pointer ${
                    orderType === type
                      ? 'bg-indigo-600 text-white border-indigo-500'
                      : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))]'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {orderType === 'dine_in' && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-[rgb(var(--muted))]">{t.tableNumber}</label>
                  <input
                    type="text"
                    value={tableNumber}
                    onChange={(e) => setTableNumber(e.target.value)}
                    placeholder="T-01"
                    className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2.5 text-sm font-bold"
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
                    onChange={(e) => setGuestsCount(Math.max(1, Number(e.target.value) || 1))}
                    className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2.5 text-sm font-bold tabular-nums"
                  />
                </div>
              </div>
            )}

            {orderType === 'takeaway' && (
              <div className="space-y-3">
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={t.customerName}
                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2.5 text-sm"
                />
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder={t.customerPhone}
                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2.5 text-sm"
                />
              </div>
            )}

            {orderType === 'delivery' && (
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[rgb(var(--muted))]">
                  {t.deliveryPlatform}
                </label>
                <div className="rounded-xl bg-[rgb(var(--panel-2))] border border-sky-500/40 px-3.5 py-2.5 text-xs font-black text-sky-400">
                  {smartTranslate(deliveryPlatformName) || '-'}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleStartOrder}
              className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black cursor-pointer"
            >
              {t.start}
            </button>
          </div>
        </div>
      )}

      {/* Item Quantity + Note Modal */}
      {itemModal && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setItemModal(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">
                {smartTranslate(resolveItemName(itemModal.item, lang))}
              </h3>
              <button
                type="button"
                onClick={() => setItemModal(null)}
                className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-between bg-[rgb(var(--panel-2))] rounded-2xl p-3">
              <span className="text-xs font-black">{t.quantity}</span>
              <div className="inline-flex items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    setItemModal((m) => (m ? { ...m, quantity: Math.max(1, m.quantity - 1) } : null))
                  }
                  className="w-9 h-9 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="w-8 text-center text-base font-black tabular-nums">
                  {itemModal.quantity}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setItemModal((m) => (m ? { ...m, quantity: m.quantity + 1 } : null))
                  }
                  className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            <textarea
              rows={3}
              value={itemModal.note}
              onChange={(e) => setItemModal((m) => (m ? { ...m, note: e.target.value } : null))}
              placeholder={t.itemNotePlaceholder}
              className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-2xl p-3 text-sm"
            />

            <button
              type="button"
              onClick={handleConfirmItemModal}
              className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black cursor-pointer"
            >
              {t.confirmOrder}
            </button>
          </div>
        </div>
      )}

      {/* Current Order Modal */}
      {currentOrderModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setCurrentOrderModalOpen(false)}
        >
          <div
            className="w-full max-w-lg max-h-[88dvh] rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 border-b border-[rgb(var(--line)/0.12)] flex items-center justify-between">
              <h3 className="text-base font-black">{t.currentOrder}</h3>
              <button
                type="button"
                onClick={() => setCurrentOrderModalOpen(false)}
                className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {cart.length === 0 ? (
                <div className="py-8 text-center text-sm text-[rgb(var(--muted))]">{t.emptyCart}</div>
              ) : (
                cart.map((c, idx) => (
                  <div
                    key={`${c.menuItem.id}-${idx}`}
                    className="rounded-2xl bg-[rgb(var(--panel-2))] p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-black">{smartTranslate(c.name)}</span>
                      <div className="flex items-center gap-2">
                        <div className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel))] rounded-xl p-1">
                          <button
                            type="button"
                            onClick={() => updateCartQty(idx, -1)}
                            className="w-7 h-7 rounded-lg bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-6 text-center text-xs font-black tabular-nums">
                            {c.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => updateCartQty(idx, 1)}
                            className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center cursor-pointer"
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
                      className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3 py-2 text-xs"
                    />
                  </div>
                ))
              )}
            </div>

            <div className="p-4 border-t border-[rgb(var(--line)/0.12)]">
              <button
                type="button"
                disabled={cart.length === 0 || submitting}
                onClick={handleSendToProcessOrder}
                className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{t.sendToProcess}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Order Details Modal */}
      {detailOrder && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDetailOrder(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black">
                {t.orderDetails} #{detailOrder.order.order_number}
              </h3>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs font-black">
              <span className="px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-400 uppercase">
                {smartTranslate(detailOrder.order.status)}
              </span>
              <span
                className={`px-2.5 py-1 rounded-full border ${paymentBadgeClass(
                  detailOrder.order.payment_status
                )}`}
              >
                {formatPaymentStatus(detailOrder.order.payment_status)}
              </span>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {detailOrder.items.map((oi) => {
                const imgUrl = oi.menu_item_id ? itemImageById.get(oi.menu_item_id) : null;
                return (
                  <div
                    key={oi.id}
                    className="rounded-2xl bg-[rgb(var(--panel-2))] p-2.5 flex items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-[rgb(var(--panel))] overflow-hidden shrink-0">
                        {imgUrl ? (
                          <img src={imgUrl} alt={oi.item_name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[rgb(var(--muted))]">
                            <Utensils className="w-4 h-4 opacity-40" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="font-black truncate">{smartTranslate(oi.item_name)}</div>
                        {oi.notes && (
                          <div className="text-[rgb(var(--muted))] truncate">
                            {smartTranslate(oi.notes)}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className="font-black tabular-nums shrink-0">
                      x{oi.quantity} — {Number(oi.line_total).toFixed(2)} {currency}
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-[rgb(var(--line)/0.12)] flex items-center justify-between text-sm font-black">
              <span>{t.total}</span>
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