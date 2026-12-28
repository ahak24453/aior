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
  KeyRound,
  Eye,
  EyeOff,
  Languages,
  Printer,
} from 'lucide-react';
import MenuImageUploader from '@/components/MenuImageUploader';
import type { ParsedCoords } from '@/lib/googleMaps';
import {
  dispatchOrderTickets,
  type PrinterConfigPayload,
} from '@/lib/print-client';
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

type DbLangCode = AppLanguage;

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

type PrinterSection = 'kitchen' | 'bar' | 'cashier' | 'grill' | 'bakery';
type PrinterConnectionType = 'tcp' | 'usb' | 'network_share';
type BillAudience = 'none' | 'cashier' | 'waiter' | 'both';

interface PrinterFormItem {
  id: string;
  isNew: boolean;
  name: string;
  section: PrinterSection;
  connection_type: PrinterConnectionType;
  host: string;
  port: string;
  system_printer_name: string;
  paper_width_mm: '58' | '80';
  chars_per_line: string;
  encoding: string;
  cut_paper: boolean;
  is_active: boolean;
  is_default_for_section: boolean;
  prints_bills: boolean;
  bill_audience: BillAudience;
}

interface RestaurantPrinterRow {
  id: string;
  restaurant_id: string;
  name: string;
  section: PrinterSection;
  connection_type: PrinterConnectionType;
  host: string | null;
  port: number;
  system_printer_name: string | null;
  paper_width_mm: number;
  chars_per_line: number;
  encoding: string;
  cut_paper: boolean;
  is_active: boolean;
  is_default_for_section: boolean;
  prints_bills?: boolean | null;
  bill_audience?: BillAudience | null;
}

interface RestaurantRow extends RestaurantSubscriptionInput {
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
  edit_void_password: string;
  updated_at?: string;
}

const STORAGE_BUCKET = 'restaurant-media';
const LOGO_FOLDER = 'logos';
const DEFAULT_EDIT_VOID_PASSWORD = '1234';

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

const PRINTER_SECTIONS: { value: PrinterSection; label: string }[] = [
  { value: 'kitchen', label: 'Kitchen' },
  { value: 'bar', label: 'Bar' },
  { value: 'cashier', label: 'Cashier' },
  { value: 'grill', label: 'Grill' },
  { value: 'bakery', label: 'Bakery' },
];

const PRINTER_CONNECTIONS: { value: PrinterConnectionType; label: string }[] = [
  { value: 'tcp', label: 'TCP / Network (IP:Port)' },
  { value: 'usb', label: 'USB Local Printer' },
  { value: 'network_share', label: 'Network Share' },
];

const BILL_AUDIENCES: { value: Exclude<BillAudience, 'none'>; label: string }[] = [
  { value: 'cashier', label: 'Cashier' },
  { value: 'waiter', label: 'Waiter' },
  { value: 'both', label: 'Both (Cashier & Waiter)' },
];

const PRINTER_ENCODINGS = ['CP864', 'PC858', 'UTF-8', 'CP1256', 'CP437'];

const LANGUAGE_LABELS: Record<DbLangCode, string> = {
  ar: 'Arabic (AR)',
  en: 'English (EN)',
  fr: 'French (FR)',
  es: 'Spanish (ES)',
  ru: 'Russian (RU)',
};

const SETTINGS_TEXT = {
  back: 'Back',
  loading: 'Loading...',
  themeToggle: 'Toggle theme',
  pageTitle: 'Restaurant Settings',
  zoomIn: 'Zoom in',
  zoomOut: 'Zoom out',
  showPassword: 'Show',
  hidePassword: 'Hide',
  restaurantIdentity: 'Restaurant Identity',
  restaurantName: 'Restaurant Name',
  restaurantNamePlaceholder: 'Enter restaurant name',
  preferredLanguage: 'Preferred Language',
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
  printersSection: 'Printers Settings',
  printersHint:
    'Configure receipt & kitchen printers (TCP host/port or USB/network share name).',
  addPrinter: 'Add Printer',
  savePrinters: 'Save Printers',
  savingPrinters: 'Saving printers...',
  testPrinter: 'Test Printer',
  testingPrinter: 'Testing...',
  printerTestOk: 'Test ticket sent successfully.',
  printersEmpty: 'No printers configured yet. Click "Add Printer" to create one.',
  printerName: 'Printer Name',
  printerNamePlaceholder: 'e.g. Kitchen Main',
  printerSection: 'Section',
  printerConnection: 'Connection Type',
  printerHost: 'Host / IP',
  printerHostPlaceholder: '192.168.1.50',
  printerPort: 'Port',
  printerSystemName: 'System Printer Name',
  printerSystemNamePlaceholder: 'EPSON_TM_T88V',
  printerPaperWidth: 'Paper Width (mm)',
  printerCharsPerLine: 'Chars / Line',
  printerEncoding: 'Encoding',
  printerCutPaper: 'Auto Cut',
  printerActive: 'Active',
  printerDefaultSection: 'Default for Section',
  printerPrintsBills: 'Prints Bills',
  printerBillAudience: 'Bill Recipient',
  removePrinter: 'Remove',
  printerValidationName: 'Please enter a name for every printer.',
  printerValidationTcp: 'TCP printers require a valid host/IP and port greater than 0.',
  printerValidationSystem:
    'USB and Network Share printers require a system printer name.',
  printerValidationPaper: 'Paper width must be 58 or 80 mm.',
  printersSavedSuccess: 'Printers saved to database.',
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
} as const;

