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
import { useRouter } from 'next/navigation';
import {
  UtensilsCrossed,
  Search,
  Navigation,
  MapPin,
  Clock,
  Sparkles,
  Moon,
  Sun,
  Globe,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Phone,
  SlidersHorizontal,
  Crosshair,
  User,
  LogOut,
  BookOpen,
  Tag,
  CalendarPlus,
  Gift,
} from 'lucide-react';

type LangCode = 'ar' | 'en' | 'es' | 'fr' | 'ru';

interface DayWorkingHour {
  open?: string;
  close?: string;
  is_open?: boolean;
}

interface RestaurantRow {
  id: string;
  name: string;
  slug: string | null;
  logo_url: string | null;
  currency_code: string;
  is_active: boolean;
  working_hours: Record<string, DayWorkingHour> | null;
  country_code: string;
  timezone: string;
  google_maps_url: string | null;
  latitude: number | null;
  longitude: number | null;
}

interface LatLngPoint {
  lat: number;
  lng: number;
}

interface LeafletMapInstance {
  setView: (center: [number, number], zoom?: number) => void;
  on: (
    event: string,
    cb: (e: { latlng: { lat: number; lng: number } }) => void
  ) => void;
  remove: () => void;
}

interface LeafletCircleInstance {
  setLatLng: (center: [number, number]) => void;
  setRadius: (radius: number) => void;
  remove: () => void;
}

interface LeafletMarkerInstance {
  setLatLng: (center: [number, number]) => void;
  bindPopup: (html: string) => LeafletMarkerInstance;
  remove: () => void;
}

interface LeafletGlobal {
  map: (
    el: HTMLElement,
    options?: {
      center?: [number, number];
      zoom?: number;
      zoomControl?: boolean;
    }
  ) => LeafletMapInstance;
  tileLayer: (
    url: string,
    options?: { attribution?: string; maxZoom?: number }
  ) => { addTo: (map: LeafletMapInstance) => void };
  circle: (
    center: [number, number],
    options?: {
      radius?: number;
      color?: string;
      fillColor?: string;
      fillOpacity?: number;
      weight?: number;
    }
  ) => { addTo: (map: LeafletMapInstance) => LeafletCircleInstance };
  circleMarker: (
    center: [number, number],
    options?: {
      radius?: number;
      color?: string;
      fillColor?: string;
      fillOpacity?: number;
      weight?: number;
    }
  ) => { addTo: (map: LeafletMapInstance) => LeafletMarkerInstance };
}

declare global {
  interface Window {
    L?: LeafletGlobal;
  }
}

interface Dictionary {
  appTitle: string;
  searchPlaceholder: string;
  nearMe: string;
  locating: string;
  searchAreaBtn: string;
  rangeLabel: string;
  rangeHint: string;
  mapPickHint: string;
  foundInRange: string;
  nearbyBadge: string;
  metersAway: string;
  kmAway: string;
  openNow: string;
  closedNow: string;
  viewMenu: string;
  viewOffers: string;
  bookBtn: string;
  noRestaurantsFound: string;
  offersModalTitle: string;
  discountsSection: string;
  rewardsSection: string;
  discount1Title: string;
  discount1Desc: string;
  discount2Title: string;
  discount2Desc: string;
  reward1Title: string;
  reward1Desc: string;
  reward2Title: string;
  reward2Desc: string;
  bookingModalTitle: string;
  guestName: string;
  guestPhone: string;
  dateLabel: string;
  timeLabel: string;
  guestsCount: string;
  noteLabel: string;
  notePlaceholder: string;
  submitReservation: string;
  reservationSuccess: string;
  profileModalTitle: string;
  languageLabel: string;
  themeLabel: string;
  saveProfile: string;
  profileSaved: string;
  logoutLabel: string;
  gpsRequiredError: string;
  gpsUnavailableError: string;
  fillRequiredFields: string;
  searchPointLabel: string;
}

const MIN_RADIUS_METERS = 100;
const MAX_RADIUS_METERS = 50000;

