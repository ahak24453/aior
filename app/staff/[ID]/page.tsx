'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type FormEvent,
} from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  ChefHat,
  KeyRound,
  LogOut,
  Moon,
  Sun,
  RefreshCw,
  Clock,
  CalendarDays,
  CalendarCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  UserCog,
  Store,
  MapPin,
  Coffee,
  X,
  Navigation,
  ScanFace,
  Camera,
  Image as ImageIcon,
  BellOff,
  Trash2,
  Palmtree,
  Send,
  ChevronLeft,
  ChevronRight,
  MonitorSmartphone,
  LayoutDashboard,
  ShieldCheck,
  ShieldAlert,
  Search,
  Phone,
  Users,
  Utensils,
  Check,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase/client';
import {
  extractCoordsFromMapsUrl,
  resolveGoogleMapsCoords,
  haversineDistanceMeters,
  type LatLng,
} from '@/lib/googleMaps';
import {
  applyDocumentLanguage,
  DEFAULT_LANGUAGE,
  getLanguageDirection,
  normalizeAppLanguage,
  SUPPORTED_LANGUAGES,
  useManagedLanguage,
  type AppLanguage,
  type LanguageTarget,
  type SupabaseLikeClient,
} from '@/lib/language-manager';
import {
  performFullSessionCleanupAndLogout,
  buildHomeRedirectUrl,
} from '@/lib/session-idle-guard';

/* ============================================================
   TYPES & CONSTANTS
   ============================================================ */
type LangCode = AppLanguage;
type StaffRole =
  | 'chef'
  | 'waiter'
  | 'cashier'
  | 'bar'
  | 'hostess'
  | 'manager'
  | 'delivery_driver'
  | 'cleaner';
type PosRole = 'chef' | 'waiter' | 'cashier';
type AttendanceStatus = 'present' | 'late' | 'absent' | 'off' | 'overtime';
type CurrentStatusValue = 'present' | 'absent' | 'off' | 'vacation';
type DayNoteType = 'none' | 'vacation' | 'holiday' | 'day_off';
type LeaveType = 'vacation' | 'holiday';
type ApprovalStatus = 'pending' | 'approved' | 'rejected';
type ReservationStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed';
type WeekDayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';
type PunchActionType = 'check_in' | 'check_out' | 'break_toggle';

interface TimeRange {
  start: string;
  end: string | null;
}

interface StaffSessionMember {
  id: string;
  restaurant_id: string;
  full_name: string;
  role: StaffRole;
  phone: string | null;
  username: string;
  is_active: boolean;
  preferred_language: LangCode;
  restaurant_name?: string | null;
}

interface StaffAttendance {
  id: string;
  restaurant_id: string;
  staff_id: string;
  work_date: string;
  status: AttendanceStatus;
  check_in: string | null;
  check_out: string | null;
  late_minutes?: number | null;
  overtime_minutes?: number | null;
  notes: string | null;
  created_at?: string;
}

interface MonthlyScheduleRow {
  id: string;
  restaurant_id: string;
  staff_id: string;
  work_date: string;
  day_of_week: WeekDayKey;
  start_time: string | null;
  end_time: string | null;
  is_day_off_or_leave: boolean;
  day_note_type: DayNoteType;
  owner_note: string | null;
}

interface StaffLeaveRequest {
  id: string;
  restaurant_id: string;
  staff_id: string;
  leave_type: LeaveType;
  date_from: string;
  date_to: string;
  reason: string | null;
  approval_status: ApprovalStatus;
  reviewed_at?: string | null;
  created_at: string;
}

interface ReservationRow {
  id: string;
  restaurant_id: string;
  client_id: string | null;
  guest_name: string;
  guest_phone: string | null;
  party_size: number;
  reserved_at: string;
  status: ReservationStatus;
  notes: string | null;
  created_at: string;
}

interface GeoCoords extends LatLng {
  accuracy?: number;
}

const ROLE_POS_SEGMENTS: Record<PosRole, 'kitchen' | 'pos' | 'cashier'> = {
  chef: 'kitchen',
  waiter: 'pos',
  cashier: 'cashier',
};

function isStaffRole(v: unknown): v is StaffRole {
  return (
    v === 'chef' ||
    v === 'waiter' ||
    v === 'cashier' ||
    v === 'bar' ||
    v === 'hostess' ||
    v === 'manager' ||
    v === 'delivery_driver' ||
    v === 'cleaner'
  );
}

function isPosRole(v: StaffRole): v is PosRole {
  return v === 'chef' || v === 'waiter' || v === 'cashier';
}

function toDbStaffLanguage(raw: unknown): LangCode {
  return normalizeAppLanguage(raw);
}

const SESSION_STORAGE_PREFIX = 'allinone_staff_session_';
const FACE_REF_STORAGE_PREFIX = 'allinone_staff_face_ref_';
const SHIFT_ALERT_DISMISSED_PREFIX = 'allinone_shift_alert_dismissed_';
const DEFAULT_TIMEZONE = 'Africa/Casablanca';
const DEFAULT_RANGE_METERS = 150;
const SHIFT_END_REMINDER_MS = 10 * 60 * 1000;
const SHIFT_END_LEAD_MINUTES = 10;
const EARLY_CHECKIN_GRACE_MINUTES = 15;
const FACE_MATCH_THRESHOLD = 0.35;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const WEEK_DAYS_MON_TO_SUN: { key: WeekDayKey; label: string }[] = [
  { key: 'monday', label: 'Mon' },
  { key: 'tuesday', label: 'Tue' },
  { key: 'wednesday', label: 'Wed' },
  { key: 'thursday', label: 'Thu' },
  { key: 'friday', label: 'Fri' },
  { key: 'saturday', label: 'Sat' },
  { key: 'sunday', label: 'Sun' },
];

/* ============================================================
   TIMEZONE-SAFE & SHIFT WINDOW HELPERS
   ============================================================ */
function normalizeTimezone(tz: string | null | undefined): string {
  const candidate = (tz || '').trim() || DEFAULT_TIMEZONE;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function getRestaurantDateAndTime(
  timeZone: string,
  refDate: Date = new Date()
): { dateIso: string; timeHhMm: string } {
  const tz = normalizeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(refDate);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour || '00';
  const minute = map.minute || '00';
  return {
    dateIso: `${map.year || '2026'}-${map.month || '01'}-${map.day || '01'}`,
    timeHhMm: `${hour}:${minute}`,
  };
}

function isDateOnOrAfterGraceStart(
  graceStartedAt: string | null | undefined,
  timeZone: string
): boolean {
  if (!graceStartedAt || typeof graceStartedAt !== 'string') return false;
  const trimmed = graceStartedAt.trim();
  if (!trimmed) return false;

  const tz = normalizeTimezone(timeZone);
  const todayIso = getRestaurantDateAndTime(tz).dateIso;

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return todayIso >= trimmed;
  }

  const parsedDate = new Date(trimmed);
  if (Number.isNaN(parsedDate.getTime())) return false;

  const graceDateIso = getRestaurantDateAndTime(tz, parsedDate).dateIso;
  return todayIso >= graceDateIso;
}

function extractTableFromNotes(notes: string | null | undefined): string | null {
  if (!notes) return null;
  const match = notes.match(
    /(?:table|mesa|table\s*#?|t-)\s*[:#-]?\s*([a-z0-9_-]+)/i
  );
  return match?.[1] ? match[1].trim() : null;
}

function isSaturdayOrSundayInTimezone(
  dateIso: string,
  timeZone: string
): boolean {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1, 12, 0, 0));
  const weekday = new Intl.DateTimeFormat('en-US', {
    timeZone: normalizeTimezone(timeZone),
    weekday: 'short',
  }).format(dt);
  return weekday === 'Sat' || weekday === 'Sun';
}

function formatTimeHhMm(t: string | null | undefined): string {
  if (!t) return '--:--';
  return String(t).slice(0, 5);
}

function parseHhMmToMinutes(t: string | null | undefined): number | null {
  if (!t) return null;
  const match = String(t).trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

function computeSpanMinutes(
  start: string | null | undefined,
  end: string | null | undefined
): number | null {
  const sMin = parseHhMmToMinutes(start);
  const eMin = parseHhMmToMinutes(end);
  if (sMin === null || eMin === null) return null;
  let diff = eMin - sMin;
  if (diff < 0) diff += 24 * 60;
  return Math.max(0, diff);
}

function computeEffectiveWorkedMinutes(params: {
  checkIn: string | null | undefined;
  endRef: string | null | undefined;
  scheduledStart: string | null | undefined;
  isDayOffOrLeave?: boolean;
  breakMinutes: number;
}): number | null {
  const { checkIn, endRef, scheduledStart, isDayOffOrLeave, breakMinutes } =
    params;
  if (!checkIn || !endRef) return null;

  const inMin = parseHhMmToMinutes(checkIn);
  const outMin = parseHhMmToMinutes(endRef);
  if (inMin === null || outMin === null) return null;

  let effectiveStartMin = inMin;
  if (!isDayOffOrLeave && scheduledStart) {
    const schedMin = parseHhMmToMinutes(scheduledStart);
    if (schedMin !== null && inMin < schedMin) {
      effectiveStartMin = schedMin;
    }
  }

  let diff = outMin - effectiveStartMin;
  if (diff < 0) diff += 24 * 60;
  return Math.max(0, diff - Math.max(0, breakMinutes));
}

function parseRangeList(raw: string | undefined): TimeRange[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((pair) => {
      const [s, e] = pair.split('-');
      return {
        start: formatTimeHhMm(s),
        end: e && e !== 'OPEN' ? formatTimeHhMm(e) : null,
      };
    })
    .filter((r) => /^\d{2}:\d{2}$/.test(r.start));
}

function serializeRangeList(ranges: TimeRange[]): string {
  return ranges
    .map(
      (r) =>
        `${formatTimeHhMm(r.start)}-${r.end ? formatTimeHhMm(r.end) : 'OPEN'}`
    )
    .join(',');
}

function parseAttendanceIntervals(att: StaffAttendance | null | undefined): {
  shifts: TimeRange[];
  breaks: TimeRange[];
} {
  const notes = att?.notes || '';
  const shiftsMatch = notes.match(/Shifts:([^\s|]+)/);
  const breaksMatch = notes.match(/Breaks:([^\s|]+)/);

  let shifts = parseRangeList(shiftsMatch?.[1]);
  if (shifts.length === 0 && att?.check_in) {
    shifts = [
      {
        start: formatTimeHhMm(att.check_in),
        end: att.check_out ? formatTimeHhMm(att.check_out) : null,
      },
    ];
  }

  let breaks = parseRangeList(breaksMatch?.[1]);
  if (breaks.length === 0) {
    const bIn = notes.match(/BreakIn:(\d{2}:\d{2})/)?.[1] || null;
    const bOut = notes.match(/BreakOut:(\d{2}:\d{2})/)?.[1] || null;
    if (bIn) {
      breaks = [{ start: bIn, end: bOut }];
    }
  }

  return { shifts, breaks };
}

function computeTotalRangeMinutes(
  ranges: TimeRange[],
  nowHhMm: string | null
): number {
  let total = 0;
  for (const r of ranges) {
    const endTime = r.end ?? nowHhMm;
    if (!endTime) continue;
    const span = computeSpanMinutes(r.start, endTime);
    if (span !== null) total += span;
  }
  return total;
}

function formatDurationHoursMinutes(totalMinutes: number | null): string {
  if (totalMinutes === null) return '—';
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
}

function computeOvertimeMinutesFromSchedule(params: {
  schedule: MonthlyScheduleRow | null | undefined;
  checkOut: string | null | undefined;
  fallbackDbOvertime?: number | null;
}): number {
  const { schedule, checkOut, fallbackDbOvertime } = params;
  if (!checkOut) return 0;

  if (schedule && !schedule.is_day_off_or_leave && schedule.end_time) {
    const schedEndMin = parseHhMmToMinutes(schedule.end_time);
    const outMin = parseHhMmToMinutes(checkOut);
    if (schedEndMin !== null && outMin !== null) {
      const schedStartMin = parseHhMmToMinutes(schedule.start_time);
      const isOvernight =
        schedStartMin !== null && schedEndMin <= schedStartMin;
      if (!isOvernight) {
        return Math.max(0, outMin - schedEndMin);
      }
      if (outMin > schedEndMin && outMin < (schedStartMin ?? 0)) {
        return outMin - schedEndMin;
      }
      return 0;
    }
  }

  return Math.max(0, Number(fallbackDbOvertime ?? 0));
}

function resolveCurrentStatusValue(params: {
  schedule: MonthlyScheduleRow | null | undefined;
  attendance: StaffAttendance | null | undefined;
  dateIso: string;
  todayIso: string;
}): CurrentStatusValue {
  const { schedule, attendance, dateIso, todayIso } = params;

  if (schedule?.day_note_type === 'vacation') return 'vacation';
  if (schedule?.is_day_off_or_leave || attendance?.status === 'off') {
    return 'off';
  }
  if (
    attendance?.check_in ||
    attendance?.status === 'present' ||
    attendance?.status === 'late' ||
    attendance?.status === 'overtime'
  ) {
    return 'present';
  }
  if (attendance?.status === 'absent' || dateIso <= todayIso) {
    return 'absent';
  }
  return 'present';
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

function addDaysToIsoDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, (d || 1) + days);
  return toIsoDate(dt);
}

function getMondayOfDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  const jsDay = dt.getDay();
  const diffFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  const monday = new Date(dt);
  monday.setDate(dt.getDate() - diffFromMonday);
  return monday;
}

function buildCurrentMonthDates(dateStr: string): {
  iso: string;
  dayNum: number;
  dayMeta: (typeof WEEK_DAYS_MON_TO_SUN)[number];
}[] {
  const [y, m] = dateStr.split('-').map(Number);
  const year = y || 2026;
  const month = m || 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const list: {
    iso: string;
    dayNum: number;
    dayMeta: (typeof WEEK_DAYS_MON_TO_SUN)[number];
  }[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, month - 1, d);
    const jsDay = dt.getDay();
    const monIdx = jsDay === 0 ? 6 : jsDay - 1;
    list.push({
      iso: `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(
        2,
        '0'
      )}`,
      dayNum: d,
      dayMeta: WEEK_DAYS_MON_TO_SUN[monIdx],
    });
  }
  return list;
}

function buildCalendarGridForMonth(
  year: number,
  monthZeroBased: number
): { iso: string; dayNum: number; inMonth: boolean }[] {
  const firstOfMonth = new Date(year, monthZeroBased, 1);
  const jsDay = firstOfMonth.getDay();
  const leadingBlanks = jsDay === 0 ? 6 : jsDay - 1;
  const daysInMonth = new Date(year, monthZeroBased + 1, 0).getDate();

  const cells: { iso: string; dayNum: number; inMonth: boolean }[] = [];
  for (let i = 0; i < leadingBlanks; i++) {
    const dt = new Date(year, monthZeroBased, -(leadingBlanks - 1 - i));
    cells.push({ iso: toIsoDate(dt), dayNum: dt.getDate(), inMonth: false });
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, monthZeroBased, d);
    cells.push({ iso: toIsoDate(dt), dayNum: d, inMonth: true });
  }
  while (cells.length % 7 !== 0) {
    const nextIdx = cells.length - leadingBlanks - daysInMonth + 1;
    const dt = new Date(year, monthZeroBased + 1, nextIdx);
    cells.push({ iso: toIsoDate(dt), dayNum: dt.getDate(), inMonth: false });
  }
  return cells;
}

