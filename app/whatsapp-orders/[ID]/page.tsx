'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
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
  ShoppingBag,
  Plus,
  Minus,
  Trash2,
  Send,
  Store,
  Bike,
  User,
  Phone,
  Calendar,
  Building2,
  Lock,
} from 'lucide-react';

type LangCode = 'ar' | 'en' | 'es' | 'fr' | 'ru';
type OrderFulfillment = 'pickup' | 'delivery';
type SubscriptionStatus = 'paid' | 'unpaid' | 'suspended';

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
  subscription_status?: SubscriptionStatus | null;
  subscription_expires_at?: string | null;
  working_hours: Record<string, DayWorkingHour> | null;
  country_code: string;
  timezone: string;
  google_maps_url: string | null;
  latitude: number | null;
  longitude: number | null;
  whatsapp_phone?: string | null;
  accepts_whatsapp_orders: boolean;
  has_company_delivery: boolean;
  delivery_platform_name: string | null;
  delivery_platform_url: string | null;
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
  preparation_time_minutes?: number | null;
  translations: Partial<Record<LangCode, ItemTranslation>> | null;
  is_available: boolean;
  sort_order: number;
}

interface ResolvedItemContent {
  name: string;
  badge: string;
  description: string;
  priceText: string;
  numericPrice: number | null;
  prepMinutes: number;
}

interface WaCartItem {
  item: MenuItemRow;
  quantity: number;
}

interface DateOption {
  dateStr: string;
  dayKey: string;
  weekdayLabel: string;
  shortDate: string;
  isOpen: boolean;
  openTime?: string;
  closeTime?: string;
}

interface Dictionary {
  openNow: string;
  closedNow: string;
  workingHoursTitle: string;
  locationTitle: string;
  openInMaps: string;
  noLocation: string;
  allCategories: string;
  noItems: string;
  loadingMenu: string;
  unavailableBadge: string;
  unavailableRestaurant: string;
  loadError: string;
  notFound: string;
  viewDetails: string;
  orderItem: string;
  ordersBusyTitle: string;
  ordersBusyDesc: string;
  close: string;
  cartTitle: string;
  cartEmpty: string;
  addedToCart: string;
  fulfillmentLabel: string;
  pickupOption: string;
  deliveryOption: string;
  platformDeliveryTitle: string;
  platformDeliveryDesc: string;
  openDeliveryPlatform: string;
  platformUnavailable: string;
  customerNameLabel: string;
  customerNamePlaceholder: string;
  customerPhoneLabel: string;
  customerPhonePlaceholder: string;
  orderDateLabel: string;
  orderTimeLabel: string;
  pickerClosedDay: string;
  pickerNoSlotsForPrep: string;
  mapsLinkLabel: string;
  mapsLinkPlaceholder: string;
  apartmentLabel: string;
  apartmentPlaceholder: string;
  noteLabel: string;
  notePlaceholder: string;
  subtotalLabel: string;
  clearCart: string;
  sendWhatsAppOrder: string;
  missingOrderFields: string;
  missingDeliveryAddress: string;
  missingWhatsAppNumber: string;
  days: Record<string, string>;
}

const STORAGE_BUCKET = 'restaurant-media';
const STORAGE_LANG_KEY = 'allinone_client_lang';
const STORAGE_WA_CART_PREFIX = 'allinone_wa_cart_v1_';

const SUPPORTED_LANGS: LangCode[] = ['ar', 'en', 'es', 'fr', 'ru'];
const FALLBACK_ORDER: LangCode[] = ['en', 'fr', 'es', 'ar', 'ru'];

const ORDERED_DAYS = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

const LANG_OPTIONS: { code: LangCode; label: string }[] = [
  { code: 'ar', label: 'العربية' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'ru', label: 'Русский' },
];