const DICTIONARY: Record<LangCode, Dictionary> = {
  ar: {
    appTitle: 'Restaurant Platforms',
    searchPlaceholder: 'ابحث عن مطعم...',
    nearMe: 'Restaurant near to me',
    locating: 'GPS...',
    searchAreaBtn: 'بحث',
    rangeLabel: 'نطاق البحث',
    rangeHint: '100م – 50كم',
    mapPickHint: 'انقر على الخريطة لاختيار موقع آخر ثم اضغط بحث',
    foundInRange: 'مطاعم',
    nearbyBadge: 'ضمن النطاق',
    metersAway: 'م',
    kmAway: 'كم',
    openNow: 'مفتوح',
    closedNow: 'مغلق',
    viewMenu: 'View Menu',
    viewOffers: 'View Offers',
    bookBtn: 'احجز',
    noRestaurantsFound: 'لا توجد مطاعم ضمن النطاق المحدد.',
    offersModalTitle: 'التخفيضات والمكافآت',
    discountsSection: 'التخفيضات',
    rewardsSection: 'المكافآت',
    discount1Title: 'خصم 15% على الفاتورة',
    discount1Desc: 'ساري عند الحجز المسبق عبر المنصة',
    discount2Title: 'خصم 20% في أوقات الهدوء',
    discount2Desc: 'من 14:00 إلى 17:00 على الأطباق الرئيسية',
    reward1Title: 'نقاط ولاء مضاعفة',
    reward1Desc: 'اكسب ضعف النقاط مع كل زيارة مؤكدة',
    reward2Title: 'مكافأة ضيف دائم',
    reward2Desc: 'حلوى أو مشروب ترحيبي بعد 3 حجوزات',
    bookingModalTitle: 'Reserve a Table',
    guestName: 'اسم الزبون',
    guestPhone: 'رقم الهاتف',
    dateLabel: 'تاريخ الحجز',
    timeLabel: 'الوقت',
    guestsCount: 'عدد الأفراد',
    noteLabel: 'ملاحظة (Note)',
    notePlaceholder: 'اكتب ملاحظتك هنا...',
    submitReservation: 'تأكيد الحجز',
    reservationSuccess: 'تم إرسال حجزك بنجاح.',
    profileModalTitle: 'الملف الشخصي',
    languageLabel: 'لغة العرض',
    themeLabel: 'المظهر',
    saveProfile: 'حفظ',
    profileSaved: 'تم حفظ البيانات.',
    logoutLabel: 'تسجيل الخروج',
    gpsRequiredError: 'تعذر تحديد موقع GPS. يرجى تفعيل الموقع.',
    gpsUnavailableError: 'المتصفح لا يدعم GPS.',
    fillRequiredFields: 'يرجى تعبئة الاسم والهاتف والتاريخ والوقت.',
    searchPointLabel: 'نقطة البحث',
  },
  en: {
    appTitle: 'Restaurant Platforms',
    searchPlaceholder: 'Search restaurant...',
    nearMe: 'Restaurant near to me',
    locating: 'GPS...',
    searchAreaBtn: 'Search',
    rangeLabel: 'Search Range',
    rangeHint: '100m – 50km',
    mapPickHint: 'Tap on the map to pick another place, then press Search',
    foundInRange: 'restaurants',
    nearbyBadge: 'In Range',
    metersAway: 'm',
    kmAway: 'km',
    openNow: 'Open',
    closedNow: 'Closed',
    viewMenu: 'View Menu',
    viewOffers: 'View Offers',
    bookBtn: 'Book',
    noRestaurantsFound: 'No restaurants found in this range.',
    offersModalTitle: 'Discounts & Rewards',
    discountsSection: 'Discounts',
    rewardsSection: 'Rewards',
    discount1Title: '15% Off Total Bill',
    discount1Desc: 'Valid on reservations made through the platform',
    discount2Title: '20% Off Off-Peak Dining',
    discount2Desc: 'Available 14:00 – 17:00 on main dishes',
    reward1Title: 'Double Loyalty Points',
    reward1Desc: 'Earn 2x points on every completed booking',
    reward2Title: 'Regular Guest Reward',
    reward2Desc: 'Complimentary dessert or drink on your 3rd visit',
    bookingModalTitle: 'Reserve a Table',
    guestName: 'Customer Name',
    guestPhone: 'Phone Number',
    dateLabel: 'Reservation Date',
    timeLabel: 'Time',
    guestsCount: 'Guests',
    noteLabel: 'Note',
    notePlaceholder: 'Write a note...',
    submitReservation: 'Confirm Booking',
    reservationSuccess: 'Your reservation has been saved.',
    profileModalTitle: 'Profile',
    languageLabel: 'Display Language',
    themeLabel: 'Theme',
    saveProfile: 'Save',
    profileSaved: 'Profile saved.',
    logoutLabel: 'Logout',
    gpsRequiredError: 'Could not get GPS location. Please enable location.',
    gpsUnavailableError: 'Geolocation is not supported on this browser.',
    fillRequiredFields: 'Please fill name, phone, date, and time.',
    searchPointLabel: 'Search Pin',
  },
  es: {
    appTitle: 'Restaurant Platforms',
    searchPlaceholder: 'Buscar restaurante...',
    nearMe: 'Restaurant near to me',
    locating: 'GPS...',
    searchAreaBtn: 'Search',
    rangeLabel: 'Search Range',
    rangeHint: '100m – 50km',
    mapPickHint: 'Tap on the map to pick another place, then press Search',
    foundInRange: 'restaurantes',
    nearbyBadge: 'En rango',
    metersAway: 'm',
    kmAway: 'km',
    openNow: 'Abierto',
    closedNow: 'Cerrado',
    viewMenu: 'View Menu',
    viewOffers: 'View Offers',
    bookBtn: 'Book',
    noRestaurantsFound: 'No se encontraron restaurantes en este rango.',
    offersModalTitle: 'Descuentos y Recompensas',
    discountsSection: 'Descuentos',
    rewardsSection: 'Recompensas',
    discount1Title: '15% de descuento',
    discount1Desc: 'Válido al reservar desde la plataforma',
    discount2Title: '20% en horario valle',
    discount2Desc: 'De 14:00 a 17:00 en platos principales',
    reward1Title: 'Puntos dobles',
    reward1Desc: 'Gana el doble de puntos en cada reserva',
    reward2Title: 'Recompensa de cliente frecuente',
    reward2Desc: 'Postre o bebida de cortesía en tu 3.ª visita',
    bookingModalTitle: 'Reserve a Table',
    guestName: 'Nombre del cliente',
    guestPhone: 'Teléfono',
    dateLabel: 'Fecha de reserva',
    timeLabel: 'Hora',
    guestsCount: 'Personas',
    noteLabel: 'Nota',
    notePlaceholder: 'Escribe una nota...',
    submitReservation: 'Confirmar reserva',
    reservationSuccess: 'Reserva guardada con éxito.',
    profileModalTitle: 'Profile',
    languageLabel: 'Idioma',
    themeLabel: 'Tema',
    saveProfile: 'Guardar',
    profileSaved: 'Perfil guardado.',
    logoutLabel: 'Cerrar sesión',
    gpsRequiredError: 'No se pudo obtener GPS. Activa la ubicación.',
    gpsUnavailableError: 'El navegador no soporta GPS.',
    fillRequiredFields: 'Completa nombre, teléfono, fecha y hora.',
    searchPointLabel: 'Punto',
  },
  fr: {
    appTitle: 'Restaurant Platforms',
    searchPlaceholder: 'Rechercher un restaurant...',
    nearMe: 'Restaurant near to me',
    locating: 'GPS...',
    searchAreaBtn: 'Search',
    rangeLabel: 'Search Range',
    rangeHint: '100m – 50km',
    mapPickHint: 'Tap on the map to pick another place, then press Search',
    foundInRange: 'restaurants',
    nearbyBadge: 'À proximité',
    metersAway: 'm',
    kmAway: 'km',
    openNow: 'Ouvert',
    closedNow: 'Fermé',
    viewMenu: 'View Menu',
    viewOffers: 'View Offers',
    bookBtn: 'Book',
    noRestaurantsFound: 'Aucun restaurant trouvé dans ce rayon.',
    offersModalTitle: 'Réductions et Récompenses',
    discountsSection: 'Réductions',
    rewardsSection: 'Récompenses',
    discount1Title: '15 % de réduction',
    discount1Desc: 'Valable sur les réservations via la plateforme',
    discount2Title: '20 % hors pointe',
    discount2Desc: 'De 14h00 à 17h00 sur les plats principaux',
    reward1Title: 'Points doublés',
    reward1Desc: '2x points à chaque visite confirmée',
    reward2Title: 'Récompense fidélité',
    reward2Desc: 'Dessert ou boisson offert dès la 3e visite',
    bookingModalTitle: 'Reserve a Table',
    guestName: 'Nom du client',
    guestPhone: 'Téléphone',
    dateLabel: 'Date de réservation',
    timeLabel: 'Heure',
    guestsCount: 'Personnes',
    noteLabel: 'Note',
    notePlaceholder: 'Ajouter une note...',
    submitReservation: 'Confirmer',
    reservationSuccess: 'Réservation enregistrée.',
    profileModalTitle: 'Profile',
    languageLabel: 'Langue',
    themeLabel: 'Thème',
    saveProfile: 'Enregistrer',
    profileSaved: 'Profil enregistré.',
    logoutLabel: 'Déconnexion',
    gpsRequiredError: 'GPS indisponible. Activez la localisation.',
    gpsUnavailableError: 'Géolocalisation non prise en charge.',
    fillRequiredFields: 'Veuillez remplir nom, téléphone, date et heure.',
    searchPointLabel: 'Point',
  },
  ru: {
    appTitle: 'Restaurant Platforms',
    searchPlaceholder: 'Поиск ресторана...',
    nearMe: 'Restaurant near to me',
    locating: 'GPS...',
    searchAreaBtn: 'Search',
    rangeLabel: 'Search Range',
    rangeHint: '100м – 50км',
    mapPickHint: 'Tap on the map to pick another place, then press Search',
    foundInRange: 'ресторанов',
    nearbyBadge: 'Рядом',
    metersAway: 'м',
    kmAway: 'км',
    openNow: 'Открыто',
    closedNow: 'Закрыто',
    viewMenu: 'View Menu',
    viewOffers: 'View Offers',
    bookBtn: 'Book',
    noRestaurantsFound: 'Рестораны в заданном радиусе не найдены.',
    offersModalTitle: 'Скидки и Бонусы',
    discountsSection: 'Скидки',
    rewardsSection: 'Бонусы',
    discount1Title: 'Скидка 15% на счёт',
    discount1Desc: 'При бронировании через платформу',
    discount2Title: 'Скидка 20% днём',
    discount2Desc: 'С 14:00 до 17:00 на основные блюда',
    reward1Title: 'Двойные баллы',
    reward1Desc: 'x2 баллов за каждое подтверждённое посещение',
    reward2Title: 'Бонус постоянного гостя',
    reward2Desc: 'Десерт или напиток в подарок на 3-й визит',
    bookingModalTitle: 'Reserve a Table',
    guestName: 'Имя клиента',
    guestPhone: 'Телефон',
    dateLabel: 'Дата бронирования',
    timeLabel: 'Время',
    guestsCount: 'Гости',
    noteLabel: 'Заметка',
    notePlaceholder: 'Введите заметку...',
    submitReservation: 'Подтвердить',
    reservationSuccess: 'Бронирование сохранено.',
    profileModalTitle: 'Profile',
    languageLabel: 'Язык',
    themeLabel: 'Тема',
    saveProfile: 'Сохранить',
    profileSaved: 'Профиль сохранён.',
    logoutLabel: 'Выйти',
    gpsRequiredError: 'Не удалось получить GPS. Разрешите доступ.',
    gpsUnavailableError: 'Геолокация не поддерживается.',
    fillRequiredFields: 'Заполните имя, телефон, дату и время.',
    searchPointLabel: 'Точка',
  },
};