const DAY_LABELS: Record<WeekDayKey, string> = {
  monday: 'Monday',
  tuesday: 'Tuesday',
  wednesday: 'Wednesday',
  thursday: 'Thursday',
  friday: 'Friday',
  saturday: 'Saturday',
  sunday: 'Sunday',
};

const COUNTRIES: {
  code: string;
  name: string;
  defaultCurrency: string;
  defaultTimezone: string;
}[] = [
  { code: 'US', name: 'United States', defaultCurrency: 'USD', defaultTimezone: 'America/New_York' },
  { code: 'GB', name: 'United Kingdom', defaultCurrency: 'GBP', defaultTimezone: 'Europe/London' },
  { code: 'FR', name: 'France', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Paris' },
  { code: 'ES', name: 'Spain', defaultCurrency: 'EUR', defaultTimezone: 'Europe/Madrid' },
  { code: 'RU', name: 'Russia', defaultCurrency: 'RUB', defaultTimezone: 'Europe/Moscow' },
  { code: 'PE', name: 'Peru', defaultCurrency: 'PEN', defaultTimezone: 'America/Lima' },
  { code: 'MA', name: 'Morocco', defaultCurrency: 'MAD', defaultTimezone: 'Africa/Casablanca' },
  { code: 'SA', name: 'Saudi Arabia', defaultCurrency: 'SAR', defaultTimezone: 'Asia/Riyadh' },
  { code: 'AE', name: 'UAE', defaultCurrency: 'AED', defaultTimezone: 'Asia/Dubai' },
  { code: 'EG', name: 'Egypt', defaultCurrency: 'EGP', defaultTimezone: 'Africa/Cairo' },
  { code: 'QA', name: 'Qatar', defaultCurrency: 'QAR', defaultTimezone: 'Asia/Qatar' },
  { code: 'KW', name: 'Kuwait', defaultCurrency: 'KWD', defaultTimezone: 'Asia/Kuwait' },
  { code: 'JO', name: 'Jordan', defaultCurrency: 'JOD', defaultTimezone: 'Asia/Amman' },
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

function createEntityId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `id_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createEmptyPrinter(): PrinterFormItem {
  return {
    id: createEntityId(),
    isNew: true,
    name: '',
    section: 'kitchen',
    connection_type: 'tcp',
    host: '',
    port: '9100',
    system_printer_name: '',
    paper_width_mm: '80',
    chars_per_line: '48',
    encoding: 'CP864',
    cut_paper: true,
    is_active: true,
    is_default_for_section: false,
    prints_bills: false,
    bill_audience: 'none',
  };
}

function mapPrinterRowToForm(row: RestaurantPrinterRow): PrinterFormItem {
  const width: '58' | '80' = row.paper_width_mm === 58 ? '58' : '80';
  const rawAudience = row.bill_audience;
  const printsBills =
    typeof row.prints_bills === 'boolean'
      ? row.prints_bills
      : rawAudience === 'cashier' ||
        rawAudience === 'waiter' ||
        rawAudience === 'both' ||
        row.section === 'cashier';

  const billAudience: BillAudience = printsBills
    ? rawAudience === 'cashier' ||
      rawAudience === 'waiter' ||
      rawAudience === 'both'
      ? rawAudience
      : 'cashier'
    : 'none';

  return {
    id: row.id,
    isNew: false,
    name: row.name ?? '',
    section: row.section ?? 'kitchen',
    connection_type: row.connection_type ?? 'tcp',
    host: row.host ?? '',
    port: String(row.port ?? 9100),
    system_printer_name: row.system_printer_name ?? '',
    paper_width_mm: width,
    chars_per_line: String(row.chars_per_line ?? (width === '58' ? 32 : 48)),
    encoding: row.encoding || 'CP864',
    cut_paper: Boolean(row.cut_paper),
    is_active: Boolean(row.is_active),
    is_default_for_section: Boolean(row.is_default_for_section),
    prints_bills: printsBills,
    bill_audience: billAudience,
  };
}

function validatePrinterForm(
  p: PrinterFormItem,
  t: typeof SETTINGS_TEXT
): string | null {
  if (!p.name.trim()) return t.printerValidationName;
  const paperNum = Number(p.paper_width_mm);
  if (paperNum !== 58 && paperNum !== 80) return t.printerValidationPaper;
  if (p.connection_type === 'tcp') {
    const portNum = Number(p.port);
    if (!p.host.trim() || !Number.isInteger(portNum) || portNum <= 0) {
      return t.printerValidationTcp;
    }
  } else if (!p.system_printer_name.trim()) {
    return t.printerValidationSystem;
  }
  return null;
}

function mapPrinterFormToPayload(p: PrinterFormItem): PrinterConfigPayload {
  const isTcp = p.connection_type === 'tcp';
  const paperNum: 58 | 80 = p.paper_width_mm === '58' ? 58 : 80;
  const charsNum = Math.max(
    16,
    Math.min(120, Number(p.chars_per_line) || (paperNum === 58 ? 32 : 48))
  );
  const portNum = Math.max(1, Math.min(65535, Number(p.port) || 9100));

  return {
    id: p.id,
    name: p.name.trim(),
    section: p.section,
    connection_type: p.connection_type,
    host: isTcp ? p.host.trim() : null,
    port: isTcp ? portNum : 9100,
    system_printer_name: !isTcp ? p.system_printer_name.trim() : null,
    paper_width_mm: paperNum,
    chars_per_line: charsNum,
    encoding: p.encoding || 'CP864',
    cut_paper: Boolean(p.cut_paper),
    is_active: Boolean(p.is_active),
    is_default_for_section: Boolean(p.is_default_for_section),
  };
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

  const t = SETTINGS_TEXT;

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

  const supabase = useMemo(() => getSupabaseClient(), []);
  useIdleSessionGuard(supabase, activeRestaurantId || undefined);

  const paymentHref = useMemo(
    () =>
      activeRestaurantId
        ? `/admin/${encodeURIComponent(activeRestaurantId)}/payment`
        : '/admin',
    [activeRestaurantId]
  );

  const [mounted, setMounted] = useState(false);
  const [graceModalOpen, setGraceModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [restaurantRow, setRestaurantRow] = useState<RestaurantRow | null>(null);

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

  const [printers, setPrinters] = useState<PrinterFormItem[]>([]);
  const [supportsBillColumns, setSupportsBillColumns] = useState(true);
  const [savingPrinters, setSavingPrinters] = useState(false);
  const [removingPrinterId, setRemovingPrinterId] = useState<string | null>(null);
  const [testingPrinterId, setTestingPrinterId] = useState<string | null>(null);
  const [printerTestStatus, setPrinterTestStatus] = useState<
    Record<string, { ok: boolean; text: string }>
  >({});
  const [printerFeedback, setPrinterFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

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

  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const langState = useManagedLanguage({
    supabase: supabase as SupabaseLikeClient | null,
    target: { scope: 'restaurant', recordId: activeRestaurantId || null },
    initialDbLanguage: restaurantRow?.preferred_language ?? DEFAULT_LANGUAGE,
    askAdminOnOpen: false,
    syncDocument: true,
    syncGoogleTranslateCookie: true,
  });

  const effectiveLang = langState.language;
  const dir = langState.dir;
  const isRtl = dir === 'rtl';
  const activeMapCenter: ParsedCoords = coords ?? DEFAULT_COORDS;

  const subEval = useMemo(
    () =>
      evaluateSubscription(restaurantRow, {
        now: nowMs,
        lockOnSuspended: true,
      }),
    [restaurantRow, nowMs]
  );

  const subscriptionLocked = subEval.isLocked;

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
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!graceModalOpen) return;
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setGraceModalOpen(false);
    };
    window.addEventListener('keydown', onEsc);
    return () => window.removeEventListener('keydown', onEsc);
  }, [graceModalOpen]);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  }, []);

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

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    try {
      await performFullSessionCleanupAndLogout(
        supabase,
        buildHomeRedirectUrl('logout', activeRestaurantId || undefined)
      );
    } finally {
      setLoggingOut(false);
    }
  }, [supabase, activeRestaurantId]);

  const deleteStorageLogoIfExists = useCallback(
    async (url: string | null | undefined) => {
      const storagePath = extractStoragePath(url, STORAGE_BUCKET);
      if (!storagePath || !supabase) return;
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove([storagePath]);
      if (error) {
        console.warn('Failed to remove old logo from bucket:', error.message);
      }
    },
    [supabase]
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

  const loadPrinters = useCallback(
    async (restaurantId: string) => {
      if (!supabase || !restaurantId || !UUID_RE.test(restaurantId)) return;

      const withBillCols = await supabase
        .from('restaurant_printers')
        .select(
          'id, restaurant_id, name, section, connection_type, host, port, system_printer_name, paper_width_mm, chars_per_line, encoding, cut_paper, is_active, is_default_for_section, prints_bills, bill_audience'
        )
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: true });

      if (!withBillCols.error) {
        setSupportsBillColumns(true);
        const rows = (withBillCols.data ?? []) as RestaurantPrinterRow[];
        setPrinters(rows.map(mapPrinterRowToForm));
        return;
      }

      const fallbackRes = await supabase
        .from('restaurant_printers')
        .select(
          'id, restaurant_id, name, section, connection_type, host, port, system_printer_name, paper_width_mm, chars_per_line, encoding, cut_paper, is_active, is_default_for_section'
        )
        .eq('restaurant_id', restaurantId)
        .order('created_at', { ascending: true });

      if (fallbackRes.error) {
        console.warn('Failed to load printers:', fallbackRes.error.message);
        return;
      }

      setSupportsBillColumns(false);
      const rows = (fallbackRes.data ?? []) as RestaurantPrinterRow[];
      setPrinters(rows.map(mapPrinterRowToForm));
    },
    [supabase]
  );

  const loadSettings = useCallback(async () => {
    if (!routeParamId) return;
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

      let query = supabase
        .from('restaurants')
        .select(
          'id, owner_id, slug, name, logo_url, currency_code, is_active, working_hours, checkin_checkout_range_meters, country_code, timezone, google_maps_url, latitude, longitude, accepts_whatsapp_orders, has_company_delivery, delivery_platform_name, delivery_platform_url, whatsapp_phone, preferred_language, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url, edit_void_password, updated_at'
        )
        .eq('owner_id', user.id);

      query = UUID_RE.test(routeParamId)
        ? query.eq('id', routeParamId)
        : query.eq('slug', routeParamId);

      const { data, error } = await query.maybeSingle();
      if (error) throw error;

      if (!data) {
        router.replace(
          buildHomeRedirectUrl('unauthorized_restaurant', routeParamId)
        );
        return;
      }

      const row = data as RestaurantRow;
      setRestaurantRow(row);
      setRestaurantUuid(String(row.id));

      const initialEval = evaluateSubscription(row, {
        lockOnSuspended: true,
      });
      setGraceModalOpen(initialEval.isInGrace);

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

      await loadPrinters(String(row.id));
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to load settings.'
      );
    } finally {
      setLoading(false);
    }
  }, [routeParamId, supabase, router, notify, loadPrinters]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleCountryChange = (nextCode: string) => {
    setCountryCode(nextCode);
    const matched = COUNTRIES.find((c) => c.code === nextCode);
    if (matched) {
      setCurrencyCode(matched.defaultCurrency);
      setTimezone(matched.defaultTimezone);
    }
  };

  const updateDayHour = (day: WeekDayKey, patch: Partial<DayWorkingHours>) => {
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
      { id: createEntityId(), name: '', url: '' },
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

  /* -------------------- PRINTERS HANDLERS -------------------- */
  const handleAddPrinter = () => {
    if (subscriptionLocked) return;
    setPrinterFeedback(null);
    setPrinters((prev) => [...prev, createEmptyPrinter()]);
  };

  const handleUpdatePrinter = (
    id: string,
    patch: Partial<PrinterFormItem>
  ) => {
    setPrinterTestStatus((prev) => {
      if (!prev[id]) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    setPrinters((prev) =>
      prev.map((p) => {
        if (p.id !== id) return p;
        const next = { ...p, ...patch };
        if (patch.paper_width_mm && !patch.chars_per_line) {
          next.chars_per_line = patch.paper_width_mm === '58' ? '32' : '48';
        }
        if (patch.prints_bills === false) {
          next.bill_audience = 'none';
        } else if (patch.prints_bills === true && next.bill_audience === 'none') {
          next.bill_audience = 'cashier';
        }
        return next;
      })
    );
  };

  const handleTestPrinter = async (printer: PrinterFormItem) => {
    if (subscriptionLocked) return;
    setPrinterFeedback(null);

    const validationErr = validatePrinterForm(printer, t);
    if (validationErr) {
      setPrinterTestStatus((prev) => ({
        ...prev,
        [printer.id]: { ok: false, text: validationErr },
      }));
      return;
    }

    setTestingPrinterId(printer.id);
    try {
      const payload = mapPrinterFormToPayload(printer);
      const res = await dispatchOrderTickets({
        restaurantName: name.trim() || 'Restaurant',
        orderNumber: 'TEST',
        tableLabel: `TEST · ${printer.section.toUpperCase()}`,
        jobs: [
          {
            printer: payload,
            copies: 1,
            items: [
              {
                name: `TEST PRINT (${payload.name})`,
                quantity: 1,
                notes:
                  payload.connection_type === 'tcp'
                    ? `${payload.host}:${payload.port}`
                    : payload.system_printer_name,
              },
            ],
          },
        ],
      });

      if (res.ok) {
        setPrinterTestStatus((prev) => ({
          ...prev,
          [printer.id]: { ok: true, text: t.printerTestOk },
        }));
      } else {
        setPrinterTestStatus((prev) => ({
          ...prev,
          [printer.id]: {
            ok: false,
            text: res.errors.join(' | ') || 'Test failed.',
          },
        }));
      }
    } catch (err) {
      setPrinterTestStatus((prev) => ({
        ...prev,
        [printer.id]: {
          ok: false,
          text: (err as { message?: string })?.message || 'Test failed.',
        },
      }));
    } finally {
      setTestingPrinterId(null);
    }
  };

  const handleRemovePrinter = async (printer: PrinterFormItem) => {
    if (subscriptionLocked) return;
    setPrinterFeedback(null);

    if (printer.isNew) {
      setPrinters((prev) => prev.filter((p) => p.id !== printer.id));
      return;
    }

    const targetId = restaurantUuid || routeParamId;
    if (!supabase || !targetId || !UUID_RE.test(targetId)) return;

    setRemovingPrinterId(printer.id);
    try {
      const { error } = await supabase
        .from('restaurant_printers')
        .delete()
        .eq('id', printer.id)
        .eq('restaurant_id', targetId);

      if (error) throw error;
      setPrinters((prev) => prev.filter((p) => p.id !== printer.id));
      setPrinterFeedback({ type: 'success', text: 'Printer removed.' });
    } catch (err) {
      setPrinterFeedback({
        type: 'error',
        text: (err as { message?: string })?.message || 'Failed to delete printer.',
      });
    } finally {
      setRemovingPrinterId(null);
    }
  };

  const handleSavePrinters = async () => {
    if (subscriptionLocked) return;
    setPrinterFeedback(null);

    const targetId = restaurantUuid || routeParamId;
    if (!supabase || !targetId || !UUID_RE.test(targetId)) {
      setPrinterFeedback({ type: 'error', text: t.invalidId });
      return;
    }

    for (const p of printers) {
      const validationErr = validatePrinterForm(p, t);
      if (validationErr) {
        setPrinterFeedback({ type: 'error', text: validationErr });
        return;
      }
    }

    setSavingPrinters(true);
    try {
      const payload = printers.map((p) => {
        const mapped = mapPrinterFormToPayload(p);
        const normalizedAudience: BillAudience = p.prints_bills
          ? p.bill_audience === 'none'
            ? 'cashier'
            : p.bill_audience
          : 'none';

        const base = {
          ...mapped,
          restaurant_id: targetId,
          updated_at: new Date().toISOString(),
        };

        if (!supportsBillColumns) return base;

        return {
          ...base,
          prints_bills: Boolean(p.prints_bills),
          bill_audience: normalizedAudience,
        };
      });

      if (payload.length > 0) {
        const { error } = await supabase
          .from('restaurant_printers')
          .upsert(payload, { onConflict: 'id' });

        if (error) throw error;
      }

      await loadPrinters(targetId);
      setPrinterFeedback({ type: 'success', text: t.printersSavedSuccess });
      notify('success', t.printersSavedSuccess);
    } catch (err) {
      setPrinterFeedback({
        type: 'error',
        text: (err as { message?: string })?.message || 'Failed to save printers.',
      });
    } finally {
      setSavingPrinters(false);
    }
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

  const displayedLang: DbLangCode =
    (restaurantRow?.preferred_language as DbLangCode | null) || effectiveLang;

  return (
    <div
      dir={mounted ? dir : 'ltr'}
      translate="yes"
      suppressHydrationWarning
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      <SubscriptionGate
        restaurant={restaurantRow}
        paymentHref={paymentHref}
        onLogout={handleLogout}
        loggingOut={loggingOut}
        lockOnSuspended={true}
        graceModalOpen={graceModalOpen}
        onGraceModalChange={setGraceModalOpen}
        dir={dir}
      >
        <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
          <div className="max-w-4xl mx-auto px-2.5 sm:px-6 h-14 sm:h-20 flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => router.push(`/admin/${routeParamId}`)}
                className="inline-flex items-center gap-1 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 whitespace-nowrap"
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

              <h1 className="text-xs sm:text-base font-black truncate max-w-[200px] sm:max-w-[360px]">
                {t.pageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <SubscriptionBadge
                evaluation={subEval}
                onClick={() => setGraceModalOpen(true)}
              />

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={t.themeToggle}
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                  <div className="min-w-0">
                    <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                      {t.restaurantName}
                    </label>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={t.restaurantNamePlaceholder}
                      className={`${inputCls} notranslate`}
                    />
                  </div>

                  <div className="min-w-0">
                    <label className="flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                      <Languages
                        className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                        aria-hidden
                      />
                      <span>{t.preferredLanguage}</span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      aria-readonly="true"
                      value={LANGUAGE_LABELS[displayedLang] ?? 'English (EN)'}
                      className={`${inputCls} bg-[rgb(var(--panel-2)/0.65)] text-[rgb(var(--muted))] cursor-not-allowed notranslate`}
                      translate="no"
                    />
                  </div>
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
                  <span
                    className="text-xs font-mono font-bold px-3 py-1 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] text-indigo-400 tabular-nums notranslate"
                    translate="no"
                  >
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
                          {c.name}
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
                      className={`${inputCls} notranslate`}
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
                      className={`${inputCls} notranslate`}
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
                      className={`${inputCls} notranslate`}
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

                <div className="grid grid-cols-1 gap-3 sm:gap-4">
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
                      className={`${inputCls} notranslate`}
                    />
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
                                placeholder={t.deliveryPlatformNamePlaceholder}
                                className={`${inputCls} notranslate`}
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
                                placeholder={t.deliveryPlatformUrlPlaceholder}
                                className={`${inputCls} notranslate`}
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

              {/* -------------------- PRINTERS SECTION -------------------- */}
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4 min-w-0">
                <div className="flex items-start justify-between gap-3 flex-wrap">
                  <div className="space-y-1 min-w-0">
                    <h2 className="text-sm font-black flex items-center gap-2">
                      <Printer
                        className="w-4 h-4 text-indigo-500 shrink-0"
                        aria-hidden
                      />
                      <span>{t.printersSection}</span>
                    </h2>
                    <p className="text-xs text-[rgb(var(--muted))]">
                      {t.printersHint}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={handleAddPrinter}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] hover:bg-indigo-500/15 border border-[rgb(var(--line)/0.14)] text-xs font-black transition cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-indigo-400" aria-hidden />
                      <span>{t.addPrinter}</span>
                    </button>

                    <button
                      type="button"
                      disabled={savingPrinters}
                      onClick={() => {
                        void handleSavePrinters();
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black shadow-md shadow-indigo-600/20 transition cursor-pointer disabled:opacity-60"
                    >
                      {savingPrinters ? (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <Save className="w-3.5 h-3.5" aria-hidden />
                      )}
                      <span>
                        {savingPrinters ? t.savingPrinters : t.savePrinters}
                      </span>
                    </button>
                  </div>
                </div>

                {printerFeedback && (
                  <div
                    role="status"
                    className={`flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-bold border ${
                      printerFeedback.type === 'success'
                        ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
                        : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
                    }`}
                  >
                    {printerFeedback.type === 'success' ? (
                      <CheckCircle2
                        className="w-4 h-4 shrink-0"
                        aria-hidden
                      />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                    )}
                    <span className="break-words">{printerFeedback.text}</span>
                  </div>
                )}

                {printers.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[rgb(var(--line)/0.16)] p-5 text-center text-xs text-[rgb(var(--muted))]">
                    {t.printersEmpty}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {printers.map((printer, idx) => {
                      const isTcp = printer.connection_type === 'tcp';
                      const isRemoving = removingPrinterId === printer.id;
                      const isTesting = testingPrinterId === printer.id;
                      const testRes = printerTestStatus[printer.id];
                      return (
                        <div
                          key={printer.id}
                          className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-4 space-y-3.5"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-black text-indigo-400">
                              #{idx + 1} · {printer.name.trim() || t.printerName}
                            </span>

                            <div className="flex items-center gap-2 flex-wrap">
                              <button
                                type="button"
                                disabled={isTesting}
                                onClick={() => {
                                  void handleTestPrinter(printer);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 text-xs font-bold transition cursor-pointer disabled:opacity-60"
                              >
                                {isTesting ? (
                                  <Loader2
                                    className="w-3.5 h-3.5 animate-spin"
                                    aria-hidden
                                  />
                                ) : (
                                  <Printer className="w-3.5 h-3.5" aria-hidden />
                                )}
                                <span>
                                  {isTesting ? t.testingPrinter : t.testPrinter}
                                </span>
                              </button>

                              <button
                                type="button"
                                disabled={isRemoving}
                                onClick={() => {
                                  void handleRemovePrinter(printer);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-500 text-xs font-bold transition cursor-pointer disabled:opacity-60"
                              >
                                {isRemoving ? (
                                  <Loader2
                                    className="w-3.5 h-3.5 animate-spin"
                                    aria-hidden
                                  />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden />
                                )}
                                <span>{t.removePrinter}</span>
                              </button>
                            </div>
                          </div>

                          {testRes && (
                            <div
                              role="status"
                              className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold border ${
                                testRes.ok
                                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                                  : 'bg-rose-500/10 border-rose-500/25 text-rose-400'
                              }`}
                            >
                              {testRes.ok ? (
                                <CheckCircle2
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden
                                />
                              ) : (
                                <AlertCircle
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden
                                />
                              )}
                              <span className="break-words">{testRes.text}</span>
                            </div>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="min-w-0">
                              <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                {t.printerName}
                              </label>
                              <input
                                type="text"
                                value={printer.name}
                                onChange={(e) =>
                                  handleUpdatePrinter(printer.id, {
                                    name: e.target.value,
                                  })
                                }
                                placeholder={t.printerNamePlaceholder}
                                className={`${inputCls} notranslate`}
                              />
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                {t.printerSection}
                              </label>
                              <select
                                value={printer.section}
                                onChange={(e) =>
                                  handleUpdatePrinter(printer.id, {
                                    section: e.target.value as PrinterSection,
                                  })
                                }
                                className={inputCls}
                              >
                                {PRINTER_SECTIONS.map((sec) => (
                                  <option key={sec.value} value={sec.value}>
                                    {sec.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                {t.printerConnection}
                              </label>
                              <select
                                value={printer.connection_type}
                                onChange={(e) =>
                                  handleUpdatePrinter(printer.id, {
                                    connection_type: e.target
                                      .value as PrinterConnectionType,
                                  })
                                }
                                className={inputCls}
                              >
                                {PRINTER_CONNECTIONS.map((conn) => (
                                  <option key={conn.value} value={conn.value}>
                                    {conn.label}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                            {isTcp ? (
                              <>
                                <div className="sm:col-span-2 min-w-0">
                                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                    {t.printerHost}
                                  </label>
                                  <input
                                    type="text"
                                    value={printer.host}
                                    onChange={(e) =>
                                      handleUpdatePrinter(printer.id, {
                                        host: e.target.value,
                                      })
                                    }
                                    placeholder={t.printerHostPlaceholder}
                                    className={`${inputCls} notranslate`}
                                  />
                                </div>
                                <div className="min-w-0">
                                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                    {t.printerPort}
                                  </label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={65535}
                                    value={printer.port}
                                    onChange={(e) =>
                                      handleUpdatePrinter(printer.id, {
                                        port: e.target.value,
                                      })
                                    }
                                    className={`${inputCls} notranslate`}
                                  />
                                </div>
                              </>
                            ) : (
                              <div className="sm:col-span-3 min-w-0">
                                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                  {t.printerSystemName}
                                </label>
                                <input
                                  type="text"
                                  value={printer.system_printer_name}
                                  onChange={(e) =>
                                    handleUpdatePrinter(printer.id, {
                                      system_printer_name: e.target.value,
                                    })
                                  }
                                  placeholder={t.printerSystemNamePlaceholder}
                                  className={`${inputCls} notranslate`}
                                />
                              </div>
                            )}

                            <div className="min-w-0">
                              <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                {t.printerEncoding}
                              </label>
                              <select
                                value={printer.encoding}
                                onChange={(e) =>
                                  handleUpdatePrinter(printer.id, {
                                    encoding: e.target.value,
                                  })
                                }
                                className={`${inputCls} notranslate`}
                              >
                                {PRINTER_ENCODINGS.map((enc) => (
                                  <option key={enc} value={enc}>
                                    {enc}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-center pt-1">
                            <div className="min-w-0">
                              <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                {t.printerPaperWidth}
                              </label>
                              <select
                                value={printer.paper_width_mm}
                                onChange={(e) => {
                                  const w = e.target.value as '58' | '80';
                                  handleUpdatePrinter(printer.id, {
                                    paper_width_mm: w,
                                    chars_per_line: w === '58' ? '32' : '48',
                                  });
                                }}
                                className={`${inputCls} notranslate`}
                              >
                                <option value="80">80 mm</option>
                                <option value="58">58 mm</option>
                              </select>
                            </div>

                            <div className="min-w-0">
                              <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                {t.printerCharsPerLine}
                              </label>
                              <input
                                type="number"
                                min={16}
                                max={120}
                                value={printer.chars_per_line}
                                onChange={(e) =>
                                  handleUpdatePrinter(printer.id, {
                                    chars_per_line: e.target.value,
                                  })
                                }
                                className={`${inputCls} notranslate`}
                              />
                            </div>

                            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer pt-4">
                              <input
                                type="checkbox"
                                checked={printer.cut_paper}
                                onChange={(e) =>
                                  handleUpdatePrinter(printer.id, {
                                    cut_paper: e.target.checked,
                                  })
                                }
                                className="accent-indigo-600"
                              />
                              <span>{t.printerCutPaper}</span>
                            </label>

                            <div className="flex items-center gap-3 pt-4 flex-wrap">
                              <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={printer.is_active}
                                  onChange={(e) =>
                                    handleUpdatePrinter(printer.id, {
                                      is_active: e.target.checked,
                                    })
                                  }
                                  className="accent-emerald-500"
                                />
                                <span>{t.printerActive}</span>
                              </label>

                              <label className="flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={printer.is_default_for_section}
                                  onChange={(e) =>
                                    handleUpdatePrinter(printer.id, {
                                      is_default_for_section: e.target.checked,
                                    })
                                  }
                                  className="accent-indigo-600"
                                />
                                <span>{t.printerDefaultSection}</span>
                              </label>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[rgb(var(--line)/0.08)] items-center">
                            <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                              <input
                                type="checkbox"
                                checked={printer.prints_bills}
                                onChange={(e) =>
                                  handleUpdatePrinter(printer.id, {
                                    prints_bills: e.target.checked,
                                    bill_audience: e.target.checked
                                      ? printer.bill_audience === 'none'
                                        ? 'cashier'
                                        : printer.bill_audience
                                      : 'none',
                                  })
                                }
                                className="accent-indigo-600"
                              />
                              <span>{t.printerPrintsBills}</span>
                            </label>

                            {printer.prints_bills && (
                              <div className="min-w-0">
                                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                                  {t.printerBillAudience}
                                </label>
                                <select
                                  value={
                                    printer.bill_audience === 'none'
                                      ? 'cashier'
                                      : printer.bill_audience
                                  }
                                  onChange={(e) =>
                                    handleUpdatePrinter(printer.id, {
                                      bill_audience: e.target
                                        .value as BillAudience,
                                    })
                                  }
                                  className={inputCls}
                                >
                                  {BILL_AUDIENCES.map((aud) => (
                                    <option key={aud.value} value={aud.value}>
                                      {aud.label}
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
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
                          className={`${inputCls} notranslate`}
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
                          className={`${inputCls} notranslate`}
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
                          className={`${inputCls} notranslate`}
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

                    <span
                      className="text-[11px] font-mono text-[rgb(var(--muted))] tabular-nums break-all notranslate"
                      translate="no"
                    >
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
                        <span className="px-2.5 py-1 rounded-lg bg-indigo-600 text-white text-[10px] font-black shadow-lg mb-1 max-w-[180px] truncate notranslate">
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
                          <span>{DAY_LABELS[dayKey]}</span>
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
                              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-bold notranslate"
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
                              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-bold notranslate"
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
      </SubscriptionGate>
    </div>
  );
}