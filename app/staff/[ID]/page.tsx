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
import { useParams, usePathname } from 'next/navigation';
import {
  ChefHat,
  KeyRound,
  LogOut,
  Moon,
  Sun,
  Clock,
  CalendarDays,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  UserCheck,
  UserCog,
  Store,
  MapPin,
  Coffee,
  X,
  Navigation,
  ScanFace,
  Camera,
  Image as ImageIcon,
  BellRing,
  Trash2,
} from 'lucide-react';
import {
  extractCoordsFromMapsUrl,
  resolveGoogleMapsCoords,
  haversineDistanceMeters,
  type LatLng,
} from '@/lib/googleMaps';

/* ============================================================
   TYPES & CONSTANTS
   ============================================================ */
type LangCode = 'ar' | 'en' | 'es' | 'fr' | 'ru';
type StaffRole = 'chef' | 'waiter' | 'cashier';
type AttendanceStatus = 'present' | 'late' | 'absent' | 'off';
type DayNoteType = 'none' | 'vacation' | 'holiday' | 'day_off';
type WeekDayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';
type PunchActionType = 'check_in' | 'check_out' | 'break_toggle';

interface StaffSessionMember {
  id: string;
  restaurant_id: string;
  full_name: string;
  role: StaffRole;
  phone: string | null;
  username: string;
  is_active: boolean;
  restaurant_name?: string | null;
  preferred_language?: LangCode;
}

interface StaffAttendance {
  id: string;
  restaurant_id: string;
  staff_id: string;
  work_date: string;
  status: AttendanceStatus;
  check_in: string | null;
  check_out: string | null;
  notes: string | null;
}

interface StaffTwoWeekScheduleRow {
  id: string;
  restaurant_id: string;
  staff_id: string;
  week_number: 1 | 2 | number;
  day_of_week: WeekDayKey;
  work_date: string | null;
  start_time: string | null;
  end_time: string | null;
  is_day_off_or_leave: boolean;
  day_note_type: DayNoteType | string;
  owner_note: string | null;
}

interface GeoCoords extends LatLng {
  accuracy?: number;
}

const SUPPORTED_LANGS: { code: LangCode; label: string }[] = [
  { code: 'ar', label: 'العربية' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'ru', label: 'Русский' },
];

const SESSION_STORAGE_PREFIX = 'allinone_staff_session_';
const LANG_STORAGE_PREFIX = 'allinone_staff_lang_';
const FACE_REF_STORAGE_PREFIX = 'allinone_staff_face_ref_';
const DEFAULT_RANGE_METERS = 150;
const SHIFT_END_REMINDER_MS = 10 * 60 * 1000;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ROLE_LABELS: Record<StaffRole, { ar: string; en: string }> = {
  chef: { ar: 'طباخ', en: 'Chef' },
  waiter: { ar: 'نادل', en: 'Waiter' },
  cashier: { ar: 'كاشير', en: 'Cashier' },
};

const ATTENDANCE_LABELS: Record<
  AttendanceStatus,
  { ar: string; en: string; badgeCls: string }
> = {
  present: {
    ar: 'حاضر',
    en: 'Present',
    badgeCls: 'bg-emerald-500/15 text-emerald-500',
  },
  late: {
    ar: 'متأخر',
    en: 'Late',
    badgeCls: 'bg-amber-500/15 text-amber-500',
  },
  absent: {
    ar: 'غائب',
    en: 'Absent',
    badgeCls: 'bg-rose-500/15 text-rose-500',
  },
  off: {
    ar: 'راحة',
    en: 'Day Off',
    badgeCls: 'bg-indigo-500/15 text-indigo-500',
  },
};

const DAY_NOTE_LABELS: Record<
  string,
  { ar: string; en: string; badgeCls: string }
> = {
  vacation: {
    ar: 'إجازة',
    en: 'Vacation',
    badgeCls: 'bg-amber-500/15 text-amber-500',
  },
  holiday: {
    ar: 'عطلة',
    en: 'Holiday',
    badgeCls: 'bg-emerald-500/15 text-emerald-500',
  },
  day_off: {
    ar: 'يوم راحة',
    en: 'Day Off',
    badgeCls: 'bg-slate-500/15 text-[rgb(var(--muted))]',
  },
};

const WEEK_DAYS_MON_TO_SUN: {
  key: WeekDayKey;
  ar: string;
  en: string;
}[] = [
  { key: 'monday', ar: 'الإثنين', en: 'Mon' },
  { key: 'tuesday', ar: 'الثلاثاء', en: 'Tue' },
  { key: 'wednesday', ar: 'الأربعاء', en: 'Wed' },
  { key: 'thursday', ar: 'الخميس', en: 'Thu' },
  { key: 'friday', ar: 'الجمعة', en: 'Fri' },
  { key: 'saturday', ar: 'السبت', en: 'Sat' },
  { key: 'sunday', ar: 'الأحد', en: 'Sun' },
];