const LANG_OPTIONS: { code: LangCode; label: string }[] = [
  { code: 'ar', label: 'العربية' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'ru', label: 'Русский' },
];

const STORAGE_LANG_KEY = 'allinone_client_lang';
const STORAGE_CLIENT_PROFILE_KEY = 'allinone_client_profile';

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
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  g.__allinone_supabase__ = client;
  return client;
}

function isValidLang(val: unknown): val is LangCode {
  return (
    typeof val === 'string' &&
    (['ar', 'en', 'es', 'fr', 'ru'] as string[]).includes(val)
  );
}

function parseCoordsFromMapsUrl(url: string | null): LatLngPoint | null {
  if (!url) return null;
  const decoded = (() => {
    try {
      return decodeURIComponent(url);
    } catch {
      return url;
    }
  })();

  const atMatch = decoded.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }

  const qMatch = decoded.match(
    /[?&](?:q|ll|query|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/
  );
  if (qMatch) {
    const lat = Number(qMatch[1]);
    const lng = Number(qMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng)) return { lat, lng };
  }

  return null;
}

function haversineMeters(a: LatLngPoint, b: LatLngPoint): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sLat = Math.sin(dLat / 2);
  const sLng = Math.sin(dLng / 2);
  const h =
    sLat * sLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sLng * sLng;
  return Math.round(2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h)));
}