function isShiftWindowEndedForStart(
  schedule: MonthlyScheduleRow | null,
  nowHhMm: string
): boolean {
  if (!schedule || schedule.is_day_off_or_leave) return true;
  if (!schedule.start_time || !schedule.end_time) return false;

  const startMin = parseHhMmToMinutes(schedule.start_time);
  const endMin = parseHhMmToMinutes(schedule.end_time);
  const nowMin = parseHhMmToMinutes(nowHhMm);
  if (startMin === null || endMin === null || nowMin === null) return false;

  const isOvernight = endMin <= startMin;
  if (!isOvernight) {
    return nowMin > endMin;
  }
  return nowMin > endMin && nowMin < startMin;
}

function isWithinShiftWindowForStart(params: {
  schedule: MonthlyScheduleRow | null;
  nowHhMm: string;
  graceBeforeMinutes?: number;
}): boolean {
  const { schedule, nowHhMm, graceBeforeMinutes = EARLY_CHECKIN_GRACE_MINUTES } =
    params;
  if (!schedule || schedule.is_day_off_or_leave) return false;

  const startMin = parseHhMmToMinutes(schedule.start_time);
  const endMin = parseHhMmToMinutes(schedule.end_time);
  const nowMin = parseHhMmToMinutes(nowHhMm);
  if (startMin === null || endMin === null || nowMin === null) return false;

  const windowStart = (startMin - graceBeforeMinutes + 24 * 60) % (24 * 60);
  const isOvernight = endMin <= startMin;

  if (!isOvernight) {
    const earliest = Math.max(0, startMin - graceBeforeMinutes);
    return nowMin >= earliest && nowMin <= endMin;
  }

  return nowMin >= windowStart || nowMin <= endMin;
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
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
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

function computeFaceVector(imgEl: HTMLImageElement): number[] {
  const size = 48;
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
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition';

const readOnlyCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2)/0.65)] border border-[rgb(var(--line)/0.1)] rounded-xl px-3 py-2 text-xs font-semibold text-[rgb(var(--muted))] select-all cursor-not-allowed';

/* ============================================================
   COMPONENT
   ============================================================ */
