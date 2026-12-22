'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Settings,
  Save,
  Moon,
  Sun,
  MapPin,
  Clock,
  Globe,
  Coins,
  Radar,
  Timer,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Info,
  Crosshair,
  Plus,
  Minus,
  Trash2,
  MessageCircle,
  Bike,
  ExternalLink,
  Phone,
  Languages,
  KeyRound,
  Eye,
  EyeOff,
  Lock,
  CreditCard,
} from 'lucide-react';
import MenuImageUploader from '@/components/MenuImageUploader';
import type { ParsedCoords } from '@/lib/googleMaps';
import {
  SubscriptionGate,
  type SubscriptionState,
} from '@/components/subscription/SubscriptionGate';

type DbLangCode = 'en' | 'fr' | 'es' | 'ru' | 'ar';
type LangCode = DbLangCode | 'pe';

type WeekDayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

interface DayWorkingHours {
  open: string;
  close: string;
  is_open: boolean;
}

type WorkingHoursMap = Record<WeekDayKey, DayWorkingHours>;

interface DeliveryPlatformItem {
  id: string;
  name: string;
  url: string;
}

interface RestaurantRow {
  id: string;
  owner_id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  currency_code: string;
  is_active: boolean;
  working_hours: unknown;
  checkin_checkout_range_meters: number;
  country_code: string;
  timezone: string;
  google_maps_url: string | null;
  latitude: number | null;
  longitude: number | null;
  accepts_whatsapp_orders: boolean;
  has_company_delivery: boolean;
  delivery_platform_name: string | null;
  delivery_platform_url: string | null;
  whatsapp_phone: string | null;
  preferred_language: string | null;
  subscription_status?: string | null;
  subscription_expires_at?: string | null;
  grace_period_started_at?: string | null;
  edit_void_password: string;
  updated_at?: string;
}

const STORAGE_BUCKET = 'restaurant-media';
const LOGO_FOLDER = 'logos';
const DEFAULT_EDIT_VOID_PASSWORD = '1234';
const GRACE_PERIOD_DAYS = 15;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const DEFAULT_COORDS: ParsedCoords = { lat: 33.5731, lng: -7.5898 };

const DEFAULT_WORKING_HOURS: WorkingHoursMap = {
  monday: { open: '09:00', close: '22:00', is_open: true },
  tuesday: { open: '09:00', close: '22:00', is_open: true },
  wednesday: { open: '09:00', close: '22:00', is_open: true },
  thursday: { open: '09:00', close: '23:00', is_open: true },
  friday: { open: '09:00', close: '23:00', is_open: true },
  saturday: { open: '10:00', close: '23:00', is_open: true },
  sunday: { open: '10:00', close: '22:00', is_open: false },
};