function isOpenNow(
  workingHours: Record<string, DayWorkingHour> | null
): boolean | null {
  if (!workingHours) return null;
  const days = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];
  const now = new Date();
  const entry = workingHours[days[now.getDay()]];
  if (!entry) return null;
  if (entry.is_open === false) return false;
  if (!entry.open || !entry.close) return Boolean(entry.is_open);

  const cur = `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
  return cur >= entry.open && cur <= entry.close;
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60 transition';

export default function CustomerRestaurantsPage() {
  const router = useRouter();

  const [lang, setLang] = useState<LangCode>('en');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [restaurants, setRestaurants] = useState<RestaurantRow[]>([]);
  const [loadingRestaurants, setLoadingRestaurants] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Search range from 100m up to 50,000m (50km)
  const [searchRadiusMeters, setSearchRadiusMeters] = useState<number>(5000);
  const [radiusFilterApplied, setRadiusFilterApplied] =
    useState<boolean>(false);
  const [locatingGps, setLocatingGps] = useState<boolean>(false);

  const [searchCenter, setSearchCenter] = useState<LatLngPoint>({
    lat: 33.5731,
    lng: -7.5898,
  });
  const [appliedCenter, setAppliedCenter] = useState<LatLngPoint>({
    lat: 33.5731,
    lng: -7.5898,
  });
  const [appliedRadiusMeters, setAppliedRadiusMeters] = useState<number>(5000);
  const [appliedQuery, setAppliedQuery] = useState<string>('');

  // Interactive Leaflet map refs
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<LeafletMapInstance | null>(null);
  const circleLayerRef = useRef<LeafletCircleInstance | null>(null);
  const centerMarkerRef = useRef<LeafletMarkerInstance | null>(null);
  const restaurantMarkersRef = useRef<LeafletMarkerInstance[]>([]);
  const [leafletReady, setLeafletReady] = useState<boolean>(false);

  // Client & profile modal state
  const [clientUserId, setClientUserId] = useState<string | null>(null);
  const [clientRecordId, setClientRecordId] = useState<string | null>(null);
  const [customerName, setCustomerName] = useState<string>('');
  const [customerPhone, setCustomerPhone] = useState<string>('');
  const [profileModalOpen, setProfileModalOpen] = useState<boolean>(false);
  const [savingProfile, setSavingProfile] = useState<boolean>(false);

  // Offers modal state
  const [offersRestaurant, setOffersRestaurant] = useState<RestaurantRow | null>(
    null
  );

  // Booking modal state
  const [bookingRestaurant, setBookingRestaurant] =
    useState<RestaurantRow | null>(null);
  const [bookingDate, setBookingDate] = useState<string>(getTodayIso());
  const [bookingTime, setBookingTime] = useState<string>('19:30');
  const [bookingGuests, setBookingGuests] = useState<number>(2);
  const [bookingNote, setBookingNote] = useState<string>('');
  const [submittingBooking, setSubmittingBooking] = useState<boolean>(false);

  const [banner, setBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const t = DICTIONARY[lang];
  const rtl = lang === 'ar';

  const formatDistance = useCallback(
    (meters: number | null) => {
      if (meters === null) return null;
      if (meters < 1000) return `${meters} ${t.metersAway}`;
      const km = meters / 1000;
      const formatted = Number.isInteger(km) ? String(km) : km.toFixed(1);
      return `${formatted} ${t.kmAway}`;
    },
    [t.metersAway, t.kmAway]
  );

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
    window.setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  // Load Leaflet CSS & JS
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.L) {
      setLeafletReady(true);
      return;
    }

    if (!document.querySelector('link[data-leaflet-css="true"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
      link.setAttribute('data-leaflet-css', 'true');
      document.head.appendChild(link);
    }

    const existingScript = document.querySelector(
      'script[data-leaflet-js="true"]'
    ) as HTMLScriptElement | null;
    if (existingScript) {
      existingScript.addEventListener('load', () => setLeafletReady(true));
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
    script.async = true;
    script.setAttribute('data-leaflet-js', 'true');
    script.onload = () => setLeafletReady(true);
    document.body.appendChild(script);
  }, []);

  // Load saved language, theme & client profile
  useEffect(() => {
    try {
      const savedLang = localStorage.getItem(STORAGE_LANG_KEY);
      if (isValidLang(savedLang)) setLang(savedLang);

      const savedTheme = localStorage.getItem('theme');
      if (savedTheme === 'light' || savedTheme === 'dark') setTheme(savedTheme);

      const savedProfile = localStorage.getItem(STORAGE_CLIENT_PROFILE_KEY);
      if (savedProfile) {
        const parsed = JSON.parse(savedProfile) as {
          full_name?: string;
          mobile_number?: string;
        };
        if (parsed.full_name) setCustomerName(parsed.full_name);
        if (parsed.mobile_number) setCustomerPhone(parsed.mobile_number);
      }
    } catch {
      // ignore
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    (async () => {
      try {
        const { data: authData } = await supabase.auth.getUser();
        const uid = authData?.user?.id || null;
        if (!uid) return;
        setClientUserId(uid);

        const { data: clientRow } = await supabase
          .from('clients')
          .select('id, user_id, full_name, mobile_number, preferred_language')
          .eq('user_id', uid)
          .maybeSingle();

        if (clientRow) {
          setClientRecordId(String(clientRow.id));
          if (clientRow.full_name) setCustomerName(String(clientRow.full_name));
          if (clientRow.mobile_number)
            setCustomerPhone(String(clientRow.mobile_number));
          if (isValidLang(clientRow.preferred_language)) {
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
        }
      } catch {
        // ignore
      }
    })();
  }, []);

  const handleToggleTheme = () => {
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

  const handleLogout = async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    router.push('/');
  };

  const loadRestaurants = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setLoadingRestaurants(true);
    try {
      const { data, error } = await supabase
        .from('restaurants')
        .select(
          'id, name, slug, logo_url, currency_code, is_active, working_hours, country_code, timezone, google_maps_url, latitude, longitude'
        )
        .eq('is_active', true)
        .order('name', { ascending: true });

      if (error) throw error;

      const list = (data ?? []) as RestaurantRow[];
      setRestaurants(list);

      const firstCoord = list
        .map((r) =>
          typeof r.latitude === 'number' && typeof r.longitude === 'number'
            ? { lat: r.latitude, lng: r.longitude }
            : parseCoordsFromMapsUrl(r.google_maps_url)
        )
        .find((c): c is LatLngPoint => Boolean(c));

      if (firstCoord) {
        setSearchCenter(firstCoord);
        setAppliedCenter(firstCoord);
      }
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.gpsRequiredError
      );
    } finally {
      setLoadingRestaurants(false);
    }
  }, [notify, t.gpsRequiredError]);

  useEffect(() => {
    loadRestaurants();
  }, [loadRestaurants]);

  const handleNearMeClick = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      notify('error', t.gpsUnavailableError);
      return;
    }

    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setSearchCenter(coords);
        setAppliedCenter(coords);
        setAppliedRadiusMeters(searchRadiusMeters);
        setAppliedQuery(searchQuery);
        setRadiusFilterApplied(true);
        setLocatingGps(false);
        if (mapInstanceRef.current) {
          mapInstanceRef.current.setView([coords.lat, coords.lng], 14);
        }
      },
      () => {
        setLocatingGps(false);
        notify('error', t.gpsRequiredError);
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  };

  // Search button: fetches fresh restaurants from DB and applies exact selected range & point
  const handleSearchClick = async () => {
    const supabase = getSupabaseClient();
    setLoadingRestaurants(true);
    try {
      if (supabase) {
        const { data, error } = await supabase
          .from('restaurants')
          .select(
            'id, name, slug, logo_url, currency_code, is_active, working_hours, country_code, timezone, google_maps_url, latitude, longitude'
          )
          .eq('is_active', true)
          .order('name', { ascending: true });

        if (error) throw error;
        setRestaurants((data ?? []) as RestaurantRow[]);
      }

      setAppliedCenter(searchCenter);
      setAppliedRadiusMeters(searchRadiusMeters);
      setAppliedQuery(searchQuery);
      setRadiusFilterApplied(true);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.gpsRequiredError
      );
    } finally {
      setLoadingRestaurants(false);
    }
  };

  const restaurantsWithMetrics = useMemo(() => {
    const refPoint = radiusFilterApplied ? appliedCenter : searchCenter;
    return restaurants.map((r) => {
      const coords =
        typeof r.latitude === 'number' && typeof r.longitude === 'number'
          ? { lat: r.latitude, lng: r.longitude }
          : parseCoordsFromMapsUrl(r.google_maps_url);

      const distanceMeters = coords ? haversineMeters(refPoint, coords) : null;

      return {
        ...r,
        coords,
        distanceMeters,
        openNow: isOpenNow(r.working_hours),
      };
    });
  }, [restaurants, radiusFilterApplied, appliedCenter, searchCenter]);

  const filteredRestaurants = useMemo(() => {
    const activeQuery = (radiusFilterApplied ? appliedQuery : searchQuery)
      .trim()
      .toLowerCase();

    return restaurantsWithMetrics
      .filter((r) => {
        const textMatch =
          !activeQuery ||
          r.name.toLowerCase().includes(activeQuery) ||
          (r.slug || '').toLowerCase().includes(activeQuery) ||
          r.country_code.toLowerCase().includes(activeQuery);

        if (!textMatch) return false;

        if (radiusFilterApplied) {
          return (
            r.distanceMeters !== null && r.distanceMeters <= appliedRadiusMeters
          );
        }

        return true;
      })
      .sort((a, b) => {
        if (a.distanceMeters === null && b.distanceMeters === null) return 0;
        if (a.distanceMeters === null) return 1;
        if (b.distanceMeters === null) return -1;
        return a.distanceMeters - b.distanceMeters;
      });
  }, [
    restaurantsWithMetrics,
    radiusFilterApplied,
    appliedQuery,
    searchQuery,
    appliedRadiusMeters,
  ]);

  // Render & sync Leaflet map
  useEffect(() => {
    if (!leafletReady || !mapContainerRef.current || !window.L) return;

    const L = window.L;
    if (!mapInstanceRef.current) {
      const map = L.map(mapContainerRef.current, {
        center: [searchCenter.lat, searchCenter.lng],
        zoom: 13,
        zoomControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap',
        maxZoom: 19,
      }).addTo(map);

      map.on('click', (e) => {
        setSearchCenter({ lat: e.latlng.lat, lng: e.latlng.lng });
      });

      mapInstanceRef.current = map;
    }

    const map = mapInstanceRef.current;

    if (!centerMarkerRef.current) {
      centerMarkerRef.current = L.circleMarker(
        [searchCenter.lat, searchCenter.lng],
        {
          radius: 8,
          color: '#ffffff',
          fillColor: '#4f46e5',
          fillOpacity: 1,
          weight: 2,
        }
      ).addTo(map);
    } else {
      centerMarkerRef.current.setLatLng([searchCenter.lat, searchCenter.lng]);
    }

    if (!circleLayerRef.current) {
      circleLayerRef.current = L.circle([searchCenter.lat, searchCenter.lng], {
        radius: searchRadiusMeters,
        color: '#6366f1',
        fillColor: '#6366f1',
        fillOpacity: 0.14,
        weight: 2,
      }).addTo(map);
    } else {
      circleLayerRef.current.setLatLng([searchCenter.lat, searchCenter.lng]);
      circleLayerRef.current.setRadius(searchRadiusMeters);
    }

    restaurantMarkersRef.current.forEach((m) => m.remove());
    restaurantMarkersRef.current = [];

    filteredRestaurants.forEach((r) => {
      if (!r.coords) return;
      const distText = formatDistance(r.distanceMeters);
      const marker = L.circleMarker([r.coords.lat, r.coords.lng], {
        radius: 6,
        color: '#ffffff',
        fillColor: '#10b981',
        fillOpacity: 0.95,
        weight: 2,
      })
        .addTo(map)
        .bindPopup(
          `<strong>${r.name}</strong>${distText ? `<br/>${distText}` : ''}`
        );
      restaurantMarkersRef.current.push(marker);
    });
  }, [
    leafletReady,
    searchCenter,
    searchRadiusMeters,
    filteredRestaurants,
    formatDistance,
  ]);

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      try {
        localStorage.setItem(STORAGE_LANG_KEY, lang);
        localStorage.setItem(
          STORAGE_CLIENT_PROFILE_KEY,
          JSON.stringify({
            full_name: customerName.trim(),
            mobile_number: customerPhone.trim(),
          })
        );
      } catch {
        // ignore
      }

      const supabase = getSupabaseClient();
      if (supabase && clientUserId) {
        const { data } = await supabase
          .from('clients')
          .upsert(
            {
              user_id: clientUserId,
              full_name: customerName.trim() || null,
              mobile_number: customerPhone.trim() || null,
              preferred_language: lang,
            },
            { onConflict: 'user_id' }
          )
          .select('id')
          .maybeSingle();

        if (data?.id) setClientRecordId(String(data.id));
      }

      setProfileModalOpen(false);
      notify('success', t.profileSaved);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleConfirmBooking = async (e: FormEvent) => {
    e.preventDefault();
    if (!bookingRestaurant) return;

    if (
      !customerName.trim() ||
      !customerPhone.trim() ||
      !bookingDate ||
      !bookingTime
    ) {
      notify('error', t.fillRequiredFields);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSubmittingBooking(true);
    try {
      const reservedAtIso = new Date(
        `${bookingDate}T${bookingTime}:00`
      ).toISOString();

      const { error } = await supabase.from('reservations').insert({
        restaurant_id: bookingRestaurant.id,
        client_id: clientRecordId || null,
        guest_name: customerName.trim(),
        guest_phone: customerPhone.trim(),
        party_size: Math.max(1, Number(bookingGuests) || 2),
        reserved_at: reservedAtIso,
        status: 'pending',
        notes: bookingNote.trim() || null,
      });

      if (error) throw error;

      try {
        localStorage.setItem(
          STORAGE_CLIENT_PROFILE_KEY,
          JSON.stringify({
            full_name: customerName.trim(),
            mobile_number: customerPhone.trim(),
          })
        );
      } catch {
        // ignore
      }

      setBookingNote('');
      setBookingRestaurant(null);
      notify('success', t.reservationSuccess);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.fillRequiredFields
      );
    } finally {
      setSubmittingBooking(false);
    }
  };

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      lang={lang}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } min-h-dvh w-full bg-[rgb(var(--bg))] text-[rgb(var(--fg))] flex justify-center`}
    >
      <style>{`
        :root { --bg:241 244 249; --panel:255 255 255; --panel-2:245 247 251; --fg:12 15 24; --muted:95 103 118; --line:0 0 0; }
        .dark { --bg:6 8 13; --panel:13 16 25; --panel-2:19 23 36; --fg:244 246 250; --muted:152 161 178; --line:255 255 255; }
      `}</style>

      {/* PHONE-ONLY CONTAINER */}
      <div className="w-full max-w-[430px] min-h-dvh bg-[rgb(var(--bg))] border-x border-[rgb(var(--line)/0.08)] flex flex-col relative shadow-2xl">
        {/* TOP BAR */}
        <header className="sticky top-0 z-30 bg-[rgb(var(--panel)/0.96)] backdrop-blur-xl border-b border-[rgb(var(--line)/0.08)] px-3.5 pt-3 pb-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white shrink-0 shadow-md shadow-indigo-600/25">
                <UtensilsCrossed className="w-4 h-4" aria-hidden />
              </div>
              <h1 className="text-sm font-black truncate">{t.appTitle}</h1>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setProfileModalOpen(true)}
                aria-label={t.profileModalTitle}
                title={t.profileModalTitle}
                className="w-8 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center text-[rgb(var(--fg))] hover:border-indigo-500/50 transition cursor-pointer"
              >
                <User className="w-4 h-4 text-indigo-400" aria-hidden />
              </button>

              <button
                type="button"
                onClick={handleToggleTheme}
                aria-label={t.themeLabel}
                title={t.themeLabel}
                className="w-8 h-8 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer"
              >
                {theme === 'dark' ? (
                  <Sun className="w-4 h-4" aria-hidden />
                ) : (
                  <Moon className="w-4 h-4" aria-hidden />
                )}
              </button>

              <button
                type="button"
                onClick={handleLogout}
                aria-label={t.logoutLabel}
                title={t.logoutLabel}
                className="w-8 h-8 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center text-rose-400 hover:bg-rose-500/20 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                className="w-4 h-4 text-[rgb(var(--muted))] absolute top-1/2 -translate-y-1/2 start-3 pointer-events-none"
                aria-hidden
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchQuery(val);
                  if (!radiusFilterApplied) setAppliedQuery(val);
                }}
                placeholder={t.searchPlaceholder}
                className="w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl ps-9 pe-8 py-2 text-xs font-semibold text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/70 focus:outline-none focus:border-indigo-500/60"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setAppliedQuery('');
                  }}
                  aria-label="Clear search"
                  className="absolute top-1/2 -translate-y-1/2 end-2.5 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleNearMeClick}
              disabled={locatingGps}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-black transition cursor-pointer shrink-0 shadow-md shadow-indigo-600/25 disabled:opacity-60"
            >
              {locatingGps ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
              ) : (
                <Navigation className="w-3.5 h-3.5" aria-hidden />
              )}
              <span className="max-w-[116px] truncate">
                {locatingGps ? t.locating : t.nearMe}
              </span>
            </button>
          </div>
        </header>

        {/* MAIN CONTENT */}
        <main className="flex-1 px-3.5 py-3.5 pb-8 space-y-4">
          {banner && (
            <div
              role="status"
              className={`flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-bold border ${
                banner.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/25 text-rose-400'
              }`}
            >
              {banner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
              )}
              <span className="break-words">{banner.text}</span>
            </div>
          )}

          {/* MAP + RANGE SLIDER (100m -> 50km) + SEARCH BUTTON */}
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 space-y-3 shadow-sm">
            <div className="flex items-center gap-1.5 text-[11px] text-[rgb(var(--muted))] font-bold">
              <Crosshair
                className="w-3.5 h-3.5 text-indigo-400 shrink-0"
                aria-hidden
              />
              <span className="truncate">{t.mapPickHint}</span>
            </div>

            <div
              ref={mapContainerRef}
              className="w-full h-48 rounded-xl overflow-hidden border border-[rgb(var(--line)/0.12)] bg-[rgb(var(--panel-2))] z-10"
            />

            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-black">
                  <SlidersHorizontal
                    className="w-3.5 h-3.5 text-indigo-400"
                    aria-hidden
                  />
                  <span>{t.rangeLabel}:</span>
                  <span className="text-indigo-400 tabular-nums">
                    {formatDistance(searchRadiusMeters)}
                  </span>
                </span>
                <span className="text-[10px] font-bold text-[rgb(var(--muted))] tabular-nums">
                  {t.rangeHint}
                </span>
              </div>

              <input
                type="range"
                min={MIN_RADIUS_METERS}
                max={MAX_RADIUS_METERS}
                step={100}
                value={searchRadiusMeters}
                onChange={(e) => setSearchRadiusMeters(Number(e.target.value))}
                aria-label={t.rangeLabel}
                className="w-full accent-indigo-600 cursor-pointer"
              />

              <div className="flex items-center justify-between text-[10px] font-bold text-[rgb(var(--muted))] tabular-nums">
                <span>100 {t.metersAway}</span>
                <span>50 {t.kmAway}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="text-[11px] text-[rgb(var(--muted))] font-semibold truncate tabular-nums">
                {t.searchPointLabel}: {searchCenter.lat.toFixed(4)},{' '}
                {searchCenter.lng.toFixed(4)}
              </span>

              <button
                type="button"
                onClick={handleSearchClick}
                disabled={loadingRestaurants}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer shrink-0 shadow-md shadow-indigo-600/25 disabled:opacity-60"
              >
                {loadingRestaurants ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                ) : (
                  <Search className="w-3.5 h-3.5" aria-hidden />
                )}
                <span>{t.searchAreaBtn}</span>
              </button>
            </div>
          </div>

          {/* RESTAURANTS CARDS */}
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className="text-xs font-black text-[rgb(var(--muted))] uppercase tracking-wider">
              {t.appTitle}
            </span>
            <span className="text-[11px] font-bold text-[rgb(var(--muted))] tabular-nums">
              {filteredRestaurants.length} {t.foundInRange}
            </span>
          </div>

          {loadingRestaurants ? (
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-8 flex items-center justify-center gap-2 text-xs font-bold text-[rgb(var(--muted))]">
              <Loader2
                className="w-4 h-4 animate-spin text-indigo-400"
                aria-hidden
              />
              <span>{t.locating}</span>
            </div>
          ) : filteredRestaurants.length === 0 ? (
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-8 text-center text-xs text-[rgb(var(--muted))]">
              {t.noRestaurantsFound}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredRestaurants.map((rest) => {
                const distLabel = formatDistance(rest.distanceMeters);
                return (
                  <article
                    key={rest.id}
                    className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3.5 space-y-3"
                  >
                    {/* REAL RESTAURANT LOGO + REAL NAME */}
                    <div className="flex items-center gap-3 min-w-0">
                      {rest.logo_url ? (
                        <img
                          src={rest.logo_url}
                          alt={rest.name}
                          className="w-12 h-12 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                          <UtensilsCrossed
                            className="w-5 h-5 text-indigo-400"
                            aria-hidden
                          />
                        </div>
                      )}

                      <div className="min-w-0 flex-1 space-y-1">
                        <h2 className="text-sm font-black truncate">
                          {rest.name}
                        </h2>
                        <div className="flex flex-wrap items-center gap-1.5">
                          {distLabel && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-[10px] font-black tabular-nums">
                              <MapPin className="w-3 h-3" aria-hidden />
                              <span>
                                {t.nearbyBadge} • {distLabel}
                              </span>
                            </span>
                          )}
                          {rest.openNow !== null && (
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold ${
                                rest.openNow
                                  ? 'bg-indigo-500/15 text-indigo-400'
                                  : 'bg-rose-500/15 text-rose-400'
                              }`}
                            >
                              <Clock className="w-3 h-3" aria-hidden />
                              <span>{rest.openNow ? t.openNow : t.closedNow}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* SINGLE ROW: BOOK + VIEW MENU + VIEW OFFERS */}
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setBookingRestaurant(rest)}
                        className="py-2 px-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-black transition cursor-pointer inline-flex items-center justify-center gap-1 min-w-0"
                      >
                        <CalendarPlus
                          className="w-3.5 h-3.5 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">{t.bookBtn}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          window.open(
                            `/restaurant-menu/${encodeURIComponent(rest.id)}`,
                            '_blank',
                            'noopener,noreferrer'
                          );
                        }}
                        className="py-2 px-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-[11px] font-bold transition cursor-pointer inline-flex items-center justify-center gap-1 min-w-0"
                      >
                        <BookOpen
                          className="w-3.5 h-3.5 text-indigo-400 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">{t.viewMenu}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setOffersRestaurant(rest)}
                        className="py-2 px-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-amber-500/40 text-[11px] font-bold transition cursor-pointer inline-flex items-center justify-center gap-1 min-w-0"
                      >
                        <Tag
                          className="w-3.5 h-3.5 text-amber-400 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">{t.viewOffers}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      </div>

      {/* PROFILE MODAL */}
      {profileModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3.5"
          onClick={() => setProfileModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-sm w-full p-5 relative shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setProfileModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <h3 className="text-base font-black">{t.profileModalTitle}</h3>

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1">
                  <Globe className="w-3.5 h-3.5 text-indigo-400" aria-hidden />
                  <span>{t.languageLabel}</span>
                </label>
                <select
                  value={lang}
                  onChange={(e) => setLang(e.target.value as LangCode)}
                  className={inputCls}
                >
                  {LANG_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                  {t.guestName}
                </label>
                <input
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1">
                  <Phone className="w-3.5 h-3.5 text-indigo-400" aria-hidden />
                  <span>{t.guestPhone}</span>
                </label>
                <input
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className={inputCls}
                />
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {savingProfile && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                )}
                <span>{t.saveProfile}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* VIEW OFFERS MODAL */}
      {offersRestaurant && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3.5"
          onClick={() => setOffersRestaurant(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-sm w-full max-h-[88dvh] overflow-y-auto p-5 relative shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setOffersRestaurant(null)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="pe-8">
              <h3 className="text-base font-black">{t.offersModalTitle}</h3>
              <p className="text-xs text-[rgb(var(--muted))] font-bold truncate">
                {offersRestaurant.name}
              </p>
            </div>

            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-black text-amber-400">
                <Sparkles className="w-3.5 h-3.5" aria-hidden />
                <span>{t.discountsSection}</span>
              </div>

              <div className="p-3 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] space-y-0.5">
                <div className="text-xs font-black">{t.discount1Title}</div>
                <p className="text-[11px] text-[rgb(var(--muted))]">
                  {t.discount1Desc}
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] space-y-0.5">
                <div className="text-xs font-black">{t.discount2Title}</div>
                <p className="text-[11px] text-[rgb(var(--muted))]">
                  {t.discount2Desc}
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-400">
                <Gift className="w-3.5 h-3.5" aria-hidden />
                <span>{t.rewardsSection}</span>
              </div>

              <div className="p-3 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] space-y-0.5">
                <div className="text-xs font-black">{t.reward1Title}</div>
                <p className="text-[11px] text-[rgb(var(--muted))]">
                  {t.reward1Desc}
                </p>
              </div>

              <div className="p-3 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] space-y-0.5">
                <div className="text-xs font-black">{t.reward2Title}</div>
                <p className="text-[11px] text-[rgb(var(--muted))]">
                  {t.reward2Desc}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* BOOKING MODAL WITH RESTAURANT LOGO + REAL NAME */}
      {bookingRestaurant && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3.5"
          onClick={() => setBookingRestaurant(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-sm w-full max-h-[90dvh] overflow-y-auto p-5 relative shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setBookingRestaurant(null)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="pe-8 flex items-center gap-3 min-w-0">
              {bookingRestaurant.logo_url ? (
                <img
                  src={bookingRestaurant.logo_url}
                  alt={bookingRestaurant.name}
                  className="w-11 h-11 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
                />
              ) : (
                <div className="w-11 h-11 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                  <UtensilsCrossed
                    className="w-5 h-5 text-indigo-400"
                    aria-hidden
                  />
                </div>
              )}

              <div className="min-w-0">
                <h3 className="text-base font-black truncate">
                  {t.bookingModalTitle}
                </h3>
                <p className="text-xs text-[rgb(var(--muted))] font-bold truncate">
                  {bookingRestaurant.name}
                </p>
              </div>
            </div>

            <form onSubmit={handleConfirmBooking} className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                  {t.guestName}
                </label>
                <input
                  required
                  type="text"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                  {t.guestPhone}
                </label>
                <input
                  required
                  type="tel"
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    {t.dateLabel}
                  </label>
                  <input
                    required
                    type="date"
                    value={bookingDate}
                    onChange={(e) => setBookingDate(e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    {t.timeLabel}
                  </label>
                  <input
                    required
                    type="time"
                    value={bookingTime}
                    onChange={(e) => setBookingTime(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                  {t.guestsCount}
                </label>
                <input
                  required
                  type="number"
                  min={1}
                  max={50}
                  value={bookingGuests}
                  onChange={(e) =>
                    setBookingGuests(Math.max(1, Number(e.target.value)))
                  }
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                  {t.noteLabel}
                </label>
                <textarea
                  rows={2}
                  value={bookingNote}
                  onChange={(e) => setBookingNote(e.target.value)}
                  placeholder={t.notePlaceholder}
                  className={inputCls}
                />
              </div>

              <button
                type="submit"
                disabled={submittingBooking}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-black cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {submittingBooking && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                )}
                <span>{t.submitReservation}</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}