const DICTIONARY: Record<LangCode, Dictionary> = {
  ar: {
    openNow: 'مفتوح الآن',
    closedNow: 'مغلق الآن',
    workingHoursTitle: 'أوقات العمل اليومية',
    locationTitle: 'موقع المطعم',
    openInMaps: 'فتح الموقع في الخرائط',
    noLocation: 'الموقع غير متوفر حالياً.',
    allCategories: 'الكل',
    noItems: 'لا توجد أطباق متاحة في هذا التصنيف حالياً.',
    loadingMenu: 'جاري تحميل قائمة الطعام...',
    unavailableBadge: 'غير متوفر',
    unavailableRestaurant:
      'this restaurant is unavailable now. Please try later',
    loadError: 'تعذر تحميل بيانات المطعم أو القائمة.',
    notFound: 'المطعم غير موجود أو غير نشط.',
    viewDetails: 'عرض التفاصيل',
    orderItem: 'طلب عبر واتساب',
    ordersBusyTitle: 'المطعم مشغول حالياً',
    ordersBusyDesc: 'طلبات الواتساب متوقفة مؤقتاً بسبب الضغط.',
    close: 'إغلاق',
    cartTitle: 'سلة طلبات واتساب',
    cartEmpty: 'السلة فارغة حالياً.',
    addedToCart: 'تمت إضافة المنتج إلى السلة',
    fulfillmentLabel: 'طريقة الاستلام',
    pickupOption: 'Pick up order',
    deliveryOption: 'Delivery',
    platformDeliveryTitle: 'التوصيل عبر منصة خارجية',
    platformDeliveryDesc:
      'هذا المطعم لا يوفر توصيلاً مباشراً عبر الواتساب، يمكنك إتمام التوصيل عبر المنصة المعتمدة:',
    openDeliveryPlatform: 'الذهاب إلى المنصة',
    platformUnavailable: 'رابط منصة التوصيل غير متوفر حالياً.',
    customerNameLabel: 'الاسم الكامل *',
    customerNamePlaceholder: 'اكتب اسمك',
    customerPhoneLabel: 'رقم الهاتف / واتساب *',
    customerPhonePlaceholder: '+212 6XX XX XX XX',
    orderDateLabel: 'يوم الاستلام / التوصيل',
    orderTimeLabel: 'وقت الاستلام / التوصيل',
    pickerClosedDay: 'المطعم مغلق في هذا اليوم، المرجو اختيار يوم آخر.',
    pickerNoSlotsForPrep: 'لا توجد أوقات متاحة في هذا اليوم.',
    mapsLinkLabel: 'رابط Google Maps',
    mapsLinkPlaceholder: 'https://maps.google.com/...',
    apartmentLabel: 'رقم الشقة / الطابق / العنوان *',
    apartmentPlaceholder: 'عمارة، طابق، رقم الشقة أو الحي',
    noteLabel: 'ملاحظة إضافية (اختياري)',
    notePlaceholder: 'مثال: بدون حار، تغليف جيد...',
    subtotalLabel: 'المجموع الفرعي',
    clearCart: 'إفراغ',
    sendWhatsAppOrder: 'إرسال الطلب عبر واتساب',
    missingOrderFields: 'المرجو إدخال الاسم، رقم الهاتف، واختيار اليوم والوقت.',
    missingDeliveryAddress:
      'المرجو إدخال رقم الشقة/الطابق أو رابط Google Maps.',
    missingWhatsAppNumber: 'رقم واتساب المطعم غير متوفر حالياً.',
    days: {
      monday: 'الإثنين',
      tuesday: 'الثلاثاء',
      wednesday: 'الأربعاء',
      thursday: 'الخميس',
      friday: 'الجمعة',
      saturday: 'السبت',
      sunday: 'الأحد',
    },
  },
  en: {
    openNow: 'Open Now',
    closedNow: 'Closed',
    workingHoursTitle: 'Daily Working Hours',
    locationTitle: 'Restaurant Location',
    openInMaps: 'Open in Maps',
    noLocation: 'Location not available.',
    allCategories: 'All',
    noItems: 'No menu items available in this category.',
    loadingMenu: 'Loading menu...',
    unavailableBadge: 'Unavailable',
    unavailableRestaurant:
      'this restaurant is unavailable now. Please try later',
    loadError: 'Failed to load restaurant menu.',
    notFound: 'Restaurant not found.',
    viewDetails: 'View details',
    orderItem: 'Order via WhatsApp',
    ordersBusyTitle: 'Restaurant is currently busy',
    ordersBusyDesc: 'WhatsApp orders are temporarily disabled.',
    close: 'Close',
    cartTitle: 'WhatsApp Order Cart',
    cartEmpty: 'Your cart is empty.',
    addedToCart: 'Added to cart',
    fulfillmentLabel: 'Order Type',
    pickupOption: 'Pick up order',
    deliveryOption: 'Delivery',
    platformDeliveryTitle: 'Delivery via Partner Platform',
    platformDeliveryDesc:
      'This restaurant does not run its own WhatsApp delivery. Order delivery through:',
    openDeliveryPlatform: 'Open Platform',
    platformUnavailable: 'Delivery platform link is not available.',
    customerNameLabel: 'Full Name *',
    customerNamePlaceholder: 'Your name',
    customerPhoneLabel: 'Phone / WhatsApp *',
    customerPhonePlaceholder: '+1 555 000 0000',
    orderDateLabel: 'Pickup / Delivery Date',
    orderTimeLabel: 'Pickup / Delivery Time',
    pickerClosedDay:
      'Restaurant is closed on this day. Please pick another date.',
    pickerNoSlotsForPrep: 'No available time slots for this day.',
    mapsLinkLabel: 'Google Maps Link',
    mapsLinkPlaceholder: 'https://maps.google.com/...',
    apartmentLabel: 'Apartment / Floor / Address *',
    apartmentPlaceholder: 'Building, floor, apartment number',
    noteLabel: 'Note (optional)',
    notePlaceholder: 'e.g. No spice, extra napkins...',
    subtotalLabel: 'Subtotal',
    clearCart: 'Clear',
    sendWhatsAppOrder: 'Send Order via WhatsApp',
    missingOrderFields:
      'Please fill in your name, phone number, date, and time.',
    missingDeliveryAddress:
      'Please enter apartment/floor details or a Google Maps link.',
    missingWhatsAppNumber: 'Restaurant WhatsApp number is not configured.',
    days: {
      monday: 'Monday',
      tuesday: 'Tuesday',
      wednesday: 'Wednesday',
      thursday: 'Thursday',
      friday: 'Friday',
      saturday: 'Saturday',
      sunday: 'Sunday',
    },
  },
  es: {
    openNow: 'Abierto',
    closedNow: 'Cerrado',
    workingHoursTitle: 'Horario Diario',
    locationTitle: 'Ubicación del Restaurante',
    openInMaps: 'Abrir en Maps',
    noLocation: 'Ubicación no disponible.',
    allCategories: 'Todo',
    noItems: 'No hay platos disponibles en esta categoría.',
    loadingMenu: 'Cargando menú...',
    unavailableBadge: 'No disponible',
    unavailableRestaurant:
      'Este restaurante no está disponible ahora. Inténtalo más tarde.',
    loadError: 'No se pudo cargar el menú.',
    notFound: 'Restaurante no encontrado.',
    viewDetails: 'Ver detalles',
    orderItem: 'Pedir por WhatsApp',
    ordersBusyTitle: 'Restaurante ocupado',
    ordersBusyDesc:
      'Los pedidos por WhatsApp están desactivados temporalmente.',
    close: 'Cerrar',
    cartTitle: 'Carrito WhatsApp',
    cartEmpty: 'Tu carrito está vacío.',
    addedToCart: 'Agregado al carrito',
    fulfillmentLabel: 'Tipo de pedido',
    pickupOption: 'Pick up order',
    deliveryOption: 'Delivery',
    platformDeliveryTitle: 'Entrega por plataforma asociada',
    platformDeliveryDesc:
      'Este restaurante no tiene reparto propio por WhatsApp. Pide delivery en:',
    openDeliveryPlatform: 'Abrir plataforma',
    platformUnavailable: 'El enlace de la plataforma no está disponible.',
    customerNameLabel: 'Nombre completo *',
    customerNamePlaceholder: 'Tu nombre',
    customerPhoneLabel: 'Teléfono / WhatsApp *',
    customerPhonePlaceholder: '+51 900 000 000',
    orderDateLabel: 'Día de entrega/recogida',
    orderTimeLabel: 'Hora de entrega/recogida',
    pickerClosedDay:
      'El restaurante está cerrado este día. Elige otra fecha.',
    pickerNoSlotsForPrep: 'No hay horarios disponibles para este día.',
    mapsLinkLabel: 'Enlace de Google Maps',
    mapsLinkPlaceholder: 'https://maps.google.com/...',
    apartmentLabel: 'Departamento / Piso / Dirección *',
    apartmentPlaceholder: 'Edificio, piso, número de departamento',
    noteLabel: 'Nota (opcional)',
    notePlaceholder: 'Ej. Sin picante...',
    subtotalLabel: 'Subtotal',
    clearCart: 'Vaciar',
    sendWhatsAppOrder: 'Enviar pedido por WhatsApp',
    missingOrderFields: 'Completa nombre, teléfono, día y hora.',
    missingDeliveryAddress:
      'Ingresa departamento/piso o un enlace de Google Maps.',
    missingWhatsAppNumber: 'El número de WhatsApp no está configurado.',
    days: {
      monday: 'Lunes',
      tuesday: 'Martes',
      wednesday: 'Miércoles',
      thursday: 'Jueves',
      friday: 'Viernes',
      saturday: 'Sábado',
      sunday: 'Domingo',
    },
  },
  fr: {
    openNow: 'Ouvert',
    closedNow: 'Fermé',
    workingHoursTitle: 'Horaires Quotidiens',
    locationTitle: 'Localisation du Restaurant',
    openInMaps: 'Ouvrir dans Maps',
    noLocation: 'Localisation indisponible.',
    allCategories: 'Tout',
    noItems: 'Aucun plat disponible dans cette catégorie.',
    loadingMenu: 'Chargement du menu...',
    unavailableBadge: 'Indisponible',
    unavailableRestaurant:
      'Ce restaurant est indisponible pour le moment. Réessayez plus tard.',
    loadError: 'Impossible de charger le menu.',
    notFound: 'Restaurant introuvable.',
    viewDetails: 'Voir détails',
    orderItem: 'Commander WhatsApp',
    ordersBusyTitle: 'Restaurant occupé',
    ordersBusyDesc:
      'Les commandes WhatsApp sont temporairement désactivées.',
    close: 'Fermer',
    cartTitle: 'Panier WhatsApp',
    cartEmpty: 'Votre panier est vide.',
    addedToCart: 'Ajouté au panier',
    fulfillmentLabel: 'Mode de réception',
    pickupOption: 'Pick up order',
    deliveryOption: 'Delivery',
    platformDeliveryTitle: 'Livraison via plateforme partenaire',
    platformDeliveryDesc:
      'Ce restaurant ne gère pas la livraison WhatsApp en interne. Commandez via :',
    openDeliveryPlatform: 'Ouvrir la plateforme',
    platformUnavailable: 'Le lien de la plateforme est indisponible.',
    customerNameLabel: 'Nom complet *',
    customerNamePlaceholder: 'Votre nom',
    customerPhoneLabel: 'Téléphone / WhatsApp *',
    customerPhonePlaceholder: '+33 6 00 00 00 00',
    orderDateLabel: 'Jour de retrait/livraison',
    orderTimeLabel: 'Heure de retrait/livraison',
    pickerClosedDay:
      'Le restaurant est fermé ce jour. Choisissez une autre date.',
    pickerNoSlotsForPrep: 'Aucun créneau disponible ce jour.',
    mapsLinkLabel: 'Lien Google Maps',
    mapsLinkPlaceholder: 'https://maps.google.com/...',
    apartmentLabel: 'Appartement / Étage / Adresse *',
    apartmentPlaceholder: 'Immeuble, étage, numéro d’appartement',
    noteLabel: 'Note (optionnel)',
    notePlaceholder: 'Ex. Sans piment...',
    subtotalLabel: 'Sous-total',
    clearCart: 'Vider',
    sendWhatsAppOrder: 'Envoyer sur WhatsApp',
    missingOrderFields:
      'Veuillez renseigner nom, téléphone, jour et heure.',
    missingDeliveryAddress:
      'Veuillez saisir appartement/étage ou un lien Google Maps.',
    missingWhatsAppNumber: 'Le numéro WhatsApp du restaurant est manquant.',
    days: {
      monday: 'Lundi',
      tuesday: 'Mardi',
      wednesday: 'Mercredi',
      thursday: 'Jeudi',
      friday: 'Vendredi',
      saturday: 'Samedi',
      sunday: 'Dimanche',
    },
  },
  ru: {
    openNow: 'Открыто',
    closedNow: 'Закрыто',
    workingHoursTitle: 'Ежедневные часы работы',
    locationTitle: 'Расположение ресторана',
    openInMaps: 'Открыть на карте',
    noLocation: 'Локация недоступна.',
    allCategories: 'Все',
    noItems: 'В этой категории пока нет блюд.',
    loadingMenu: 'Загрузка меню...',
    unavailableBadge: 'Нет в наличии',
    unavailableRestaurant:
      'Ресторан сейчас недоступен. Пожалуйста, попробуйте позже.',
    loadError: 'Не удалось загрузить меню.',
    notFound: 'Ресторан не найден.',
    viewDetails: 'Подробнее',
    orderItem: 'Заказать в WhatsApp',
    ordersBusyTitle: 'Ресторан сейчас занят',
    ordersBusyDesc: 'Заказы через WhatsApp временно отключены.',
    close: 'Закрыть',
    cartTitle: 'Корзина WhatsApp',
    cartEmpty: 'Корзина пуста.',
    addedToCart: 'Добавлено в корзину',
    fulfillmentLabel: 'Способ получения',
    pickupOption: 'Pick up order',
    deliveryOption: 'Delivery',
    platformDeliveryTitle: 'Доставка через партнёрскую платформу',
    platformDeliveryDesc:
      'У ресторана нет собственной доставки в WhatsApp. Закажите через:',
    openDeliveryPlatform: 'Открыть платформу',
    platformUnavailable: 'Ссылка на платформу недоступна.',
    customerNameLabel: 'Имя *',
    customerNamePlaceholder: 'Ваше имя',
    customerPhoneLabel: 'Телефон / WhatsApp *',
    customerPhonePlaceholder: '+7 900 000 00 00',
    orderDateLabel: 'Дата получения',
    orderTimeLabel: 'Время получения',
    pickerClosedDay:
      'В этот день ресторан закрыт. Выберите другую дату.',
    pickerNoSlotsForPrep: 'Нет доступного времени на этот день.',
    mapsLinkLabel: 'Ссылка Google Maps',
    mapsLinkPlaceholder: 'https://maps.google.com/...',
    apartmentLabel: 'Квартира / Этаж / Адрес *',
    apartmentPlaceholder: 'Дом, этаж, номер квартиры',
    noteLabel: 'Комментарий (необязательно)',
    notePlaceholder: 'Например, без острого...',
    subtotalLabel: 'Итого',
    clearCart: 'Очистить',
    sendWhatsAppOrder: 'Отправить в WhatsApp',
    missingOrderFields: 'Заполните имя, телефон, дату и время.',
    missingDeliveryAddress:
      'Укажите квартиру/этаж или ссылку Google Maps.',
    missingWhatsAppNumber: 'Номер WhatsApp ресторана не указан.',
    days: {
      monday: 'Понедельник',
      tuesday: 'Вторник',
      wednesday: 'Среда',
      thursday: 'Четверг',
      friday: 'Пятница',
      saturday: 'Суббота',
      sunday: 'Воскресенье',
    },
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
    auth: {
      storageKey: 'allinone-restaurant-auth',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  g.__allinone_supabase__ = client;
  return client;
}

function isUuid(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    val
  );
}

function isValidLang(val: unknown): val is LangCode {
  return (
    typeof val === 'string' && (SUPPORTED_LANGS as string[]).includes(val)
  );
}

function normalizeSubscriptionStatus(raw: unknown): SubscriptionStatus {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'unpaid' || val === 'suspended' || val === 'paid') {
    return val;
  }
  return 'paid';
}