export default function RestaurantStaffPortalPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const pathname = usePathname();

  const routeParamId = useMemo(() => {
    if (typeof params?.id === 'string' && params.id.trim()) {
      return params.id.trim();
    }
    const match = pathname?.match(/\/staff\/([^/]+)/i);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, pathname]);

  const [resolvedRestaurantId, setResolvedRestaurantId] = useState<string>(
    UUID_REGEX.test(routeParamId) ? routeParamId : ''
  );

  const [restaurantName, setRestaurantName] = useState<string>('');
  const [restaurantLogoUrl, setRestaurantLogoUrl] = useState<string | null>(
    null
  );
  const [restaurantTimezone, setRestaurantTimezone] =
    useState<string>(DEFAULT_TIMEZONE);
  const [restaurantDbLanguage, setRestaurantDbLanguage] =
    useState<AppLanguage | null>(null);
  const [googleMapsUrl, setGoogleMapsUrl] = useState<string>('');
  const [allowedRangeMeters, setAllowedRangeMeters] = useState<number>(
    DEFAULT_RANGE_METERS
  );
  const [restaurantCoords, setRestaurantCoords] = useState<LatLng | null>(null);
  const [resolvingCoords, setResolvingCoords] = useState<boolean>(false);

  const [checkingAvailability, setCheckingAvailability] = useState<boolean>(true);
  const [pageUnavailable, setPageUnavailable] = useState<boolean>(false);
  const [refreshingPortal, setRefreshingPortal] = useState<boolean>(false);

  const [restaurantClock, setRestaurantClock] = useState<{
    dateIso: string;
    timeHhMm: string;
  }>(() => getRestaurantDateAndTime(DEFAULT_TIMEZONE));

  useEffect(() => {
    const syncClock = () => {
      setRestaurantClock(getRestaurantDateAndTime(restaurantTimezone));
    };
    syncClock();
    const id = window.setInterval(syncClock, 30000);
    return () => window.clearInterval(id);
  }, [restaurantTimezone]);

  const todayStr = restaurantClock.dateIso;
  const restaurantNowHhMm = restaurantClock.timeHhMm;

  const isWeekendForNextWeek = useMemo(
    () => isSaturdayOrSundayInTimezone(todayStr, restaurantTimezone),
    [todayStr, restaurantTimezone]
  );

  const [weekOffset, setWeekOffset] = useState<0 | 1>(0);
  const prevMondayRef = useRef<string>(toIsoDate(getMondayOfDate(todayStr)));
  useEffect(() => {
    const currentMonday = toIsoDate(getMondayOfDate(todayStr));
    if (prevMondayRef.current !== currentMonday) {
      prevMondayRef.current = currentMonday;
      setWeekOffset(0);
    }
  }, [todayStr]);

  useEffect(() => {
    if (weekOffset === 1 && !isWeekendForNextWeek) {
      setWeekOffset(0);
    }
  }, [weekOffset, isWeekendForNextWeek]);

  const monthDays = useMemo(() => buildCurrentMonthDates(todayStr), [todayStr]);
  const monthStartIso = monthDays[0]?.iso || `${todayStr.slice(0, 7)}-01`;
  const monthEndIso = monthDays[monthDays.length - 1]?.iso || todayStr;

  const storageScopeKey = resolvedRestaurantId || routeParamId;
  const sessionKey = useMemo(
    () => `${SESSION_STORAGE_PREFIX}${storageScopeKey}`,
    [storageScopeKey]
  );

  const [staffMember, setStaffMember] = useState<StaffSessionMember | null>(
    null
  );
  const staffMemberRef = useRef<StaffSessionMember | null>(null);
  useEffect(() => {
    staffMemberRef.current = staffMember;
  }, [staffMember]);

  const supabaseClient = useMemo(
    () => getSupabaseClient() as unknown as SupabaseLikeClient | null,
    []
  );

  const staffLanguageTarget = useMemo<LanguageTarget>(() => {
    if (staffMember) {
      return {
        scope: 'staff',
        recordId: staffMember.id,
        username: staffMember.username,
      };
    }
    return {
      scope: 'restaurant',
      recordId: resolvedRestaurantId || routeParamId || null,
    };
  }, [staffMember, resolvedRestaurantId, routeParamId]);

  const initialManagedDbLanguage = useMemo<AppLanguage | null>(() => {
    if (staffMember?.preferred_language) {
      return normalizeAppLanguage(staffMember.preferred_language);
    }
    return restaurantDbLanguage;
  }, [staffMember?.preferred_language, restaurantDbLanguage]);

  const { language: lang, changeLanguage: changeManagedLanguage } =
    useManagedLanguage({
      supabase: supabaseClient,
      target: staffLanguageTarget,
      initialDbLanguage: initialManagedDbLanguage,
      askAdminOnOpen: false,
      syncDocument: true,
      syncGoogleTranslateCookie: true,
    });

  const dir = getLanguageDirection(lang);
  const rtl = dir === 'rtl';

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    try {
      const savedTheme =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      const next = savedTheme === 'light' ? 'light' : 'dark';
      setTheme(next);
      document.documentElement.classList.toggle('dark', next === 'dark');
    } catch {
      setTheme('dark');
      document.documentElement.classList.add('dark');
    }
  }, []);

  const toggleTheme = useCallback(() => {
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
  }, []);

  const [userCoords, setUserCoords] = useState<GeoCoords | null>(null);
  const [gpsStatus, setGpsStatus] = useState<
    'idle' | 'locating' | 'ready' | 'error'
  >('idle');
  const [gpsMessage, setGpsMessage] = useState<string>('');

  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submittingLogin, setSubmittingLogin] = useState(false);

  const [routingPos, setRoutingPos] = useState(false);
  const [routingManager, setRoutingManager] = useState(false);

  const [reservationsModalOpen, setReservationsModalOpen] = useState(false);
  const [allReservations, setAllReservations] = useState<ReservationRow[]>([]);
  const [selectedReservationDate, setSelectedReservationDate] =
    useState<string>(todayStr);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState<{
    year: number;
    monthZeroBased: number;
  }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), monthZeroBased: now.getMonth() };
  });
  const [loadingReservations, setLoadingReservations] = useState(false);
  const [reservationSearch, setReservationSearch] = useState('');
  const [deletingReservationId, setDeletingReservationId] = useState<
    string | null
  >(null);

  const [activeTab, setActiveTab] = useState<
    'vacation' | 'attendance' | 'schedule'
  >('schedule');

  const [attendanceList, setAttendanceList] = useState<StaffAttendance[]>([]);
  const [monthlySchedules, setMonthlySchedules] = useState<
    MonthlyScheduleRow[]
  >([]);
  const [leaveRequests, setLeaveRequests] = useState<StaffLeaveRequest[]>([]);
  const [loadingPortal, setLoadingPortal] = useState(false);

  const [leaveType, setLeaveType] = useState<LeaveType>('vacation');
  const [dateFrom, setDateFrom] = useState<string>(() =>
    getRestaurantDateAndTime(DEFAULT_TIMEZONE).dateIso
  );
  const [dateTo, setDateTo] = useState<string>(() =>
    getRestaurantDateAndTime(DEFAULT_TIMEZONE).dateIso
  );
  const [leaveReason, setLeaveReason] = useState<string>('');
  const [submittingLeave, setSubmittingLeave] = useState<boolean>(false);

  const punchLockRef = useRef<boolean>(false);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [activePunchType, setActivePunchType] =
    useState<PunchActionType | null>(null);

  const [shiftEndAlertVisible, setShiftEndAlertVisible] = useState(false);
  const [shiftAlertDismissedKey, setShiftAlertDismissedKey] =
    useState<string>('');
  const lastShiftRingAtRef = useRef<number>(0);
  const lastBrowserNotifAtRef = useRef<number>(0);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileLang, setProfileLang] = useState<LangCode>(DEFAULT_LANGUAGE);
  const [storedPasswordPlain, setStoredPasswordPlain] = useState<string>('');
  const [profileCurrentPassword, setProfileCurrentPassword] = useState('');
  const [profilePassword, setProfilePassword] = useState('');
  const [profileRepeatPassword, setProfileRepeatPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showProfilePassword, setShowProfilePassword] = useState(false);
  const [showProfileRepeatPassword, setShowProfileRepeatPassword] =
    useState(false);
  const [profileFaceDraft, setProfileFaceDraft] = useState<string | null>(null);
  const [profileCamOpen, setProfileCamOpen] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const profileVideoRef = useRef<HTMLVideoElement | null>(null);
  const profileStreamRef = useRef<MediaStream | null>(null);
  const profileFileInputRef = useRef<HTMLInputElement | null>(null);

  const [facePhotoUrl, setFacePhotoUrl] = useState<string | null>(null);
  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [pendingFaceAction, setPendingFaceAction] = useState<
    'check_in' | 'check_out' | null
  >(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [faceVerifyState, setFaceVerifyState] = useState<{
    status: 'idle' | 'verifying' | 'confirmed' | 'failed' | 'enrolled';
    score: number | null;
  }>({ status: 'idle', score: null });
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const enrollFileInputRef = useRef<HTMLInputElement | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const feedbackTimerRef = useRef<number | null>(null);

  const applyStaffLanguage = useCallback(
    (
      nextLang: LangCode,
      memberOverride?: StaffSessionMember | null,
      options?: { forceReload?: boolean }
    ) => {
      const safeLang = toDbStaffLanguage(nextLang);
      applyDocumentLanguage(safeLang, {
        syncGoogleTranslateCookie: true,
        forceReload: Boolean(options?.forceReload),
      });
      try {
        const targetMember = memberOverride ?? staffMemberRef.current;
        if (targetMember) {
          const updated = { ...targetMember, preferred_language: safeLang };
          sessionStorage.setItem(sessionKey, JSON.stringify(updated));
        }
      } catch {
        // ignore
      }
    },
    [sessionKey]
  );

  const formatCurrentStatusLabel = useCallback((status: CurrentStatusValue) => {
    if (status === 'present') return 'Present';
    if (status === 'vacation') return 'Vacation';
    if (status === 'off') return 'Day Off';
    return 'Absent';
  }, []);

  const formatLeaveTypeLabel = useCallback(
    (type: LeaveType) => (type === 'holiday' ? 'Holiday' : 'Vacation'),
    []
  );

  const formatApprovalStatusLabel = useCallback((status: ApprovalStatus) => {
    if (status === 'approved') return 'Approved';
    if (status === 'rejected') return 'Rejected';
    return 'Pending';
  }, []);

  const formatRoleLabel = useCallback((role: StaffRole) => {
    const map: Record<StaffRole, string> = {
      chef: 'Chef',
      waiter: 'Waiter',
      cashier: 'Cashier',
      bar: 'Bar',
      hostess: 'Hostess',
      manager: 'Manager',
      delivery_driver: 'Delivery Driver',
      cleaner: 'Cleaner',
    };
    return map[role] || role;
  }, []);

  const faceStorageKey = useCallback(
    (memberId: string) =>
      `${FACE_REF_STORAGE_PREFIX}${storageScopeKey}_${memberId}`,
    [storageScopeKey]
  );

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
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
        return resolved || parseCoordsFromAtOrQuery(mapsUrl);
      } catch {
        return parseCoordsFromAtOrQuery(mapsUrl);
      } finally {
        setResolvingCoords(false);
      }
    },
    []
  );

  const loadRestaurantInfo = useCallback(async () => {
    if (!routeParamId) {
      setCheckingAvailability(false);
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      setCheckingAvailability(false);
      return;
    }

    setCheckingAvailability(true);
    try {
      const selectCols =
        'id, name, logo_url, timezone, preferred_language, google_maps_url, latitude, longitude, checkin_checkout_range_meters, grace_period_started_at';

      const query = UUID_REGEX.test(routeParamId)
        ? supabase
            .from('restaurants')
            .select(selectCols)
            .eq('id', routeParamId)
            .maybeSingle()
        : supabase
            .from('restaurants')
            .select(selectCols)
            .eq('slug', routeParamId)
            .maybeSingle();

      const { data, error } = await query;
      if (error || !data) {
        setPageUnavailable(true);
        return;
      }

      const restId = String(data.id);
      setResolvedRestaurantId(restId);

      if (typeof data.name === 'string' && data.name.trim()) {
        setRestaurantName(data.name.trim());
      }
      setRestaurantLogoUrl(
        typeof data.logo_url === 'string' && data.logo_url.trim()
          ? data.logo_url.trim()
          : null
      );

      if (typeof data.preferred_language === 'string') {
        setRestaurantDbLanguage(normalizeAppLanguage(data.preferred_language));
      }

      const tz = normalizeTimezone(data.timezone as string | null);
      setRestaurantTimezone(tz);
      setRestaurantClock(getRestaurantDateAndTime(tz));

      const unavailable = isDateOnOrAfterGraceStart(
        data.grace_period_started_at as string | null,
        tz
      );
      setPageUnavailable(unavailable);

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
    } catch {
      // ignore transient network errors
    } finally {
      setCheckingAvailability(false);
    }
  }, [routeParamId, resolveRestaurantCoordinates]);

  useEffect(() => {
    void loadRestaurantInfo();
    const timer = window.setInterval(() => {
      void loadRestaurantInfo();
    }, 60000);
    return () => window.clearInterval(timer);
  }, [loadRestaurantInfo]);

  const loadReservations = useCallback(
    async (focusDateIso?: string) => {
      const targetRestId = resolvedRestaurantId || staffMember?.restaurant_id;
      if (!targetRestId || !UUID_REGEX.test(targetRestId)) return;
      const supabase = getSupabaseClient();
      if (!supabase) return;

      setLoadingReservations(true);
      try {
        const { data, error } = await supabase
          .from('reservations')
          .select(
            'id, restaurant_id, client_id, guest_name, guest_phone, party_size, reserved_at, status, notes, created_at'
          )
          .eq('restaurant_id', targetRestId)
          .order('reserved_at', { ascending: true });

        if (error) throw error;

        const rows = ((data ?? []) as ReservationRow[]).filter(
          (row) => String(row.restaurant_id) === String(targetRestId)
        );
        setAllReservations(rows);

        const activeTz = normalizeTimezone(restaurantTimezone);
        const targetIso =
          focusDateIso || getRestaurantDateAndTime(activeTz).dateIso;
        setSelectedReservationDate(targetIso);

        const [y, m] = targetIso.split('-').map(Number);
        if (y && m) {
          setCalendarMonth({ year: y, monthZeroBased: m - 1 });
        }
      } catch {
        notify('error', 'Failed to load reservations');
      } finally {
        setLoadingReservations(false);
      }
    },
    [resolvedRestaurantId, staffMember?.restaurant_id, restaurantTimezone, notify]
  );

  const openReservationsModal = useCallback(async () => {
    const activeTz = normalizeTimezone(restaurantTimezone);
    const activeToday = getRestaurantDateAndTime(activeTz).dateIso;
    setReservationSearch('');
    setCalendarOpen(false);
    setSelectedReservationDate(activeToday);
    setReservationsModalOpen(true);
    await loadReservations(activeToday);
  }, [restaurantTimezone, loadReservations]);

  const reservationCountByDate = useMemo(() => {
    const map = new Map<string, number>();
    const activeTz = normalizeTimezone(restaurantTimezone);
    for (const row of allReservations) {
      const dt = new Date(row.reserved_at);
      if (Number.isNaN(dt.getTime())) continue;
      const iso = getRestaurantDateAndTime(activeTz, dt).dateIso;
      map.set(iso, (map.get(iso) ?? 0) + 1);
    }
    return map;
  }, [allReservations, restaurantTimezone]);

  const reservationsForSelectedDate = useMemo(() => {
    const activeTz = normalizeTimezone(restaurantTimezone);
    return allReservations.filter((row) => {
      const dt = new Date(row.reserved_at);
      if (Number.isNaN(dt.getTime())) return false;
      return (
        getRestaurantDateAndTime(activeTz, dt).dateIso ===
        selectedReservationDate
      );
    });
  }, [allReservations, restaurantTimezone, selectedReservationDate]);

  const filteredReservations = useMemo(() => {
    const q = reservationSearch.trim().toLowerCase();
    if (!q) return reservationsForSelectedDate;
    return reservationsForSelectedDate.filter((r) => {
      const tableNum = extractTableFromNotes(r.notes) || '';
      return (
        r.guest_name.toLowerCase().includes(q) ||
        (r.guest_phone || '').toLowerCase().includes(q) ||
        r.status.toLowerCase().includes(q) ||
        tableNum.toLowerCase().includes(q) ||
        (r.notes || '').toLowerCase().includes(q)
      );
    });
  }, [reservationsForSelectedDate, reservationSearch]);

  const handleReservationDone = useCallback(
    async (reservationId: string) => {
      const targetRestId = resolvedRestaurantId || staffMember?.restaurant_id;
      const supabase = getSupabaseClient();
      if (!supabase || !targetRestId || deletingReservationId) return;

      setDeletingReservationId(reservationId);
      try {
        const { error } = await supabase
          .from('reservations')
          .delete()
          .eq('id', reservationId)
          .eq('restaurant_id', targetRestId);

        if (error) throw error;

        setAllReservations((prev) => prev.filter((r) => r.id !== reservationId));
        notify('success', 'Reservation completed and removed');
      } catch {
        notify('error', 'Failed to remove reservation');
      } finally {
        setDeletingReservationId(null);
      }
    },
    [resolvedRestaurantId, staffMember?.restaurant_id, deletingReservationId, notify]
  );

  const calendarCells = useMemo(
    () =>
      buildCalendarGridForMonth(
        calendarMonth.year,
        calendarMonth.monthZeroBased
      ),
    [calendarMonth.year, calendarMonth.monthZeroBased]
  );

  const calendarMonthLabel = useMemo(() => {
    const dt = new Date(calendarMonth.year, calendarMonth.monthZeroBased, 1);
    return new Intl.DateTimeFormat('en-US', {
      month: 'long',
      year: 'numeric',
    }).format(dt);
  }, [calendarMonth.year, calendarMonth.monthZeroBased]);

  const requestGpsLocation = useCallback(async () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setGpsStatus('error');
      setGpsMessage('Geolocation is not supported on this device.');
      return;
    }
    setGpsStatus('locating');
    setGpsMessage('');
    try {
      const best = await getBestGpsPosition();
      setUserCoords(best);
      setGpsStatus('ready');
    } catch (err) {
      setGpsStatus('error');
      const msg = (err as { message?: string })?.message;
      setGpsMessage(
        msg === 'GEOLOCATION_UNSUPPORTED'
          ? 'Geolocation is not supported on this device.'
          : 'Location permission is required.'
      );
    }
  }, []);

  const requestDevicePermissions = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if ('Notification' in window && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // ignore
      }
    }
    await requestGpsLocation();
  }, [requestGpsLocation]);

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
    async (member: StaffSessionMember, targetRestIdOverride?: string) => {
      const targetRestId =
        targetRestIdOverride || resolvedRestaurantId || member.restaurant_id;
      if (!targetRestId || member.restaurant_id !== targetRestId) return;
      const supabase = getSupabaseClient();
      if (!supabase) return;

      setLoadingPortal(true);
      try {
        const currentMonday = getMondayOfDate(todayStr);
        const currentMondayIso = toIsoDate(currentMonday);
        const nextWeekEnd = toIsoDate(
          new Date(currentMonday.getTime() + 13 * 24 * 60 * 60 * 1000)
        );
        const tomorrowIso = addDaysToIsoDate(todayStr, 1);
        const scheduleRangeStart =
          currentMondayIso < monthStartIso ? currentMondayIso : monthStartIso;
        const scheduleRangeEnd =
          nextWeekEnd > monthEndIso
            ? nextWeekEnd > tomorrowIso
              ? nextWeekEnd
              : tomorrowIso
            : monthEndIso > tomorrowIso
            ? monthEndIso
            : tomorrowIso;

        const [staffRes, attRes, schedRes, leavesRes] = await Promise.all([
          supabase
            .from('restaurant_staff')
            .select(
              'preferred_language, full_name, phone, password_plain, role, is_active'
            )
            .eq('id', member.id)
            .eq('restaurant_id', targetRestId)
            .maybeSingle(),
          supabase
            .from('staff_attendance')
            .select('*')
            .eq('restaurant_id', targetRestId)
            .eq('staff_id', member.id)
            .gte('work_date', monthStartIso)
            .lte('work_date', monthEndIso)
            .order('work_date', { ascending: false }),
          supabase
            .from('staff_monthly_schedules')
            .select('*')
            .eq('restaurant_id', targetRestId)
            .eq('staff_id', member.id)
            .gte('work_date', scheduleRangeStart)
            .lte('work_date', scheduleRangeEnd)
            .order('work_date', { ascending: true }),
          supabase
            .from('staff_leaves_holidays')
            .select('*')
            .eq('restaurant_id', targetRestId)
            .eq('staff_id', member.id)
            .eq('approval_status', 'pending')
            .order('created_at', { ascending: false }),
        ]);

        if (staffRes.data) {
          if (typeof staffRes.data.password_plain === 'string') {
            setStoredPasswordPlain(staffRes.data.password_plain);
          }
          const verifiedRole: StaffRole = isStaffRole(staffRes.data.role)
            ? staffRes.data.role
            : member.role;
          const verifiedActive = staffRes.data.is_active !== false;
          const dbLang: LangCode =
            typeof staffRes.data.preferred_language === 'string'
              ? toDbStaffLanguage(staffRes.data.preferred_language)
              : restaurantDbLanguage ?? DEFAULT_LANGUAGE;

          const updatedMember: StaffSessionMember = {
            ...member,
            full_name: staffRes.data.full_name || member.full_name,
            phone: staffRes.data.phone ?? member.phone,
            role: verifiedRole,
            is_active: verifiedActive,
            preferred_language: dbLang,
          };
          setStaffMember(updatedMember);
          try {
            sessionStorage.setItem(sessionKey, JSON.stringify(updatedMember));
          } catch {
            // ignore
          }
          applyStaffLanguage(dbLang, updatedMember);
        }

        if (attRes.error) throw attRes.error;
        if (schedRes.error) throw schedRes.error;
        if (leavesRes.error) throw leavesRes.error;

        setAttendanceList((attRes.data ?? []) as StaffAttendance[]);
        setMonthlySchedules((schedRes.data ?? []) as MonthlyScheduleRow[]);
        setLeaveRequests(
          ((leavesRes.data ?? []) as StaffLeaveRequest[]).filter(
            (r) => r.approval_status === 'pending'
          )
        );
      } catch (err) {
        const msg = (err as { message?: string })?.message || '';
        notify(
          'error',
          msg.includes('Failed to fetch')
            ? 'Network error. Please try again.'
            : msg || 'Failed to load staff records.'
        );
      } finally {
        setLoadingPortal(false);
      }
    },
    [
      resolvedRestaurantId,
      restaurantDbLanguage,
      monthStartIso,
      monthEndIso,
      todayStr,
      sessionKey,
      applyStaffLanguage,
      notify,
    ]
  );

  const handleManualRefresh = useCallback(async () => {
    if (refreshingPortal) return;
    setRefreshingPortal(true);
    try {
      await loadRestaurantInfo();
      const currentMember = staffMemberRef.current;
      if (currentMember) {
        await loadMemberRecords(currentMember, currentMember.restaurant_id);
        if (currentMember.role === 'hostess' && reservationsModalOpen) {
          await loadReservations(selectedReservationDate);
        }
      }
      notify('success', 'Refreshed.');
    } catch {
      notify('error', 'Failed to refresh.');
    } finally {
      setRefreshingPortal(false);
    }
  }, [
    refreshingPortal,
    loadRestaurantInfo,
    loadMemberRecords,
    reservationsModalOpen,
    loadReservations,
    selectedReservationDate,
    notify,
  ]);

  const restoredSessionScopeRef = useRef<string>('');
  useEffect(() => {
    if (!storageScopeKey) return;
    if (restoredSessionScopeRef.current === storageScopeKey) return;
    restoredSessionScopeRef.current = storageScopeKey;

    try {
      const raw = sessionStorage.getItem(sessionKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as StaffSessionMember;
      if (
        parsed?.id &&
        parsed?.username &&
        parsed?.is_active !== false &&
        isStaffRole(parsed?.role) &&
        (!resolvedRestaurantId || parsed?.restaurant_id === resolvedRestaurantId)
      ) {
        const memberLang: LangCode = toDbStaffLanguage(parsed.preferred_language);
        const normalizedMember: StaffSessionMember = {
          ...parsed,
          preferred_language: memberLang,
        };
        setStaffMember(normalizedMember);
        applyStaffLanguage(memberLang, normalizedMember);
        if (parsed.restaurant_name) setRestaurantName(parsed.restaurant_name);
        const savedFace = localStorage.getItem(faceStorageKey(parsed.id));
        if (savedFace) setFacePhotoUrl(savedFace);
        void loadMemberRecords(normalizedMember, parsed.restaurant_id);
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
    applyStaffLanguage,
  ]);

  const activeStaffId = staffMember?.id ?? null;
  useEffect(() => {
    if (activeStaffId && !pageUnavailable) {
      void requestDevicePermissions();
    }
  }, [activeStaffId, pageUnavailable, requestDevicePermissions]);

  const handleLogout = useCallback(() => {
    punchLockRef.current = false;
    restoredSessionScopeRef.current = '';
    setActivePunchType(null);
    setActionBusy(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (profileStreamRef.current) {
      profileStreamRef.current.getTracks().forEach((t) => t.stop());
      profileStreamRef.current = null;
    }
    setFaceModalOpen(false);
    setProfileModalOpen(false);
    setReservationsModalOpen(false);
    setCalendarOpen(false);
    setShiftEndAlertVisible(false);
    setStaffMember(null);
    setAttendanceList([]);
    setMonthlySchedules([]);
    setLeaveRequests([]);
    setAllReservations([]);
    setStoredPasswordPlain('');
    setPasswordInput('');
    try {
      sessionStorage.removeItem(sessionKey);
    } catch {
      // ignore
    }
    const supabase = getSupabaseClient();
    void performFullSessionCleanupAndLogout(
      supabase,
      buildHomeRedirectUrl('logout', resolvedRestaurantId || routeParamId),
      { skipStaffRoutes: false }
    );
  }, [sessionKey, resolvedRestaurantId, routeParamId]);

  /* ============================================================
     STRICT POS / MANAGER / RESERVATIONS ROUTING & VISIBILITY
     ============================================================ */
  const showManagerPortalButton = staffMember?.role === 'manager';

  const showPosButton = useMemo(() => {
    if (!staffMember) return false;
    if (
      staffMember.role === 'bar' ||
      staffMember.role === 'hostess' ||
      staffMember.role === 'manager' ||
      staffMember.role === 'delivery_driver' ||
      staffMember.role === 'cleaner'
    ) {
      return false;
    }
    return isPosRole(staffMember.role);
  }, [staffMember]);

  const showReservationsButton = staffMember?.role === 'hostess';

  const canAccessPos = useMemo(() => {
    if (!staffMember || !showPosButton || pageUnavailable) return false;
    if (!UUID_REGEX.test(staffMember.id)) return false;
    if (!UUID_REGEX.test(staffMember.restaurant_id)) return false;
    if (staffMember.is_active === false) return false;
    if (
      resolvedRestaurantId &&
      staffMember.restaurant_id !== resolvedRestaurantId
    ) {
      return false;
    }
    return isPosRole(staffMember.role);
  }, [staffMember, showPosButton, pageUnavailable, resolvedRestaurantId]);

  const handleOpenManagerPortal = useCallback(async () => {
    if (
      !staffMember ||
      routingManager ||
      staffMember.role !== 'manager' ||
      pageUnavailable
    ) {
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase configuration is missing.');
      return;
    }

    setRoutingManager(true);
    try {
      const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
      const { data, error } = await supabase
        .from('restaurant_staff')
        .select('id, restaurant_id, role, is_active')
        .eq('id', staffMember.id)
        .eq('restaurant_id', targetRestId)
        .maybeSingle();

      if (error) throw error;

      if (!data || data.is_active === false) {
        notify('error', 'This staff account is inactive.');
        handleLogout();
        return;
      }

      if (data.role !== 'manager') {
        notify('error', 'You are not authorized to open the manager portal.');
        return;
      }

      const staffScopeSegment = routeParamId || String(data.restaurant_id);
      router.push(`/staff/${encodeURIComponent(staffScopeSegment)}/manager`);
    } catch {
      notify('error', 'Failed to verify manager access.');
    } finally {
      setRoutingManager(false);
    }
  }, [
    staffMember,
    routingManager,
    pageUnavailable,
    resolvedRestaurantId,
    routeParamId,
    router,
    notify,
    handleLogout,
  ]);

  const handleOpenPosPortal = useCallback(async () => {
    if (!staffMember || routingPos || pageUnavailable) return;

    if (!canAccessPos || !isPosRole(staffMember.role)) {
      notify('error', 'You are not authorized to access POS.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase configuration is missing.');
      return;
    }

    setRoutingPos(true);
    try {
      const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
      const { data, error } = await supabase
        .from('restaurant_staff')
        .select('id, restaurant_id, role, is_active')
        .eq('id', staffMember.id)
        .eq('restaurant_id', targetRestId)
        .maybeSingle();

      if (error) throw error;

      if (!data || data.is_active === false) {
        notify('error', 'This staff account is inactive.');
        handleLogout();
        return;
      }

      if (String(data.restaurant_id) !== String(targetRestId)) {
        notify('error', 'Restaurant mismatch.');
        return;
      }

      const dbRole = data.role as StaffRole;
      if (!isStaffRole(dbRole) || !isPosRole(dbRole)) {
        notify('error', 'You are not authorized to access POS.');
        return;
      }

      const segment = ROLE_POS_SEGMENTS[dbRole];
      const staffScopeSegment = routeParamId || String(data.restaurant_id);
      router.push(`/staff/${encodeURIComponent(staffScopeSegment)}/${segment}`);
    } catch {
      notify('error', 'Failed to verify POS access.');
    } finally {
      setRoutingPos(false);
    }
  }, [
    staffMember,
    routingPos,
    pageUnavailable,
    canAccessPos,
    resolvedRestaurantId,
    routeParamId,
    router,
    notify,
    handleLogout,
  ]);

  const scheduleByDate = useMemo(() => {
    const map = new Map<string, MonthlyScheduleRow>();
    for (const row of monthlySchedules) {
      map.set(row.work_date, row);
    }
    return map;
  }, [monthlySchedules]);

  const attendanceByDate = useMemo(() => {
    const map = new Map<string, StaffAttendance>();
    for (const row of attendanceList) {
      map.set(row.work_date, row);
    }
    return map;
  }, [attendanceList]);

  const todaySchedule = scheduleByDate.get(todayStr) || null;
  const todayAttendance = attendanceByDate.get(todayStr) || null;
  const isPunchBusy = actionBusy || activePunchType !== null;

  const todayIntervals = useMemo(
    () => parseAttendanceIntervals(todayAttendance),
    [todayAttendance]
  );

  const hasOpenShift = useMemo(
    () => todayIntervals.shifts.some((s) => s.end === null),
    [todayIntervals.shifts]
  );

  const hasCompletedShiftToday = useMemo(
    () => todayIntervals.shifts.some((s) => s.end !== null),
    [todayIntervals.shifts]
  );

  const hasOpenBreak = useMemo(
    () => todayIntervals.breaks.some((b) => b.end === null),
    [todayIntervals.breaks]
  );

  const isShiftEndedForStart = useMemo(
    () => isShiftWindowEndedForStart(todaySchedule, restaurantNowHhMm),
    [todaySchedule, restaurantNowHhMm]
  );

  const isWithinShiftWindow = useMemo(
    () =>
      isWithinShiftWindowForStart({
        schedule: todaySchedule,
        nowHhMm: restaurantNowHhMm,
        graceBeforeMinutes: EARLY_CHECKIN_GRACE_MINUTES,
      }),
    [todaySchedule, restaurantNowHhMm]
  );

  const canStartShiftNow = useMemo(() => {
    if (pageUnavailable || !isAtRestaurantSite || isPunchBusy || hasOpenShift) {
      return false;
    }
    if (isShiftEndedForStart) {
      return false;
    }
    return isWithinShiftWindow;
  }, [
    pageUnavailable,
    isAtRestaurantSite,
    isPunchBusy,
    hasOpenShift,
    isShiftEndedForStart,
    isWithinShiftWindow,
  ]);

  const todayBreakMinutes = useMemo(() => {
    if (todayIntervals.breaks.length === 0) return 0;
    return computeTotalRangeMinutes(
      todayIntervals.breaks,
      hasOpenBreak ? restaurantNowHhMm : null
    );
  }, [todayIntervals.breaks, hasOpenBreak, restaurantNowHhMm]);

  const todayWorkedMinutes = useMemo(() => {
    const checkInStart = todayAttendance?.check_in
      ? formatTimeHhMm(todayAttendance.check_in)
      : todayIntervals.shifts[0]?.start || null;
    if (!checkInStart) return null;

    const endRef = todayAttendance?.check_out
      ? formatTimeHhMm(todayAttendance.check_out)
      : hasOpenShift
      ? restaurantNowHhMm
      : null;

    return computeEffectiveWorkedMinutes({
      checkIn: checkInStart,
      endRef,
      scheduledStart: todaySchedule?.start_time,
      isDayOffOrLeave: todaySchedule?.is_day_off_or_leave,
      breakMinutes: todayBreakMinutes,
    });
  }, [
    todayAttendance?.check_in,
    todayAttendance?.check_out,
    todayIntervals.shifts,
    hasOpenShift,
    restaurantNowHhMm,
    todaySchedule?.start_time,
    todaySchedule?.is_day_off_or_leave,
    todayBreakMinutes,
  ]);

  const todayCurrentStatus = useMemo<CurrentStatusValue>(
    () =>
      resolveCurrentStatusValue({
        schedule: todaySchedule,
        attendance: todayAttendance,
        dateIso: todayStr,
        todayIso: todayStr,
      }),
    [todaySchedule, todayAttendance, todayStr]
  );

  const todayMetrics = useMemo(() => {
    const schedStartMin = todaySchedule?.is_day_off_or_leave
      ? null
      : parseHhMmToMinutes(todaySchedule?.start_time);
    const checkInMin = parseHhMmToMinutes(todayAttendance?.check_in);

    const lateMinutes =
      todayAttendance?.check_in && schedStartMin !== null && checkInMin !== null
        ? Math.max(0, checkInMin - schedStartMin)
        : Number(todayAttendance?.late_minutes ?? 0);

    const overtimeMinutes = computeOvertimeMinutesFromSchedule({
      schedule: todaySchedule,
      checkOut: todayAttendance?.check_out,
      fallbackDbOvertime: todayAttendance?.overtime_minutes,
    });

    const isAbsent = todayCurrentStatus === 'absent';

    return {
      lateMinutes,
      overtimeMinutes,
      isAbsent,
    };
  }, [todaySchedule, todayAttendance, todayCurrentStatus]);

  const todayScheduledEndTime = useMemo(() => {
    if (
      !todaySchedule ||
      todaySchedule.is_day_off_or_leave ||
      !todaySchedule.end_time
    ) {
      return null;
    }
    return formatTimeHhMm(todaySchedule.end_time);
  }, [todaySchedule]);

  /* ============================================================
     SMART SHIFT-END ALERT
     ============================================================ */
  const currentAlertKey = useMemo(() => {
    if (!staffMember || !todayScheduledEndTime) return '';
    return `${SHIFT_ALERT_DISMISSED_PREFIX}${staffMember.id}_${todayStr}_${todayScheduledEndTime}`;
  }, [staffMember, todayStr, todayScheduledEndTime]);

  useEffect(() => {
    if (!currentAlertKey) {
      setShiftAlertDismissedKey('');
      return;
    }
    try {
      const saved = sessionStorage.getItem(currentAlertKey);
      setShiftAlertDismissedKey(saved === '1' ? currentAlertKey : '');
    } catch {
      setShiftAlertDismissedKey('');
    }
  }, [currentAlertKey]);

  const handleStopShiftNotification = useCallback(() => {
    setShiftEndAlertVisible(false);
    if (currentAlertKey) {
      setShiftAlertDismissedKey(currentAlertKey);
      try {
        sessionStorage.setItem(currentAlertKey, '1');
      } catch {
        // ignore
      }
    }
  }, [currentAlertKey]);

  useEffect(() => {
    if (
      pageUnavailable ||
      !staffMember ||
      !todayScheduledEndTime ||
      !hasOpenShift
    ) {
      setShiftEndAlertVisible(false);
      return;
    }

    const nowMin = parseHhMmToMinutes(restaurantNowHhMm);
    const endMin = parseHhMmToMinutes(todayScheduledEndTime);
    if (nowMin === null || endMin === null) {
      setShiftEndAlertVisible(false);
      return;
    }

    const startMin = parseHhMmToMinutes(todaySchedule?.start_time);
    const isOvernight = startMin !== null && endMin <= startMin;

    const minutesRemaining = !isOvernight
      ? endMin - nowMin
      : nowMin <= endMin
      ? endMin - nowMin
      : endMin + 24 * 60 - nowMin;

    const isInReminderWindow = minutesRemaining <= SHIFT_END_LEAD_MINUTES;
    const isDismissed =
      Boolean(currentAlertKey) && shiftAlertDismissedKey === currentAlertKey;

    const shouldShow = isInReminderWindow && !isDismissed;
    setShiftEndAlertVisible(shouldShow);

    if (shouldShow) {
      const nowTs = Date.now();
      if (nowTs - lastShiftRingAtRef.current >= SHIFT_END_REMINDER_MS) {
        lastShiftRingAtRef.current = nowTs;
        playShiftEndRingtone();
      }
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        nowTs - lastBrowserNotifAtRef.current >= SHIFT_END_REMINDER_MS
      ) {
        lastBrowserNotifAtRef.current = nowTs;
        try {
          new Notification(`Shift ending at ${todayScheduledEndTime}`, {
            body: 'Please remember to complete your check-out.',
          });
        } catch {
          // ignore
        }
      }
    }
  }, [
    pageUnavailable,
    staffMember,
    todaySchedule?.start_time,
    todayScheduledEndTime,
    hasOpenShift,
    restaurantNowHhMm,
    currentAlertKey,
    shiftAlertDismissedKey,
  ]);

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

  const captureUnmirroredSquare = (
    video: HTMLVideoElement,
    size: number
  ): string => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const vw = video.videoWidth || size;
    const vh = video.videoHeight || size;
    const side = Math.min(vw, vh);
    const sx = (vw - side) / 2;
    const sy = (vh - side) / 2;
    ctx.drawImage(video, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.9);
  };

  const handleCaptureProfileFace = () => {
    const vid = profileVideoRef.current;
    if (!vid) return;
    setProfileFaceDraft(captureUnmirroredSquare(vid, 512));
    setProfileCamOpen(false);
  };

  const openProfileModal = async () => {
    if (!staffMember) return;
    const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
    setProfileName(staffMember.full_name || '');
    setProfilePhone(staffMember.phone || '');
    setProfileLang(toDbStaffLanguage(staffMember.preferred_language));
    setProfileCurrentPassword('');
    setProfilePassword('');
    setProfileRepeatPassword('');
    setShowCurrentPassword(false);
    setShowProfilePassword(false);
    setShowProfileRepeatPassword(false);
    setProfileFaceDraft(facePhotoUrl);
    setProfileCamOpen(false);
    setProfileModalOpen(true);

    const supabase = getSupabaseClient();
    if (supabase && targetRestId) {
      try {
        const { data } = await supabase
          .from('restaurant_staff')
          .select('full_name, phone, password_plain, preferred_language')
          .eq('id', staffMember.id)
          .eq('restaurant_id', targetRestId)
          .maybeSingle();

        if (data) {
          if (typeof data.full_name === 'string') setProfileName(data.full_name);
          setProfilePhone(typeof data.phone === 'string' ? data.phone : '');
          setProfileLang(toDbStaffLanguage(data.preferred_language));
          if (typeof data.password_plain === 'string') {
            setStoredPasswordPlain(data.password_plain);
          }
        }
      } catch {
        // ignore
      }
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!staffMember) return;
    const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
    const trimmedName = profileName.trim();
    if (!trimmedName) {
      notify('error', 'Full name is required.');
      return;
    }

    const wantsPasswordChange = Boolean(
      profilePassword.trim() || profileRepeatPassword.trim()
    );

    if (wantsPasswordChange) {
      if (!profileCurrentPassword.trim()) {
        notify('error', 'Current password is required.');
        return;
      }
      if (
        storedPasswordPlain &&
        profileCurrentPassword.trim() !== storedPasswordPlain
      ) {
        notify('error', 'Current password is incorrect.');
        return;
      }
      if (profilePassword !== profileRepeatPassword) {
        notify('error', 'Passwords do not match.');
        return;
      }
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingProfile(true);
    try {
      const nextLang: LangCode = toDbStaffLanguage(profileLang);
      const languageChanged = nextLang !== staffMember.preferred_language;

      const payload: {
        full_name: string;
        phone: string | null;
        preferred_language: LangCode;
        password_plain?: string;
      } = {
        full_name: trimmedName,
        phone: profilePhone.trim() || null,
        preferred_language: nextLang,
      };
      if (wantsPasswordChange && profilePassword.trim()) {
        payload.password_plain = profilePassword.trim();
      }

      const { error } = await supabase
        .from('restaurant_staff')
        .update(payload)
        .eq('id', staffMember.id)
        .eq('restaurant_id', targetRestId);
      if (error) throw error;

      if (wantsPasswordChange && profilePassword.trim()) {
        setStoredPasswordPlain(profilePassword.trim());
      }

      try {
        if (profileFaceDraft) {
          localStorage.setItem(faceStorageKey(staffMember.id), profileFaceDraft);
        } else {
          localStorage.removeItem(faceStorageKey(staffMember.id));
        }
      } catch {
        // ignore
      }
      setFacePhotoUrl(profileFaceDraft);

      const updatedMember: StaffSessionMember = {
        ...staffMember,
        full_name: trimmedName,
        phone: payload.phone,
        preferred_language: nextLang,
      };
      setStaffMember(updatedMember);
      await changeManagedLanguage(nextLang);
      applyStaffLanguage(nextLang, updatedMember, {
        forceReload: languageChanged,
      });

      stopProfileCamera();
      setProfileCamOpen(false);
      setProfileModalOpen(false);
      notify('success', 'Profile updated.');
    } catch {
      notify('error', 'Failed to update profile.');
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
      setCameraError(null);
      setFaceVerifyState({ status: 'idle', score: null });
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError('Camera is not supported on this device.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 1080 },
            height: { ideal: 1080 },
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
        if (!cancelled) setCameraError('Camera permission denied.');
      }
    })();
    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [faceModalOpen, stopCameraStream]);

  const compareFaceWithReference = useCallback(
    async (liveDataUrl: string): Promise<{ verified: boolean; score: number }> => {
      if (!facePhotoUrl) {
        return { verified: true, score: 100 };
      }
      const refImg = new Image();
      refImg.src = facePhotoUrl;
      const liveImg = new Image();
      liveImg.src = liveDataUrl;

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

      const score = cosineSimilarity(
        computeFaceVector(refImg),
        computeFaceVector(liveImg)
      );
      const pct = Math.max(0, Math.min(100, Math.round(score * 100)));
      return { verified: score >= FACE_MATCH_THRESHOLD, score: pct };
    },
    [facePhotoUrl]
  );

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (pageUnavailable) return;
    const supabase = getSupabaseClient();
    if (!supabase || !storageScopeKey) {
      notify('error', 'Supabase configuration is missing.');
      return;
    }

    const cleanUser = usernameInput.trim();
    const cleanPass = passwordInput.trim();
    if (!cleanUser || !cleanPass) return;

    setSubmittingLogin(true);
    try {
      let targetRestaurantId = UUID_REGEX.test(resolvedRestaurantId)
        ? resolvedRestaurantId
        : '';
      let resolvedStoreTitle = restaurantName;

      if (!targetRestaurantId && routeParamId) {
        const { data: restBySlug } = await supabase
          .from('restaurants')
          .select(
            'id, name, timezone, preferred_language, grace_period_started_at'
          )
          .eq('slug', routeParamId)
          .maybeSingle();
        if (restBySlug?.id) {
          const tz = normalizeTimezone(restBySlug.timezone as string | null);
          if (
            isDateOnOrAfterGraceStart(
              restBySlug.grace_period_started_at as string | null,
              tz
            )
          ) {
            setPageUnavailable(true);
            return;
          }
          targetRestaurantId = String(restBySlug.id);
          setResolvedRestaurantId(targetRestaurantId);
          if (typeof restBySlug.name === 'string') {
            resolvedStoreTitle = restBySlug.name.trim();
          }
          if (typeof restBySlug.preferred_language === 'string') {
            setRestaurantDbLanguage(
              normalizeAppLanguage(restBySlug.preferred_language)
            );
          }
          setRestaurantTimezone(tz);
        }
      }

      if (!targetRestaurantId) {
        notify('error', 'Could not resolve restaurant.');
        return;
      }

      const { data: directRow, error: directErr } = await supabase
        .from('restaurant_staff')
        .select(
          'id, restaurant_id, full_name, role, phone, username, is_active, preferred_language, password_plain'
        )
        .eq('restaurant_id', targetRestaurantId)
        .ilike('username', cleanUser)
        .eq('password_plain', cleanPass)
        .maybeSingle();

      if (directErr) throw directErr;
      if (!directRow || !directRow.id) {
        notify('error', 'Invalid username or password.');
        return;
      }
      if (directRow.is_active === false) {
        notify('error', 'This staff account is inactive.');
        return;
      }

      const memberRole: StaffRole = isStaffRole(directRow.role)
        ? directRow.role
        : 'waiter';
      const memberLang: LangCode =
        typeof directRow.preferred_language === 'string'
          ? toDbStaffLanguage(directRow.preferred_language)
          : restaurantDbLanguage ?? DEFAULT_LANGUAGE;

      if (typeof directRow.password_plain === 'string') {
        setStoredPasswordPlain(directRow.password_plain);
      }

      const member: StaffSessionMember = {
        id: String(directRow.id),
        restaurant_id: String(directRow.restaurant_id),
        full_name: String(directRow.full_name),
        role: memberRole,
        phone: directRow.phone ?? null,
        username: String(directRow.username),
        is_active: true,
        preferred_language: memberLang,
        restaurant_name: resolvedStoreTitle || null,
      };

      setStaffMember(member);
      applyStaffLanguage(memberLang, member);

      try {
        sessionStorage.setItem(sessionKey, JSON.stringify(member));
        const savedFace = localStorage.getItem(faceStorageKey(member.id));
        if (savedFace) setFacePhotoUrl(savedFace);
      } catch {
        // ignore
      }

      await loadMemberRecords(member, targetRestaurantId);
      void requestDevicePermissions();
    } catch (err) {
      const msg = (err as { message?: string })?.message || '';
      notify(
        'error',
        msg.includes('Failed to fetch')
          ? 'Network error. Please try again.'
          : 'Sign in failed.'
      );
    } finally {
      setSubmittingLogin(false);
    }
  };

  const buildUpdatedNotes = (
    existingNotes: string | null | undefined,
    gpsLabel: string,
    shifts: TimeRange[],
    breaks: TimeRange[],
    durationLabel?: string | null
  ) => {
    const cleaned = (existingNotes || '')
      .replace(/Shifts:[^\s|]+/g, '')
      .replace(/Breaks:[^\s|]+/g, '')
      .replace(/BreakIn:\d{2}:\d{2}/g, '')
      .replace(/BreakOut:\d{2}:\d{2}/g, '')
      .replace(/GPS [^|]+/g, '')
      .replace(/Worked:[^|]+/g, '')
      .replace(/\|\s*\|/g, '|')
      .trim()
      .replace(/^\||\|$/g, '')
      .trim();

    const parts = [gpsLabel];
    if (shifts.length > 0) parts.push(`Shifts:${serializeRangeList(shifts)}`);
    if (breaks.length > 0) parts.push(`Breaks:${serializeRangeList(breaks)}`);
    if (durationLabel) parts.push(`Worked:${durationLabel}`);
    if (cleaned) parts.push(cleaned);
    return parts.join(' | ');
  };

  const executePunchInDatabase = async (
    actionType: PunchActionType,
    verifiedFace: boolean
  ) => {
    if (!staffMember || punchLockRef.current || pageUnavailable) return;
    const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
    const supabase = getSupabaseClient();
    if (!supabase || !targetRestId) return;

    punchLockRef.current = true;
    setActivePunchType(actionType);
    setActionBusy(true);

    try {
      const { data: restRow } = await supabase
        .from('restaurants')
        .select(
          'latitude, longitude, google_maps_url, checkin_checkout_range_meters, timezone, grace_period_started_at'
        )
        .eq('id', targetRestId)
        .maybeSingle();

      const tz = normalizeTimezone(
        typeof restRow?.timezone === 'string'
          ? restRow.timezone
          : restaurantTimezone
      );
      setRestaurantTimezone(tz);

      if (
        isDateOnOrAfterGraceStart(
          restRow?.grace_period_started_at as string | null,
          tz
        )
      ) {
        setPageUnavailable(true);
        return;
      }

      const serverClock = getRestaurantDateAndTime(tz);
      const activeWorkDate = serverClock.dateIso;
      const nowTime = serverClock.timeHhMm;
      setRestaurantClock(serverClock);

      const freshRange =
        typeof restRow?.checkin_checkout_range_meters === 'number' &&
        restRow.checkin_checkout_range_meters > 0
          ? restRow.checkin_checkout_range_meters
          : allowedRangeMeters;
      setAllowedRangeMeters(freshRange);

      const activeCoords =
        (await resolveRestaurantCoordinates(
          restRow?.latitude,
          restRow?.longitude,
          typeof restRow?.google_maps_url === 'string'
            ? restRow.google_maps_url
            : googleMapsUrl
        )) || restaurantCoords;

      if (!activeCoords) {
        notify('error', 'Restaurant coordinates are not configured.');
        return;
      }

      const freshGps = await getBestGpsPosition();
      setUserCoords(freshGps);
      setGpsStatus('ready');

      const liveDistance = Math.round(
        haversineDistanceMeters(freshGps, activeCoords)
      );
      if (liveDistance > freshRange) {
        notify(
          'error',
          `You are outside the allowed range (${liveDistance}m / ${freshRange}m).`
        );
        return;
      }

      const { data: schedDbRow } = await supabase
        .from('staff_monthly_schedules')
        .select('*')
        .eq('restaurant_id', targetRestId)
        .eq('staff_id', staffMember.id)
        .eq('work_date', activeWorkDate)
        .maybeSingle();

      const schedRow =
        (schedDbRow as MonthlyScheduleRow | null) ||
        scheduleByDate.get(activeWorkDate) ||
        null;

      if (actionType === 'check_in') {
        if (isShiftWindowEndedForStart(schedRow, nowTime)) {
          notify(
            'error',
            schedRow?.end_time
              ? `Shift window ended at ${formatTimeHhMm(schedRow.end_time)}.`
              : 'Shift is not available for check-in.'
          );
          return;
        }
        if (
          !isWithinShiftWindowForStart({
            schedule: schedRow,
            nowHhMm: nowTime,
            graceBeforeMinutes: EARLY_CHECKIN_GRACE_MINUTES,
          })
        ) {
          notify('error', 'Outside scheduled shift window.');
          return;
        }
      }

      const { data: latestRow } = await supabase
        .from('staff_attendance')
        .select('*')
        .eq('restaurant_id', targetRestId)
        .eq('staff_id', staffMember.id)
        .eq('work_date', activeWorkDate)
        .maybeSingle();

      const currentAtt = (latestRow as StaffAttendance | null) ?? null;
      const intervals = parseAttendanceIntervals(currentAtt);
      const shifts = [...intervals.shifts];
      const breaks = [...intervals.breaks];

      const schedStartMin = schedRow?.is_day_off_or_leave
        ? null
        : parseHhMmToMinutes(schedRow?.start_time);

      let nextCheckIn = currentAtt?.check_in || shifts[0]?.start || nowTime;
      let nextCheckOut: string | null = currentAtt?.check_out || null;
      let workedDurationStr: string | null = null;
      let overtimeMinutes = computeOvertimeMinutesFromSchedule({
        schedule: schedRow,
        checkOut: currentAtt?.check_out,
        fallbackDbOvertime: currentAtt?.overtime_minutes,
      });

      if (actionType === 'check_in') {
        const hasOpen = shifts.some((s) => s.end === null);
        if (!hasOpen) {
          shifts.push({ start: nowTime, end: null });
        }
        nextCheckIn = shifts[0]?.start || nowTime;
        nextCheckOut = null;
        overtimeMinutes = 0;
      } else if (actionType === 'check_out') {
        const openIdx = shifts.findIndex((s) => s.end === null);
        if (openIdx >= 0) {
          shifts[openIdx] = { ...shifts[openIdx], end: nowTime };
        } else if (shifts.length > 0) {
          shifts[shifts.length - 1] = {
            ...shifts[shifts.length - 1],
            end: nowTime,
          };
        }
        nextCheckOut = nowTime;
        setShiftEndAlertVisible(false);

        const brk = computeTotalRangeMinutes(breaks, null);
        const effWorked = computeEffectiveWorkedMinutes({
          checkIn: nextCheckIn,
          endRef: nowTime,
          scheduledStart: schedRow?.start_time,
          isDayOffOrLeave: schedRow?.is_day_off_or_leave,
          breakMinutes: brk,
        });
        workedDurationStr = formatDurationHoursMinutes(effWorked);

        overtimeMinutes = computeOvertimeMinutesFromSchedule({
          schedule: schedRow,
          checkOut: nowTime,
          fallbackDbOvertime: 0,
        });
      } else {
        const openBreakIdx = breaks.findIndex((b) => b.end === null);
        if (openBreakIdx >= 0) {
          breaks[openBreakIdx] = { ...breaks[openBreakIdx], end: nowTime };
        } else {
          breaks.push({ start: nowTime, end: null });
        }
      }

      const firstInMin = parseHhMmToMinutes(nextCheckIn);
      const lateMinutes =
        schedStartMin !== null && firstInMin !== null
          ? Math.max(0, firstInMin - schedStartMin)
          : 0;

      const gpsLabel = `GPS ${liveDistance}m/${freshRange}m${
        verifiedFace ? ' | FaceVerified' : ''
      }`;
      const nextNotes = buildUpdatedNotes(
        currentAtt?.notes,
        gpsLabel,
        shifts,
        breaks,
        workedDurationStr
      );

      const finalStatus: AttendanceStatus =
        overtimeMinutes > 0
          ? 'overtime'
          : lateMinutes > 0
          ? 'late'
          : 'present';

      const { error } = await supabase.from('staff_attendance').upsert(
        {
          restaurant_id: targetRestId,
          staff_id: staffMember.id,
          work_date: activeWorkDate,
          status: finalStatus,
          check_in: nextCheckIn,
          check_out: nextCheckOut,
          late_minutes: lateMinutes,
          overtime_minutes: overtimeMinutes,
          notes: nextNotes,
        },
        { onConflict: 'restaurant_id,staff_id,work_date' }
      );
      if (error) throw error;

      if (actionType === 'check_in') {
        notify(
          'success',
          lateMinutes > 0
            ? `Shift started: ${nowTime} (Late +${lateMinutes}m)`
            : `Shift started: ${nowTime}`
        );
      } else if (actionType === 'check_out') {
        notify(
          'success',
          overtimeMinutes > 0
            ? `Checked out: ${nowTime} (Overtime +${overtimeMinutes}m)`
            : `Checked out: ${nowTime}`
        );
      } else {
        const openedBreak = breaks.some((b) => b.end === null);
        notify('success', openedBreak ? 'Break started' : 'Break ended');
      }

      await loadMemberRecords(staffMember, targetRestId);
    } catch {
      notify('error', 'Failed to save attendance.');
    } finally {
      punchLockRef.current = false;
      setActivePunchType(null);
      setActionBusy(false);
    }
  };

  const handleAttendancePunch = async (actionType: PunchActionType) => {
    if (punchLockRef.current || isPunchBusy || pageUnavailable) return;
    if (actionType === 'check_in' && (!canStartShiftNow || hasOpenShift)) return;
    if (actionType === 'check_out' && !hasOpenShift) return;
    if (actionType === 'break_toggle' && !hasOpenShift && !hasOpenBreak) return;

    if (actionType === 'check_in' || actionType === 'check_out') {
      setPendingFaceAction(actionType);
      setFaceVerifyState({ status: 'idle', score: null });
      setFaceModalOpen(true);
      return;
    }
    await executePunchInDatabase(actionType, false);
  };

  const handleVerifyAndConfirmFace = async () => {
    if (
      punchLockRef.current ||
      isPunchBusy ||
      !pendingFaceAction ||
      !staffMember
    ) {
      return;
    }

    if (pendingFaceAction === 'check_in' && !canStartShiftNow) {
      setFaceModalOpen(false);
      setPendingFaceAction(null);
      notify('error', 'Shift start is not available now.');
      return;
    }

    const video = videoRef.current;
    if (!video || video.readyState < 2) {
      setCameraError('Camera is not ready yet.');
      setFaceVerifyState({ status: 'failed', score: null });
      return;
    }

    setFaceVerifyState({ status: 'verifying', score: null });
    const liveSnap = captureUnmirroredSquare(video, 512);
    if (!liveSnap) {
      setFaceVerifyState({ status: 'failed', score: null });
      return;
    }

    if (!facePhotoUrl) {
      setFacePhotoUrl(liveSnap);
      try {
        localStorage.setItem(faceStorageKey(staffMember.id), liveSnap);
      } catch {
        // ignore
      }
      setFaceVerifyState({ status: 'enrolled', score: 100 });
      const nextAction = pendingFaceAction;
      setFaceModalOpen(false);
      setPendingFaceAction(null);
      await executePunchInDatabase(nextAction, true);
      return;
    }

    const result = await compareFaceWithReference(liveSnap);
    if (!result.verified) {
      setFaceVerifyState({ status: 'failed', score: result.score });
      notify('error', `Face not confirmed (${result.score}%)`);
      return;
    }

    setFaceVerifyState({ status: 'confirmed', score: result.score });
    const nextAction = pendingFaceAction;
    setFaceModalOpen(false);
    setPendingFaceAction(null);
    await executePunchInDatabase(nextAction, true);
  };

  const handleSubmitLeaveRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!staffMember || pageUnavailable) return;
    const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
    if (!dateFrom || !dateTo || dateTo < dateFrom) {
      notify('error', 'Please select a valid date range.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSubmittingLeave(true);
    try {
      const { error } = await supabase.from('staff_leaves_holidays').insert({
        restaurant_id: targetRestId,
        staff_id: staffMember.id,
        leave_type: leaveType,
        date_from: dateFrom,
        date_to: dateTo,
        reason: leaveReason.trim() || null,
        approval_status: 'pending',
      });
      if (error) throw error;

      setLeaveReason('');
      notify('success', 'Request submitted.');
      await loadMemberRecords(staffMember, targetRestId);
    } catch {
      notify('error', 'Failed to submit request.');
    } finally {
      setSubmittingLeave(false);
    }
  };

  const displayedWeek = useMemo(() => {
    const baseMonday = getMondayOfDate(todayStr);
    const startMonday = new Date(baseMonday);
    startMonday.setDate(baseMonday.getDate() + weekOffset * 7);

    const cards = Array.from({ length: 7 }, (_, idx) => {
      const dt = new Date(startMonday);
      dt.setDate(startMonday.getDate() + idx);
      const iso = toIsoDate(dt);
      const meta = WEEK_DAYS_MON_TO_SUN[idx];
      const row = scheduleByDate.get(iso) || null;
      return { iso, meta, row };
    });

    return {
      label: `${cards[0]?.iso} -> ${cards[6]?.iso}`,
      cards,
    };
  }, [todayStr, weekOffset, scheduleByDate]);

  const pendingLeaves = useMemo(
    () => leaveRequests.filter((lv) => lv.approval_status === 'pending'),
    [leaveRequests]
  );

  const monthlyAttendanceRows = useMemo(() => {
    const daysUpToToday = monthDays
      .filter((d) => d.iso <= todayStr)
      .slice()
      .reverse();

    return daysUpToToday.map(({ iso }) => {
      const att = attendanceByDate.get(iso) || null;
      const sched = scheduleByDate.get(iso) || null;
      const isToday = iso === todayStr;

      const intervals = parseAttendanceIntervals(att);
      const hasOpenBreakRow = intervals.breaks.some((b) => b.end === null);
      const breakMins =
        intervals.breaks.length > 0
          ? computeTotalRangeMinutes(
              intervals.breaks,
              hasOpenBreakRow && isToday ? restaurantNowHhMm : null
            )
          : 0;

      const checkInStart = att?.check_in ? formatTimeHhMm(att.check_in) : null;
      const endRef = att?.check_out
        ? formatTimeHhMm(att.check_out)
        : isToday && intervals.shifts.some((s) => s.end === null)
        ? restaurantNowHhMm
        : null;

      const workedMins = computeEffectiveWorkedMinutes({
        checkIn: checkInStart,
        endRef,
        scheduledStart: sched?.start_time,
        isDayOffOrLeave: sched?.is_day_off_or_leave,
        breakMinutes: breakMins,
      });

      const overtimeDiff = computeOvertimeMinutesFromSchedule({
        schedule: sched,
        checkOut: att?.check_out,
        fallbackDbOvertime: att?.overtime_minutes,
      });

      const lateDiff = Number(att?.late_minutes ?? 0);

      let punctLabel: string;
      let punctCls: string;

      if (sched?.day_note_type === 'vacation') {
        punctLabel = 'Vacation';
        punctCls = 'bg-indigo-500/15 text-indigo-400';
      } else if (
        sched?.is_day_off_or_leave ||
        sched?.day_note_type === 'holiday' ||
        sched?.day_note_type === 'day_off' ||
        att?.status === 'off'
      ) {
        punctLabel = 'Day Off';
        punctCls = 'bg-slate-500/15 text-[rgb(var(--muted))]';
      } else if (overtimeDiff > 0) {
        punctLabel = `Overtime +${formatDurationHoursMinutes(overtimeDiff)}`;
        punctCls = 'bg-emerald-500/15 text-emerald-400';
      } else if (lateDiff > 0 || att?.status === 'late') {
        punctLabel = `Late +${formatDurationHoursMinutes(lateDiff)}`;
        punctCls = 'bg-amber-500/15 text-amber-400';
      } else if (
        att?.check_in ||
        att?.status === 'present' ||
        att?.status === 'overtime'
      ) {
        punctLabel = 'Present';
        punctCls = 'bg-emerald-500/15 text-emerald-400';
      } else {
        punctLabel = 'Absent';
        punctCls = 'bg-rose-500/15 text-rose-400';
      }

      const schedLabel = sched?.is_day_off_or_leave
        ? 'Day Off'
        : sched?.start_time && sched?.end_time
        ? `${formatTimeHhMm(sched.start_time)} - ${formatTimeHhMm(sched.end_time)}`
        : 'Not set';

      return {
        iso,
        isToday,
        schedLabel,
        checkInLabel: checkInStart || '—',
        checkOutLabel: att?.check_out ? formatTimeHhMm(att.check_out) : '—',
        breakMins,
        workedMins,
        punctLabel,
        punctCls,
      };
    });
  }, [monthDays, todayStr, attendanceByDate, scheduleByDate, restaurantNowHhMm]);

  const displayStoreName =
    restaurantName ||
    staffMember?.restaurant_name ||
    resolvedRestaurantId ||
    routeParamId;

  return (
    <div
      dir={dir}
      className="bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip"
    >
      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:244 245 248; --fg:10 12 20; --muted:92 100 112; --line:0 0 0; }
        .dark { --bg:5 6 10; --panel:11 13 20; --panel-2:15 17 25; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
        @keyframes faceScanSweep {
          0% { transform: translateY(-100%); opacity: 0.15; }
          50% { opacity: 0.9; }
          100% { transform: translateY(340%); opacity: 0.15; }
        }
        .face-scan-line {
          animation: faceScanSweep 2.4s ease-in-out infinite;
        }
      `}</style>

      {/* TOP BAR */}
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-2.5 sm:px-6 lg:px-8 min-h-14 sm:min-h-16 py-2 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
            {restaurantLogoUrl ? (
              <img
                src={restaurantLogoUrl}
                alt={displayStoreName}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
              />
            ) : (
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shrink-0">
                <ChefHat className="w-4 h-4 text-white" aria-hidden />
              </div>
            )}
            <div className="min-w-0 leading-tight">
              <h1 className="text-xs sm:text-base font-black truncate">
                {displayStoreName}
              </h1>
              <p className="text-[10px] sm:text-[11px] text-[rgb(var(--muted))] font-semibold truncate">
                Staff Portal
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0 overflow-x-auto max-w-[62vw] sm:max-w-none">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme mode"
              suppressHydrationWarning
              className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] hover:border-indigo-500/40 transition cursor-pointer shrink-0"
            >
              {mounted && theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden />
              ) : (
                <Moon className="w-4 h-4 text-indigo-500" aria-hidden />
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleManualRefresh()}
              disabled={refreshingPortal || checkingAvailability}
              aria-label="Refresh portal data"
              title="Refresh"
              className="inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-indigo-400 hover:border-indigo-500/40 transition cursor-pointer shrink-0 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-4 h-4 ${refreshingPortal ? 'animate-spin text-indigo-400' : ''}`}
                aria-hidden
              />
            </button>

            {staffMember && !pageUnavailable && (
              <>
                {showManagerPortalButton && (
                  <button
                    type="button"
                    onClick={() => void handleOpenManagerPortal()}
                    disabled={routingManager}
                    className="inline-flex items-center gap-1.5 bg-gradient-to-r from-violet-600/15 to-fuchsia-600/15 border border-violet-500/35 hover:border-violet-400 text-violet-300 hover:text-violet-200 px-2 sm:px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    {routingManager ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                    ) : (
                      <LayoutDashboard className="w-4 h-4" aria-hidden />
                    )}
                    <span className="hidden md:inline">Manager Portal</span>
                  </button>
                )}

                {showPosButton && (
                  <button
                    type="button"
                    onClick={handleOpenPosPortal}
                    disabled={!canAccessPos || routingPos}
                    className="inline-flex items-center gap-1.5 bg-gradient-to-r from-indigo-600/15 to-violet-600/15 border border-indigo-500/35 hover:border-indigo-400 text-indigo-400 hover:text-indigo-300 px-2 sm:px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    {routingPos ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                    ) : (
                      <MonitorSmartphone className="w-4 h-4" aria-hidden />
                    )}
                    <span className="hidden md:inline notranslate" translate="no">
                      POS
                    </span>
                  </button>
                )}

                {showReservationsButton && (
                  <button
                    type="button"
                    onClick={() => void openReservationsModal()}
                    className="inline-flex items-center gap-1.5 bg-gradient-to-r from-emerald-600/15 to-teal-600/15 border border-emerald-500/35 hover:border-emerald-400 text-emerald-400 hover:text-emerald-300 px-2 sm:px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <CalendarCheck className="w-4 h-4" aria-hidden />
                    <span className="hidden md:inline">Reservations</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={openProfileModal}
                  className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-2 sm:px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <UserCog className="w-4 h-4 text-indigo-500" aria-hidden />
                  <span className="hidden md:inline">Profile</span>
                </button>
              </>
            )}

            {staffMember && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 border border-rose-500/25 px-2 sm:px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0 whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden />
                <span className="hidden md:inline">Sign Out</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">
        {checkingAvailability ? (
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-10 flex items-center justify-center gap-3 text-sm font-bold text-[rgb(var(--muted))]">
            <Loader2
              className="w-5 h-5 animate-spin text-indigo-500"
              aria-hidden
            />
            <span>Loading...</span>
          </div>
        ) : pageUnavailable ? (
          <div className="max-w-md mx-auto mt-8 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl p-7 text-center space-y-4 shadow-xl">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 mx-auto flex items-center justify-center">
              <AlertCircle className="w-6 h-6 text-amber-400" aria-hidden />
            </div>
            <h2 className="text-base sm:text-lg font-black">
              This page is currently unavailable. Please try again later.
            </h2>
            {staffMember && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 border border-rose-500/25 text-xs font-bold transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        ) : (
          <>
            {staffMember && shiftEndAlertVisible && (
              <div
                role="alert"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl px-4 py-3.5 bg-amber-500/20 border border-amber-400/60 ring-2 ring-amber-400/30 text-amber-300"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  <BellOff className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
                  <div className="text-xs font-bold min-w-0">
                    <div className="font-black text-amber-200">
                      Shift ending at{' '}
                      <span className="notranslate" translate="no">
                        {todayScheduledEndTime}
                      </span>
                    </div>
                    <div className="text-[11px] opacity-95">
                      Please remember to complete your check-out.
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleStopShiftNotification}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black shrink-0 cursor-pointer self-start sm:self-auto"
                >
                  <BellOff className="w-3.5 h-3.5" aria-hidden />
                  <span>Stop Alert</span>
                </button>
              </div>
            )}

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
                <span className="break-words min-w-0">{feedback.text}</span>
              </div>
            )}

            {!staffMember ? (
              <div className="max-w-md mx-auto mt-3 sm:mt-8 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-8 shadow-2xl space-y-5">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-500 text-[11px] font-black">
                    <KeyRound className="w-3.5 h-3.5" aria-hidden />
                    <span>Staff Sign In</span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-black">Welcome</h2>
                  <p className="text-xs text-[rgb(var(--muted))]">
                    Sign in with your staff credentials to access your portal.
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-[rgb(var(--panel-2)/0.55)] border border-[rgb(var(--line)/0.08)] flex items-center gap-3 min-w-0">
                  {restaurantLogoUrl ? (
                    <img
                      src={restaurantLogoUrl}
                      alt={displayStoreName}
                      className="w-10 h-10 rounded-xl object-cover shrink-0"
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
                      Restaurant
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={displayStoreName || '—'}
                      className={readOnlyCls}
                    />
                  </div>
                </div>

                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                      Username
                    </label>
                    <input
                      required
                      autoComplete="username"
                      value={usernameInput}
                      onChange={(e) => setUsernameInput(e.target.value)}
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                      Password
                    </label>
                    <div className="relative">
                      <input
                        required
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="current-password"
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        className={`${inputCls} pe-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((p) => !p)}
                        aria-label="Toggle password visibility"
                        className="absolute end-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] cursor-pointer"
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
                    className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {submittingLogin && (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                    )}
                    <span>Sign In</span>
                  </button>
                </form>
              </div>
            ) : loadingPortal ? (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-10 flex items-center justify-center gap-3 text-sm font-bold text-[rgb(var(--muted))]">
                <Loader2
                  className="w-5 h-5 animate-spin text-indigo-500"
                  aria-hidden
                />
                <span>Loading records...</span>
              </div>
            ) : (
              <div className="space-y-4 sm:space-y-5">
                {/* MEMBER & TODAY SUMMARY */}
                <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-500 text-[11px] font-black">
                          {formatRoleLabel(staffMember.role)}
                        </span>
                        <span className="inline-flex items-center gap-1 text-xs font-bold text-[rgb(var(--muted))] min-w-0">
                          <Store className="w-3.5 h-3.5 shrink-0" aria-hidden />
                          <span className="truncate">{displayStoreName}</span>
                        </span>
                      </div>
                      <h2 className="text-lg sm:text-xl font-black truncate">
                        {staffMember.full_name}
                      </h2>
                    </div>

                    {facePhotoUrl && (
                      <div className="inline-flex items-center gap-3 px-3.5 py-2 rounded-2xl bg-[rgb(var(--panel-2))] border border-emerald-500/30 shrink-0 self-start sm:self-auto">
                        <img
                          src={facePhotoUrl}
                          alt={staffMember.full_name}
                          className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl object-cover border-2 border-emerald-500/60 shadow-md shrink-0"
                        />
                        <span className="text-xs font-black text-emerald-400 whitespace-nowrap">
                          Face ID Saved
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3.5 min-w-0">
                      <div className="text-[11px] font-bold text-[rgb(var(--muted))]">
                        Current Status
                      </div>
                      <div className="mt-1">
                        <span
                          className={`inline-flex px-2.5 py-1 rounded-lg text-xs font-black ${
                            todayCurrentStatus === 'present'
                              ? 'bg-emerald-500/15 text-emerald-400'
                              : todayCurrentStatus === 'vacation'
                              ? 'bg-indigo-500/15 text-indigo-400'
                              : 'bg-rose-500/15 text-rose-400'
                          }`}
                        >
                          {formatCurrentStatusLabel(todayCurrentStatus)}
                        </span>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3.5 min-w-0">
                      <div className="text-[11px] font-bold text-[rgb(var(--muted))]">
                        Worked Duration
                      </div>
                      <div
                        className="text-sm font-mono font-black text-indigo-400 tabular-nums mt-1 notranslate"
                        translate="no"
                      >
                        {formatDurationHoursMinutes(todayWorkedMinutes)}
                      </div>
                    </div>

                    <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3.5 min-w-0">
                      <div className="text-[11px] font-bold text-[rgb(var(--muted))]">
                        Break
                      </div>
                      <div
                        className="text-sm font-mono font-black text-amber-400 tabular-nums mt-1 notranslate"
                        translate="no"
                      >
                        {formatDurationHoursMinutes(todayBreakMinutes)}
                      </div>
                    </div>
                  </div>
                </section>

                {/* GPS & PUNCH BUTTONS */}
                <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-5 space-y-3.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="space-y-0.5 min-w-0">
                      <h3 className="text-sm font-black flex items-center gap-2">
                        <MapPin className="w-4 h-4 text-indigo-500 shrink-0" aria-hidden />
                        <span>Location Verification</span>
                      </h3>
                      <p className="text-xs text-[rgb(var(--muted))] break-words">
                        {restaurantCoords && distanceMeters !== null ? (
                          <span
                            className={`notranslate ${
                              isAtRestaurantSite
                                ? 'text-emerald-500 font-bold'
                                : 'text-rose-500 font-bold'
                            }`}
                            translate="no"
                          >
                            {distanceMeters}m / {allowedRangeMeters}m
                            {typeof userCoords?.accuracy === 'number'
                              ? ` (±${userCoords.accuracy}m)`
                              : ''}
                          </span>
                        ) : resolvingCoords ? (
                          'Resolving restaurant coordinates...'
                        ) : (
                          gpsMessage || 'Waiting for GPS location...'
                        )}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={requestDevicePermissions}
                      disabled={gpsStatus === 'locating' || isPunchBusy}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-bold cursor-pointer shrink-0 disabled:opacity-60 w-full sm:w-auto"
                    >
                      {gpsStatus === 'locating' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                      ) : (
                        <Navigation
                          className="w-3.5 h-3.5 text-indigo-500"
                          aria-hidden
                        />
                      )}
                      <span>Refresh GPS</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                    <button
                      type="button"
                      disabled={!canStartShiftNow}
                      onClick={() => handleAttendancePunch('check_in')}
                      className="py-3 px-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-w-0"
                    >
                      {activePunchType === 'check_in' ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                      ) : (
                        <ScanFace className="w-4 h-4 shrink-0" aria-hidden />
                      )}
                      <span className="truncate">
                        {hasOpenShift
                          ? `Shift Started (${formatDurationHoursMinutes(
                              todayWorkedMinutes
                            )})`
                          : isShiftEndedForStart
                          ? `Shift Ended (${formatTimeHhMm(
                              todaySchedule?.end_time
                            )})`
                          : 'Start Shift'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={
                        !isAtRestaurantSite ||
                        isPunchBusy ||
                        (!hasOpenShift && !hasOpenBreak)
                      }
                      onClick={() => handleAttendancePunch('break_toggle')}
                      className="py-3 px-3.5 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-w-0"
                    >
                      {activePunchType === 'break_toggle' ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                      ) : (
                        <Coffee className="w-4 h-4 shrink-0" aria-hidden />
                      )}
                      <span className="truncate">
                        {hasOpenBreak
                          ? `End Break (${formatDurationHoursMinutes(
                              todayBreakMinutes
                            )})`
                          : todayBreakMinutes > 0
                          ? `Start Break (${formatDurationHoursMinutes(
                              todayBreakMinutes
                            )})`
                          : 'Start Break'}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={!isAtRestaurantSite || isPunchBusy || !hasOpenShift}
                      onClick={() => handleAttendancePunch('check_out')}
                      className="py-3 px-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed min-w-0"
                    >
                      {activePunchType === 'check_out' ? (
                        <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                      ) : (
                        <ScanFace className="w-4 h-4 shrink-0" aria-hidden />
                      )}
                      <span className="truncate">
                        {hasOpenShift
                          ? 'Check Out'
                          : hasCompletedShiftToday
                          ? `Checked Out (${formatDurationHoursMinutes(
                              todayWorkedMinutes
                            )})`
                          : 'Check Out'}
                      </span>
                    </button>
                  </div>
                </section>

                {/* STATS */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
                  <button
                    type="button"
                    onClick={() => setActiveTab('vacation')}
                    className="text-start bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 rounded-2xl p-4 transition cursor-pointer flex flex-col justify-between gap-2 min-w-0"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[rgb(var(--muted))]">
                        Pending Leave Requests
                      </span>
                      <span
                        className="text-lg font-black text-amber-400 tabular-nums notranslate"
                        translate="no"
                      >
                        {pendingLeaves.length}
                      </span>
                    </div>
                    {pendingLeaves[0] ? (
                      <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                        <span
                          className="font-mono text-[11px] text-[rgb(var(--muted))] notranslate"
                          translate="no"
                        >
                          {formatLeaveTypeLabel(pendingLeaves[0].leave_type)}:{' '}
                          {pendingLeaves[0].date_from} -&gt;{' '}
                          {pendingLeaves[0].date_to}
                        </span>
                        <span className="px-2 py-0.5 rounded-lg text-[10px] font-black border bg-amber-500/15 text-amber-400 border-amber-500/25">
                          {formatApprovalStatusLabel(
                            pendingLeaves[0].approval_status
                          )}
                        </span>
                      </div>
                    ) : (
                      <div className="text-xs text-[rgb(var(--muted))]">
                        No pending requests
                      </div>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('attendance')}
                    className="text-start bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 rounded-2xl p-4 transition cursor-pointer space-y-2.5 min-w-0"
                  >
                    <div className="text-xs font-bold text-[rgb(var(--muted))]">
                      Today Summary
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                      <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-2.5 text-center min-w-0">
                        <div className="text-[10px] font-bold text-amber-400">
                          Late
                        </div>
                        <div
                          className="text-xs sm:text-sm font-black text-amber-300 tabular-nums mt-0.5 notranslate truncate"
                          translate="no"
                        >
                          {formatDurationHoursMinutes(todayMetrics.lateMinutes)}
                        </div>
                      </div>

                      <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-2.5 text-center min-w-0">
                        <div className="text-[10px] font-bold text-rose-400">
                          Absent
                        </div>
                        <div
                          className="text-xs sm:text-sm font-black text-rose-300 tabular-nums mt-0.5 notranslate"
                          translate="no"
                        >
                          {todayMetrics.isAbsent ? '1' : '0'}
                        </div>
                      </div>

                      <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2.5 text-center min-w-0">
                        <div className="text-[10px] font-bold text-emerald-400">
                          Overtime
                        </div>
                        <div
                          className="text-xs sm:text-sm font-black text-emerald-300 tabular-nums mt-0.5 notranslate truncate"
                          translate="no"
                        >
                          {formatDurationHoursMinutes(
                            todayMetrics.overtimeMinutes
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                </div>

                {/* NAVIGATION TABS */}
                <nav className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-1.5 grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => setActiveTab('schedule')}
                    className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl text-[11px] sm:text-xs font-black transition cursor-pointer min-w-0 ${
                      activeTab === 'schedule'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                    }`}
                  >
                    <CalendarDays className="w-4 h-4 shrink-0" aria-hidden />
                    <span className="truncate">Schedule</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('attendance')}
                    className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl text-[11px] sm:text-xs font-black transition cursor-pointer min-w-0 ${
                      activeTab === 'attendance'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                    }`}
                  >
                    <Clock className="w-4 h-4 shrink-0" aria-hidden />
                    <span className="truncate">Attendance</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveTab('vacation')}
                    className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl text-[11px] sm:text-xs font-black transition cursor-pointer min-w-0 ${
                      activeTab === 'vacation'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                    }`}
                  >
                    <Palmtree className="w-4 h-4 shrink-0" aria-hidden />
                    <span className="truncate">Leave</span>
                  </button>
                </nav>

                {/* TAB: WEEKLY SCHEDULE */}
                {activeTab === 'schedule' && (
                  <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5 min-w-0">
                        <h3 className="text-sm sm:text-base font-black flex items-center gap-2">
                          <CalendarDays
                            className="w-4 h-4 text-indigo-500 shrink-0"
                            aria-hidden
                          />
                          <span>Weekly Schedule</span>
                        </h3>
                        <p
                          className="text-[11px] font-mono text-[rgb(var(--muted))] tabular-nums notranslate"
                          translate="no"
                        >
                          {displayedWeek.label}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 self-start sm:self-auto shrink-0">
                        {weekOffset === 1 ? (
                          <button
                            type="button"
                            onClick={() => setWeekOffset(0)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-xs font-black cursor-pointer"
                          >
                            <ChevronLeft
                              className={`w-4 h-4 ${rtl ? 'rotate-180' : ''}`}
                              aria-hidden
                            />
                            <span>Current Week</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-disabled={!isWeekendForNextWeek}
                            onClick={() => {
                              if (!isWeekendForNextWeek) {
                                notify(
                                  'error',
                                  'Next week schedule is only available on weekends.'
                                );
                                return;
                              }
                              setWeekOffset(1);
                            }}
                            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-black transition ${
                              isWeekendForNextWeek
                                ? 'bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer'
                                : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] border border-[rgb(var(--line)/0.12)] opacity-60 cursor-not-allowed'
                            }`}
                          >
                            <span>Next Week</span>
                            <ChevronRight
                              className={`w-4 h-4 ${rtl ? 'rotate-180' : ''}`}
                              aria-hidden
                            />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2.5 sm:gap-3">
                      {displayedWeek.cards.map(({ iso, meta, row }) => {
                        const isToday = iso === todayStr;
                        const isOff = Boolean(row?.is_day_off_or_leave);
                        const hasShift =
                          !isOff && Boolean(row?.start_time || row?.end_time);

                        const offBadgeLabel =
                          row?.day_note_type === 'vacation'
                            ? 'Vacation'
                            : row?.day_note_type === 'holiday'
                            ? 'Holiday'
                            : 'Day Off';

                        return (
                          <div
                            key={iso}
                            className={`rounded-2xl p-3.5 border flex flex-col justify-between gap-2.5 min-w-0 transition ${
                              isToday
                                ? 'bg-indigo-500/10 border-indigo-500/50 ring-1 ring-indigo-500/25'
                                : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.08)]'
                            }`}
                          >
                            <div className="space-y-1 border-b border-[rgb(var(--line)/0.08)] pb-2">
                              <div className="text-xs font-black flex items-center justify-between gap-1">
                                <span>{meta.label}</span>
                                {isToday && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-600 text-white font-bold">
                                    Today
                                  </span>
                                )}
                              </div>
                              <div
                                className="text-[11px] font-mono text-[rgb(var(--muted))] tabular-nums notranslate"
                                translate="no"
                              >
                                {iso}
                              </div>
                            </div>

                            <div className="py-0.5 space-y-2 flex-1 flex flex-col justify-center">
                              {isOff ? (
                                <div className="text-center py-1.5">
                                  <span className="inline-block px-2.5 py-1 rounded-lg text-[11px] font-black bg-rose-500/15 text-rose-400 border border-rose-500/25">
                                    {offBadgeLabel}
                                  </span>
                                </div>
                              ) : hasShift ? (
                                <div className="rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] p-2.5 space-y-1.5">
                                  <div className="text-[11px] text-[rgb(var(--muted))] flex items-center justify-between gap-1">
                                    <span>Start</span>
                                    <span
                                      className="font-mono font-black text-emerald-400 tabular-nums notranslate"
                                      translate="no"
                                    >
                                      {row?.start_time
                                        ? formatTimeHhMm(row.start_time)
                                        : '--:--'}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[rgb(var(--muted))] flex items-center justify-between gap-1">
                                    <span>End</span>
                                    <span
                                      className="font-mono font-black text-rose-400 tabular-nums notranslate"
                                      translate="no"
                                    >
                                      {row?.end_time
                                        ? formatTimeHhMm(row.end_time)
                                        : '--:--'}
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <div className="text-[11px] font-semibold text-[rgb(var(--muted))] py-2.5 text-center rounded-xl bg-[rgb(var(--panel)/0.6)] border border-dashed border-[rgb(var(--line)/0.12)]">
                                  Not set
                                </div>
                              )}

                              {row?.owner_note && (
                                <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 px-2 py-1.5 text-[10px] font-semibold text-amber-300 break-words">
                                  {row.owner_note}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* TAB: MY ATTENDANCE */}
                {activeTab === 'attendance' && (
                  <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <h3 className="text-sm sm:text-base font-black flex items-center gap-2 flex-wrap">
                        <Clock className="w-4 h-4 text-indigo-500" aria-hidden />
                        <span>My Attendance</span>
                      </h3>
                      <span
                        className="text-xs font-mono text-[rgb(var(--muted))] tabular-nums notranslate"
                        translate="no"
                      >
                        {monthStartIso} -&gt; {monthEndIso}
                      </span>
                    </div>

                    <div className="overflow-x-auto rounded-2xl border border-[rgb(var(--line)/0.12)]">
                      <table className="w-full border-collapse text-xs min-w-[680px]">
                        <thead>
                          <tr className="bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]">
                            <th className="px-3 py-2.5 text-start font-black border-b border-[rgb(var(--line)/0.1)]">
                              Date
                            </th>
                            <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                              Scheduled
                            </th>
                            <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                              In
                            </th>
                            <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                              Break
                            </th>
                            <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                              Out
                            </th>
                            <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                              Status
                            </th>
                            <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                              Duration
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[rgb(var(--line)/0.08)]">
                          {monthlyAttendanceRows.length === 0 ? (
                            <tr>
                              <td
                                colSpan={7}
                                className="px-4 py-8 text-center text-xs text-[rgb(var(--muted))]"
                              >
                                Not set
                              </td>
                            </tr>
                          ) : (
                            monthlyAttendanceRows.map((row) => (
                              <tr
                                key={row.iso}
                                className={
                                  row.isToday ? 'bg-indigo-500/10 font-bold' : ''
                                }
                              >
                                <td
                                  className="px-3 py-2.5 whitespace-nowrap font-mono text-[11px] notranslate"
                                  translate="no"
                                >
                                  {row.iso}
                                  {row.isToday && (
                                    <span className="ms-2 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-sans">
                                      Today
                                    </span>
                                  )}
                                </td>
                                <td
                                  className="px-3 py-2.5 text-center font-mono tabular-nums whitespace-nowrap notranslate"
                                  translate="no"
                                >
                                  {row.schedLabel}
                                </td>
                                <td
                                  className="px-3 py-2.5 text-center font-mono tabular-nums notranslate"
                                  translate="no"
                                >
                                  {row.checkInLabel}
                                </td>
                                <td
                                  className="px-3 py-2.5 text-center font-mono tabular-nums text-amber-400 notranslate"
                                  translate="no"
                                >
                                  {formatDurationHoursMinutes(row.breakMins)}
                                </td>
                                <td
                                  className="px-3 py-2.5 text-center font-mono tabular-nums notranslate"
                                  translate="no"
                                >
                                  {row.checkOutLabel}
                                </td>
                                <td className="px-3 py-2.5 text-center whitespace-nowrap">
                                  <span
                                    className={`px-2 py-0.5 rounded-lg text-[11px] font-black ${row.punctCls}`}
                                  >
                                    {row.punctLabel}
                                  </span>
                                </td>
                                <td
                                  className="px-3 py-2.5 text-center font-mono tabular-nums text-indigo-400 font-bold notranslate"
                                  translate="no"
                                >
                                  {formatDurationHoursMinutes(row.workedMins)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </section>
                )}

                {/* TAB: VACATION REQUEST */}
                {activeTab === 'vacation' && (
                  <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-5">
                    <div className="space-y-1">
                      <h3 className="text-sm sm:text-base font-black flex items-center gap-2">
                        <Palmtree className="w-4 h-4 text-indigo-500" aria-hidden />
                        <span>Leave Request</span>
                      </h3>
                      <p className="text-xs text-[rgb(var(--muted))]">
                        Submit a vacation or holiday request for manager approval.
                      </p>
                    </div>

                    <form
                      onSubmit={handleSubmitLeaveRequest}
                      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[rgb(var(--panel-2))] p-4 rounded-2xl border border-[rgb(var(--line)/0.08)]"
                    >
                      <div>
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          Type
                        </label>
                        <select
                          value={leaveType}
                          onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                          className={inputCls}
                        >
                          <option value="vacation">Vacation</option>
                          <option value="holiday">Holiday</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          From
                        </label>
                        <input
                          type="date"
                          required
                          value={dateFrom}
                          onChange={(e) => setDateFrom(e.target.value)}
                          className={inputCls}
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          To
                        </label>
                        <input
                          type="date"
                          required
                          value={dateTo}
                          onChange={(e) => setDateTo(e.target.value)}
                          className={inputCls}
                        />
                      </div>

                      <div className="flex items-end">
                        <button
                          type="submit"
                          disabled={submittingLeave}
                          className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                        >
                          {submittingLeave ? (
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                          ) : (
                            <Send className="w-4 h-4" aria-hidden />
                          )}
                          <span>Submit Request</span>
                        </button>
                      </div>

                      <div className="sm:col-span-2 lg:col-span-4">
                        <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                          Reason
                        </label>
                        <input
                          type="text"
                          value={leaveReason}
                          onChange={(e) => setLeaveReason(e.target.value)}
                          placeholder="Optional reason..."
                          className={inputCls}
                        />
                      </div>
                    </form>

                    <div className="space-y-2.5">
                      <h4 className="text-xs font-black text-[rgb(var(--muted))]">
                        My Pending Requests ({pendingLeaves.length})
                      </h4>
                      {pendingLeaves.length === 0 ? (
                        <p className="text-xs text-[rgb(var(--muted))] py-6 text-center">
                          No pending requests
                        </p>
                      ) : (
                        <div className="space-y-2">
                          {pendingLeaves.map((lv) => (
                            <div
                              key={lv.id}
                              className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div className="space-y-0.5 min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-black">
                                    {formatLeaveTypeLabel(lv.leave_type)}
                                  </span>
                                  <span
                                    className="font-mono text-[rgb(var(--muted))] notranslate"
                                    translate="no"
                                  >
                                    {lv.date_from} -&gt; {lv.date_to}
                                  </span>
                                </div>
                                {lv.reason && (
                                  <p className="text-[11px] text-[rgb(var(--muted))] break-words">
                                    {lv.reason}
                                  </p>
                                )}
                              </div>

                              <span className="px-2.5 py-1 rounded-lg border text-[11px] font-black bg-amber-500/15 text-amber-400 border-amber-500/25 shrink-0">
                                {formatApprovalStatusLabel(lv.approval_status)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </main>

      {/* RESERVATIONS MODAL (HOSTESS) */}
      {!pageUnavailable &&
        reservationsModalOpen &&
        staffMember?.role === 'hostess' && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
            onClick={() => {
              setCalendarOpen(false);
              setReservationsModalOpen(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-2xl w-full max-h-[88dvh] flex flex-col overflow-hidden shadow-2xl"
            >
              <div className="p-4 sm:p-5 border-b border-[rgb(var(--line)/0.1)] space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-base sm:text-lg font-black flex items-center gap-2 min-w-0">
                    <CalendarCheck
                      className="w-5 h-5 text-emerald-400 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">
                      {displayStoreName} Reservations
                    </span>
                  </h3>

                  <button
                    type="button"
                    onClick={() => {
                      setCalendarOpen(false);
                      setReservationsModalOpen(false);
                    }}
                    aria-label="Close"
                    className="w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const prevIso = addDaysToIsoDate(
                        selectedReservationDate,
                        -1
                      );
                      setSelectedReservationDate(prevIso);
                      const [y, m] = prevIso.split('-').map(Number);
                      if (y && m) {
                        setCalendarMonth({ year: y, monthZeroBased: m - 1 });
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 text-xs font-black cursor-pointer"
                  >
                    <ChevronRight
                      className={`w-4 h-4 ${rtl ? '' : 'rotate-180'}`}
                      aria-hidden
                    />
                    <span>Previous day</span>
                  </button>

                  <div
                    className="px-3.5 py-2 rounded-xl bg-indigo-500/15 border border-indigo-500/35 text-xs font-mono font-black text-indigo-300 tabular-nums notranslate"
                    translate="no"
                  >
                    {selectedReservationDate}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const nextIso = addDaysToIsoDate(
                        selectedReservationDate,
                        1
                      );
                      setSelectedReservationDate(nextIso);
                      const [y, m] = nextIso.split('-').map(Number);
                      if (y && m) {
                        setCalendarMonth({ year: y, monthZeroBased: m - 1 });
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 text-xs font-black cursor-pointer"
                  >
                    <span>Next day</span>
                    <ChevronLeft
                      className={`w-4 h-4 ${rtl ? '' : 'rotate-180'}`}
                      aria-hidden
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setCalendarOpen((o) => !o)}
                    className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black border transition cursor-pointer ${
                      calendarOpen
                        ? 'bg-emerald-600 text-white border-emerald-500'
                        : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.12)] hover:border-emerald-500/40'
                    }`}
                  >
                    <CalendarDays className="w-4 h-4" aria-hidden />
                    <span>Calendar</span>
                  </button>
                </div>

                {calendarOpen && (
                  <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCalendarMonth((prev) => {
                            const m = prev.monthZeroBased - 1;
                            return m < 0
                              ? { year: prev.year - 1, monthZeroBased: 11 }
                              : { year: prev.year, monthZeroBased: m };
                          })
                        }
                        aria-label="Previous month"
                        className="w-8 h-8 rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] flex items-center justify-center cursor-pointer"
                      >
                        <ChevronLeft
                          className={`w-4 h-4 ${rtl ? 'rotate-180' : ''}`}
                          aria-hidden
                        />
                      </button>

                      <div className="text-xs font-black">
                        {calendarMonthLabel}
                      </div>

                      <button
                        type="button"
                        onClick={() =>
                          setCalendarMonth((prev) => {
                            const m = prev.monthZeroBased + 1;
                            return m > 11
                              ? { year: prev.year + 1, monthZeroBased: 0 }
                              : { year: prev.year, monthZeroBased: m };
                          })
                        }
                        aria-label="Next month"
                        className="w-8 h-8 rounded-lg bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] flex items-center justify-center cursor-pointer"
                      >
                        <ChevronRight
                          className={`w-4 h-4 ${rtl ? 'rotate-180' : ''}`}
                          aria-hidden
                        />
                      </button>
                    </div>

                    <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-black text-[rgb(var(--muted))]">
                      {WEEK_DAYS_MON_TO_SUN.map((d) => (
                        <div key={d.key} className="py-1">
                          {d.label}
                        </div>
                      ))}
                    </div>

                    <div className="grid grid-cols-7 gap-1">
                      {calendarCells.map((cell) => {
                        const count = reservationCountByDate.get(cell.iso) ?? 0;
                        const isSelected = cell.iso === selectedReservationDate;
                        const isTodayCell = cell.iso === todayStr;

                        return (
                          <button
                            key={cell.iso}
                            type="button"
                            onClick={() => {
                              setSelectedReservationDate(cell.iso);
                              setCalendarOpen(false);
                            }}
                            className={`relative py-1.5 rounded-xl text-xs font-bold flex flex-col items-center justify-center transition cursor-pointer ${
                              isSelected
                                ? 'bg-indigo-600 text-white font-black'
                                : isTodayCell
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : cell.inMonth
                                ? 'bg-[rgb(var(--panel))] text-[rgb(var(--fg))] hover:border-indigo-500/40 border border-transparent'
                                : 'text-[rgb(var(--muted))]/40'
                            }`}
                          >
                            <span className="tabular-nums">{cell.dayNum}</span>
                            {count > 0 && (
                              <span
                                className={`mt-0.5 px-1 rounded text-[9px] font-black leading-tight ${
                                  isSelected
                                    ? 'bg-white/25 text-white'
                                    : 'bg-emerald-500/20 text-emerald-400'
                                }`}
                              >
                                {count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="relative">
                  <Search
                    className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden
                  />
                  <input
                    type="search"
                    value={reservationSearch}
                    onChange={(e) => setReservationSearch(e.target.value)}
                    placeholder="Search guest, phone, table..."
                    className={`${inputCls} ps-10`}
                  />
                </div>
              </div>

              <div className="p-4 sm:p-5 overflow-y-auto space-y-3 flex-1">
                {loadingReservations ? (
                  <div className="flex items-center justify-center gap-2 py-10 text-xs font-bold text-[rgb(var(--muted))]">
                    <Loader2
                      className="w-4 h-4 animate-spin text-emerald-400"
                      aria-hidden
                    />
                    <span>Loading reservations...</span>
                  </div>
                ) : filteredReservations.length === 0 ? (
                  <div className="text-center py-10 text-xs font-bold text-[rgb(var(--muted))]">
                    No reservations for this date.
                  </div>
                ) : (
                  filteredReservations.map((res) => {
                    const dt = new Date(res.reserved_at);
                    const timeStr = Number.isNaN(dt.getTime())
                      ? '--:--'
                      : new Intl.DateTimeFormat('en-US', {
                          timeZone: normalizeTimezone(restaurantTimezone),
                          hour: '2-digit',
                          minute: '2-digit',
                          hour12: false,
                        }).format(dt);
                    const tableNum = extractTableFromNotes(res.notes);
                    const isDeleting = deletingReservationId === res.id;

                    return (
                      <div
                        key={res.id}
                        className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-black truncate">
                              {res.guest_name}
                            </span>
                            <span className="px-2 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-300 text-[11px] font-mono font-black">
                              {timeStr}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-[11px] font-bold">
                              <Users className="w-3 h-3" aria-hidden />
                              {res.party_size}
                            </span>
                            {tableNum && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-300 text-[11px] font-bold">
                                <Utensils className="w-3 h-3" aria-hidden />
                                Table {tableNum}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-3 flex-wrap text-xs text-[rgb(var(--muted))]">
                            {res.guest_phone && (
                              <span className="inline-flex items-center gap-1 font-mono">
                                <Phone className="w-3 h-3" aria-hidden />
                                {res.guest_phone}
                              </span>
                            )}
                            {res.notes && (
                              <span className="truncate">{res.notes}</span>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleReservationDone(res.id)}
                          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          {isDeleting ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                          ) : (
                            <Check className="w-3.5 h-3.5" aria-hidden />
                          )}
                          <span>Done</span>
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

      {/* PROFILE MODAL */}
      {!pageUnavailable && profileModalOpen && staffMember && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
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
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full max-h-[90dvh] flex flex-col overflow-hidden shadow-2xl"
          >
            <div className="p-5 border-b border-[rgb(var(--line)/0.1)] flex items-center justify-between">
              <h3 className="text-base font-black flex items-center gap-2">
                <UserCog className="w-4 h-4 text-indigo-500" aria-hidden />
                <span>Edit Profile</span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  stopProfileCamera();
                  setProfileCamOpen(false);
                  setProfileModalOpen(false);
                }}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>

            <form
              onSubmit={handleSaveProfile}
              className="p-5 space-y-4 overflow-y-auto"
            >
              <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-black flex items-center gap-1.5">
                    <ScanFace className="w-4 h-4 text-indigo-400" aria-hidden />
                    <span>Face ID Photo</span>
                  </span>
                  {profileFaceDraft && (
                    <button
                      type="button"
                      onClick={() => setProfileFaceDraft(null)}
                      className="text-[11px] font-bold text-rose-400 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" aria-hidden />
                      <span>Remove</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-4">
                  {profileFaceDraft ? (
                    <img
                      src={profileFaceDraft}
                      alt="Face ID"
                      className="w-20 h-20 rounded-2xl object-cover border border-emerald-500/40 shrink-0"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-2xl bg-[rgb(var(--panel))] border border-dashed border-[rgb(var(--line)/0.2)] flex items-center justify-center text-[rgb(var(--muted))] shrink-0">
                      <ScanFace className="w-7 h-7" aria-hidden />
                    </div>
                  )}

                  <div className="flex flex-col gap-2 flex-1 min-w-0">
                    <button
                      type="button"
                      onClick={() => setProfileCamOpen((v) => !v)}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                    >
                      <Camera className="w-3.5 h-3.5" aria-hidden />
                      <span>{profileCamOpen ? 'Close Camera' : 'Take Photo'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => profileFileInputRef.current?.click()}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] text-xs font-bold cursor-pointer"
                    >
                      <ImageIcon className="w-3.5 h-3.5" aria-hidden />
                      <span>Upload Photo</span>
                    </button>
                    <input
                      ref={profileFileInputRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          const dataUrl = await readFileAsPortraitDataUrl(f);
                          setProfileFaceDraft(dataUrl);
                        } catch {
                          notify('error', 'Invalid image.');
                        }
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>

                {profileCamOpen && (
                  <div className="space-y-2 pt-1">
                    <div className="relative mx-auto w-44 h-44 rounded-full overflow-hidden border-2 border-indigo-500/50 bg-black">
                      <video
                        ref={profileVideoRef}
                        autoPlay
                        playsInline
                        muted
                        className="w-full h-full object-cover scale-x-[-1]"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleCaptureProfileFace}
                      className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer"
                    >
                      Capture Face
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                  Full Name
                </label>
                <input
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                  Phone
                </label>
                <input
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                  Language
                </label>
                <select
                  value={profileLang}
                  onChange={(e) =>
                    setProfileLang(toDbStaffLanguage(e.target.value))
                  }
                  className={inputCls}
                >
                  {SUPPORTED_LANGUAGES.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.nativeLabel} ({l.label})
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 border-t border-[rgb(var(--line)/0.1)] space-y-3">
                <p className="text-[11px] font-bold text-[rgb(var(--muted))]">
                  Change Password
                </p>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    Current Password
                  </label>
                  <div className="relative">
                    <input
                      type={showCurrentPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={profileCurrentPassword}
                      onChange={(e) =>
                        setProfileCurrentPassword(e.target.value)
                      }
                      className={`${inputCls} pe-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword((p) => !p)}
                      aria-label="Toggle current password visibility"
                      className="absolute end-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] cursor-pointer"
                    >
                      {showCurrentPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showProfilePassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={profilePassword}
                      onChange={(e) => setProfilePassword(e.target.value)}
                      className={`${inputCls} pe-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowProfilePassword((p) => !p)}
                      aria-label="Toggle new password visibility"
                      className="absolute end-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] cursor-pointer"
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
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    Repeat New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showProfileRepeatPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      value={profileRepeatPassword}
                      onChange={(e) => setProfileRepeatPassword(e.target.value)}
                      className={`${inputCls} pe-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowProfileRepeatPassword((p) => !p)}
                      aria-label="Toggle repeat password visibility"
                      className="absolute end-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] cursor-pointer"
                    >
                      {showProfileRepeatPassword ? (
                        <EyeOff className="w-4 h-4" aria-hidden />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden />
                      )}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-sm font-black cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {savingProfile && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>Save Changes</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* FACE ID MODAL */}
      {!pageUnavailable && faceModalOpen && staffMember && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => {
            if (!isPunchBusy) {
              setFaceModalOpen(false);
              setPendingFaceAction(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-md w-full overflow-hidden shadow-2xl"
          >
            <div className="p-4 border-b border-[rgb(var(--line)/0.1)] flex items-center justify-between">
              <h3 className="text-sm font-black flex items-center gap-2">
                <ScanFace className="w-4 h-4 text-indigo-400" aria-hidden />
                <span>
                  {pendingFaceAction === 'check_out'
                    ? 'Check Out — Face ID'
                    : 'Start Shift — Face ID'}
                </span>
              </h3>
              <button
                type="button"
                disabled={isPunchBusy}
                onClick={() => {
                  setFaceModalOpen(false);
                  setPendingFaceAction(null);
                }}
                aria-label="Close"
                className="w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {cameraError ? (
                <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-4 text-center space-y-3">
                  <p className="text-xs font-bold text-rose-400">
                    {cameraError}
                  </p>
                  <button
                    type="button"
                    onClick={() => enrollFileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-black cursor-pointer"
                  >
                    <ImageIcon className="w-4 h-4" aria-hidden />
                    <span>Upload Photo</span>
                  </button>
                  <input
                    ref={enrollFileInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f || !pendingFaceAction || !staffMember) return;
                      try {
                        const dataUrl = await readFileAsPortraitDataUrl(f);
                        setFaceVerifyState({
                          status: 'verifying',
                          score: null,
                        });
                        if (!facePhotoUrl) {
                          setFacePhotoUrl(dataUrl);
                          localStorage.setItem(
                            faceStorageKey(staffMember.id),
                            dataUrl
                          );
                          const nextAction = pendingFaceAction;
                          setFaceModalOpen(false);
                          setPendingFaceAction(null);
                          await executePunchInDatabase(nextAction, true);
                          return;
                        }
                        const res = await compareFaceWithReference(dataUrl);
                        if (!res.verified) {
                          setFaceVerifyState({
                            status: 'failed',
                            score: res.score,
                          });
                          notify('error', `Face not confirmed (${res.score}%)`);
                          return;
                        }
                        setFaceVerifyState({
                          status: 'confirmed',
                          score: res.score,
                        });
                        const nextAction = pendingFaceAction;
                        setFaceModalOpen(false);
                        setPendingFaceAction(null);
                        await executePunchInDatabase(nextAction, true);
                      } catch {
                        notify('error', 'Failed to verify photo.');
                      }
                      e.target.value = '';
                    }}
                  />
                </div>
              ) : (
                <>
                  <div className="relative mx-auto w-56 h-56 sm:w-64 sm:h-64 rounded-full overflow-hidden border-2 border-indigo-400/70 bg-black shadow-[0_0_35px_rgba(99,102,241,0.3)]">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover scale-x-[-1]"
                    />
                    <div className="pointer-events-none absolute inset-x-4 h-1 bg-gradient-to-r from-transparent via-indigo-400 to-transparent face-scan-line" />
                    <div className="pointer-events-none absolute inset-4 rounded-full border border-indigo-300/35" />
                  </div>

                  {faceVerifyState.status === 'failed' && (
                    <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3 py-2 text-xs font-black text-rose-300 flex items-center justify-center gap-2">
                      <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden />
                      <span>Face not confirmed ({faceVerifyState.score}%)</span>
                    </div>
                  )}

                  {faceVerifyState.status === 'confirmed' && (
                    <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3 py-2 text-xs font-black text-emerald-300 flex items-center justify-center gap-2">
                      <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden />
                      <span>Face confirmed ({faceVerifyState.score}%)</span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={
                      isPunchBusy || faceVerifyState.status === 'verifying'
                    }
                    onClick={handleVerifyAndConfirmFace}
                    className="w-full py-3 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs sm:text-sm font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {faceVerifyState.status === 'verifying' || isPunchBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                    ) : (
                      <ScanFace className="w-4 h-4" aria-hidden />
                    )}
                    <span>
                      {faceVerifyState.status === 'verifying'
                        ? 'Verifying...'
                        : facePhotoUrl
                        ? 'Verify & Confirm'
                        : 'Enroll Face & Confirm'}
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}