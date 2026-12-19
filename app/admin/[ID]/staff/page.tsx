'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  type FormEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname } from 'next/navigation';
import {
  Users,
  UserPlus,
  CalendarRange,
  ClipboardCheck,
  CalendarOff,
  Link2,
  ExternalLink,
  Moon,
  Sun,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
} from 'lucide-react';
import {
  SubscriptionGate,
  type SubscriptionState,
} from '@/components/subscription/SubscriptionGate';

type StaffRole = 'chef' | 'waiter' | 'cashier';
type AttendanceStatus = 'present' | 'late' | 'absent' | 'off';
type DayNoteType = 'none' | 'vacation' | 'holiday' | 'day_off';
type LeaveType = 'holiday' | 'vacation';
type ApprovalStatus = 'pending' | 'approved' | 'rejected';
type WeekDayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

interface StaffMember {
  id: string;
  restaurant_id: string;
  full_name: string;
  role: StaffRole;
  phone: string | null;
  username: string;
  password_plain: string;
  is_active: boolean;
}

interface AttendanceRecord {
  id: string;
  restaurant_id: string;
  staff_id: string;
  work_date: string;
  status: AttendanceStatus;
  check_in: string | null;
  check_out: string | null;
  notes: string | null;
}

interface TwoWeekScheduleRow {
  id?: string;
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

interface LeaveHolidayRow {
  id: string;
  restaurant_id: string;
  staff_id: string;
  leave_type: LeaveType;
  date_from: string;
  date_to: string;
  reason: string | null;
  approval_status: ApprovalStatus;
}

const WEEK_DAYS: { key: WeekDayKey; label: string }[] = [
  { key: 'monday', label: 'Monday' },
  { key: 'tuesday', label: 'Tuesday' },
  { key: 'wednesday', label: 'Wednesday' },
  { key: 'thursday', label: 'Thursday' },
  { key: 'friday', label: 'Friday' },
  { key: 'saturday', label: 'Saturday' },
  { key: 'sunday', label: 'Sunday' },
];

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

function getTodayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function getMondayOfWeek(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  const jsDay = dt.getDay();
  const diff = jsDay === 0 ? 6 : jsDay - 1;
  dt.setDate(dt.getDate() - diff);
  return dt;
}

function formatIsoDate(dt: Date): string {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toTimeWithSeconds(hhmm: string): string {
  const clean = hhmm.trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(clean)) return clean;
  return `${clean}:00`;
}

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60 transition';

export default function StaffManagementPage() {
  const params = useParams<{ ID?: string; id?: string }>();
  const pathname = usePathname();

  const restaurantId = useMemo(() => {
    const rawParam = params?.ID ?? params?.id;
    if (typeof rawParam === 'string' && rawParam.trim()) {
      return decodeURIComponent(rawParam.trim());
    }
    const adminMatch = (pathname || '').match(/\/admin\/([^/]+)/i);
    if (adminMatch?.[1]) {
      return decodeURIComponent(adminMatch[1]);
    }
    return '';
  }, [params?.ID, params?.id, pathname]);

  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [origin, setOrigin] = useState<string>('');
  const [restaurantName, setRestaurantName] = useState<string>('');
  const [dir, setDir] = useState<'ltr' | 'rtl'>('ltr');
  const [activeSection, setActiveSection] = useState<
    'staff' | 'schedule' | 'attendance' | 'leaves'
  >('staff');

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [schedules, setSchedules] = useState<TwoWeekScheduleRow[]>([]);
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRecord[]>([]);
  const [leavesList, setLeavesList] = useState<LeaveHolidayRow[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const [selectedScheduleStaffId, setSelectedScheduleStaffId] =
    useState<string>('');
  const [selectedAttendanceDate, setSelectedAttendanceDate] =
    useState<string>(getTodayIso());

  const [addTeamModalOpen, setAddTeamModalOpen] = useState<boolean>(false);
  const [fullName, setFullName] = useState<string>('');
  const [role, setRole] = useState<StaffRole>('waiter');
  const [phone, setPhone] = useState<string>('');
  const [username, setUsername] = useState<string>('');
  const [passwordPlain, setPasswordPlain] = useState<string>('');
  const [savingMember, setSavingMember] = useState<boolean>(false);

  const [draftWeek, setDraftWeek] = useState<1 | 2>(1);
  const [dayDrafts, setDayDrafts] = useState<
    Record<
      WeekDayKey,
      {
        start_time: string;
        end_time: string;
        is_day_off_or_leave: boolean;
        day_note_type: DayNoteType;
        owner_note: string;
      }
    >
  >({
    monday: {
      start_time: '09:00',
      end_time: '17:00',
      is_day_off_or_leave: false,
      day_note_type: 'none',
      owner_note: '',
    },
    tuesday: {
      start_time: '09:00',
      end_time: '17:00',
      is_day_off_or_leave: false,
      day_note_type: 'none',
      owner_note: '',
    },
    wednesday: {
      start_time: '09:00',
      end_time: '17:00',
      is_day_off_or_leave: false,
      day_note_type: 'none',
      owner_note: '',
    },
    thursday: {
      start_time: '09:00',
      end_time: '17:00',
      is_day_off_or_leave: false,
      day_note_type: 'none',
      owner_note: '',
    },
    friday: {
      start_time: '09:00',
      end_time: '17:00',
      is_day_off_or_leave: false,
      day_note_type: 'none',
      owner_note: '',
    },
    saturday: {
      start_time: '10:00',
      end_time: '18:00',
      is_day_off_or_leave: false,
      day_note_type: 'none',
      owner_note: '',
    },
    sunday: {
      start_time: '10:00',
      end_time: '18:00',
      is_day_off_or_leave: true,
      day_note_type: 'day_off',
      owner_note: '',
    },
  });
  const [savingSchedule, setSavingSchedule] = useState<boolean>(false);

  const [leaveStaffId, setLeaveStaffId] = useState<string>('');
  const [leaveType, setLeaveType] = useState<LeaveType>('vacation');
  const [dateFrom, setDateFrom] = useState<string>(getTodayIso());
  const [dateTo, setDateTo] = useState<string>(getTodayIso());
  const [leaveReason, setLeaveReason] = useState<string>('');
  const [savingLeave, setSavingLeave] = useState<boolean>(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const handleSubscriptionState = useCallback((state: SubscriptionState) => {
    setDir(state.language === 'ar' ? 'rtl' : 'ltr');
    if (state.restaurantName) {
      setRestaurantName((prev) => prev || state.restaurantName);
    }
  }, []);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 4500);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      setOrigin(window.location.origin);
    }
    try {
      const saved = localStorage.getItem('theme');
      if (saved === 'light' || saved === 'dark') setTheme(saved);
    } catch {
      // ignore
    }
  }, []);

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

  const teamPortalUrl = useMemo(() => {
    if (!restaurantId) return '/staff';
    const rel = `/staff/${encodeURIComponent(restaurantId)}`;
    return origin ? `${origin}${rel}` : rel;
  }, [restaurantId, origin]);

  const loadAllData = useCallback(async () => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase environment variables are missing.');
      return;
    }

    setLoading(true);
    try {
      const [restRes, staffRes, schedRes, attRes, leavesRes] =
        await Promise.all([
          supabase
            .from('restaurants')
            .select('name')
            .eq('id', restaurantId)
            .maybeSingle(),
          supabase
            .from('restaurant_staff')
            .select('*')
            .eq('restaurant_id', restaurantId)
            .order('full_name', { ascending: true }),
          supabase
            .from('staff_two_week_schedules')
            .select('*')
            .eq('restaurant_id', restaurantId),
          supabase
            .from('staff_attendance')
            .select('*')
            .eq('restaurant_id', restaurantId)
            .order('work_date', { ascending: false }),
          supabase
            .from('staff_leaves_holidays')
            .select('*')
            .eq('restaurant_id', restaurantId)
            .order('date_from', { ascending: false }),
        ]);

      if (restRes.data?.name) {
        setRestaurantName(String(restRes.data.name));
      }
      if (staffRes.error) throw staffRes.error;
      if (schedRes.error) throw schedRes.error;
      if (attRes.error) throw attRes.error;
      if (leavesRes.error) throw leavesRes.error;

      const members = (staffRes.data ?? []) as StaffMember[];
      setStaffList(members);
      setSchedules((schedRes.data ?? []) as TwoWeekScheduleRow[]);
      setAttendanceRows((attRes.data ?? []) as AttendanceRecord[]);
      setLeavesList((leavesRes.data ?? []) as LeaveHolidayRow[]);

      setSelectedScheduleStaffId((prev) => prev || members[0]?.id || '');
      setLeaveStaffId((prev) => prev || members[0]?.id || '');
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to load staff data.'
      );
    } finally {
      setLoading(false);
    }
  }, [restaurantId, notify]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  useEffect(() => {
    if (!selectedScheduleStaffId) return;
    const nextDrafts: Record<
      WeekDayKey,
      {
        start_time: string;
        end_time: string;
        is_day_off_or_leave: boolean;
        day_note_type: DayNoteType;
        owner_note: string;
      }
    > = {
      monday: {
        start_time: '09:00',
        end_time: '17:00',
        is_day_off_or_leave: false,
        day_note_type: 'none',
        owner_note: '',
      },
      tuesday: {
        start_time: '09:00',
        end_time: '17:00',
        is_day_off_or_leave: false,
        day_note_type: 'none',
        owner_note: '',
      },
      wednesday: {
        start_time: '09:00',
        end_time: '17:00',
        is_day_off_or_leave: false,
        day_note_type: 'none',
        owner_note: '',
      },
      thursday: {
        start_time: '09:00',
        end_time: '17:00',
        is_day_off_or_leave: false,
        day_note_type: 'none',
        owner_note: '',
      },
      friday: {
        start_time: '09:00',
        end_time: '17:00',
        is_day_off_or_leave: false,
        day_note_type: 'none',
        owner_note: '',
      },
      saturday: {
        start_time: '10:00',
        end_time: '18:00',
        is_day_off_or_leave: false,
        day_note_type: 'none',
        owner_note: '',
      },
      sunday: {
        start_time: '10:00',
        end_time: '18:00',
        is_day_off_or_leave: true,
        day_note_type: 'day_off',
        owner_note: '',
      },
    };

    schedules
      .filter(
        (r) =>
          r.staff_id === selectedScheduleStaffId &&
          Number(r.week_number) === draftWeek
      )
      .forEach((r) => {
        if (nextDrafts[r.day_of_week]) {
          nextDrafts[r.day_of_week] = {
            start_time: (r.start_time || '09:00').slice(0, 5),
            end_time: (r.end_time || '17:00').slice(0, 5),
            is_day_off_or_leave: Boolean(r.is_day_off_or_leave),
            day_note_type: (r.day_note_type as DayNoteType) || 'none',
            owner_note: r.owner_note || '',
          };
        }
      });

    setDayDrafts(nextDrafts);
  }, [selectedScheduleStaffId, draftWeek, schedules]);

  const handleCreateMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (!fullName.trim() || !username.trim() || !passwordPlain.trim()) {
      notify('error', 'Please fill full name, username, and password.');
      return;
    }

    setSavingMember(true);
    try {
      const { error } = await supabase.from('restaurant_staff').insert({
        restaurant_id: restaurantId,
        full_name: fullName.trim(),
        role,
        phone: phone.trim() || null,
        username: username.trim(),
        password_plain: passwordPlain.trim(),
        is_active: true,
      });

      if (error) throw error;

      setFullName('');
      setPhone('');
      setUsername('');
      setPasswordPlain('');
      setRole('waiter');
      setAddTeamModalOpen(false);
      notify('success', 'Team member added successfully.');
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to add team member.'
      );
    } finally {
      setSavingMember(false);
    }
  };

  const handleToggleMemberActive = async (member: StaffMember) => {
    const supabase = getSupabaseClient();
    if (!supabase || !restaurantId) return;

    try {
      const { error } = await supabase
        .from('restaurant_staff')
        .update({ is_active: !member.is_active })
        .eq('id', member.id)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;
      notify('success', 'Updated staff status.');
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to update status.'
      );
    }
  };

  const handleDeleteMember = async (memberId: string) => {
    const supabase = getSupabaseClient();
    if (!supabase || !restaurantId) return;

    try {
      const { error } = await supabase
        .from('restaurant_staff')
        .delete()
        .eq('id', memberId)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;
      notify('success', 'Team member deleted.');
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to delete member.'
      );
    }
  };

  const handleSaveTwoWeekSchedule = async () => {
    if (!restaurantId || !selectedScheduleStaffId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    for (const day of WEEK_DAYS) {
      const draft = dayDrafts[day.key];
      if (!draft.is_day_off_or_leave) {
        if (!draft.start_time || !draft.end_time) {
          notify('error', `Please set start and end time for ${day.label}.`);
          return;
        }
        if (draft.end_time <= draft.start_time) {
          notify(
            'error',
            `${day.label}: End time must be later than start time.`
          );
          return;
        }
      }
    }

    setSavingSchedule(true);
    try {
      const baseMonday = getMondayOfWeek(getTodayIso());
      if (draftWeek === 2) {
        baseMonday.setDate(baseMonday.getDate() + 7);
      }

      const payload = WEEK_DAYS.map((day, idx) => {
        const dt = new Date(baseMonday);
        dt.setDate(baseMonday.getDate() + idx);
        const draft = dayDrafts[day.key];
        return {
          restaurant_id: restaurantId,
          staff_id: selectedScheduleStaffId,
          week_number: draftWeek,
          day_of_week: day.key,
          work_date: formatIsoDate(dt),
          start_time: draft.is_day_off_or_leave
            ? null
            : toTimeWithSeconds(draft.start_time),
          end_time: draft.is_day_off_or_leave
            ? null
            : toTimeWithSeconds(draft.end_time),
          is_day_off_or_leave: draft.is_day_off_or_leave,
          day_note_type: draft.day_note_type,
          owner_note: draft.owner_note.trim() || null,
        };
      });

      const { error } = await supabase
        .from('staff_two_week_schedules')
        .upsert(payload, {
          onConflict: 'staff_id,week_number,day_of_week',
        });

      if (error) throw error;

      notify('success', `Week ${draftWeek} schedule saved.`);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to save schedule.'
      );
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleUpsertAttendance = async (
    staffId: string,
    status: AttendanceStatus
  ) => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const existing = attendanceRows.find(
      (r) => r.staff_id === staffId && r.work_date === selectedAttendanceDate
    );

    try {
      if (existing) {
        const { error } = await supabase
          .from('staff_attendance')
          .update({ status })
          .eq('id', existing.id)
          .eq('restaurant_id', restaurantId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('staff_attendance').insert({
          restaurant_id: restaurantId,
          staff_id: staffId,
          work_date: selectedAttendanceDate,
          status,
          check_in: status === 'present' || status === 'late' ? '09:00' : null,
          check_out: null,
          notes: 'Marked by manager',
        });
        if (error) throw error;
      }

      notify('success', 'Attendance updated.');
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Failed to update attendance.'
      );
    }
  };

  const handleCreateLeave = async (e: FormEvent) => {
    e.preventDefault();
    if (!restaurantId || !leaveStaffId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (dateTo < dateFrom) {
      notify('error', 'End date must be on or after start date.');
      return;
    }

    setSavingLeave(true);
    try {
      const { error } = await supabase.from('staff_leaves_holidays').insert({
        restaurant_id: restaurantId,
        staff_id: leaveStaffId,
        leave_type: leaveType,
        date_from: dateFrom,
        date_to: dateTo,
        reason: leaveReason.trim() || null,
        approval_status: 'approved',
      });
      if (error) throw error;

      setLeaveReason('');
      notify('success', 'Leave / holiday entry saved.');
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to save leave.'
      );
    } finally {
      setSavingLeave(false);
    }
  };

  const handleCopyPortalLink = async () => {
    const fullUrl =
      typeof window !== 'undefined' && window.location?.origin
        ? `${window.location.origin}${
            restaurantId
              ? `/staff/${encodeURIComponent(restaurantId)}`
              : '/staff'
          }`
        : teamPortalUrl;
    try {
      await navigator.clipboard.writeText(fullUrl);
      notify('success', 'Team Portal Link copied.');
    } catch {
      notify('error', 'Could not copy link.');
    }
  };

  const filteredAttendance = useMemo(
    () =>
      attendanceRows.filter((row) => row.work_date === selectedAttendanceDate),
    [attendanceRows, selectedAttendanceDate]
  );

  const staffNameById = useMemo(() => {
    const map = new Map<string, string>();
    staffList.forEach((m) => map.set(m.id, m.full_name));
    return map;
  }, [staffList]);

  return (
    <div
      dir={dir}
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip`}
    >
      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:244 245 248; --fg:10 12 20; --muted:92 100 112; --line:0 0 0; }
        .dark { --bg:5 6 10; --panel:11 13 20; --panel-2:15 17 25; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
      `}</style>

      <SubscriptionGate
        restaurantId={restaurantId}
        paymentHref={`/admin/${encodeURIComponent(restaurantId)}/payment`}
        onStateChange={handleSubscriptionState}
      >
        <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.94)] backdrop-blur-xl">
          <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-2.5 min-w-0">
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black truncate">
                Staff Management
              </h1>
              <p className="text-xs text-[rgb(var(--muted))] truncate">
                {restaurantName || restaurantId || 'Restaurant'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyPortalLink}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-xs font-bold transition cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-indigo-400" aria-hidden />
                <span>Team Portal Link</span>
              </button>

              <a
                href={teamPortalUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-xs font-bold transition"
              >
                <ExternalLink
                  className="w-3.5 h-3.5 text-indigo-400"
                  aria-hidden
                />
                <span>Team Portal</span>
              </a>

              <button
                type="button"
                onClick={() => setAddTeamModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer"
              >
                <UserPlus className="w-4 h-4" aria-hidden />
                <span>Add Team</span>
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label="Toggle theme"
                className="w-9 h-9 inline-flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer"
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

        <main className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-5 space-y-5">
          {feedback && (
            <div
              role="status"
              className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-bold border ${
                feedback.type === 'success'
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                  : 'bg-rose-500/10 border-rose-500/25 text-rose-400'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
              )}
              <span>{feedback.text}</span>
            </div>
          )}

          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveSection('staff')}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                activeSection === 'staff'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <Users className="w-4 h-4" aria-hidden />
              <span>Staff Management ({staffList.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('schedule')}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                activeSection === 'schedule'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <CalendarRange className="w-4 h-4" aria-hidden />
              <span>Schedule for 2 weeks</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('attendance')}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                activeSection === 'attendance'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <ClipboardCheck className="w-4 h-4" aria-hidden />
              <span>Attendance</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveSection('leaves')}
              className={`inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-black transition cursor-pointer ${
                activeSection === 'leaves'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <CalendarOff className="w-4 h-4" aria-hidden />
              <span>Leaves &amp; Holidays ({leavesList.length})</span>
            </button>
          </div>

          {loading ? (
            <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-10 flex items-center justify-center gap-2.5 text-xs font-bold text-[rgb(var(--muted))]">
              <Loader2
                className="w-4 h-4 animate-spin text-indigo-400"
                aria-hidden
              />
              <span>Loading records...</span>
            </div>
          ) : activeSection === 'staff' ? (
            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-black">Team Members</h2>
                <button
                  type="button"
                  onClick={() => setAddTeamModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer"
                >
                  <UserPlus className="w-3.5 h-3.5" aria-hidden />
                  <span>Add Team</span>
                </button>
              </div>

              {staffList.length === 0 ? (
                <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                  No staff members yet. Click Add Team to create your first
                  member.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {staffList.map((member) => (
                    <div
                      key={member.id}
                      className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-black">
                            {member.full_name}
                          </span>
                          <span
                            className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                              member.is_active
                                ? 'bg-emerald-500/15 text-emerald-400'
                                : 'bg-rose-500/15 text-rose-400'
                            }`}
                          >
                            {member.is_active ? 'Active' : 'Inactive'}
                          </span>
                        </div>
                        <div className="text-xs text-[rgb(var(--muted))]">
                          Role:{' '}
                          <strong className="uppercase">{member.role}</strong> •
                          Username: <strong>{member.username}</strong>
                        </div>
                        {member.phone && (
                          <div className="text-xs text-[rgb(var(--muted))]">
                            Phone: {member.phone}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[rgb(var(--line)/0.08)]">
                        <button
                          type="button"
                          onClick={() => handleToggleMemberActive(member)}
                          className="px-3 py-1.5 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] text-xs font-bold hover:border-indigo-500/40 transition cursor-pointer"
                        >
                          {member.is_active ? 'Disable' : 'Enable'}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedScheduleStaffId(member.id);
                            setActiveSection('schedule');
                          }}
                          className="px-3 py-1.5 rounded-xl bg-indigo-500/15 text-indigo-400 text-xs font-bold hover:bg-indigo-500/25 transition cursor-pointer"
                        >
                          Schedule
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteMember(member.id)}
                          aria-label={`Delete ${member.full_name}`}
                          className="ms-auto inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 text-xs font-bold transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden />
                          <span>Remove</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ) : activeSection === 'schedule' ? (
            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-black">Schedule for 2 weeks</h2>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Select staff member"
                    value={selectedScheduleStaffId}
                    onChange={(e) => setSelectedScheduleStaffId(e.target.value)}
                    className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    {staffList.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name} ({m.role})
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => setDraftWeek(1)}
                    className={`px-3 py-2 rounded-xl text-xs font-black cursor-pointer ${
                      draftWeek === 1
                        ? 'bg-indigo-600 text-white'
                        : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
                    }`}
                  >
                    Week 1
                  </button>

                  <button
                    type="button"
                    onClick={() => setDraftWeek(2)}
                    className={`px-3 py-2 rounded-xl text-xs font-black cursor-pointer ${
                      draftWeek === 2
                        ? 'bg-indigo-600 text-white'
                        : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
                    }`}
                  >
                    Week 2
                  </button>
                </div>
              </div>

              {!selectedScheduleStaffId ? (
                <p className="text-xs text-[rgb(var(--muted))] py-6 text-center">
                  Add a staff member first to set a 2-week schedule.
                </p>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
                    {WEEK_DAYS.map((day) => {
                      const current = dayDrafts[day.key];
                      return (
                        <div
                          key={day.key}
                          className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3 space-y-2.5 min-w-0"
                        >
                          <div className="text-xs font-black border-b border-[rgb(var(--line)/0.08)] pb-1.5">
                            {day.label}
                          </div>

                          <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                            <input
                              type="checkbox"
                              checked={current.is_day_off_or_leave}
                              onChange={(e) =>
                                setDayDrafts((prev) => ({
                                  ...prev,
                                  [day.key]: {
                                    ...prev[day.key],
                                    is_day_off_or_leave: e.target.checked,
                                    day_note_type: e.target.checked
                                      ? 'day_off'
                                      : 'none',
                                  },
                                }))
                              }
                            />
                            <span>Day Off / Leave</span>
                          </label>

                          {!current.is_day_off_or_leave && (
                            <div className="space-y-2">
                              <div>
                                <span className="block text-[10px] font-bold text-[rgb(var(--muted))] mb-0.5">
                                  Start
                                </span>
                                <input
                                  type="time"
                                  value={current.start_time}
                                  onChange={(e) =>
                                    setDayDrafts((prev) => ({
                                      ...prev,
                                      [day.key]: {
                                        ...prev[day.key],
                                        start_time: e.target.value,
                                      },
                                    }))
                                  }
                                  className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-lg px-2 py-1.5 text-xs"
                                />
                              </div>
                              <div>
                                <span className="block text-[10px] font-bold text-[rgb(var(--muted))] mb-0.5">
                                  End
                                </span>
                                <input
                                  type="time"
                                  value={current.end_time}
                                  onChange={(e) =>
                                    setDayDrafts((prev) => ({
                                      ...prev,
                                      [day.key]: {
                                        ...prev[day.key],
                                        end_time: e.target.value,
                                      },
                                    }))
                                  }
                                  className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-lg px-2 py-1.5 text-xs"
                                />
                              </div>
                            </div>
                          )}

                          <select
                            aria-label={`Day note type for ${day.label}`}
                            value={current.day_note_type}
                            onChange={(e) =>
                              setDayDrafts((prev) => ({
                                ...prev,
                                [day.key]: {
                                  ...prev[day.key],
                                  day_note_type: e.target.value as DayNoteType,
                                },
                              }))
                            }
                            className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-lg px-2 py-1.5 text-[11px]"
                          >
                            <option value="none">No note</option>
                            <option value="day_off">Day Off</option>
                            <option value="vacation">Vacation</option>
                            <option value="holiday">Holiday</option>
                          </select>

                          <input
                            type="text"
                            value={current.owner_note}
                            onChange={(e) =>
                              setDayDrafts((prev) => ({
                                ...prev,
                                [day.key]: {
                                  ...prev[day.key],
                                  owner_note: e.target.value,
                                },
                              }))
                            }
                            placeholder="Note..."
                            className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-lg px-2 py-1.5 text-[11px]"
                          />
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={savingSchedule}
                      onClick={handleSaveTwoWeekSchedule}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-60"
                    >
                      {savingSchedule && (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin"
                          aria-hidden
                        />
                      )}
                      <span>Save Week {draftWeek} Schedule</span>
                    </button>
                  </div>
                </>
              )}
            </section>
          ) : activeSection === 'attendance' ? (
            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-sm font-black">Attendance</h2>
                <input
                  type="date"
                  value={selectedAttendanceDate}
                  onChange={(e) => setSelectedAttendanceDate(e.target.value)}
                  className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs font-bold"
                />
              </div>

              {staffList.length === 0 ? (
                <p className="text-xs text-[rgb(var(--muted))] py-6 text-center">
                  No staff members available for attendance.
                </p>
              ) : (
                <div className="divide-y divide-[rgb(var(--line)/0.08)]">
                  {staffList.map((member) => {
                    const rec = filteredAttendance.find(
                      (a) => a.staff_id === member.id
                    );
                    const currentStatus = rec?.status || 'off';

                    return (
                      <div
                        key={member.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-black">
                            {member.full_name}
                          </div>
                          <div className="text-[11px] text-[rgb(var(--muted))]">
                            Status: <strong>{currentStatus}</strong>
                            {rec?.check_in ? ` • In: ${rec.check_in}` : ''}
                            {rec?.check_out ? ` • Out: ${rec.check_out}` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {(
                            [
                              'present',
                              'late',
                              'absent',
                              'off',
                            ] as AttendanceStatus[]
                          ).map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() =>
                                handleUpsertAttendance(member.id, st)
                              }
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold capitalize cursor-pointer transition ${
                                currentStatus === st
                                  ? 'bg-indigo-600 text-white'
                                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                              }`}
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          ) : (
            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-5">
              <h2 className="text-sm font-black">Leaves &amp; Holidays</h2>

              <form
                onSubmit={handleCreateLeave}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 bg-[rgb(var(--panel-2))] p-4 rounded-2xl border border-[rgb(var(--line)/0.08)]"
              >
                <select
                  aria-label="Staff member for leave"
                  value={leaveStaffId}
                  onChange={(e) => setLeaveStaffId(e.target.value)}
                  className={inputCls}
                >
                  {staffList.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Leave type"
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className={inputCls}
                >
                  <option value="vacation">Vacation</option>
                  <option value="holiday">Holiday</option>
                </select>

                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className={inputCls}
                />

                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className={inputCls}
                />

                <button
                  type="submit"
                  disabled={savingLeave || !leaveStaffId}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                >
                  {savingLeave && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                  )}
                  <span>Add Leave</span>
                </button>

                <input
                  type="text"
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder="Reason (optional)"
                  className={`${inputCls} sm:col-span-2 lg:col-span-5`}
                />
              </form>

              {leavesList.length === 0 ? (
                <p className="text-xs text-[rgb(var(--muted))] py-6 text-center">
                  No leaves or holidays recorded.
                </p>
              ) : (
                <div className="divide-y divide-[rgb(var(--line)/0.08)]">
                  {leavesList.map((lv) => (
                    <div
                      key={lv.id}
                      className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-black">
                          {staffNameById.get(lv.staff_id) || lv.staff_id}
                        </span>{' '}
                        • <span className="capitalize">{lv.leave_type}</span> •{' '}
                        <span className="font-mono">
                          {lv.date_from} → {lv.date_to}
                        </span>
                        {lv.reason ? ` • ${lv.reason}` : ''}
                      </div>
                      <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-400 text-[11px] font-bold capitalize">
                        {lv.approval_status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </main>

        {addTeamModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
            onClick={() => setAddTeamModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-md w-full p-5 sm:p-6 relative shadow-2xl space-y-4"
            >
              <button
                type="button"
                onClick={() => setAddTeamModalOpen(false)}
                aria-label="Close modal"
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <h3 className="text-base font-black">Add Team Member</h3>

              <form onSubmit={handleCreateMember} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    Full Name
                  </label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Ali Hassan"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as StaffRole)}
                    className={inputCls}
                  >
                    <option value="waiter">Waiter</option>
                    <option value="chef">Chef</option>
                    <option value="cashier">Cashier</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    Phone
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+212 6..."
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    Username
                  </label>
                  <input
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. waiter.ali"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    Password
                  </label>
                  <input
                    required
                    type="password"
                    value={passwordPlain}
                    onChange={(e) => setPasswordPlain(e.target.value)}
                    placeholder="••••••••"
                    className={inputCls}
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAddTeamModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingMember}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                  >
                    {savingMember && (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        aria-hidden
                      />
                    )}
                    <span>Save Member</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </SubscriptionGate>
    </div>
  );
}