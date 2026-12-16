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
  Plane,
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
  Plus,
  X,
  Navigation,
  ScanFace,
  Camera,
  Image as ImageIcon,
} from 'lucide-react';
import {
  extractCoordsFromMapsUrl,
  resolveGoogleMapsCoords,
  haversineDistanceMeters,
  type LatLng,
} from '@/lib/googleMaps';
import MenuImageUploader from '@/components/MenuImageUploader';

/* ============================================================
   TYPES & CONSTANTS
   ============================================================ */
type LangCode = 'ar' | 'en' | 'es' | 'fr' | 'ru';
type StaffRole = 'chef' | 'waiter' | 'cashier';
type AttendanceStatus = 'present' | 'late' | 'absent' | 'off';
type LeaveType = 'holiday' | 'vacation';
type LeaveApprovalStatus = 'approved' | 'pending' | 'rejected';
type DayNoteType = 'none' | 'vacation' | 'holiday' | 'day_off';
type WeekDayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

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

interface StaffLeaveHoliday {
  id: string;
  restaurant_id: string;
  staff_id: string;
  leave_type: LeaveType;
  date_from: string;
  date_to: string;
  reason: string | null;
  approval_status: LeaveApprovalStatus | string;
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

const LEAVE_TYPE_LABELS: Record<
  LeaveType,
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
};

const APPROVAL_STATUS_LABELS: Record<
  string,
  { ar: string; en: string; badgeCls: string }