function isLangCode(v: unknown): v is LangCode {
  return (
    typeof v === 'string' &&
    (['ar', 'en', 'es', 'fr', 'ru'] as string[]).includes(v)
  );
}

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getCurrentTimeHhMm(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(
    now.getMinutes()
  ).padStart(2, '0')}`;
}

function formatTimeHhMm(t: string | null | undefined): string {
  if (!t) return '--:--';
  return String(t).slice(0, 5);
}

function parseHhMmToMinutes(t: string | null | undefined): number | null {
  if (!t) return null;
  const match = String(t)
    .trim()
    .match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

/**
 * Computes elapsed/worked duration strictly from check_in to check_out (or current time).
 * Break In / Out times are intentionally excluded from this calculation.
 */
function computeWorkedMinutes(
  checkIn: string | null | undefined,
  checkOut: string | null | undefined
): number | null {
  const inMin = parseHhMmToMinutes(checkIn);
  const outMin = parseHhMmToMinutes(checkOut);
  if (inMin === null || outMin === null) return null;

  let diff = outMin - inMin;
  if (diff < 0) diff += 24 * 60;

  return Math.max(0, diff);
}

function formatDurationHoursMinutes(
  totalMinutes: number | null,
  rtl: boolean
): string {
  if (totalMinutes === null) return '';
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (rtl) {
    if (hours > 0 && mins > 0) return `${hours} س و ${mins} د`;
    if (hours > 0) return `${hours} س`;
    return `${mins} د`;
  }
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
}

function playShiftEndRingtone() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const notes = [587.33, 783.99, 987.77, 783.99];
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.18;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.17);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // ignore
  }
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getMondayOfWeek(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  const jsDay = dt.getDay();
  const diffFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  dt.setDate(dt.getDate() - diffFromMonday);
  return dt;
}

function getMonToSunIndex(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  const jsDay = dt.getDay();
  return jsDay === 0 ? 6 : jsDay - 1;
}

function parseCoordsFromAtOrQuery(rawUrl: string): LatLng | null {
  if (!rawUrl) return null;
  const decoded = (() => {
    try {
      return decodeURIComponent(rawUrl);
    } catch {
      return rawUrl;
    }
  })();

  const atMatch = decoded.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      return { lat, lng };
    }
  }

  const qMatch = decoded.match(
    /[?&](?:q|ll|query|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/
  );
  if (qMatch) {
    const lat = Number(qMatch[1]);
    const lng = Number(qMatch[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      return { lat, lng };
    }
  }

  return extractCoordsFromMapsUrl(decoded);
}

function getSingleHighAccuracyPosition(): Promise<GeoCoords> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      reject(new Error('GEOLOCATION_UNSUPPORTED'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : undefined,
        });
      },
      (err) => reject(err),
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 0,
      }
    );
  });
}

async function getBestGpsPosition(): Promise<GeoCoords> {
  const samples: GeoCoords[] = [];
  for (let i = 0; i < 3; i++) {
    try {
      const reading = await getSingleHighAccuracyPosition();
      samples.push(reading);
      if (typeof reading.accuracy === 'number' && reading.accuracy <= 15) {
        break;
      }
    } catch (err) {
      if (samples.length === 0) throw err;
      break;
    }
  }

  samples.sort(
    (a, b) =>
      (a.accuracy ?? Number.POSITIVE_INFINITY) -
      (b.accuracy ?? Number.POSITIVE_INFINITY)
  );
  return samples[0];
}

function computeFaceVector(imgEl: HTMLImageElement | HTMLVideoElement): number[] {
  const size = 24;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(imgEl, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  const gray: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    gray.push(
      (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255
    );
  }
  const mean = gray.reduce((acc, v) => acc + v, 0) / gray.length;
  const std =
    Math.sqrt(
      gray.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / gray.length
    ) || 1;
  return gray.map((v) => (v - mean) / std);
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function readFileAsPortraitDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const targetW = 480;
        const targetH = 480;
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

/* ============================================================
   SHARED SINGLETON SUPABASE CLIENT
   ============================================================ */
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

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition';

const readOnlyCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2)/0.65)] border border-[rgb(var(--line)/0.1)] rounded-xl px-3 py-2 text-xs font-semibold text-[rgb(var(--muted))] select-all cursor-not-allowed';

/* ============================================================
   STAFF PORTAL PAGE: app/staff/[id]/page.tsx
   ============================================================ */
export default function RestaurantStaffPortalPage() {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();

  const routeParamId = useMemo(() => {
    if (typeof params?.id === 'string' && params.id.trim()) {
      return params.id.trim();
    }
    const match = pathname?.match(/\/staff\/([^/]+)/);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, pathname]);

  const [resolvedRestaurantId, setResolvedRestaurantId] = useState<string>(
    UUID_REGEX.test(routeParamId) ? routeParamId : ''
  );

  useEffect(() => {
    if (UUID_REGEX.test(routeParamId)) {
      setResolvedRestaurantId(routeParamId);
      return;
    }
    if (!routeParamId) {
      setResolvedRestaurantId('');
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('restaurants')
        .select('id, name')
        .eq('slug', routeParamId)
        .maybeSingle();
      if (!cancelled && data?.id) {
        setResolvedRestaurantId(String(data.id));
        if (typeof data.name === 'string' && data.name.trim()) {
          setRestaurantName(data.name.trim());
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [routeParamId]);

  const storageScopeKey = resolvedRestaurantId || routeParamId;

  const sessionKey = useMemo(
    () => `${SESSION_STORAGE_PREFIX}${storageScopeKey}`,
    [storageScopeKey]
  );

  const langKey = useMemo(
    () => `${LANG_STORAGE_PREFIX}${storageScopeKey}`,
    [storageScopeKey]
  );

  const [lang, setLang] = useState<LangCode>('ar');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [restaurantName, setRestaurantName] = useState<string>('');
  const [restaurantLogoUrl, setRestaurantLogoUrl] = useState<string | null>(
    null
  );
  const [googleMapsUrl, setGoogleMapsUrl] = useState<string>('');
  const [allowedRangeMeters, setAllowedRangeMeters] = useState<number>(
    DEFAULT_RANGE_METERS
  );
  const [restaurantCoords, setRestaurantCoords] = useState<LatLng | null>(null);
  const [resolvingCoords, setResolvingCoords] = useState<boolean>(false);

  const [userCoords, setUserCoords] = useState<GeoCoords | null>(null);
  const [gpsStatus, setGpsStatus] = useState<
    'idle' | 'locating' | 'ready' | 'error'
  >('idle');
  const [gpsMessage, setGpsMessage] = useState<string>('');

  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submittingLogin, setSubmittingLogin] = useState(false);

  const [staffMember, setStaffMember] = useState<StaffSessionMember | null>(
    null
  );
  const [activeTab, setActiveTab] = useState<
    'overview' | 'attendance' | 'schedule'
  >('overview');

  const [attendanceList, setAttendanceList] = useState<StaffAttendance[]>([]);
  const [twoWeekSchedules, setTwoWeekSchedules] = useState<
    StaffTwoWeekScheduleRow[]
  >([]);
  const [loadingPortal, setLoadingPortal] = useState(false);

  // Anti-double-click synchronous lock + active action state + live duration tick
  const punchLockRef = useRef<boolean>(false);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [activePunchType, setActivePunchType] =
    useState<PunchActionType | null>(null);
  const [clockTick, setClockTick] = useState<number>(0);

  const [shiftEndAlertVisible, setShiftEndAlertVisible] = useState(false);
  const lastShiftRingAtRef = useRef<number>(0);

  // Profile modal state
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profilePassword, setProfilePassword] = useState('');
  const [profileRepeatPassword, setProfileRepeatPassword] = useState('');
  const [showProfilePassword, setShowProfilePassword] = useState(false);
  const [showProfileRepeatPassword, setShowProfileRepeatPassword] =
    useState(false);
  const [profilePhone, setProfilePhone] = useState('');
  const [profileFaceDraft, setProfileFaceDraft] = useState<string | null>(null);
  const [profileCamOpen, setProfileCamOpen] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const profileVideoRef = useRef<HTMLVideoElement | null>(null);
  const profileStreamRef = useRef<MediaStream | null>(null);
  const profileFileInputRef = useRef<HTMLInputElement | null>(null);

  // Face biometric state (9:16 camera capture + reference photo)
  const [facePhotoUrl, setFacePhotoUrl] = useState<string | null>(null);
  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [pendingFaceAction, setPendingFaceAction] = useState<
    'check_in' | 'check_out' | null
  >(null);
  const [capturedSnapUrl, setCapturedSnapUrl] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const enrollFileInputRef = useRef<HTMLInputElement | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const rtl = lang === 'ar';

  const faceStorageKey = useCallback(
    (memberId: string) =>
      `${FACE_REF_STORAGE_PREFIX}${storageScopeKey}_${memberId}`,
    [storageScopeKey]
  );

  const applyAndPersistLang = useCallback(
    (nextLang: LangCode) => {
      setLang(nextLang);
      try {
        localStorage.setItem(langKey, nextLang);
        if (staffMember) {
          const updated = { ...staffMember, preferred_language: nextLang };
          sessionStorage.setItem(sessionKey, JSON.stringify(updated));
        }
      } catch {
        // ignore
      }
    },
    [langKey, sessionKey, staffMember]
  );

  useEffect(() => {
    try {
      const savedTheme =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      setTheme(savedTheme);
    } catch {
      setTheme('dark');
    }

    if (!storageScopeKey) return;
    try {
      const savedLang = localStorage.getItem(langKey);
      if (isLangCode(savedLang)) {
        setLang(savedLang);
      }
    } catch {
      // ignore
    }
  }, [storageScopeKey, langKey]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [lang, rtl]);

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

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  }, []);

  const resolveRestaurantCoordinates = useCallback(
    async (
      dbLat: unknown,
      dbLng: unknown,
      mapsUrl: string
    ): Promise<LatLng | null> => {
      if (
        typeof dbLat === 'number' &&
        typeof dbLng === 'number' &&
        Number.isFinite(dbLat) &&
        Number.isFinite(dbLng)
      ) {
        return { lat: dbLat, lng: dbLng };
      }
      if (!mapsUrl) return null;

      const parsed = parseCoordsFromAtOrQuery(mapsUrl);
      if (parsed) return parsed;

      setResolvingCoords(true);
      try {
        const resolved = await resolveGoogleMapsCoords(mapsUrl);
        if (resolved) return resolved;
        return parseCoordsFromAtOrQuery(mapsUrl);
      } finally {
        setResolvingCoords(false);
      }
    },
    []
  );

  const loadRestaurantInfo = useCallback(async () => {
    if (!resolvedRestaurantId || !UUID_REGEX.test(resolvedRestaurantId)) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { data } = await supabase
      .from('restaurants')
      .select(
        'id, name, logo_url, google_maps_url, latitude, longitude, checkin_checkout_range_meters'
      )
      .eq('id', resolvedRestaurantId)
      .maybeSingle();

    if (data) {
      if (typeof data.name === 'string' && data.name.trim()) {
        setRestaurantName(data.name.trim());
      }
      setRestaurantLogoUrl(
        typeof data.logo_url === 'string' && data.logo_url.trim()
          ? data.logo_url.trim()
          : null
      );

      const mapsUrl =
        typeof data.google_maps_url === 'string'
          ? data.google_maps_url.trim()
          : '';
      setGoogleMapsUrl(mapsUrl);

      const rawRange = Number(data.checkin_checkout_range_meters);
      setAllowedRangeMeters(
        Number.isFinite(rawRange) && rawRange > 0 && rawRange <= 10000
          ? Math.round(rawRange)
          : DEFAULT_RANGE_METERS
      );

      const coords = await resolveRestaurantCoordinates(
        data.latitude,
        data.longitude,
        mapsUrl
      );
      setRestaurantCoords(coords);
    }
  }, [resolvedRestaurantId, resolveRestaurantCoordinates]);

  useEffect(() => {
    loadRestaurantInfo();
  }, [loadRestaurantInfo]);

  useEffect(() => {
    if (!resolvedRestaurantId || !UUID_REGEX.test(resolvedRestaurantId)) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`restaurant-range-${resolvedRestaurantId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'restaurants',
          filter: `id=eq.${resolvedRestaurantId}`,
        },
        (payload) => {
          const row = payload.new as {
            checkin_checkout_range_meters?: number;
            latitude?: number | null;
            longitude?: number | null;
            google_maps_url?: string | null;
            name?: string;
            logo_url?: string | null;
          };
          if (typeof row.checkin_checkout_range_meters === 'number') {
            setAllowedRangeMeters(row.checkin_checkout_range_meters);
          }
          if (typeof row.name === 'string' && row.name.trim()) {
            setRestaurantName(row.name.trim());
          }
          if (row.logo_url !== undefined) {
            setRestaurantLogoUrl(row.logo_url || null);
          }
          if (
            typeof row.latitude === 'number' &&
            typeof row.longitude === 'number'
          ) {
            setRestaurantCoords({ lat: row.latitude, lng: row.longitude });
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [resolvedRestaurantId]);

  const requestGpsLocation = useCallback(async () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setGpsStatus('error');
      setGpsMessage(
        rtl
          ? 'المتصفح لا يدعم خاصية GPS.'
          : 'Geolocation is not supported by your browser.'
      );
      return;
    }

    setGpsStatus('locating');
    setGpsMessage(
      rtl
        ? 'جاري أخذ قراءات GPS عالية الدقة...'
        : 'Taking high-accuracy GPS readings...'
    );

    try {
      const best = await getBestGpsPosition();
      setUserCoords(best);
      setGpsStatus('ready');
      setGpsMessage('');
    } catch (err) {
      setGpsStatus('error');
      setGpsMessage(
        (err as { message?: string })?.message ||
          (rtl
            ? 'يرجى تفعيل GPS والسماح بالوصول إلى الموقع بدقة.'
            : 'Please enable GPS and grant location permission.')
      );
    }
  }, [rtl]);

  const distanceMeters = useMemo(() => {
    if (!userCoords || !restaurantCoords) return null;
    return Math.round(haversineDistanceMeters(userCoords, restaurantCoords));
  }, [userCoords, restaurantCoords]);

  const isAtRestaurantSite = useMemo(() => {
    if (!restaurantCoords || !userCoords || distanceMeters === null) {
      return false;
    }
    return distanceMeters <= allowedRangeMeters;
  }, [restaurantCoords, userCoords, distanceMeters, allowedRangeMeters]);

  const loadMemberRecords = useCallback(
    async (member: StaffSessionMember) => {
      const targetRestId = resolvedRestaurantId || member.restaurant_id;
      if (!targetRestId || member.restaurant_id !== targetRestId) {
        return;
      }
      const supabase = getSupabaseClient();
      if (!supabase) {
        notify('error', 'Supabase is not configured.');
        return;
      }

      setLoadingPortal(true);
      try {
        const [attRes, schedRes] = await Promise.all([
          supabase
            .from('staff_attendance')
            .select('*')
            .eq('restaurant_id', targetRestId)
            .eq('staff_id', member.id)
            .order('work_date', { ascending: false }),
          supabase
            .from('staff_two_week_schedules')
            .select('*')
            .eq('restaurant_id', targetRestId)
            .eq('staff_id', member.id)
            .order('week_number', { ascending: true }),
        ]);

        if (attRes.error) throw attRes.error;
        if (schedRes.error) throw schedRes.error;

        setAttendanceList((attRes.data ?? []) as StaffAttendance[]);
        setTwoWeekSchedules(
          (schedRes.data ?? []) as StaffTwoWeekScheduleRow[]
        );
      } catch (err) {
        notify(
          'error',
          (err as { message?: string })?.message ||
            'Failed to load your records.'
        );
      } finally {
        setLoadingPortal(false);
      }
    },
    [resolvedRestaurantId, notify]
  );

  useEffect(() => {
    if (!storageScopeKey) return;
    try {
      const raw = sessionStorage.getItem(sessionKey);
      if (raw) {
        const parsed = JSON.parse(raw) as StaffSessionMember;
        if (
          parsed?.id &&
          parsed?.username &&
          (!resolvedRestaurantId || parsed?.restaurant_id === resolvedRestaurantId)
        ) {
          setStaffMember(parsed);
          if (parsed.restaurant_name) {
            setRestaurantName(parsed.restaurant_name);
          }
          if (isLangCode(parsed.preferred_language)) {
            setLang(parsed.preferred_language);
          }
          const savedFace = localStorage.getItem(faceStorageKey(parsed.id));
          if (savedFace) setFacePhotoUrl(savedFace);
          loadMemberRecords(parsed);
        }
      }
    } catch {
      // ignore
    }
  }, [
    storageScopeKey,
    resolvedRestaurantId,
    sessionKey,
    faceStorageKey,
    loadMemberRecords,
  ]);

  useEffect(() => {
    if (staffMember) {
      requestGpsLocation();
    }
  }, [staffMember, requestGpsLocation]);

  const todayStr = getTodayIso();
  const todayAttendance = useMemo(
    () => attendanceList.find((a) => a.work_date === todayStr) || null,
    [attendanceList, todayStr]
  );

  const alreadyCheckedIn = Boolean(todayAttendance?.check_in);
  const alreadyCheckedOut = Boolean(todayAttendance?.check_out);
  const isPunchBusy = actionBusy || activePunchType !== null;

  useEffect(() => {
    if (!staffMember || !todayAttendance?.check_in || todayAttendance?.check_out) {
      return;
    }
    const timerId = window.setInterval(() => {
      setClockTick((prev) => prev + 1);
    }, 60000);
    return () => window.clearInterval(timerId);
  }, [staffMember, todayAttendance?.check_in, todayAttendance?.check_out]);

  const parsedTodayTimes = useMemo(() => {
    const notes = todayAttendance?.notes || '';
    const breakInMatch = notes.match(/BreakIn:(\d{2}:\d{2})/);
    const breakOutMatch = notes.match(/BreakOut:(\d{2}:\d{2})/);
    return {
      breakIn: breakInMatch?.[1] || null,
      breakOut: breakOutMatch?.[1] || null,
    };
  }, [todayAttendance]);

  const todayWorkedMinutes = useMemo(() => {
    void clockTick;
    if (!todayAttendance?.check_in) return null;
    const endOrNow = todayAttendance.check_out || getCurrentTimeHhMm();
    return computeWorkedMinutes(todayAttendance.check_in, endOrNow);
  }, [todayAttendance, clockTick]);

  const todayScheduledEndTime = useMemo(() => {
    if (!twoWeekSchedules.length) return null;
    const dayIdx = getMonToSunIndex(todayStr);
    const dayKey = WEEK_DAYS_MON_TO_SUN[dayIdx]?.key;

    const exactDateRow = twoWeekSchedules.find(
      (r) => r.work_date === todayStr && !r.is_day_off_or_leave
    );
    if (exactDateRow?.end_time) return formatTimeHhMm(exactDateRow.end_time);

    const week1DayRow = twoWeekSchedules.find(
      (r) =>
        Number(r.week_number) === 1 &&
        r.day_of_week === dayKey &&
        !r.is_day_off_or_leave
    );
    if (week1DayRow?.end_time) return formatTimeHhMm(week1DayRow.end_time);

    return null;
  }, [twoWeekSchedules, todayStr]);

  useEffect(() => {
    if (!staffMember || !todayScheduledEndTime) {
      setShiftEndAlertVisible(false);
      return;
    }

    if (todayAttendance?.check_out) {
      setShiftEndAlertVisible(false);
      return;
    }

    const checkEndOfShift = () => {
      const nowMin = parseHhMmToMinutes(getCurrentTimeHhMm());
      const endMin = parseHhMmToMinutes(todayScheduledEndTime);
      if (nowMin === null || endMin === null) return;

      if (nowMin >= endMin) {
        setShiftEndAlertVisible(true);
        const nowTs = Date.now();
        if (nowTs - lastShiftRingAtRef.current >= SHIFT_END_REMINDER_MS) {
          lastShiftRingAtRef.current = nowTs;
          playShiftEndRingtone();
        }
      } else {
        setShiftEndAlertVisible(false);
      }
    };

    checkEndOfShift();
    const intervalId = window.setInterval(checkEndOfShift, 30000);
    return () => window.clearInterval(intervalId);
  }, [staffMember, todayScheduledEndTime, todayAttendance?.check_out]);

  const stopProfileCamera = useCallback(() => {
    if (profileStreamRef.current) {
      profileStreamRef.current.getTracks().forEach((t) => t.stop());
      profileStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!profileCamOpen || !profileModalOpen) {
      stopProfileCamera();
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        profileStreamRef.current = stream;
        if (profileVideoRef.current) {
          profileVideoRef.current.srcObject = stream;
          await profileVideoRef.current.play().catch(() => {});
        }
      } catch {
        // ignore
      }
    })();

    return () => {
      cancelled = true;
      stopProfileCamera();
    };
  }, [profileCamOpen, profileModalOpen, stopProfileCamera]);

  const handleCaptureProfileFace = () => {
    const vid = profileVideoRef.current;
    if (!vid) return;
    const canvas = document.createElement('canvas');
    canvas.width = 480;
    canvas.height = 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const side = Math.min(vid.videoWidth || 480, vid.videoHeight || 480);
    const sx = ((vid.videoWidth || 480) - side) / 2;
    const sy = ((vid.videoHeight || 480) - side) / 2;
    ctx.drawImage(vid, sx, sy, side, side, 0, 0, 480, 480);
    setProfileFaceDraft(canvas.toDataURL('image/jpeg', 0.85));
    setProfileCamOpen(false);
  };

  const openProfileModal = async () => {
    if (!staffMember) return;
    const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
    setProfileName(staffMember.full_name || '');
    setProfilePhone(staffMember.phone || '');
    setProfilePassword('');
    setProfileRepeatPassword('');
    setShowProfilePassword(false);
    setShowProfileRepeatPassword(false);
    setProfileFaceDraft(facePhotoUrl);
    setProfileCamOpen(false);
    setProfileModalOpen(true);

    const supabase = getSupabaseClient();
    if (supabase && targetRestId) {
      const { data } = await supabase
        .from('restaurant_staff')
        .select('full_name, phone, password_plain')
        .eq('id', staffMember.id)
        .eq('restaurant_id', targetRestId)
        .maybeSingle();

      if (data) {
        if (typeof data.full_name === 'string') setProfileName(data.full_name);
        setProfilePhone(typeof data.phone === 'string' ? data.phone : '');
        if (typeof data.password_plain === 'string') {
          setProfilePassword(data.password_plain);
          setProfileRepeatPassword(data.password_plain);
        }
      }
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!staffMember) return;
    const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
    const trimmedName = profileName.trim();
    if (!trimmedName) {
      notify(
        'error',
        rtl ? 'يرجى إدخال الاسم الكامل.' : 'Please enter your full name.'
      );
      return;
    }

    if (profilePassword.trim() || profileRepeatPassword.trim()) {
      if (profilePassword !== profileRepeatPassword) {
        notify(
          'error',
          rtl
            ? 'كلمة السر وتأكيد كلمة السر غير متطابقين.'
            : 'Password and Repeat Password do not match.'
        );
        return;
      }
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingProfile(true);
    try {
      const payload: {
        full_name: string;
        phone: string | null;
        password_plain?: string;
      } = {
        full_name: trimmedName,
        phone: profilePhone.trim() || null,
      };
      if (profilePassword.trim()) {
        payload.password_plain = profilePassword.trim();
      }

      const { error } = await supabase
        .from('restaurant_staff')
        .update(payload)
        .eq('id', staffMember.id)
        .eq('restaurant_id', targetRestId);

      if (error) throw error;

      setFacePhotoUrl(profileFaceDraft);
      try {
        if (profileFaceDraft) {
          localStorage.setItem(faceStorageKey(staffMember.id), profileFaceDraft);
        } else {
          localStorage.removeItem(faceStorageKey(staffMember.id));
        }
      } catch {
        // ignore
      }

      const updatedMember: StaffSessionMember = {
        ...staffMember,
        full_name: trimmedName,
        phone: payload.phone,
      };
      setStaffMember(updatedMember);
      try {
        sessionStorage.setItem(sessionKey, JSON.stringify(updatedMember));
      } catch {
        // ignore
      }

      stopProfileCamera();
      setProfileCamOpen(false);
      setProfileModalOpen(false);
      notify(
        'success',
        rtl
          ? 'تم تحديث بيانات الملف الشخصي بنجاح.'
          : 'Profile details updated successfully.'
      );
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          (rtl ? 'تعذر تحديث الملف الشخصي.' : 'Failed to update profile.')
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!faceModalOpen) {
      stopCameraStream();
      setCapturedSnapUrl(null);
      setCameraError(null);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError(
            rtl
              ? 'الكاميرا غير مدعومة في هذا المتصفح.'
              : 'Camera is not supported in this browser.'
          );
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 720 },
            height: { ideal: 1280 },
            aspectRatio: { ideal: 9 / 16 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        if (!cancelled) {
          setCameraError(
            rtl
              ? 'يرجى السماح بالوصول إلى الكاميرا لإتمام بصمة الوجه.'
              : 'Please allow camera access for face verification.'
          );
        }
      }
    })();

    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [faceModalOpen, rtl, stopCameraStream]);

  const handleSaveReferenceFaceUrl = (url: string) => {
    setFacePhotoUrl(url);
    if (staffMember) {
      try {
        localStorage.setItem(faceStorageKey(staffMember.id), url);
      } catch {
        // ignore
      }
    }
  };

  const handleCaptureCameraPhoto = () => {
    const video = videoRef.current;
    if (!video) return;
    const targetW = 540;
    const targetH = 960;
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const vw = video.videoWidth || targetW;
    const vh = video.videoHeight || targetH;
    const targetRatio = 9 / 16;
    const currentRatio = vw / vh;

    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;

    if (currentRatio > targetRatio) {
      sw = vh * targetRatio;
      sx = (vw - sw) / 2;
    } else {
      sh = vw / targetRatio;
      sy = (vh - sh) / 2;
    }

    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setCapturedSnapUrl(dataUrl);
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !storageScopeKey) {
      notify(
        'error',
        rtl
          ? 'معرف المطعم أو إعدادات قاعدة البيانات مفقودة.'
          : 'Missing restaurant ID or Supabase config.'
      );
      return;
    }

    const cleanUser = usernameInput.trim();
    const cleanPass = passwordInput.trim();
    if (!cleanUser || !cleanPass) {
      notify(
        'error',
        rtl
          ? 'يرجى إدخال اسم المستخدم وكلمة السر.'
          : 'Please enter username and password.'
      );
      return;
    }

    setSubmittingLogin(true);
    try {
      let targetRestaurantId = UUID_REGEX.test(resolvedRestaurantId)
        ? resolvedRestaurantId
        : '';
      let resolvedStoreTitle = restaurantName;

      if (!targetRestaurantId && routeParamId) {
        if (UUID_REGEX.test(routeParamId)) {
          targetRestaurantId = routeParamId;
        } else {
          const { data: restBySlug } = await supabase
            .from('restaurants')
            .select('id, name')
            .eq('slug', routeParamId)
            .maybeSingle();

          if (restBySlug?.id) {
            targetRestaurantId = String(restBySlug.id);
            setResolvedRestaurantId(targetRestaurantId);
            if (typeof restBySlug.name === 'string' && restBySlug.name.trim()) {
              resolvedStoreTitle = restBySlug.name.trim();
            }
          }
        }
      }

      let row:
        | (Partial<StaffSessionMember> & { restaurant_name?: string | null })
        | null = null;

      if (targetRestaurantId) {
        const { data: rpcData, error: rpcError } = await supabase.rpc(
          'staff_login',
          {
            p_restaurant_id: targetRestaurantId,
            p_username: cleanUser,
            p_password: cleanPass,
          }
        );

        if (!rpcError && rpcData) {
          const candidate = Array.isArray(rpcData) ? rpcData[0] : rpcData;
          if (candidate) {
            row = candidate as Partial<StaffSessionMember> & {
              restaurant_name?: string | null;
            };
          }
        }

        if (!row) {
          const { data: directRow, error: directErr } = await supabase
            .from('restaurant_staff')
            .select(
              'id, restaurant_id, full_name, role, phone, username, is_active'
            )
            .eq('restaurant_id', targetRestaurantId)
            .ilike('username', cleanUser)
            .eq('password_plain', cleanPass)
            .maybeSingle();

          if (directErr) throw directErr;
          row = directRow as
            | (Partial<StaffSessionMember> & { restaurant_name?: string | null })
            | null;
        }
      }

      if (!row || !row.id) {
        notify(
          'error',
          rtl
            ? 'اسم المستخدم أو كلمة السر غير صحيحة لهذا المطعم.'
            : 'Invalid username or password for this restaurant.'
        );
        return;
      }

      if (
        targetRestaurantId &&
        row.restaurant_id &&
        String(row.restaurant_id).toLowerCase() !==
          targetRestaurantId.toLowerCase()
      ) {
        notify(
          'error',
          rtl
            ? 'هذا الحساب تابع لمطعم آخر.'
            : 'This staff account belongs to a different restaurant.'
        );
        return;
      }

      const isActiveFlag =
        typeof row.is_active === 'boolean' ? row.is_active : true;

      if (!isActiveFlag) {
        notify(
          'error',
          rtl
            ? 'هذا الحساب متوقف حالياً، تواصل مع إدارة المطعم.'
            : 'This staff account is inactive.'
        );
        return;
      }

      const member: StaffSessionMember = {
        id: String(row.id),
        restaurant_id: String(row.restaurant_id || targetRestaurantId),
        full_name: String(row.full_name || cleanUser),
        role: (row.role as StaffRole) || 'waiter',
        phone: row.phone ?? null,
        username: String(row.username || cleanUser),
        is_active: isActiveFlag,
        restaurant_name: row.restaurant_name || resolvedStoreTitle || null,
        preferred_language: lang,
      };

      setStaffMember(member);
      if (member.restaurant_name) {
        setRestaurantName(member.restaurant_name);
      }

      try {
        sessionStorage.setItem(sessionKey, JSON.stringify(member));
        localStorage.setItem(langKey, lang);
        const savedFace = localStorage.getItem(faceStorageKey(member.id));
        if (savedFace) setFacePhotoUrl(savedFace);
      } catch {
        // ignore
      }

      notify(
        'success',
        rtl
          ? `مرحباً ${member.full_name}!`
          : `Welcome back, ${member.full_name}!`
      );
      await loadMemberRecords(member);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Sign in failed.'
      );
    } finally {
      setSubmittingLogin(false);
    }
  };

  const handleLogout = () => {
    punchLockRef.current = false;
    setActivePunchType(null);
    setActionBusy(false);
    stopCameraStream();
    stopProfileCamera();
    setFaceModalOpen(false);
    setPendingFaceAction(null);
    setProfileModalOpen(false);
    setProfileCamOpen(false);
    setShiftEndAlertVisible(false);
    setStaffMember(null);
    setAttendanceList([]);
    setTwoWeekSchedules([]);
    setPasswordInput('');
    try {
      sessionStorage.removeItem(sessionKey);
    } catch {
      // ignore
    }
  };

  const buildUpdatedNotes = (
    existingNotes: string | null | undefined,
    gpsLabel: string,
    breakIn: string | null,
    breakOut: string | null,
    durationLabel?: string | null
  ) => {
    const cleaned = (existingNotes || '')
      .replace(/BreakIn:\d{2}:\d{2}/g, '')
      .replace(/BreakOut:\d{2}:\d{2}/g, '')
      .replace(/GPS [^|]+/g, '')
      .replace(/Worked:[^|]+/g, '')
      .replace(/\|\s*\|/g, '|')
      .trim()
      .replace(/^\||\|$/g, '')
      .trim();

    const parts = [gpsLabel];
    if (breakIn) parts.push(`BreakIn:${breakIn}`);
    if (breakOut) parts.push(`BreakOut:${breakOut}`);
    if (durationLabel) parts.push(`Worked:${durationLabel}`);
    if (cleaned) parts.push(cleaned);
    return parts.join(' | ');
  };

  const executePunchInDatabase = async (
    actionType: PunchActionType,
    verifiedFace: boolean
  ) => {
    if (!staffMember) return;
    const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
    if (!targetRestId) return;
    if (punchLockRef.current) return;

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const { data: latestRow } = await supabase
      .from('staff_attendance')
      .select('*')
      .eq('restaurant_id', targetRestId)
      .eq('staff_id', staffMember.id)
      .eq('work_date', todayStr)
      .maybeSingle();

    const currentAtt = (latestRow as StaffAttendance | null) ?? todayAttendance;
    const hasOpenCheckIn = Boolean(currentAtt?.check_in && !currentAtt?.check_out);
    const hasCompletedCheckOut = Boolean(currentAtt?.check_out);

    const existingBreakIn =
      currentAtt?.notes?.match(/BreakIn:(\d{2}:\d{2})/)?.[1] || null;
    const existingBreakOut =
      currentAtt?.notes?.match(/BreakOut:(\d{2}:\d{2})/)?.[1] || null;

    if (actionType === 'check_in' && hasOpenCheckIn) {
      notify(
        'error',
        rtl
          ? 'لقد قمت بتسجيل الدخول بالفعل؛ يجب تسجيل الخروج أولاً.'
          : 'You are already checked in. Check out first before checking in again.'
      );
      return;
    }

    if (
      actionType === 'check_out' &&
      (!currentAtt?.check_in || hasCompletedCheckOut)
    ) {
      notify(
        'error',
        rtl
          ? 'تعذر تسجيل الخروج: إما لم تسجل الدخول أو تم تسجيل الخروج مسبقاً.'
          : 'Cannot check out: not checked in or already checked out.'
      );
      return;
    }

    if (actionType === 'break_toggle' && existingBreakIn && existingBreakOut) {
      notify(
        'error',
        rtl
          ? 'تم إتمام الاستراحة مسبقاً لهذا اليوم.'
          : 'Break has already been completed for today.'
      );
      return;
    }

    punchLockRef.current = true;
    setActivePunchType(actionType);
    setActionBusy(true);

    try {
      const { data: restRow } = await supabase
        .from('restaurants')
        .select(
          'latitude, longitude, google_maps_url, checkin_checkout_range_meters'
        )
        .eq('id', targetRestId)
        .maybeSingle();

      const freshRange =
        typeof restRow?.checkin_checkout_range_meters === 'number' &&
        restRow.checkin_checkout_range_meters > 0
          ? restRow.checkin_checkout_range_meters
          : allowedRangeMeters;
      setAllowedRangeMeters(freshRange);

      let activeCoords = await resolveRestaurantCoordinates(
        restRow?.latitude,
        restRow?.longitude,
        typeof restRow?.google_maps_url === 'string'
          ? restRow.google_maps_url
          : googleMapsUrl
      );

      if (!activeCoords) activeCoords = restaurantCoords;
      if (activeCoords) setRestaurantCoords(activeCoords);

      if (!activeCoords) {
        notify(
          'error',
          rtl
            ? 'تعذر استخراج إحداثيات المطعم.'
            : 'Could not extract restaurant coordinates.'
        );
        return;
      }

      const freshGps = await getBestGpsPosition();
      setUserCoords(freshGps);
      setGpsStatus('ready');
      setGpsMessage('');

      const liveDistance = Math.round(
        haversineDistanceMeters(freshGps, activeCoords)
      );
      if (liveDistance > freshRange) {
        notify(
          'error',
          rtl
            ? `أنت خارج النطاق المسموح (${liveDistance}م من أصل ${freshRange}م).`
            : `Outside allowed range (${liveDistance}m of ${freshRange}m).`
        );
        return;
      }

      const nowTime = getCurrentTimeHhMm();
      const faceTag = verifiedFace ? ' | FaceVerified' : '';
      const gpsLabel = `GPS ${liveDistance}m/${freshRange}m${faceTag}`;
      let nextBreakIn = existingBreakIn;
      let nextBreakOut = existingBreakOut;

      if (actionType === 'break_toggle') {
        const starting = !nextBreakIn;
        if (starting) {
          nextBreakIn = nowTime;
          nextBreakOut = null;
        } else if (!nextBreakOut) {
          nextBreakOut = nowTime;
        }
      }

      let workedDurationStr: string | null = null;
      if (actionType === 'check_out') {
        const effectiveIn = currentAtt?.check_in || nowTime;
        const mins = computeWorkedMinutes(effectiveIn, nowTime);
        workedDurationStr = formatDurationHoursMinutes(mins, rtl);
      }

      const nextNotes = buildUpdatedNotes(
        currentAtt?.notes,
        gpsLabel,
        nextBreakIn,
        nextBreakOut,
        workedDurationStr
      );

      if (actionType === 'check_in') {
        if (currentAtt) {
          const { error } = await supabase
            .from('staff_attendance')
            .update({
              status: 'present',
              check_in: currentAtt.check_in || nowTime,
              check_out: null,
              notes: nextNotes,
            })
            .eq('id', currentAtt.id)
            .eq('restaurant_id', targetRestId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('staff_attendance').insert({
            restaurant_id: targetRestId,
            staff_id: staffMember.id,
            work_date: todayStr,
            status: 'present',
            check_in: nowTime,
            check_out: null,
            notes: nextNotes,
          });
          if (error) throw error;
        }
        setClockTick((c) => c + 1);
        notify(
          'success',
          rtl
            ? `تم التحقق بالوجه وبدء حساب وقت الدخول الساعة ${nowTime}`
            : `Face verified & Check In started at ${nowTime}`
        );
      } else if (actionType === 'check_out') {
        setShiftEndAlertVisible(false);
        if (currentAtt) {
          const { error } = await supabase
            .from('staff_attendance')
            .update({
              check_out: nowTime,
              notes: nextNotes,
            })
            .eq('id', currentAtt.id)
            .eq('restaurant_id', targetRestId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('staff_attendance').insert({
            restaurant_id: targetRestId,
            staff_id: staffMember.id,
            work_date: todayStr,
            status: 'present',
            check_in: null,
            check_out: nowTime,
            notes: nextNotes,
          });
          if (error) throw error;
        }
        notify(
          'success',
          rtl
            ? `تم تسجيل الخروج الساعة ${nowTime}${
                workedDurationStr ? ` • مدة الدخول: ${workedDurationStr}` : ''
              }`
            : `Checked out at ${nowTime}${
                workedDurationStr
                  ? ` • Check-in duration: ${workedDurationStr}`
                  : ''
              }`
        );
      } else if (actionType === 'break_toggle') {
        const isStartingNow = Boolean(nextBreakIn && !nextBreakOut);
        if (currentAtt) {
          const { error } = await supabase
            .from('staff_attendance')
            .update({
              notes: nextNotes,
            })
            .eq('id', currentAtt.id)
            .eq('restaurant_id', targetRestId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('staff_attendance').insert({
            restaurant_id: targetRestId,
            staff_id: staffMember.id,
            work_date: todayStr,
            status: 'present',
            check_in: nowTime,
            check_out: null,
            notes: nextNotes,
          });
          if (error) throw error;
        }

        notify(
          'success',
          isStartingNow
            ? rtl
              ? `بدأت الاستراحة الساعة ${nowTime}`
              : `Break started at ${nowTime}`
            : rtl
            ? `انتهت الاستراحة الساعة ${nowTime}`
            : `Break ended at ${nowTime}`
        );
      }

      await loadMemberRecords(staffMember);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          (rtl
            ? 'تعذر التحقق من الموقع أو حفظ الحضور.'
            : 'Failed to verify GPS or save punch.')
      );
    } finally {
      punchLockRef.current = false;
      setActivePunchType(null);
      setActionBusy(false);
    }
  };

  const handleAttendancePunch = async (actionType: PunchActionType) => {
    if (punchLockRef.current || isPunchBusy) return;

    if (actionType === 'check_in' && alreadyCheckedIn && !alreadyCheckedOut) {
      return;
    }

    if (
      actionType === 'check_out' &&
      (!alreadyCheckedIn || alreadyCheckedOut)
    ) {
      return;
    }

    if (actionType === 'break_toggle' && breakCompleted) {
      return;
    }

    if (actionType === 'check_in' || actionType === 'check_out') {
      punchLockRef.current = true;
      setPendingFaceAction(actionType);
      setCapturedSnapUrl(null);
      setFaceModalOpen(true);
      window.setTimeout(() => {
        punchLockRef.current = false;
      }, 300);
      return;
    }

    await executePunchInDatabase(actionType, false);
  };

  const handleConfirmFaceVerification = async () => {
    if (punchLockRef.current || isPunchBusy) return;
    if (!pendingFaceAction || !staffMember) return;

    if (!facePhotoUrl) {
      if (!capturedSnapUrl) {
        notify(
          'error',
          rtl
            ? 'التقط صورة للوجه أولاً لحفظ بصمة الوجه.'
            : 'Capture your face photo first to enroll.'
        );
        return;
      }
      handleSaveReferenceFaceUrl(capturedSnapUrl);
      const nextAction = pendingFaceAction;
      setFaceModalOpen(false);
      setPendingFaceAction(null);
      await executePunchInDatabase(nextAction, true);
      return;
    }

    if (!capturedSnapUrl) {
      notify(
        'error',
        rtl
          ? 'التقط صورة مباشرة للتحقق من مطابقة الوجه.'
          : 'Capture a live photo to verify your face.'
      );
      return;
    }

    const refImg = new Image();
    refImg.crossOrigin = 'anonymous';
    refImg.src = facePhotoUrl;

    const liveImg = new Image();
    liveImg.src = capturedSnapUrl;

    await Promise.all([
      new Promise<void>((res) => {
        if (refImg.complete) res();
        else {
          refImg.onload = () => res();
          refImg.onerror = () => res();
        }
      }),
      new Promise<void>((res) => {
        if (liveImg.complete) res();
        else {
          liveImg.onload = () => res();
          liveImg.onerror = () => res();
        }
      }),
    ]);

    const refVec = computeFaceVector(refImg);
    const liveVec = computeFaceVector(liveImg);
    const score = cosineSimilarity(refVec, liveVec);

    if (score < 0.35) {
      notify(
        'error',
        rtl
          ? 'لم تتطابق صورة الوجه مع الصورة المحفوظة. أعد المحاولة في إضاءة واضحة.'
          : 'Face did not match your saved reference photo. Try again in good lighting.'
      );
      return;
    }

    const nextAction = pendingFaceAction;
    setFaceModalOpen(false);
    setPendingFaceAction(null);
    await executePunchInDatabase(nextAction, true);
  };

  const todayMonToSunIdx = useMemo(() => getMonToSunIndex(todayStr), [todayStr]);
  const isWeekendNow = todayMonToSunIdx >= 5;

  const visibleScheduleCards = useMemo(() => {
    const currentMonday = getMondayOfWeek(todayStr);

    const week1Days = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(currentMonday);
      d.setDate(currentMonday.getDate() + idx);
      const iso = toIsoDate(d);
      const meta = WEEK_DAYS_MON_TO_SUN[idx];
      const dbRow =
        twoWeekSchedules.find(
          (r) => Number(r.week_number) === 1 && r.day_of_week === meta.key
        ) || null;

      return {
        key: `w1-${meta.key}`,
        weekNumber: 1,
        iso: dbRow?.work_date || iso,
        dayLabel: meta,
        scheduleRow: dbRow,
      };
    });

    if (!isWeekendNow) {
      return week1Days;
    }

    const nextMonday = new Date(currentMonday);
    nextMonday.setDate(currentMonday.getDate() + 7);

    const week2Days = Array.from({ length: 7 }, (_, idx) => {
      const d = new Date(nextMonday);
      d.setDate(nextMonday.getDate() + idx);
      const iso = toIsoDate(d);
      const meta = WEEK_DAYS_MON_TO_SUN[idx];
      const dbRow =
        twoWeekSchedules.find(
          (r) => Number(r.week_number) === 2 && r.day_of_week === meta.key
        ) || null;

      return {
        key: `w2-${meta.key}`,
        weekNumber: 2,
        iso: dbRow?.work_date || iso,
        dayLabel: meta,
        scheduleRow: dbRow,
      };
    });

    return [...week1Days, ...week2Days];
  }, [todayStr, twoWeekSchedules, isWeekendNow]);

  const activeShiftsCount = useMemo(
    () =>
      twoWeekSchedules.filter(
        (s) => !s.is_day_off_or_leave && Boolean(s.start_time && s.end_time)
      ).length,
    [twoWeekSchedules]
  );

  const presentCount = useMemo(
    () =>
      attendanceList.filter(
        (a) => a.status === 'present' || a.status === 'late'
      ).length,
    [attendanceList]
  );

  const isOnBreak = Boolean(
    parsedTodayTimes.breakIn && !parsedTodayTimes.breakOut
  );
  const breakCompleted = Boolean(
    parsedTodayTimes.breakIn && parsedTodayTimes.breakOut
  );

  const displayStoreName =
    restaurantName ||
    staffMember?.restaurant_name ||
    resolvedRestaurantId ||
    routeParamId;

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:244 245 248; --fg:10 12 20; --muted:92 100 112; --line:0 0 0; }
        .dark { --bg:5 6 10; --panel:11 13 20; --panel-2:15 17 25; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
      `}</style>

      {/* MOBILE-SAFE TOP BAR */}
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 min-h-16 py-2 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            {restaurantLogoUrl ? (
              <img
                src={restaurantLogoUrl}
                alt={displayStoreName}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
              />
            ) : (
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-600/25 shrink-0">
                <ChefHat className="w-4 h-4 text-white" aria-hidden />
              </div>
            )}
            <div className="min-w-0 leading-tight">
              <h1 className="text-xs sm:text-base font-black truncate">
                {displayStoreName}
              </h1>
              <p className="text-[10px] text-[rgb(var(--muted))] font-semibold truncate">
                {staffMember
                  ? `${staffMember.full_name} • ${
                      rtl
                        ? ROLE_LABELS[staffMember.role].ar
                        : ROLE_LABELS[staffMember.role].en
                    }`
                  : rtl
                  ? 'بوابة فريق العمل'
                  : 'Staff Portal'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => applyAndPersistLang(e.target.value as LangCode)}
              className="px-2 py-1.5 sm:px-2.5 sm:py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[11px] sm:text-xs font-black cursor-pointer max-w-[84px] sm:max-w-none truncate"
            >
              {SUPPORTED_LANGS.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden />
              ) : (
                <Moon className="w-4 h-4" aria-hidden />
              )}
            </button>

            {staffMember && (
              <>
                <button
                  type="button"
                  onClick={openProfileModal}
                  aria-label="Profile settings"
                  className="inline-flex items-center gap-1 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 p-2 sm:px-3 sm:py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <UserCog
                    className="w-4 h-4 text-indigo-500"
                    aria-hidden
                  />
                  <span className="hidden md:inline">
                    {rtl ? 'حسابي' : 'Profile'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 border border-rose-500/25 px-2.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden />
                  <span className="hidden sm:inline">
                    {rtl ? 'خروج' : 'Sign out'}
                  </span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-8 space-y-4 sm:space-y-6">
        {staffMember && shiftEndAlertVisible && (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl px-4 py-3.5 bg-amber-500/15 border border-amber-500/40 text-amber-400 shadow-lg"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <BellRing
                className="w-5 h-5 shrink-0 mt-0.5 animate-bounce text-amber-400"
                aria-hidden
              />
              <div className="text-xs font-bold leading-relaxed min-w-0">
                <div className="font-black text-amber-300">
                  {rtl
                    ? `تنبيه: لقد انتهى وقت عملك اليومي (${todayScheduledEndTime}).`
                    : `Notice: Your daily work shift ended at ${todayScheduledEndTime}.`}
                </div>
                <div className="text-[11px] opacity-90">
                  {rtl
                    ? 'لا تنسَ تسجيل الخروج (Check Out). سيتكرر هذا الإشعار مع الرنة كل 10 دقائق حتى تسجل خروجك.'
                    : 'Remember to Check Out. This alert and ringtone repeat every 10 minutes until you check out.'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => playShiftEndRingtone()}
              className="px-3 py-1.5 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-[11px] font-black text-amber-300 shrink-0 self-end sm:self-center cursor-pointer"
            >
              {rtl ? 'إعادة الرنة' : 'Ring Again'}
            </button>
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`flex items-start sm:items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-bold border ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2
                className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0"
                aria-hidden
              />
            ) : (
              <AlertCircle
                className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0"
                aria-hidden
              />
            )}
            <span className="break-words min-w-0">{feedback.text}</span>
          </div>
        )}

        {!staffMember ? (
          <div className="max-w-md mx-auto mt-2 sm:mt-8 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-8 shadow-2xl space-y-5">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-500 text-[11px] font-black">
                <KeyRound className="w-3.5 h-3.5" aria-hidden />
                <span>{rtl ? 'دخول الموظف' : 'Staff Sign In'}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black">
                {rtl
                  ? 'مرحباً بك في مساحة الفريق'
                  : 'Welcome to Your Staff Space'}
              </h2>
              <p className="text-xs text-[rgb(var(--muted))] leading-[1.6]">
                {rtl
                  ? 'أدخل اسم المستخدم وكلمة السر الخاصة بك للاطلاع على حضورك وجدول عملك.'
                  : 'Sign in with your username and password to view your attendance and weekly shifts.'}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[rgb(var(--panel-2)/0.55)] border border-[rgb(var(--line)/0.08)] space-y-3">
              <div className="flex items-center gap-3 min-w-0">
                {restaurantLogoUrl ? (
                  <img
                    src={restaurantLogoUrl}
                    alt={displayStoreName}
                    className="w-10 h-10 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-xl bg-[rgb(var(--panel))] flex items-center justify-center shrink-0">
                    <ImageIcon
                      className="w-4 h-4 text-[rgb(var(--muted))]"
                      aria-hidden
                    />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'اسم المطعم' : 'Restaurant Name'}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={displayStoreName || '—'}
                    className={readOnlyCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  Restaurant ID
                </label>
                <input
                  type="text"
                  readOnly
                  value={resolvedRestaurantId || routeParamId}
                  className={`${readOnlyCls} font-mono text-[11px]`}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {rtl ? 'لغة الموظف (محفوظة)' : 'Staff Language (Saved)'}
                </label>
                <select
                  value={lang}
                  onChange={(e) =>
                    applyAndPersistLang(e.target.value as LangCode)
                  }
                  className={inputCls}
                >
                  {SUPPORTED_LANGS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  {rtl ? 'اسم المستخدم' : 'Username'}
                </label>
                <input
                  required
                  autoComplete="username"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder={rtl ? 'مثال: chef.ali123' : 'e.g. chef.ali123'}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  {rtl ? 'كلمة السر' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    required
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="••••••••"
                    className={`${inputCls} pe-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label="Toggle password visibility"
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    {showPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submittingLogin}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3 rounded-xl text-sm font-black shadow-lg shadow-indigo-600/25 transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {submittingLogin && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>{rtl ? 'تسجيل الدخول' : 'Sign In'}</span>
              </button>
            </form>
          </div>
        ) : loadingPortal ? (
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-10 flex items-center justify-center gap-3 text-sm font-bold text-[rgb(var(--muted))]">
            <Loader2
              className="w-5 h-5 animate-spin text-indigo-500"
              aria-hidden
            />
            <span>
              {rtl ? 'جاري تحميل بياناتك...' : 'Loading your records...'}
            </span>
          </div>
        ) : (
          <div className="space-y-4 sm:space-y-6">
            {/* MEMBER HEADER BANNER */}
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-500 text-[11px] font-black">
                    {rtl
                      ? ROLE_LABELS[staffMember.role].ar
                      : ROLE_LABELS[staffMember.role].en}
                  </span>
                  {displayStoreName && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[rgb(var(--muted))] truncate">
                      <Store className="w-3.5 h-3.5 shrink-0" aria-hidden />
                      <span className="truncate">{displayStoreName}</span>
                    </span>
                  )}
                </div>
                <h2 className="text-base sm:text-xl font-black truncate">
                  {staffMember.full_name}
                </h2>
                {todayWorkedMinutes !== null && (
                  <p className="text-xs font-bold text-indigo-400">
                    {alreadyCheckedOut
                      ? rtl
                        ? 'إجمالي مدة الدخول:'
                        : 'Total check-in duration:'
                      : rtl
                      ? 'مدة الدخول حتى الآن:'
                      : 'Elapsed check-in time:'}{' '}
                    <span className="tabular-nums">
                      {formatDurationHoursMinutes(todayWorkedMinutes, rtl)}
                    </span>
                  </p>
                )}
              </div>

              {facePhotoUrl && (
                <div className="inline-flex items-center gap-3 px-3 py-2 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] shrink-0">
                  <img
                    src={facePhotoUrl}
                    alt={staffMember.full_name}
                    className="w-14 h-14 rounded-full object-cover border-2 border-indigo-500/60 shrink-0"
                  />
                  <div className="text-xs">
                    <div className="font-black text-emerald-500">
                      {rtl ? 'بصمة الوجه محفوظة' : 'Face ID Saved'}
                    </div>
                    <div className="text-[11px] text-[rgb(var(--muted))]">
                      {staffMember.full_name}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* LOCATION & ATTENDANCE CONTROLS */}
            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <h3 className="text-sm font-black flex items-center gap-2">
                    <MapPin
                      className="w-4 h-4 text-indigo-500 shrink-0"
                      aria-hidden
                    />
                    <span>
                      {rtl ? 'الموقع والحضور' : 'Location & Attendance'}
                    </span>
                  </h3>
                  <p className="text-xs text-[rgb(var(--muted))] break-words leading-relaxed">
                    {restaurantCoords ? (
                      distanceMeters !== null ? (
                        <span
                          className={
                            isAtRestaurantSite
                              ? 'text-emerald-500 font-bold'
                              : 'text-rose-500 font-bold'
                          }
                        >
                          {rtl
                            ? `المسافة: ${distanceMeters}م • النطاق المسموح: ${allowedRangeMeters}م`
                            : `Distance: ${distanceMeters}m • Allowed range: ${allowedRangeMeters}m`}
                          {typeof userCoords?.accuracy === 'number'
                            ? rtl
                              ? ` (دقة GPS: ±${userCoords.accuracy}م)`
                              : ` (GPS accuracy: ±${userCoords.accuracy}m)`
                            : ''}
                        </span>
                      ) : (
                        gpsMessage ||
                        (rtl
                          ? 'بانتظار تحديد موقعك الحالي عبر GPS...'
                          : 'Waiting for your current GPS location...')
                      )
                    ) : resolvingCoords ? (
                      <span className="text-amber-500 font-bold">
                        {rtl
                          ? 'جاري استخراج إحداثيات المطعم...'
                          : 'Resolving restaurant coordinates...'}
                      </span>
                    ) : (
                      <span className="text-rose-500 font-bold">
                        {rtl
                          ? 'تعذر استخراج إحداثيات المطعم من الإعدادات.'
                          : 'Could not extract restaurant coordinates from settings.'}
                      </span>
                    )}
                  </p>
                  {gpsStatus === 'error' && gpsMessage && (
                    <p className="text-xs text-rose-500 font-semibold break-words">
                      {gpsMessage}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={requestGpsLocation}
                  disabled={gpsStatus === 'locating' || isPunchBusy}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 text-xs font-bold transition cursor-pointer shrink-0 self-start sm:self-auto disabled:opacity-60"
                >
                  {gpsStatus === 'locating' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Navigation
                      className="w-3.5 h-3.5 text-indigo-500"
                      aria-hidden
                    />
                  )}
                  <span>{rtl ? 'تحديث موقع GPS' : 'Refresh GPS'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
                <button
                  type="button"
                  disabled={
                    !isAtRestaurantSite ||
                    isPunchBusy ||
                    (alreadyCheckedIn && !alreadyCheckedOut)
                  }
                  onClick={() => handleAttendancePunch('check_in')}
                  className="py-3 px-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed min-w-0"
                >
                  {activePunchType === 'check_in' ? (
                    <Loader2
                      className="w-4 h-4 animate-spin shrink-0"
                      aria-hidden
                    />
                  ) : (
                    <ScanFace className="w-4 h-4 shrink-0" aria-hidden />
                  )}
                  <span className="truncate">
                    {alreadyCheckedIn && !alreadyCheckedOut
                      ? rtl
                        ? `قيد العمل منذ (${todayAttendance?.check_in})`
                        : `Working since (${todayAttendance?.check_in})`
                      : rtl
                      ? 'دخول العمل (Check In)'
                      : 'Check In'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!isAtRestaurantSite || isPunchBusy || breakCompleted}
                  onClick={() => handleAttendancePunch('break_toggle')}
                  className="py-3 px-3.5 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed min-w-0"
                >
                  {activePunchType === 'break_toggle' ? (
                    <Loader2
                      className="w-4 h-4 animate-spin shrink-0"
                      aria-hidden
                    />
                  ) : (
                    <Coffee className="w-4 h-4 shrink-0" aria-hidden />
                  )}
                  <span className="truncate">
                    {breakCompleted
                      ? rtl
                        ? `انتهت الاستراحة (${parsedTodayTimes.breakIn} - ${parsedTodayTimes.breakOut})`
                        : `Break Done (${parsedTodayTimes.breakIn} - ${parsedTodayTimes.breakOut})`
                      : isOnBreak
                      ? rtl
                        ? 'إنهاء الاستراحة (Break Out)'
                        : 'Break Out'
                      : rtl
                      ? 'بدء الاستراحة (Break In)'
                      : 'Break In'}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={
                    !isAtRestaurantSite ||
                    isPunchBusy ||
                    !alreadyCheckedIn ||
                    alreadyCheckedOut
                  }
                  onClick={() => handleAttendancePunch('check_out')}
                  className="py-3 px-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed min-w-0"
                >
                  {activePunchType === 'check_out' ? (
                    <Loader2
                      className="w-4 h-4 animate-spin shrink-0"
                      aria-hidden
                    />
                  ) : (
                    <ScanFace className="w-4 h-4 shrink-0" aria-hidden />
                  )}
                  <span className="truncate">
                    {alreadyCheckedOut
                      ? rtl
                        ? `تم الخروج (${todayAttendance?.check_out})`
                        : `Checked Out (${todayAttendance?.check_out})`
                      : rtl
                      ? 'خروج من العمل (Check Out)'
                      : 'Check Out'}
                  </span>
                </button>
              </div>
            </section>

            {/* SUMMARY CARDS */}
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3.5 sm:p-4 min-w-0">
                <div className="text-[11px] font-bold text-[rgb(var(--muted))] truncate">
                  {rtl ? 'أيام الحضور' : 'Attendance Days'}
                </div>
                <div className="text-xl sm:text-2xl font-black text-emerald-500 mt-1 tabular-nums">
                  {presentCount}
                </div>
              </div>
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3.5 sm:p-4 min-w-0">
                <div className="text-[11px] font-bold text-[rgb(var(--muted))] truncate">
                  {rtl ? 'ورديات العمل' : 'Work Shifts'}
                </div>
                <div className="text-xl sm:text-2xl font-black text-indigo-500 mt-1 tabular-nums">
                  {activeShiftsCount}
                </div>
              </div>
            </div>

            {/* SECTION TABS */}
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-2 flex flex-wrap gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeTab === 'overview'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden />
                <span>{rtl ? 'نظرة عامة' : 'Overview'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('attendance')}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeTab === 'attendance'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4" aria-hidden />
                <span>{rtl ? 'حضوري' : 'My Attendance'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('schedule')}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeTab === 'schedule'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <CalendarDays
                  className="w-3.5 h-3.5 sm:w-4 sm:h-4"
                  aria-hidden
                />
                <span>
                  {rtl ? 'جدول العمل (الإثنين - الأحد)' : 'Weekly Schedule'}
                </span>
              </button>
            </div>

            {/* 1. MY ATTENDANCE WITH CHECK-IN DURATION (EXCLUDING BREAK) */}
            {(activeTab === 'overview' || activeTab === 'attendance') && (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
                <h3 className="text-sm font-black flex items-center gap-2">
                  <Clock className="w-4 h-4 text-indigo-500" aria-hidden />
                  <span>{rtl ? 'سجل الحضور' : 'My Attendance'}</span>
                </h3>

                {attendanceList.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-6 text-center">
                    {rtl
                      ? 'لا توجد سجلات حضور مسجلة لك بعد.'
                      : 'No attendance records found.'}
                  </p>
                ) : (
                  <div className="divide-y divide-[rgb(var(--line)/0.08)]">
                    {attendanceList.map((rec) => {
                      const st = ATTENDANCE_LABELS[rec.status];
                      const bIn =
                        rec.notes?.match(/BreakIn:(\d{2}:\d{2})/)?.[1] || null;
                      const bOut =
                        rec.notes?.match(/BreakOut:(\d{2}:\d{2})/)?.[1] || null;
                      const workedMins = computeWorkedMinutes(
                        rec.check_in,
                        rec.check_out
                      );
                      const workedLabel = formatDurationHoursMinutes(
                        workedMins,
                        rtl
                      );
                      const cleanNote = (rec.notes || '')
                        .replace(/BreakIn:\d{2}:\d{2}/g, '')
                        .replace(/BreakOut:\d{2}:\d{2}/g, '')
                        .replace(/Worked:[^|]+/g, '')
                        .replace(/\|\s*\|/g, '|')
                        .trim()
                        .replace(/^\||\|$/g, '')
                        .trim();

                      return (
                        <div
                          key={rec.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <span className="text-xs font-black tabular-nums">
                              {rec.work_date}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${st.badgeCls}`}
                            >
                              {rtl ? st.ar : st.en}
                            </span>
                            {rec.check_in && (
                              <span className="text-xs text-[rgb(var(--muted))] tabular-nums">
                                {rtl ? 'دخول:' : 'In:'} {rec.check_in}
                              </span>
                            )}
                            {bIn && (
                              <span className="text-xs text-amber-500 tabular-nums">
                                {rtl ? 'استراحة:' : 'Break:'} {bIn}
                                {bOut ? ` - ${bOut}` : ''}
                              </span>
                            )}
                            {rec.check_out && (
                              <span className="text-xs text-[rgb(var(--muted))] tabular-nums">
                                {rtl ? 'خروج:' : 'Out:'} {rec.check_out}
                              </span>
                            )}
                            {workedLabel && (
                              <span className="px-2.5 py-0.5 rounded-lg text-[11px] font-black bg-indigo-500/15 text-indigo-400 tabular-nums">
                                {rtl ? 'مدة الدخول:' : 'Check-in time:'}{' '}
                                {workedLabel}
                              </span>
                            )}
                          </div>
                          {cleanNote && (
                            <span className="text-[11px] text-[rgb(var(--muted))] break-words">
                              {cleanNote}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {/* 2. WEEKLY SCHEDULE */}
            {(activeTab === 'overview' || activeTab === 'schedule') && (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-sm font-black flex items-center gap-2">
                    <CalendarDays
                      className="w-4 h-4 text-indigo-500 shrink-0"
                      aria-hidden
                    />
                    <span>
                      {isWeekendNow
                        ? rtl
                          ? 'جدول العمل الحالي + السبت والأحد والأسبوع المقبل'
                          : 'Current Week + Weekend & Next Week'
                        : rtl
                        ? 'جدول أوقات العمل الأسبوعي (الإثنين إلى الأحد)'
                        : 'Weekly Work Schedule (Mon – Sun)'}
                    </span>
                  </h3>
                  <span className="text-[11px] font-bold text-[rgb(var(--muted))]">
                    {isWeekendNow
                      ? rtl
                        ? 'يعرض الأسبوع الحالي والسبت والأحد والأسبوع الجاي (يعود للإثنين–الأحد يوم الإثنين)'
                        : 'Showing current week plus weekend & next week until Monday'
                      : rtl
                      ? 'يعرض الأسبوع الحالي من الإثنين إلى الأحد (يُضاف السبت والأحد والأسبوع المقبل يوم السبت)'
                      : 'Showing current week Mon–Sun (weekend & next week appear on Saturday)'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
                  {visibleScheduleCards.map((card) => {
                    const isToday = card.iso === todayStr;
                    const row = card.scheduleRow;
                    const isOffOrLeave = Boolean(row?.is_day_off_or_leave);
                    const hasShift =
                      !isOffOrLeave &&
                      Boolean(row?.start_time && row?.end_time);
                    const noteMeta =
                      row?.day_note_type && row.day_note_type !== 'none'
                        ? DAY_NOTE_LABELS[row.day_note_type] || {
                            ar: row.day_note_type,
                            en: row.day_note_type,
                            badgeCls: 'bg-amber-500/15 text-amber-500',
                          }
                        : null;

                    return (
                      <div
                        key={card.key}
                        className={`rounded-2xl p-3.5 border flex flex-col justify-between gap-2 min-w-0 ${
                          isToday
                            ? 'bg-indigo-500/10 border-indigo-500/40'
                            : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.08)]'
                        }`}
                      >
                        <div className="space-y-1 border-b border-[rgb(var(--line)/0.08)] pb-2">
                          <div className="text-xs font-black flex items-center justify-between gap-1">
                            <span>
                              {rtl ? card.dayLabel.ar : card.dayLabel.en}
                            </span>
                            <div className="flex items-center gap-1">
                              {card.weekNumber === 2 && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded bg-violet-500/15 text-violet-400 font-bold">
                                  {rtl ? 'الأسبوع القادم' : 'Next Wk'}
                                </span>
                              )}
                              {isToday && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-600 text-white font-bold">
                                  {rtl ? 'اليوم' : 'Today'}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-[11px] font-mono text-[rgb(var(--muted))] tabular-nums">
                            {card.iso}
                          </div>
                        </div>

                        <div className="space-y-1.5 py-1">
                          {isOffOrLeave ? (
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                                noteMeta?.badgeCls ||
                                'bg-amber-500/15 text-amber-500'
                              }`}
                            >
                              {noteMeta
                                ? rtl
                                  ? noteMeta.ar
                                  : noteMeta.en
                                : rtl
                                ? 'إجازة / عطلة'
                                : 'Off / Leave'}
                            </span>
                          ) : hasShift ? (
                            <div className="rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.08)] p-2 space-y-1">
                              <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-500/15 text-indigo-500">
                                {rtl ? 'وقت العمل' : 'Work Hours'}
                              </span>
                              <div className="text-xs font-black text-indigo-500 tabular-nums">
                                {formatTimeHhMm(row?.start_time)} -{' '}
                                {formatTimeHhMm(row?.end_time)}
                              </div>
                            </div>
                          ) : (
                            <div className="text-[11px] text-[rgb(var(--muted))] py-2 text-center">
                              {rtl ? 'غير محدد' : 'Not set'}
                            </div>
                          )}

                          {noteMeta && !isOffOrLeave && (
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${noteMeta.badgeCls}`}
                            >
                              {rtl ? noteMeta.ar : noteMeta.en}
                            </span>
                          )}

                          {row?.owner_note && (
                            <p className="text-[10px] text-[rgb(var(--muted))] break-words">
                              {row.owner_note}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* MODAL: STAFF PROFILE (LOCAL FACE ID CAMERA/FILE WITHOUT STORAGE BUCKET) */}
      {profileModalOpen && staffMember && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => {
            stopProfileCamera();
            setProfileCamOpen(false);
            setProfileModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-7 relative shadow-2xl"
          >
            <button
              type="button"
              onClick={() => {
                stopProfileCamera();
                setProfileCamOpen(false);
                setProfileModalOpen(false);
              }}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <h3 className="text-lg font-black mb-1">
              {rtl ? 'تعديل الملف الشخصي' : 'Edit Profile'}
            </h3>
            <p className="text-xs text-[rgb(var(--muted))] mb-4">
              {rtl
                ? 'يمكنك تحديث الاسم، الهاتف، كلمة السر، أو صورة Face ID وحذفها.'
                : 'Update your name, phone, password, or edit/delete your Face ID photo.'}
            </p>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] space-y-3">
                <div className="flex items-center gap-3.5">
                  {profileFaceDraft ? (
                    <img
                      src={profileFaceDraft}
                      alt="Face ID"
                      className="w-20 h-20 rounded-full object-cover border-2 border-indigo-500/60 shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-full bg-[rgb(var(--panel))] border border-dashed border-[rgb(var(--line)/0.2)] flex items-center justify-center shrink-0">
                      <ScanFace
                        className="w-7 h-7 text-[rgb(var(--muted))]"
                        aria-hidden
                      />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="text-xs font-black">
                      {rtl ? 'صورة Face ID' : 'Face ID Photo'}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setProfileCamOpen((prev) => !prev)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 border border-indigo-500/30 text-[11px] font-bold transition cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" aria-hidden />
                        <span>{rtl ? 'كاميرا' : 'Camera'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => profileFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[rgb(var(--panel))] hover:bg-indigo-500/10 border border-[rgb(var(--line)/0.14)] text-[11px] font-bold transition cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden />
                        <span>{rtl ? 'ملف' : 'Upload'}</span>
                      </button>

                      {profileFaceDraft && (
                        <button
                          type="button"
                          onClick={() => setProfileFaceDraft(null)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 border border-rose-500/25 text-[11px] font-bold transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden />
                          <span>{rtl ? 'حذف' : 'Delete'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <input
                  ref={profileFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const dataUrl = await readFileAsPortraitDataUrl(file);
                      setProfileFaceDraft(dataUrl);
                    } catch {
                      notify(
                        'error',
                        rtl ? 'تعذر قراءة الصورة.' : 'Failed to read image.'
                      );
                    }
                    e.target.value = '';
                  }}
                />

                {profileCamOpen && (
                  <div className="space-y-2 pt-1">
                    <div className="w-40 h-40 mx-auto rounded-full overflow-hidden bg-black border-2 border-indigo-500/50">
                      <video
                        ref={profileVideoRef}
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleCaptureProfileFace}
                      className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
                    >
                      {rtl ? 'التقاط الصورة الآن' : 'Capture Photo Now'}
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {rtl ? 'الاسم الكامل' : 'Full Name'}
                </label>
                <input
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {rtl ? 'رقم الهاتف' : 'Phone Number'}
                </label>
                <input
                  type="tel"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  placeholder="+212 6..."
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {rtl ? 'كلمة المرور' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    type={showProfilePassword ? 'text' : 'password'}
                    value={profilePassword}
                    onChange={(e) => setProfilePassword(e.target.value)}
                    placeholder={
                      rtl ? 'أدخل كلمة المرور الجديدة' : 'Enter new password'
                    }
                    className={`${inputCls} pe-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowProfilePassword((prev) => !prev)}
                    aria-label="Toggle password visibility"
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    {showProfilePassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {rtl ? 'إعادة كلمة المرور' : 'Repeat Password'}
                </label>
                <div className="relative">
                  <input
                    type={showProfileRepeatPassword ? 'text' : 'password'}
                    value={profileRepeatPassword}
                    onChange={(e) => setProfileRepeatPassword(e.target.value)}
                    placeholder={
                      rtl ? 'أعد إدخال كلمة المرور' : 'Repeat your password'
                    }
                    className={`${inputCls} pe-10`}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setShowProfileRepeatPassword((prev) => !prev)
                    }
                    aria-label="Toggle repeat password visibility"
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    {showProfileRepeatPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-3 rounded-xl text-sm font-black cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {savingProfile && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>{rtl ? 'حفظ التغييرات' : 'Save Changes'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: 9:16 FACE VERIFICATION FOR CHECK IN / CHECK OUT */}
      {faceModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setFaceModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-sm w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-6 relative shadow-2xl space-y-3.5"
          >
            <button
              type="button"
              onClick={() => setFaceModalOpen(false)}
              aria-label="Close"
              className="absolute top-3.5 end-3.5 z-10 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="flex items-center gap-2 pe-8">
              <ScanFace
                className="w-5 h-5 text-indigo-500 shrink-0"
                aria-hidden
              />
              <h3 className="text-sm sm:text-base font-black truncate">
                {facePhotoUrl
                  ? rtl
                    ? 'التحقق ببصمة الوجه'
                    : 'Face Verification'
                  : rtl
                  ? 'تسجيل بصمة الوجه لأول مرة'
                  : 'Enroll Face ID'}
              </h3>
            </div>

            <p className="text-[11px] text-[rgb(var(--muted))] leading-relaxed">
              {facePhotoUrl
                ? rtl
                  ? 'التقط صورة لوجهك الآن لمقارنتها بالصورة المحفوظة قبل إتمام تسجيل الحضور/الانصراف.'
                  : 'Capture a live 9:16 face photo to verify against your saved reference image.'
                : rtl
                ? 'هذه أول مرة تسجل فيها؛ التقط صورة لوجهك (9:16) ليتم حفظها والتحقق منها لاحقاً.'
                : 'First time setup: capture your 9:16 face photo to save it for future verification.'}
            </p>

            {facePhotoUrl && (
              <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)]">
                <img
                  src={facePhotoUrl}
                  alt="Saved reference face"
                  className="w-16 h-16 rounded-full object-cover border-2 border-indigo-500/60 shrink-0"
                />
                <div className="text-xs min-w-0">
                  <div className="font-black truncate">
                    {rtl ? 'الصورة المرجعية المحفوظة' : 'Saved Reference Face'}
                  </div>
                  <div className="text-[11px] text-[rgb(var(--muted))] truncate">
                    {staffMember?.full_name}
                  </div>
                </div>
              </div>
            )}

            <div className="w-48 sm:w-56 mx-auto aspect-[9/16] max-h-[52dvh] rounded-2xl overflow-hidden bg-black relative border border-[rgb(var(--line)/0.14)] flex items-center justify-center">
              {capturedSnapUrl ? (
                <img
                  src={capturedSnapUrl}
                  alt="Captured face"
                  className="w-full h-full object-cover"
                />
              ) : cameraError ? (
                <p className="text-xs text-rose-400 p-3 text-center">
                  {cameraError}
                </p>
              ) : (
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="w-full h-full object-cover"
                />
              )}
            </div>

            {!facePhotoUrl && (
              <div>
                <input
                  ref={enrollFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const dataUrl = await readFileAsPortraitDataUrl(file);
                      setCapturedSnapUrl(dataUrl);
                    } catch {
                      notify(
                        'error',
                        rtl ? 'تعذر قراءة الصورة.' : 'Failed to read image.'
                      );
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => enrollFileInputRef.current?.click()}
                  className="w-full py-2 px-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon
                    className="w-4 h-4 text-indigo-500 shrink-0"
                    aria-hidden
                  />
                  <span>
                    {rtl ? 'أو اختر صورة من الجهاز' : 'Or choose photo from device'}
                  </span>
                </button>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleCaptureCameraPhoto}
                className="flex-1 py-2.5 px-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Camera
                  className="w-4 h-4 text-indigo-500 shrink-0"
                  aria-hidden
                />
                <span className="truncate">
                  {capturedSnapUrl
                    ? rtl
                      ? 'إعادة الالتقاط'
                      : 'Retake'
                    : rtl
                    ? 'التقاط صورة الوجه'
                    : 'Capture Face'}
                </span>
              </button>

              <button
                type="button"
                disabled={isPunchBusy}
                onClick={handleConfirmFaceVerification}
                className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isPunchBusy && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                )}
                <span className="truncate">
                  {facePhotoUrl
                    ? rtl
                      ? 'تحقق وأكمل'
                      : 'Verify & Punch'
                    : rtl
                    ? 'حفظ وأكمل'
                    : 'Save & Punch'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}