const ORDERED_DAYS: WeekDayKey[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

const LANGS: { code: LangCode; label: string; dir: 'rtl' | 'ltr' }[] = [
  { code: 'en', label: 'English', dir: 'ltr' },
  { code: 'fr', label: 'Français', dir: 'ltr' },
  { code: 'es', label: 'Español', dir: 'ltr' },
  { code: 'ru', label: 'Русский', dir: 'ltr' },
  { code: 'ar', label: 'العربية', dir: 'rtl' },
  { code: 'pe', label: 'Perú (ES)', dir: 'ltr' },
];

function toDbLanguage(lang: LangCode): DbLangCode {
  if (lang === 'pe') return 'es';
  return lang;
}

const UI_TEXT: Record<
  LangCode,
  {
    back: string;
    pageTitle: string;
    toggleTheme: string;
    zoomIn: string;
    zoomOut: string;
    showPassword: string;
    hidePassword: string;
    loading: string;
    restaurantIdentity: string;
    restaurantName: string;
    restaurantNamePlaceholder: string;
    logo: string;
    removeLogo: string;
    logoNotice: string;
    regionSection: string;
    localTime: string;
    country: string;
    currency: string;
    timezone: string;
    rangeMeters: string;
    ordersSection: string;
    acceptsWhatsappOrders: string;
    readyToAcceptOrder: string;
    busyStatus: string;
    acceptsWhatsappOrdersHint: string;
    whatsappPhone: string;
    whatsappPhonePlaceholder: string;
    preferredLanguage: string;
    hasCompanyDelivery: string;
    onLabel: string;
    offLabel: string;
    hasCompanyDeliveryHint: string;
    deliveryPlatformsTitle: string;
    addDeliveryPlatform: string;
    removePlatform: string;
    deliveryPlatformName: string;
    deliveryPlatformNamePlaceholder: string;
    deliveryPlatformUrl: string;
    deliveryPlatformUrlPlaceholder: string;
    editVoidSection: string;
    editVoidPasswordBtn: string;
    defaultPasswordNotice: string;
    currentPassword: string;
    newPassword: string;
    confirmNewPassword: string;
    savePasswordBtn: string;
    passwordMismatch: string;
    wrongCurrentPassword: string;
    newPasswordEmpty: string;
    passwordSavedSuccess: string;
    restaurantLocation: string;
    locateMyRestaurant: string;
    dragHint: string;
    defaultPinLabel: string;
    workingHours: string;
    closed: string;
    saveSettings: string;
    savingSuccess: string;
    gpsUnsupported: string;
    gpsLocated: string;
    gpsDenied: string;
    restaurantNotFound: string;
    invalidId: string;
    enterName: string;
    invalidRange: string;
    rlsError: string;
    subscriptionLockedTitle: string;
    subscriptionLockedDesc: string;
    goToPayment: string;
  }
> = {
  en: {
    back: 'Back',
    pageTitle: 'Restaurant Settings',
    toggleTheme: 'Toggle theme',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    showPassword: 'Show',
    hidePassword: 'Hide',
    loading: 'Loading settings...',
    restaurantIdentity: 'Restaurant Identity',
    restaurantName: 'Restaurant Name',
    restaurantNamePlaceholder: 'Enter restaurant name',
    logo: 'Logo',
    removeLogo: 'Remove Logo',
    logoNotice:
      'Notice: Logo must be square in JPG format or circular in PNG format.',
    regionSection: 'Region, Currency, Local Time & Range',
    localTime: 'Local Time:',
    country: 'Country',
    currency: 'Currency',
    timezone: 'Local Timezone',
    rangeMeters: 'Check-in / Check-out Range (m)',
    ordersSection: 'WhatsApp Orders & Delivery',
    acceptsWhatsappOrders: 'WhatsApp Orders',
    readyToAcceptOrder: 'Ready to accept orders',
    busyStatus: 'Busy',
    acceptsWhatsappOrdersHint:
      'When set to Busy, WhatsApp order buttons are disabled for customers.',
    whatsappPhone: 'Restaurant WhatsApp Number',
    whatsappPhonePlaceholder: '+1 555 000 0000',
    preferredLanguage: 'Preferred Language',
    hasCompanyDelivery: 'Company-managed delivery',
    onLabel: 'ON',
    offLabel: 'OFF',
    hasCompanyDeliveryHint:
      'When ON, delivery is company-managed; when OFF, external delivery platforms are shown.',
    deliveryPlatformsTitle: 'Delivery Platforms',
    addDeliveryPlatform: 'Add delivery platform',
    removePlatform: 'Remove',
    deliveryPlatformName: 'Platform Name',
    deliveryPlatformNamePlaceholder: 'e.g. Uber Eats, Glovo',
    deliveryPlatformUrl: 'Platform URL',
    deliveryPlatformUrlPlaceholder: 'https://www.ubereats.com/...',
    editVoidSection: 'Edit / Void Items Password',
    editVoidPasswordBtn: 'Edit / Void Items Password',
    defaultPasswordNotice: 'Default password is 1234',
    currentPassword: 'Current password',
    newPassword: 'New password',
    confirmNewPassword: 'Confirm new password',
    savePasswordBtn: 'Save password',
    passwordMismatch: 'New password and confirmation do not match.',
    wrongCurrentPassword: 'Current password is incorrect.',
    newPasswordEmpty: 'Please enter a new password.',
    passwordSavedSuccess: 'Edit / Void items password updated successfully.',
    restaurantLocation: 'Restaurant location',
    locateMyRestaurant: 'Locate My Restaurant',
    dragHint: 'Drag map with finger or click Locate My Restaurant',
    defaultPinLabel: 'Restaurant',
    workingHours: 'Daily Working Hours',
    closed: 'Closed',
    saveSettings: 'Save Settings',
    savingSuccess: 'Settings and coordinates saved to database.',
    gpsUnsupported: 'Geolocation is not supported in this browser.',
    gpsLocated: 'Located your restaurant coordinates.',
    gpsDenied: 'Please allow location permission.',
    restaurantNotFound: 'Restaurant record not found.',
    invalidId: 'Invalid restaurant ID.',
    enterName: 'Please enter restaurant name.',
    invalidRange:
      'Check-in / check-out range must be an integer between 1 and 10000 meters.',
    rlsError: 'No row updated (check RLS policies on public.restaurants).',
    subscriptionLockedTitle: 'Subscription Inactive or Unpaid',
    subscriptionLockedDesc:
      'Restaurant settings are locked until the subscription is paid and active.',
    goToPayment: 'Go to Payment',
  },
  fr: {
    back: 'Retour',
    pageTitle: 'Paramètres du restaurant',
    toggleTheme: 'Changer le thème',
    zoomIn: 'Zoom avant',
    zoomOut: 'Zoom arrière',
    showPassword: 'Afficher',
    hidePassword: 'Masquer',
    loading: 'Chargement des paramètres...',
    restaurantIdentity: 'Identité du restaurant',
    restaurantName: 'Nom du restaurant',
    restaurantNamePlaceholder: 'Entrez le nom du restaurant',
    logo: 'Logo',
    removeLogo: 'Supprimer le logo',
    logoNotice:
      'Remarque : le logo doit être carré en JPG ou circulaire en PNG.',
    regionSection: 'Pays, Devise, Heure locale et Zone',
    localTime: 'Heure locale :',
    country: 'Pays',
    currency: 'Devise',
    timezone: 'Fuseau horaire',
    rangeMeters: 'Rayon check-in / check-out (m)',
    ordersSection: 'Commandes WhatsApp & Livraison',
    acceptsWhatsappOrders: 'Commandes WhatsApp',
    readyToAcceptOrder: 'Prêt à accepter les commandes',
    busyStatus: 'Occupé',
    acceptsWhatsappOrdersHint:
      'En mode Occupé, les boutons WhatsApp sont désactivés pour les clients.',
    whatsappPhone: 'Numéro WhatsApp du restaurant',
    whatsappPhonePlaceholder: '+33 6 00 00 00 00',
    preferredLanguage: 'Langue préférée',
    hasCompanyDelivery: 'Livraison gérée par l’établissement',
    onLabel: 'ACTIVÉ',
    offLabel: 'DÉSACTIVÉ',
    hasCompanyDeliveryHint:
      'Activé : livraison interne ; Désactivé : plateformes de livraison externes affichées.',
    deliveryPlatformsTitle: 'Plateformes de livraison',
    addDeliveryPlatform: 'Ajouter une plateforme',
    removePlatform: 'Supprimer',
    deliveryPlatformName: 'Nom de la plateforme',
    deliveryPlatformNamePlaceholder: 'Ex. Uber Eats, Glovo',
    deliveryPlatformUrl: 'Lien de la plateforme',
    deliveryPlatformUrlPlaceholder: 'https://www.ubereats.com/...',
    editVoidSection: 'Mot de passe modification / annulation d’articles',
    editVoidPasswordBtn: 'Edit / Void Items Password',
    defaultPasswordNotice: 'Le mot de passe par défaut est 1234',
    currentPassword: 'Mot de passe actuel',
    newPassword: 'Nouveau mot de passe',
    confirmNewPassword: 'Confirmer le nouveau mot de passe',
    savePasswordBtn: 'Enregistrer le mot de passe',
    passwordMismatch:
      'La confirmation ne correspond pas au nouveau mot de passe.',
    wrongCurrentPassword: 'Le mot de passe actuel est incorrect.',
    newPasswordEmpty: 'Veuillez saisir un nouveau mot de passe.',
    passwordSavedSuccess:
      'Mot de passe de modification / annulation mis à jour.',
    restaurantLocation: 'Localisation du restaurant',
    locateMyRestaurant: 'Localiser mon restaurant',
    dragHint:
      'Faites glisser la carte ou cliquez sur Localiser mon restaurant',
    defaultPinLabel: 'Restaurant',
    workingHours: 'Horaires d’ouverture',
    closed: 'Fermé',
    saveSettings: 'Enregistrer les paramètres',
    savingSuccess: 'Paramètres et coordonnées enregistrés dans la base.',
    gpsUnsupported:
      'La géolocalisation n’est pas prise en charge par ce navigateur.',
    gpsLocated: 'Position du restaurant localisée avec succès.',
    gpsDenied: 'Veuillez autoriser l’accès à la localisation.',
    restaurantNotFound: 'Restaurant introuvable dans la base de données.',
    invalidId: 'Identifiant du restaurant invalide.',
    enterName: 'Veuillez saisir le nom du restaurant.',
    invalidRange: 'Le rayon doit être un entier entre 1 et 10000 mètres.',
    rlsError:
      'Aucune ligne mise à jour (vérifiez les politiques RLS sur restaurants).',
    subscriptionLockedTitle: 'Abonnement inactif ou impayé',
    subscriptionLockedDesc:
      'Les paramètres sont verrouillés tant que l’abonnement n’est pas réglé.',
    goToPayment: 'Aller au paiement',
  },
  es: {
    back: 'Volver',
    pageTitle: 'Ajustes del restaurante',
    toggleTheme: 'Cambiar tema',
    zoomIn: 'Acercar',
    zoomOut: 'Alejar',
    showPassword: 'Mostrar',
    hidePassword: 'Ocultar',
    loading: 'Cargando ajustes...',
    restaurantIdentity: 'Identidad del restaurante',
    restaurantName: 'Nombre del restaurante',
    restaurantNamePlaceholder: 'Introduce el nombre del restaurante',
    logo: 'Logo',
    removeLogo: 'Quitar logo',
    logoNotice:
      'Aviso: el logo debe ser cuadrado en JPG o circular en PNG.',
    regionSection: 'País, Moneda, Hora local y Rango',
    localTime: 'Hora local:',
    country: 'País',
    currency: 'Moneda',
    timezone: 'Zona horaria',
    rangeMeters: 'Rango de check-in / check-out (m)',
    ordersSection: 'Pedidos WhatsApp y Delivery',
    acceptsWhatsappOrders: 'Pedidos WhatsApp',
    readyToAcceptOrder: 'Listo para recibir pedidos',
    busyStatus: 'Ocupado',
    acceptsWhatsappOrdersHint:
      'En Ocupado, los botones de WhatsApp quedan desactivados para los clientes.',
    whatsappPhone: 'Teléfono WhatsApp del local',
    whatsappPhonePlaceholder: '+34 600 000 000',
    preferredLanguage: 'Idioma preferido',
    hasCompanyDelivery: 'Reparto gestionado por el local',
    onLabel: 'ACTIVO',
    offLabel: 'INACTIVO',
    hasCompanyDeliveryHint:
      'Activo: reparto propio; Inactivo: se muestran plataformas externas.',
    deliveryPlatformsTitle: 'Plataformas de delivery',
    addDeliveryPlatform: 'Añadir plataforma',
    removePlatform: 'Eliminar',
    deliveryPlatformName: 'Nombre de plataforma',
    deliveryPlatformNamePlaceholder: 'Ej. Uber Eats, Glovo',
    deliveryPlatformUrl: 'Enlace de plataforma',
    deliveryPlatformUrlPlaceholder: 'https://www.ubereats.com/...',
    editVoidSection: 'Contraseña para editar / anular artículos',
    editVoidPasswordBtn: 'Edit / Void Items Password',
    defaultPasswordNotice: 'La contraseña predeterminada es 1234',
    currentPassword: 'Contraseña actual',
    newPassword: 'Nueva contraseña',
    confirmNewPassword: 'Confirmar nueva contraseña',
    savePasswordBtn: 'Guardar contraseña',
    passwordMismatch: 'La nueva contraseña y su confirmación no coinciden.',
    wrongCurrentPassword: 'La contraseña actual es incorrecta.',
    newPasswordEmpty: 'Ingresa una nueva contraseña.',
    passwordSavedSuccess:
      'Contraseña para editar / anular ítems actualizada.',
    restaurantLocation: 'Ubicación del restaurante',
    locateMyRestaurant: 'Ubicar mi restaurante',
    dragHint: 'Arrastra el mapa o pulsa Ubicar mi restaurante',
    defaultPinLabel: 'Restaurante',
    workingHours: 'Horario diario',
    closed: 'Cerrado',
    saveSettings: 'Guardar ajustes',
    savingSuccess: 'Ajustes y coordenadas guardados en la base de datos.',
    gpsUnsupported: 'El navegador no admite geolocalización.',
    gpsLocated: 'Ubicación del restaurante detectada.',
    gpsDenied: 'Permite el acceso a la ubicación.',
    restaurantNotFound: 'No se encontró el restaurante en la base de datos.',
    invalidId: 'ID de restaurante no válido.',
    enterName: 'Introduce el nombre del restaurante.',
    invalidRange: 'El rango debe ser un entero entre 1 y 10000 metros.',
    rlsError:
      'No se actualizó ninguna fila (revisa las políticas RLS en restaurants).',
    subscriptionLockedTitle: 'Suscripción inactiva o pendiente',
    subscriptionLockedDesc:
      'Los ajustes están bloqueados hasta que se pague la suscripción.',
    goToPayment: 'Ir a pago',
  },
  ru: {
    back: 'Назад',
    pageTitle: 'Настройки ресторана',
    toggleTheme: 'Переключить тему',
    zoomIn: 'Приблизить',
    zoomOut: 'Отдалить',
    showPassword: 'Показать',
    hidePassword: 'Скрыть',
    loading: 'Загрузка настроек...',
    restaurantIdentity: 'Данные ресторана',
    restaurantName: 'Название ресторана',
    restaurantNamePlaceholder: 'Введите название ресторана',
    logo: 'Логотип',
    removeLogo: 'Удалить логотип',
    logoNotice:
      'Примечание: логотип должен быть квадратным в JPG или круглым в PNG.',
    regionSection: 'Страна, Валюта, Время и Радиус',
    localTime: 'Местное время:',
    country: 'Страна',
    currency: 'Валюта',
    timezone: 'Часовой пояс',
    rangeMeters: 'Радиус отметки (м)',
    ordersSection: 'Заказы WhatsApp и доставка',
    acceptsWhatsappOrders: 'Заказы WhatsApp',
    readyToAcceptOrder: 'Готов принимать заказы',
    busyStatus: 'Занято',
    acceptsWhatsappOrdersHint:
      'В режиме «Занято» кнопки заказа через WhatsApp для гостей отключены.',
    whatsappPhone: 'WhatsApp ресторана',
    whatsappPhonePlaceholder: '+7 900 000 00 00',
    preferredLanguage: 'Предпочитаемый язык',
    hasCompanyDelivery: 'Собственная доставка',
    onLabel: 'ВКЛ',
    offLabel: 'ВЫКЛ',
    hasCompanyDeliveryHint:
      'При ВКЛ используется собственная доставка; при ВЫКЛ — внешние сервисы.',
    deliveryPlatformsTitle: 'Сервисы доставки',
    addDeliveryPlatform: 'Добавить сервис',
    removePlatform: 'Удалить',
    deliveryPlatformName: 'Название сервиса',
    deliveryPlatformNamePlaceholder: 'Напр. Uber Eats, Glovo',
    deliveryPlatformUrl: 'Ссылка на сервис',
    deliveryPlatformUrlPlaceholder: 'https://www.ubereats.com/...',
    editVoidSection: 'Пароль редактирования / отмены позиций',
    editVoidPasswordBtn: 'Edit / Void Items Password',
    defaultPasswordNotice: 'Пароль по умолчанию — 1234',
    currentPassword: 'Текущий пароль',
    newPassword: 'Новый пароль',
    confirmNewPassword: 'Подтвердите новый пароль',
    savePasswordBtn: 'Сохранить пароль',
    passwordMismatch: 'Новый пароль и подтверждение не совпадают.',
    wrongCurrentPassword: 'Неверный текущий пароль.',
    newPasswordEmpty: 'Введите новый пароль.',
    passwordSavedSuccess:
      'Пароль редактирования / отмены позиций обновлён.',
    restaurantLocation: 'Местоположение ресторана',
    locateMyRestaurant: 'Определить местоположение',
    dragHint: 'Перетащите карту или нажмите «Определить местоположение»',
    defaultPinLabel: 'Ресторан',
    workingHours: 'Часы работы',
    closed: 'Закрыто',
    saveSettings: 'Сохранить настройки',
    savingSuccess: 'Настройки и координаты сохранены в базе данных.',
    gpsUnsupported: 'Геолокация не поддерживается браузером.',
    gpsLocated: 'Координаты ресторана определены.',
    gpsDenied: 'Разрешите доступ к геолокации.',
    restaurantNotFound: 'Ресторан не найден в базе данных.',
    invalidId: 'Некорректный ID ресторана.',
    enterName: 'Введите название ресторана.',
    invalidRange: 'Радиус должен быть целым числом от 1 до 10000 м.',
    rlsError: 'Строка не обновлена (проверьте RLS-политики restaurants).',
    subscriptionLockedTitle: 'Подписка не оплачена или приостановлена',
    subscriptionLockedDesc:
      'Настройки заблокированы до оплаты и активации подписки.',
    goToPayment: 'Перейти к оплате',
  },
  ar: {
    back: 'رجوع',
    pageTitle: 'إعدادات المطعم',
    toggleTheme: 'تبديل المظهر',
    zoomIn: 'تكبير',
    zoomOut: 'تصغير',
    showPassword: 'إظهار',
    hidePassword: 'إخفاء',
    loading: 'جاري تحميل الإعدادات...',
    restaurantIdentity: 'هوية المطعم',
    restaurantName: 'اسم المطعم',
    restaurantNamePlaceholder: 'أدخل اسم المطعم',
    logo: 'اللوغو',
    removeLogo: 'إزالة اللوغو',
    logoNotice:
      'تنبيه: يجب أن يكون اللوغو مربعاً بصيغة JPG أو دائرياً بصيغة PNG.',
    regionSection: 'المنطقة والعملة والوقت المحلي ونطاق الحضور',
    localTime: 'الوقت المحلي:',
    country: 'البلد',
    currency: 'العملة',
    timezone: 'الوقت المحلي',
    rangeMeters: 'نطاق الدخول والخروج (م)',
    ordersSection: 'طلبات الواتساب والتوصيل',
    acceptsWhatsappOrders: 'طلبات الواتساب',
    readyToAcceptOrder: 'جاهز لاستقبال الطلبات',
    busyStatus: 'مشغول',
    acceptsWhatsappOrdersHint:
      'عند التحويل إلى مشغول يتم تعطيل أزرار طلب الواتساب للزبناء.',
    whatsappPhone: 'رقم واتساب المطعم',
    whatsappPhonePlaceholder: '+212 6XX XX XX XX',
    preferredLanguage: 'لغة المطعم المفضلة',
    hasCompanyDelivery: 'توصيل بإدارة المطعم',
    onLabel: 'مفعّل',
    offLabel: 'متوقف',
    hasCompanyDeliveryHint:
      'عند التفعيل يكون التوصيل عبر المطعم؛ وعند الإيقاف تظهر منصات التوصيل الخارجية.',
    deliveryPlatformsTitle: 'منصات التوصيل الخارجية',
    addDeliveryPlatform: 'إضافة منصة توصيل',
    removePlatform: 'حذف',
    deliveryPlatformName: 'اسم المنصة',
    deliveryPlatformNamePlaceholder: 'مثال: Uber Eats, Glovo',
    deliveryPlatformUrl: 'رابط المنصة',
    deliveryPlatformUrlPlaceholder: 'https://www.ubereats.com/...',
    editVoidSection: 'كلمة سر تعديل وإلغاء العناصر',
    editVoidPasswordBtn: 'Edit / Void Items Password',
    defaultPasswordNotice: 'كلمة السر الافتراضية هي 1234',
    currentPassword: 'كلمة السر الحالية',
    newPassword: 'كلمة السر الجديدة',
    confirmNewPassword: 'إعادة كلمة السر الجديدة',
    savePasswordBtn: 'حفظ كلمة السر',
    passwordMismatch: 'كلمة السر الجديدة وإعادة كتابتها غير متطابقين.',
    wrongCurrentPassword: 'كلمة السر الحالية غير صحيحة.',
    newPasswordEmpty: 'يرجى إدخال كلمة سر جديدة.',
    passwordSavedSuccess: 'تم تحديث كلمة سر تعديل وإلغاء العناصر بنجاح.',
    restaurantLocation: 'موقع المطعم على الخريطة',
    locateMyRestaurant: 'تحديد موقع المطعم',
    dragHint: 'اسحب الخريطة أو اضغط تحديد موقع المطعم',
    defaultPinLabel: 'موقع المطعم',
    workingHours: 'أوقات العمل اليومية',
    closed: 'مغلق',
    saveSettings: 'حفظ الإعدادات',
    savingSuccess: 'تم حفظ الإعدادات والإحداثيات في قاعدة البيانات بنجاح.',
    gpsUnsupported: 'المتصفح لا يدعم تحديد الموقع GPS.',
    gpsLocated: 'تم تحديد موقع المطعم بنجاح.',
    gpsDenied: 'يرجى السماح بالوصول إلى الموقع.',
    restaurantNotFound: 'تعذر العثور على المطعم في قاعدة البيانات.',
    invalidId: 'معرف المطعم غير صالح.',
    enterName: 'يرجى إدخال اسم المطعم.',
    invalidRange:
      'نطاق الدخول والخروج يجب أن يكون عدداً صحيحاً بين 1 و 10000 متر.',
    rlsError:
      'لم يتم حفظ التعديلات (تحقق من صلاحيات RLS على جدول restaurants).',
    subscriptionLockedTitle: 'الاشتراك غير مؤدى أو متوقف',
    subscriptionLockedDesc:
      'تم قفل إعدادات المطعم لأن الاشتراك غير مخلص أو غير نشط. يرجى إتمام الدفع للمتابعة.',
    goToPayment: 'الانتقال إلى الدفع',
  },
  pe: {
    back: 'Volver',
    pageTitle: 'Configuración del restaurante',
    toggleTheme: 'Cambiar tema',
    zoomIn: 'Acercar',
    zoomOut: 'Alejar',
    showPassword: 'Mostrar',
    hidePassword: 'Ocultar',
    loading: 'Cargando configuración...',
    restaurantIdentity: 'Identidad del restaurante',
    restaurantName: 'Nombre del restaurante',
    restaurantNamePlaceholder: 'Escribe el nombre del restaurante',
    logo: 'Logo',
    removeLogo: 'Quitar logo',
    logoNotice:
      'Nota: el logo debe ser cuadrado en JPG o circular en PNG.',
    regionSection: 'País, Moneda, Hora local y Rango',
    localTime: 'Hora local:',
    country: 'País',
    currency: 'Moneda',
    timezone: 'Zona horaria',
    rangeMeters: 'Rango check-in / check-out (m)',
    ordersSection: 'Pedidos WhatsApp y Delivery',
    acceptsWhatsappOrders: 'Pedidos WhatsApp',
    readyToAcceptOrder: 'Listo para recibir pedidos',
    busyStatus: 'Ocupado',
    acceptsWhatsappOrdersHint:
      'En Ocupado, los botones de WhatsApp se desactivan para los clientes.',
    whatsappPhone: 'WhatsApp del local',
    whatsappPhonePlaceholder: '+51 900 000 000',
    preferredLanguage: 'Idioma preferido',
    hasCompanyDelivery: 'Reparto gestionado por el local',
    onLabel: 'ACTIVO',
    offLabel: 'INACTIVO',
    hasCompanyDeliveryHint:
      'Activo: reparto propio; Inactivo: se muestran plataformas externas como Rappi o Uber Eats.',
    deliveryPlatformsTitle: 'Plataformas de delivery',
    addDeliveryPlatform: 'Agregar plataforma',
    removePlatform: 'Quitar',
    deliveryPlatformName: 'Nombre de plataforma',
    deliveryPlatformNamePlaceholder: 'Ej. Uber Eats, Glovo, Rappi',
    deliveryPlatformUrl: 'Enlace de plataforma',
    deliveryPlatformUrlPlaceholder: 'https://www.ubereats.com/...',
    editVoidSection: 'Contraseña para editar / anular ítems',
    editVoidPasswordBtn: 'Edit / Void Items Password',
    defaultPasswordNotice: 'La contraseña predeterminada es 1234',
    currentPassword: 'Contraseña actual',
    newPassword: 'Nueva contraseña',
    confirmNewPassword: 'Confirmar nueva contraseña',
    savePasswordBtn: 'Guardar contraseña',
    passwordMismatch: 'La nueva contraseña y su confirmación no coinciden.',
    wrongCurrentPassword: 'La contraseña actual es incorrecta.',
    newPasswordEmpty: 'Ingresa una nueva contraseña.',
    passwordSavedSuccess:
      'Contraseña para editar / anular ítems actualizada.',
    restaurantLocation: 'Ubicación del restaurante',
    locateMyRestaurant: 'Ubicar mi restaurante',
    dragHint: 'Mueve el mapa o toca Ubicar mi restaurante',
    defaultPinLabel: 'Restaurante',
    workingHours: 'Horario de atención',
    closed: 'Cerrado',
    saveSettings: 'Guardar configuración',
    savingSuccess:
      'Configuración y coordenadas guardadas correctamente.',
    gpsUnsupported: 'Tu navegador no soporta ubicación GPS.',
    gpsLocated: 'Ubicación del restaurante obtenida.',
    gpsDenied: 'Activa el permiso de ubicación.',
    restaurantNotFound: 'No se encontró el restaurante.',
    invalidId: 'ID de restaurante inválido.',
    enterName: 'Ingresa el nombre del restaurante.',
    invalidRange: 'El rango debe ser entre 1 y 10000 metros.',
    rlsError:
      'No se guardaron cambios (revisa las políticas RLS en restaurants).',
    subscriptionLockedTitle: 'Suscripción inactiva o pendiente',
    subscriptionLockedDesc:
      'La configuración está bloqueada hasta que se pague la suscripción.',
    goToPayment: 'Ir a pago',
  },
};

const DAY_LABELS: Record<WeekDayKey, Record<LangCode, string>> = {
  monday: {
    en: 'Monday',
    fr: 'Lundi',
    es: 'Lunes',
    ru: 'Понедельник',
    ar: 'الإثنين',
    pe: 'Lunes',
  },
  tuesday: {
    en: 'Tuesday',
    fr: 'Mardi',
    es: 'Martes',
    ru: 'Вторник',
    ar: 'الثلاثاء',
    pe: 'Martes',
  },
  wednesday: {
    en: 'Wednesday',
    fr: 'Mercredi',
    es: 'Miércoles',
    ru: 'Среда',
    ar: 'الأربعاء',
    pe: 'Miércoles',
  },
  thursday: {
    en: 'Thursday',
    fr: 'Jeudi',
    es: 'Jueves',
    ru: 'Четверг',
    ar: 'الخميس',
    pe: 'Jueves',
  },
  friday: {
    en: 'Friday',
    fr: 'Vendredi',
    es: 'Viernes',
    ru: 'Пятница',
    ar: 'الجمعة',
    pe: 'Viernes',
  },
  saturday: {
    en: 'Saturday',
    fr: 'Samedi',
    es: 'Sábado',
    ru: 'Суббота',
    ar: 'السبت',
    pe: 'Sábado',
  },
  sunday: {
    en: 'Sunday',
    fr: 'Dimanche',
    es: 'Domingo',
    ru: 'Воскресенье',
    ar: 'الأحد',
    pe: 'Domingo',
  },
};

const COUNTRIES: {
  code: string;
  names: Record<LangCode, string>;
  defaultCurrency: string;
  defaultTimezone: string;
}[] = [
  {
    code: 'US',
    names: {
      en: 'United States',
      fr: 'États-Unis',
      es: 'Estados Unidos',
      ru: 'США',
      ar: 'الولايات المتحدة',
      pe: 'Estados Unidos',
    },
    defaultCurrency: 'USD',
    defaultTimezone: 'America/New_York',
  },
  {
    code: 'GB',
    names: {
      en: 'United Kingdom',
      fr: 'Royaume-Uni',
      es: 'Reino Unido',
      ru: 'Великобритания',
      ar: 'المملكة المتحدة',
      pe: 'Reino Unido',
    },
    defaultCurrency: 'GBP',
    defaultTimezone: 'Europe/London',
  },
  {
    code: 'FR',
    names: {
      en: 'France',
      fr: 'France',
      es: 'Francia',
      ru: 'Франция',
      ar: 'فرنسا',
      pe: 'Francia',
    },
    defaultCurrency: 'EUR',
    defaultTimezone: 'Europe/Paris',
  },
  {
    code: 'ES',
    names: {
      en: 'Spain',
      fr: 'Espagne',
      es: 'España',
      ru: 'Испания',
      ar: 'إسبانيا',
      pe: 'España',
    },
    defaultCurrency: 'EUR',
    defaultTimezone: 'Europe/Madrid',
  },
  {
    code: 'RU',
    names: {
      en: 'Russia',
      fr: 'Russie',
      es: 'Rusia',
      ru: 'Россия',
      ar: 'روسيا',
      pe: 'Rusia',
    },
    defaultCurrency: 'RUB',
    defaultTimezone: 'Europe/Moscow',
  },
  {
    code: 'PE',
    names: {
      en: 'Peru',
      fr: 'Pérou',
      es: 'Perú',
      ru: 'Перу',
      ar: 'البيرو',
      pe: 'Perú',
    },
    defaultCurrency: 'PEN',
    defaultTimezone: 'America/Lima',
  },
  {
    code: 'MA',
    names: {
      en: 'Morocco',
      fr: 'Maroc',
      es: 'Marruecos',
      ru: 'Марокко',
      ar: 'المغرب',
      pe: 'Marruecos',
    },
    defaultCurrency: 'MAD',
    defaultTimezone: 'Africa/Casablanca',
  },
  {
    code: 'SA',
    names: {
      en: 'Saudi Arabia',
      fr: 'Arabie saoudite',
      es: 'Arabia Saudita',
      ru: 'Саудовская Аравия',
      ar: 'السعودية',
      pe: 'Arabia Saudita',
    },
    defaultCurrency: 'SAR',
    defaultTimezone: 'Asia/Riyadh',
  },
  {
    code: 'AE',
    names: {
      en: 'UAE',
      fr: 'Émirats arabes unis',
      es: 'EAU',
      ru: 'ОАЭ',
      ar: 'الإمارات',
      pe: 'EAU',
    },
    defaultCurrency: 'AED',
    defaultTimezone: 'Asia/Dubai',
  },
  {
    code: 'EG',
    names: {
      en: 'Egypt',
      fr: 'Égypte',
      es: 'Egipto',
      ru: 'Египет',
      ar: 'مصر',
      pe: 'Egipto',
    },
    defaultCurrency: 'EGP',
    defaultTimezone: 'Africa/Cairo',
  },
  {
    code: 'QA',
    names: {
      en: 'Qatar',
      fr: 'Qatar',
      es: 'Catar',
      ru: 'Катар',
      ar: 'قطر',
      pe: 'Catar',
    },
    defaultCurrency: 'QAR',
    defaultTimezone: 'Asia/Qatar',
  },
  {
    code: 'KW',
    names: {
      en: 'Kuwait',
      fr: 'Koweït',
      es: 'Kuwait',
      ru: 'Кувейт',
      ar: 'الكويت',
      pe: 'Kuwait',
    },
    defaultCurrency: 'KWD',
    defaultTimezone: 'Asia/Kuwait',
  },
  {
    code: 'JO',
    names: {
      en: 'Jordan',
      fr: 'Jordanie',
      es: 'Jordania',
      ru: 'Иордания',
      ar: 'الأردن',
      pe: 'Jordania',
    },
    defaultCurrency: 'JOD',
    defaultTimezone: 'Asia/Amman',
  },
];

const CURRENCIES: { code: string; label: string }[] = [
  { code: 'USD', label: 'USD' },
  { code: 'EUR', label: 'EUR' },
  { code: 'GBP', label: 'GBP' },
  { code: 'RUB', label: 'RUB' },
  { code: 'PEN', label: 'PEN' },
  { code: 'MAD', label: 'MAD' },
  { code: 'SAR', label: 'SAR' },
  { code: 'AED', label: 'AED' },
  { code: 'QAR', label: 'QAR' },
  { code: 'KWD', label: 'KWD' },
  { code: 'EGP', label: 'EGP' },
  { code: 'JOD', label: 'JOD' },
];

const TIMEZONES: { value: string; label: string }[] = [
  { value: 'America/New_York', label: 'America/New_York (EST)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'Europe/Paris', label: 'Europe/Paris (CET)' },
  { value: 'Europe/Madrid', label: 'Europe/Madrid (CET)' },
  { value: 'Europe/Moscow', label: 'Europe/Moscow (MSK)' },
  { value: 'America/Lima', label: 'America/Lima (PET -5)' },
  { value: 'Africa/Casablanca', label: 'Africa/Casablanca (GMT+1)' },
  { value: 'Asia/Riyadh', label: 'Asia/Riyadh (GMT+3)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GMT+4)' },
  { value: 'Africa/Cairo', label: 'Africa/Cairo (GMT+2)' },
  { value: 'Asia/Qatar', label: 'Asia/Qatar (GMT+3)' },
  { value: 'Asia/Kuwait', label: 'Asia/Kuwait (GMT+3)' },
  { value: 'Asia/Amman', label: 'Asia/Amman (GMT+3)' },
  { value: 'UTC', label: 'UTC (GMT+0)' },
];

function createPlatformId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `plat_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function parseDeliveryPlatforms(
  rawName: string | null | undefined,
  rawUrl: string | null | undefined
): DeliveryPlatformItem[] {
  const nameStr = (rawName ?? '').trim();
  const urlStr = (rawUrl ?? '').trim();

  if (nameStr.startsWith('[')) {
    try {
      const parsed = JSON.parse(nameStr);
      if (Array.isArray(parsed)) {
        const list = parsed
          .map((entry, i) => ({
            id:
              entry && typeof entry.id === 'string' && entry.id
                ? entry.id
                : `plat_${i}`,
            name: entry && typeof entry.name === 'string' ? entry.name : '',
            url: entry && typeof entry.url === 'string' ? entry.url : '',
          }))
          .filter((p) => p.name || p.url);
        if (list.length > 0) return list;
      }
    } catch {
      // fallback to plain string
    }
  }

  if (nameStr || urlStr) {
    return [{ id: 'plat_0', name: nameStr, url: urlStr }];
  }

  return [];
}

function parseRestaurantPreferredLang(raw?: string | null): LangCode | null {
  if (!raw) return null;
  const normalized = raw.toLowerCase().trim();
  if (normalized === 'pe' || normalized === 'es-pe') return 'pe';
  const base = normalized.slice(0, 2);
  if (
    base === 'en' ||
    base === 'fr' ||
    base === 'es' ||
    base === 'ru' ||
    base === 'ar'
  ) {
    return base;
  }
  return null;
}

function isSubscriptionBlocked(
  row:
    | {
        is_active?: boolean | null;
        subscription_status?: string | null;
        subscription_expires_at?: string | null;
        grace_period_started_at?: string | null;
      }
    | null
    | undefined
): boolean {
  if (!row) return false;
  if (row.is_active === false) return true;
  if (row.subscription_status === 'suspended') return true;
  if (row.subscription_status === 'unpaid') {
    const msPerDay = 24 * 60 * 60 * 1000;
    if (row.subscription_expires_at) {
      const exp = Date.parse(row.subscription_expires_at);
      if (!Number.isNaN(exp) && exp <= Date.now()) return true;
    } else if (row.grace_period_started_at) {
      const start = Date.parse(row.grace_period_started_at);
      if (
        !Number.isNaN(start) &&
        start + GRACE_PERIOD_DAYS * msPerDay <= Date.now()
      ) {
        return true;
      }
    } else {
      return true;
    }
  }
  return false;
}

function normalizeWorkingHours(raw: unknown): WorkingHoursMap {
  const base: WorkingHoursMap = {
    monday: { ...DEFAULT_WORKING_HOURS.monday },
    tuesday: { ...DEFAULT_WORKING_HOURS.tuesday },
    wednesday: { ...DEFAULT_WORKING_HOURS.wednesday },
    thursday: { ...DEFAULT_WORKING_HOURS.thursday },
    friday: { ...DEFAULT_WORKING_HOURS.friday },
    saturday: { ...DEFAULT_WORKING_HOURS.saturday },
    sunday: { ...DEFAULT_WORKING_HOURS.sunday },
  };
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, Record<string, unknown>>;
  ORDERED_DAYS.forEach((key) => {
    const entry = obj[key];
    if (entry && typeof entry === 'object') {
      base[key] = {
        open:
          typeof entry.open === 'string' && entry.open
            ? entry.open.slice(0, 5)
            : base[key].open,
        close:
          typeof entry.close === 'string' && entry.close
            ? entry.close.slice(0, 5)
            : base[key].close,
        is_open:
          typeof entry.is_open === 'boolean'
            ? entry.is_open
            : base[key].is_open,
      };
    }
  });
  return base;
}

function formatLocalTimeInZone(timeZone: string): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date());
  } catch {
    return '--:--:--';
  }
}

function buildMapsCoordsLink(c: ParsedCoords): string {
  return `https://www.google.com/maps?q=${c.lat.toFixed(6)},${c.lng.toFixed(6)}`;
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

function latLngToTile(lat: number, lng: number, zoom: number) {
  const n = Math.pow(2, zoom);
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const x = ((lng + 180) / 360) * n;
  const latRad = (clampedLat * Math.PI) / 180;
  const y =
    ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) *
    n;
  return { x, y };
}

function tileToLatLng(x: number, y: number, zoom: number): ParsedCoords {
  const n = Math.pow(2, zoom);
  const lng = (x / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  const lat = (latRad * 180) / Math.PI;
  return {
    lat: Number(lat.toFixed(6)),
    lng: Number(lng.toFixed(6)),
  };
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

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition';

function SlideToggle({
  checked,
  onChange,
  ariaLabel,
  activeColorClass = 'bg-emerald-500',
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
  activeColorClass?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full p-0.5 transition-colors duration-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-indigo-500/40 ${
        checked ? activeColorClass : 'bg-rose-500/85'
      }`}
    >
      <span
        className={`inline-block h-6 w-6 rounded-full bg-white shadow-md transition-transform duration-200 ${
          checked ? 'translate-x-6 rtl:-translate-x-6' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export default function RestaurantSettingsPage() {
  const params = useParams<{ id?: string; ID?: string }>();
  const pathname = usePathname();
  const router = useRouter();

  const routeParamId = useMemo(() => {
    const paramId = params?.id ?? params?.ID;
    if (typeof paramId === 'string' && paramId.trim()) {
      return decodeURIComponent(paramId.trim());
    }
    const match = pathname?.match(/\/admin\/([^/]+)\/settings/);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, params?.ID, pathname]);

  const [restaurantUuid, setRestaurantUuid] = useState<string>('');
  const activeRestaurantId = restaurantUuid || routeParamId;

  const paymentHref = useMemo(
    () =>
      activeRestaurantId
        ? `/admin/${encodeURIComponent(activeRestaurantId)}/payment`
        : '/admin',
    [activeRestaurantId]
  );

  const [mounted, setMounted] = useState(false);
  const [lang, setLang] = useState<LangCode>('en');
  const langInitializedFromDbRef = useRef(false);
  const [subscriptionLocked, setSubscriptionLocked] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const t = UI_TEXT[lang];
  const isRtl = lang === 'ar';

  const [name, setName] = useState('');
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [initialLogoUrl, setInitialLogoUrl] = useState<string | null>(null);
  const [coords, setCoords] = useState<ParsedCoords | null>(null);
  const [mapZoom, setMapZoom] = useState<number>(16);
  const [locatingGps, setLocatingGps] = useState<boolean>(false);

  const dragRef = useRef<{
    dragging: boolean;
    startX: number;
    startY: number;
    startCenter: ParsedCoords;
  }>({
    dragging: false,
    startX: 0,
    startY: 0,
    startCenter: DEFAULT_COORDS,
  });

  const [countryCode, setCountryCode] = useState('US');
  const [currencyCode, setCurrencyCode] = useState('USD');
  const [timezone, setTimezone] = useState('America/New_York');
  const [liveLocalClock, setLiveLocalClock] = useState<string>('');
  const [checkinRangeMeters, setCheckinRangeMeters] = useState<string>('150');
  const [workingHours, setWorkingHours] = useState<WorkingHoursMap>(
    normalizeWorkingHours(DEFAULT_WORKING_HOURS)
  );

  const [acceptsWhatsappOrders, setAcceptsWhatsappOrders] = useState(true);
  const [whatsappPhone, setWhatsappPhone] = useState('');
  const [hasCompanyDelivery, setHasCompanyDelivery] = useState(true);
  const [deliveryPlatforms, setDeliveryPlatforms] = useState<
    DeliveryPlatformItem[]
  >([]);

  const [editVoidPassword, setEditVoidPassword] = useState(
    DEFAULT_EDIT_VOID_PASSWORD
  );
  const [passwordEditorOpen, setPasswordEditorOpen] = useState(false);
  const [currentPasswordInput, setCurrentPasswordInput] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [confirmPasswordInput, setConfirmPasswordInput] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordFeedback, setPasswordFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeMapCenter: ParsedCoords = coords ?? DEFAULT_COORDS;

  const handleSubscriptionState = useCallback((state: SubscriptionState) => {
    const gateLang = parseRestaurantPreferredLang(state.language);
    if (gateLang && !langInitializedFromDbRef.current) {
      setLang(gateLang);
    }
    if (state.restaurantName) {
      setName((prev) => prev || state.restaurantName);
    }
    if (
      state.isLocked ||
      state.status === 'suspended' ||
      state.status === 'unpaid'
    ) {
      setSubscriptionLocked(true);
    }
  }, []);

  useEffect(() => {
    langInitializedFromDbRef.current = false;
  }, [routeParamId]);

  useEffect(() => {
    setMounted(true);
    try {
      const savedTheme =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      setTheme(savedTheme);
      document.documentElement.classList.toggle('dark', savedTheme === 'dark');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.lang = toDbLanguage(lang);
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  }, [mounted, lang, isRtl]);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  }, []);

  const handleSelectLang = useCallback(
    async (nextLang: LangCode) => {
      if (subscriptionLocked) return;
      const prevLang = lang;
      langInitializedFromDbRef.current = true;
      setLang(nextLang);

      const targetId =
        restaurantUuid || (UUID_RE.test(routeParamId) ? routeParamId : '');
      const supabase = getSupabaseClient();
      if (!targetId || !supabase) return;

      const dbLang = toDbLanguage(nextLang);
      const { error } = await supabase
        .from('restaurants')
        .update({
          preferred_language: dbLang,
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetId);

      if (error) {
        console.warn('Failed to persist preferred_language:', error.message);
        setLang(prevLang);
        notify('error', error.message || t.rlsError);
      }
    },
    [subscriptionLocked, lang, restaurantUuid, routeParamId, notify, t.rlsError]
  );

  useEffect(() => {
    const updateClock = () => setLiveLocalClock(formatLocalTimeInZone(timezone));
    updateClock();
    const id = window.setInterval(updateClock, 1000);
    return () => window.clearInterval(id);
  }, [timezone]);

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

  const deleteStorageLogoIfExists = useCallback(
    async (url: string | null | undefined) => {
      const storagePath = extractStoragePath(url, STORAGE_BUCKET);
      if (!storagePath) return;
      const supabase = getSupabaseClient();
      if (!supabase) return;
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove([storagePath]);
      if (error) {
        console.warn('Failed to remove old logo from bucket:', error.message);
      }
    },
    []
  );

  const applyNewCoords = useCallback((nextCoords: ParsedCoords) => {
    setCoords({
      lat: Number(nextCoords.lat.toFixed(6)),
      lng: Number(nextCoords.lng.toFixed(6)),
    });
  }, []);

  const handleLocateMyRestaurant = useCallback(() => {
    if (subscriptionLocked) return;
    if (typeof window === 'undefined' || !navigator.geolocation) {
      notify('error', t.gpsUnsupported);
      return;
    }

    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocatingGps(false);
        applyNewCoords({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
        setMapZoom(17);
        notify('success', t.gpsLocated);
      },
      (err) => {
        setLocatingGps(false);
        notify('error', err.message || t.gpsDenied);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }, [subscriptionLocked, t, notify, applyNewCoords]);

  const handleMapPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (subscriptionLocked) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      dragging: true,
      startX: e.clientX,
      startY: e.clientY,
      startCenter: activeMapCenter,
    };
  };

  const handleMapPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.dragging || subscriptionLocked) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    const tileSize = 256;
    const startTile = latLngToTile(
      dragRef.current.startCenter.lat,
      dragRef.current.startCenter.lng,
      mapZoom
    );
    const nextTileX = startTile.x - dx / tileSize;
    const nextTileY = startTile.y - dy / tileSize;
    const nextLatLng = tileToLatLng(nextTileX, nextTileY, mapZoom);
    applyNewCoords(nextLatLng);
  };

  const handleMapPointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (dragRef.current.dragging) {
      dragRef.current.dragging = false;
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const loadSettings = useCallback(async () => {
    if (!routeParamId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase is not configured.');
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      let query = supabase
        .from('restaurants')
        .select(
          'id, owner_id, slug, name, logo_url, currency_code, is_active, working_hours, checkin_checkout_range_meters, country_code, timezone, google_maps_url, latitude, longitude, accepts_whatsapp_orders, has_company_delivery, delivery_platform_name, delivery_platform_url, whatsapp_phone, preferred_language, subscription_status, subscription_expires_at, grace_period_started_at, edit_void_password, updated_at'
        );

      query = UUID_RE.test(routeParamId)
        ? query.eq('id', routeParamId)
        : query.eq('slug', routeParamId);

      const { data, error } = await query.maybeSingle();
      if (error) throw error;

      if (!data) {
        setRestaurantUuid('');
        notify('error', t.restaurantNotFound);
        return;
      }

      const row = data as RestaurantRow;
      setRestaurantUuid(String(row.id));
      setSubscriptionLocked(isSubscriptionBlocked(row));

      const dbLang = parseRestaurantPreferredLang(row.preferred_language);
      if (dbLang) {
        langInitializedFromDbRef.current = true;
        setLang(dbLang);
      }

      setName(typeof row.name === 'string' ? row.name : '');
      const currentLogo =
        typeof row.logo_url === 'string' && row.logo_url
          ? row.logo_url
          : null;
      setLogoUrl(currentLogo);
      setInitialLogoUrl(currentLogo);

      if (
        typeof row.latitude === 'number' &&
        typeof row.longitude === 'number' &&
        Number.isFinite(row.latitude) &&
        Number.isFinite(row.longitude)
      ) {
        setCoords({ lat: row.latitude, lng: row.longitude });
      } else {
        setCoords(null);
      }

      const nextCountry =
        typeof row.country_code === 'string' && row.country_code
          ? row.country_code
          : 'US';
      setCountryCode(nextCountry);

      const matchedCountry = COUNTRIES.find((c) => c.code === nextCountry);
      setCurrencyCode(
        typeof row.currency_code === 'string' && row.currency_code
          ? row.currency_code
          : matchedCountry?.defaultCurrency || 'USD'
      );
      setTimezone(
        typeof row.timezone === 'string' && row.timezone
          ? row.timezone
          : matchedCountry?.defaultTimezone || 'America/New_York'
      );
      setCheckinRangeMeters(String(row.checkin_checkout_range_meters ?? 150));
      setWorkingHours(normalizeWorkingHours(row.working_hours));

      setAcceptsWhatsappOrders(
        typeof row.accepts_whatsapp_orders === 'boolean'
          ? row.accepts_whatsapp_orders
          : true
      );
      setWhatsappPhone(
        typeof row.whatsapp_phone === 'string' ? row.whatsapp_phone : ''
      );
      setHasCompanyDelivery(
        typeof row.has_company_delivery === 'boolean'
          ? row.has_company_delivery
          : true
      );
      setDeliveryPlatforms(
        parseDeliveryPlatforms(
          row.delivery_platform_name,
          row.delivery_platform_url
        )
      );

      setEditVoidPassword(
        typeof row.edit_void_password === 'string' && row.edit_void_password
          ? row.edit_void_password
          : DEFAULT_EDIT_VOID_PASSWORD
      );
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to load settings.'
      );
    } finally {
      setLoading(false);
    }
  }, [routeParamId, t.restaurantNotFound, notify]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  const handleCountryChange = (nextCode: string) => {
    setCountryCode(nextCode);
    const matched = COUNTRIES.find((c) => c.code === nextCode);
    if (matched) {
      setCurrencyCode(matched.defaultCurrency);
      setTimezone(matched.defaultTimezone);
    }
  };

  const updateDayHour = (
    day: WeekDayKey,
    patch: Partial<DayWorkingHours>
  ) => {
    setWorkingHours((prev) => ({
      ...prev,
      [day]: {
        ...prev[day],
        ...patch,
      },
    }));
  };

  const handleAddDeliveryPlatform = () => {
    setDeliveryPlatforms((prev) => [
      ...prev,
      { id: createPlatformId(), name: '', url: '' },
    ]);
  };

  const handleUpdateDeliveryPlatform = (
    id: string,
    patch: Partial<DeliveryPlatformItem>
  ) => {
    setDeliveryPlatforms((prev) =>
      prev.map((p) => (p.id === id ? { ...p, ...patch } : p))
    );
  };

  const handleRemoveDeliveryPlatform = (id: string) => {
    setDeliveryPlatforms((prev) => prev.filter((p) => p.id !== id));
  };

  const handleSaveEditVoidPassword = async () => {
    if (subscriptionLocked) return;
    setPasswordFeedback(null);

    if (currentPasswordInput !== editVoidPassword) {
      setPasswordFeedback({ type: 'error', text: t.wrongCurrentPassword });
      return;
    }

    const trimmedNew = newPasswordInput.trim();
    if (!trimmedNew) {
      setPasswordFeedback({ type: 'error', text: t.newPasswordEmpty });
      return;
    }

    if (trimmedNew !== confirmPasswordInput.trim()) {
      setPasswordFeedback({ type: 'error', text: t.passwordMismatch });
      return;
    }

    const supabase = getSupabaseClient();
    const targetId = restaurantUuid || routeParamId;
    if (!supabase || !targetId || !UUID_RE.test(targetId)) {
      setPasswordFeedback({ type: 'error', text: t.invalidId });
      return;
    }

    setSavingPassword(true);
    try {
      const { data: updatedRows, error } = await supabase
        .from('restaurants')
        .update({
          edit_void_password: trimmedNew,
          updated_at: new Date().toISOString(),
        })
        .eq('id', targetId)
        .select('id');

      if (error) throw error;
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error(t.rlsError);
      }

      setEditVoidPassword(trimmedNew);
      setCurrentPasswordInput('');
      setNewPasswordInput('');
      setConfirmPasswordInput('');
      setPasswordEditorOpen(false);
      setPasswordFeedback({ type: 'success', text: t.passwordSavedSuccess });
      notify('success', t.passwordSavedSuccess);
    } catch (err) {
      setPasswordFeedback({
        type: 'error',
        text: (err as { message?: string })?.message || t.rlsError,
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (subscriptionLocked) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase client is unavailable.');
      return;
    }

    const targetId = restaurantUuid || routeParamId;
    if (!targetId || !UUID_RE.test(targetId)) {
      notify('error', t.invalidId);
      return;
    }

    if (!name.trim()) {
      notify('error', t.enterName);
      return;
    }

    const parsedRange = Number(checkinRangeMeters);
    if (
      !Number.isInteger(parsedRange) ||
      parsedRange <= 0 ||
      parsedRange > 10000
    ) {
      notify('error', t.invalidRange);
      return;
    }

    setSaving(true);
    try {
      const nextLogoUrl = logoUrl?.trim() || null;

      const cleanedPlatforms = deliveryPlatforms
        .map((p) => ({
          id: p.id,
          name: p.name.trim(),
          url: p.url.trim(),
        }))
        .filter((p) => p.name || p.url);

      const primaryPlatform = cleanedPlatforms[0] ?? null;
      const serializedPlatformsName =
        cleanedPlatforms.length > 1
          ? JSON.stringify(
              cleanedPlatforms.map(({ name: pName, url: pUrl }) => ({
                name: pName,
                url: pUrl,
              }))
            )
          : primaryPlatform?.name || null;

      const dbPreferredLanguage = toDbLanguage(lang);

      const updatePayload = {
        name: name.trim(),
        logo_url: nextLogoUrl,
        google_maps_url: coords ? buildMapsCoordsLink(coords) : null,
        latitude: coords ? Number(coords.lat) : null,
        longitude: coords ? Number(coords.lng) : null,
        country_code: countryCode,
        currency_code: currencyCode,
        timezone,
        checkin_checkout_range_meters: parsedRange,
        working_hours: workingHours,
        accepts_whatsapp_orders: acceptsWhatsappOrders,
        whatsapp_phone: whatsappPhone.trim() || null,
        preferred_language: dbPreferredLanguage,
        has_company_delivery: hasCompanyDelivery,
        delivery_platform_name: serializedPlatformsName,
        delivery_platform_url: primaryPlatform?.url || null,
        edit_void_password: editVoidPassword || DEFAULT_EDIT_VOID_PASSWORD,
        updated_at: new Date().toISOString(),
      };

      const { data: updatedRows, error } = await supabase
        .from('restaurants')
        .update(updatePayload)
        .eq('id', targetId)
        .select('id');

      if (error) throw error;
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error(t.rlsError);
      }

      if (initialLogoUrl && initialLogoUrl !== nextLogoUrl) {
        await deleteStorageLogoIfExists(initialLogoUrl);
      }
      setInitialLogoUrl(nextLogoUrl);

      notify('success', t.savingSuccess);
      await loadSettings();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to save settings.'
      );
    } finally {
      setSaving(false);
    }
  };

  const mapTiles = useMemo(() => {
    const centerTile = latLngToTile(
      activeMapCenter.lat,
      activeMapCenter.lng,
      mapZoom
    );
    const baseX = Math.floor(centerTile.x);
    const baseY = Math.floor(centerTile.y);
    const fracX = centerTile.x - baseX;
    const fracY = centerTile.y - baseY;
    const maxIndex = Math.pow(2, mapZoom);

    const list: {
      key: string;
      src: string;
      offsetX: number;
      offsetY: number;
    }[] = [];

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = (((baseX + dx) % maxIndex) + maxIndex) % maxIndex;
        const ty = baseY + dy;
        if (ty < 0 || ty >= maxIndex) continue;
        list.push({
          key: `${mapZoom}-${tx}-${ty}-${dx}-${dy}`,
          src: `https://tile.openstreetmap.org/${mapZoom}/${tx}/${ty}.png`,
          offsetX: (dx - fracX) * 256,
          offsetY: (dy - fracY) * 256,
        });
      }
    }
    return list;
  }, [activeMapCenter.lat, activeMapCenter.lng, mapZoom]);

  return (
    <div
      dir={mounted && isRtl ? 'rtl' : 'ltr'}
      suppressHydrationWarning
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      <SubscriptionGate
        restaurantId={activeRestaurantId}
        paymentHref={paymentHref}
        onStateChange={handleSubscriptionState}
      >
        <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
          <div className="max-w-4xl mx-auto px-2.5 sm:px-6 h-14 sm:h-20 flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => router.push(`/admin/${routeParamId}`)}
                className="inline-flex items-center gap-1 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
              >
                <ArrowLeft
                  className="w-4 h-4 rtl:rotate-180 shrink-0"
                  aria-hidden
                />
                <span className="hidden sm:inline">{t.back}</span>
              </button>

              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={name || t.pageTitle}
                  className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl object-cover bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] shadow-md shrink-0"
                />
              ) : (
                <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl sm:rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-600/25 shrink-0">
                  <Settings className="w-4 h-4 text-white" aria-hidden />
                </div>
              )}

              <h1 className="text-xs sm:text-base font-black truncate max-w-[180px] sm:max-w-[320px]">
                {t.pageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={t.toggleTheme}
                className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4" aria-hidden />
                ) : (
                  <Moon className="w-4 h-4" aria-hidden />
                )}
              </button>
            </div>
          </div>
        </header>

        {subscriptionLocked ? (
          <main className="max-w-xl mx-auto px-4 py-12">
            <div
              role="alert"
              className="rounded-3xl border border-rose-500/35 bg-[rgb(var(--panel))] p-6 sm:p-8 shadow-2xl space-y-5 text-center"
            >
              <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center mx-auto">
                <Lock className="w-7 h-7 text-rose-400" aria-hidden />
              </div>
              <div className="space-y-2">
                <h2 className="text-lg sm:text-xl font-black text-rose-400">
                  {t.subscriptionLockedTitle}
                </h2>
                <p className="text-xs sm:text-sm text-[rgb(var(--muted))] leading-relaxed">
                  {t.subscriptionLockedDesc}
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2.5 justify-center">
                <button
                  type="button"
                  onClick={() => router.push(`/admin/${routeParamId}`)}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] font-bold py-3 px-4 text-xs cursor-pointer"
                >
                  <ArrowLeft
                    className="w-4 h-4 rtl:rotate-180"
                    aria-hidden
                  />
                  <span>{t.back}</span>
                </button>
                <button
                  type="button"
                  onClick={() => router.push(paymentHref)}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3 px-5 text-xs shadow-lg shadow-indigo-600/30 cursor-pointer"
                >
                  <CreditCard className="w-4 h-4" aria-hidden />
                  <span>{t.goToPayment}</span>
                </button>
              </div>
            </div>
          </main>
        ) : (
          <main className="max-w-4xl mx-auto px-3 sm:px-6 py-5 sm:py-8 space-y-5 sm:space-y-6">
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
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-12 flex items-center justify-center gap-3 text-sm font-bold text-[rgb(var(--muted))]">
                <Loader2
                  className="w-5 h-5 animate-spin text-indigo-500"
                  aria-hidden
                />
                <span>{t.loading}</span>
              </div>
            ) : (
              <form onSubmit={handleSave} className="space-y-5 sm:space-y-6">
                <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4 min-w-0">
                  <h2 className="text-sm font-black">{t.restaurantIdentity}</h2>

                  <div>
                    <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                      {t.restaurantName}
                    </label>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={t.restaurantNamePlaceholder}
                      className={inputCls}
                    />
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-[rgb(var(--muted))]">
                      {t.logo}
                    </label>
                    <div className="flex items-start gap-2 p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/25 text-xs font-bold text-indigo-400">
                      <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden />
                      <span>{t.logoNotice}</span>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <MenuImageUploader
                        restaurantId={activeRestaurantId}
                        currentImageUrl={logoUrl}
                        onImageChange={setLogoUrl}
                        bucket={STORAGE_BUCKET}
                        folder={LOGO_FOLDER}
                        rtl={isRtl}
                      />
                      {logoUrl && (
                        <button
                          type="button"
                          onClick={() => setLogoUrl(null)}
                          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl text-xs font-bold text-rose-500 bg-rose-500/10 hover:bg-rose-500/15 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden />
                          <span>{t.removeLogo}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </section>

                <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4 min-w-0">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <h2 className="text-sm font-black">{t.regionSection}</h2>
                    <span className="text-xs font-mono font-bold px-3 py-1 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] text-indigo-400 tabular-nums">
                      {t.localTime} {liveLocalClock}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                    <div className="min-w-0">
                      <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                        <Globe
                          className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                          aria-hidden
                        />
                        <span>{t.country}</span>
                      </label>
                      <select
                        value={countryCode}
                        onChange={(e) => handleCountryChange(e.target.value)}
                        className={inputCls}
                      >
                        {COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.names[lang]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                        <Coins
                          className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                          aria-hidden
                        />
                        <span>{t.currency}</span>
                      </label>
                      <select
                        value={currencyCode}
                        onChange={(e) => setCurrencyCode(e.target.value)}
                        className={inputCls}
                      >
                        {CURRENCIES.map((curr) => (
                          <option key={curr.code} value={curr.code}>
                            {curr.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                        <Timer
                          className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                          aria-hidden
                        />
                        <span>{t.timezone}</span>
                      </label>
                      <select
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                        className={inputCls}
                      >
                        {TIMEZONES.map((tz) => (
                          <option key={tz.value} value={tz.value}>
                            {tz.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                        <Radar
                          className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                          aria-hidden
                        />
                        <span>{t.rangeMeters}</span>
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        required
                        value={checkinRangeMeters}
                        onChange={(e) => setCheckinRangeMeters(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                </section>

                <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4 min-w-0">
                  <h2 className="text-sm font-black flex items-center gap-2">
                    <MessageCircle
                      className="w-4 h-4 text-emerald-500 shrink-0"
                      aria-hidden
                    />
                    <span>{t.ordersSection}</span>
                  </h2>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="flex items-start justify-between gap-3 p-3.5 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)]">
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs font-black">
                          {t.acceptsWhatsappOrders}
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black ${
                            acceptsWhatsappOrders
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-rose-500/15 text-rose-500'
                          }`}
                        >
                          {acceptsWhatsappOrders
                            ? t.readyToAcceptOrder
                            : t.busyStatus}
                        </span>
                        <p className="text-[11px] text-[rgb(var(--muted))] leading-snug">
                          {t.acceptsWhatsappOrdersHint}
                        </p>
                      </div>
                      <SlideToggle
                        checked={acceptsWhatsappOrders}
                        onChange={setAcceptsWhatsappOrders}
                        ariaLabel={t.acceptsWhatsappOrders}
                        activeColorClass="bg-emerald-500"
                      />
                    </div>

                    <div className="flex items-start justify-between gap-3 p-3.5 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)]">
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs font-black flex items-center gap-1.5">
                          <Bike className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                          <span>{t.hasCompanyDelivery}</span>
                        </div>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black ${
                            hasCompanyDelivery
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-rose-500/15 text-rose-500'
                          }`}
                        >
                          {hasCompanyDelivery ? t.onLabel : t.offLabel}
                        </span>
                        <p className="text-[11px] text-[rgb(var(--muted))] leading-snug">
                          {t.hasCompanyDeliveryHint}
                        </p>
                      </div>
                      <SlideToggle
                        checked={hasCompanyDelivery}
                        onChange={setHasCompanyDelivery}
                        ariaLabel={t.hasCompanyDelivery}
                        activeColorClass="bg-emerald-500"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="min-w-0">
                      <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                        <Phone
                          className="w-3.5 h-3.5 text-emerald-500 shrink-0"
                          aria-hidden
                        />
                        <span>{t.whatsappPhone}</span>
                      </label>
                      <input
                        type="tel"
                        value={whatsappPhone}
                        onChange={(e) => setWhatsappPhone(e.target.value)}
                        placeholder={t.whatsappPhonePlaceholder}
                        className={inputCls}
                      />
                    </div>

                    <div className="min-w-0">
                      <label
                        htmlFor="restaurant-preferred-language"
                        className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5"
                      >
                        <Languages
                          className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                          aria-hidden
                        />
                        <span>{t.preferredLanguage}</span>
                      </label>
                      <select
                        id="restaurant-preferred-language"
                        value={lang}
                        onChange={(e) => {
                          void handleSelectLang(e.target.value as LangCode);
                        }}
                        className={`${inputCls} cursor-pointer`}
                      >
                        {LANGS.map((l) => (
                          <option key={l.code} value={l.code}>
                            {l.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {!hasCompanyDelivery && (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <h3 className="text-xs font-black text-[rgb(var(--muted))]">
                          {t.deliveryPlatformsTitle}
                        </h3>
                        <button
                          type="button"
                          onClick={handleAddDeliveryPlatform}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden />
                          <span>{t.addDeliveryPlatform}</span>
                        </button>
                      </div>

                      {deliveryPlatforms.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-[rgb(var(--line)/0.16)] p-4 text-center text-xs text-[rgb(var(--muted))]">
                          <button
                            type="button"
                            onClick={handleAddDeliveryPlatform}
                            className="inline-flex items-center gap-1.5 text-indigo-400 font-black hover:underline cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" aria-hidden />
                            <span>{t.addDeliveryPlatform}</span>
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {deliveryPlatforms.map((platform) => (
                            <div
                              key={platform.id}
                              className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2.5 p-3 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] items-end"
                            >
                              <div className="min-w-0">
                                <label className="flex items-center gap-1 text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                  <Bike
                                    className="w-3 h-3 text-indigo-500 shrink-0"
                                    aria-hidden
                                  />
                                  <span>{t.deliveryPlatformName}</span>
                                </label>
                                <input
                                  type="text"
                                  value={platform.name}
                                  onChange={(e) =>
                                    handleUpdateDeliveryPlatform(platform.id, {
                                      name: e.target.value,
                                    })
                                  }
                                  placeholder={
                                    t.deliveryPlatformNamePlaceholder
                                  }
                                  className={inputCls}
                                />
                              </div>

                              <div className="min-w-0">
                                <label className="flex items-center gap-1 text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                  <ExternalLink
                                    className="w-3 h-3 text-indigo-500 shrink-0"
                                    aria-hidden
                                  />
                                  <span>{t.deliveryPlatformUrl}</span>
                                </label>
                                <input
                                  type="url"
                                  value={platform.url}
                                  onChange={(e) =>
                                    handleUpdateDeliveryPlatform(platform.id, {
                                      url: e.target.value,
                                    })
                                  }
                                  placeholder={
                                    t.deliveryPlatformUrlPlaceholder
                                  }
                                  className={inputCls}
                                />
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveDeliveryPlatform(platform.id)
                                }
                                aria-label={t.removePlatform}
                                className="h-[42px] px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-bold inline-flex items-center justify-center gap-1 transition cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden />
                                <span className="sm:hidden">
                                  {t.removePlatform}
                                </span>
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </section>

                <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4 min-w-0">
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="space-y-1 min-w-0">
                      <h2 className="text-sm font-black flex items-center gap-2">
                        <KeyRound
                          className="w-4 h-4 text-amber-500 shrink-0"
                          aria-hidden
                        />
                        <span>{t.editVoidSection}</span>
                      </h2>
                      <p className="text-xs text-[rgb(var(--muted))]">
                        {t.defaultPasswordNotice}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setPasswordFeedback(null);
                        setPasswordEditorOpen((prev) => !prev);
                      }}
                      className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-400 text-xs font-black transition cursor-pointer"
                    >
                      <KeyRound className="w-3.5 h-3.5" aria-hidden />
                      <span>{t.editVoidPasswordBtn}</span>
                    </button>
                  </div>

                  {passwordFeedback && (
                    <div
                      role="status"
                      className={`flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-bold border ${
                        passwordFeedback.type === 'success'
                          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
                          : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
                      }`}
                    >
                      {passwordFeedback.type === 'success' ? (
                        <CheckCircle2
                          className="w-4 h-4 shrink-0"
                          aria-hidden
                        />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                      )}
                      <span>{passwordFeedback.text}</span>
                    </div>
                  )}

                  {passwordEditorOpen && (
                    <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-amber-500/25 p-4 space-y-3.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2 text-xs font-black text-amber-400">
                          <Info className="w-4 h-4 shrink-0" aria-hidden />
                          <span>{t.defaultPasswordNotice}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowPasswords((s) => !s)}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                        >
                          {showPasswords ? (
                            <EyeOff className="w-3.5 h-3.5" aria-hidden />
                          ) : (
                            <Eye className="w-3.5 h-3.5" aria-hidden />
                          )}
                          <span>
                            {showPasswords ? t.hidePassword : t.showPassword}
                          </span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="min-w-0">
                          <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                            {t.currentPassword}
                          </label>
                          <input
                            type={showPasswords ? 'text' : 'password'}
                            value={currentPasswordInput}
                            onChange={(e) =>
                              setCurrentPasswordInput(e.target.value)
                            }
                            placeholder={DEFAULT_EDIT_VOID_PASSWORD}
                            className={inputCls}
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                            {t.newPassword}
                          </label>
                          <input
                            type={showPasswords ? 'text' : 'password'}
                            value={newPasswordInput}
                            onChange={(e) => setNewPasswordInput(e.target.value)}
                            placeholder="••••"
                            className={inputCls}
                          />
                        </div>

                        <div className="min-w-0">
                          <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                            {t.confirmNewPassword}
                          </label>
                          <input
                            type={showPasswords ? 'text' : 'password'}
                            value={confirmPasswordInput}
                            onChange={(e) =>
                              setConfirmPasswordInput(e.target.value)
                            }
                            placeholder="••••"
                            className={inputCls}
                          />
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={savingPassword}
                          onClick={() => {
                            void handleSaveEditVoidPassword();
                          }}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition cursor-pointer disabled:opacity-60"
                        >
                          {savingPassword ? (
                            <Loader2
                              className="w-3.5 h-3.5 animate-spin"
                              aria-hidden
                            />
                          ) : (
                            <Save className="w-3.5 h-3.5" aria-hidden />
                          )}
                          <span>{t.savePasswordBtn}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </section>

                <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-3.5 min-w-0">
                  <h2 className="text-sm font-black flex items-center gap-2">
                    <MapPin
                      className="w-4 h-4 text-indigo-500 shrink-0"
                      aria-hidden
                    />
                    <span>{t.restaurantLocation}</span>
                  </h2>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={handleLocateMyRestaurant}
                        disabled={locatingGps}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-60"
                      >
                        {locatingGps ? (
                          <Loader2
                            className="w-3.5 h-3.5 animate-spin"
                            aria-hidden
                          />
                        ) : (
                          <Crosshair className="w-3.5 h-3.5" aria-hidden />
                        )}
                        <span>{t.locateMyRestaurant}</span>
                      </button>

                      <span className="text-[11px] font-mono text-[rgb(var(--muted))] tabular-nums break-all">
                        {coords
                          ? `Lat: ${coords.lat.toFixed(6)} | Lng: ${coords.lng.toFixed(6)}`
                          : t.dragHint}
                      </span>
                    </div>

                    <div
                      onPointerDown={handleMapPointerDown}
                      onPointerMove={handleMapPointerMove}
                      onPointerUp={handleMapPointerUp}
                      onPointerCancel={handleMapPointerUp}
                      style={{ touchAction: 'none' }}
                      className="relative h-60 sm:h-72 w-full rounded-2xl overflow-hidden border border-[rgb(var(--line)/0.14)] bg-[rgb(var(--panel-2))] select-none cursor-grab active:cursor-grabbing"
                    >
                      <div className="absolute inset-0">
                        {mapTiles.map((tile) => (
                          <img
                            key={tile.key}
                            src={tile.src}
                            alt=""
                            draggable={false}
                            style={{
                              position: 'absolute',
                              left: `calc(50% + ${tile.offsetX}px)`,
                              top: `calc(50% + ${tile.offsetY}px)`,
                              width: '256px',
                              height: '256px',
                              maxWidth: 'none',
                            }}
                            className="pointer-events-none"
                          />
                        ))}
                      </div>

                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center z-10">
                        <div className="flex flex-col items-center -translate-y-4">
                          <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black shadow-lg mb-1 max-w-[180px] truncate">
                            {name.trim() || t.defaultPinLabel}
                          </span>
                          <div className="w-5 h-5 rounded-full bg-indigo-600 border-2 border-white shadow-xl flex items-center justify-center">
                            <div className="w-2 h-2 rounded-full bg-white" />
                          </div>
                        </div>
                      </div>

                      <div
                        onPointerDown={(e) => e.stopPropagation()}
                        className="absolute bottom-3 end-3 z-20 flex flex-col gap-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => setMapZoom((z) => Math.min(19, z + 1))}
                          aria-label={t.zoomIn}
                          className="w-8 h-8 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center shadow cursor-pointer"
                        >
                          <Plus className="w-4 h-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => setMapZoom((z) => Math.max(4, z - 1))}
                          aria-label={t.zoomOut}
                          className="w-8 h-8 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center shadow cursor-pointer"
                        >
                          <Minus className="w-4 h-4" aria-hidden />
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4 min-w-0">
                  <h2 className="text-sm font-black flex items-center gap-2">
                    <Clock
                      className="w-4 h-4 text-indigo-500 shrink-0"
                      aria-hidden
                    />
                    <span>{t.workingHours}</span>
                  </h2>

                  <div className="space-y-2.5">
                    {ORDERED_DAYS.map((dayKey) => {
                      const slot = workingHours[dayKey];
                      return (
                        <div
                          key={dayKey}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 p-3 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)]"
                        >
                          <label className="flex items-center gap-2.5 text-xs font-black cursor-pointer min-w-[110px]">
                            <input
                              type="checkbox"
                              checked={slot.is_open}
                              onChange={(e) =>
                                updateDayHour(dayKey, {
                                  is_open: e.target.checked,
                                })
                              }
                              className="accent-indigo-600"
                            />
                            <span>{DAY_LABELS[dayKey][lang]}</span>
                          </label>

                          {slot.is_open ? (
                            <div className="flex items-center gap-2 flex-wrap">
                              <input
                                type="time"
                                value={slot.open}
                                onChange={(e) =>
                                  updateDayHour(dayKey, {
                                    open: e.target.value,
                                  })
                                }
                                className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-bold"
                              />
                              <span className="text-xs font-bold text-[rgb(var(--muted))]">
                                —
                              </span>
                              <input
                                type="time"
                                value={slot.close}
                                onChange={(e) =>
                                  updateDayHour(dayKey, {
                                    close: e.target.value,
                                  })
                                }
                                className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-bold"
                              />
                            </div>
                          ) : (
                            <span className="text-xs font-bold text-rose-500">
                              {t.closed}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3.5 rounded-2xl text-sm font-black shadow-lg shadow-indigo-600/25 transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                  ) : (
                    <Save className="w-4 h-4" aria-hidden />
                  )}
                  <span>{t.saveSettings}</span>
                </button>
              </form>
            )}
          </main>
        )}
      </SubscriptionGate>
    </div>
  );
}