> = {
  approved: {
    ar: 'مقبول',
    en: 'Approved',
    badgeCls: 'bg-emerald-500/15 text-emerald-500',
  },
  pending: {
    ar: 'قيد الانتظار',
    en: 'Pending',
    badgeCls: 'bg-amber-500/15 text-amber-500',
  },
  rejected: {
    ar: 'مرفوض',
    en: 'Rejected',
    badgeCls: 'bg-rose-500/15 text-rose-500',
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

// Extracts @lat,lng or ?q=lat,lng (and general lat,lng patterns) from any Google Maps URL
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

  const qMatch = decoded.match(/[?&](?:q|ll|query|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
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

// Compute a normalized 24x24 luma + edge feature vector for face verification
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
    gray.push((0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255);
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

  const resolvedRestaurantId = useMemo(() => {
    if (typeof params?.id === 'string' && params.id.trim()) {
      return params.id.trim();
    }
    const match = pathname?.match(/\/staff\/([^/]+)/);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, pathname]);

  const sessionKey = useMemo(
    () => `${SESSION_STORAGE_PREFIX}${resolvedRestaurantId}`,
    [resolvedRestaurantId]
  );

  const langKey = useMemo(
    () => `${LANG_STORAGE_PREFIX}${resolvedRestaurantId}`,
    [resolvedRestaurantId]
  );

  const [lang, setLang] = useState<LangCode>('ar');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  // Restaurant info from public.restaurants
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

  // Login form state
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submittingLogin, setSubmittingLogin] = useState(false);

  // Authenticated staff state
  const [staffMember, setStaffMember] = useState<StaffSessionMember | null>(
    null
  );
  const [activeTab, setActiveTab] = useState<
    'overview' | 'attendance' | 'schedule' | 'leaves'
  >('overview');

  const [attendanceList, setAttendanceList] = useState<StaffAttendance[]>([]);
  const [twoWeekSchedules, setTwoWeekSchedules] = useState<
    StaffTwoWeekScheduleRow[]
  >([]);
  const [leavesHolidaysList, setLeavesHolidaysList] = useState<
    StaffLeaveHoliday[]
  >([]);
  const [loadingPortal, setLoadingPortal] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);

  // Profile modal state (name, password, phone)
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profilePassword, setProfilePassword] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Face biometric state (stored reference photo + camera verification modal)
  const [facePhotoUrl, setFacePhotoUrl] = useState<string | null>(null);
  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [pendingFaceAction, setPendingFaceAction] = useState<
    'check_in' | 'check_out' | null
  >(null);
  const [capturedSnapUrl, setCapturedSnapUrl] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Holiday / Vacation request modal
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveType, setLeaveType] = useState<LeaveType>('vacation');
  const [dateFrom, setDateFrom] = useState(getTodayIso());
  const [dateTo, setDateTo] = useState(getTodayIso());
  const [leaveReason, setLeaveReason] = useState('');

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const rtl = lang === 'ar';

  const faceStorageKey = useCallback(
    (memberId: string) =>
      `${FACE_REF_STORAGE_PREFIX}${resolvedRestaurantId}_${memberId}`,
    [resolvedRestaurantId]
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

    if (!resolvedRestaurantId) return;
    try {
      const savedLang = localStorage.getItem(langKey);
      if (isLangCode(savedLang)) {
        setLang(savedLang);
      }
    } catch {
      // ignore
    }
  }, [resolvedRestaurantId, langKey]);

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
    }, 4500);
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

  // Load restaurant info from public.restaurants
  const loadRestaurantInfo = useCallback(async () => {
    if (!resolvedRestaurantId) return;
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
      if (!resolvedRestaurantId || member.restaurant_id !== resolvedRestaurantId) {
        return;
      }
      const supabase = getSupabaseClient();
      if (!supabase) {
        notify('error', 'Supabase is not configured.');
        return;
      }

      setLoadingPortal(true);
      try {
        const [attRes, schedRes, leaveRes] = await Promise.all([
          supabase
            .from('staff_attendance')
            .select('*')
            .eq('restaurant_id', resolvedRestaurantId)
            .eq('staff_id', member.id)
            .order('work_date', { ascending: false }),
          supabase
            .from('staff_two_week_schedules')
            .select('*')
            .eq('restaurant_id', resolvedRestaurantId)
            .eq('staff_id', member.id)
            .order('week_number', { ascending: true }),
          supabase
            .from('staff_leaves_holidays')
            .select('*')
            .eq('restaurant_id', resolvedRestaurantId)
            .eq('staff_id', member.id)
            .order('date_from', { ascending: false }),
        ]);

        if (attRes.error) throw attRes.error;
        if (schedRes.error) throw schedRes.error;
        if (leaveRes.error) throw leaveRes.error;

        setAttendanceList((attRes.data ?? []) as StaffAttendance[]);
        setTwoWeekSchedules(
          (schedRes.data ?? []) as StaffTwoWeekScheduleRow[]
        );
        setLeavesHolidaysList((leaveRes.data ?? []) as StaffLeaveHoliday[]);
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
    if (!resolvedRestaurantId) return;
    try {
      const raw = sessionStorage.getItem(sessionKey);
      if (raw) {
        const parsed = JSON.parse(raw) as StaffSessionMember;
        if (
          parsed?.id &&
          parsed?.username &&
          parsed?.restaurant_id === resolvedRestaurantId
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
  }, [resolvedRestaurantId, sessionKey, faceStorageKey, loadMemberRecords]);

  useEffect(() => {
    if (staffMember) {
      requestGpsLocation();
    }
  }, [staffMember, requestGpsLocation]);

  // Open Profile Modal with current staff data
  const openProfileModal = async () => {
    if (!staffMember || !resolvedRestaurantId) return;
    setProfileName(staffMember.full_name || '');
    setProfilePhone(staffMember.phone || '');
    setProfilePassword('');
    setProfileModalOpen(true);

    const supabase = getSupabaseClient();
    if (supabase) {
      const { data } = await supabase
        .from('restaurant_staff')
        .select('full_name, phone, password_plain')
        .eq('id', staffMember.id)
        .eq('restaurant_id', resolvedRestaurantId)
        .maybeSingle();

      if (data) {
        if (typeof data.full_name === 'string') setProfileName(data.full_name);
        setProfilePhone(typeof data.phone === 'string' ? data.phone : '');
        if (typeof data.password_plain === 'string') {
          setProfilePassword(data.password_plain);
        }
      }
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!staffMember || !resolvedRestaurantId) return;
    const trimmedName = profileName.trim();
    if (!trimmedName) {
      notify(
        'error',
        rtl ? 'يرجى إدخال الاسم الكامل.' : 'Please enter your full name.'
      );
      return;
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
        .eq('restaurant_id', resolvedRestaurantId);

      if (error) throw error;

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

  // Camera stream lifecycle for Face Verification modal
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
          video: { facingMode: 'user' },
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
    const w = video.videoWidth || 480;
    const h = video.videoHeight || 360;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setCapturedSnapUrl(dataUrl);
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !resolvedRestaurantId) {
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
      const { data, error } = await supabase.rpc('staff_login', {
        p_restaurant_id: resolvedRestaurantId,
        p_username: cleanUser,
        p_password: cleanPass,
      });

      if (error) throw error;

      const row = Array.isArray(data) ? data[0] : data;
      if (!row || row.restaurant_id !== resolvedRestaurantId) {
        notify(
          'error',
          rtl
            ? 'اسم المستخدم أو كلمة السر غير صحيحة لهذا المطعم.'
            : 'Invalid username or password for this restaurant.'
        );
        return;
      }

      if (!row.is_active) {
        notify(
          'error',
          rtl
            ? 'هذا الحساب متوقف حالياً، تواصل مع إدارة المطعم.'
            : 'This staff account is inactive.'
        );
        return;
      }

      const member: StaffSessionMember = {
        ...(row as StaffSessionMember),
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
    stopCameraStream();
    setFaceModalOpen(false);
    setPendingFaceAction(null);
    setProfileModalOpen(false);
    setStaffMember(null);
    setAttendanceList([]);
    setTwoWeekSchedules([]);
    setLeavesHolidaysList([]);
    setPasswordInput('');
    try {
      sessionStorage.removeItem(sessionKey);
    } catch {
      // ignore
    }
  };

  /* ============================================================
     GPS-GATED + FACE-VERIFIED ATTENDANCE ACTIONS
     ============================================================ */
  const todayStr = getTodayIso();
  const todayAttendance = useMemo(
    () => attendanceList.find((a) => a.work_date === todayStr) || null,
    [attendanceList, todayStr]
  );

  const parsedTodayTimes = useMemo(() => {
    const notes = todayAttendance?.notes || '';
    const breakInMatch = notes.match(/BreakIn:(\d{2}:\d{2})/);
    const breakOutMatch = notes.match(/BreakOut:(\d{2}:\d{2})/);
    return {
      breakIn: breakInMatch?.[1] || null,
      breakOut: breakOutMatch?.[1] || null,
    };
  }, [todayAttendance]);

  const buildUpdatedNotes = (
    existingNotes: string | null | undefined,
    gpsLabel: string,
    breakIn: string | null,
    breakOut: string | null
  ) => {
    const cleaned = (existingNotes || '')
      .replace(/BreakIn:\d{2}:\d{2}/g, '')
      .replace(/BreakOut:\d{2}:\d{2}/g, '')
      .replace(/GPS [^|]+/g, '')
      .replace(/\|\s*\|/g, '|')
      .trim()
      .replace(/^\||\|$/g, '')
      .trim();

    const parts = [gpsLabel];
    if (breakIn) parts.push(`BreakIn:${breakIn}`);
    if (breakOut) parts.push(`BreakOut:${breakOut}`);
    if (cleaned) parts.push(cleaned);
    return parts.join(' | ');
  };

  const executePunchInDatabase = async (
    actionType: 'check_in' | 'check_out' | 'break_toggle',
    verifiedFace: boolean
  ) => {
    if (!staffMember || !resolvedRestaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setActionBusy(true);
    try {
      let activeCoords = restaurantCoords;
      if (!activeCoords) {
        const { data: restRow } = await supabase
          .from('restaurants')
          .select('latitude, longitude, google_maps_url')
          .eq('id', resolvedRestaurantId)
          .maybeSingle();

        activeCoords = await resolveRestaurantCoordinates(
          restRow?.latitude,
          restRow?.longitude,
          typeof restRow?.google_maps_url === 'string'
            ? restRow.google_maps_url
            : googleMapsUrl
        );
      }

      if (activeCoords) {
        setRestaurantCoords(activeCoords);
      }

      if (!activeCoords) {
        notify(
          'error',
          rtl
            ? 'تعذر استخراج إحداثيات المطعم من رابط Google Maps أو الإحداثيات المحفوظة.'
            : 'Could not extract restaurant coordinates from Google Maps URL or saved coordinates.'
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
      if (liveDistance > allowedRangeMeters) {
        notify(
          'error',
          rtl
            ? `أنت خارج النطاق المسموح (${liveDistance}م من أصل ${allowedRangeMeters}م).`
            : `Outside allowed range (${liveDistance}m of ${allowedRangeMeters}m).`
        );
        return;
      }

      const nowTime = getCurrentTimeHhMm();
      const faceTag = verifiedFace ? ' | FaceVerified' : '';
      const gpsLabel = `GPS ${liveDistance}m/${allowedRangeMeters}m${faceTag}`;
      let nextBreakIn = parsedTodayTimes.breakIn;
      let nextBreakOut = parsedTodayTimes.breakOut;

      if (actionType === 'break_toggle') {
        const starting = !nextBreakIn || Boolean(nextBreakOut);
        if (starting) {
          nextBreakIn = nowTime;
          nextBreakOut = null;
        } else {
          nextBreakOut = nowTime;
        }
      }

      const nextNotes = buildUpdatedNotes(
        todayAttendance?.notes,
        gpsLabel,
        nextBreakIn,
        nextBreakOut
      );

      if (actionType === 'check_in') {
        if (todayAttendance) {
          const { error } = await supabase
            .from('staff_attendance')
            .update({
              status: 'present',
              check_in: todayAttendance.check_in || nowTime,
              notes: nextNotes,
            })
            .eq('id', todayAttendance.id)
            .eq('restaurant_id', resolvedRestaurantId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('staff_attendance').insert({
            restaurant_id: resolvedRestaurantId,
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
          rtl
            ? `تم التحقق بالوجه وتسجيل الدخول (Check In) الساعة ${nowTime}`
            : `Face verified & checked in at ${nowTime}`
        );
      } else if (actionType === 'check_out') {
        if (todayAttendance) {
          const { error } = await supabase
            .from('staff_attendance')
            .update({
              check_out: nowTime,
              notes: nextNotes,
            })
            .eq('id', todayAttendance.id)
            .eq('restaurant_id', resolvedRestaurantId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('staff_attendance').insert({
            restaurant_id: resolvedRestaurantId,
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
            ? `تم التحقق بالوجه وتسجيل الخروج (Check Out) الساعة ${nowTime}`
            : `Face verified & checked out at ${nowTime}`
        );
      } else if (actionType === 'break_toggle') {
        const isStartingNow = Boolean(nextBreakIn && !nextBreakOut);
        if (todayAttendance) {
          const { error } = await supabase
            .from('staff_attendance')
            .update({
              notes: nextNotes,
            })
            .eq('id', todayAttendance.id)
            .eq('restaurant_id', resolvedRestaurantId);
          if (error) throw error;
        } else {
          const { error } = await supabase.from('staff_attendance').insert({
            restaurant_id: resolvedRestaurantId,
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
              ? `بدأت الاستراحة (Break In) الساعة ${nowTime}`
              : `Break started at ${nowTime}`
            : rtl
            ? `انتهت الاستراحة (Break Out) الساعة ${nowTime}`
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
      setActionBusy(false);
    }
  };

  const handleAttendancePunch = async (
    actionType: 'check_in' | 'check_out' | 'break_toggle'
  ) => {
    if (actionType === 'check_in' || actionType === 'check_out') {
      setPendingFaceAction(actionType);
      setCapturedSnapUrl(null);
      setFaceModalOpen(true);
      return;
    }
    await executePunchInDatabase(actionType, false);
  };

  const handleConfirmFaceVerification = async () => {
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

  /* ============================================================
     ADD HOLIDAY / VACATION REQUEST -> staff_leaves_holidays
     ============================================================ */
  const handleSubmitLeaveRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!staffMember || !resolvedRestaurantId) return;
    if (dateTo < dateFrom) {
      notify(
        'error',
        rtl
          ? 'تاريخ النهاية يجب أن يكون مساوياً أو بعد تاريخ البداية.'
          : 'End date must be on or after start date.'
      );
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setActionBusy(true);
    try {
      const { error } = await supabase.from('staff_leaves_holidays').insert({
        restaurant_id: resolvedRestaurantId,
        staff_id: staffMember.id,
        leave_type: leaveType,
        date_from: dateFrom,
        date_to: dateTo,
        reason: leaveReason.trim() || null,
        approval_status: 'pending',
      });
      if (error) throw error;

      setLeaveModalOpen(false);
      setLeaveReason('');
      notify(
        'success',
        rtl
          ? 'تم إرسال طلب الإجازة/العطلة بانتظار تأكيد صاحب المطعم.'
          : 'Request submitted and waiting for restaurant owner confirmation.'
      );
      await loadMemberRecords(staffMember);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Failed to submit request.'
      );
    } finally {
      setActionBusy(false);
    }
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

  const displayStoreName =
    restaurantName || staffMember?.restaurant_name || resolvedRestaurantId;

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

      {/* TOP BAR WITH REAL RESTAURANT NAME, LOGO & PROFILE ICON */}
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.88)] backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-20 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {restaurantLogoUrl ? (
              <img
                src={restaurantLogoUrl}
                alt={displayStoreName}
                className="w-9 h-9 rounded-2xl object-cover border border-[rgb(var(--line)/0.12)] shadow-sm shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-600/25 shrink-0">
                <ChefHat className="w-4 h-4 text-white" aria-hidden />
              </div>
            )}
            <div className="min-w-0 leading-[1.25]">
              <h1 className="text-sm sm:text-base font-black truncate">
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

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => applyAndPersistLang(e.target.value as LangCode)}
              className="px-2.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-black hover:border-indigo-500/40 transition cursor-pointer"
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
              className="w-9 h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer"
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
                  title={rtl ? 'الملف الشخصي' : 'Profile'}
                  className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  <UserCog
                    className="w-4 h-4 text-indigo-500"
                    aria-hidden
                  />
                  <span className="hidden sm:inline">
                    {rtl ? 'حسابي' : 'Profile'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 border border-rose-500/25 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden />
                  <span>{rtl ? 'خروج' : 'Sign out'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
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

        {!staffMember ? (
          <div className="max-w-md mx-auto mt-4 sm:mt-8 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-6 sm:p-8 shadow-2xl space-y-5">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-500 text-[11px] font-black">
                <KeyRound className="w-3.5 h-3.5" aria-hidden />
                <span>{rtl ? 'دخول الموظف' : 'Staff Sign In'}</span>
              </div>
              <h2 className="text-xl font-black">
                {rtl
                  ? 'مرحباً بك في مساحة الفريق'
                  : 'Welcome to Your Staff Space'}
              </h2>
              <p className="text-xs text-[rgb(var(--muted))] leading-[1.6]">
                {rtl
                  ? 'أدخل اسم المستخدم وكلمة السر الخاصة بك للاطلاع على حضورك، جدول عملك، إجازاتك، والعطل.'
                  : 'Sign in with your username and password to view your attendance, weekly shifts, leaves, and holidays.'}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[rgb(var(--panel-2)/0.55)] border border-[rgb(var(--line)/0.08)] space-y-3">
              <div className="flex items-center gap-3">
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
                  value={resolvedRestaurantId}
                  className={`${readOnlyCls} font-mono`}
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
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-12 flex items-center justify-center gap-3 text-sm font-bold text-[rgb(var(--muted))]">
            <Loader2
              className="w-5 h-5 animate-spin text-indigo-500"
              aria-hidden
            />
            <span>
              {rtl ? 'جاري تحميل بياناتك...' : 'Loading your records...'}
            </span>
          </div>
        ) : (
          <div className="space-y-6">
            {/* MEMBER HEADER BANNER */}
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded-xl bg-indigo-500/15 text-indigo-500 text-xs font-black">
                    {rtl
                      ? ROLE_LABELS[staffMember.role].ar
                      : ROLE_LABELS[staffMember.role].en}
                  </span>
                  {displayStoreName && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[rgb(var(--muted))]">
                      <Store className="w-3.5 h-3.5" aria-hidden />
                      {displayStoreName}
                    </span>
                  )}
                </div>
                <h2 className="text-lg sm:text-xl font-black">
                  {staffMember.full_name}
                </h2>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap">
                {facePhotoUrl && (
                  <div className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)]">
                    <img
                      src={facePhotoUrl}
                      alt={staffMember.full_name}
                      className="w-8 h-8 rounded-lg object-cover border border-indigo-500/40 shrink-0"
                    />
                    <span className="text-[11px] font-bold text-emerald-500">
                      {rtl ? 'بصمة الوجه محفوظة' : 'Face ID Saved'}
                    </span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => setLeaveModalOpen(true)}
                  className="inline-flex items-center gap-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white px-3.5 py-2.5 rounded-xl text-xs font-black shadow-md shadow-indigo-600/20 transition cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden />
                  <span>
                    {rtl ? 'طلب إجازة / عطلة' : 'Add Holiday / Vacation'}
                  </span>
                </button>
              </div>
            </div>

            {/* GPS LOCATION + FACE VERIFICATION PUNCH CONTROLS */}
            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-black flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-indigo-500" aria-hidden />
                    <span>
                      {rtl
                        ? 'تسجيل الحضور والانصراف والاستراحة (GPS + بصمة الوجه)'
                        : 'GPS & Face Verification Punch'}
                    </span>
                  </h3>
                  <p className="text-xs text-[rgb(var(--muted))]">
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
                            ? `المسافة عن المطعم: ${distanceMeters}م • النطاق المسموح: ${allowedRangeMeters}م`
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
                          ? 'جاري استخراج إحداثيات المطعم من رابط Google Maps...'
                          : 'Resolving restaurant coordinates from Google Maps URL...'}
                      </span>
                    ) : (
                      <span className="text-rose-500 font-bold">
                        {rtl
                          ? 'تعذر استخراج الإحداثيات من رابط Google Maps. تأكد من حفظ الرابط في الإعدادات.'
                          : 'Could not extract coordinates from Google Maps link. Save it in settings.'}
                      </span>
                    )}
                  </p>
                  {gpsStatus === 'error' && gpsMessage && (
                    <p className="text-xs text-rose-500 font-semibold">
                      {gpsMessage}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={requestGpsLocation}
                  disabled={gpsStatus === 'locating'}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 text-xs font-bold transition cursor-pointer shrink-0 disabled:opacity-60"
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  disabled={!isAtRestaurantSite || actionBusy}
                  onClick={() => handleAttendancePunch('check_in')}
                  className="py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ScanFace className="w-4 h-4" aria-hidden />
                  <span>
                    {rtl ? 'دخول العمل (Check In)' : 'Check In'}
                    {todayAttendance?.check_in
                      ? ` (${todayAttendance.check_in})`
                      : ''}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!isAtRestaurantSite || actionBusy}
                  onClick={() => handleAttendancePunch('break_toggle')}
                  className="py-3 px-4 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <Coffee className="w-4 h-4" aria-hidden />
                  <span>
                    {isOnBreak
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
                  disabled={!isAtRestaurantSite || actionBusy}
                  onClick={() => handleAttendancePunch('check_out')}
                  className="py-3 px-4 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  <ScanFace className="w-4 h-4" aria-hidden />
                  <span>
                    {rtl ? 'خروج من العمل (Check Out)' : 'Check Out'}
                    {todayAttendance?.check_out
                      ? ` (${todayAttendance.check_out})`
                      : ''}
                  </span>
                </button>
              </div>
            </section>

            {/* SUMMARY CARDS */}
            <div className="grid grid-cols-3 gap-3 sm:gap-4">
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-4">
                <div className="text-[11px] font-bold text-[rgb(var(--muted))]">
                  {rtl ? 'أيام الحضور' : 'Attendance Days'}
                </div>
                <div className="text-2xl font-black text-emerald-500 mt-1 tabular-nums">
                  {presentCount}
                </div>
              </div>
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-4">
                <div className="text-[11px] font-bold text-[rgb(var(--muted))]">
                  {rtl ? 'ورديات العمل' : 'Work Shifts'}
                </div>
                <div className="text-2xl font-black text-indigo-500 mt-1 tabular-nums">
                  {activeShiftsCount}
                </div>
              </div>
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-4">
                <div className="text-[11px] font-bold text-[rgb(var(--muted))]">
                  {rtl ? 'الإجازات والعطل' : 'Leaves & Holidays'}
                </div>
                <div className="text-2xl font-black text-amber-500 mt-1 tabular-nums">
                  {leavesHolidaysList.length}
                </div>
              </div>
            </div>

            {/* SECTION TABS */}
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeTab === 'overview'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <UserCheck className="w-4 h-4" aria-hidden />
                <span>{rtl ? 'نظرة عامة' : 'Overview'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('attendance')}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeTab === 'attendance'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <Clock className="w-4 h-4" aria-hidden />
                <span>{rtl ? 'حضوري' : 'My Attendance'}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('schedule')}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeTab === 'schedule'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <CalendarDays className="w-4 h-4" aria-hidden />
                <span>
                  {rtl ? 'جدول العمل (الإثنين - الأحد)' : 'Weekly Schedule'}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('leaves')}
                className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeTab === 'leaves'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <Plane className="w-4 h-4" aria-hidden />
                <span>{rtl ? 'الإجازات والعطل' : 'Leaves & Holidays'}</span>
              </button>
            </div>

            {/* 1. MY ATTENDANCE */}
            {(activeTab === 'overview' || activeTab === 'attendance') && (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4">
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
                      const bIn = rec.notes?.match(/BreakIn:(\d{2}:\d{2})/)?.[1];
                      const bOut = rec.notes?.match(/BreakOut:(\d{2}:\d{2})/)?.[1];
                      const cleanNote = (rec.notes || '')
                        .replace(/BreakIn:\d{2}:\d{2}/g, '')
                        .replace(/BreakOut:\d{2}:\d{2}/g, '')
                        .replace(/\|\s*\|/g, '|')
                        .trim()
                        .replace(/^\||\|$/g, '')
                        .trim();

                      return (
                        <div
                          key={rec.id}
                          className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <span className="text-xs font-black tabular-nums">
                              {rec.work_date}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${st.badgeCls}`}
                            >
                              {rtl ? st.ar : st.en}
                            </span>
                            {rec.check_in && (
                              <span className="text-xs text-[rgb(var(--muted))]">
                                {rtl ? 'دخول:' : 'In:'} {rec.check_in}
                              </span>
                            )}
                            {bIn && (
                              <span className="text-xs text-amber-500">
                                {rtl ? 'استراحة:' : 'Break:'} {bIn}
                                {bOut ? ` - ${bOut}` : ''}
                              </span>
                            )}
                            {rec.check_out && (
                              <span className="text-xs text-[rgb(var(--muted))]">
                                {rtl ? 'خروج:' : 'Out:'} {rec.check_out}
                              </span>
                            )}
                          </div>
                          {cleanNote && (
                            <span className="text-xs text-[rgb(var(--muted))]">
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
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <h3 className="text-sm font-black flex items-center gap-2">
                    <CalendarDays
                      className="w-4 h-4 text-indigo-500"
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

            {/* 3. LEAVES & HOLIDAYS */}
            {(activeTab === 'overview' || activeTab === 'leaves') && (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <h3 className="text-sm font-black flex items-center gap-2">
                    <Plane className="w-4 h-4 text-amber-500" aria-hidden />
                    <span>
                      {rtl ? 'الإجازات والعطل' : 'Leaves & Holidays'}
                    </span>
                  </h3>

                  <button
                    type="button"
                    onClick={() => setLeaveModalOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" aria-hidden />
                    <span>
                      {rtl ? 'طلب إجازة / عطلة' : 'Add Holiday / Vacation'}
                    </span>
                  </button>
                </div>

                {leavesHolidaysList.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-6 text-center">
                    {rtl
                      ? 'لا توجد إجازات أو عطل مسجلة لك حالياً.'
                      : 'No leaves or holidays recorded yet.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {leavesHolidaysList.map((item) => {
                      const lt =
                        LEAVE_TYPE_LABELS[item.leave_type] ||
                        LEAVE_TYPE_LABELS.vacation;
                      const st =
                        APPROVAL_STATUS_LABELS[item.approval_status] ||
                        APPROVAL_STATUS_LABELS.pending;
                      return (
                        <div
                          key={item.id}
                          className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-4 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <span className="text-xs font-black tabular-nums">
                              {item.date_from === item.date_to
                                ? item.date_from
                                : `${item.date_from} → ${item.date_to}`}
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span
                                className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold ${lt.badgeCls}`}
                              >
                                {rtl ? lt.ar : lt.en}
                              </span>
                              <span
                                className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold ${st.badgeCls}`}
                              >
                                {rtl ? st.ar : st.en}
                              </span>
                            </div>
                          </div>
                          {item.reason && (
                            <p className="text-xs text-[rgb(var(--muted))]">
                              {item.reason}
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </div>
        )}
      </main>

      {/* MODAL: STAFF PROFILE (NAME, PASSWORD, PHONE) */}
      {profileModalOpen && staffMember && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setProfileModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 sm:p-7 relative shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setProfileModalOpen(false)}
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
                ? 'يمكنك تغيير اسمك، كلمة المرور، ورقم الهاتف الخاصين بحسابك.'
                : 'Update your name, password, and phone number.'}
            </p>

            <form onSubmit={handleSaveProfile} className="space-y-3.5">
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
                <input
                  type="text"
                  value={profilePassword}
                  onChange={(e) => setProfilePassword(e.target.value)}
                  placeholder={
                    rtl ? 'أدخل كلمة المرور الجديدة' : 'Enter new password'
                  }
                  className={inputCls}
                />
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

      {/* MODAL: FACE VERIFICATION FOR CHECK IN / CHECK OUT */}
      {faceModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setFaceModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 sm:p-6 relative shadow-2xl space-y-4"
          >
            <button
              type="button"
              onClick={() => setFaceModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="flex items-center gap-2">
              <ScanFace className="w-5 h-5 text-indigo-500" aria-hidden />
              <h3 className="text-base font-black">
                {facePhotoUrl
                  ? rtl
                    ? 'التحقق ببصمة الوجه'
                    : 'Face Verification'
                  : rtl
                  ? 'تسجيل بصمة الوجه لأول مرة'
                  : 'Enroll Face ID'}
              </h3>
            </div>

            <p className="text-xs text-[rgb(var(--muted))] leading-[1.6]">
              {facePhotoUrl
                ? rtl
                  ? 'التقط صورة لوجهك الآن لمقارنتها بالصورة المحفوظة قبل إتمام تسجيل الحضور/الانصراف.'
                  : 'Capture a live face photo to verify against your saved reference image.'
                : rtl
                ? 'هذه أول مرة تسجل فيها؛ التقط صورة لوجهك (أو ارفعها) ليتم حفظها والتحقق منها لاحقاً.'
                : 'First time setup: capture or upload your face photo to save it for future verification.'}
            </p>

            {facePhotoUrl && (
              <div className="flex items-center gap-3 p-2.5 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)]">
                <img
                  src={facePhotoUrl}
                  alt="Saved reference face"
                  className="w-12 h-12 rounded-xl object-cover shrink-0"
                />
                <div className="text-xs">
                  <div className="font-black">
                    {rtl ? 'الصورة المرجعية المحفوظة' : 'Saved Reference Face'}
                  </div>
                  <div className="text-[11px] text-[rgb(var(--muted))]">
                    {staffMember?.full_name}
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-2xl overflow-hidden bg-black aspect-video relative border border-[rgb(var(--line)/0.12)] flex items-center justify-center">
              {capturedSnapUrl ? (
                <img
                  src={capturedSnapUrl}
                  alt="Captured face"
                  className="w-full h-full object-cover"
                />
              ) : cameraError ? (
                <p className="text-xs text-rose-400 p-4 text-center">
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
              <MenuImageUploader
                value={capturedSnapUrl}
                onChange={(url) => setCapturedSnapUrl(url)}
                label={rtl ? 'أو ارفع صورة الوجه' : 'Or upload face photo'}
              />
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleCaptureCameraPhoto}
                className="flex-1 py-2.5 px-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Camera className="w-4 h-4 text-indigo-500" aria-hidden />
                <span>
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
                disabled={actionBusy}
                onClick={handleConfirmFaceVerification}
                className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {actionBusy && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                )}
                <span>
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

      {/* MODAL: ADD HOLIDAY / VACATION REQUEST */}
      {leaveModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setLeaveModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 sm:p-7 relative shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLeaveModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <h3 className="text-lg font-black mb-1">
              {rtl ? 'طلب إجازة أو عطلة' : 'Add Holiday / Vacation'}
            </h3>
            <p className="text-xs text-[rgb(var(--muted))] mb-4">
              {rtl
                ? 'اختر النوع والفترة الزمنية (من ... إلى) والسبب بانتظار تأكيد صاحب المطعم.'
                : 'Select type, date range (from ... to), and reason pending owner approval.'}
            </p>

            <form onSubmit={handleSubmitLeaveRequest} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {rtl ? 'النوع' : 'Type'}
                </label>
                <select
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className={inputCls}
                >
                  <option value="vacation">
                    {rtl ? 'إجازة (Vacation)' : 'Vacation'}
                  </option>
                  <option value="holiday">
                    {rtl ? 'عطلة (Holiday)' : 'Holiday'}
                  </option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'من تاريخ (From)' : 'Date From'}
                  </label>
                  <input
                    type="date"
                    required
                    value={dateFrom}
                    onChange={(e) => {
                      const nextFrom = e.target.value;
                      setDateFrom(nextFrom);
                      if (dateTo < nextFrom) setDateTo(nextFrom);
                    }}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'إلى تاريخ (To)' : 'Date To'}
                  </label>
                  <input
                    type="date"
                    required
                    min={dateFrom}
                    value={dateTo}
                    onChange={(e) => setDateTo(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {rtl ? 'السبب (Reason)' : 'Reason'}
                </label>
                <input
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder={
                    rtl
                      ? 'مثال: إجازة شخصية أو عطلة رسمية'
                      : 'e.g. Personal vacation or holiday'
                  }
                  className={inputCls}
                />
              </div>

              <button
                type="submit"
                disabled={actionBusy}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-3 rounded-xl text-sm font-black cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {actionBusy && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>
                  {rtl ? 'إرسال الطلب للتأكيد' : 'Submit Request'}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}