function isRestaurantUnavailable(row: {
  is_active?: unknown;
  subscription_status?: unknown;
  subscription_expires_at?: unknown;
}): boolean {
  const isActive = typeof row.is_active === 'boolean' ? row.is_active : true;
  if (!isActive) return true;

  const status = normalizeSubscriptionStatus(row.subscription_status);
  if (status === 'unpaid' || status === 'suspended') {
    return true;
  }

  if (
    typeof row.subscription_expires_at === 'string' &&
    row.subscription_expires_at.trim()
  ) {
    const expiresMs = Date.parse(row.subscription_expires_at);
    if (!Number.isNaN(expiresMs) && Date.now() >= expiresMs) {
      return true;
    }
  }

  return false;
}

function cleanPhoneDigits(raw?: string | null): string {
  if (!raw) return '';
  return raw.replace(/\D/g, '');
}

function normalizeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

function fromMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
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
  if (!map) return '';
  const chain = [lang, ...FALLBACK_ORDER.filter((c) => c !== lang)];
  for (const code of chain) {
    const entry = map[code];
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
  if (map) {
    const first = Object.values(map).find(
      (v) => typeof v === 'string' && v.trim().length > 0
    );
    if (first) return String(first).trim();
  }
  return fallback;
}

function formatPrice(
  price: number | string,
  priceLabel: string | null,
  currencyCode: string
): { priceText: string; numericPrice: number | null } {
  const num = Number(price);
  const numericPrice = Number.isFinite(num) ? num : null;
  if (priceLabel && priceLabel.trim()) {
    return { priceText: priceLabel.trim(), numericPrice };
  }
  if (numericPrice === null) {
    return { priceText: currencyCode, numericPrice: null };
  }
  return {
    priceText: `${numericPrice.toFixed(2)} ${currencyCode}`,
    numericPrice,
  };
}

function resolveItemContent(
  item: MenuItemRow,
  lang: LangCode,
  currencyCode: string
): ResolvedItemContent {
  const tr = item.translations;
  const name =
    pickFromLocaleOrder(tr, lang, (e) => e.name) || item.category_key;
  const badge = pickFromLocaleOrder(tr, lang, (e) => e.badge);
  const description = pickFromLocaleOrder(tr, lang, (e) => e.description);
  const { priceText, numericPrice } = formatPrice(
    item.price,
    item.price_label,
    currencyCode
  );
  const prepMinutes =
    typeof item.preparation_time_minutes === 'number' &&
    item.preparation_time_minutes >= 0
      ? item.preparation_time_minutes
      : 15;
  return { name, badge, description, priceText, numericPrice, prepMinutes };
}

function getZonedNow(timeZone?: string): {
  dateStr: string;
  dayKey: string;
  hhmm: string;
} {
  const now = new Date();
  try {
    if (timeZone && timeZone.trim()) {
      const tz = timeZone.trim();
      const weekdayShort = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        weekday: 'short',
      })
        .format(now)
        .toLowerCase();
      const map: Record<string, string> = {
        sun: 'sunday',
        mon: 'monday',
        tue: 'tuesday',
        wed: 'wednesday',
        thu: 'thursday',
        fri: 'friday',
        sat: 'saturday',
      };
      const dateParts = new Intl.DateTimeFormat('en-CA', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(now);
      const y = dateParts.find((p) => p.type === 'year')?.value ?? '2026';
      const m = dateParts.find((p) => p.type === 'month')?.value ?? '01';
      const d = dateParts.find((p) => p.type === 'day')?.value ?? '01';

      const timeParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }).formatToParts(now);
      const hh = timeParts.find((p) => p.type === 'hour')?.value ?? '00';
      const mm = timeParts.find((p) => p.type === 'minute')?.value ?? '00';

      return {
        dateStr: `${y}-${m}-${d}`,
        dayKey: map[weekdayShort.slice(0, 3)] || 'monday',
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
  return {
    dateStr: `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(now.getDate()).padStart(2, '0')}`,
    dayKey: dayKeys[now.getDay()],
    hhmm: `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`,
  };
}

function isRestaurantOpenNow(
  workingHours: Record<string, DayWorkingHour> | null,
  timeZone?: string
): boolean | null {
  if (!workingHours) return null;
  const { dayKey, hhmm } = getZonedNow(timeZone);
  const entry = workingHours[dayKey];
  if (!entry) return null;
  if (entry.is_open === false) return false;
  if (!entry.open || !entry.close) return Boolean(entry.is_open);
  return hhmm >= entry.open && hhmm <= entry.close;
}

function buildDateOptionForStr(
  dateStr: string,
  workingHours: Record<string, DayWorkingHour> | null,
  timeZone: string | undefined,
  t: Dictionary
): DateOption | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month, day, 12, 0, 0));
  if (Number.isNaN(dt.getTime())) return null;

  const dayKeys = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];
  let dayKey = dayKeys[dt.getUTCDay()];
  try {
    if (timeZone && timeZone.trim()) {
      const wk = new Intl.DateTimeFormat('en-US', {
        timeZone: timeZone.trim(),
        weekday: 'short',
      })
        .format(dt)
        .toLowerCase();
      const map: Record<string, string> = {
        sun: 'sunday',
        mon: 'monday',
        tue: 'tuesday',
        wed: 'wednesday',
        thu: 'thursday',
        fri: 'friday',
        sat: 'saturday',
      };
      dayKey = map[wk.slice(0, 3)] || dayKey;
    }
  } catch {
    // ignore
  }

  const dayCfg = workingHours?.[dayKey];
  const isOpen =
    dayCfg?.is_open !== false && Boolean(dayCfg?.open && dayCfg?.close);

  return {
    dateStr,
    dayKey,
    weekdayLabel: t.days[dayKey] || dayKey,
    shortDate: dateStr.slice(5),
    isOpen,
    openTime: dayCfg?.open,
    closeTime: dayCfg?.close,
  };
}

