'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  type FormEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  ArrowLeft,
  Users,
  Plus,
  Search,
  Moon,
  Sun,
  Pencil,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Clock,
  CalendarDays,
  KeyRound,
  Copy,
  RefreshCw,
  Eye,
  EyeOff,
  UserCheck,
  Plane,
  ExternalLink,
  Link2,
  QrCode,
  Download,
  Check,
  BellRing,
  ArrowRightCircle,
  Image as ImageIcon,
  ShieldCheck,
  Sparkles,
  Globe,
} from 'lucide-react';

/* ============================================================
   TYPES & CONSTANTS (MATCHING public.restaurant_staff & restaurants)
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

interface RestaurantRecord {
  id: string;
  owner_id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  currency_code: string;
  is_active: boolean;
  timezone: string;
  checkin_checkout_range_meters: number;
}

interface StaffMember {
  id: string;
  restaurant_id: string;
  full_name: string;
  role: StaffRole;
  phone: string | null;
  username: string;
  password_plain: string;
  is_active: boolean;
  created_at?: string;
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
  approval_status: LeaveApprovalStatus;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

interface StaffTwoWeekSchedule {
  id: string;
  restaurant_id: string;
  staff_id: string;
  week_number: 1 | 2;
  day_of_week: WeekDayKey;
  work_date: string | null;
  start_time: string | null;
  end_time: string | null;
  is_day_off_or_leave: boolean;
  day_note_type: DayNoteType;
  owner_note: string | null;
}

interface DayDraft {
  enabled: boolean;
  work_date: string;
  start_time: string;
  end_time: string;
  is_day_off_or_leave: boolean;
  day_note_type: DayNoteType;
  owner_note: string;
}

type TwoWeekDraftMap = Record<1 | 2, Record<WeekDayKey, DayDraft>>;

const SUPPORTED_LANGS: LangCode[] = ['ar', 'en', 'es', 'fr', 'ru'];
const DEFAULT_TIMEZONE = 'Africa/Casablanca';
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isLangCode(val: unknown): val is LangCode {
  return typeof val === 'string' && SUPPORTED_LANGS.includes(val as LangCode);
}

function isStaffRole(val: unknown): val is StaffRole {
  return val === 'chef' || val === 'waiter' || val === 'cashier';
}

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

const APPROVAL_LABELS: Record<
  LeaveApprovalStatus,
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

function getTodayIsoInTimezone(timeZone: string): string {
  const safeTz = timeZone?.trim() || DEFAULT_TIMEZONE;
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());

    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback to UTC
  }
  return new Date().toISOString().slice(0, 10);
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function getMondayOfWeek(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1));
  const jsDay = dt.getUTCDay();
  const diffFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  dt.setUTCDate(dt.getUTCDate() - diffFromMonday);
  return dt;
}

function normalizeHhMm(val: string | null | undefined, fallback = '09:00'): string {
  if (!val) return fallback;
  return String(val).slice(0, 5);
}

function buildWeekDaysDraft(
  mondayIso: string,
  seed?: Partial<Record<WeekDayKey, Partial<DayDraft>>>
): Record<WeekDayKey, DayDraft> {
  const obj = {} as Record<WeekDayKey, DayDraft>;
  WEEK_DAYS_MON_TO_SUN.forEach((d, idx) => {
    const s = seed?.[d.key];
    obj[d.key] = {
      enabled: s?.enabled ?? false,
      work_date: s?.work_date || addDaysIso(mondayIso, idx),
      start_time: s?.start_time || '09:00',
      end_time: s?.end_time || '17:00',
      is_day_off_or_leave: s?.is_day_off_or_leave ?? false,
      day_note_type: s?.day_note_type || 'none',
      owner_note: s?.owner_note || '',
    };
  });
  return obj;
}

function buildEmptyTwoWeekDraft(anchorIso: string): TwoWeekDraftMap {
  const w1MondayIso = toIsoDate(getMondayOfWeek(anchorIso));
  const w2MondayIso = addDaysIso(w1MondayIso, 7);

  return {
    1: buildWeekDaysDraft(w1MondayIso),
    2: buildWeekDaysDraft(w2MondayIso),
  };
}

function rangesOverlap(
  aFrom: string,
  aTo: string,
  bFrom: string,
  bTo: string
): boolean {
  return aFrom <= bTo && bFrom <= aTo;
}

function generateCredentials(fullName: string, role: StaffRole) {
  const cleanName =
    fullName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '') || role;
  const suffix = Math.floor(100 + Math.random() * 900);
  const username = `${cleanName}.${role}${suffix}`;
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#';
  let pass = '';
  for (let i = 0; i < 8; i++) {
    pass += chars[Math.floor(Math.random() * chars.length)];
  }
  return { username, password_plain: pass };
}

function formatDbError(err: unknown, rtl: boolean): string {
  const e = err as { code?: string; message?: string; details?: string };
  if (
    e?.code === '23505' ||
    e?.message?.includes('restaurant_staff_username_key') ||
    e?.message?.toLowerCase().includes('duplicate key')
  ) {
    return rtl
      ? 'اسم المستخدم (username) مستعمل مسبقاً. غيّره أو اضغط على توليد تلقائي.'
      : 'This username is already taken. Change it or click Auto-generate.';
  }
  return e?.message || (rtl ? 'حدث خطأ أثناء الحفظ.' : 'Failed to save.');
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

const readOnlyInputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2)/0.65)] border border-[rgb(var(--line)/0.1)] rounded-xl px-3.5 py-2.5 text-xs font-semibold text-[rgb(var(--muted))] select-all cursor-not-allowed';

/* ============================================================
   MAIN STAFF PAGE: app/admin/[id]/staff/page.tsx
   ============================================================ */