function buildUpcomingDateOptions(
  workingHours: Record<string, DayWorkingHour> | null,
  timeZone: string | undefined,
  t: Dictionary,
  daysCount = 14
): DateOption[] {
  const options: DateOption[] = [];
  const base = new Date();

  for (let i = 0; i < daysCount; i++) {
    const dt = new Date(base);
    dt.setDate(base.getDate() + i);
    const dateStr = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(
      2,
      '0'
    )}-${String(dt.getDate()).padStart(2, '0')}`;
    const opt = buildDateOptionForStr(dateStr, workingHours, timeZone, t);
    if (opt) options.push(opt);
  }

  return options;
}

function buildAvailableTimeSlots(
  option: DateOption | undefined,
  timeZone: string | undefined,
  prepMinutes: number,
  stepMinutes = 15
): string[] {
  if (!option || !option.isOpen || !option.openTime || !option.closeTime) {
    return [];
  }

  const openMin = toMinutes(option.openTime);
  const closeMin = toMinutes(option.closeTime);
  if (closeMin <= openMin) return [];

  const zonedNow = getZonedNow(timeZone);
  const isToday = option.dateStr === zonedNow.dateStr;
  const earliestAllowed = isToday
    ? Math.max(openMin, toMinutes(zonedNow.hhmm) + prepMinutes)
    : openMin + prepMinutes;

  const firstSlot = Math.ceil(earliestAllowed / stepMinutes) * stepMinutes;

  const slots: string[] = [];
  for (let m = firstSlot; m <= closeMin; m += stepMinutes) {
    slots.push(fromMinutes(m));
  }
  return slots;
}

function buildMapsHref(restaurant: RestaurantRow | null): string | null {
  if (!restaurant) return null;
  if (restaurant.google_maps_url && restaurant.google_maps_url.trim()) {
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

function buildProductShareUrl(
  restaurant: RestaurantRow | null,
  fallbackParam: string,
  itemId: string
): string {
  if (typeof window === 'undefined') return '';
  const origin = window.location.origin;
  const slugOrId = restaurant?.slug || restaurant?.id || fallbackParam;
  const pathname = window.location.pathname || `/menu/${slugOrId}`;
  return `${origin}${pathname}?item=${encodeURIComponent(itemId)}`;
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

function UnavailableRestaurantCard({
  restaurant,
  message,
}: {
  restaurant: Pick<RestaurantRow, 'name' | 'logo_url'>;
  message: string;
}) {
  return (
    <div
      role="status"
      className="my-auto bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl p-8 text-center shadow-xl flex flex-col items-center gap-4"
    >
      <BrandMark
        logoUrl={restaurant.logo_url}
        name={restaurant.name}
        sizeClass="w-20 h-20 rounded-3xl"
        textClass="text-2xl"
      />

      <h1 className="text-lg font-black tracking-tight break-words">
        {restaurant.name}
      </h1>

      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-500/12 border border-rose-500/25 text-rose-500 text-[11px] font-black">
        <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden />
        <span>{message}</span>
      </div>
    </div>
  );
}

function RestaurantInfoModal({
  open,
  onClose,
  restaurant,
  openStatus,
  mapsHref,
  t,
}: {
  open: boolean;
  onClose: () => void;
  restaurant: RestaurantRow | null;
  openStatus: boolean | null;
  mapsHref: string | null;
  t: Dictionary;
}) {
  if (!open || !restaurant) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3.5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl p-4 relative shadow-2xl space-y-4 max-h-[88dvh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-2 pe-1">
          <div className="flex items-center gap-2.5 min-w-0">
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
                  className={`text-[10px] font-black ${
                    openStatus ? 'text-emerald-500' : 'text-rose-500'
                  }`}
                >
                  {openStatus ? t.openNow : t.closedNow}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-[rgb(var(--muted))]">
            <Clock className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
            <span>{t.workingHoursTitle}</span>
          </div>

          <div className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] rounded-2xl p-3 space-y-2">
            {ORDERED_DAYS.map((dayKey) => {
              const dayObj = restaurant.working_hours?.[dayKey];
              const isDayOpen =
                dayObj?.is_open !== false &&
                Boolean(dayObj?.open && dayObj?.close);

              return (
                <div
                  key={dayKey}
                  className="flex items-center justify-between gap-2 text-xs"
                >
                  <span className="font-bold">{t.days[dayKey] || dayKey}</span>
                  <span
                    className={`font-black tabular-nums ${
                      isDayOpen ? 'text-[rgb(var(--fg))]' : 'text-rose-500'
                    }`}
                  >
                    {isDayOpen
                      ? `${dayObj?.open} – ${dayObj?.close}`
                      : t.closedNow}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-black text-[rgb(var(--muted))]">
            <MapPin className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
            <span>{t.locationTitle}</span>
          </div>

          <div className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] rounded-2xl p-3 space-y-2.5">
            {typeof restaurant.latitude === 'number' &&
              typeof restaurant.longitude === 'number' && (
                <div className="text-[11px] font-mono text-[rgb(var(--muted))] tabular-nums">
                  {restaurant.latitude.toFixed(6)},{' '}
                  {restaurant.longitude.toFixed(6)}
                </div>
              )}

            {mapsHref ? (
              <a
                href={mapsHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-2.5 px-3.5 rounded-xl text-xs font-black transition"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span>{t.openInMaps}</span>
              </a>
            ) : (
              <p className="text-xs text-[rgb(var(--muted))]">{t.noLocation}</p>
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
  acceptsOrders,
  onOrder,
  onClose,
  t,
}: {
  item: MenuItemRow | null;
  resolved: ResolvedItemContent | null;
  restaurant: RestaurantRow | null;
  acceptsOrders: boolean;
  onOrder: (item: MenuItemRow) => void;
  onClose: () => void;
  t: Dictionary;
}) {
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [item?.image_url]);

  if (!item || !resolved) return null;

  const canOrder = item.is_available && acceptsOrders;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3.5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[400px] bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl overflow-hidden shadow-2xl max-h-[90dvh] flex flex-col"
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
            aria-label={t.close}
            className="absolute top-3 end-3 w-9 h-9 rounded-full bg-black/65 hover:bg-black/85 text-white flex items-center justify-center backdrop-blur-sm transition cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto flex-1">
          <div className="flex items-start justify-between gap-2.5">
            <h2 className="text-base font-black leading-snug break-words">
              {resolved.name}
            </h2>
            <span className="px-2.5 py-1 rounded-xl bg-indigo-500/15 text-indigo-500 dark:text-indigo-400 text-xs font-black tabular-nums shrink-0">
              {resolved.priceText}
            </span>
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
                {t.unavailableBadge}
              </span>
            )}
            {!acceptsOrders && (
              <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-500 text-[10px] font-black">
                {t.ordersBusyTitle}
              </span>
            )}
          </div>

          {resolved.description && (
            <p className="text-xs text-[rgb(var(--muted))] leading-relaxed whitespace-pre-line">
              {resolved.description}
            </p>
          )}
        </div>

        <div className="px-4 pb-4 pt-1 shrink-0 flex items-center gap-2">
          <button
            type="button"
            disabled={!canOrder}
            onClick={() => {
              onOrder(item);
              onClose();
            }}
            className="flex-1 py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-black transition inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ShoppingBag className="w-4 h-4" aria-hidden />
            <span>{acceptsOrders ? t.orderItem : t.ordersBusyTitle}</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="py-2.5 px-4 rounded-xl bg-[rgb(var(--panel-2))] hover:bg-[rgb(var(--line)/0.1)] border border-[rgb(var(--line)/0.12)] text-xs font-black transition cursor-pointer"
          >
            {t.close}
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
  cartQuantity,
  acceptsOrders,
  onSelect,
  onOrder,
  unavailableText,
  viewDetailsText,
  orderText,
  busyText,
}: {
  item: MenuItemRow;
  resolved: ResolvedItemContent;
  restaurant: RestaurantRow;
  cartQuantity: number;
  acceptsOrders: boolean;
  onSelect: () => void;
  onOrder: () => void;
  unavailableText: string;
  viewDetailsText: string;
  orderText: string;
  busyText: string;
}) {
  const [imgBroken, setImgBroken] = useState(false);

  useEffect(() => {
    setImgBroken(false);
  }, [item.image_url]);

  const canOrder = item.is_available && acceptsOrders;

  return (
    <div
      className={`group flex flex-col gap-2 min-w-0 ${
        item.is_available ? '' : 'opacity-60'
      }`}
    >
      <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/50 transition flex items-center justify-center">
        <button
          type="button"
          onClick={onSelect}
          aria-label={`${viewDetailsText}: ${resolved.name}`}
          className="w-full h-full flex items-center justify-center cursor-pointer"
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
        </button>

        {cartQuantity > 0 && (
          <span className="absolute top-1.5 end-1.5 min-w-5 h-5 px-1 rounded-full bg-indigo-600 text-white text-[10px] font-black flex items-center justify-center shadow">
            {cartQuantity}
          </span>
        )}

        {!item.is_available && (
          <span className="absolute top-1.5 start-1.5 px-1.5 py-0.5 rounded-md bg-rose-600/90 text-white text-[9px] font-black leading-none">
            {unavailableText}
          </span>
        )}

        <div className="absolute bottom-1.5 end-1.5 flex items-center gap-1">
          <button
            type="button"
            onClick={onSelect}
            aria-label={`${viewDetailsText}: ${resolved.name}`}
            title={viewDetailsText}
            className="w-6 h-6 rounded-lg bg-black/65 hover:bg-indigo-600 text-white flex items-center justify-center backdrop-blur-sm transition cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" aria-hidden />
          </button>

          <button
            type="button"
            disabled={!canOrder}
            onClick={onOrder}
            aria-label={`${acceptsOrders ? orderText : busyText}: ${resolved.name}`}
            title={acceptsOrders ? orderText : busyText}
            className="w-6 h-6 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 disabled:bg-zinc-600/80 disabled:opacity-50 disabled:cursor-not-allowed text-white flex items-center justify-center backdrop-blur-sm transition cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" aria-hidden />
          </button>
        </div>
      </div>

      <div className="space-y-0.5 px-0.5 min-w-0">
        <h3 className="text-[11px] font-black leading-snug line-clamp-1">
          {resolved.name}
        </h3>
        <div className="text-[10px] font-extrabold tabular-nums text-indigo-500 dark:text-indigo-400 truncate">
          {resolved.priceText}
        </div>
      </div>
    </div>
  );
}

function WhatsAppOrderModal({
  open,
  onClose,
  restaurant,
  fallbackParam,
  cart,
  lang,
  currencyCode,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onOrderSent,
  t,
}: {
  open: boolean;
  onClose: () => void;
  restaurant: RestaurantRow | null;
  fallbackParam: string;
  cart: WaCartItem[];
  lang: LangCode;
  currencyCode: string;
  onUpdateQty: (id: string, delta: number) => void;
  onRemoveItem: (id: string) => void;
  onClearCart: () => void;
  onOrderSent: () => void;
  t: Dictionary;
}) {
  const [fulfillment, setFulfillment] = useState<OrderFulfillment>('pickup');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [orderDate, setOrderDate] = useState<string>('');
  const [orderTime, setOrderTime] = useState<string>('');
  const [googleMapsLink, setGoogleMapsLink] = useState('');
  const [apartmentFloor, setApartmentFloor] = useState('');
  const [note, setNote] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const acceptsOrders = restaurant?.accepts_whatsapp_orders ?? true;
  const hasCompanyDelivery = restaurant?.has_company_delivery ?? true;
  const platformHref = useMemo(
    () => normalizeExternalUrl(restaurant?.delivery_platform_url),
    [restaurant?.delivery_platform_url]
  );
  const platformLabel =
    restaurant?.delivery_platform_name?.trim() || t.openDeliveryPlatform;

  const isExternalDeliveryMode =
    fulfillment === 'delivery' && !hasCompanyDelivery;

  const totalPrepMinutes = useMemo(() => {
    if (cart.length === 0) return 0;
    return cart.reduce((sum, entry) => {
      const resolved = resolveItemContent(entry.item, lang, currencyCode);
      return sum + resolved.prepMinutes * entry.quantity;
    }, 0);
  }, [cart, lang, currencyCode]);

  const subtotal = useMemo(() => {
    return cart.reduce((sum, entry) => {
      const resolved = resolveItemContent(entry.item, lang, currencyCode);
      if (entry.item.price_label && entry.item.price_label.trim()) return sum;
      return sum + (resolved.numericPrice ?? 0) * entry.quantity;
    }, 0);
  }, [cart, lang, currencyCode]);

  const dateOptions = useMemo(
    () =>
      buildUpcomingDateOptions(
        restaurant?.working_hours ?? null,
        restaurant?.timezone,
        t,
        14
      ),
    [restaurant?.working_hours, restaurant?.timezone, t]
  );

  const minDateStr = dateOptions[0]?.dateStr || '';
  const maxDateStr = dateOptions[dateOptions.length - 1]?.dateStr || '';

  const activeDayOption = useMemo(() => {
    if (!orderDate) return undefined;
    return (
      dateOptions.find((d) => d.dateStr === orderDate) ??
      buildDateOptionForStr(
        orderDate,
        restaurant?.working_hours ?? null,
        restaurant?.timezone,
        t
      ) ??
      undefined
    );
  }, [
    dateOptions,
    orderDate,
    restaurant?.working_hours,
    restaurant?.timezone,
    t,
  ]);

  const availableSlots = useMemo(
    () =>
      buildAvailableTimeSlots(
        activeDayOption,
        restaurant?.timezone,
        totalPrepMinutes,
        15
      ),
    [activeDayOption, restaurant?.timezone, totalPrepMinutes]
  );

  useEffect(() => {
    if (!open || !restaurant) return;

    const firstOpen = dateOptions.find((d) => d.isOpen);
    const currentDayValid =
      orderDate && dateOptions.some((d) => d.dateStr === orderDate && d.isOpen);

    const nextDate = currentDayValid ? orderDate : firstOpen?.dateStr || '';

    if (nextDate !== orderDate) {
      setOrderDate(nextDate);
    }

    const nextDayObj = dateOptions.find((d) => d.dateStr === nextDate);
    const nextSlots = buildAvailableTimeSlots(
      nextDayObj,
      restaurant.timezone,
      totalPrepMinutes,
      15
    );

    if (!nextSlots.includes(orderTime)) {
      setOrderTime(nextSlots[0] || '');
    }
  }, [open, restaurant, dateOptions, orderDate, orderTime, totalPrepMinutes]);

  if (!open) return null;

  const handleDateChange = (nextDate: string) => {
    setFormError(null);
    setOrderDate(nextDate);

    const nextDay =
      dateOptions.find((d) => d.dateStr === nextDate) ??
      buildDateOptionForStr(
        nextDate,
        restaurant?.working_hours ?? null,
        restaurant?.timezone,
        t
      ) ??
      undefined;

    if (!nextDay?.isOpen) {
      setOrderTime('');
      setFormError(t.pickerClosedDay);
      return;
    }

    const nextSlots = buildAvailableTimeSlots(
      nextDay,
      restaurant?.timezone,
      totalPrepMinutes,
      15
    );
    setOrderTime(nextSlots[0] || '');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!acceptsOrders) {
      setFormError(`${t.ordersBusyTitle} — ${t.ordersBusyDesc}`);
      return;
    }

    if (isExternalDeliveryMode) {
      if (platformHref) {
        window.open(platformHref, '_blank', 'noopener,noreferrer');
      } else {
        setFormError(t.platformUnavailable);
      }
      return;
    }

    if (cart.length === 0) {
      setFormError(t.cartEmpty);
      return;
    }

    if (
      !customerName.trim() ||
      !customerPhone.trim() ||
      !orderDate.trim() ||
      !orderTime.trim()
    ) {
      setFormError(t.missingOrderFields);
      return;
    }

    if (!activeDayOption?.isOpen || !availableSlots.includes(orderTime)) {
      setFormError(
        !activeDayOption?.isOpen ? t.pickerClosedDay : t.pickerNoSlotsForPrep
      );
      return;
    }

    if (fulfillment === 'delivery' && !apartmentFloor.trim()) {
      setFormError(t.missingDeliveryAddress);
      return;
    }

    const envPhone = cleanPhoneDigits(process.env.NEXT_PUBLIC_WHATSAPP_PHONE);
    const targetPhone = cleanPhoneDigits(restaurant?.whatsapp_phone) || envPhone;
    if (!targetPhone) {
      setFormError(t.missingWhatsAppNumber);
      return;
    }

    const modeEmoji = fulfillment === 'delivery' ? '🛵' : '🛍️';
    const modeText =
      fulfillment === 'delivery' ? t.deliveryOption : t.pickupOption;

    const itemLines = cart.map((entry) => {
      const resolved = resolveItemContent(entry.item, lang, currencyCode);
      const productUrl = buildProductShareUrl(
        restaurant,
        fallbackParam,
        entry.item.id
      );
      return [
        `• ${entry.quantity}x *${resolved.name}* (${resolved.priceText})`,
        productUrl ? `  🔗 ${productUrl}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    });

    const normalizedMaps = normalizeExternalUrl(googleMapsLink);

    const messageParts = [
      `🍽️ *${restaurant?.name || 'Restaurant'}*`,
      `${modeEmoji} ${modeText}`,
      `👤 ${customerName.trim()}`,
      `📞 ${customerPhone.trim()}`,
      `📅 ${orderDate.trim()}  ⏰ ${orderTime.trim()}`,
      fulfillment === 'delivery' ? `🏠 ${apartmentFloor.trim()}` : '',
      fulfillment === 'delivery' && normalizedMaps
        ? `📍 ${normalizedMaps}`
        : '',
      '',
      ...itemLines,
      subtotal > 0
        ? `\n💰 ${t.subtotalLabel}: *${subtotal.toFixed(2)} ${currencyCode}*`
        : '',
      note.trim() ? `📝 ${note.trim()}` : '',
    ].filter((line) => line !== '');

    const waUrl = `https://wa.me/${targetPhone}?text=${encodeURIComponent(
      messageParts.join('\n')
    )}`;

    window.open(waUrl, '_blank', 'noopener,noreferrer');
    onOrderSent();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3.5"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[420px] bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl overflow-hidden shadow-2xl max-h-[92dvh] flex flex-col"
      >
        <div className="px-4 py-3.5 border-b border-[rgb(var(--line)/0.08)] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h2 className="text-sm font-black truncate">{t.cartTitle}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.close}
            className="w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="p-4 space-y-4 overflow-y-auto flex-1"
        >
          {!acceptsOrders && (
            <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-500 px-3.5 py-3 text-xs font-bold flex items-start gap-2.5">
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5"
                aria-hidden
              />
              <div className="space-y-0.5">
                <div className="font-black">{t.ordersBusyTitle}</div>
                <div className="text-[11px] opacity-90">{t.ordersBusyDesc}</div>
              </div>
            </div>
          )}

          {cart.length === 0 ? (
            <div className="py-10 text-center text-xs font-bold text-[rgb(var(--muted))]">
              {t.cartEmpty}
            </div>
          ) : (
            <>
              <div className="space-y-2">
                {cart.map((entry) => {
                  const resolved = resolveItemContent(
                    entry.item,
                    lang,
                    currencyCode
                  );
                  return (
                    <div
                      key={entry.item.id}
                      className="flex items-center justify-between gap-2.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] rounded-2xl p-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-black truncate">
                          {resolved.name}
                        </div>
                        <div className="text-[10px] font-bold text-indigo-500 dark:text-indigo-400 tabular-nums">
                          {resolved.priceText}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(entry.item.id, -1)}
                          className="w-7 h-7 rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" aria-hidden />
                        </button>
                        <span className="w-6 text-center text-xs font-black tabular-nums">
                          {entry.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(entry.item.id, 1)}
                          className="w-7 h-7 rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(entry.item.id)}
                          className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-black text-[rgb(var(--muted))]">
                  {t.fulfillmentLabel}
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFulfillment('pickup')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-black border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      fulfillment === 'pickup'
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] border-[rgb(var(--line)/0.1)]'
                    }`}
                  >
                    <Store className="w-4 h-4" aria-hidden />
                    <span>{t.pickupOption}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setFulfillment('delivery')}
                    className={`py-2.5 px-3 rounded-xl text-xs font-black border flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      fulfillment === 'delivery'
                        ? 'bg-indigo-600 text-white border-indigo-500'
                        : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] border-[rgb(var(--line)/0.1)]'
                    }`}
                  >
                    <Bike className="w-4 h-4" aria-hidden />
                    <span>{t.deliveryOption}</span>
                  </button>
                </div>
              </div>

              {isExternalDeliveryMode ? (
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-indigo-500/25 p-4 space-y-3">
                  <div className="space-y-1">
                    <div className="text-xs font-black">
                      {t.platformDeliveryTitle}
                    </div>
                    <p className="text-[11px] text-[rgb(var(--muted))] leading-relaxed">
                      {t.platformDeliveryDesc}
                    </p>
                  </div>

                  {platformHref ? (
                    <a
                      href={platformHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full h-11 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-black inline-flex items-center justify-center gap-2 transition"
                    >
                      <ExternalLink
                        className="w-4 h-4 shrink-0"
                        aria-hidden
                      />
                      <span>{platformLabel}</span>
                    </a>
                  ) : (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-500 px-3 py-2 text-xs font-bold">
                      {t.platformUnavailable}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="space-y-1">
                    <label className="text-[11px] font-black text-[rgb(var(--muted))]">
                      {t.customerNameLabel}
                    </label>
                    <div className="relative flex items-center">
                      <User
                        className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3 pointer-events-none"
                        aria-hidden
                      />
                      <input
                        type="text"
                        required
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder={t.customerNamePlaceholder}
                        className="w-full h-10 ps-9 pe-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-bold focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="text-[11px] font-black text-[rgb(var(--muted))]">
                      {t.customerPhoneLabel}
                    </label>
                    <div className="relative flex items-center">
                      <Phone
                        className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3 pointer-events-none"
                        aria-hidden
                      />
                      <input
                        type="tel"
                        required
                        value={customerPhone}
                        onChange={(e) => setCustomerPhone(e.target.value)}
                        placeholder={t.customerPhonePlaceholder}
                        className="w-full h-10 ps-9 pe-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-bold focus:outline-none focus:border-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1 min-w-0">
                      <label
                        htmlFor="wa-order-date"
                        className="text-[11px] font-black text-[rgb(var(--muted))] flex items-center gap-1"
                      >
                        <Calendar
                          className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">{t.orderDateLabel} *</span>
                      </label>
                      <input
                        id="wa-order-date"
                        type="date"
                        required
                        min={minDateStr}
                        max={maxDateStr}
                        value={orderDate}
                        onChange={(e) => handleDateChange(e.target.value)}
                        className="w-full h-10 px-2.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold tabular-nums focus:outline-none focus:border-indigo-500 cursor-pointer"
                      />
                    </div>

                    <div className="space-y-1 min-w-0">
                      <label
                        htmlFor="wa-order-time"
                        className="text-[11px] font-black text-[rgb(var(--muted))] flex items-center gap-1"
                      >
                        <Clock
                          className="w-3.5 h-3.5 text-emerald-500 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">{t.orderTimeLabel} *</span>
                      </label>
                      <select
                        id="wa-order-time"
                        value={orderTime}
                        disabled={
                          !activeDayOption?.isOpen || availableSlots.length === 0
                        }
                        onChange={(e) => {
                          setFormError(null);
                          setOrderTime(e.target.value);
                        }}
                        className="w-full h-10 px-2.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold tabular-nums focus:outline-none focus:border-emerald-500 disabled:opacity-50 cursor-pointer"
                      >
                        {!activeDayOption?.isOpen ? (
                          <option value="">{t.closedNow}</option>
                        ) : availableSlots.length === 0 ? (
                          <option value="">{t.pickerNoSlotsForPrep}</option>
                        ) : (
                          availableSlots.map((slot) => (
                            <option key={slot} value={slot}>
                              {slot}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                  </div>

                  {orderDate && !activeDayOption?.isOpen && (
                    <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-500 px-3 py-2 text-[11px] font-bold">
                      {t.pickerClosedDay}
                    </div>
                  )}

                  {activeDayOption?.isOpen && availableSlots.length === 0 && (
                    <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 text-amber-500 px-3 py-2 text-[11px] font-bold">
                      {t.pickerNoSlotsForPrep}
                    </div>
                  )}

                  {fulfillment === 'delivery' && hasCompanyDelivery && (
                    <div className="space-y-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-black text-[rgb(var(--muted))]">
                          {t.apartmentLabel}
                        </label>
                        <div className="relative flex items-center">
                          <Building2
                            className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3 pointer-events-none"
                            aria-hidden
                          />
                          <input
                            type="text"
                            required
                            value={apartmentFloor}
                            onChange={(e) => setApartmentFloor(e.target.value)}
                            placeholder={t.apartmentPlaceholder}
                            className="w-full h-10 ps-9 pe-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-bold focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-black text-[rgb(var(--muted))]">
                          {t.mapsLinkLabel}
                        </label>
                        <div className="relative flex items-center">
                          <MapPin
                            className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3 pointer-events-none"
                            aria-hidden
                          />
                          <input
                            type="url"
                            value={googleMapsLink}
                            onChange={(e) => setGoogleMapsLink(e.target.value)}
                            placeholder={t.mapsLinkPlaceholder}
                            className="w-full h-10 ps-9 pe-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-bold focus:outline-none focus:border-indigo-500"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="text-[11px] font-black text-[rgb(var(--muted))]">
                      {t.noteLabel}
                    </label>
                    <input
                      type="text"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder={t.notePlaceholder}
                      className="w-full h-10 px-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-bold focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </>
              )}

              {formError && (
                <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-500 px-3 py-2 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                  <span>{formError}</span>
                </div>
              )}

              {subtotal > 0 && (
                <div className="flex items-center justify-between pt-2 border-t border-[rgb(var(--line)/0.08)] text-xs font-black">
                  <span>{t.subtotalLabel}</span>
                  <span className="text-indigo-500 dark:text-indigo-400 tabular-nums">
                    {subtotal.toFixed(2)} {currencyCode}
                  </span>
                </div>
              )}

              {!isExternalDeliveryMode && (
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={onClearCart}
                    className="h-11 px-3.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-black text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    {t.clearCart}
                  </button>
                  <button
                    type="submit"
                    disabled={
                      !acceptsOrders ||
                      !activeDayOption?.isOpen ||
                      availableSlots.length === 0
                    }
                    className="flex-1 h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-black inline-flex items-center justify-center gap-2 transition cursor-pointer"
                  >
                    <Send className="w-4 h-4" aria-hidden />
                    <span>
                      {acceptsOrders ? t.sendWhatsAppOrder : t.ordersBusyTitle}
                    </span>
                  </button>
                </div>
              )}
            </>
          )}
        </form>
      </div>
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

  const queryItemId = searchParams?.get('item') || null;

  const [lang, setLang] = useState<LangCode>('en');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const [unavailableRestaurant, setUnavailableRestaurant] = useState<{
    name: string;
    logo_url: string | null;
  } | null>(null);
  const [categories, setCategories] = useState<MenuCategoryRow[]>([]);
  const [items, setItems] = useState<MenuItemRow[]>([]);
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string>('all');

  const [infoModalOpen, setInfoModalOpen] = useState<boolean>(false);
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  const [waCart, setWaCart] = useState<WaCartItem[]>([]);
  const [waModalOpen, setWaModalOpen] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const t = DICTIONARY[lang];
  const rtl = lang === 'ar';
  const isUnavailable = Boolean(unavailableRestaurant && !restaurant);
  const acceptsOrders =
    !isUnavailable && (restaurant?.accepts_whatsapp_orders ?? true);

  const cartStorageKey = useMemo(
    () => `${STORAGE_WA_CART_PREFIX}${restaurant?.id || rawParam || 'default'}`,
    [restaurant?.id, rawParam]
  );

  useEffect(() => {
    try {
      const saved = localStorage.getItem(cartStorageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as WaCartItem[];
        if (Array.isArray(parsed)) setWaCart(parsed);
      }
    } catch {
      // ignore
    }
  }, [cartStorageKey]);

  useEffect(() => {
    try {
      localStorage.setItem(cartStorageKey, JSON.stringify(waCart));
    } catch {
      // ignore
    }
  }, [cartStorageKey, waCart]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 2000);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  const handleAddToWaCart = useCallback(
    (item: MenuItemRow) => {
      if (!item.is_available || !acceptsOrders) return;
      setWaCart((prev) => {
        const idx = prev.findIndex((entry) => entry.item.id === item.id);
        if (idx > -1) {
          const next = [...prev];
          next[idx] = { ...next[idx], quantity: next[idx].quantity + 1 };
          return next;
        }
        return [...prev, { item, quantity: 1 }];
      });
      const resolved = resolveItemContent(
        item,
        lang,
        restaurant?.currency_code || 'USD'
      );
      showToast(`${t.addedToCart}: ${resolved.name}`);
    },
    [acceptsOrders, lang, restaurant?.currency_code, showToast, t.addedToCart]
  );

  const handleUpdateWaQty = useCallback((id: string, delta: number) => {
    setWaCart((prev) =>
      prev
        .map((entry) =>
          entry.item.id === id
            ? { ...entry, quantity: entry.quantity + delta }
            : entry
        )
        .filter((entry) => entry.quantity > 0)
    );
  }, []);

  const handleRemoveWaItem = useCallback((id: string) => {
    setWaCart((prev) => prev.filter((entry) => entry.item.id !== id));
  }, []);

  const handleClearWaCart = useCallback(() => {
    setWaCart([]);
  }, []);

  const totalCartItems = useMemo(
    () => waCart.reduce((sum, entry) => sum + entry.quantity, 0),
    [waCart]
  );

  useEffect(() => {
    let resolvedTheme: 'light' | 'dark' = 'dark';
    try {
      const savedLang = localStorage.getItem(STORAGE_LANG_KEY);
      if (isValidLang(savedLang)) setLang(savedLang);

      const savedTheme = localStorage.getItem('theme');
      if (savedTheme === 'light' || savedTheme === 'dark') {
        resolvedTheme = savedTheme;
      }
    } catch {
      // ignore
    }
    setTheme(resolvedTheme);
    document.documentElement.classList.toggle('dark', resolvedTheme === 'dark');

    const supabase = getSupabaseClient();
    if (!supabase) return;

    (async () => {
      try {
        const { data: authData } = await supabase.auth.getUser();
        const uid = authData?.user?.id;
        if (!uid) return;
        const { data: clientRow } = await supabase
          .from('clients')
          .select('preferred_language')
          .eq('user_id', uid)
          .maybeSingle();

        if (clientRow && isValidLang(clientRow.preferred_language)) {
          setLang(clientRow.preferred_language);
          try {
            localStorage.setItem(
              STORAGE_LANG_KEY,
              clientRow.preferred_language
            );
          } catch {
            // ignore
          }
        }
      } catch {
        // ignore
      }
    })();
  }, []);

  useEffect(() => {
    if (!infoModalOpen && !selectedItemId && !waModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setInfoModalOpen(false);
        setSelectedItemId(null);
        setWaModalOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [infoModalOpen, selectedItemId, waModalOpen]);

  const handleLanguageChange = (nextLang: LangCode) => {
    setLang(nextLang);
    try {
      localStorage.setItem(STORAGE_LANG_KEY, nextLang);
    } catch {
      // ignore
    }
  };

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
    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg('Supabase is not configured.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setUnavailableRestaurant(null);

    try {
      let restQuery = supabase
        .from('restaurants')
        .select(
          'id, slug, name, logo_url, currency_code, is_active, subscription_status, subscription_expires_at, working_hours, country_code, timezone, google_maps_url, latitude, longitude, whatsapp_phone, accepts_whatsapp_orders, has_company_delivery, delivery_platform_name, delivery_platform_url'
        );

      if (rawParam) {
        const filterColumn = isUuid(rawParam) ? 'id' : 'slug';
        restQuery = restQuery.eq(filterColumn, rawParam);
      } else {
        restQuery = restQuery
          .eq('is_active', true)
          .eq('subscription_status', 'paid')
          .limit(1);
      }

      const { data: restData, error: restError } = await restQuery.maybeSingle();
      if (restError) throw restError;

      if (!restData) {
        setRestaurant(null);
        setUnavailableRestaurant(null);
        setCategories([]);
        setItems([]);
        return;
      }

      const row = restData as Record<string, unknown>;
      const resolvedLogoUrl = resolveMediaUrl(
        typeof row.logo_url === 'string' ? row.logo_url : null,
        supabase,
        STORAGE_BUCKET
      );
      const resolvedName = String(row.name ?? '');

      if (isRestaurantUnavailable(row)) {
        setRestaurant(null);
        setUnavailableRestaurant({
          name: resolvedName,
          logo_url: resolvedLogoUrl,
        });
        setCategories([]);
        setItems([]);
        setWaCart([]);
        setInfoModalOpen(false);
        setSelectedItemId(null);
        setWaModalOpen(false);
        return;
      }

      const normalizedRestaurant: RestaurantRow = {
        id: String(row.id),
        slug: typeof row.slug === 'string' ? row.slug : null,
        name: resolvedName,
        logo_url: resolvedLogoUrl,
        currency_code:
          typeof row.currency_code === 'string' && row.currency_code
            ? row.currency_code
            : 'USD',
        is_active: true,
        subscription_status: normalizeSubscriptionStatus(row.subscription_status),
        subscription_expires_at:
          typeof row.subscription_expires_at === 'string'
            ? row.subscription_expires_at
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
        whatsapp_phone:
          typeof row.whatsapp_phone === 'string' ? row.whatsapp_phone : null,
        accepts_whatsapp_orders:
          typeof row.accepts_whatsapp_orders === 'boolean'
            ? row.accepts_whatsapp_orders
            : true,
        has_company_delivery:
          typeof row.has_company_delivery === 'boolean'
            ? row.has_company_delivery
            : true,
        delivery_platform_name:
          typeof row.delivery_platform_name === 'string'
            ? row.delivery_platform_name
            : null,
        delivery_platform_url:
          typeof row.delivery_platform_url === 'string'
            ? row.delivery_platform_url
            : null,
      };

      const [catRes, itemRes] = await Promise.all([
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
            'id, restaurant_id, category_id, category_key, price, price_label, image_url, preparation_time_minutes, translations, is_available, sort_order'
          )
          .eq('restaurant_id', normalizedRestaurant.id)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
      ]);

      if (catRes.error) throw catRes.error;
      if (itemRes.error) throw itemRes.error;

      const normalizedItems: MenuItemRow[] = (
        (itemRes.data ?? []) as MenuItemRow[]
      ).map((item) => ({
        ...item,
        image_url: resolveMediaUrl(item.image_url, supabase, STORAGE_BUCKET),
      }));

      setRestaurant(normalizedRestaurant);
      setCategories((catRes.data ?? []) as MenuCategoryRow[]);
      setItems(normalizedItems);

      if (queryItemId && normalizedItems.some((i) => i.id === queryItemId)) {
        setSelectedItemId(queryItemId);
      }
    } catch (err) {
      const msg =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: string }).message || '')
          : '';
      setErrorMsg(msg || DICTIONARY.ar.loadError);
    } finally {
      setLoading(false);
    }
  }, [rawParam, queryItemId]);

  useEffect(() => {
    loadMenuData();
  }, [loadMenuData]);

  const openStatus = useMemo(
    () =>
      isRestaurantOpenNow(
        restaurant?.working_hours ?? null,
        restaurant?.timezone
      ),
    [restaurant?.working_hours, restaurant?.timezone]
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
        title: t.allCategories,
        items: orphanItems,
      });
    }

    if (selectedCategoryKey === 'all') {
      return sections.filter((s) => s.items.length > 0);
    }

    return sections.filter((s) => s.key === selectedCategoryKey);
  }, [categories, items, lang, selectedCategoryKey, t.allCategories]);

  const handleSelectCategory = (key: string) => {
    setSelectedCategoryKey(key);
    if (key !== 'all') {
      requestAnimationFrame(() => {
        const el = document.getElementById(`category-${key}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const activeItem = useMemo(
    () => items.find((i) => i.id === selectedItemId) ?? null,
    [items, selectedItemId]
  );

  const activeResolvedItem = useMemo(
    () =>
      activeItem ? resolveItemContent(activeItem, lang, currencyCode) : null,
    [activeItem, lang, currencyCode]
  );

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      lang={lang}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } min-h-dvh w-full bg-[rgb(var(--bg))] text-[rgb(var(--fg))] flex justify-center transition-colors duration-200`}
    >
      <style>{`
        :root { --bg:241 244 249; --panel:255 255 255; --panel-2:244 246 250; --fg:12 15 24; --muted:95 103 118; --line:0 0 0; }
        .dark { --bg:6 8 13; --panel:13 16 25; --panel-2:19 23 36; --fg:244 246 250; --muted:152 161 178; --line:255 255 255; }
      `}</style>

      <div className="w-full max-w-[460px] min-h-dvh bg-[rgb(var(--bg))] border-x border-[rgb(var(--line)/0.08)] flex flex-col shadow-2xl relative">
        {!isUnavailable && (
          <header className="sticky top-0 z-30 bg-[rgb(var(--panel)/0.96)] backdrop-blur-xl border-b border-[rgb(var(--line)/0.08)] px-3.5 py-2.5 flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <BrandMark
                logoUrl={restaurant?.logo_url}
                name={restaurant?.name || ''}
                sizeClass="w-11 h-11 rounded-2xl"
                textClass="text-sm"
              />

              <div className="min-w-0">
                <h1 className="text-sm font-black truncate leading-tight">
                  {restaurant?.name || ''}
                </h1>
                {openStatus !== null && (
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
                    <span>{openStatus ? t.openNow : t.closedNow}</span>
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setInfoModalOpen(true)}
                aria-label="Restaurant information"
                className="w-8 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center text-indigo-500 dark:text-indigo-400 hover:border-indigo-500/40 transition cursor-pointer shrink-0"
              >
                <Info className="w-4 h-4" aria-hidden />
              </button>

              <select
                aria-label="Language"
                value={lang}
                onChange={(e) =>
                  handleLanguageChange(e.target.value as LangCode)
                }
                className="px-2 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-[11px] font-black cursor-pointer max-w-[84px]"
              >
                {LANG_OPTIONS.map((opt) => (
                  <option key={opt.code} value={opt.code}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label="Toggle theme"
                className="w-8 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4 text-amber-400" aria-hidden />
                ) : (
                  <Moon className="w-4 h-4 text-indigo-600" aria-hidden />
                )}
              </button>
            </div>
          </header>
        )}

        <main className="flex-1 px-3.5 py-3.5 pb-24 flex flex-col space-y-5">
          {loading ? (
            <div className="my-auto bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-10 flex items-center justify-center gap-2 text-xs font-bold text-[rgb(var(--muted))]">
              <Loader2
                className="w-4 h-4 animate-spin text-indigo-500"
                aria-hidden
              />
              <span>{t.loadingMenu}</span>
            </div>
          ) : errorMsg ? (
            <div className="bg-rose-500/10 border border-rose-500/25 text-rose-500 rounded-2xl p-4 flex items-center gap-2 text-xs font-bold">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
              <span>{errorMsg}</span>
            </div>
          ) : unavailableRestaurant ? (
            <UnavailableRestaurantCard
              restaurant={unavailableRestaurant}
              message={t.unavailableRestaurant}
            />
          ) : !restaurant ? (
            <div className="my-auto bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-8 text-center text-xs font-bold text-[rgb(var(--muted))]">
              {t.notFound}
            </div>
          ) : (
            <>
              {!acceptsOrders && (
                <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 text-amber-500 px-3.5 py-2.5 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                  <span>
                    {t.ordersBusyTitle} — {t.ordersBusyDesc}
                  </span>
                </div>
              )}

              <div className="sticky top-[64px] z-20 -mx-3.5 px-3.5 py-2 bg-[rgb(var(--bg)/0.92)] backdrop-blur-md border-b border-[rgb(var(--line)/0.06)] flex items-center gap-2 overflow-x-auto no-scrollbar">
                <button
                  type="button"
                  onClick={() => handleSelectCategory('all')}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-black whitespace-nowrap transition cursor-pointer shrink-0 border ${
                    selectedCategoryKey === 'all'
                      ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-600/25'
                      : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))] border-[rgb(var(--line)/0.1)] hover:text-[rgb(var(--fg))]'
                  }`}
                >
                  {t.allCategories}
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
              </div>

              {groupedSections.length === 0 ? (
                <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-8 text-center text-xs text-[rgb(var(--muted))]">
                  {t.noItems}
                </div>
              ) : (
                <div className="space-y-6">
                  {groupedSections.map((section) => (
                    <section
                      key={section.id}
                      id={`category-${section.key}`}
                      className="scroll-mt-28 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 shadow-sm space-y-4"
                    >
                      <div className="pb-3 border-b border-[rgb(var(--line)/0.08)]">
                        <h2 className="text-sm font-black tracking-tight">
                          {section.title}
                        </h2>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        {section.items.map((item) => {
                          const resolved = resolveItemContent(
                            item,
                            lang,
                            currencyCode
                          );
                          const qty =
                            waCart.find((e) => e.item.id === item.id)
                              ?.quantity ?? 0;
                          return (
                            <CompactProductTile
                              key={item.id}
                              item={item}
                              resolved={resolved}
                              restaurant={restaurant}
                              cartQuantity={qty}
                              acceptsOrders={acceptsOrders}
                              onSelect={() => setSelectedItemId(item.id)}
                              onOrder={() => handleAddToWaCart(item)}
                              unavailableText={t.unavailableBadge}
                              viewDetailsText={t.viewDetails}
                              orderText={t.orderItem}
                              busyText={t.ordersBusyTitle}
                            />
                          );
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </>
          )}
        </main>

        {!isUnavailable && toastMsg && (
          <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-black/85 text-white text-xs font-black shadow-xl backdrop-blur-md whitespace-nowrap">
            {toastMsg}
          </div>
        )}

        {!isUnavailable && totalCartItems > 0 && acceptsOrders && (
          <div className="fixed bottom-5 z-40 w-full max-w-[460px] px-4 flex justify-end pointer-events-none">
            <button
              type="button"
              onClick={() => setWaModalOpen(true)}
              className="pointer-events-auto px-4 py-3 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white shadow-xl flex items-center gap-2 text-xs font-black transition cursor-pointer"
            >
              <span className="relative flex items-center">
                <ShoppingBag className="w-4 h-4" aria-hidden />
                <span className="ms-1.5 px-1.5 py-0.5 rounded-full bg-black/25 text-[10px] tabular-nums">
                  {totalCartItems}
                </span>
              </span>
              <span>{t.cartTitle}</span>
            </button>
          </div>
        )}
      </div>

      {!isUnavailable && (
        <>
          <RestaurantInfoModal
            open={infoModalOpen}
            onClose={() => setInfoModalOpen(false)}
            restaurant={restaurant}
            openStatus={openStatus}
            mapsHref={mapsHref}
            t={t}
          />

          <MenuItemModal
            item={activeItem}
            resolved={activeResolvedItem}
            restaurant={restaurant}
            acceptsOrders={acceptsOrders}
            onOrder={handleAddToWaCart}
            onClose={() => setSelectedItemId(null)}
            t={t}
          />

          <WhatsAppOrderModal
            open={waModalOpen}
            onClose={() => setWaModalOpen(false)}
            restaurant={restaurant}
            fallbackParam={rawParam}
            cart={waCart}
            lang={lang}
            currencyCode={currencyCode}
            onUpdateQty={handleUpdateWaQty}
            onRemoveItem={handleRemoveWaItem}
            onClearCart={handleClearWaCart}
            onOrderSent={handleClearWaCart}
            t={t}
          />
        </>
      )}
    </div>
  );
}