export default function StaffManagementPage() {
  const params = useParams<{ id?: string; ID?: string }>();
  const pathname = usePathname();
  const router = useRouter();

  const routeParamId = useMemo(() => {
    const paramId = params?.id ?? params?.ID;
    if (typeof paramId === 'string' && paramId.trim()) {
      return decodeURIComponent(paramId.trim());
    }
    const match = pathname?.match(/\/admin\/([^/]+)\/staff/);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, params?.ID, pathname]);

  const [restaurantUuid, setRestaurantUuid] = useState<string>('');
  const [restaurantSlug, setRestaurantSlug] = useState<string | null>(null);
  const activeRestaurantId = restaurantUuid || routeParamId;
  const portalIdentifier = restaurantSlug || activeRestaurantId;

  const staffPortalPath = useMemo(
    () => `/staff/${encodeURIComponent(portalIdentifier)}`,
    [portalIdentifier]
  );

  const [fullTeamPortalUrl, setFullTeamPortalUrl] = useState<string>('');
  const [qrModalOpen, setQrModalOpen] = useState<boolean>(false);

  useEffect(() => {
    if (!portalIdentifier) return;
    const base =
      typeof window !== 'undefined' ? window.location.origin : '';
    setFullTeamPortalUrl(`${base}${staffPortalPath}`);
  }, [portalIdentifier, staffPortalPath]);

  const qrImageUrl = useMemo(() => {
    if (!fullTeamPortalUrl) return '';
    return `https://api.qrserver.com/v1/create-qr-code/?size=300x300&margin=12&data=${encodeURIComponent(
      fullTeamPortalUrl
    )}`;
  }, [fullTeamPortalUrl]);

  const [mounted, setMounted] = useState(false);
  const [accountLang, setAccountLang] = useState<LangCode>('en');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [activeTab, setActiveTab] = useState<
    'team' | 'attendance' | 'schedule' | 'leaves'
  >('team');

  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [restaurantRecord, setRestaurantRecord] =
    useState<RestaurantRecord | null>(null);
  const [restaurantName, setRestaurantName] = useState<string>('');
  const [restaurantLogoUrl, setRestaurantLogoUrl] = useState<string | null>(
    null
  );
  const [restaurantTimezone, setRestaurantTimezone] =
    useState<string>(DEFAULT_TIMEZONE);

  const todayIso = useMemo(
    () => getTodayIsoInTimezone(restaurantTimezone),
    [restaurantTimezone]
  );

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [attendanceList, setAttendanceList] = useState<StaffAttendance[]>([]);
  const [twoWeekSchedules, setTwoWeekSchedules] = useState<
    StaffTwoWeekSchedule[]
  >([]);
  const [leavesHolidaysList, setLeavesHolidaysList] = useState<
    StaffLeaveHoliday[]
  >([]);

  const [roleFilter, setRoleFilter] = useState<'all' | StaffRole>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(() =>
    getTodayIsoInTimezone(DEFAULT_TIMEZONE)
  );
  const [visiblePasswords, setVisiblePasswords] = useState<
    Record<string, boolean>
  >({});

  const [expiredScheduleIdsToPurge, setExpiredScheduleIdsToPurge] = useState<
    string[]
  >([]);
  const [weekRolloverApplied, setWeekRolloverApplied] =
    useState<boolean>(false);

  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Staff modal state
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<StaffRole>('chef');
  const [phone, setPhone] = useState('');
  const [username, setUsername] = useState('');
  const [passwordPlain, setPasswordPlain] = useState('');
  const [staffActive, setStaffActive] = useState(true);

  // Attendance modal state
  const [attModalOpen, setAttModalOpen] = useState(false);
  const [attStaffId, setAttStaffId] = useState('');
  const [attDate, setAttDate] = useState(() =>
    getTodayIsoInTimezone(DEFAULT_TIMEZONE)
  );
  const [attStatus, setAttStatus] = useState<AttendanceStatus>('present');
  const [attCheckIn, setAttCheckIn] = useState('09:00');
  const [attCheckOut, setAttCheckOut] = useState('17:00');
  const [attNotes, setAttNotes] = useState('');

  // Two-week schedule modal state + approved leave popup notice
  const [scheduleModalOpen, setScheduleModalOpen] = useState(false);
  const [scheduleStaffId, setScheduleStaffId] = useState('');
  const [activeEditorWeek, setActiveEditorWeek] = useState<1 | 2>(1);
  const [twoWeekDraft, setTwoWeekDraft] = useState<TwoWeekDraftMap>(() =>
    buildEmptyTwoWeekDraft(getTodayIsoInTimezone(DEFAULT_TIMEZONE))
  );
  const [leaveAlertPopupOpen, setLeaveAlertPopupOpen] = useState(false);

  // Leaves & Holidays modal state (date_from ... date_to)
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [leaveStaffId, setLeaveStaffId] = useState('');
  const [leaveType, setLeaveType] = useState<LeaveType>('vacation');
  const [dateFrom, setDateFrom] = useState(() =>
    getTodayIsoInTimezone(DEFAULT_TIMEZONE)
  );
  const [dateTo, setDateTo] = useState(() =>
    getTodayIsoInTimezone(DEFAULT_TIMEZONE)
  );
  const [leaveReason, setLeaveReason] = useState('');
  const [leaveStatus, setLeaveStatus] = useState<LeaveApprovalStatus>('approved');

  const rtl = accountLang === 'ar';

  useEffect(() => {
    setMounted(true);
    try {
      const saved =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      setTheme(saved);
      document.documentElement.classList.toggle('dark', saved === 'dark');
    } catch {
      setTheme('dark');
      document.documentElement.classList.add('dark');
    }
  }, []);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.lang = accountLang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [mounted, accountLang, rtl]);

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

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  }, []);

  const loadStaffData = useCallback(async () => {
    if (!routeParamId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase is not configured.');
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user =
        session?.user ?? (await supabase.auth.getUser()).data.user ?? null;
      setCurrentUserId(user?.id ?? null);

      let restoQuery = supabase
        .from('restaurants')
        .select(
          'id, owner_id, slug, name, logo_url, currency_code, is_active, timezone, checkin_checkout_range_meters'
        );

      restoQuery = UUID_RE.test(routeParamId)
        ? restoQuery.eq('id', routeParamId)
        : restoQuery.eq('slug', routeParamId);

      const { data: restoData, error: restoErr } =
        await restoQuery.maybeSingle();
      if (restoErr) throw restoErr;

      const resolvedUuid = restoData?.id
        ? String(restoData.id)
        : UUID_RE.test(routeParamId)
        ? routeParamId
        : '';

      setRestaurantUuid(resolvedUuid);
      setRestaurantSlug(
        typeof restoData?.slug === 'string' && restoData.slug.trim()
          ? restoData.slug.trim()
          : null
      );

      let activeTz = DEFAULT_TIMEZONE;
      if (restoData) {
        setRestaurantRecord({
          id: String(restoData.id),
          owner_id: String(restoData.owner_id ?? ''),
          slug: typeof restoData.slug === 'string' ? restoData.slug : null,
          name: typeof restoData.name === 'string' ? restoData.name : '',
          logo_url:
            typeof restoData.logo_url === 'string' && restoData.logo_url
              ? restoData.logo_url
              : null,
          currency_code:
            typeof restoData.currency_code === 'string'
              ? restoData.currency_code
              : 'USD',
          is_active: Boolean(restoData.is_active),
          timezone:
            typeof restoData.timezone === 'string' && restoData.timezone.trim()
              ? restoData.timezone.trim()
              : DEFAULT_TIMEZONE,
          checkin_checkout_range_meters: Number(
            restoData.checkin_checkout_range_meters ?? 150
          ),
        });
        setRestaurantName(
          typeof restoData.name === 'string' ? restoData.name : ''
        );
        setRestaurantLogoUrl(
          typeof restoData.logo_url === 'string' && restoData.logo_url
            ? restoData.logo_url
            : null
        );
        if (
          typeof restoData.timezone === 'string' &&
          restoData.timezone.trim()
        ) {
          activeTz = restoData.timezone.trim();
        }
      }

      setRestaurantTimezone(activeTz);
      const tzToday = getTodayIsoInTimezone(activeTz);
      setSelectedDate(tzToday);
      setAttDate(tzToday);
      setDateFrom(tzToday);
      setDateTo(tzToday);
      setTwoWeekDraft(buildEmptyTwoWeekDraft(tzToday));

      if (!resolvedUuid) {
        setStaffList([]);
        setAttendanceList([]);
        setTwoWeekSchedules([]);
        setLeavesHolidaysList([]);
        notify(
          'error',
          rtl
            ? 'تعذر العثور على المطعم أو التحقق من صلاحيات الوصول.'
            : 'Restaurant not found or access denied.'
        );
        return;
      }

      const profilePromise = user?.id
        ? supabase
            .from('profiles')
            .select('preferred_language')
            .eq('id', user.id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null });

      const [profileRes, staffRes, attRes, schedRes, leavesRes] =
        await Promise.all([
          profilePromise,
          supabase
            .from('restaurant_staff')
            .select(
              'id, restaurant_id, full_name, role, phone, username, password_plain, is_active, created_at'
            )
            .eq('restaurant_id', resolvedUuid)
            .order('created_at', { ascending: true }),
          supabase
            .from('staff_attendance')
            .select(
              'id, restaurant_id, staff_id, work_date, status, check_in, check_out, notes'
            )
            .eq('restaurant_id', resolvedUuid)
            .order('work_date', { ascending: false }),
          supabase
            .from('staff_two_week_schedules')
            .select(
              'id, restaurant_id, staff_id, week_number, day_of_week, work_date, start_time, end_time, is_day_off_or_leave, day_note_type, owner_note'
            )
            .eq('restaurant_id', resolvedUuid)
            .order('week_number', { ascending: true }),
          supabase
            .from('staff_leaves_holidays')
            .select(
              'id, restaurant_id, staff_id, leave_type, date_from, date_to, reason, approval_status, reviewed_by, reviewed_at'
            )
            .eq('restaurant_id', resolvedUuid)
            .order('date_from', { ascending: false }),
        ]);

      let resolvedLang: LangCode = 'en';
      if (isLangCode(profileRes?.data?.preferred_language)) {
        resolvedLang = profileRes.data.preferred_language;
      } else if (isLangCode(user?.user_metadata?.preferred_language)) {
        resolvedLang = user.user_metadata.preferred_language;
      } else {
        try {
          const savedLang = localStorage.getItem('preferred_language');
          if (isLangCode(savedLang)) resolvedLang = savedLang;
        } catch {
          // ignore
        }
      }
      setAccountLang(resolvedLang);

      if (staffRes.error) {
        notify('error', `restaurant_staff: ${staffRes.error.message}`);
      }
      const normalizedStaff: StaffMember[] = (staffRes.data ?? []).map(
        (row) => ({
          id: String(row.id),
          restaurant_id: String(row.restaurant_id),
          full_name: String(row.full_name ?? ''),
          role: isStaffRole(row.role) ? row.role : 'chef',
          phone: typeof row.phone === 'string' ? row.phone : null,
          username: String(row.username ?? ''),
          password_plain: String(row.password_plain ?? ''),
          is_active: Boolean(row.is_active),
          created_at:
            typeof row.created_at === 'string' ? row.created_at : undefined,
        })
      );
      setStaffList(normalizedStaff);

      if (!attRes.error) {
        setAttendanceList((attRes.data ?? []) as StaffAttendance[]);
      }
      if (!schedRes.error) {
        const rows = (schedRes.data ?? []) as StaffTwoWeekSchedule[];
        setTwoWeekSchedules(rows);

        const w1Rows = rows.filter((r) => Number(r.week_number) === 1);
        const w1Dates = w1Rows
          .map((r) => r.work_date)
          .filter((d): d is string => Boolean(d));
        const maxW1Date =
          w1Dates.length > 0 ? w1Dates.sort().slice(-1)[0] : null;
        const expired =
          maxW1Date && maxW1Date < tzToday ? w1Rows.map((r) => r.id) : [];
        setExpiredScheduleIdsToPurge(expired);
        setWeekRolloverApplied(false);
      }
      if (!leavesRes.error) {
        setLeavesHolidaysList(
          (leavesRes.data ?? []) as StaffLeaveHoliday[]
        );
      }
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to load staff data.'
      );
    } finally {
      setLoading(false);
    }
  }, [routeParamId, rtl, notify]);

  useEffect(() => {
    loadStaffData();
  }, [loadStaffData]);

  useEffect(() => {
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        loadStaffData();
      }
    });
    return () => {
      subscription.unsubscribe();
    };
  }, [loadStaffData]);

  const isWeek1Elapsed = useMemo(() => {
    if (weekRolloverApplied) return true;
    const w1Rows = twoWeekSchedules.filter(
      (r) => Number(r.week_number) === 1 && r.work_date
    );
    if (w1Rows.length === 0) return false;
    const maxW1Date = w1Rows
      .map((r) => r.work_date as string)
      .sort()
      .slice(-1)[0];
    return Boolean(maxW1Date && maxW1Date < todayIso);
  }, [weekRolloverApplied, twoWeekSchedules, todayIso]);

  const staffMap = useMemo(() => {
    const map: Record<string, StaffMember> = {};
    staffList.forEach((m) => {
      map[m.id] = m;
    });
    return map;
  }, [staffList]);

  const activeStaffCount = useMemo(
    () => staffList.filter((m) => m.is_active).length,
    [staffList]
  );

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return staffList.filter((m) => {
      if (roleFilter !== 'all' && m.role !== roleFilter) return false;
      if (!q) return true;
      return (
        m.full_name.toLowerCase().includes(q) ||
        m.username.toLowerCase().includes(q) ||
        ROLE_LABELS[m.role].ar.includes(q) ||
        ROLE_LABELS[m.role].en.toLowerCase().includes(q) ||
        (m.phone || '').toLowerCase().includes(q)
      );
    });
  }, [staffList, roleFilter, searchQuery]);

  const filteredAttendance = useMemo(() => {
    return attendanceList.filter((a) => {
      if (selectedDate && a.work_date !== selectedDate) return false;
      const member = staffMap[a.staff_id];
      if (!member) return false;
      if (roleFilter !== 'all' && member.role !== roleFilter) return false;
      if (!searchQuery.trim()) return true;
      return member.full_name
        .toLowerCase()
        .includes(searchQuery.trim().toLowerCase());
    });
  }, [attendanceList, selectedDate, staffMap, roleFilter, searchQuery]);

  const filteredTwoWeekSchedules = useMemo(() => {
    return twoWeekSchedules.filter((s) => {
      if (isWeek1Elapsed && Number(s.week_number) === 1) return false;
      const member = staffMap[s.staff_id];
      if (!member) return false;
      if (roleFilter !== 'all' && member.role !== roleFilter) return false;
      if (!searchQuery.trim()) return true;
      return (
        member.full_name
          .toLowerCase()
          .includes(searchQuery.trim().toLowerCase()) ||
        (s.owner_note || '')
          .toLowerCase()
          .includes(searchQuery.trim().toLowerCase())
      );
    });
  }, [twoWeekSchedules, isWeek1Elapsed, staffMap, roleFilter, searchQuery]);

  const filteredLeaves = useMemo(() => {
    return leavesHolidaysList.filter((l) => {
      const member = staffMap[l.staff_id];
      if (!member) return false;
      if (roleFilter !== 'all' && member.role !== roleFilter) return false;
      if (!searchQuery.trim()) return true;
      return (
        member.full_name
          .toLowerCase()
          .includes(searchQuery.trim().toLowerCase()) ||
        (l.reason || '').toLowerCase().includes(searchQuery.trim().toLowerCase())
      );
    });
  }, [leavesHolidaysList, staffMap, roleFilter, searchQuery]);

  const twoWeekApprovedLeaves = useMemo(() => {
    const w1Mon = getMondayOfWeek(todayIso);
    const w2Sun = new Date(w1Mon);
    w2Sun.setUTCDate(w1Mon.getUTCDate() + 13);
    const windowStart = toIsoDate(w1Mon);
    const windowEnd = toIsoDate(w2Sun);

    return leavesHolidaysList.filter(
      (item) =>
        item.approval_status === 'approved' &&
        rangesOverlap(item.date_from, item.date_to, windowStart, windowEnd)
    );
  }, [leavesHolidaysList, todayIso]);

  const copyText = async (value: string, customMsg?: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify(
        'success',
        customMsg || (rtl ? 'تم النسخ إلى الحافظة.' : 'Copied to clipboard.')
      );
    } catch {
      notify('error', rtl ? 'تعذر النسخ.' : 'Copy failed.');
    }
  };

  const handleCopyTeamPortalLink = () => {
    const targetUrl =
      fullTeamPortalUrl ||
      (typeof window !== 'undefined'
        ? `${window.location.origin}${staffPortalPath}`
        : staffPortalPath);
    if (!targetUrl) return;
    copyText(
      targetUrl,
      rtl
        ? 'تم نسخ رابط بوابة الفريق.'
        : 'Team Portal Link copied to clipboard.'
    );
  };

  const handleOpenTeamPortal = () => {
    if (!portalIdentifier) return;
    window.open(staffPortalPath, '_blank', 'noopener,noreferrer');
  };

  const handleDownloadQrCode = async () => {
    if (!qrImageUrl) return;
    try {
      const res = await fetch(qrImageUrl);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `team-portal-qr-${portalIdentifier || 'restaurant'}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      notify(
        'success',
        rtl ? 'تم تحميل رمز QR بنجاح.' : 'QR code downloaded.'
      );
    } catch {
      notify(
        'error',
        rtl ? 'تعذر تحميل رمز QR.' : 'Failed to download QR code.'
      );
    }
  };

  /* ============================================================
     STAFF CRUD (public.restaurant_staff)
     ============================================================ */
  const openNewStaffModal = () => {
    const defaultRole: StaffRole = roleFilter !== 'all' ? roleFilter : 'chef';
    const creds = generateCredentials('', defaultRole);
    setEditingStaff(null);
    setFullName('');
    setRole(defaultRole);
    setPhone('');
    setUsername(creds.username);
    setPasswordPlain(creds.password_plain);
    setStaffActive(true);
    setStaffModalOpen(true);
  };

  const openEditStaffModal = (member: StaffMember) => {
    setEditingStaff(member);
    setFullName(member.full_name);
    setRole(member.role);
    setPhone(member.phone || '');
    setUsername(member.username);
    setPasswordPlain(member.password_plain);
    setStaffActive(member.is_active);
    setStaffModalOpen(true);
  };

  const handleRegenerateCreds = () => {
    const creds = generateCredentials(fullName, role);
    setUsername(creds.username);
    setPasswordPlain(creds.password_plain);
  };

  const saveStaffMember = async (e: FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase client is not initialized.');
      return;
    }

    if (!activeRestaurantId || !UUID_RE.test(activeRestaurantId)) {
      notify(
        'error',
        rtl ? 'معرف المطعم غير صالح.' : 'Invalid Restaurant ID.'
      );
      return;
    }

    const trimmedName = fullName.trim();
    const trimmedUsername = username.trim();
    const trimmedPassword = passwordPlain.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedName || !trimmedUsername || !trimmedPassword) {
      notify(
        'error',
        rtl
          ? 'يرجى إدخال الاسم الكامل واسم المستخدم وكلمة السر.'
          : 'Full name, username, and password are required.'
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        restaurant_id: activeRestaurantId,
        full_name: trimmedName,
        role,
        phone: trimmedPhone ? trimmedPhone : null,
        username: trimmedUsername,
        password_plain: trimmedPassword,
        is_active: staffActive,
      };

      if (editingStaff) {
        const { error } = await supabase
          .from('restaurant_staff')
          .update(payload)
          .eq('id', editingStaff.id)
          .eq('restaurant_id', activeRestaurantId);
        if (error) throw error;
        notify(
          'success',
          rtl ? 'تم تحديث بيانات العضو.' : 'Staff member updated.'
        );
      } else {
        const { error } = await supabase
          .from('restaurant_staff')
          .insert(payload);
        if (error) throw error;
        notify(
          'success',
          rtl ? 'تمت إضافة عضو الفريق بنجاح.' : 'Staff member created.'
        );
      }

      setStaffModalOpen(false);
      await loadStaffData();
    } catch (err) {
      notify('error', formatDbError(err, rtl));
    } finally {
      setSaving(false);
    }
  };

  const toggleStaffActive = async (member: StaffMember) => {
    const supabase = getSupabaseClient();
    if (!supabase || !activeRestaurantId) return;
    const nextVal = !member.is_active;
    setStaffList((prev) =>
      prev.map((m) => (m.id === member.id ? { ...m, is_active: nextVal } : m))
    );
    const { error } = await supabase
      .from('restaurant_staff')
      .update({ is_active: nextVal })
      .eq('id', member.id)
      .eq('restaurant_id', activeRestaurantId);
    if (error) {
      notify('error', formatDbError(error, rtl));
      await loadStaffData();
    }
  };

  const deleteStaffMember = async (member: StaffMember) => {
    const supabase = getSupabaseClient();
    if (!supabase || !activeRestaurantId) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('restaurant_staff')
        .delete()
        .eq('id', member.id)
        .eq('restaurant_id', activeRestaurantId);
      if (error) throw error;
      notify('success', rtl ? 'تم حذف عضو الفريق.' : 'Staff member removed.');
      await loadStaffData();
    } catch (err) {
      notify('error', formatDbError(err, rtl));
    } finally {
      setSaving(false);
    }
  };

  /* ============================================================
     ATTENDANCE (staff_attendance)
     ============================================================ */
  const openNewAttendanceModal = (presetStaffId?: string) => {
    setAttStaffId(presetStaffId || staffList[0]?.id || '');
    setAttDate(selectedDate || todayIso);
    setAttStatus('present');
    setAttCheckIn('09:00');
    setAttCheckOut('17:00');
    setAttNotes('');
    setAttModalOpen(true);
  };

  const saveAttendance = async (e: FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !activeRestaurantId || !attStaffId) return;

    setSaving(true);
    try {
      const { error } = await supabase.from('staff_attendance').insert({
        restaurant_id: activeRestaurantId,
        staff_id: attStaffId,
        work_date: attDate,
        status: attStatus,
        check_in:
          attStatus === 'absent' || attStatus === 'off'
            ? null
            : attCheckIn || null,
        check_out:
          attStatus === 'absent' || attStatus === 'off'
            ? null
            : attCheckOut || null,
        notes: attNotes.trim() || null,
      });

      if (error) throw error;
      setSelectedDate(attDate);
      setAttModalOpen(false);
      notify('success', rtl ? 'تم تسجيل الحضور.' : 'Attendance recorded.');
      await loadStaffData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Failed to save attendance.'
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteAttendance = async (id: string) => {
    const supabase = getSupabaseClient();
    if (!supabase || !activeRestaurantId) return;
    const { error } = await supabase
      .from('staff_attendance')
      .delete()
      .eq('id', id)
      .eq('restaurant_id', activeRestaurantId);
    if (error) {
      notify('error', error.message);
    } else {
      notify('success', rtl ? 'تم حذف سجل الحضور.' : 'Attendance deleted.');
      await loadStaffData();
    }
  };

  /* ============================================================
     TWO-WEEK SCHEDULE (staff_two_week_schedules) + SMART ROLLOVER
     ============================================================ */
  const hydrateDraftForStaff = useCallback(
    (
      memberId: string,
      existingRows: StaffTwoWeekSchedule[],
      rollover: boolean
    ) => {
      const base = buildEmptyTwoWeekDraft(todayIso);
      const memberRows = existingRows.filter((r) => r.staff_id === memberId);

      if (rollover) {
        const promotedWeek1: Partial<Record<WeekDayKey, Partial<DayDraft>>> =
          {};
        memberRows
          .filter((r) => Number(r.week_number) === 2)
          .forEach((r) => {
            const idx = WEEK_DAYS_MON_TO_SUN.findIndex(
              (d) => d.key === r.day_of_week
            );
            promotedWeek1[r.day_of_week] = {
              enabled: true,
              work_date:
                idx >= 0
                  ? addDaysIso(base[1].monday.work_date, idx)
                  : r.work_date || base[1][r.day_of_week].work_date,
              start_time: normalizeHhMm(r.start_time, '09:00'),
              end_time: normalizeHhMm(r.end_time, '17:00'),
              is_day_off_or_leave: Boolean(r.is_day_off_or_leave),
              day_note_type: (r.day_note_type as DayNoteType) || 'none',
              owner_note: r.owner_note || '',
            };
          });

        const w1Mon = base[1].monday.work_date;
        const w2Mon = addDaysIso(w1Mon, 7);
        return {
          1: buildWeekDaysDraft(w1Mon, promotedWeek1),
          2: buildWeekDaysDraft(w2Mon),
        };
      }

      memberRows.forEach((r) => {
        const wk = Number(r.week_number) === 2 ? 2 : 1;
        const day = r.day_of_week;
        if (!base[wk]?.[day]) return;
        base[wk][day] = {
          enabled: true,
          work_date: r.work_date || base[wk][day].work_date,
          start_time: normalizeHhMm(r.start_time, '09:00'),
          end_time: normalizeHhMm(r.end_time, '17:00'),
          is_day_off_or_leave: Boolean(r.is_day_off_or_leave),
          day_note_type: (r.day_note_type as DayNoteType) || 'none',
          owner_note: r.owner_note || '',
        };
      });
      return base;
    },
    [todayIso]
  );

  const openTwoWeekScheduleModal = (presetStaffId?: string) => {
    const targetId = presetStaffId || staffList[0]?.id || '';
    setScheduleStaffId(targetId);
    setActiveEditorWeek(1);
    setTwoWeekDraft(
      hydrateDraftForStaff(targetId, twoWeekSchedules, weekRolloverApplied)
    );
    setScheduleModalOpen(true);

    const w1Mon = getMondayOfWeek(todayIso);
    const w2Sun = new Date(w1Mon);
    w2Sun.setUTCDate(w1Mon.getUTCDate() + 13);
    const hasApprovedInWindow = leavesHolidaysList.some(
      (item) =>
        item.approval_status === 'approved' &&
        rangesOverlap(
          item.date_from,
          item.date_to,
          toIsoDate(w1Mon),
          toIsoDate(w2Sun)
        )
    );
    if (hasApprovedInWindow) {
      setLeaveAlertPopupOpen(true);
    }
  };

  const handleNextWeekScheduleClick = () => {
    const currentW1Ids = twoWeekSchedules
      .filter((r) => Number(r.week_number) === 1)
      .map((r) => r.id);
    setExpiredScheduleIdsToPurge((prev) =>
      Array.from(new Set([...prev, ...currentW1Ids]))
    );
    setWeekRolloverApplied(true);

    const targetId = scheduleStaffId || staffList[0]?.id || '';
    setScheduleStaffId(targetId);
    setActiveEditorWeek(1);
    setTwoWeekDraft(hydrateDraftForStaff(targetId, twoWeekSchedules, true));
    setScheduleModalOpen(true);

    notify(
      'success',
      rtl
        ? 'تم ترحيل الأسبوع 2 إلى الأسبوع 1 وإنشاء الأسبوع 2 الجديد. اضغط حفظ جدول الأسبوعين لتثبيت التغيير وحذف الأسبوع المنقضي.'
        : 'Week 2 moved into Week 1 and a new Week 2 was created. Click Save 2-Week Schedule to persist and purge the elapsed week.'
    );
  };

  const handleScheduleStaffChange = (nextStaffId: string) => {
    setScheduleStaffId(nextStaffId);
    setTwoWeekDraft(
      hydrateDraftForStaff(nextStaffId, twoWeekSchedules, weekRolloverApplied)
    );
  };

  const updateDayDraft = (
    wk: 1 | 2,
    day: WeekDayKey,
    patch: Partial<DayDraft>
  ) => {
    setTwoWeekDraft((prev) => ({
      ...prev,
      [wk]: {
        ...prev[wk],
        [day]: {
          ...prev[wk][day],
          ...patch,
        },
      },
    }));
  };

  const saveTwoWeekSchedule = async (e: FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !activeRestaurantId || !scheduleStaffId) return;

    setSaving(true);
    try {
      const allElapsedW1Ids = Array.from(
        new Set([
          ...expiredScheduleIdsToPurge,
          ...twoWeekSchedules
            .filter(
              (r) =>
                Number(r.week_number) === 1 &&
                r.work_date &&
                r.work_date < todayIso
            )
            .map((r) => r.id),
        ])
      );

      if (allElapsedW1Ids.length > 0) {
        const { error: purgeErr } = await supabase
          .from('staff_two_week_schedules')
          .delete()
          .eq('restaurant_id', activeRestaurantId)
          .in('id', allElapsedW1Ids);
        if (purgeErr) throw purgeErr;
      }

      if (weekRolloverApplied) {
        const { error: clearStaffErr } = await supabase
          .from('staff_two_week_schedules')
          .delete()
          .eq('restaurant_id', activeRestaurantId)
          .eq('staff_id', scheduleStaffId);
        if (clearStaffErr) throw clearStaffErr;
      }

      const upserts: Record<string, unknown>[] = [];
      const toDelete: { week_number: 1 | 2; day_of_week: WeekDayKey }[] = [];

      ([1, 2] as const).forEach((wk) => {
        WEEK_DAYS_MON_TO_SUN.forEach((d) => {
          const item = twoWeekDraft[wk][d.key];
          if (!item.enabled) {
            toDelete.push({ week_number: wk, day_of_week: d.key });
            return;
          }

          if (!item.is_day_off_or_leave && item.end_time <= item.start_time) {
            throw new Error(
              rtl
                ? `في الأسبوع ${wk} يوم ${d.ar}: وقت النهاية يجب أن يكون بعد وقت البداية.`
                : `Week ${wk} (${d.en}): end time must be after start time.`
            );
          }

          upserts.push({
            restaurant_id: activeRestaurantId,
            staff_id: scheduleStaffId,
            week_number: wk,
            day_of_week: d.key,
            work_date: item.work_date || null,
            start_time: item.is_day_off_or_leave ? null : item.start_time,
            end_time: item.is_day_off_or_leave ? null : item.end_time,
            is_day_off_or_leave: item.is_day_off_or_leave,
            day_note_type: item.day_note_type,
            owner_note: item.owner_note.trim() || null,
          });
        });
      });

      if (upserts.length > 0) {
        const { error } = await supabase
          .from('staff_two_week_schedules')
          .upsert(upserts, {
            onConflict: 'staff_id,week_number,day_of_week',
          });
        if (error) throw error;
      }

      if (!weekRolloverApplied) {
        for (const del of toDelete) {
          await supabase
            .from('staff_two_week_schedules')
            .delete()
            .eq('restaurant_id', activeRestaurantId)
            .eq('staff_id', scheduleStaffId)
            .eq('week_number', del.week_number)
            .eq('day_of_week', del.day_of_week);
        }
      }

      setScheduleModalOpen(false);
      notify(
        'success',
        rtl
          ? 'تم حفظ جدول الأسبوعين وتنظيف الأسبوع المنقضي من قاعدة البيانات.'
          : 'Two-week schedule saved and elapsed week purged.'
      );
      await loadStaffData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Failed to save two-week schedule.'
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteTwoWeekScheduleRow = async (id: string) => {
    const supabase = getSupabaseClient();
    if (!supabase || !activeRestaurantId) return;
    const { error } = await supabase
      .from('staff_two_week_schedules')
      .delete()
      .eq('id', id)
      .eq('restaurant_id', activeRestaurantId);
    if (error) {
      notify('error', error.message);
    } else {
      notify('success', rtl ? 'تم حذف سجل الجدول.' : 'Schedule row deleted.');
      await loadStaffData();
    }
  };

  /* ============================================================
     LEAVES & HOLIDAYS (staff_leaves_holidays) + APPROVE / REJECT
     ============================================================ */
  const openNewLeaveModal = (presetStaffId?: string) => {
    const today = selectedDate || todayIso;
    setLeaveStaffId(presetStaffId || staffList[0]?.id || '');
    setLeaveType('vacation');
    setDateFrom(today);
    setDateTo(today);
    setLeaveReason('');
    setLeaveStatus('approved');
    setLeaveModalOpen(true);
  };

  const saveLeaveOrHoliday = async (e: FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !activeRestaurantId || !leaveStaffId) return;

    if (dateTo < dateFrom) {
      notify(
        'error',
        rtl
          ? 'تاريخ النهاية يجب أن يكون مساوياً أو بعد تاريخ البداية.'
          : 'End date must be on or after start date.'
      );
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('staff_leaves_holidays').insert({
        restaurant_id: activeRestaurantId,
        staff_id: leaveStaffId,
        leave_type: leaveType,
        date_from: dateFrom,
        date_to: dateTo,
        reason: leaveReason.trim() || null,
        approval_status: leaveStatus,
        reviewed_by: leaveStatus === 'pending' ? null : currentUserId,
        reviewed_at:
          leaveStatus === 'pending' ? null : new Date().toISOString(),
      });

      if (error) throw error;
      setLeaveModalOpen(false);
      notify(
        'success',
        rtl ? 'تم حفظ الإجازة / العطلة.' : 'Leave or holiday saved.'
      );
      await loadStaffData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Failed to save leave or holiday.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleLeaveApprovalDecision = async (
    item: StaffLeaveHoliday,
    decision: 'approved' | 'rejected'
  ) => {
    const supabase = getSupabaseClient();
    if (!supabase || !activeRestaurantId) return;

    setSaving(true);
    try {
      const { error } = await supabase
        .from('staff_leaves_holidays')
        .update({
          approval_status: decision,
          reviewed_by: currentUserId,
          reviewed_at: new Date().toISOString(),
        })
        .eq('id', item.id)
        .eq('restaurant_id', activeRestaurantId);

      if (error) throw error;

      const memberName = staffMap[item.staff_id]?.full_name || '';
      const typeLabel =
        item.leave_type === 'holiday'
          ? rtl
            ? 'العطلة'
            : 'Holiday'
          : rtl
          ? 'الإجازة'
          : 'Vacation';

      notify(
        'success',
        decision === 'approved'
          ? rtl
            ? `تمت الموافقة على ${typeLabel} (${memberName}). ستظهر نافذة التنبيه عند فتح جدول الأسبوعين.`
            : `Approved ${typeLabel} for ${memberName}.`
          : rtl
          ? `تم رفض ${typeLabel} (${memberName}).`
          : `Rejected ${typeLabel} for ${memberName}.`
      );
      await loadStaffData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to update status.'
      );
    } finally {
      setSaving(false);
    }
  };

  const deleteLeaveOrHoliday = async (id: string) => {
    const supabase = getSupabaseClient();
    if (!supabase || !activeRestaurantId) return;
    const { error } = await supabase
      .from('staff_leaves_holidays')
      .delete()
      .eq('id', id)
      .eq('restaurant_id', activeRestaurantId);
    if (error) {
      notify('error', error.message);
    } else {
      notify('success', rtl ? 'تم حذف الطلب.' : 'Leave/holiday deleted.');
      await loadStaffData();
    }
  };

  const chefCount = staffList.filter((m) => m.role === 'chef').length;
  const waiterCount = staffList.filter((m) => m.role === 'waiter').length;
  const cashierCount = staffList.filter((m) => m.role === 'cashier').length;
  const pendingLeavesCount = leavesHolidaysList.filter(
    (l) => l.approval_status === 'pending'
  ).length;
  const displayRestaurantName = restaurantName.trim() || activeRestaurantId;

  return (
    <div
      dir={mounted && rtl ? 'rtl' : 'ltr'}
      suppressHydrationWarning
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      {/* TOP BAR WITH BACK TO /admin/[id] */}
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 h-14 sm:h-20 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => router.push(`/admin/${routeParamId}`)}
              className="inline-flex items-center gap-1 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
            >
              <ArrowLeft
                className="w-4 h-4 rtl:rotate-180 shrink-0"
                aria-hidden
              />
              <span className="hidden sm:inline">
                {rtl ? 'رجوع' : 'Back'}
              </span>
            </button>

            {restaurantLogoUrl ? (
              <img
                src={restaurantLogoUrl}
                alt={displayRestaurantName}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl object-cover border border-[rgb(var(--line)/0.12)] shadow-sm shrink-0"
              />
            ) : (
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                <ImageIcon
                  className="w-4 h-4 text-[rgb(var(--muted))]"
                  aria-hidden
                />
              </div>
            )}

            <div className="min-w-0 leading-[1.25]">
              <h1 className="text-xs sm:text-base font-black truncate max-w-[115px] sm:max-w-[260px]">
                {displayRestaurantName}
              </h1>
              <p className="text-[10px] text-[rgb(var(--muted))] font-semibold truncate flex items-center gap-1">
                <span>{rtl ? 'إدارة الفريق' : 'Staff Manager'}</span>
                <span className="hidden sm:inline">•</span>
                <Globe
                  className="w-2.5 h-2.5 hidden sm:inline shrink-0"
                  aria-hidden
                />
                <span className="font-mono hidden sm:inline">
                  {restaurantTimezone}
                </span>
                <span>•</span>
                <span className="font-mono tabular-nums">{todayIso}</span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyTeamPortalLink}
              title={rtl ? 'نسخ رابط بوابة الفريق' : 'Team Portal Link'}
              className="hidden md:inline-flex items-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
            >
              <Link2 className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
              <span>
                {rtl ? 'رابط بوابة الفريق' : 'Team Portal Link'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setQrModalOpen(true)}
              title={rtl ? 'رمز QR لبوابة الفريق' : 'Team Portal QR'}
              className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-2.5 sm:px-3 py-2 sm:py-2.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
            >
              <QrCode className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
              <span className="hidden sm:inline">QR</span>
            </button>

            <button
              type="button"
              onClick={handleOpenTeamPortal}
              title={rtl ? 'بوابة الفريق' : 'Team Portal'}
              className="hidden sm:inline-flex items-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-3 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
            >
              <ExternalLink
                className="w-3.5 h-3.5 text-indigo-500"
                aria-hidden
              />
              <span>{rtl ? 'بوابة الفريق' : 'Team Portal'}</span>
            </button>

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

            <button
              type="button"
              onClick={openNewStaffModal}
              className="inline-flex items-center gap-1 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black shadow-lg shadow-indigo-600/25 transition cursor-pointer shrink-0"
            >
              <Plus className="w-4 h-4 shrink-0" aria-hidden />
              <span>{rtl ? 'عضو' : 'Add Staff'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-8 space-y-5 sm:space-y-6">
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

        {/* ROLE COUNTS SUMMARY */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-4">
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3.5 sm:p-4 min-w-0">
            <div className="text-[11px] font-bold text-[rgb(var(--muted))] truncate">
              {rtl ? 'إجمالي الفريق' : 'Total Staff'}
            </div>
            <div className="text-xl sm:text-2xl font-black mt-1 tabular-nums">
              {staffList.length}
            </div>
          </div>
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3.5 sm:p-4 min-w-0">
            <div className="text-[11px] font-bold text-[rgb(var(--muted))] truncate">
              {rtl ? 'الطباخون' : 'Chefs'}
            </div>
            <div className="text-xl sm:text-2xl font-black text-indigo-500 mt-1 tabular-nums">
              {chefCount}
            </div>
          </div>
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3.5 sm:p-4 min-w-0">
            <div className="text-[11px] font-bold text-[rgb(var(--muted))] truncate">
              {rtl ? 'النُدُل' : 'Waiters'}
            </div>
            <div className="text-xl sm:text-2xl font-black text-emerald-500 mt-1 tabular-nums">
              {waiterCount}
            </div>
          </div>
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3.5 sm:p-4 min-w-0">
            <div className="text-[11px] font-bold text-[rgb(var(--muted))] truncate">
              {rtl ? 'الكاشير' : 'Cashiers'}
            </div>
            <div className="text-xl sm:text-2xl font-black text-violet-500 mt-1 tabular-nums">
              {cashierCount}
            </div>
          </div>
        </div>

        {/* NAVIGATION TABS + FILTERS */}
        <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3 sm:p-4 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('team')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                activeTab === 'team'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <UserCheck className="w-4 h-4 shrink-0" aria-hidden />
              <span>{rtl ? 'الفريق والحسابات' : 'Team & Logins'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('attendance')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                activeTab === 'attendance'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" aria-hidden />
              <span>{rtl ? 'الحضور' : 'Attendance'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('schedule')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                activeTab === 'schedule'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <CalendarDays className="w-4 h-4 shrink-0" aria-hidden />
              <span>{rtl ? 'الجدول (أسبوعين)' : '2-Week Schedule'}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('leaves')}
              className={`inline-flex items-center gap-1.5 px-3 sm:px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                activeTab === 'leaves'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <Plane className="w-4 h-4 shrink-0" aria-hidden />
              <span>{rtl ? 'الإجازات والعطل' : 'Leaves & Holidays'}</span>
              {pendingLeavesCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-500 text-white text-[10px] font-black tabular-nums">
                  {pendingLeavesCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-2.5 min-w-0">
            <select
              value={roleFilter}
              onChange={(e) =>
                setRoleFilter(e.target.value as 'all' | StaffRole)
              }
              className={`${inputCls} sm:w-40`}
            >
              <option value="all">{rtl ? 'كل الأدوار' : 'All Roles'}</option>
              <option value="chef">{rtl ? 'طباخ' : 'Chef'}</option>
              <option value="waiter">{rtl ? 'نادل' : 'Waiter'}</option>
              <option value="cashier">{rtl ? 'كاشير' : 'Cashier'}</option>
            </select>

            <div className="relative min-w-0 sm:w-60">
              <Search
                className="w-4 h-4 opacity-50 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  rtl ? 'بحث بالاسم أو المستخدم...' : 'Search name or user...'
                }
                className={`${inputCls} ps-10`}
              />
            </div>
          </div>
        </div>

        {loading ? (
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-12 flex items-center justify-center gap-3 text-sm font-bold text-[rgb(var(--muted))]">
            <Loader2
              className="w-5 h-5 animate-spin text-indigo-500"
              aria-hidden
            />
            <span>{rtl ? 'جاري تحميل البيانات...' : 'Loading staff...'}</span>
          </div>
        ) : activeTab === 'team' ? (
          filteredStaff.length === 0 ? (
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-10 text-center space-y-3">
              <Users
                className="w-8 h-8 text-indigo-500 mx-auto"
                aria-hidden
              />
              <p className="text-sm font-bold text-[rgb(var(--muted))]">
                {rtl
                  ? 'لا يوجد أعضاء في الفريق حالياً.'
                  : 'No staff members found.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredStaff.map((member) => {
                const showPass = Boolean(visiblePasswords[member.id]);
                return (
                  <article
                    key={member.id}
                    className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-4 min-w-0"
                  >
                    <div className="space-y-3 min-w-0">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <h2 className="text-sm font-black truncate">
                            {member.full_name}
                          </h2>
                          <div className="flex items-center gap-2 mt-1 flex-wrap">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-black bg-indigo-500/15 text-indigo-500">
                              <Sparkles className="w-3 h-3" aria-hidden />
                              {rtl
                                ? ROLE_LABELS[member.role].ar
                                : ROLE_LABELS[member.role].en}
                            </span>
                            {member.phone && (
                              <span className="text-[11px] text-[rgb(var(--muted))] font-semibold truncate">
                                {member.phone}
                              </span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => toggleStaffActive(member)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[10px] font-bold cursor-pointer shrink-0 ${
                            member.is_active
                              ? 'bg-emerald-500/15 text-emerald-500'
                              : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
                          }`}
                        >
                          <ShieldCheck className="w-3 h-3" aria-hidden />
                          <span>
                            {member.is_active
                              ? rtl
                                ? 'نشط'
                                : 'Active'
                              : rtl
                              ? 'متوقف'
                              : 'Inactive'}
                          </span>
                        </button>
                      </div>

                      <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3 space-y-2 text-xs min-w-0">
                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="text-[11px] text-[rgb(var(--muted))] font-bold flex items-center gap-1 shrink-0">
                            <KeyRound
                              className="w-3.5 h-3.5 text-indigo-500"
                              aria-hidden
                            />
                            {rtl ? 'اسم المستخدم' : 'Username'}
                          </span>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <code className="font-mono font-bold truncate">
                              {member.username}
                            </code>
                            <button
                              type="button"
                              onClick={() => copyText(member.username)}
                              aria-label="Copy username"
                              className="p-1 rounded-lg hover:bg-[rgb(var(--panel))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer shrink-0"
                            >
                              <Copy className="w-3.5 h-3.5" aria-hidden />
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 min-w-0">
                          <span className="text-[11px] text-[rgb(var(--muted))] font-bold shrink-0">
                            {rtl ? 'كلمة السر' : 'Password'}
                          </span>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <code className="font-mono font-bold truncate">
                              {showPass ? member.password_plain : '••••••••'}
                            </code>
                            <button
                              type="button"
                              onClick={() =>
                                setVisiblePasswords((prev) => ({
                                  ...prev,
                                  [member.id]: !prev[member.id],
                                }))
                              }
                              aria-label="Toggle password"
                              className="p-1 rounded-lg hover:bg-[rgb(var(--panel))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer shrink-0"
                            >
                              {showPass ? (
                                <EyeOff className="w-3.5 h-3.5" aria-hidden />
                              ) : (
                                <Eye className="w-3.5 h-3.5" aria-hidden />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => copyText(member.password_plain)}
                              aria-label="Copy password"
                              className="p-1 rounded-lg hover:bg-[rgb(var(--panel))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer shrink-0"
                            >
                              <Copy className="w-3.5 h-3.5" aria-hidden />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-3 border-t border-[rgb(var(--line)/0.08)] flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => openNewAttendanceModal(member.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] hover:text-indigo-500 text-[11px] font-bold transition cursor-pointer"
                        >
                          <Clock className="w-3 h-3" aria-hidden />
                          <span>{rtl ? 'الحضور' : 'Attendance'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openTwoWeekScheduleModal(member.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-500/10 text-indigo-500 hover:bg-indigo-500/20 text-[11px] font-bold transition cursor-pointer"
                        >
                          <CalendarDays className="w-3 h-3" aria-hidden />
                          <span>{rtl ? 'الجدول' : 'Schedule'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openNewLeaveModal(member.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 text-[11px] font-bold transition cursor-pointer"
                        >
                          <Plane className="w-3 h-3" aria-hidden />
                          <span>{rtl ? 'الإجازات والعطل' : 'Leaves'}</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditStaffModal(member)}
                          aria-label="Edit staff"
                          className="p-2 rounded-xl bg-[rgb(var(--panel-2))] hover:text-indigo-500 transition cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteStaffMember(member)}
                          aria-label="Delete staff"
                          className="p-2 rounded-xl bg-[rgb(var(--panel-2))] hover:text-rose-500 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )
        ) : activeTab === 'attendance' ? (
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[rgb(var(--line)/0.08)]">
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="text-sm font-black">
                  {rtl ? 'سجل الحضور والانصراف' : 'Attendance Log'}
                </h2>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className={`${inputCls} w-auto`}
                />
              </div>

              <button
                type="button"
                onClick={() => openNewAttendanceModal()}
                className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4" aria-hidden />
                <span>{rtl ? 'تسجيل حضور' : 'Log Attendance'}</span>
              </button>
            </div>

            {filteredAttendance.length === 0 ? (
              <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                {rtl
                  ? 'لا توجد سجلات حضور لهذا اليوم.'
                  : 'No attendance records for this date.'}
              </p>
            ) : (
              <div className="divide-y divide-[rgb(var(--line)/0.08)]">
                {filteredAttendance.map((rec) => {
                  const member = staffMap[rec.staff_id];
                  const st = ATTENDANCE_LABELS[rec.status];
                  return (
                    <div
                      key={rec.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-black">
                            {member?.full_name || rec.staff_id}
                          </span>
                          {member && (
                            <span className="text-[11px] text-[rgb(var(--muted))] font-bold">
                              (
                              {rtl
                                ? ROLE_LABELS[member.role].ar
                                : ROLE_LABELS[member.role].en}
                              )
                            </span>
                          )}
                          <span
                            className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${st.badgeCls}`}
                          >
                            {rtl ? st.ar : st.en}
                          </span>
                        </div>
                        <div className="text-xs text-[rgb(var(--muted))] flex items-center gap-3 flex-wrap">
                          <span>{rec.work_date}</span>
                          {rec.check_in && (
                            <span>
                              {rtl ? 'دخول:' : 'In:'} {rec.check_in}
                            </span>
                          )}
                          {rec.check_out && (
                            <span>
                              {rtl ? 'خروج:' : 'Out:'} {rec.check_out}
                            </span>
                          )}
                          {rec.notes && <span>— {rec.notes}</span>}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => deleteAttendance(rec.id)}
                        aria-label="Delete attendance"
                        className="p-2 rounded-xl bg-[rgb(var(--panel-2))] hover:text-rose-500 transition cursor-pointer self-end sm:self-center shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'schedule' ? (
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[rgb(var(--line)/0.08)]">
              <div className="min-w-0">
                <h2 className="text-sm font-black">
                  {rtl
                    ? 'جدول أوقات العمل (أسبوعين)'
                    : 'Two-Week Staff Schedule'}
                </h2>
                <p className="text-[11px] text-[rgb(var(--muted))] mt-0.5">
                  {isWeek1Elapsed
                    ? rtl
                      ? `انتهى الأسبوع 1 حسب توقيت المطعم (${restaurantTimezone}) وتم إخفاؤه تلقائياً. اضغط "Next Week Schedule" لترحيل الأسبوع 2 وإنشاء الأسبوع 2 الجديد.`
                      : `Week 1 elapsed per restaurant timezone (${restaurantTimezone}) and was hidden automatically. Click "Next Week Schedule" to promote Week 2.`
                    : rtl
                    ? `تحكم في أوقات العمل من الساعة إلى الساعة للأسبوع 1 والأسبوع 2 (${restaurantTimezone}).`
                    : `Manage start/end work hours and day-off/leave markers for Week 1 & Week 2 (${restaurantTimezone}).`}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                {twoWeekApprovedLeaves.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setLeaveAlertPopupOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 bg-amber-500/15 text-amber-500 hover:bg-amber-500/25 border border-amber-500/30 px-3.5 py-2.5 rounded-xl text-xs font-black transition cursor-pointer"
                  >
                    <BellRing className="w-4 h-4 shrink-0" aria-hidden />
                    <span>
                      {rtl
                        ? `تنبيه إجازات/عطل (${twoWeekApprovedLeaves.length})`
                        : `Approved Leaves Alert (${twoWeekApprovedLeaves.length})`}
                    </span>
                  </button>
                )}

                {isWeek1Elapsed && !weekRolloverApplied && (
                  <button
                    type="button"
                    onClick={handleNextWeekScheduleClick}
                    className="inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-xl text-xs font-black shadow-md shadow-emerald-600/20 transition cursor-pointer"
                  >
                    <ArrowRightCircle
                      className="w-4 h-4 rtl:rotate-180 shrink-0"
                      aria-hidden
                    />
                    <span>
                      {rtl ? 'Next Week Schedule' : 'Next Week Schedule'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => openTwoWeekScheduleModal()}
                  className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer"
                >
                  <Plus className="w-4 h-4 shrink-0" aria-hidden />
                  <span>
                    {rtl ? 'إعداد جدول أسبوعين' : 'Configure 2-Week Schedule'}
                  </span>
                </button>
              </div>
            </div>

            {filteredTwoWeekSchedules.length === 0 ? (
              <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                {rtl
                  ? 'لا توجد جداول عمل نشطة لأسبوعين حالياً.'
                  : 'No active two-week schedule rows to display.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                {filteredTwoWeekSchedules.map((row) => {
                  const member = staffMap[row.staff_id];
                  const dayMeta = WEEK_DAYS_MON_TO_SUN.find(
                    (d) => d.key === row.day_of_week
                  );
                  return (
                    <div
                      key={row.id}
                      className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-4 flex items-start justify-between gap-3 min-w-0"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-black truncate">
                            {member?.full_name || row.staff_id}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg text-[10px] font-black bg-indigo-500/15 text-indigo-500">
                            {rtl
                              ? `الأسبوع ${row.week_number}`
                              : `Week ${row.week_number}`}
                          </span>
                          <span className="text-[11px] font-bold text-[rgb(var(--muted))]">
                            {dayMeta
                              ? rtl
                                ? dayMeta.ar
                                : dayMeta.en
                              : row.day_of_week}
                          </span>
                        </div>

                        {row.work_date && (
                          <div className="text-[11px] font-mono text-[rgb(var(--muted))]">
                            {row.work_date}
                          </div>
                        )}

                        {row.is_day_off_or_leave ? (
                          <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-500">
                            {row.day_note_type === 'holiday'
                              ? rtl
                                ? 'عطلة'
                                : 'Holiday'
                              : row.day_note_type === 'vacation'
                              ? rtl
                                ? 'إجازة'
                                : 'Vacation'
                              : rtl
                              ? 'يوم راحة'
                              : 'Day Off'}
                          </span>
                        ) : (
                          <div className="text-xs font-black text-emerald-500 tabular-nums">
                            {(row.start_time || '--:--').slice(0, 5)} -{' '}
                            {(row.end_time || '--:--').slice(0, 5)}
                          </div>
                        )}

                        {row.owner_note && (
                          <p className="text-xs text-[rgb(var(--muted))]">
                            {row.owner_note}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openTwoWeekScheduleModal(row.staff_id)}
                          aria-label="Edit schedule"
                          className="p-2 rounded-xl bg-[rgb(var(--panel))] hover:text-indigo-500 transition cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTwoWeekScheduleRow(row.id)}
                          aria-label="Delete schedule"
                          className="p-2 rounded-xl bg-[rgb(var(--panel))] hover:text-rose-500 transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[rgb(var(--line)/0.08)]">
              <div className="min-w-0">
                <h2 className="text-sm font-black">
                  {rtl
                    ? 'طلبات الإجازات والعطل (Approve / Reject)'
                    : 'Leaves & Holidays Requests'}
                </h2>
                <p className="text-[11px] text-[rgb(var(--muted))] mt-0.5">
                  {rtl
                    ? 'وافق أو ارفض طلبات الإجازات والعطل؛ عند الموافقة سيظهر تنبيه تلقائي عند إعداد جدول الأسبوعين.'
                    : 'Approve or reject staff vacation and holiday requests.'}
                </p>
              </div>

              <button
                type="button"
                onClick={() => openNewLeaveModal()}
                className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden />
                <span>{rtl ? 'إضافة إجازة / عطلة' : 'Add Leave / Holiday'}</span>
              </button>
            </div>

            {filteredLeaves.length === 0 ? (
              <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                {rtl
                  ? 'لا توجد طلبات إجازات أو عطل مسجلة بعد.'
                  : 'No leaves or holidays recorded yet.'}
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {filteredLeaves.map((item) => {
                  const member = staffMap[item.staff_id];
                  const lt =
                    LEAVE_TYPE_LABELS[item.leave_type] ||
                    LEAVE_TYPE_LABELS.vacation;
                  const st =
                    APPROVAL_LABELS[item.approval_status] ||
                    APPROVAL_LABELS.pending;

                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-4 flex flex-col justify-between gap-3 min-w-0"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <Plane
                              className="w-3.5 h-3.5 text-amber-500 shrink-0"
                              aria-hidden
                            />
                            <span className="text-xs font-black truncate">
                              {member?.full_name || item.staff_id}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${lt.badgeCls}`}
                            >
                              {rtl ? lt.ar : lt.en}
                            </span>
                          </div>

                          <span
                            className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold ${st.badgeCls}`}
                          >
                            {rtl ? st.ar : st.en}
                          </span>
                        </div>

                        <div className="text-xs font-bold text-[rgb(var(--muted))] tabular-nums">
                          {item.date_from === item.date_to
                            ? item.date_from
                            : `${item.date_from} → ${item.date_to}`}
                        </div>

                        {item.reason && (
                          <p className="text-xs text-[rgb(var(--muted))]">
                            {item.reason}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-[rgb(var(--line)/0.08)] flex-wrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              handleLeaveApprovalDecision(item, 'approved')
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-500 hover:bg-emerald-500/25 text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                          >
                            <Check className="w-3.5 h-3.5" aria-hidden />
                            <span>{rtl ? 'موافقة' : 'Approve'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={saving}
                            onClick={() =>
                              handleLeaveApprovalDecision(item, 'rejected')
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/15 text-rose-500 hover:bg-rose-500/25 text-[11px] font-bold transition cursor-pointer disabled:opacity-50"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden />
                            <span>{rtl ? 'رفض' : 'Reject'}</span>
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => deleteLeaveOrHoliday(item.id)}
                          aria-label="Delete leave"
                          className="p-2 rounded-xl bg-[rgb(var(--panel))] hover:text-rose-500 transition cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* MODAL QR: TEAM PORTAL LINK & QR CONNECTED TO DB */}
      {qrModalOpen && (
        <div
          className="fixed inset-0 z-[65] bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setQrModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 sm:p-6 relative shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setQrModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="pe-8 space-y-1">
              <div className="flex items-center gap-2">
                <QrCode className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden />
                <h3 className="text-sm sm:text-base font-black">
                  {rtl
                    ? 'رمز QR ورابط بوابة الفريق'
                    : 'Team Portal Link & QR'}
                </h3>
              </div>
              <p className="text-xs text-[rgb(var(--muted))]">
                {rtl
                  ? 'يمكن لأعضاء الفريق مسح رمز QR أو فتح الرابط لتسجيل الدخول وتسجيل الحضور والانصراف.'
                  : 'Staff can scan this QR code or open the link to access the team portal.'}
              </p>
            </div>

            <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[rgb(var(--muted))]">
                  {rtl ? 'المطعم' : 'Restaurant'}
                </span>
                <span className="font-black truncate">
                  {displayRestaurantName}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[rgb(var(--muted))]">
                  {rtl ? 'حالة المطعم' : 'Status'}
                </span>
                <span
                  className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${
                    (restaurantRecord?.is_active ?? true)
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : 'bg-rose-500/15 text-rose-500'
                  }`}
                >
                  {(restaurantRecord?.is_active ?? true)
                    ? rtl
                      ? 'نشط'
                      : 'Active'
                    : rtl
                    ? 'غير نشط'
                    : 'Inactive'}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[rgb(var(--muted))]">
                  {rtl ? 'الأعضاء النشطون' : 'Active Staff'}
                </span>
                <span className="font-mono font-black tabular-nums">
                  {activeStaffCount} / {staffList.length}
                </span>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center p-4 rounded-2xl bg-white border border-[rgb(var(--line)/0.1)]">
              {qrImageUrl ? (
                <img
                  src={qrImageUrl}
                  alt={`QR ${displayRestaurantName}`}
                  className="w-52 h-52 object-contain"
                />
              ) : (
                <div className="w-52 h-52 flex items-center justify-center text-xs text-neutral-500">
                  {rtl ? 'جاري إنشاء الرمز...' : 'Generating QR...'}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="block text-[11px] font-bold text-[rgb(var(--muted))]">
                {rtl ? 'رابط بوابة الفريق' : 'Team Portal Link'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={fullTeamPortalUrl}
                  className={readOnlyInputCls}
                />
                <button
                  type="button"
                  onClick={handleCopyTeamPortalLink}
                  className="inline-flex items-center gap-1 bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-2.5 rounded-xl text-xs font-black cursor-pointer shrink-0"
                >
                  <Copy className="w-3.5 h-3.5" aria-hidden />
                  <span>{rtl ? 'نسخ' : 'Copy'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadQrCode}
                className="inline-flex items-center justify-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 py-2.5 rounded-xl text-xs font-black transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-indigo-500" aria-hidden />
                <span>{rtl ? 'تحميل QR' : 'Download QR'}</span>
              </button>

              <button
                type="button"
                onClick={handleOpenTeamPortal}
                className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-2.5 rounded-xl text-xs font-black transition cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden />
                <span>{rtl ? 'فتح البوابة' : 'Open Portal'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POPUP ALERT: APPROVED LEAVES / HOLIDAYS DURING 2-WEEK SCHEDULE */}
      {leaveAlertPopupOpen && twoWeekApprovedLeaves.length > 0 && (
        <div
          className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setLeaveAlertPopupOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-amber-500/35 rounded-3xl max-w-md w-full p-5 sm:p-6 relative shadow-2xl space-y-4 max-h-[88dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setLeaveAlertPopupOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="flex items-center gap-2 text-amber-500 pe-8">
              <BellRing className="w-5 h-5 shrink-0" aria-hidden />
              <h3 className="text-sm sm:text-base font-black">
                {rtl
                  ? 'تنبيه: إجازات وعطل مقبولة في فترة الأسبوعين'
                  : 'Approved Leaves & Holidays This Period'}
              </h3>
            </div>

            <p className="text-xs text-[rgb(var(--muted))] leading-[1.6]">
              {rtl
                ? 'انتبه أثناء إعداد جدول العمل: يوجد موظفون لديهم إجازة أو عطلة مقبولة خلال فترة الأسبوعين الحالية:'
                : 'Heads up while scheduling: the following staff have approved vacations or holidays overlapping this two-week window:'}
            </p>

            <div className="space-y-2 max-h-60 overflow-y-auto">
              {twoWeekApprovedLeaves.map((lv) => {
                const member = staffMap[lv.staff_id];
                const lt =
                  LEAVE_TYPE_LABELS[lv.leave_type] ||
                  LEAVE_TYPE_LABELS.vacation;
                return (
                  <div
                    key={lv.id}
                    className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs font-black">
                        {member?.full_name || lv.staff_id}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-lg text-[10px] font-bold ${lt.badgeCls}`}
                      >
                        {rtl ? lt.ar : lt.en}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[rgb(var(--muted))]">
                      {lv.date_from === lv.date_to
                        ? lv.date_from
                        : `${lv.date_from} → ${lv.date_to}`}
                    </div>
                    {lv.reason && (
                      <p className="text-[11px] text-[rgb(var(--muted))]">
                        {lv.reason}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setLeaveAlertPopupOpen(false)}
              className="w-full bg-indigo-600 hover:bg-indigo-500 text-white py-2.5 rounded-xl text-xs font-black transition cursor-pointer"
            >
              {rtl ? 'فهمت، متابعة إعداد الجدول' : 'Got It, Continue Scheduling'}
            </button>
          </div>
        </div>
      )}

      {/* MODAL 1: ADD / EDIT STAFF MEMBER */}
      {staffModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setStaffModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-lg w-full p-5 sm:p-7 relative shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setStaffModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <h3 className="text-base sm:text-lg font-black mb-4 pe-8">
              {editingStaff
                ? rtl
                  ? 'تعديل بيانات عضو الفريق'
                  : 'Edit Staff Member'
                : rtl
                ? 'إضافة عضو جديد للفريق'
                : 'New Staff Member'}
            </h3>

            <form onSubmit={saveStaffMember} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-[rgb(var(--panel-2)/0.5)] border border-[rgb(var(--line)/0.08)]">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'اسم المطعم' : 'Restaurant Name'}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={displayRestaurantName}
                    className={readOnlyInputCls}
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    Restaurant ID
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={activeRestaurantId}
                    className={readOnlyInputCls}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                    {rtl ? 'الاسم الكامل' : 'Full Name'}
                  </label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={rtl ? 'مثال: يوسف أمين' : 'e.g. Alex Morgan'}
                    className={inputCls}
                  />
                </div>

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                    {rtl ? 'الدور الوظيفي' : 'Role'}
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as StaffRole)}
                    className={inputCls}
                  >
                    <option value="chef">{rtl ? 'طباخ' : 'Chef'}</option>
                    <option value="waiter">{rtl ? 'نادل' : 'Waiter'}</option>
                    <option value="cashier">{rtl ? 'كاشير' : 'Cashier'}</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                  {rtl ? 'رقم الهاتف (اختياري)' : 'Phone (optional)'}
                </label>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div className="p-3.5 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-black">
                    {rtl ? 'بيانات دخول الفريق' : 'Staff Login Credentials'}
                  </span>
                  <button
                    type="button"
                    onClick={handleRegenerateCreds}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-500 hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" aria-hidden />
                    <span>{rtl ? 'توليد تلقائي' : 'Auto-generate'}</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                      {rtl ? 'اسم المستخدم' : 'Username'}
                    </label>
                    <input
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                      {rtl ? 'كلمة السر' : 'Password'}
                    </label>
                    <input
                      required
                      value={passwordPlain}
                      onChange={(e) => setPasswordPlain(e.target.value)}
                      className={inputCls}
                    />
                  </div>
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={staffActive}
                  onChange={(e) => setStaffActive(e.target.checked)}
                  className="accent-indigo-600"
                />
                <span>{rtl ? 'الحساب نشط' : 'Account is active'}</span>
              </label>

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {saving && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>{rtl ? 'حفظ العضو' : 'Save Member'}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: LOG ATTENDANCE */}
      {attModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setAttModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 sm:p-7 relative shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setAttModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <h3 className="text-base sm:text-lg font-black mb-4 pe-8">
              {rtl ? 'تسجيل حضور عضو' : 'Log Staff Attendance'}
            </h3>

            <form onSubmit={saveAttendance} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {rtl ? 'عضو الفريق' : 'Staff Member'}
                </label>
                <select
                  required
                  value={attStaffId}
                  onChange={(e) => setAttStaffId(e.target.value)}
                  className={inputCls}
                >
                  {staffList.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} (
                      {rtl ? ROLE_LABELS[m.role].ar : ROLE_LABELS[m.role].en})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'التاريخ' : 'Date'}
                  </label>
                  <input
                    type="date"
                    required
                    value={attDate}
                    onChange={(e) => setAttDate(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'الحالة' : 'Status'}
                  </label>
                  <select
                    value={attStatus}
                    onChange={(e) =>
                      setAttStatus(e.target.value as AttendanceStatus)
                    }
                    className={inputCls}
                  >
                    <option value="present">
                      {rtl ? 'حاضر' : 'Present'}
                    </option>
                    <option value="late">{rtl ? 'متأخر' : 'Late'}</option>
                    <option value="absent">{rtl ? 'غائب' : 'Absent'}</option>
                    <option value="off">{rtl ? 'راحة' : 'Day Off'}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'وقت الدخول' : 'Check-in'}
                  </label>
                  <input
                    type="time"
                    value={attCheckIn}
                    onChange={(e) => setAttCheckIn(e.target.value)}
                    className={inputCls}
                  />
                </div>
                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'وقت الخروج' : 'Check-out'}
                  </label>
                  <input
                    type="time"
                    value={attCheckOut}
                    onChange={(e) => setAttCheckOut(e.target.value)}
                    className={inputCls}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {rtl ? 'ملاحظات' : 'Notes'}
                </label>
                <input
                  value={attNotes}
                  onChange={(e) => setAttNotes(e.target.value)}
                  className={inputCls}
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-3 rounded-xl text-sm font-black cursor-pointer"
              >
                {rtl ? 'حفظ الحضور' : 'Save Attendance'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: TWO-WEEK SCHEDULE EDITOR (staff_two_week_schedules) */}
      {scheduleModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setScheduleModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-2xl w-full p-5 sm:p-7 relative shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setScheduleModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <h3 className="text-base sm:text-lg font-black mb-1 pe-8">
              {rtl
                ? 'جدول أوقات العمل لأسبوعين'
                : 'Two-Week Staff Schedule'}
            </h3>
            <p className="text-xs text-[rgb(var(--muted))] mb-4">
              {isWeek1Elapsed
                ? rtl
                  ? 'تم إخفاء الأسبوع 1 لأنه انقضى؛ يمكنك تعديل الأسبوع الحالي (الذي كان الأسبوع 2) والأسبوع 2 الجديد.'
                  : 'Elapsed Week 1 is hidden; edit the promoted current week and the newly generated Week 2.'
                : rtl
                ? 'حدد أوقات العمل من الساعة إلى الساعة لكل يوم أو علّمه كإجازة/عطلة/راحة.'
                : 'Set start/end work times or mark day off / vacation / holiday for each day.'}
            </p>

            <form onSubmit={saveTwoWeekSchedule} className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="flex-1 min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'عضو الفريق' : 'Staff Member'}
                  </label>
                  <select
                    required
                    value={scheduleStaffId}
                    onChange={(e) => handleScheduleStaffChange(e.target.value)}
                    className={inputCls}
                  >
                    {staffList.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name} (
                        {rtl ? ROLE_LABELS[m.role].ar : ROLE_LABELS[m.role].en})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  {!isWeek1Elapsed && (
                    <button
                      type="button"
                      onClick={() => setActiveEditorWeek(1)}
                      className={`px-3.5 py-2.5 rounded-xl text-xs font-black cursor-pointer ${
                        activeEditorWeek === 1
                          ? 'bg-indigo-600 text-white'
                          : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
                      }`}
                    >
                      {rtl ? 'الأسبوع 1' : 'Week 1'}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setActiveEditorWeek(2)}
                    className={`px-3.5 py-2.5 rounded-xl text-xs font-black cursor-pointer ${
                      activeEditorWeek === 2 || isWeek1Elapsed
                        ? 'bg-indigo-600 text-white'
                        : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
                    }`}
                  >
                    {rtl ? 'الأسبوع 2' : 'Week 2'}
                  </button>
                </div>
              </div>

              <div className="space-y-2.5">
                {WEEK_DAYS_MON_TO_SUN.map((d) => {
                  const targetWeek: 1 | 2 =
                    isWeek1Elapsed && activeEditorWeek === 1
                      ? 2
                      : activeEditorWeek;
                  const dayState = twoWeekDraft[targetWeek][d.key];
                  return (
                    <div
                      key={d.key}
                      className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <label className="flex items-center gap-2 text-xs font-black cursor-pointer">
                          <input
                            type="checkbox"
                            checked={dayState.enabled}
                            onChange={(e) =>
                              updateDayDraft(targetWeek, d.key, {
                                enabled: e.target.checked,
                              })
                            }
                            className="accent-indigo-600"
                          />
                          <span>{rtl ? d.ar : d.en}</span>
                        </label>

                        <div className="flex items-center gap-2 flex-wrap">
                          <input
                            type="date"
                            value={dayState.work_date}
                            onChange={(e) =>
                              updateDayDraft(targetWeek, d.key, {
                                work_date: e.target.value,
                              })
                            }
                            className={`${inputCls} !py-1.5 !px-2.5 !text-xs w-auto`}
                          />

                          <label className="flex items-center gap-1.5 text-[11px] font-bold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={dayState.is_day_off_or_leave}
                              onChange={(e) =>
                                updateDayDraft(targetWeek, d.key, {
                                  is_day_off_or_leave: e.target.checked,
                                  day_note_type: e.target.checked
                                    ? dayState.day_note_type === 'none'
                                      ? 'day_off'
                                      : dayState.day_note_type
                                    : 'none',
                                })
                              }
                              className="accent-amber-500"
                            />
                            <span>
                              {rtl ? 'إجازة / عطلة / راحة' : 'Leave / Off'}
                            </span>
                          </label>
                        </div>
                      </div>

                      {dayState.enabled && (
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-1">
                          {!dayState.is_day_off_or_leave ? (
                            <>
                              <div>
                                <label className="block text-[10px] font-bold text-[rgb(var(--muted))] mb-0.5">
                                  {rtl ? 'من الساعة' : 'Start'}
                                </label>
                                <input
                                  type="time"
                                  value={dayState.start_time}
                                  onChange={(e) =>
                                    updateDayDraft(targetWeek, d.key, {
                                      start_time: e.target.value,
                                    })
                                  }
                                  className={`${inputCls} !py-1.5 !px-2.5 !text-xs`}
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-[rgb(var(--muted))] mb-0.5">
                                  {rtl ? 'إلى الساعة' : 'End'}
                                </label>
                                <input
                                  type="time"
                                  value={dayState.end_time}
                                  onChange={(e) =>
                                    updateDayDraft(targetWeek, d.key, {
                                      end_time: e.target.value,
                                    })
                                  }
                                  className={`${inputCls} !py-1.5 !px-2.5 !text-xs`}
                                />
                              </div>
                            </>
                          ) : (
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-bold text-[rgb(var(--muted))] mb-0.5">
                                {rtl ? 'نوع العطلة/الإجازة' : 'Note Type'}
                              </label>
                              <select
                                value={dayState.day_note_type}
                                onChange={(e) =>
                                  updateDayDraft(targetWeek, d.key, {
                                    day_note_type: e.target
                                      .value as DayNoteType,
                                  })
                                }
                                className={`${inputCls} !py-1.5 !px-2.5 !text-xs`}
                              >
                                <option value="day_off">
                                  {rtl ? 'يوم راحة' : 'Day Off'}
                                </option>
                                <option value="vacation">
                                  {rtl ? 'إجازة' : 'Vacation'}
                                </option>
                                <option value="holiday">
                                  {rtl ? 'عطلة' : 'Holiday'}
                                </option>
                              </select>
                            </div>
                          )}

                          <div className="sm:col-span-2">
                            <label className="block text-[10px] font-bold text-[rgb(var(--muted))] mb-0.5">
                              {rtl ? 'ملاحظة صاحب المطعم' : 'Owner Note'}
                            </label>
                            <input
                              value={dayState.owner_note}
                              onChange={(e) =>
                                updateDayDraft(targetWeek, d.key, {
                                  owner_note: e.target.value,
                                })
                              }
                              placeholder={
                                rtl ? 'ملاحظة اختيارية...' : 'Optional note...'
                              }
                              className={`${inputCls} !py-1.5 !px-2.5 !text-xs`}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-3 rounded-xl text-sm font-black cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {saving && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>
                  {rtl ? 'حفظ جدول الأسبوعين' : 'Save 2-Week Schedule'}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: LEAVES & HOLIDAYS (staff_leaves_holidays) */}
      {leaveModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => setLeaveModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 sm:p-7 relative shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <button
              type="button"
              onClick={() => setLeaveModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <h3 className="text-base sm:text-lg font-black mb-4 pe-8">
              {rtl ? 'إضافة إجازة أو عطلة' : 'Add Leave or Holiday'}
            </h3>

            <form onSubmit={saveLeaveOrHoliday} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {rtl ? 'عضو الفريق' : 'Staff Member'}
                </label>
                <select
                  required
                  value={leaveStaffId}
                  onChange={(e) => setLeaveStaffId(e.target.value)}
                  className={inputCls}
                >
                  {staffList.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} (
                      {rtl ? ROLE_LABELS[m.role].ar : ROLE_LABELS[m.role].en})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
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

                <div className="min-w-0">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                    {rtl ? 'الحالة' : 'Status'}
                  </label>
                  <select
                    value={leaveStatus}
                    onChange={(e) =>
                      setLeaveStatus(e.target.value as LeaveApprovalStatus)
                    }
                    className={inputCls}
                  >
                    <option value="approved">
                      {rtl ? 'مقبول' : 'Approved'}
                    </option>
                    <option value="pending">
                      {rtl ? 'قيد الانتظار' : 'Pending'}
                    </option>
                    <option value="rejected">
                      {rtl ? 'مرفوض' : 'Rejected'}
                    </option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="min-w-0">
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

                <div className="min-w-0">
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
                      ? 'مثال: إجازة سنوية أو عطلة رسمية'
                      : 'e.g. Annual vacation or holiday'
                  }
                  className={inputCls}
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-3 rounded-xl text-sm font-black cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {saving && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>
                  {rtl ? 'حفظ الإجازة / العطلة' : 'Save Leave / Holiday'}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}