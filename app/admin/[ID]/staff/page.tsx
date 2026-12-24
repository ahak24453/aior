'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type FormEvent,
  type ChangeEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname, useRouter } from 'next/navigation';
import ExcelJS from 'exceljs';
import {
  Users,
  UserPlus,
  CalendarRange,
  CalendarPlus,
  ClipboardCheck,
  CalendarOff,
  Timer,
  Link2,
  ExternalLink,
  Moon,
  Sun,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Trash2,
  Save,
  Clock,
  Coffee,
  Edit3,
  Check,
  Ban,
  Eye,
  EyeOff,
  Lock,
  ArrowLeft,
  ArrowRight,
  Building2,
  Download,
  Upload,
  FileSpreadsheet,
  Printer,
  Copy,
  Search,
  DatabaseBackup,
  CreditCard,
  LogOut,
  ShieldAlert,
  Camera,
} from 'lucide-react';
import { useI18n } from '@/i18n/provider';
import { normalizeLanguage as normalizeAppLanguage } from '@/i18n/detect';
import type { AppLanguage } from '@/i18n/types';

type StaffRole =
  | 'chef'
  | 'waiter'
  | 'cashier'
  | 'bar'
  | 'hostess'
  | 'manager'
  | 'delivery_driver'
  | 'cleaner';
type AttendanceStatus = 'present' | 'late' | 'absent' | 'off' | 'overtime';
type DayNoteType = 'none' | 'vacation' | 'holiday' | 'day_off';
type LeaveType = 'holiday' | 'vacation';
type ApprovalStatus = 'pending' | 'approved' | 'rejected';
type PreferredLanguage = AppLanguage;
type ExportRangeMode = 'month' | 'next_week' | 'custom';
type ExportFormat = 'pdf' | 'excel';
type TemplateRangeMode =
  | 'current_month'
  | 'next_month'
  | 'current_week'
  | 'next_week';
type ScheduleTabKey = 'current_month' | 'next_month';
type ActiveSection =
  | 'staff'
  | 'current_month'
  | 'next_month'
  | 'attendance'
  | 'leaves'
  | 'overtime';
type WeekDayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

type SubscriptionAccessMode = 'loading' | 'active' | 'grace' | 'locked';

interface SubscriptionStatusState {
  mode: SubscriptionAccessMode;
  expiresAt: string | null;
  graceStartedAt: string | null;
  timezone: string;
  showGraceModal: boolean;
}

interface WorkingDayConfig {
  open?: string;
  close?: string;
  is_open?: boolean;
}

interface RestaurantMeta {
  name: string;
  logo_url: string | null;
  timezone: string;
  preferred_language: PreferredLanguage;
  working_hours?: Partial<Record<WeekDayKey, WorkingDayConfig>> | null;
  subscription_expires_at?: string | null;
  grace_period_started_at?: string | null;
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
  preferred_language?: PreferredLanguage;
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
  late_minutes?: number;
  overtime_minutes?: number;
}

interface ParsedAttendanceMeta {
  breakMinutes: number;
  textNote: string;
  overtimeDecision?: 'approved' | 'declined';
}

interface MonthlyScheduleRow {
  id?: string;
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

interface LeaveHolidayRow {
  id: string;
  restaurant_id: string;
  staff_id: string;
  leave_type: LeaveType;
  date_from: string;
  date_to: string;
  reason: string | null;
  approval_status: ApprovalStatus;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
}

interface MonthDayMeta {
  isoDate: string;
  dayOfMonth: number;
  dayKey: WeekDayKey;
  shortLabel: string;
}

interface CellDraft {
  start_time: string;
  end_time: string;
  is_day_off_or_leave: boolean;
  day_note_type: DayNoteType;
  owner_note: string;
}

interface ApprovedLeaveLock {
  noteType: 'vacation' | 'holiday';
  reason: string;
  dateFrom: string;
  dateTo: string;
}

interface LockedSkipDetail {
  staffId: string;
  staffName: string;
  isoDate: string;
  noteType: 'vacation' | 'holiday';
  reason: string;
  attemptedValue: string;
}

interface AppliedImportDetail {
  staffId: string;
  staffName: string;
  isoDate: string;
  summary: string;
}

type SkippedReasonKind = 'past_or_today' | 'approved_leave' | 'invalid_shift';

interface SkippedImportDetail {
  staffId: string;
  staffName: string;
  isoDate: string;
  reasonKind: SkippedReasonKind;
  attemptedValue: string;
}

interface UploadSummaryModalState {
  appliedCount: number;
  matchedMembersCount: number;
  savedToDb: boolean;
  appliedDetails: AppliedImportDetail[];
  skippedDetails: SkippedImportDetail[];
  lockedDetails: LockedSkipDetail[];
}

interface OvertimeCandidate {
  record: AttendanceRecord;
  staff: StaffMember;
  scheduledEnd: string;
  actualCheckOut: string;
  overtimeMinutes: number;
  decision: 'pending' | 'approved' | 'declined';
}

const ROLE_ORDER: StaffRole[] = [
  'manager',
  'chef',
  'waiter',
  'cashier',
  'bar',
  'hostess',
  'delivery_driver',
  'cleaner',
];

function normalizeStaffRole(role: unknown): StaffRole {
  const raw = String(role || '').trim().toLowerCase();
  if (raw === 'host') return 'hostess';
  if (raw === 'delivery') return 'delivery_driver';
  if ((ROLE_ORDER as string[]).includes(raw)) {
    return raw as StaffRole;
  }
  return 'waiter';
}

function parseTimestampMs(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T00:00:00Z`
    : trimmed;
  const ms = Date.parse(normalized);
  return Number.isNaN(ms) ? null : ms;
}

function formatZonedTimestamp(
  raw: string | null | undefined,
  timeZone: string,
  lang: PreferredLanguage
): string {
  const ms = parseTimestampMs(raw);
  if (ms === null) return '—';
  try {
    return new Intl.DateTimeFormat(getLocaleForLang(lang), {
      timeZone: timeZone || 'Africa/Casablanca',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString();
  }
}

function evaluateRestaurantSubscription(params: {
  expiresAt?: string | null;
  graceStartedAt?: string | null;
  timeZone?: string;
}): Omit<SubscriptionStatusState, 'showGraceModal'> {
  const tz = params.timeZone || 'Africa/Casablanca';
  const nowMs = Date.now();
  const graceMs = parseTimestampMs(params.graceStartedAt);
  const expiresMs = parseTimestampMs(params.expiresAt);

  if (graceMs !== null && nowMs >= graceMs) {
    return {
      mode: 'locked',
      expiresAt: params.expiresAt ?? null,
      graceStartedAt: params.graceStartedAt ?? null,
      timezone: tz,
    };
  }

  if (graceMs !== null || (expiresMs !== null && nowMs >= expiresMs)) {
    return {
      mode: 'grace',
      expiresAt: params.expiresAt ?? null,
      graceStartedAt: params.graceStartedAt ?? null,
      timezone: tz,
    };
  }

  return {
    mode: 'active',
    expiresAt: params.expiresAt ?? null,
    graceStartedAt: params.graceStartedAt ?? null,
    timezone: tz,
  };
}

interface UiCopy {
  pageTitle: string;
  back: string;
  teamPortalLink: string;
  teamPortal: string;
  addTeam: string;
  staffTab: string;
  scheduleSuffix: string;
  addScheduleBtn: string;
  addingScheduleBtn: string;
  scheduleCreatedForAll: string;
  backupModalTitle: string;
  backupModalBody: string;
  backupDownloadSchedule: string;
  backupDownloadAttendancePdf: string;
  backupDownloadAttendanceExcel: string;
  generateNextMonth: string;
  generatingNextMonth: string;
  nextMonthGenerated: string;
  attendanceTab: string;
  leavesTab: string;
  overtimeTab: string;
  overtimeTitle: string;
  overtimeSubtitle: string;
  noOvertime: string;
  scheduledEnd: string;
  actualCheckOut: string;
  extraTime: string;
  approvedExtraHour: string;
  declinedExtraHours: string;
  overtimeApprovedMsg: string;
  overtimeDeclinedMsg: string;
  overtimeDecisionApproved: string;
  overtimeDecisionDeclined: string;
  overtimeDecisionPending: string;
  overtimeUpdateFailedError: string;
  statusPresent: string;
  statusLate: string;
  statusAbsent: string;
  statusOff: string;
  statusOvertime: string;
  loading: string;
  teamMembers: string;
  searchStaffPlaceholder: string;
  noStaff: string;
  staffId: string;
  copyId: string;
  idCopied: string;
  role: string;
  username: string;
  password: string;
  phoneNumber: string;
  active: string;
  inactive: string;
  edit: string;
  remove: string;
  confirmRemove: string;
  showPassword: string;
  hidePassword: string;
  scheduleHint: string;
  downloadTemplate: string;
  uploadSchedule: string;
  uploadingSchedule: string;
  templateModalTitle: string;
  templateCurrentWeek: string;
  templateNextWeek: string;
  downloadSchedule: string;
  saveMonthlySchedule: string;
  saveScheduleReminder: string;
  pastOrTodayLockedMsg: string;
  name: string;
  start: string;
  finish: string;
  attendanceTitle: string;
  attendanceHint: string;
  downloadPdf: string;
  downloadExcel: string;
  allStaff: string;
  days: string;
  late: string;
  early: string;
  hours: string;
  dayOffOrLeaveCol: string;
  yesLabel: string;
  noLabel: string;
  leavesTitle: string;
  leavesHint: string;
  all: string;
  pending: string;
  approved: string;
  rejected: string;
  vacation: string;
  holiday: string;
  addRequest: string;
  reasonPlaceholder: string;
  approve: string;
  reject: string;
  status: string;
  noLeaves: string;
  editMember: string;
  fullName: string;
  activeAccount: string;
  cancel: string;
  updateMember: string;
  saveMember: string;
  saveAttendance: string;
  checkIn: string;
  checkOut: string;
  breakMin: string;
  note: string;
  dayOffRed: string;
  leaveType: string;
  dayOffOption: string;
  vacationOption: string;
  holidayOption: string;
  apply: string;
  copied: string;
  copyFailed: string;
  savedSchedule: string;
  previousMonthPurged: string;
  leaveApprovedSynced: string;
  leaveRejected: string;
  leaveSaved: string;
  memberAdded: string;
  memberUpdated: string;
  memberDeleted: string;
  attendanceSaved: string;
  exportTitle: string;
  exportRange: string;
  exportRoles: string;
  exportAllRoles: string;
  exportFullMonth: string;
  exportNextWeek: string;
  exportCustom: string;
  exportFrom: string;
  exportTo: string;
  exportFormat: string;
  exportAction: string;
  exportSuccess: string;
  popupBlocked: string;
  printedAt: string;
  reportScheduleTitle: string;
  reportAttendanceTitle: string;
  uploadModalTitle: string;
  uploadAppliedCardTitle: string;
  uploadFailedCardTitle: string;
  uploadNoApplied: string;
  uploadReasonPastOrToday: string;
  uploadReasonApprovedLeave: string;
  uploadReasonInvalidShift: string;
  uploadLockedListTitle: string;
  uploadNoLocked: string;
  close: string;
  excelNoticesTitle: string;
  excelNoticeSubtitle: string;
  excelNoLeavesInRange: string;
  excelStaffHasLeave: string;
  excelReasonPrefix: string;
  excelSyncedBadge: string;
  excelFileReadError: string;
  excelSheetError: string;
  excelHeaderError: string;
  excelExportError: string;
  missingSupabaseError: string;
  loadFailedError: string;
  endAfterStartError: string;
  requiredStaffFieldsError: string;
  saveScheduleFailedError: string;
  saveLeaveFailedError: string;
  updateLeaveFailedError: string;
  addMemberFailedError: string;
  updateMemberFailedError: string;
  deleteMemberFailedError: string;
  saveAttendanceFailedError: string;
  invalidDateRangeError: string;
  dayLabel: string;
  dateLabel: string;
  toggleThemeAria: string;
  sectionsNavAria: string;
  filterAttendanceAria: string;
  roleChef: string;
  roleWaiter: string;
  roleCashier: string;
  roleBar: string;
  roleManager: string;
  roleDelivery: string;
  roleCleaner: string;
  roleHostess: string;
  graceTitle: string;
  graceFreezeWarning: string;
  subscriptionExpiresLabel: string;
  graceStartedLabel: string;
  timezoneLabel: string;
  continueBtn: string;
  paymentBtn: string;
  paymentPageBtn: string;
  logoutBtn: string;
  lockedTitle: string;
  lockedDesc: string;
  paymentScreenshotHint: string;
}

const UI_COPY: Record<PreferredLanguage, UiCopy> = {
  ar: {
    pageTitle: 'إدارة الموظفين',
    back: 'رجوع',
    teamPortalLink: 'نسخ رابط بوابة الفريق',
    teamPortal: 'بوابة الفريق',
    addTeam: 'إضافة عضو فريق',
    staffTab: 'إدارة الموظفين',
    scheduleSuffix: 'الجدول',
    addScheduleBtn: 'Add Schedule',
    addingScheduleBtn: 'جاري إنشاء الجدول...',
    scheduleCreatedForAll:
      'تم إنشاء جدول كامل في قاعدة البيانات لجميع الموظفين التابعين للمطعم.',
    backupModalTitle: 'تنبيه النسخ الاحتياطي الشهري (Backup)',
    backupModalBody:
      'تنبيه مهم: بعد اليوم الثامن من كل شهر يتم حذف بيانات الشهر السابق تلقائياً من قاعدة البيانات، فمن الواجب أن يكون لديك نسخة احتياطية (Backup) للجدول والحضور.',
    backupDownloadSchedule: 'تحميل Schedule (Excel)',
    backupDownloadAttendancePdf: 'تحميل Attendance (PDF)',
    backupDownloadAttendanceExcel: 'تحميل Attendance (Excel)',
    generateNextMonth: 'إنشاء جدول الشهر القادم',
    generatingNextMonth: 'جاري إنشاء الجدول...',
    nextMonthGenerated:
      'تم إنشاء جدول الشهر القادم لجميع الموظفين في قاعدة البيانات.',
    attendanceTab: 'الحضور',
    leavesTab: 'الإجازات والعطل',
    overtimeTab: 'اعتماد الوقت الإضافي',
    overtimeTitle: 'اعتماد الوقت الإضافي',
    overtimeSubtitle:
      'الموظفون والأيام التي تجاوز فيها وقت الخروج نهاية المناوبة المبرمجة.',
    noOvertime: 'لا توجد سجلات وقت إضافي بانتظار المراجعة.',
    scheduledEnd: 'نهاية المناوبة المبرمجة',
    actualCheckOut: 'وقت الخروج الفعلي',
    extraTime: 'الوقت الإضافي',
    approvedExtraHour: 'اعتماد الساعة الإضافية',
    declinedExtraHours: 'رفض الساعات الإضافية',
    overtimeApprovedMsg: 'تم اعتماد الوقت الإضافي دون تعديل وقت الخروج.',
    overtimeDeclinedMsg:
      'تم رفض الوقت الإضافي وإرجاع وقت الخروج إلى نهاية المناوبة المبرمجة.',
    overtimeDecisionApproved: 'معتمد',
    overtimeDecisionDeclined: 'مرفوض',
    overtimeDecisionPending: 'بانتظار القرار',
    overtimeUpdateFailedError: 'تعذر تحديث حالة الوقت الإضافي.',
    statusPresent: 'حاضر',
    statusLate: 'متأخر',
    statusAbsent: 'غائب',
    statusOff: 'راحة',
    statusOvertime: 'وقت إضافي',
    loading: 'جاري تحميل السجلات...',
    teamMembers: 'أعضاء الفريق',
    searchStaffPlaceholder: 'ابحث عن موظف (الاسم، الدور، المستخدم...)',
    noStaff: 'لا يوجد موظفون مطابقون.',
    staffId: 'معرف الموظف',
    copyId: 'نسخ المعرف',
    idCopied: 'تم نسخ معرف الموظف.',
    role: 'الدور',
    username: 'اسم المستخدم',
    password: 'كلمة المرور',
    phoneNumber: 'رقم الهاتف',
    active: 'نشط',
    inactive: 'غير نشط',
    edit: 'تعديل',
    remove: 'حذف',
    confirmRemove: 'هل أنت متأكد من حذف هذا الموظف؟',
    showPassword: 'إظهار كلمة المرور',
    hidePassword: 'إخفاء كلمة المرور',
    scheduleHint: '',
    downloadTemplate: 'تحميل قالب إكسل',
    uploadSchedule: 'رفع الجدول',
    uploadingSchedule: 'جاري الاستيراد والحفظ...',
    templateModalTitle: 'تحميل قالب إكسل',
    templateCurrentWeek: 'الأسبوع الحالي (الإثنين ← الأحد)',
    templateNextWeek: 'الأسبوع المقبل (الإثنين ← الأحد)',
    downloadSchedule: 'تحميل الجدول',
    saveMonthlySchedule: 'حفظ الجدول',
    saveScheduleReminder: 'بعد التحديثات، يجب الضغط على زر حفظ الجدول.',
    pastOrTodayLockedMsg:
      'لا يمكن تعديل أيام سابقة أو اليوم؛ التعديلات مسموحة للأيام القادمة فقط.',
    name: 'الاسم',
    start: 'البداية',
    finish: 'النهاية',
    attendanceTitle: 'حضور الشهر',
    attendanceHint: '',
    downloadPdf: 'تصدير PDF',
    downloadExcel: 'تصدير إكسل',
    allStaff: 'كل الموظفين',
    days: 'أيام',
    late: 'تأخير',
    early: 'مبكر',
    hours: 'الساعات',
    dayOffOrLeaveCol: 'راحة / إجازة',
    yesLabel: 'نعم',
    noLabel: 'لا',
    leavesTitle: 'الإجازات والعطل (قيد الانتظار)',
    leavesHint: 'يتم عرض الطلبات ذات الحالة قيد الانتظار حصراً.',
    all: 'الكل',
    pending: 'قيد الانتظار',
    approved: 'مقبول',
    rejected: 'مرفوض',
    vacation: 'إجازة',
    holiday: 'عطلة',
    addRequest: 'إضافة طلب',
    reasonPlaceholder: 'السبب (اختياري)',
    approve: 'قبول',
    reject: 'رفض',
    status: 'الحالة',
    noLeaves: 'لا توجد إجازات أو عطل قيد الانتظار حالياً.',
    editMember: 'تعديل بيانات الموظف',
    fullName: 'الاسم الكامل',
    activeAccount: 'حساب نشط',
    cancel: 'إلغاء',
    updateMember: 'تحديث الموظف',
    saveMember: 'حفظ الموظف',
    saveAttendance: 'حفظ الحضور',
    checkIn: 'وقت الدخول',
    checkOut: 'وقت الخروج',
    breakMin: 'مدة الاستراحة (دقائق)',
    note: 'ملاحظة',
    dayOffRed: 'يوم راحة / إجازة (أحمر)',
    leaveType: 'نوع الإجازة / الراحة',
    dayOffOption: 'راحة',
    vacationOption: 'إجازة',
    holidayOption: 'عطلة',
    apply: 'تطبيق',
    copied: 'تم نسخ رابط بوابة الفريق.',
    copyFailed: 'تعذر نسخ الرابط.',
    savedSchedule: 'تم حفظ الجدول الكامل.',
    previousMonthPurged:
      'تم حذف جدول الشهر السابق تلقائياً (ابتداءً من اليوم 8).',
    leaveApprovedSynced: 'تم قبول الطلب ومزامنته مع الجدول الشهري.',
    leaveRejected: 'تم رفض الطلب.',
    leaveSaved: 'تم حفظ الطلب بنجاح.',
    memberAdded: 'تمت إضافة الموظف وإنشاء جدوله تلقائياً.',
    memberUpdated: 'تم تحديث بيانات الموظف.',
    memberDeleted: 'تم حذف الموظف.',
    attendanceSaved: 'تم حفظ سجل الحضور.',
    exportTitle: 'تحميل الجدول (PDF)',
    exportRange: 'نطاق الفترة',
    exportRoles: 'الفئات / الأدوار',
    exportAllRoles: 'الكل',
    exportFullMonth: 'الشهر الكامل',
    exportNextWeek: 'الأسبوع المقبل (الإثنين ← الأحد)',
    exportCustom: 'مخصص (من تاريخ إلى تاريخ)',
    exportFrom: 'من تاريخ',
    exportTo: 'إلى تاريخ',
    exportFormat: 'صيغة الملف',
    exportAction: 'تحميل PDF',
    exportSuccess: 'تم تجهيز التقرير بنجاح.',
    popupBlocked: 'يرجى السماح بالنوافذ المنبثقة لطباعة/تصدير PDF.',
    printedAt: 'وقت الطبع',
    reportScheduleTitle: 'الجدول',
    reportAttendanceTitle: 'تقرير الحضور الشهري',
    uploadModalTitle: 'تقرير استيراد الجدول من إكسل',
    uploadAppliedCardTitle: 'التحديثات التي تمت',
    uploadFailedCardTitle: 'التحديثات التي لم تتم',
    uploadNoApplied: 'لم يتم تطبيق أي تحديثات جديدة.',
    uploadReasonPastOrToday: 'الأيام الماضية أو اليوم مقفولة للتعديل',
    uploadReasonApprovedLeave: 'مقفول بسبب إجازة أو عطلة معتمدة',
    uploadReasonInvalidShift: 'صيغة أوقات المناوبة غير صالحة',
    uploadLockedListTitle: 'Approved Leaves / Holidays',
    uploadNoLocked: 'لا توجد إجازات أو عطل معتمدة متعارضة.',
    close: 'إغلاق',
    excelNoticesTitle: 'إشعارات العطل والإجازات المعتمدة',
    excelNoticeSubtitle:
      'يرجى مراعاة الأيام التالية عند تعديل الجدول لأنها مقفولة بموجب طلبات معتمدة:',
    excelNoLeavesInRange: 'لا توجد إجازات أو عطل معتمدة ضمن هذا النطاق.',
    excelStaffHasLeave: 'الموظف لديه',
    excelReasonPrefix: 'السبب',
    excelSyncedBadge: 'العطل والإجازات المعتمدة مدمجة',
    excelFileReadError: 'تعذر قراءة ملف إكسل.',
    excelSheetError: 'الملف لا يحتوي على ورقة عمل صالحة.',
    excelHeaderError: 'تعذر التعرف على رؤوس الأعمدة أو التواريخ في ملف إكسل.',
    excelExportError: 'تعذر توليد ملف إكسل.',
    missingSupabaseError: 'إعدادات قاعدة البيانات غير متوفرة.',
    loadFailedError: 'تعذر تحميل بيانات الموظفين.',
    endAfterStartError: 'يجب أن يكون وقت النهاية بعد وقت البداية.',
    requiredStaffFieldsError:
      'يرجى إدخال الاسم الكامل واسم المستخدم وكلمة المرور.',
    saveScheduleFailedError: 'تعذر حفظ الجدول الشهري.',
    saveLeaveFailedError: 'تعذر حفظ الطلب.',
    updateLeaveFailedError: 'تعذر تحديث حالة الطلب.',
    addMemberFailedError: 'تعذر إضافة الموظف.',
    updateMemberFailedError: 'تعذر تحديث بيانات الموظف.',
    deleteMemberFailedError: 'تعذر حذف الموظف.',
    saveAttendanceFailedError: 'تعذر حفظ سجل الحضور.',
    invalidDateRangeError: 'نطاق التاريخ المخصص غير صالح.',
    dayLabel: 'اليوم',
    dateLabel: 'التاريخ',
    toggleThemeAria: 'تبديل المظهر',
    sectionsNavAria: 'الأقسام',
    filterAttendanceAria: 'تصفية الحضور حسب الموظف',
    roleChef: 'طاهٍ',
    roleWaiter: 'نادل',
    roleCashier: 'أمين صندوق',
    roleBar: 'باريستا / بار',
    roleManager: 'مدير',
    roleDelivery: 'سائق توصيل',
    roleCleaner: 'عامل نظافة',
    roleHostess: 'مضيفة / استقبال',
    graceTitle: 'تنبيه فترة السماح للاشتراك',
    graceFreezeWarning:
      'تحذير التجميد: اشتراك المطعم في فترة السماح وسيتم تجميد الحساب وقفل لوحة الإدارة بالكامل عند الوصول إلى موعد بدء التجميد.',
    subscriptionExpiresLabel: 'تاريخ انتهاء الاشتراك',
    graceStartedLabel: 'موعد بدء التجميد / فترة السماح',
    timezoneLabel: 'المنطقة الزمنية للمطعم',
    continueBtn: 'Continue',
    paymentBtn: 'Payment',
    paymentPageBtn: 'Payment Page',
    logoutBtn: 'Logout',
    lockedTitle: 'تم تجميد الاشتراك وقفل الصفحة',
    lockedDesc:
      'تم الوصول إلى موعد بدء فترة السماح أو تجاوزه حسب توقيت المطعم. يرجى إتمام الدفع عبر صفحة الدفع لإعادة تفعيل الحساب.',
    paymentScreenshotHint:
      'في صفحة الدفع، يرجى إرفاق لقطة شاشة واضحة لإيصال أو تأكيد الدفع (Payment Screenshot) ليتم مراجعتها وتفعيل الاشتراك.',
  },
  en: {
    pageTitle: 'Staff Management',
    back: 'Back',
    teamPortalLink: 'Copy Team Portal Link',
    teamPortal: 'Team Portal',
    addTeam: 'Add Team Member',
    staffTab: 'Staff Management',
    scheduleSuffix: 'Schedule',
    addScheduleBtn: 'Add Schedule',
    addingScheduleBtn: 'Creating Schedule...',
    scheduleCreatedForAll:
      'Full schedule created in the database for all staff in this restaurant.',
    backupModalTitle: 'Monthly Backup Reminder',
    backupModalBody:
      'Important: After the 8th of every month, previous month data is automatically deleted from the database, so you must keep a backup of your Schedule and Attendance.',
    backupDownloadSchedule: 'Download Schedule (Excel)',
    backupDownloadAttendancePdf: 'Download Attendance (PDF)',
    backupDownloadAttendanceExcel: 'Download Attendance (Excel)',
    generateNextMonth: 'Generate Next Month Schedule',
    generatingNextMonth: 'Generating...',
    nextMonthGenerated:
      'Next month schedule created for all staff in the database.',
    attendanceTab: 'Attendance',
    leavesTab: 'Leaves & Holidays',
    overtimeTab: 'Extra time Approval',
    overtimeTitle: 'Extra time Approval',
    overtimeSubtitle:
      'Staff and dates where check-out exceeded the scheduled shift end.',
    noOvertime: 'No overtime records pending review.',
    scheduledEnd: 'Scheduled End',
    actualCheckOut: 'Actual Check-out',
    extraTime: 'Extra Time',
    approvedExtraHour: 'Approved extra hour',
    declinedExtraHours: 'Declined extra hours',
    overtimeApprovedMsg: 'Extra time approved without changing check-out.',
    overtimeDeclinedMsg:
      'Extra time declined and check-out reset to scheduled end.',
    overtimeDecisionApproved: 'Approved',
    overtimeDecisionDeclined: 'Declined',
    overtimeDecisionPending: 'Pending decision',
    overtimeUpdateFailedError: 'Failed to update overtime status.',
    statusPresent: 'Present',
    statusLate: 'Late',
    statusAbsent: 'Absent',
    statusOff: 'Off',
    statusOvertime: 'Overtime',
    loading: 'Loading records...',
    teamMembers: 'Team Members',
    searchStaffPlaceholder: 'Search staff (name, role, username...)',
    noStaff: 'No matching staff members.',
    staffId: 'Staff ID',
    copyId: 'Copy ID',
    idCopied: 'Staff ID copied.',
    role: 'Role',
    username: 'Username',
    password: 'Password',
    phoneNumber: 'Phone number',
    active: 'Active',
    inactive: 'Inactive',
    edit: 'Edit',
    remove: 'Remove',
    confirmRemove: 'Are you sure you want to remove this staff member?',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    scheduleHint: '',
    downloadTemplate: 'Download Excel Template',
    uploadSchedule: 'Upload Schedule',
    uploadingSchedule: 'Importing & saving...',
    templateModalTitle: 'Download Excel Template',
    templateCurrentWeek: 'Current Week (Mon → Sun)',
    templateNextWeek: 'Next Week (Mon → Sun)',
    downloadSchedule: 'Download Schedule',
    saveMonthlySchedule: 'Save Schedule',
    saveScheduleReminder:
      'After updating the schedule, please click Save Schedule.',
    pastOrTodayLockedMsg:
      'Past dates and today cannot be modified; changes are allowed for upcoming days only.',
    name: 'Name',
    start: 'Start',
    finish: 'Finish',
    attendanceTitle: 'Monthly Attendance',
    attendanceHint: '',
    downloadPdf: 'Download PDF',
    downloadExcel: 'Download Excel',
    allStaff: 'All Staff',
    days: 'Days',
    late: 'Late',
    early: 'Early',
    hours: 'Hours',
    dayOffOrLeaveCol: 'Day Off / Leave',
    yesLabel: 'Yes',
    noLabel: 'No',
    leavesTitle: 'Leaves & Holidays (Pending)',
    leavesHint: 'Showing pending requests exclusively.',
    all: 'All',
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    vacation: 'Vacation',
    holiday: 'Holiday',
    addRequest: 'Add Request',
    reasonPlaceholder: 'Reason (optional)',
    approve: 'Approve',
    reject: 'Reject',
    status: 'Status',
    noLeaves: 'No pending leaves or holidays.',
    editMember: 'Edit Team Member',
    fullName: 'Full Name',
    activeAccount: 'Active account',
    cancel: 'Cancel',
    updateMember: 'Update Member',
    saveMember: 'Save Member',
    saveAttendance: 'Save Attendance',
    checkIn: 'Check-in',
    checkOut: 'Check-out',
    breakMin: 'Break Duration (minutes)',
    note: 'Note',
    dayOffRed: 'Day Off / Leave (Red)',
    leaveType: 'Leave / Day Off Type',
    dayOffOption: 'Day Off',
    vacationOption: 'Vacation',
    holidayOption: 'Holiday',
    apply: 'Apply',
    copied: 'Team Portal Link copied.',
    copyFailed: 'Could not copy link.',
    savedSchedule: 'Full schedule saved.',
    previousMonthPurged:
      'Previous month schedule automatically purged (Day 8+).',
    leaveApprovedSynced: 'Leave approved and synced to Monthly Schedule.',
    leaveRejected: 'Leave request rejected.',
    leaveSaved: 'Leave request saved.',
    memberAdded: 'Team member added and schedule created automatically.',
    memberUpdated: 'Team member updated successfully.',
    memberDeleted: 'Team member deleted.',
    attendanceSaved: 'Attendance record saved.',
    exportTitle: 'Download Schedule (PDF)',
    exportRange: 'Date Range',
    exportRoles: 'Roles / Categories',
    exportAllRoles: 'All',
    exportFullMonth: 'Full Month',
    exportNextWeek: 'Next Week (Mon → Sun)',
    exportCustom: 'Custom (From → To)',
    exportFrom: 'From',
    exportTo: 'To',
    exportFormat: 'File Format',
    exportAction: 'Download PDF',
    exportSuccess: 'Report generated successfully.',
    popupBlocked: 'Please allow pop-ups to print or export PDF.',
    printedAt: 'Printed At',
    reportScheduleTitle: 'Schedule',
    reportAttendanceTitle: 'Monthly Attendance Report',
    uploadModalTitle: 'Excel Schedule Import Report',
    uploadAppliedCardTitle: 'Updates Applied',
    uploadFailedCardTitle: 'Updates Not Applied',
    uploadNoApplied: 'No updates were applied.',
    uploadReasonPastOrToday: 'Past dates and today are locked for editing',
    uploadReasonApprovedLeave: 'Locked by an approved leave or holiday',
    uploadReasonInvalidShift: 'Invalid shift time format',
    uploadLockedListTitle: 'Approved Leaves / Holidays',
    uploadNoLocked: 'No conflicting approved leaves or holidays.',
    close: 'Close',
    excelNoticesTitle: 'Approved Leaves & Holidays Notices',
    excelNoticeSubtitle:
      'Please note that these dates are locked by approved leave/holiday requests:',
    excelNoLeavesInRange: 'No approved leaves or holidays in this range.',
    excelStaffHasLeave: 'Staff has',
    excelReasonPrefix: 'Reason',
    excelSyncedBadge: 'Approved Leaves & Holidays Synced',
    excelFileReadError: 'Failed to read Excel file.',
    excelSheetError: 'Workbook does not contain a valid worksheet.',
    excelHeaderError:
      'Could not detect column headers or dates in Excel file.',
    excelExportError: 'Failed to generate Excel file.',
    missingSupabaseError: 'Database environment variables are missing.',
    loadFailedError: 'Failed to load staff data.',
    endAfterStartError: 'End time must be later than start time.',
    requiredStaffFieldsError:
      'Please fill full name, username, and password.',
    saveScheduleFailedError: 'Failed to save monthly schedule.',
    saveLeaveFailedError: 'Failed to save leave.',
    updateLeaveFailedError: 'Failed to update leave status.',
    addMemberFailedError: 'Failed to add team member.',
    updateMemberFailedError: 'Failed to update team member.',
    deleteMemberFailedError: 'Failed to delete member.',
    saveAttendanceFailedError: 'Failed to save attendance.',
    invalidDateRangeError: 'Invalid custom date range.',
    dayLabel: 'Day',
    dateLabel: 'Date',
    toggleThemeAria: 'Toggle theme',
    sectionsNavAria: 'Sections',
    filterAttendanceAria: 'Filter attendance by staff',
    roleChef: 'Chef',
    roleWaiter: 'Waiter',
    roleCashier: 'Cashier',
    roleBar: 'Bar',
    roleManager: 'Manager',
    roleDelivery: 'Delivery Driver',
    roleCleaner: 'Cleaner',
    roleHostess: 'Hostess',
    graceTitle: 'Subscription Grace Period Notice',
    graceFreezeWarning:
      'Freeze warning: The restaurant subscription is in its grace period and will be frozen/locked once the grace period start date is reached.',
    subscriptionExpiresLabel: 'Subscription Expires At',
    graceStartedLabel: 'Grace Period / Freeze Date',
    timezoneLabel: 'Restaurant Timezone',
    continueBtn: 'Continue',
    paymentBtn: 'Payment',
    paymentPageBtn: 'Payment Page',
    logoutBtn: 'Logout',
    lockedTitle: 'Subscription Frozen & Page Locked',
    lockedDesc:
      'The grace period start date has been reached or passed according to the restaurant timezone. Please complete payment on the Payment Page to restore access.',
    paymentScreenshotHint:
      'On the Payment Page, please attach a clear payment screenshot/receipt so your subscription can be reviewed and reactivated.',
  },
  fr: {
    pageTitle: 'Gestion du personnel',
    back: 'Retour',
    teamPortalLink: 'Copier le lien du portail',
    teamPortal: 'Portail équipe',
    addTeam: 'Ajouter un membre',
    staffTab: 'Personnel',
    scheduleSuffix: 'Planning',
    addScheduleBtn: 'Add Schedule',
    addingScheduleBtn: 'Création du planning...',
    scheduleCreatedForAll:
      'Planning complet créé dans la base pour tout le personnel du restaurant.',
    backupModalTitle: 'Rappel de sauvegarde mensuelle (Backup)',
    backupModalBody:
      'Important : après le 8 de chaque mois, les données du mois précédent sont supprimées automatiquement de la base ; gardez une sauvegarde du planning et de la présence.',
    backupDownloadSchedule: 'Télécharger Schedule (Excel)',
    backupDownloadAttendancePdf: 'Télécharger Attendance (PDF)',
    backupDownloadAttendanceExcel: 'Télécharger Attendance (Excel)',
    generateNextMonth: 'Générer planning mois prochain',
    generatingNextMonth: 'Génération...',
    nextMonthGenerated:
      'Planning du mois prochain créé pour tout le personnel.',
    attendanceTab: 'Présence',
    leavesTab: 'Congés & Jours fériés',
    overtimeTab: 'Validation heures sup',
    overtimeTitle: 'Validation des heures supplémentaires',
    overtimeSubtitle:
      'Employés et dates où le départ a dépassé la fin prévue.',
    noOvertime: 'Aucun dépassement d’horaire en attente.',
    scheduledEnd: 'Fin prévue',
    actualCheckOut: 'Départ réel',
    extraTime: 'Temps sup',
    approvedExtraHour: 'Heure sup approuvée',
    declinedExtraHours: 'Heures sup refusées',
    overtimeApprovedMsg:
      'Heure supplémentaire approuvée sans modifier le départ.',
    overtimeDeclinedMsg:
      'Heures supplémentaires refusées et départ réinitialisé.',
    overtimeDecisionApproved: 'Approuvé',
    overtimeDecisionDeclined: 'Refusé',
    overtimeDecisionPending: 'En attente',
    overtimeUpdateFailedError: 'Échec de la mise à jour des heures sup.',
    statusPresent: 'Présent',
    statusLate: 'En retard',
    statusAbsent: 'Absent',
    statusOff: 'Repos',
    statusOvertime: 'Heures sup',
    loading: 'Chargement...',
    teamMembers: 'Membres de l’équipe',
    searchStaffPlaceholder: 'Rechercher un membre...',
    noStaff: 'Aucun membre correspondant.',
    staffId: 'ID employé',
    copyId: 'Copier ID',
    idCopied: 'ID copié.',
    role: 'Rôle',
    username: 'Identifiant',
    password: 'Mot de passe',
    phoneNumber: 'Téléphone',
    active: 'Actif',
    inactive: 'Inactif',
    edit: 'Modifier',
    remove: 'Supprimer',
    confirmRemove: 'Supprimer ce membre de l’équipe ?',
    showPassword: 'Afficher le mot de passe',
    hidePassword: 'Masquer le mot de passe',
    scheduleHint: '',
    downloadTemplate: 'Télécharger modèle Excel',
    uploadSchedule: 'Importer planning',
    uploadingSchedule: 'Import et sauvegarde...',
    templateModalTitle: 'Télécharger modèle Excel',
    templateCurrentWeek: 'Semaine actuelle (Lun → Dim)',
    templateNextWeek: 'Semaine prochaine (Lun → Dim)',
    downloadSchedule: 'Télécharger planning',
    saveMonthlySchedule: 'Enregistrer le planning',
    saveScheduleReminder:
      'Après les mises à jour, veuillez cliquer sur Enregistrer le planning.',
    pastOrTodayLockedMsg:
      'Les jours passés et aujourd’hui ne peuvent pas être modifiés ; seules les dates futures sont autorisées.',
    name: 'Nom',
    start: 'Début',
    finish: 'Fin',
    attendanceTitle: 'Présence mensuelle',
    attendanceHint: '',
    downloadPdf: 'Télécharger PDF',
    downloadExcel: 'Télécharger Excel',
    allStaff: 'Tout le personnel',
    days: 'Jours',
    late: 'Retard',
    early: 'Départ',
    hours: 'Heures',
    dayOffOrLeaveCol: 'Repos / Congé',
    yesLabel: 'Oui',
    noLabel: 'Non',
    leavesTitle: 'Congés & Jours fériés (En attente)',
    leavesHint: 'Affichage des demandes en attente uniquement.',
    all: 'Tous',
    pending: 'En attente',
    approved: 'Approuvé',
    rejected: 'Refusé',
    vacation: 'Congé',
    holiday: 'Jour férié',
    addRequest: 'Ajouter',
    reasonPlaceholder: 'Motif (optionnel)',
    approve: 'Approuver',
    reject: 'Refuser',
    status: 'Statut',
    noLeaves: 'Aucune demande en attente.',
    editMember: 'Modifier le membre',
    fullName: 'Nom complet',
    activeAccount: 'Compte actif',
    cancel: 'Annuler',
    updateMember: 'Mettre à jour',
    saveMember: 'Enregistrer',
    saveAttendance: 'Enregistrer présence',
    checkIn: 'Arrivée',
    checkOut: 'Départ',
    breakMin: 'Pause (minutes)',
    note: 'Note',
    dayOffRed: 'Repos / Congé (Rouge)',
    leaveType: 'Type de congé',
    dayOffOption: 'Repos',
    vacationOption: 'Congé',
    holidayOption: 'Jour férié',
    apply: 'Appliquer',
    copied: 'Lien copié.',
    copyFailed: 'Impossible de copier le lien.',
    savedSchedule: 'Planning enregistré.',
    previousMonthPurged:
      'Planning du mois précédent supprimé automatiquement (Jour 8+).',
    leaveApprovedSynced: 'Congé approuvé et synchronisé.',
    leaveRejected: 'Demande refusée.',
    leaveSaved: 'Demande enregistrée.',
    memberAdded: 'Membre ajouté et planning créé automatiquement.',
    memberUpdated: 'Membre mis à jour.',
    memberDeleted: 'Membre supprimé.',
    attendanceSaved: 'Présence enregistrée.',
    exportTitle: 'Télécharger planning (PDF)',
    exportRange: 'Période',
    exportRoles: 'Rôles',
    exportAllRoles: 'Tous',
    exportFullMonth: 'Mois complet',
    exportNextWeek: 'Semaine prochaine (Lun → Dim)',
    exportCustom: 'Personnalisé',
    exportFrom: 'Du',
    exportTo: 'Au',
    exportFormat: 'Format',
    exportAction: 'Télécharger PDF',
    exportSuccess: 'Rapport généré.',
    popupBlocked: 'Autorisez les pop-ups pour exporter PDF.',
    printedAt: 'Imprimé le',
    reportScheduleTitle: 'Planning',
    reportAttendanceTitle: 'Rapport Présence Mensuelle',
    uploadModalTitle: 'Rapport d’import Excel',
    uploadAppliedCardTitle: 'Mises à jour appliquées',
    uploadFailedCardTitle: 'Mises à jour non appliquées',
    uploadNoApplied: 'Aucune mise à jour appliquée.',
    uploadReasonPastOrToday:
      'Les jours passés et aujourd’hui sont verrouillés',
    uploadReasonApprovedLeave:
      'Verrouillé par un congé ou jour férié approuvé',
    uploadReasonInvalidShift: 'Format d’horaire invalide',
    uploadLockedListTitle: 'Approved Leaves / Holidays',
    uploadNoLocked: 'Aucun congé ou jour férié approuvé en conflit.',
    close: 'Fermer',
    excelNoticesTitle: 'Avis congés & jours fériés approuvés',
    excelNoticeSubtitle:
      'Ces dates sont verrouillées par des demandes approuvées :',
    excelNoLeavesInRange:
      'Aucun congé ou jour férié approuvé dans cette plage.',
    excelStaffHasLeave: 'L’employé a',
    excelReasonPrefix: 'Motif',
    excelSyncedBadge: 'Congés & Jours fériés synchronisés',
    excelFileReadError: 'Impossible de lire le fichier Excel.',
    excelSheetError: 'Le classeur ne contient pas de feuille valide.',
    excelHeaderError:
      'Impossible de détecter les en-têtes ou dates dans Excel.',
    excelExportError: 'Impossible de générer le fichier Excel.',
    missingSupabaseError: 'Variables de base de données manquantes.',
    loadFailedError: 'Échec du chargement du personnel.',
    endAfterStartError:
      'L’heure de fin doit être après l’heure de début.',
    requiredStaffFieldsError:
      'Veuillez remplir le nom, l’identifiant et le mot de passe.',
    saveScheduleFailedError: 'Échec de l’enregistrement du planning.',
    saveLeaveFailedError: 'Échec de l’enregistrement de la demande.',
    updateLeaveFailedError: 'Échec de la mise à jour de la demande.',
    addMemberFailedError: 'Échec de l’ajout du membre.',
    updateMemberFailedError: 'Échec de la mise à jour du membre.',
    deleteMemberFailedError: 'Échec de la suppression du membre.',
    saveAttendanceFailedError: 'Échec de l’enregistrement de la présence.',
    invalidDateRangeError: 'Plage de dates personnalisée invalide.',
    dayLabel: 'Jour',
    dateLabel: 'Date',
    toggleThemeAria: 'Changer le thème',
    sectionsNavAria: 'Sections',
    filterAttendanceAria: 'Filtrer la présence par employé',
    roleChef: 'Chef',
    roleWaiter: 'Serveur',
    roleCashier: 'Caissier',
    roleBar: 'Bar',
    roleManager: 'Manager',
    roleDelivery: 'Livreur',
    roleCleaner: 'Agent d’entretien',
    roleHostess: 'Hôtesse / Accueil',
    graceTitle: 'Avis de période de grâce',
    graceFreezeWarning:
      'Avertissement de gel : l’abonnement est en période de grâce et sera verrouillé à la date de début de grâce.',
    subscriptionExpiresLabel: 'Expiration de l’abonnement',
    graceStartedLabel: 'Début de période de grâce / gel',
    timezoneLabel: 'Fuseau horaire',
    continueBtn: 'Continue',
    paymentBtn: 'Payment',
    paymentPageBtn: 'Payment Page',
    logoutBtn: 'Logout',
    lockedTitle: 'Abonnement gelé et page verrouillée',
    lockedDesc:
      'La date de début de période de grâce est atteinte ou dépassée. Veuillez effectuer le paiement sur la page de paiement.',
    paymentScreenshotHint:
      'Sur la page de paiement, veuillez joindre une capture d’écran claire du paiement pour validation.',
  },
  es: {
    pageTitle: 'Gestión de personal',
    back: 'Volver',
    teamPortalLink: 'Copiar enlace del portal',
    teamPortal: 'Portal equipo',
    addTeam: 'Añadir miembro',
    staffTab: 'Personal',
    scheduleSuffix: 'Horario',
    addScheduleBtn: 'Add Schedule',
    addingScheduleBtn: 'Creando horario...',
    scheduleCreatedForAll:
      'Horario completo creado en la base de datos para todo el personal.',
    backupModalTitle: 'Recordatorio de copia de seguridad (Backup)',
    backupModalBody:
      'Importante: después del día 8 de cada mes los datos del mes anterior se eliminan automáticamente de la base de datos; ten una copia de seguridad.',
    backupDownloadSchedule: 'Descargar Schedule (Excel)',
    backupDownloadAttendancePdf: 'Descargar Attendance (PDF)',
    backupDownloadAttendanceExcel: 'Descargar Attendance (Excel)',
    generateNextMonth: 'Generar horario próximo mes',
    generatingNextMonth: 'Generando...',
    nextMonthGenerated:
      'Horario del próximo mes creado para todo el personal.',
    attendanceTab: 'Asistencia',
    leavesTab: 'Permisos y festivos',
    overtimeTab: 'Aprobación horas extra',
    overtimeTitle: 'Aprobación de horas extra',
    overtimeSubtitle:
      'Empleados y fechas donde la salida superó el fin programado.',
    noOvertime: 'No hay horas extra pendientes de revisión.',
    scheduledEnd: 'Fin programada',
    actualCheckOut: 'Salida real',
    extraTime: 'Tiempo extra',
    approvedExtraHour: 'Hora extra aprobada',
    declinedExtraHours: 'Horas extra rechazadas',
    overtimeApprovedMsg: 'Hora extra aprobada sin cambiar la salida.',
    overtimeDeclinedMsg:
      'Horas extra rechazadas y salida restablecida.',
    overtimeDecisionApproved: 'Aprobado',
    overtimeDecisionDeclined: 'Rechazado',
    overtimeDecisionPending: 'Pendiente',
    overtimeUpdateFailedError: 'Error al actualizar las horas extra.',
    statusPresent: 'Presente',
    statusLate: 'Tarde',
    statusAbsent: 'Ausente',
    statusOff: 'Libre',
    statusOvertime: 'Extra',
    loading: 'Cargando...',
    teamMembers: 'Miembros del equipo',
    searchStaffPlaceholder: 'Buscar personal...',
    noStaff: 'No hay miembros coincidentes.',
    staffId: 'ID empleado',
    copyId: 'Copiar ID',
    idCopied: 'ID copiado.',
    role: 'Rol',
    username: 'Usuario',
    password: 'Contraseña',
    phoneNumber: 'Teléfono',
    active: 'Activo',
    inactive: 'Inactivo',
    edit: 'Editar',
    remove: 'Eliminar',
    confirmRemove: '¿Eliminar este miembro del equipo?',
    showPassword: 'Mostrar contraseña',
    hidePassword: 'Ocultar contraseña',
    scheduleHint: '',
    downloadTemplate: 'Descargar plantilla Excel',
    uploadSchedule: 'Subir horario',
    uploadingSchedule: 'Importando y guardando...',
    templateModalTitle: 'Descargar plantilla Excel',
    templateCurrentWeek: 'Semana actual (Lun → Dom)',
    templateNextWeek: 'Próxima semana (Lun → Dom)',
    downloadSchedule: 'Descargar horario',
    saveMonthlySchedule: 'Guardar horario',
    saveScheduleReminder:
      'Después de actualizar el horario, haz clic en Guardar horario.',
    pastOrTodayLockedMsg:
      'No se pueden modificar días pasados ni hoy; solo se permiten días futuros.',
    name: 'Nombre',
    start: 'Inicio',
    finish: 'Fin',
    attendanceTitle: 'Asistencia mensual',
    attendanceHint: '',
    downloadPdf: 'Descargar PDF',
    downloadExcel: 'Descargar Excel',
    allStaff: 'Todo el personal',
    days: 'Días',
    late: 'Tarde',
    early: 'Salida',
    hours: 'Horas',
    dayOffOrLeaveCol: 'Libre / Permiso',
    yesLabel: 'Sí',
    noLabel: 'No',
    leavesTitle: 'Permisos y festivos (Pendientes)',
    leavesHint: 'Mostrando solicitudes pendientes exclusivamente.',
    all: 'Todos',
    pending: 'Pendiente',
    approved: 'Aprobado',
    rejected: 'Rechazado',
    vacation: 'Vacaciones',
    holiday: 'Festivo',
    addRequest: 'Añadir',
    reasonPlaceholder: 'Motivo (opcional)',
    approve: 'Aprobar',
    reject: 'Rechazar',
    status: 'Estado',
    noLeaves: 'No hay solicitudes pendientes.',
    editMember: 'Editar miembro',
    fullName: 'Nombre completo',
    activeAccount: 'Cuenta activa',
    cancel: 'Cancelar',
    updateMember: 'Actualizar',
    saveMember: 'Guardar',
    saveAttendance: 'Guardar asistencia',
    checkIn: 'Entrada',
    checkOut: 'Salida',
    breakMin: 'Descanso (minutos)',
    note: 'Nota',
    dayOffRed: 'Libre / Permiso (Rojo)',
    leaveType: 'Tipo de permiso',
    dayOffOption: 'Libre',
    vacationOption: 'Vacaciones',
    holidayOption: 'Festivo',
    apply: 'Aplicar',
    copied: 'Enlace copiado.',
    copyFailed: 'No se pudo copiar.',
    savedSchedule: 'Horario guardado.',
    previousMonthPurged:
      'Horario del mes anterior eliminado automáticamente (Día 8+).',
    leaveApprovedSynced: 'Permiso aprobado y sincronizado.',
    leaveRejected: 'Solicitud rechazada.',
    leaveSaved: 'Solicitud guardada.',
    memberAdded: 'Miembro añadido y horario creado automáticamente.',
    memberUpdated: 'Miembro actualizado.',
    memberDeleted: 'Miembro eliminado.',
    attendanceSaved: 'Asistencia guardada.',
    exportTitle: 'Descargar horario (PDF)',
    exportRange: 'Rango',
    exportRoles: 'Roles',
    exportAllRoles: 'Todos',
    exportFullMonth: 'Mes completo',
    exportNextWeek: 'Próxima semana (Lun → Dom)',
    exportCustom: 'Personalizado',
    exportFrom: 'Desde',
    exportTo: 'Hasta',
    exportFormat: 'Formato',
    exportAction: 'Descargar PDF',
    exportSuccess: 'Informe generado.',
    popupBlocked: 'Permite ventanas emergentes para exportar PDF.',
    printedAt: 'Impreso el',
    reportScheduleTitle: 'Horario',
    reportAttendanceTitle: 'Informe de Asistencia Mensual',
    uploadModalTitle: 'Informe de importación Excel',
    uploadAppliedCardTitle: 'Actualizaciones aplicadas',
    uploadFailedCardTitle: 'Actualizaciones no aplicadas',
    uploadNoApplied: 'No se aplicaron actualizaciones.',
    uploadReasonPastOrToday: 'Los días pasados y hoy están bloqueados',
    uploadReasonApprovedLeave: 'Bloqueado por permiso o festivo aprobado',
    uploadReasonInvalidShift: 'Formato de horario no válido',
    uploadLockedListTitle: 'Approved Leaves / Holidays',
    uploadNoLocked: 'No hay permisos o festivos aprobados en conflicto.',
    close: 'Cerrar',
    excelNoticesTitle: 'Avisos de permisos y festivos aprobados',
    excelNoticeSubtitle:
      'Estas fechas están bloqueadas por solicitudes aprobadas:',
    excelNoLeavesInRange: 'No hay permisos o festivos aprobados en este rango.',
    excelStaffHasLeave: 'El empleado tiene',
    excelReasonPrefix: 'Motivo',
    excelSyncedBadge: 'Permisos y festivos sincronizados',
    excelFileReadError: 'No se pudo leer el archivo Excel.',
    excelSheetError: 'El libro no contiene una hoja válida.',
    excelHeaderError:
      'No se detectaron encabezados o fechas en Excel.',
    excelExportError: 'No se pudo generar el archivo Excel.',
    missingSupabaseError: 'Faltan variables de base de datos.',
    loadFailedError: 'Error al cargar el personal.',
    endAfterStartError:
      'La hora de fin debe ser posterior a la de inicio.',
    requiredStaffFieldsError: 'Completa nombre, usuario y contraseña.',
    saveScheduleFailedError: 'Error al guardar el horario.',
    saveLeaveFailedError: 'Error al guardar la solicitud.',
    updateLeaveFailedError: 'Error al actualizar la solicitud.',
    addMemberFailedError: 'Error al añadir el miembro.',
    updateMemberFailedError: 'Error al actualizar el miembro.',
    deleteMemberFailedError: 'Error al eliminar el miembro.',
    saveAttendanceFailedError: 'Error al guardar la asistencia.',
    invalidDateRangeError: 'Rango de fechas personalizado no válido.',
    dayLabel: 'Día',
    dateLabel: 'Fecha',
    toggleThemeAria: 'Cambiar tema',
    sectionsNavAria: 'Secciones',
    filterAttendanceAria: 'Filtrar asistencia por empleado',
    roleChef: 'Chef',
    roleWaiter: 'Camarero',
    roleCashier: 'Cajero',
    roleBar: 'Barra',
    roleManager: 'Gerente',
    roleDelivery: 'Repartidor',
    roleCleaner: 'Limpieza',
    roleHostess: 'Anfitriona',
    graceTitle: 'Aviso de período de gracia',
    graceFreezeWarning:
      'Advertencia de congelación: la suscripción está en período de gracia y se bloqueará al llegar la fecha de inicio.',
    subscriptionExpiresLabel: 'Vencimiento de suscripción',
    graceStartedLabel: 'Inicio de período de gracia / bloqueo',
    timezoneLabel: 'Zona horaria',
    continueBtn: 'Continue',
    paymentBtn: 'Payment',
    paymentPageBtn: 'Payment Page',
    logoutBtn: 'Logout',
    lockedTitle: 'Suscripción bloqueada',
    lockedDesc:
      'Se alcanzó o superó la fecha de inicio del período de gracia. Completa el pago en la página de pago.',
    paymentScreenshotHint:
      'En la página de pago, adjunta una captura de pantalla del comprobante para validar tu suscripción.',
  },
  ru: {
    pageTitle: 'Управление персоналом',
    back: 'Назад',
    teamPortalLink: 'Копировать ссылку портала',
    teamPortal: 'Портал команды',
    addTeam: 'Добавить сотрудника',
    staffTab: 'Персонал',
    scheduleSuffix: 'График',
    addScheduleBtn: 'Add Schedule',
    addingScheduleBtn: 'Создание графика...',
    scheduleCreatedForAll:
      'Полный график создан в базе данных для всех сотрудников ресторана.',
    backupModalTitle: 'Напоминание о резервном копировании (Backup)',
    backupModalBody:
      'Важно: после 8-го числа каждого месяца данные прошлого месяца автоматически удаляются из базы данных; обязательно делайте резервную копию.',
    backupDownloadSchedule: 'Скачать Schedule (Excel)',
    backupDownloadAttendancePdf: 'Скачать Attendance (PDF)',
    backupDownloadAttendanceExcel: 'Скачать Attendance (Excel)',
    generateNextMonth: 'Создать график след. месяца',
    generatingNextMonth: 'Создание...',
    nextMonthGenerated:
      'График следующего месяца создан для всех сотрудников.',
    attendanceTab: 'Посещаемость',
    leavesTab: 'Отпуска и праздники',
    overtimeTab: 'Согласование переработок',
    overtimeTitle: 'Согласование переработок',
    overtimeSubtitle:
      'Сотрудники и даты, когда уход превысил конец смены по графику.',
    noOvertime: 'Нет переработок, ожидающих проверки.',
    scheduledEnd: 'Конец по графику',
    actualCheckOut: 'Факт. уход',
    extraTime: 'Переработка',
    approvedExtraHour: 'Переработка одобрена',
    declinedExtraHours: 'Переработка отклонена',
    overtimeApprovedMsg:
      'Переработка одобрена без изменения времени ухода.',
    overtimeDeclinedMsg:
      'Переработка отклонена, время ухода возвращено к концу смены.',
    overtimeDecisionApproved: 'Одобрено',
    overtimeDecisionDeclined: 'Отклонено',
    overtimeDecisionPending: 'Ожидает решения',
    overtimeUpdateFailedError: 'Не удалось обновить статус переработки.',
    statusPresent: 'На месте',
    statusLate: 'Опоздание',
    statusAbsent: 'Отсутствует',
    statusOff: 'Выходной',
    statusOvertime: 'Переработка',
    loading: 'Загрузка...',
    teamMembers: 'Сотрудники',
    searchStaffPlaceholder: 'Поиск сотрудника...',
    noStaff: 'Совпадений не найдено.',
    staffId: 'ID сотрудника',
    copyId: 'Копировать ID',
    idCopied: 'ID скопирован.',
    role: 'Роль',
    username: 'Логин',
    password: 'Пароль',
    phoneNumber: 'Телефон',
    active: 'Активен',
    inactive: 'Неактивен',
    edit: 'Изменить',
    remove: 'Удалить',
    confirmRemove: 'Удалить этого сотрудника?',
    showPassword: 'Показать пароль',
    hidePassword: 'Скрыть пароль',
    scheduleHint: '',
    downloadTemplate: 'Скачать шаблон Excel',
    uploadSchedule: 'Загрузить график',
    uploadingSchedule: 'Импорт и сохранение...',
    templateModalTitle: 'Скачать шаблон Excel',
    templateCurrentWeek: 'Текущая неделя (Пн → Вс)',
    templateNextWeek: 'След. неделя (Пн → Вс)',
    downloadSchedule: 'Скачать график',
    saveMonthlySchedule: 'Сохранить график',
    saveScheduleReminder:
      'После обновления графика нажмите Сохранить график.',
    pastOrTodayLockedMsg:
      'Прошедшие дни и сегодня нельзя изменять; доступны только будущие дни.',
    name: 'Имя',
    start: 'Начало',
    finish: 'Конец',
    attendanceTitle: 'Посещаемость за месяц',
    attendanceHint: '',
    downloadPdf: 'Скачать PDF',
    downloadExcel: 'Скачать Excel',
    allStaff: 'Все сотрудники',
    days: 'Дни',
    late: 'Опозд.',
    early: 'Ранний',
    hours: 'Часы',
    dayOffOrLeaveCol: 'Выходной / Отпуск',
    yesLabel: 'Да',
    noLabel: 'Нет',
    leavesTitle: 'Отпуска и праздники (Ожидание)',
    leavesHint: 'Отображаются только заявки в статусе ожидания.',
    all: 'Все',
    pending: 'Ожидание',
    approved: 'Одобрено',
    rejected: 'Отклонено',
    vacation: 'Отпуск',
    holiday: 'Праздник',
    addRequest: 'Добавить',
    reasonPlaceholder: 'Причина (необязательно)',
    approve: 'Одобрить',
    reject: 'Отклонить',
    status: 'Статус',
    noLeaves: 'Нет заявок в ожидании.',
    editMember: 'Редактировать сотрудника',
    fullName: 'Полное имя',
    activeAccount: 'Активный аккаунт',
    cancel: 'Отмена',
    updateMember: 'Обновить',
    saveMember: 'Сохранить',
    saveAttendance: 'Сохранить учёт',
    checkIn: 'Приход',
    checkOut: 'Уход',
    breakMin: 'Перерыв (минуты)',
    note: 'Заметка',
    dayOffRed: 'Выходной / Отпуск',
    leaveType: 'Тип дня',
    dayOffOption: 'Выходной',
    vacationOption: 'Отпуск',
    holidayOption: 'Праздник',
    apply: 'Применить',
    copied: 'Ссылка скопирована.',
    copyFailed: 'Не удалось скопировать.',
    savedSchedule: 'График сохранён.',
    previousMonthPurged:
      'График прошлого месяца удалён автоматически (8-е число+).',
    leaveApprovedSynced: 'Заявка одобрена и синхронизирована.',
    leaveRejected: 'Заявка отклонена.',
    leaveSaved: 'Заявка сохранена.',
    memberAdded: 'Сотрудник добавлен и график создан автоматически.',
    memberUpdated: 'Данные обновлены.',
    memberDeleted: 'Сотрудник удалён.',
    attendanceSaved: 'Посещаемость сохранена.',
    exportTitle: 'Скачать график (PDF)',
    exportRange: 'Период',
    exportRoles: 'Роли',
    exportAllRoles: 'Все',
    exportFullMonth: 'Весь месяц',
    exportNextWeek: 'След. неделя (Пн → Вс)',
    exportCustom: 'Произвольный',
    exportFrom: 'С',
    exportTo: 'По',
    exportFormat: 'Формат',
    exportAction: 'Скачать PDF',
    exportSuccess: 'Отчёт готов.',
    popupBlocked: 'Разрешите всплывающие окна для экспорта PDF.',
    printedAt: 'Время печати',
    reportScheduleTitle: 'График',
    reportAttendanceTitle: 'Табель посещаемости',
    uploadModalTitle: 'Отчёт импорта Excel',
    uploadAppliedCardTitle: 'Выполненные обновления',
    uploadFailedCardTitle: 'Невыполненные обновления',
    uploadNoApplied: 'Обновления не применены.',
    uploadReasonPastOrToday: 'Прошедшие дни и сегодня закрыты для изменения',
    uploadReasonApprovedLeave:
      'Заблокировано утверждённым отпуском или праздником',
    uploadReasonInvalidShift: 'Неверный формат времени смены',
    uploadLockedListTitle: 'Approved Leaves / Holidays',
    uploadNoLocked: 'Нет конфликтующих утверждённых отпусков или праздников.',
    close: 'Закрыть',
    excelNoticesTitle: 'Уведомления об отпусках и праздниках',
    excelNoticeSubtitle:
      'Эти даты заблокированы утверждёнными заявками:',
    excelNoLeavesInRange:
      'Нет утверждённых отпусков или праздников в диапазоне.',
    excelStaffHasLeave: 'У сотрудника',
    excelReasonPrefix: 'Причина',
    excelSyncedBadge: 'Отпуска и праздники синхронизированы',
    excelFileReadError: 'Не удалось прочитать файл Excel.',
    excelSheetError: 'Книга не содержит допустимого листа.',
    excelHeaderError:
      'Не удалось определить заголовки или даты в Excel.',
    excelExportError: 'Не удалось создать файл Excel.',
    missingSupabaseError: 'Отсутствуют переменные базы данных.',
    loadFailedError: 'Не удалось загрузить данные сотрудников.',
    endAfterStartError:
      'Время окончания должно быть позже времени начала.',
    requiredStaffFieldsError: 'Заполните имя, логин и пароль.',
    saveScheduleFailedError: 'Не удалось сохранить график.',
    saveLeaveFailedError: 'Не удалось сохранить заявку.',
    updateLeaveFailedError: 'Не удалось обновить статус заявки.',
    addMemberFailedError: 'Не удалось добавить сотрудника.',
    updateMemberFailedError: 'Не удалось обновить сотрудника.',
    deleteMemberFailedError: 'Не удалось удалить сотрудника.',
    saveAttendanceFailedError: 'Не удалось сохранить посещаемость.',
    invalidDateRangeError: 'Недопустимый диапазон дат.',
    dayLabel: 'День',
    dateLabel: 'Дата',
    toggleThemeAria: 'Переключить тему',
    sectionsNavAria: 'Разделы',
    filterAttendanceAria: 'Фильтр посещаемости по сотруднику',
    roleChef: 'Повар',
    roleWaiter: 'Официант',
    roleCashier: 'Кассир',
    roleBar: 'Бармен',
    roleManager: 'Менеджер',
    roleDelivery: 'Курьер',
    roleCleaner: 'Уборщик',
    roleHostess: 'Хостес',
    graceTitle: 'Уведомление о льготном периоде',
    graceFreezeWarning:
      'Предупреждение о заморозке: подписка в льготном периоде и будет заблокирована с даты начала периода.',
    subscriptionExpiresLabel: 'Окончание подписки',
    graceStartedLabel: 'Начало льготного периода / блокировки',
    timezoneLabel: 'Часовой пояс',
    continueBtn: 'Continue',
    paymentBtn: 'Payment',
    paymentPageBtn: 'Payment Page',
    logoutBtn: 'Logout',
    lockedTitle: 'Подписка заморожена',
    lockedDesc:
      'Дата начала льготного периода наступила или прошла. Оплатите подписку на странице оплаты.',
    paymentScreenshotHint:
      'На странице оплаты прикрепите скриншот подтверждения платежа для активации.',
  },
};

const WEEK_DAYS: { key: WeekDayKey; short: Record<PreferredLanguage, string> }[] =
  [
    { key: 'monday', short: { ar: 'إثنين', en: 'Mon', fr: 'Lun', es: 'Lun', ru: 'Пн' } },
    { key: 'tuesday', short: { ar: 'ثلاثاء', en: 'Tue', fr: 'Mar', es: 'Mar', ru: 'Вт' } },
    { key: 'wednesday', short: { ar: 'أربعاء', en: 'Wed', fr: 'Mer', es: 'Mié', ru: 'Ср' } },
    { key: 'thursday', short: { ar: 'خميس', en: 'Thu', fr: 'Jeu', es: 'Jue', ru: 'Чт' } },
    { key: 'friday', short: { ar: 'جمعة', en: 'Fri', fr: 'Ven', es: 'Vie', ru: 'Пт' } },
    { key: 'saturday', short: { ar: 'سبت', en: 'Sat', fr: 'Sam', es: 'Sáb', ru: 'Сб' } },
    { key: 'sunday', short: { ar: 'أحد', en: 'Sun', fr: 'Dim', es: 'Dom', ru: 'Вс' } },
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

function normalizeLanguage(lang: unknown): PreferredLanguage {
  return normalizeAppLanguage(lang) ?? 'ar';
}

function getLocaleForLang(lang: PreferredLanguage): string {
  return lang === 'ar'
    ? 'ar-MA'
    : lang === 'fr'
    ? 'fr-FR'
    : lang === 'es'
    ? 'es-ES'
    : lang === 'ru'
    ? 'ru-RU'
    : 'en-US';
}

function getRoleLabel(role: StaffRole, t: UiCopy): string {
  const normalized = normalizeStaffRole(role);
  if (normalized === 'manager') return t.roleManager;
  if (normalized === 'chef') return t.roleChef;
  if (normalized === 'cashier') return t.roleCashier;
  if (normalized === 'bar') return t.roleBar;
  if (normalized === 'delivery_driver') return t.roleDelivery;
  if (normalized === 'cleaner') return t.roleCleaner;
  if (normalized === 'hostess') return t.roleHostess;
  return t.roleWaiter;
}

function getStatusLabel(status: AttendanceStatus, t: UiCopy): string {
  if (status === 'present') return t.statusPresent;
  if (status === 'late') return t.statusLate;
  if (status === 'absent') return t.statusAbsent;
  if (status === 'off') return t.statusOff;
  return t.statusOvertime;
}

function getMonthTitleLocalized(
  year: number,
  month: number,
  lang: PreferredLanguage
): string {
  try {
    return new Intl.DateTimeFormat(getLocaleForLang(lang), {
      timeZone: 'UTC',
      month: 'long',
      year: 'numeric',
    }).format(new Date(Date.UTC(year, month - 1, 1)));
  } catch {
    return `${year}-${String(month).padStart(2, '0')}`;
  }
}

function getMonthNameLocalized(
  year: number,
  month: number,
  lang: PreferredLanguage
): string {
  try {
    return new Intl.DateTimeFormat(getLocaleForLang(lang), {
      timeZone: 'UTC',
      month: 'long',
    }).format(new Date(Date.UTC(year, month - 1, 1)));
  } catch {
    return String(month);
  }
}

function formatLongDate(isoDate: string, lang: PreferredLanguage): string {
  try {
    const dt = new Date(`${isoDate}T00:00:00Z`);
    return new Intl.DateTimeFormat(getLocaleForLang(lang), {
      timeZone: 'UTC',
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }).format(dt);
  } catch {
    return isoDate;
  }
}

function formatShortDayHeader(isoDate: string, lang: PreferredLanguage): string {
  try {
    const dt = new Date(`${isoDate}T00:00:00Z`);
    const weekday = new Intl.DateTimeFormat(getLocaleForLang(lang), {
      timeZone: 'UTC',
      weekday: 'long',
    }).format(dt);
    const day = dt.getUTCDate();
    const month = new Intl.DateTimeFormat(getLocaleForLang(lang), {
      timeZone: 'UTC',
      month: 'short',
    }).format(dt);
    return `${weekday} ${day} ${month}`;
  } catch {
    return isoDate;
  }
}

function shiftYearMonth(
  year: number,
  month: number,
  deltaMonths: number
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + deltaMonths;
  const nextYear = Math.floor(total / 12);
  const nextMonth = (total % 12) + 1;
  return { year: nextYear, month: nextMonth };
}

function getZonedDateParts(timeZone: string): {
  year: number;
  month: number;
  day: number;
  isoDate: string;
} {
  const now = new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'Africa/Casablanca',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(now);

    const year =
      Number(parts.find((p) => p.type === 'year')?.value) ||
      now.getUTCFullYear();
    const month =
      Number(parts.find((p) => p.type === 'month')?.value) ||
      now.getUTCMonth() + 1;
    const day =
      Number(parts.find((p) => p.type === 'day')?.value) || now.getUTCDate();

    return {
      year,
      month,
      day,
      isoDate: `${year}-${String(month).padStart(2, '0')}-${String(
        day
      ).padStart(2, '0')}`,
    };
  } catch {
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const day = now.getDate();
    return {
      year,
      month,
      day,
      isoDate: `${year}-${String(month).padStart(2, '0')}-${String(
        day
      ).padStart(2, '0')}`,
    };
  }
}

function buildMonthDays(
  year: number,
  month: number,
  lang: PreferredLanguage
): MonthDayMeta[] {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const list: MonthDayMeta[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(Date.UTC(year, month - 1, d));
    const jsDay = dt.getUTCDay();
    const mondayIdx = jsDay === 0 ? 6 : jsDay - 1;
    const dayMeta = WEEK_DAYS[mondayIdx];

    list.push({
      isoDate: `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(
        2,
        '0'
      )}`,
      dayOfMonth: d,
      dayKey: dayMeta.key,
      shortLabel: dayMeta.short[lang],
    });
  }
  return list;
}

function enumerateIsoDatesInRange(
  dateFrom: string,
  dateTo: string
): { isoDate: string; dayKey: WeekDayKey }[] {
  const start = Date.parse(`${dateFrom}T00:00:00Z`);
  const end = Date.parse(`${dateTo}T00:00:00Z`);
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return [];

  const result: { isoDate: string; dayKey: WeekDayKey }[] = [];
  const dayMs = 24 * 60 * 60 * 1000;
  const maxDays = 180;

  for (let ts = start, count = 0; ts <= end && count < maxDays; ts += dayMs, count++) {
    const dt = new Date(ts);
    const isoDate = dt.toISOString().slice(0, 10);
    const jsDay = dt.getUTCDay();
    const mondayIdx = jsDay === 0 ? 6 : jsDay - 1;
    result.push({ isoDate, dayKey: WEEK_DAYS[mondayIdx].key });
  }
  return result;
}

function enumerateDaysBetween(
  fromIso: string,
  toIso: string,
  lang: PreferredLanguage
): MonthDayMeta[] {
  return enumerateIsoDatesInRange(fromIso, toIso).map((item) => {
    const dayOfMonth = Number(item.isoDate.slice(8, 10)) || 1;
    const meta = WEEK_DAYS.find((w) => w.key === item.dayKey) ?? WEEK_DAYS[0];
    return {
      isoDate: item.isoDate,
      dayOfMonth,
      dayKey: meta.key,
      shortLabel: meta.short[lang],
    };
  });
}

function addDaysIso(isoDate: string, days: number): string {
  const base = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(base)) return isoDate;
  return new Date(base + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function getCurrentWeekMondayToSundayRange(isoDate: string): {
  from: string;
  to: string;
} {
  const ts = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(ts)) return { from: isoDate, to: addDaysIso(isoDate, 6) };
  const jsDay = new Date(ts).getUTCDay();
  const offsetFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  const from = addDaysIso(isoDate, -offsetFromMonday);
  const to = addDaysIso(from, 6);
  return { from, to };
}

function getNextWeekMondayToSundayRange(isoDate: string): {
  from: string;
  to: string;
} {
  const ts = Date.parse(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(ts)) return { from: isoDate, to: addDaysIso(isoDate, 6) };
  const jsDay = new Date(ts).getUTCDay();
  const daysUntilNextMonday = jsDay === 0 ? 1 : 8 - jsDay;
  const from = addDaysIso(isoDate, daysUntilNextMonday);
  const to = addDaysIso(from, 6);
  return { from, to };
}

function normalizeHhMm(raw: string): string | null {
  const clean = raw.trim();
  const m = clean.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function extractExcelCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean'
  ) {
    return String(value);
  }
  if (value instanceof Date) {
    if (value.getUTCFullYear() <= 1901) {
      const h = String(value.getUTCHours()).padStart(2, '0');
      const m = String(value.getUTCMinutes()).padStart(2, '0');
      return `${h}:${m}`;
    }
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text || '').join('');
    }
    if ('result' in value && value.result !== undefined && value.result !== null) {
      return String(value.result);
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
  }
  return String(value);
}

function getShiftColorArgb(startTime: string): string {
  const mins = parseTimeToMinutes(startTime) ?? 540;
  if (mins <= 540) return 'FFF4B084';
  if (mins <= 780) return 'FFFFFFFF';
  if (mins <= 960) return 'FFA9D08E';
  return 'FFFFFFFF';
}

function getDayOffCode(noteType: DayNoteType): string {
  if (noteType === 'vacation') return 'VACATION';
  if (noteType === 'holiday') return 'PH';
  return 'OFF';
}

function getDayOffLabel(noteType: DayNoteType, t: UiCopy): string {
  if (noteType === 'vacation') return t.vacationOption;
  if (noteType === 'holiday') return t.holidayOption;
  return t.dayOffOption;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatPrintTimestamp(
  timeZone: string,
  lang: PreferredLanguage
): string {
  try {
    return new Intl.DateTimeFormat(getLocaleForLang(lang), {
      timeZone: timeZone || 'Africa/Casablanca',
      dateStyle: 'full',
      timeStyle: 'medium',
    }).format(new Date());
  } catch {
    return new Date().toISOString();
  }
}

async function downloadHorizontalScheduleXlsx(params: {
  filename: string;
  restaurantName: string;
  days: MonthDayMeta[];
  staffList: StaffMember[];
  scheduleDrafts: Record<string, Record<string, CellDraft>>;
  approvedLeaveLocksByStaffDate: Map<string, ApprovedLeaveLock>;
  leavesList: LeaveHolidayRow[];
  lang: PreferredLanguage;
  t: UiCopy;
}) {
  const {
    filename,
    restaurantName,
    days,
    staffList,
    scheduleDrafts,
    approvedLeaveLocksByStaffDate,
    leavesList,
    lang,
    t,
  } = params;

  const isRtl = lang === 'ar';
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Schedule', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 6, rightToLeft: isRtl }],
  });

  const totalCols = 3 + days.length * 2;
  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'FF1F2937' } },
    bottom: { style: 'thin', color: { argb: 'FF1F2937' } },
    left: { style: 'thin', color: { argb: 'FF1F2937' } },
    right: { style: 'thin', color: { argb: 'FF1F2937' } },
  };
  const mediumBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'medium', color: { argb: 'FF000000' } },
    bottom: { style: 'medium', color: { argb: 'FF000000' } },
    left: { style: 'medium', color: { argb: 'FF000000' } },
    right: { style: 'medium', color: { argb: 'FF000000' } },
  };

  const bannerStartCol = Math.min(4, totalCols);
  const bannerEndCol = Math.max(bannerStartCol, totalCols - 2);
  sheet.mergeCells(1, bannerStartCol, 1, bannerEndCol);
  const titleCell = sheet.getCell(1, bannerStartCol);
  titleCell.value = `${(restaurantName || 'RESTAURANT').toUpperCase()} — ${t.reportScheduleTitle.toUpperCase()}`;
  titleCell.font = { bold: true, size: 18, color: { argb: 'FF000000' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  for (let c = bannerStartCol; c <= bannerEndCol; c++) {
    const cell = sheet.getCell(1, c);
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF00B0F0' },
    };
    cell.border = thinBorder;
  }
  sheet.getRow(1).height = 34;
  sheet.getRow(2).height = 10;

  const fromIso = days[0]?.isoDate || '';
  const toIso = days[days.length - 1]?.isoDate || '';

  const fromLabelCol = 4;
  const fromValStart = 5;
  const fromValEnd = Math.min(totalCols, 8);
  const toLabelCol = Math.max(fromValEnd + 1, totalCols - 4);
  const toValStart = Math.min(totalCols, toLabelCol + 1);
  const toValEnd = totalCols;

  const fromLabelCell = sheet.getCell(3, fromLabelCol);
  fromLabelCell.value = t.exportFrom.toUpperCase();
  fromLabelCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
  fromLabelCell.alignment = { horizontal: 'center', vertical: 'middle' };
  fromLabelCell.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFFFC000' },
  };
  fromLabelCell.border = mediumBorder;

  if (fromValEnd >= fromValStart) {
    sheet.mergeCells(3, fromValStart, 3, fromValEnd);
    const fromValCell = sheet.getCell(3, fromValStart);
    fromValCell.value = formatLongDate(fromIso, lang);
    fromValCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
    fromValCell.alignment = { horizontal: 'center', vertical: 'middle' };
    for (let c = fromValStart; c <= fromValEnd; c++) {
      sheet.getCell(3, c).border = mediumBorder;
      sheet.getCell(3, c).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFFFFFF' },
      };
    }
  }

  if (toLabelCol < totalCols && toLabelCol > fromValEnd) {
    const toLabelCell = sheet.getCell(3, toLabelCol);
    toLabelCell.value = t.exportTo.toUpperCase();
    toLabelCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
    toLabelCell.alignment = { horizontal: 'center', vertical: 'middle' };
    toLabelCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFC000' },
    };
    toLabelCell.border = mediumBorder;

    if (toValEnd >= toValStart) {
      sheet.mergeCells(3, toValStart, 3, toValEnd);
      const toValCell = sheet.getCell(3, toValStart);
      toValCell.value = formatLongDate(toIso, lang);
      toValCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
      toValCell.alignment = { horizontal: 'center', vertical: 'middle' };
      for (let c = toValStart; c <= toValEnd; c++) {
        sheet.getCell(3, c).border = mediumBorder;
        sheet.getCell(3, c).fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFFFFFFF' },
        };
      }
    }
  }
  sheet.getRow(3).height = 24;

  const metaRow = sheet.getRow(4);
  metaRow.getCell(1).value = '__META__';
  metaRow.getCell(2).value = 'ROLE';
  metaRow.getCell(3).value = 'STAFF_ID';
  days.forEach((day, idx) => {
    const startCol = 4 + idx * 2;
    metaRow.getCell(startCol).value = day.isoDate;
    metaRow.getCell(startCol + 1).value = day.isoDate;
  });
  metaRow.hidden = true;

  sheet.mergeCells(5, 1, 6, 1);
  sheet.mergeCells(5, 2, 6, 2);
  sheet.mergeCells(5, 3, 6, 3);

  const nameHeader = sheet.getCell(5, 1);
  nameHeader.value = t.name.toUpperCase();
  const roleHeader = sheet.getCell(5, 2);
  roleHeader.value = t.role;
  const idHeader = sheet.getCell(5, 3);
  idHeader.value = t.staffId;

  [1, 2, 3].forEach((cIdx) => {
    [5, 6].forEach((rIdx) => {
      const c = sheet.getCell(rIdx, cIdx);
      c.font = { bold: true, size: 11, color: { argb: 'FF000000' } };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF00B0F0' },
      };
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      c.border = thinBorder;
    });
  });

  days.forEach((day, idx) => {
    const startCol = 4 + idx * 2;
    const endCol = startCol + 1;

    sheet.mergeCells(5, startCol, 5, endCol);
    const dayCell = sheet.getCell(5, startCol);
    dayCell.value = formatShortDayHeader(day.isoDate, lang);
    dayCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
    dayCell.alignment = { horizontal: 'center', vertical: 'middle' };
    dayCell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFDDEBF7' },
    };
    sheet.getCell(5, startCol).border = thinBorder;
    sheet.getCell(5, endCol).border = thinBorder;

    const sCell = sheet.getCell(6, startCol);
    sCell.value = t.start;
    const fCell = sheet.getCell(6, endCol);
    fCell.value = t.finish;
    [sCell, fCell].forEach((c) => {
      c.font = { bold: true, size: 9.5, color: { argb: 'FF000000' } };
      c.alignment = { horizontal: 'center', vertical: 'middle' };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFDDEBF7' },
      };
      c.border = thinBorder;
    });
  });

  sheet.getRow(5).height = 22;
  sheet.getRow(6).height = 20;

  let currentRow = 7;

  for (const roleKey of ROLE_ORDER) {
    const roleMembers = staffList.filter(
      (m) => normalizeStaffRole(m.role) === roleKey
    );
    if (roleMembers.length === 0) continue;
    const roleBannerLabel = getRoleLabel(roleKey, t).toUpperCase();

    sheet.mergeCells(currentRow, 1, currentRow, 2);
    const leftBanner = sheet.getCell(currentRow, 1);
    leftBanner.value = roleBannerLabel;
    leftBanner.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
    leftBanner.alignment = { horizontal: 'center', vertical: 'middle' };

    sheet.mergeCells(currentRow, 4, currentRow, totalCols);
    const rightBanner = sheet.getCell(currentRow, 4);
    rightBanner.value = roleBannerLabel;
    rightBanner.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
    rightBanner.alignment = { horizontal: 'center', vertical: 'middle' };

    for (let c = 1; c <= totalCols; c++) {
      const cell = sheet.getCell(currentRow, c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF9BC2E6' },
      };
      cell.border = thinBorder;
    }
    sheet.getRow(currentRow).height = 20;
    currentRow++;

    for (const member of roleMembers) {
      const row = sheet.getRow(currentRow);
      row.getCell(1).value = member.full_name.toUpperCase();
      row.getCell(2).value = getRoleLabel(member.role, t);
      row.getCell(3).value = member.id;

      [1, 2, 3].forEach((cIdx) => {
        const c = row.getCell(cIdx);
        c.font = {
          bold: cIdx === 1,
          size: 10,
          color: { argb: 'FF000000' },
        };
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFFFFFFF' },
        };
        c.alignment = {
          horizontal: 'center',
          vertical: 'middle',
        };
        c.border = thinBorder;
      });

      const firstLock = approvedLeaveLocksByStaffDate.get(
        `${member.id}__${days[0]?.isoDate}`
      );
      const isWholeRangeSameLeave =
        days.length > 0 &&
        Boolean(firstLock) &&
        days.every((d) => {
          const lk = approvedLeaveLocksByStaffDate.get(
            `${member.id}__${d.isoDate}`
          );
          return lk && lk.noteType === firstLock?.noteType;
        });

      if (isWholeRangeSameLeave && firstLock) {
        const startCol = 4;
        const endCol = totalCols;
        sheet.mergeCells(currentRow, startCol, currentRow, endCol);
        const lvCell = sheet.getCell(currentRow, startCol);
        lvCell.value = getDayOffCode(firstLock.noteType);
        lvCell.font = { bold: true, size: 10, color: { argb: 'FF000000' } };
        lvCell.alignment = { horizontal: 'center', vertical: 'middle' };
        for (let c = startCol; c <= endCol; c++) {
          const cell = sheet.getCell(currentRow, c);
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFE7E6E6' },
          };
          cell.border = thinBorder;
        }
      } else {
        days.forEach((day, dIdx) => {
          const startCol = 4 + dIdx * 2;
          const endCol = startCol + 1;

          const locked = approvedLeaveLocksByStaffDate.get(
            `${member.id}__${day.isoDate}`
          );
          const draft = scheduleDrafts[member.id]?.[day.isoDate];

          if (locked) {
            sheet.mergeCells(currentRow, startCol, currentRow, endCol);
            const cell = sheet.getCell(currentRow, startCol);
            cell.value = getDayOffCode(locked.noteType);
            cell.font = { bold: true, size: 9.5, color: { argb: 'FF000000' } };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            const bg = locked.noteType === 'holiday' ? 'FFD9E1F2' : 'FFE7E6E6';
            [startCol, endCol].forEach((cIdx) => {
              const cc = sheet.getCell(currentRow, cIdx);
              cc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
              cc.border = thinBorder;
            });
          } else if (draft?.is_day_off_or_leave) {
            sheet.mergeCells(currentRow, startCol, currentRow, endCol);
            const cell = sheet.getCell(currentRow, startCol);
            const code = getDayOffCode(draft.day_note_type || 'day_off');
            cell.value = code;
            cell.font = { bold: true, size: 9.5, color: { argb: 'FF000000' } };
            cell.alignment = { horizontal: 'center', vertical: 'middle' };
            const bg =
              draft.day_note_type === 'holiday'
                ? 'FFD9E1F2'
                : draft.day_note_type === 'vacation'
                ? 'FFE7E6E6'
                : 'FFFFFF00';
            [startCol, endCol].forEach((cIdx) => {
              const cc = sheet.getCell(currentRow, cIdx);
              cc.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bg } };
              cc.border = thinBorder;
            });
          } else {
            const st = draft?.start_time || '09:00';
            const en = draft?.end_time || '17:00';
            const shiftBg = getShiftColorArgb(st);

            const sCell = sheet.getCell(currentRow, startCol);
            const eCell = sheet.getCell(currentRow, endCol);
            sCell.value = st;
            eCell.value = en;

            [sCell, eCell].forEach((cc) => {
              cc.font = { bold: true, size: 9.5, color: { argb: 'FF000000' } };
              cc.alignment = { horizontal: 'center', vertical: 'middle' };
              cc.fill = {
                type: 'pattern',
                pattern: 'solid',
                fgColor: { argb: shiftBg },
              };
              cc.border = thinBorder;
            });
          }
        });
      }

      row.height = 20;
      currentRow++;
    }
  }

  const rangeStart = days[0]?.isoDate ?? '';
  const rangeEnd = days[days.length - 1]?.isoDate ?? '';
  const staffMap = new Map(staffList.map((s) => [s.id, s]));
  const relevantLeaves = leavesList.filter(
    (lv) =>
      lv.approval_status === 'approved' &&
      staffMap.has(lv.staff_id) &&
      (!rangeStart || lv.date_to >= rangeStart) &&
      (!rangeEnd || lv.date_from <= rangeEnd)
  );

  if (relevantLeaves.length > 0) {
    currentRow += 2;
    const noticeEndCol = Math.min(totalCols, 8);
    sheet.mergeCells(currentRow, 1, currentRow, noticeEndCol);
    const nTitle = sheet.getCell(currentRow, 1);
    nTitle.value = t.excelNoticesTitle;
    nTitle.font = { bold: true, size: 11, color: { argb: 'FF9F1239' } };
    nTitle.alignment = {
      horizontal: isRtl ? 'right' : 'left',
      vertical: 'middle',
    };
    currentRow++;

    relevantLeaves.forEach((lv) => {
      const r = sheet.getRow(currentRow);
      const member = staffMap.get(lv.staff_id);
      const typeLabel = lv.leave_type === 'holiday' ? t.holiday : t.vacation;
      const reasonPart = lv.reason?.trim()
        ? ` — ${t.excelReasonPrefix}: ${lv.reason.trim()}`
        : '';

      sheet.mergeCells(currentRow, 1, currentRow, noticeEndCol);
      const c = r.getCell(1);
      c.value = `${member?.full_name || lv.staff_id}: ${typeLabel} (${lv.date_from} → ${lv.date_to})${reasonPart}`;
      c.font = { size: 9.5, color: { argb: 'FF881337' } };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFFFF1F2' },
      };
      c.alignment = {
        horizontal: isRtl ? 'right' : 'left',
        vertical: 'middle',
      };
      for (let col = 1; col <= noticeEndCol; col++) {
        sheet.getCell(currentRow, col).border = thinBorder;
      }
      r.height = 19;
      currentRow++;
    });
  }

  sheet.getColumn(1).width = 24;
  sheet.getColumn(2).width = 16;
  sheet.getColumn(3).width = 36;
  sheet.getColumn(3).hidden = true;
  for (let c = 4; c <= totalCols; c++) {
    sheet.getColumn(c).width = 10.5;
  }

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function downloadExcelXml(
  filename: string,
  sheetName: string,
  headerRows: string[][],
  tableHeaders: string[],
  dataRows: { value: string; tone?: 'off' | 'ok' | 'late'; bold?: boolean }[][]
) {
  const xmlHeader = headerRows
    .map(
      (r) =>
        `<Row>${r
          .map(
            (cell) =>
              `<Cell ss:StyleID="Meta"><Data ss:Type="String">${escapeHtml(
                cell
              )}</Data></Cell>`
          )
          .join('')}</Row>`
    )
    .join('');

  const xmlTableHeader = `<Row>${tableHeaders
    .map(
      (h) =>
        `<Cell ss:StyleID="Header"><Data ss:Type="String">${escapeHtml(
          h
        )}</Data></Cell>`
    )
    .join('')}</Row>`;

  const xmlDataRows = dataRows
    .map(
      (row) =>
        `<Row>${row
          .map((cell) => {
            const styleId =
              cell.tone === 'off'
                ? 'OffCell'
                : cell.tone === 'ok'
                ? 'OkCell'
                : cell.tone === 'late'
                ? 'LateCell'
                : cell.bold
                ? 'BoldCell'
                : 'DataCell';
            return `<Cell ss:StyleID="${styleId}"><Data ss:Type="String">${escapeHtml(
              cell.value
            )}</Data></Cell>`;
          })
          .join('')}</Row>`
    )
    .join('');

  const workbook = `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="Meta"><Font ss:Bold="1" ss:Size="11" ss:Color="#1E293B"/></Style>
    <Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#312E81" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
    <Style ss:ID="DataCell"><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
    <Style ss:ID="BoldCell"><Font ss:Bold="1"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#CBD5E1"/></Borders><Alignment ss:Horizontal="Left" ss:Vertical="Center"/></Style>
    <Style ss:ID="OffCell"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#BE123C" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
    <Style ss:ID="OkCell"><Font ss:Bold="1" ss:Color="#065F46"/><Interior ss:Color="#D1FAE5" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
    <Style ss:ID="LateCell"><Font ss:Bold="1" ss:Color="#92400E"/><Interior ss:Color="#FEF3C7" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center"/></Style>
  </Styles>
  <Worksheet ss:Name="${escapeHtml(sheetName.slice(0, 31))}">
    <Table>
      ${xmlHeader}
      <Row/>
      ${xmlTableHeader}
      ${xmlDataRows}
    </Table>
  </Worksheet>
</Workbook>`;

  const blob = new Blob([workbook], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function openPrintablePdfReport(options: {
  dir: 'ltr' | 'rtl';
  orientation?: 'landscape' | 'portrait';
  restaurantName: string;
  logoUrl: string | null;
  reportTitle: string;
  rangeLabel: string;
  printedAtLabel?: string;
  printedAt?: string;
  hideHeaderMeta?: boolean;
  hideFooterMeta?: boolean;
  bodyHtml?: string;
  tableHtml?: string;
}): boolean {
  const orientation = options.orientation || 'landscape';
  const win = window.open(
    '',
    '_blank',
    orientation === 'portrait'
      ? 'width=940,height=1120'
      : 'width=1240,height=860'
  );
  if (!win) return false;

  const contentHtml = options.bodyHtml ?? options.tableHtml ?? '';

  const html = `<!doctype html>
<html dir="${options.dir}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(options.reportTitle)} - ${escapeHtml(
    options.restaurantName
  )}</title>
  <style>
    @page { size: A4 ${orientation}; margin: 11mm; }
    * { box-sizing: border-box; }
    body {
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .report-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 18px;
      border: 1px solid #e2e8f0;
      border-radius: 14px;
      background: #f8fafc;
      margin-bottom: 14px;
    }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img {
      width: 54px; height: 54px; object-fit: cover;
      border-radius: 12px; border: 1px solid #cbd5e1;
    }
    .brand-placeholder {
      width: 54px; height: 54px; border-radius: 12px;
      background: #4f46e5; color: #fff; font-weight: 900;
      display: flex; align-items: center; justify-content: center; font-size: 20px;
    }
    .title { font-size: 18px; font-weight: 900; margin: 0; }
    .sub { font-size: 12px; color: #475569; margin: 3px 0 0; }
    .meta { text-align: end; font-size: 11px; color: #334155; line-height: 1.65; }
    table { width: 100%; border-collapse: collapse; font-size: 10px; margin-bottom: 12px; }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 5px 6px;
      text-align: center;
      vertical-align: middle;
      white-space: nowrap;
    }
    th { background: #312e81; color: #ffffff; font-weight: 800; }
    td.name-col { text-align: start; font-weight: 800; background: #f8fafc; }
    tr.role-row td { background: #eef2ff; color: #1e1b4b; font-weight: 900; text-align: start; }
    .off { background: #be123c; color: #ffffff; font-weight: 800; }
    .off-yellow { background: #fef08a; color: #713f12; font-weight: 800; }
    .leave-gray { background: #cbd5e1; color: #1e293b; font-weight: 800; }
    .ok { background: #dcfce7; color: #166534; font-weight: 700; }
    .late { background: #fef3c7; color: #92400e; font-weight: 700; }
    .overtime { background: #e0e7ff; color: #3730a3; font-weight: 800; }
    .absent { background: #fee2e2; color: #991b1b; font-weight: 800; }
    .staff-block {
      border: 1px solid #cbd5e1;
      border-radius: 12px;
      overflow: hidden;
      margin-bottom: 16px;
      break-inside: avoid;
    }
    .staff-block-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 9px 12px;
      background: #eef2ff;
      border-bottom: 1px solid #cbd5e1;
      font-size: 12px;
      font-weight: 900;
      color: #1e1b4b;
    }
    .staff-block-stats {
      font-size: 10px;
      font-weight: 700;
      color: #334155;
    }
    .staff-block table { margin-bottom: 0; }
    .staff-block th, .staff-block td { white-space: normal; font-size: 9.5px; }
    .footer {
      margin-top: 12px;
      display: flex;
      justify-content: space-between;
      font-size: 10px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="report-header">
    <div class="brand">
      ${
        options.logoUrl
          ? `<img src="${escapeHtml(options.logoUrl)}" alt="Logo" />`
          : `<div class="brand-placeholder">${escapeHtml(
              (options.restaurantName || 'R').slice(0, 1).toUpperCase()
            )}</div>`
      }
      <div>
        <h1 class="title">${escapeHtml(options.restaurantName)}</h1>
        <p class="sub">${escapeHtml(options.reportTitle)}</p>
      </div>
    </div>
    ${
      options.hideHeaderMeta
        ? ''
        : `<div class="meta">
      <div><strong>${escapeHtml(options.rangeLabel)}</strong></div>
      <div><strong>A4 ${
        orientation === 'portrait' ? 'Portrait' : 'Landscape'
      } PDF</strong></div>
    </div>`
    }
  </div>
  ${contentHtml}
  ${
    options.hideFooterMeta
      ? ''
      : `<div class="footer">
    <span>${escapeHtml(options.restaurantName)}</span>
    <span>${escapeHtml(options.printedAt || '')}</span>
  </div>`
  }
  <script>
    window.onload = function () {
      setTimeout(function () { window.print(); }, 250);
    };
  </script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}

function parseTimeToMinutes(hhmm: string | null): number | null {
  if (!hhmm) return null;
  const m = hhmm.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (Number.isNaN(h) || Number.isNaN(min)) return null;
  return h * 60 + min;
}

function formatMinutesDuration(totalMin: number): string {
  const safe = Math.max(0, Math.round(totalMin));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function parseAttendanceNotes(notes: string | null): ParsedAttendanceMeta {
  if (!notes) return { breakMinutes: 0, textNote: '' };
  try {
    const parsed = JSON.parse(notes) as {
      break_minutes?: unknown;
      note?: unknown;
      overtime_decision?: unknown;
    };
    if (parsed && typeof parsed === 'object') {
      const br =
        typeof parsed.break_minutes === 'number' &&
        Number.isFinite(parsed.break_minutes)
          ? Math.max(0, Math.round(parsed.break_minutes))
          : 0;
      const txt = typeof parsed.note === 'string' ? parsed.note : '';
      const decision =
        parsed.overtime_decision === 'approved' ||
        parsed.overtime_decision === 'declined'
          ? parsed.overtime_decision
          : undefined;
      return { breakMinutes: br, textNote: txt, overtimeDecision: decision };
    }
  } catch {
    // plain text fallback
  }
  return { breakMinutes: 0, textNote: notes };
}

function serializeAttendanceNotes(
  breakMinutes: number,
  textNote: string,
  overtimeDecision?: 'approved' | 'declined'
): string {
  const cleanBreak = Math.max(0, Math.round(breakMinutes || 0));
  const cleanNote = textNote.trim();
  if (cleanBreak === 0 && !cleanNote && !overtimeDecision) return '';
  const payload: {
    break_minutes: number;
    note: string;
    overtime_decision?: 'approved' | 'declined';
  } = {
    break_minutes: cleanBreak,
    note: cleanNote,
  };
  if (overtimeDecision) {
    payload.overtime_decision = overtimeDecision;
  }
  return JSON.stringify(payload);
}

function formatTimeShort(hhmmss: string | null): string {
  if (!hhmmss) return '--:--';
  return hhmmss.slice(0, 5);
}

function toTimeWithSeconds(hhmm: string): string {
  const clean = hhmm.trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(clean)) return clean;
  return `${clean}:00`;
}

function buildDraftsForMonth(params: {
  staffList: StaffMember[];
  days: MonthDayMeta[];
  rows: MonthlyScheduleRow[];
  locks: Map<string, ApprovedLeaveLock>;
  workingHours?: Partial<Record<WeekDayKey, WorkingDayConfig>> | null;
}): Record<string, Record<string, CellDraft>> {
  const { staffList, days, rows, locks, workingHours } = params;
  const staffIdSet = new Set(staffList.map((m) => m.id));
  const byStaffDate = new Map<string, MonthlyScheduleRow>();
  for (const row of rows) {
    if (!staffIdSet.has(row.staff_id)) continue;
    byStaffDate.set(`${row.staff_id}__${row.work_date}`, row);
  }

  const next: Record<string, Record<string, CellDraft>> = {};
  for (const member of staffList) {
    const memberMap: Record<string, CellDraft> = {};
    for (const day of days) {
      const lockedLeave = locks.get(`${member.id}__${day.isoDate}`);
      if (lockedLeave) {
        memberMap[day.isoDate] = {
          start_time: '09:00',
          end_time: '17:00',
          is_day_off_or_leave: true,
          day_note_type: lockedLeave.noteType,
          owner_note: lockedLeave.reason,
        };
        continue;
      }

      const src = byStaffDate.get(`${member.id}__${day.isoDate}`);
      if (src) {
        const isOff =
          Boolean(src.is_day_off_or_leave) ||
          src.day_note_type === 'day_off' ||
          src.day_note_type === 'vacation' ||
          src.day_note_type === 'holiday';
        memberMap[day.isoDate] = {
          start_time: src.start_time ? formatTimeShort(src.start_time) : '09:00',
          end_time: src.end_time ? formatTimeShort(src.end_time) : '17:00',
          is_day_off_or_leave: isOff,
          day_note_type: isOff
            ? src.day_note_type === 'none'
              ? 'day_off'
              : src.day_note_type
            : 'none',
          owner_note: src.owner_note || '',
        };
      } else {
        const wh = workingHours?.[day.dayKey];
        const isClosed =
          wh && typeof wh.is_open === 'boolean'
            ? !wh.is_open
            : day.dayKey === 'sunday';
        const defaultStart =
          wh?.open && normalizeHhMm(wh.open) ? normalizeHhMm(wh.open)! : '09:00';
        const defaultEnd =
          wh?.close && normalizeHhMm(wh.close) ? normalizeHhMm(wh.close)! : '17:00';
        memberMap[day.isoDate] = {
          start_time: defaultStart,
          end_time: defaultEnd > defaultStart ? defaultEnd : '22:00',
          is_day_off_or_leave: isClosed,
          day_note_type: isClosed ? 'day_off' : 'none',
          owner_note: '',
        };
      }
    }
    next[member.id] = memberMap;
  }
  return next;
}

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60 transition';

export default function StaffManagementPage() {
  const params = useParams<{ ID?: string; id?: string }>();
  const pathname = usePathname();
  const router = useRouter();
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const loadRequestRef = useRef<number>(0);

  const { lang: providerLang, dict, syncRestaurantLanguage } = useI18n();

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

  const adminHref = useMemo(() => {
    if (!restaurantId) return '/admin';
    return `/admin/${encodeURIComponent(restaurantId)}`;
  }, [restaurantId]);

  const paymentHref = useMemo(() => {
    if (!restaurantId) return '/admin';
    return `/admin/${encodeURIComponent(restaurantId)}/payment`;
  }, [restaurantId]);

  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [origin, setOrigin] = useState<string>('');
  const [restaurantMeta, setRestaurantMeta] = useState<RestaurantMeta>({
    name: '',
    logo_url: null,
    timezone: 'Africa/Casablanca',
    preferred_language: normalizeLanguage(providerLang),
    working_hours: null,
    subscription_expires_at: null,
    grace_period_started_at: null,
  });

  const [subscriptionStatus, setSubscriptionStatus] =
    useState<SubscriptionStatusState>({
      mode: 'loading',
      expiresAt: null,
      graceStartedAt: null,
      timezone: 'Africa/Casablanca',
      showGraceModal: false,
    });

  const lang: PreferredLanguage = useMemo(
    () => normalizeLanguage(restaurantMeta.preferred_language || providerLang),
    [restaurantMeta.preferred_language, providerLang]
  );
  const dir: 'rtl' | 'ltr' = lang === 'ar' ? 'rtl' : 'ltr';

  const [activeSection, setActiveSection] = useState<ActiveSection>('staff');

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffSearch, setStaffSearch] = useState<string>('');
  const [prevMonthSchedules, setPrevMonthSchedules] = useState<
    MonthlyScheduleRow[]
  >([]);
  const [currentMonthSchedules, setCurrentMonthSchedules] = useState<
    MonthlyScheduleRow[]
  >([]);
  const [nextMonthSchedules, setNextMonthSchedules] = useState<
    MonthlyScheduleRow[]
  >([]);
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRecord[]>([]);
  const [leavesList, setLeavesList] = useState<LeaveHolidayRow[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const [visiblePasswords, setVisiblePasswords] = useState<
    Record<string, boolean>
  >({});

  const [currentMonthDrafts, setCurrentMonthDrafts] = useState<
    Record<string, Record<string, CellDraft>>
  >({});
  const [nextMonthDrafts, setNextMonthDrafts] = useState<
    Record<string, Record<string, CellDraft>>
  >({});
  const [hasCurrentMonthUnsavedChanges, setHasCurrentMonthUnsavedChanges] =
    useState<boolean>(false);
  const [hasNextMonthUnsavedChanges, setHasNextMonthUnsavedChanges] =
    useState<boolean>(false);

  const [editingCell, setEditingCell] = useState<{
    monthTab: ScheduleTabKey;
    staffId: string;
    isoDate: string;
    dayKey: WeekDayKey;
  } | null>(null);
  const [editDraft, setEditDraft] = useState<CellDraft>({
    start_time: '09:00',
    end_time: '17:00',
    is_day_off_or_leave: false,
    day_note_type: 'none',
    owner_note: '',
  });
  const [savingSchedule, setSavingSchedule] = useState<boolean>(false);
  const [addingScheduleForTab, setAddingScheduleForTab] =
    useState<ScheduleTabKey | null>(null);
  const [generatingNextMonth, setGeneratingNextMonth] = useState<boolean>(false);
  const [uploadingSchedule, setUploadingSchedule] = useState<boolean>(false);

  const [backupModalOpen, setBackupModalOpen] = useState<boolean>(false);
  const backupShownOnMountRef = useRef<boolean>(false);

  const [templateModalOpen, setTemplateModalOpen] = useState<boolean>(false);
  const [templateMode, setTemplateMode] =
    useState<TemplateRangeMode>('current_month');
  const [downloadingTemplate, setDownloadingTemplate] = useState<boolean>(false);

  const [uploadModalState, setUploadModalState] =
    useState<UploadSummaryModalState | null>(null);

  const [downloadModalOpen, setDownloadModalOpen] = useState<boolean>(false);
  const [exportRangeMode, setExportRangeMode] =
    useState<ExportRangeMode>('month');
  const [exportFrom, setExportFrom] = useState<string>('');
  const [exportTo, setExportTo] = useState<string>('');
  const [exportRoles, setExportRoles] = useState<StaffRole[]>([
    ...ROLE_ORDER,
  ]);

  const [attendanceStaffFilter, setAttendanceStaffFilter] =
    useState<string>('all');
  const [editingAttendance, setEditingAttendance] = useState<{
    staffId: string;
    workDate: string;
    status: AttendanceStatus;
    checkIn: string;
    checkOut: string;
    breakMinutes: number;
    note: string;
  } | null>(null);
  const [savingAttendance, setSavingAttendance] = useState<boolean>(false);
  const [updatingOvertimeId, setUpdatingOvertimeId] = useState<string | null>(
    null
  );

  const [addTeamModalOpen, setAddTeamModalOpen] = useState<boolean>(false);
  const [fullName, setFullName] = useState<string>('');
  const [role, setRole] = useState<StaffRole>('waiter');
  const [phone, setPhone] = useState<string>('');
  const [username, setUsername] = useState<string>('');
  const [passwordPlain, setPasswordPlain] = useState<string>('');
  const [showAddPassword, setShowAddPassword] = useState<boolean>(false);
  const [savingMember, setSavingMember] = useState<boolean>(false);

  const [editingMember, setEditingMember] = useState<StaffMember | null>(null);
  const [showEditPassword, setShowEditPassword] = useState<boolean>(false);
  const [updatingMember, setUpdatingMember] = useState<boolean>(false);

  const [leaveStaffId, setLeaveStaffId] = useState<string>('');
  const [leaveType, setLeaveType] = useState<LeaveType>('vacation');
  const [leaveInitialStatus, setLeaveInitialStatus] =
    useState<ApprovalStatus>('pending');
  const [dateFrom, setDateFrom] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [dateTo, setDateTo] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [leaveReason, setLeaveReason] = useState<string>('');
  const [savingLeave, setSavingLeave] = useState<boolean>(false);
  const [updatingLeaveId, setUpdatingLeaveId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'warning';
    text: string;
  } | null>(null);

  const t = useMemo<UiCopy>(() => {
    const base = UI_COPY[lang] ?? UI_COPY.ar;
    const useProviderDict = providerLang === lang;
    return {
      ...base,
      pageTitle: (useProviderDict && dict.staff.pageTitle) || base.pageTitle,
      back: (useProviderDict && dict.common.back) || base.back,
      teamPortalLink:
        (useProviderDict && dict.staff.teamPortalLink) || base.teamPortalLink,
      teamPortal: (useProviderDict && dict.staff.teamPortal) || base.teamPortal,
      addTeam: base.addTeam,
      staffTab: (useProviderDict && dict.staff.staffTab) || base.staffTab,
      attendanceTab:
        (useProviderDict && dict.staff.attendanceTab) || base.attendanceTab,
      leavesTab: (useProviderDict && dict.staff.leavesTab) || base.leavesTab,
      overtimeTab:
        (useProviderDict && dict.staff.overtimeTab) || base.overtimeTab,
      downloadPdf:
        (useProviderDict && dict.staff.downloadPdf) || base.downloadPdf,
      downloadExcel:
        (useProviderDict && dict.staff.downloadExcel) || base.downloadExcel,
      noStaff: (useProviderDict && dict.staff.noStaff) || base.noStaff,
      active: (useProviderDict && dict.staff.active) || base.active,
      inactive: (useProviderDict && dict.staff.inactive) || base.inactive,
      loading: (useProviderDict && dict.common.loading) || base.loading,
      role: (useProviderDict && dict.common.role) || base.role,
      name: (useProviderDict && dict.common.name) || base.name,
      status: (useProviderDict && dict.common.status) || base.status,
      edit: (useProviderDict && dict.common.edit) || base.edit,
      remove: (useProviderDict && dict.common.delete) || base.remove,
      cancel: (useProviderDict && dict.common.cancel) || base.cancel,
      close: (useProviderDict && dict.common.close) || base.close,
    };
  }, [lang, providerLang, dict]);

  const handleLogout = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // ignore
      }
    }
    router.push('/admin/login');
  }, [router]);

  const notify = useCallback(
    (type: 'success' | 'error' | 'warning', text: string) => {
      setFeedback({ type, text });
      window.setTimeout(() => {
        setFeedback((cur) => (cur?.text === text ? null : cur));
      }, type === 'warning' ? 9000 : 5000);
    },
    []
  );

  const triggerSaveScheduleReminder = useCallback(
    (tab: ScheduleTabKey) => {
      if (tab === 'next_month') {
        setHasNextMonthUnsavedChanges(true);
      } else {
        setHasCurrentMonthUnsavedChanges(true);
      }
      notify('warning', t.saveScheduleReminder);
    },
    [notify, t.saveScheduleReminder]
  );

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

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.lang = lang;
    document.documentElement.dir = dir;
  }, [theme, lang, dir]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setBackupModalOpen(false);
      setTemplateModalOpen(false);
      setUploadModalState(null);
      setDownloadModalOpen(false);
      setEditingMember(null);
      setEditingAttendance(null);
      setEditingCell(null);
      setAddTeamModalOpen(false);
      setSubscriptionStatus((prev) =>
        prev.mode === 'grace' ? { ...prev, showGraceModal: false } : prev
      );
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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

  const toggleExportRole = (r: StaffRole) => {
    setExportRoles((prev) => {
      if (prev.includes(r)) {
        if (prev.length === 1) return prev;
        return prev.filter((item) => item !== r);
      }
      return [...prev, r];
    });
  };

  const teamPortalUrl = useMemo(() => {
    if (!restaurantId) return '/staff';
    const rel = `/staff/${encodeURIComponent(restaurantId)}`;
    return origin ? `${origin}${rel}` : rel;
  }, [restaurantId, origin]);

  const zonedNow = useMemo(
    () => getZonedDateParts(restaurantMeta.timezone),
    [restaurantMeta.timezone]
  );

  // إعادة تقييم الاشتراك دورياً حسب timezone المطعم
  useEffect(() => {
    const recompute = () => {
      const nextEval = evaluateRestaurantSubscription({
        expiresAt: restaurantMeta.subscription_expires_at,
        graceStartedAt: restaurantMeta.grace_period_started_at,
        timeZone: restaurantMeta.timezone,
      });
      setSubscriptionStatus((prev) => ({
        ...nextEval,
        showGraceModal:
          nextEval.mode === 'grace'
            ? prev.mode === 'grace'
              ? prev.showGraceModal
              : true
            : false,
      }));
    };

    recompute();
    const timer = window.setInterval(recompute, 30_000);
    return () => window.clearInterval(timer);
  }, [
    restaurantMeta.subscription_expires_at,
    restaurantMeta.grace_period_started_at,
    restaurantMeta.timezone,
  ]);

  const isDaysOneToSevenWindow = zonedNow.day >= 1 && zonedNow.day <= 7;

  useEffect(() => {
    if (
      !restaurantId ||
      subscriptionStatus.mode === 'locked' ||
      backupShownOnMountRef.current
    ) {
      return;
    }
    if (zonedNow.day >= 1 && zonedNow.day <= 7) {
      backupShownOnMountRef.current = true;
      setBackupModalOpen(true);
    }
  }, [restaurantId, zonedNow.day, subscriptionStatus.mode]);

  const isFutureScheduleDate = useCallback(
    (isoDate: string) => isoDate > zonedNow.isoDate,
    [zonedNow.isoDate]
  );

  const nextMonthYm = useMemo(
    () => shiftYearMonth(zonedNow.year, zonedNow.month, 1),
    [zonedNow.year, zonedNow.month]
  );

  const prevMonthYm = useMemo(
    () => shiftYearMonth(zonedNow.year, zonedNow.month, -1),
    [zonedNow.year, zonedNow.month]
  );

  const currentMonthLocalized = useMemo(
    () => getMonthNameLocalized(zonedNow.year, zonedNow.month, lang),
    [zonedNow.year, zonedNow.month, lang]
  );

  const nextMonthLocalized = useMemo(
    () => getMonthNameLocalized(nextMonthYm.year, nextMonthYm.month, lang),
    [nextMonthYm.year, nextMonthYm.month, lang]
  );

  const currentMonthTabLabel = `${currentMonthLocalized} ${t.scheduleSuffix}`;
  const nextMonthTabLabel = `${nextMonthLocalized} ${t.scheduleSuffix}`;
  const addNextMonthScheduleLabel = `Add ${nextMonthLocalized} Schedule`;

  useEffect(() => {
    const nextWeek = getNextWeekMondayToSundayRange(zonedNow.isoDate);
    setExportFrom((prev) => prev || nextWeek.from);
    setExportTo((prev) => prev || nextWeek.to);
  }, [zonedNow.isoDate]);

  const monthDays = useMemo(
    () => buildMonthDays(zonedNow.year, zonedNow.month, lang),
    [zonedNow.year, zonedNow.month, lang]
  );

  const nextMonthDays = useMemo(
    () => buildMonthDays(nextMonthYm.year, nextMonthYm.month, lang),
    [nextMonthYm.year, nextMonthYm.month, lang]
  );

  const monthStartIso =
    monthDays[0]?.isoDate ??
    `${zonedNow.year}-${String(zonedNow.month).padStart(2, '0')}-01`;
  const monthEndIso = monthDays[monthDays.length - 1]?.isoDate ?? monthStartIso;

  const nextMonthStartIso =
    nextMonthDays[0]?.isoDate ??
    `${nextMonthYm.year}-${String(nextMonthYm.month).padStart(2, '0')}-01`;
  const nextMonthEndIso =
    nextMonthDays[nextMonthDays.length - 1]?.isoDate ?? nextMonthStartIso;

  const prevMonthDays = useMemo(
    () => buildMonthDays(prevMonthYm.year, prevMonthYm.month, lang),
    [prevMonthYm.year, prevMonthYm.month, lang]
  );
  const prevMonthStartIso =
    prevMonthDays[0]?.isoDate ??
    `${prevMonthYm.year}-${String(prevMonthYm.month).padStart(2, '0')}-01`;
  const prevMonthEndIso =
    prevMonthDays[prevMonthDays.length - 1]?.isoDate ?? prevMonthStartIso;

  const monthTitle = useMemo(
    () => getMonthTitleLocalized(zonedNow.year, zonedNow.month, lang),
    [zonedNow.year, zonedNow.month, lang]
  );

  const nextMonthTitle = useMemo(
    () => getMonthTitleLocalized(nextMonthYm.year, nextMonthYm.month, lang),
    [nextMonthYm.year, nextMonthYm.month, lang]
  );

  const activeScheduleTab: ScheduleTabKey =
    activeSection === 'next_month' ? 'next_month' : 'current_month';

  const activeDays =
    activeScheduleTab === 'next_month' ? nextMonthDays : monthDays;
  const activeDrafts =
    activeScheduleTab === 'next_month' ? nextMonthDrafts : currentMonthDrafts;
  const activeMonthTitle =
    activeScheduleTab === 'next_month' ? nextMonthTitle : monthTitle;
  const activeRangeStart =
    activeScheduleTab === 'next_month' ? nextMonthStartIso : monthStartIso;
  const activeRangeEnd =
    activeScheduleTab === 'next_month' ? nextMonthEndIso : monthEndIso;

  const hasCurrentOrPrevMonthScheduleInDb =
    currentMonthSchedules.length > 0 || prevMonthSchedules.length > 0;

  const currentMonthDownloadBlinkCls =
    isDaysOneToSevenWindow && hasCurrentOrPrevMonthScheduleInDb
      ? 'save-schedule-blink'
      : '';

  const attendancePdfBlinkCls =
    isDaysOneToSevenWindow &&
    (attendanceRows.length > 0 || hasCurrentOrPrevMonthScheduleInDb)
      ? 'save-schedule-blink'
      : '';

  const nextMonthDownloadBlinkCls = hasNextMonthUnsavedChanges
    ? 'save-schedule-blink'
    : '';

  const isCurrentMonthScheduleMissing = useMemo(() => {
    if (staffList.length === 0) return false;
    const staffWithRows = new Set(
      currentMonthSchedules
        .filter((r) => r.restaurant_id === restaurantId)
        .map((r) => r.staff_id)
    );
    return staffList.some((m) => !staffWithRows.has(m.id));
  }, [staffList, currentMonthSchedules, restaurantId]);

  const isNextMonthScheduleMissing = useMemo(() => {
    if (staffList.length === 0) return false;
    const staffWithRows = new Set(
      nextMonthSchedules
        .filter((r) => r.restaurant_id === restaurantId)
        .map((r) => r.staff_id)
    );
    return staffList.some((m) => !staffWithRows.has(m.id));
  }, [staffList, nextMonthSchedules, restaurantId]);

  const showAddScheduleButton =
    activeScheduleTab === 'next_month'
      ? isNextMonthScheduleMissing
      : isCurrentMonthScheduleMissing;

  const loadAllData = useCallback(async () => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', UI_COPY.ar.missingSupabaseError);
      return;
    }

    const reqId = ++loadRequestRef.current;
    setLoading(true);
    try {
      const restRes = await supabase
        .from('restaurants')
        .select(
          'name, logo_url, timezone, preferred_language, working_hours, subscription_expires_at, grace_period_started_at'
        )
        .eq('id', restaurantId)
        .maybeSingle();

      if (reqId !== loadRequestRef.current) return;

      let resolvedLang: PreferredLanguage = lang;
      let resolvedTimezone = restaurantMeta.timezone || 'Africa/Casablanca';
      let expiresAt: string | null = null;
      let graceStartedAt: string | null = null;

      if (restRes.data) {
        resolvedLang = normalizeLanguage(restRes.data.preferred_language);
        resolvedTimezone = String(
          restRes.data.timezone || 'Africa/Casablanca'
        );
        expiresAt = restRes.data.subscription_expires_at
          ? String(restRes.data.subscription_expires_at)
          : null;
        graceStartedAt = restRes.data.grace_period_started_at
          ? String(restRes.data.grace_period_started_at)
          : null;

        setRestaurantMeta({
          name: String(restRes.data.name || ''),
          logo_url: restRes.data.logo_url
            ? String(restRes.data.logo_url)
            : null,
          timezone: resolvedTimezone,
          preferred_language: resolvedLang,
          working_hours:
            (restRes.data.working_hours as Partial<
              Record<WeekDayKey, WorkingDayConfig>
            > | null) ?? null,
          subscription_expires_at: expiresAt,
          grace_period_started_at: graceStartedAt,
        });
        syncRestaurantLanguage(resolvedLang, false);
      }

      const subEval = evaluateRestaurantSubscription({
        expiresAt,
        graceStartedAt,
        timeZone: resolvedTimezone,
      });

      setSubscriptionStatus((prev) => ({
        ...subEval,
        showGraceModal:
          subEval.mode === 'grace'
            ? prev.mode === 'grace'
              ? prev.showGraceModal
              : true
            : false,
      }));

      // إذا وصل أو تجاوز grace_period_started_at نقفل الصفحة بالكامل ولا نحمل بقية البيانات
      if (subEval.mode === 'locked') {
        return;
      }

      const [
        staffRes,
        prevSchedRes,
        currSchedRes,
        nextSchedRes,
        attRes,
        leavesRes,
      ] = await Promise.all([
        supabase
          .from('restaurant_staff')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .order('full_name', { ascending: true }),
        supabase
          .from('staff_monthly_schedules')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .gte('work_date', prevMonthStartIso)
          .lte('work_date', prevMonthEndIso),
        supabase
          .from('staff_monthly_schedules')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .gte('work_date', monthStartIso)
          .lte('work_date', monthEndIso),
        supabase
          .from('staff_monthly_schedules')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .gte('work_date', nextMonthStartIso)
          .lte('work_date', nextMonthEndIso),
        supabase
          .from('staff_attendance')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .order('work_date', { ascending: false }),
        supabase
          .from('staff_leaves_holidays')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .order('created_at', { ascending: false }),
      ]);

      if (reqId !== loadRequestRef.current) return;

      if (staffRes.error) throw staffRes.error;
      if (prevSchedRes.error) throw prevSchedRes.error;
      if (currSchedRes.error) throw currSchedRes.error;
      if (nextSchedRes.error) throw nextSchedRes.error;
      if (attRes.error) throw attRes.error;
      if (leavesRes.error) throw leavesRes.error;

      const members = ((staffRes.data ?? []) as StaffMember[])
        .filter((m) => m.restaurant_id === restaurantId)
        .map((m) => ({
          ...m,
          role: normalizeStaffRole(m.role),
        }));
      const memberIds = new Set(members.map((m) => m.id));

      setStaffList(members);
      setPrevMonthSchedules(
        ((prevSchedRes.data ?? []) as MonthlyScheduleRow[]).filter(
          (r) => r.restaurant_id === restaurantId && memberIds.has(r.staff_id)
        )
      );
      setCurrentMonthSchedules(
        ((currSchedRes.data ?? []) as MonthlyScheduleRow[]).filter(
          (r) => r.restaurant_id === restaurantId && memberIds.has(r.staff_id)
        )
      );
      setNextMonthSchedules(
        ((nextSchedRes.data ?? []) as MonthlyScheduleRow[]).filter(
          (r) => r.restaurant_id === restaurantId && memberIds.has(r.staff_id)
        )
      );
      setAttendanceRows(
        ((attRes.data ?? []) as AttendanceRecord[]).filter(
          (r) => r.restaurant_id === restaurantId
        )
      );
      setLeavesList(
        ((leavesRes.data ?? []) as LeaveHolidayRow[]).filter(
          (r) => r.restaurant_id === restaurantId
        )
      );
      setLeaveStaffId((prev) =>
        members.some((m) => m.id === prev) ? prev : members[0]?.id || ''
      );
    } catch (err) {
      if (reqId !== loadRequestRef.current) return;
      const msg =
        (err as { message?: string })?.message || UI_COPY[lang].loadFailedError;
      notify('error', msg);
    } finally {
      if (reqId === loadRequestRef.current) {
        setLoading(false);
      }
    }
  }, [
    restaurantId,
    prevMonthStartIso,
    prevMonthEndIso,
    monthStartIso,
    monthEndIso,
    nextMonthStartIso,
    nextMonthEndIso,
    notify,
    lang,
    restaurantMeta.timezone,
    syncRestaurantLanguage,
  ]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

  useEffect(() => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase
      .channel(`restaurant-meta-${restaurantId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'restaurants',
          filter: `id=eq.${restaurantId}`,
        },
        (payload) => {
          const row = payload.new as Partial<RestaurantMeta> | undefined;
          if (!row) return;
          const nextLang = row.preferred_language
            ? normalizeLanguage(row.preferred_language)
            : undefined;
          if (nextLang) {
            syncRestaurantLanguage(nextLang, false);
          }
          setRestaurantMeta((prev) => {
            const updated: RestaurantMeta = {
              name: typeof row.name === 'string' ? row.name : prev.name,
              logo_url:
                row.logo_url !== undefined ? row.logo_url : prev.logo_url,
              timezone:
                typeof row.timezone === 'string'
                  ? row.timezone
                  : prev.timezone,
              preferred_language: nextLang ?? prev.preferred_language,
              working_hours:
                row.working_hours !== undefined
                  ? row.working_hours
                  : prev.working_hours,
              subscription_expires_at:
                row.subscription_expires_at !== undefined
                  ? row.subscription_expires_at
                  : prev.subscription_expires_at,
              grace_period_started_at:
                row.grace_period_started_at !== undefined
                  ? row.grace_period_started_at
                  : prev.grace_period_started_at,
            };

            const subEval = evaluateRestaurantSubscription({
              expiresAt: updated.subscription_expires_at,
              graceStartedAt: updated.grace_period_started_at,
              timeZone: updated.timezone,
            });
            setSubscriptionStatus((curr) => ({
              ...subEval,
              showGraceModal:
                subEval.mode === 'grace'
                  ? curr.mode === 'grace'
                    ? curr.showGraceModal
                    : true
                  : false,
            }));

            return updated;
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [restaurantId, syncRestaurantLanguage]);

  const filteredStaffList = useMemo(() => {
    const q = staffSearch.trim().toLowerCase();
    if (!q) return staffList;
    return staffList.filter((m) =>
      [m.full_name, m.role, m.username, m.phone || '', m.id]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }, [staffList, staffSearch]);

  const approvedLeaveLocksByStaffDate = useMemo(() => {
    const map = new Map<string, ApprovedLeaveLock>();
    for (const lv of leavesList) {
      if (lv.approval_status !== 'approved') continue;
      const dates = enumerateIsoDatesInRange(lv.date_from, lv.date_to);
      const noteType: 'vacation' | 'holiday' =
        lv.leave_type === 'holiday' ? 'holiday' : 'vacation';
      const reason =
        lv.reason?.trim() ||
        (noteType === 'holiday' ? t.holiday : t.vacation);
      for (const d of dates) {
        map.set(`${lv.staff_id}__${d.isoDate}`, {
          noteType,
          reason,
          dateFrom: lv.date_from,
          dateTo: lv.date_to,
        });
      }
    }
    return map;
  }, [leavesList, t.holiday, t.vacation]);

  useEffect(() => {
    setCurrentMonthDrafts(
      buildDraftsForMonth({
        staffList,
        days: monthDays,
        rows: currentMonthSchedules,
        locks: approvedLeaveLocksByStaffDate,
        workingHours: restaurantMeta.working_hours,
      })
    );
  }, [
    staffList,
    monthDays,
    currentMonthSchedules,
    approvedLeaveLocksByStaffDate,
    restaurantMeta.working_hours,
  ]);

  useEffect(() => {
    setNextMonthDrafts(
      buildDraftsForMonth({
        staffList,
        days: nextMonthDays,
        rows: nextMonthSchedules,
        locks: approvedLeaveLocksByStaffDate,
        workingHours: restaurantMeta.working_hours,
      })
    );
  }, [
    staffList,
    nextMonthDays,
    nextMonthSchedules,
    approvedLeaveLocksByStaffDate,
    restaurantMeta.working_hours,
  ]);

  const scheduleByStaffDate = useMemo(() => {
    const map = new Map<string, MonthlyScheduleRow>();
    for (const row of currentMonthSchedules) {
      map.set(`${row.staff_id}__${row.work_date}`, row);
    }
    for (const row of nextMonthSchedules) {
      map.set(`${row.staff_id}__${row.work_date}`, row);
    }
    return map;
  }, [currentMonthSchedules, nextMonthSchedules]);

  const purgePreviousMonthFromDay8 = useCallback(
    async (supabase: SupabaseClient): Promise<boolean> => {
      if (!restaurantId || zonedNow.day < 8) return false;
      const { error } = await supabase
        .from('staff_monthly_schedules')
        .delete()
        .eq('restaurant_id', restaurantId)
        .gte('work_date', prevMonthStartIso)
        .lte('work_date', prevMonthEndIso);
      if (error) throw error;
      return true;
    },
    [restaurantId, zonedNow.day, prevMonthStartIso, prevMonthEndIso]
  );

  const buildScheduleRowsForStaffAndDays = useCallback(
    (
      member: StaffMember,
      days: MonthDayMeta[],
      draftsSource: Record<string, Record<string, CellDraft>>,
      allowAllDaysInRange = false
    ): Omit<MonthlyScheduleRow, 'id'>[] => {
      const payload: Omit<MonthlyScheduleRow, 'id'>[] = [];
      for (const day of days) {
        if (!allowAllDaysInRange && !isFutureScheduleDate(day.isoDate)) continue;

        const lockedLeave = approvedLeaveLocksByStaffDate.get(
          `${member.id}__${day.isoDate}`
        );
        const draft = draftsSource[member.id]?.[day.isoDate];

        if (lockedLeave) {
          payload.push({
            restaurant_id: restaurantId,
            staff_id: member.id,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: null,
            end_time: null,
            is_day_off_or_leave: true,
            day_note_type: lockedLeave.noteType,
            owner_note: lockedLeave.reason,
          });
        } else if (draft?.is_day_off_or_leave) {
          payload.push({
            restaurant_id: restaurantId,
            staff_id: member.id,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: null,
            end_time: null,
            is_day_off_or_leave: true,
            day_note_type:
              draft.day_note_type === 'none' ? 'day_off' : draft.day_note_type,
            owner_note: draft.owner_note.trim() || null,
          });
        } else {
          const wh = restaurantMeta.working_hours?.[day.dayKey];
          const defaultStart =
            wh?.open && normalizeHhMm(wh.open)
              ? normalizeHhMm(wh.open)!
              : draft?.start_time || '09:00';
          const defaultClose =
            wh?.close && normalizeHhMm(wh.close)
              ? normalizeHhMm(wh.close)!
              : draft?.end_time || '17:00';
          const start = draft?.start_time || defaultStart;
          const end =
            draft?.end_time && draft.end_time > start
              ? draft.end_time
              : defaultClose > start
              ? defaultClose
              : '22:00';

          payload.push({
            restaurant_id: restaurantId,
            staff_id: member.id,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: toTimeWithSeconds(start),
            end_time: toTimeWithSeconds(end),
            is_day_off_or_leave: false,
            day_note_type: 'none',
            owner_note: draft?.owner_note?.trim() || null,
          });
        }
      }
      return payload;
    },
    [
      restaurantId,
      isFutureScheduleDate,
      approvedLeaveLocksByStaffDate,
      restaurantMeta.working_hours,
    ]
  );

  const handleAddScheduleForTab = async (tab: ScheduleTabKey) => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', t.missingSupabaseError);
      return;
    }

    const days = tab === 'next_month' ? nextMonthDays : monthDays;
    const draftsSource =
      tab === 'next_month' ? nextMonthDrafts : currentMonthDrafts;

    setAddingScheduleForTab(tab);
    try {
      const { data: freshStaffData, error: staffErr } = await supabase
        .from('restaurant_staff')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('full_name', { ascending: true });
      if (staffErr) throw staffErr;

      const members = ((freshStaffData ?? []) as StaffMember[])
        .filter((m) => m.restaurant_id === restaurantId)
        .map((m) => ({
          ...m,
          role: normalizeStaffRole(m.role),
        }));

      const payload: Omit<MonthlyScheduleRow, 'id'>[] = [];
      for (const member of members) {
        const memberRows = buildScheduleRowsForStaffAndDays(
          member,
          days,
          draftsSource,
          tab === 'next_month'
        );
        payload.push(...memberRows);
      }

      if (payload.length > 0) {
        const { error } = await supabase
          .from('staff_monthly_schedules')
          .upsert(payload, { onConflict: 'staff_id,work_date' });
        if (error) throw error;
      }

      if (tab === 'next_month') {
        setHasNextMonthUnsavedChanges(false);
      } else {
        setHasCurrentMonthUnsavedChanges(false);
      }
      notify(
        'success',
        `${t.scheduleCreatedForAll} (${
          tab === 'next_month' ? nextMonthTitle : monthTitle
        })`
      );
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.saveScheduleFailedError
      );
    } finally {
      setAddingScheduleForTab(null);
    }
  };

  const handleCopyStaffId = async (staffId: string) => {
    try {
      await navigator.clipboard.writeText(staffId);
      notify('success', t.idCopied);
    } catch {
      notify('error', t.copyFailed);
    }
  };

  const handleGenerateNextMonthSchedule = async () => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', t.missingSupabaseError);
      return;
    }

    setGeneratingNextMonth(true);
    try {
      const { data: freshStaffData, error: staffErr } = await supabase
        .from('restaurant_staff')
        .select('*')
        .eq('restaurant_id', restaurantId)
        .order('full_name', { ascending: true });
      if (staffErr) throw staffErr;

      const members = ((freshStaffData ?? []) as StaffMember[])
        .filter((m) => m.restaurant_id === restaurantId)
        .map((m) => ({
          ...m,
          role: normalizeStaffRole(m.role),
        }));

      const payload: Omit<MonthlyScheduleRow, 'id'>[] = [];
      for (const member of members) {
        payload.push(
          ...buildScheduleRowsForStaffAndDays(
            member,
            nextMonthDays,
            nextMonthDrafts,
            true
          )
        );
      }

      if (payload.length > 0) {
        const { error } = await supabase
          .from('staff_monthly_schedules')
          .upsert(payload, { onConflict: 'staff_id,work_date' });
        if (error) throw error;
      }

      setHasNextMonthUnsavedChanges(false);
      notify('success', `${t.nextMonthGenerated} (${nextMonthTitle})`);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.saveScheduleFailedError
      );
    } finally {
      setGeneratingNextMonth(false);
    }
  };

  const handleDownloadScheduleTemplate = async () => {
    let days: MonthDayMeta[] = monthDays;
    let suffix = `${zonedNow.year}-${String(zonedNow.month).padStart(
      2,
      '0'
    )}_schedule`;

    if (templateMode === 'next_month') {
      days = nextMonthDays;
      suffix = `${nextMonthYm.year}-${String(nextMonthYm.month).padStart(
        2,
        '0'
      )}_schedule`;
    } else if (templateMode === 'current_week') {
      const r = getCurrentWeekMondayToSundayRange(zonedNow.isoDate);
      days = enumerateDaysBetween(r.from, r.to, lang);
      suffix = `week_${r.from}_to_${r.to}`;
    } else if (templateMode === 'next_week') {
      const r = getNextWeekMondayToSundayRange(zonedNow.isoDate);
      days = enumerateDaysBetween(r.from, r.to, lang);
      suffix = `next_week_${r.from}_to_${r.to}`;
    }

    const draftsSource =
      templateMode === 'next_month' ? nextMonthDrafts : currentMonthDrafts;

    setDownloadingTemplate(true);
    try {
      await downloadHorizontalScheduleXlsx({
        filename: `schedule_template_${suffix}.xlsx`,
        restaurantName: restaurantMeta.name || restaurantId || 'Restaurant',
        days,
        staffList,
        scheduleDrafts: draftsSource,
        approvedLeaveLocksByStaffDate,
        leavesList,
        lang,
        t,
      });
      setTemplateModalOpen(false);
      notify('success', t.exportSuccess);
    } catch {
      notify('error', t.excelExportError);
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleUploadScheduleFile = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !restaurantId) return;

    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', t.missingSupabaseError);
      return;
    }

    setUploadingSchedule(true);
    try {
      const buffer = await file.arrayBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const sheet =
        workbook.getWorksheet('Schedule') || workbook.worksheets[0];
      if (!sheet) {
        notify('error', t.excelSheetError);
        return;
      }

      let metaRowNum = -1;
      const dayGroups: {
        isoDate: string;
        startCol: number;
        finishCol: number;
      }[] = [];

      sheet.eachRow((row, rowNumber) => {
        if (metaRowNum !== -1) return;
        const c1 = extractExcelCellText(row.getCell(1).value).trim();
        if (c1 === '__META__') {
          metaRowNum = rowNumber;
          const seenDates = new Map<string, number[]>();
          row.eachCell((cell, colNumber) => {
            if (colNumber < 4) return;
            const val = extractExcelCellText(cell.value).trim();
            if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
              const arr = seenDates.get(val) ?? [];
              arr.push(colNumber);
              seenDates.set(val, arr);
            }
          });
          seenDates.forEach((cols, isoDate) => {
            const sorted = cols.sort((a, b) => a - b);
            dayGroups.push({
              isoDate,
              startCol: sorted[0],
              finishCol: sorted[1] ?? sorted[0],
            });
          });
        }
      });

      if (metaRowNum === -1 || dayGroups.length === 0) {
        notify('error', t.excelHeaderError);
        return;
      }

      const byId = new Map(staffList.map((m) => [m.id.toLowerCase(), m]));
      const byName = new Map(
        staffList.map((m) => [m.full_name.trim().toLowerCase(), m])
      );

      let appliedCount = 0;
      let touchedNextMonth = false;
      let touchedCurrentMonth = false;
      const matchedMembers = new Set<string>();
      const appliedDetails: AppliedImportDetail[] = [];
      const skippedDetails: SkippedImportDetail[] = [];
      const lockedDetails: LockedSkipDetail[] = [];
      const seenLockedKeys = new Set<string>();
      const seenSkippedKeys = new Set<string>();
      const upsertPayload: Omit<MonthlyScheduleRow, 'id'>[] = [];

      for (let r = metaRowNum + 3; r <= sheet.rowCount; r++) {
        const row = sheet.getRow(r);
        const rawNameText = extractExcelCellText(row.getCell(1).value).trim();
        const rawIdText = extractExcelCellText(row.getCell(3).value).trim();

        if (!rawNameText && !rawIdText) continue;
        if (
          rawNameText.toLowerCase().includes('approved leaves') ||
          rawNameText.includes('إشعارات العطل')
        ) {
          break;
        }

        const member =
          byId.get(rawIdText.toLowerCase()) ||
          byName.get(rawNameText.toLowerCase());
        if (!member || member.restaurant_id !== restaurantId) continue;

        matchedMembers.add(member.id);

        for (const group of dayGroups) {
          const startRaw = extractExcelCellText(
            row.getCell(group.startCol).value
          ).trim();
          const finishRaw = extractExcelCellText(
            row.getCell(group.finishCol).value
          ).trim();
          if (!startRaw && !finishRaw) continue;

          const attemptedLabel =
            startRaw === finishRaw || !finishRaw
              ? startRaw
              : `${startRaw} → ${finishRaw}`;

          const lockedLeave = approvedLeaveLocksByStaffDate.get(
            `${member.id}__${group.isoDate}`
          );

          if (!isFutureScheduleDate(group.isoDate)) {
            const skipKey = `${member.id}__${group.isoDate}__past`;
            if (!seenSkippedKeys.has(skipKey)) {
              seenSkippedKeys.add(skipKey);
              skippedDetails.push({
                staffId: member.id,
                staffName: member.full_name,
                isoDate: group.isoDate,
                reasonKind: 'past_or_today',
                attemptedValue: attemptedLabel,
              });
            }
            continue;
          }

          const dt = new Date(`${group.isoDate}T00:00:00Z`);
          const jsDay = dt.getUTCDay();
          const dayKey = WEEK_DAYS[jsDay === 0 ? 6 : jsDay - 1].key;

          const combinedUpper = (startRaw || finishRaw).toUpperCase();

          if (lockedLeave) {
            const lockKey = `${member.id}__${group.isoDate}`;
            if (!seenLockedKeys.has(lockKey)) {
              seenLockedKeys.add(lockKey);
              lockedDetails.push({
                staffId: member.id,
                staffName: member.full_name,
                isoDate: group.isoDate,
                noteType: lockedLeave.noteType,
                reason: lockedLeave.reason,
                attemptedValue: attemptedLabel,
              });
            }
            const skipKey = `${member.id}__${group.isoDate}__leave`;
            if (!seenSkippedKeys.has(skipKey)) {
              seenSkippedKeys.add(skipKey);
              skippedDetails.push({
                staffId: member.id,
                staffName: member.full_name,
                isoDate: group.isoDate,
                reasonKind: 'approved_leave',
                attemptedValue: attemptedLabel,
              });
            }
            continue;
          }

          if (
            combinedUpper === 'OFF' ||
            combinedUpper === 'VAC' ||
            combinedUpper === 'VACATION' ||
            combinedUpper === 'PH' ||
            combinedUpper === 'HOL' ||
            combinedUpper === 'HOLIDAY'
          ) {
            const noteType: DayNoteType =
              combinedUpper === 'VAC' || combinedUpper === 'VACATION'
                ? 'vacation'
                : combinedUpper === 'PH' ||
                  combinedUpper === 'HOL' ||
                  combinedUpper === 'HOLIDAY'
                ? 'holiday'
                : 'day_off';

            upsertPayload.push({
              restaurant_id: restaurantId,
              staff_id: member.id,
              work_date: group.isoDate,
              day_of_week: dayKey,
              start_time: null,
              end_time: null,
              is_day_off_or_leave: true,
              day_note_type: noteType,
              owner_note: null,
            });
            appliedDetails.push({
              staffId: member.id,
              staffName: member.full_name,
              isoDate: group.isoDate,
              summary: getDayOffLabel(noteType, t),
            });
            appliedCount++;
            if (group.isoDate >= nextMonthStartIso) touchedNextMonth = true;
            else touchedCurrentMonth = true;
            continue;
          }

          const startNorm = normalizeHhMm(startRaw);
          const finishNorm = normalizeHhMm(finishRaw);
          if (startNorm && finishNorm && finishNorm > startNorm) {
            upsertPayload.push({
              restaurant_id: restaurantId,
              staff_id: member.id,
              work_date: group.isoDate,
              day_of_week: dayKey,
              start_time: toTimeWithSeconds(startNorm),
              end_time: toTimeWithSeconds(finishNorm),
              is_day_off_or_leave: false,
              day_note_type: 'none',
              owner_note: null,
            });
            appliedDetails.push({
              staffId: member.id,
              staffName: member.full_name,
              isoDate: group.isoDate,
              summary: `${startNorm} - ${finishNorm}`,
            });
            appliedCount++;
            if (group.isoDate >= nextMonthStartIso) touchedNextMonth = true;
            else touchedCurrentMonth = true;
          } else {
            const skipKey = `${member.id}__${group.isoDate}__invalid`;
            if (!seenSkippedKeys.has(skipKey)) {
              seenSkippedKeys.add(skipKey);
              skippedDetails.push({
                staffId: member.id,
                staffName: member.full_name,
                isoDate: group.isoDate,
                reasonKind: 'invalid_shift',
                attemptedValue: attemptedLabel,
              });
            }
          }
        }
      }

      if (upsertPayload.length > 0) {
        const { error } = await supabase
          .from('staff_monthly_schedules')
          .upsert(upsertPayload, { onConflict: 'staff_id,work_date' });
        if (error) throw error;
      }

      await loadAllData();

      setUploadModalState({
        appliedCount,
        matchedMembersCount: matchedMembers.size,
        savedToDb: upsertPayload.length > 0,
        appliedDetails,
        skippedDetails,
        lockedDetails,
      });

      if (appliedCount > 0 || upsertPayload.length > 0) {
        if (touchedNextMonth) {
          setHasNextMonthUnsavedChanges(true);
        }
        if (touchedCurrentMonth) {
          triggerSaveScheduleReminder('current_month');
        } else {
          notify('warning', t.saveScheduleReminder);
        }
      } else if (skippedDetails.some((d) => d.reasonKind === 'past_or_today')) {
        notify('warning', t.pastOrTodayLockedMsg);
      }
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.excelFileReadError
      );
    } finally {
      setUploadingSchedule(false);
    }
  };

  const handleExportSchedulePdf = async () => {
    const selectedRolesSet = new Set<StaffRole>(
      exportRoles.length > 0 ? exportRoles : ROLE_ORDER
    );

    let rangeDays: MonthDayMeta[] = activeDays;
    let rangeLabel = `${activeRangeStart} - ${activeRangeEnd}`;

    if (exportRangeMode === 'next_week') {
      const nextWeek = getNextWeekMondayToSundayRange(zonedNow.isoDate);
      rangeDays = enumerateDaysBetween(nextWeek.from, nextWeek.to, lang);
      rangeLabel = `${nextWeek.from} - ${nextWeek.to}`;
    } else if (exportRangeMode === 'custom') {
      if (!exportFrom || !exportTo || exportTo < exportFrom) {
        notify('error', t.invalidDateRangeError);
        return;
      }
      rangeDays = enumerateDaysBetween(exportFrom, exportTo, lang);
      rangeLabel = `${exportFrom} - ${exportTo}`;
    }

    let purged = false;
    let rangeSchedulesMap = scheduleByStaffDate;
    const supabase = getSupabaseClient();
    if (supabase && restaurantId && rangeDays.length > 0) {
      purged = await purgePreviousMonthFromDay8(supabase);
      if (
        rangeDays[0].isoDate < monthStartIso ||
        rangeDays[rangeDays.length - 1].isoDate > nextMonthEndIso
      ) {
        const { data } = await supabase
          .from('staff_monthly_schedules')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .gte('work_date', rangeDays[0].isoDate)
          .lte('work_date', rangeDays[rangeDays.length - 1].isoDate);
        if (data) {
          rangeSchedulesMap = new Map<string, MonthlyScheduleRow>();
          for (const r of data as MonthlyScheduleRow[]) {
            rangeSchedulesMap.set(`${r.staff_id}__${r.work_date}`, r);
          }
        }
      }
    }

    const restaurantTitle = restaurantMeta.name || restaurantId || 'Restaurant';

    const resolveCell = (member: StaffMember, day: MonthDayMeta) => {
      const locked = approvedLeaveLocksByStaffDate.get(
        `${member.id}__${day.isoDate}`
      );
      if (locked) {
        return { text: getDayOffCode(locked.noteType), isOff: true };
      }
      const draft =
        nextMonthDrafts[member.id]?.[day.isoDate] ??
        currentMonthDrafts[member.id]?.[day.isoDate];
      if (draft) {
        if (draft.is_day_off_or_leave) {
          return {
            text: getDayOffCode(draft.day_note_type || 'day_off'),
            isOff: true,
          };
        }
        return {
          text: `${draft.start_time || '09:00'}-${draft.end_time || '17:00'}`,
          isOff: false,
        };
      }
      const row = rangeSchedulesMap.get(`${member.id}__${day.isoDate}`);
      if (row?.is_day_off_or_leave) {
        return { text: getDayOffCode(row.day_note_type), isOff: true };
      }
      return {
        text: `${formatTimeShort(row?.start_time || '09:00')}-${formatTimeShort(
          row?.end_time || '17:00'
        )}`,
        isOff: false,
      };
    };

    const thDays = rangeDays
      .map(
        (d) =>
          `<th>${escapeHtml(d.shortLabel)} ${
            d.dayOfMonth
          }<br/><span style="font-weight:400;font-size:8px">${d.isoDate.slice(
            5
          )}</span></th>`
      )
      .join('');

    const groupedSections: string[] = [];
    const totalCols = 2 + rangeDays.length;

    for (const roleKey of ROLE_ORDER) {
      if (!selectedRolesSet.has(roleKey)) continue;
      const roleMembers = staffList.filter(
        (m) => normalizeStaffRole(m.role) === roleKey
      );
      if (roleMembers.length === 0) continue;

      const roleTitle = getRoleLabel(roleKey, t);
      const bodyRows = roleMembers
        .map((member) => {
          const cells = rangeDays
            .map((d) => {
              const c = resolveCell(member, d);
              return `<td class="${c.isOff ? 'off' : ''}">${escapeHtml(
                c.text
              )}</td>`;
            })
            .join('');
          return `<tr><td class="name-col">${escapeHtml(
            member.full_name
          )}</td><td>${escapeHtml(roleTitle)}</td>${cells}</tr>`;
        })
        .join('');

      groupedSections.push(
        `<table><thead><tr><th>${escapeHtml(t.name)}</th><th>${escapeHtml(
          t.role
        )}</th>${thDays}</tr></thead><tbody><tr class="role-row"><td colspan="${totalCols}">${escapeHtml(
          roleTitle
        )} (${roleMembers.length})</td></tr>${bodyRows}</tbody></table>`
      );
    }

    const rolesSuffix =
      exportRoles.length === ROLE_ORDER.length
        ? ''
        : ` • ${exportRoles.map((r) => getRoleLabel(r, t)).join(', ')}`;

    const opened = openPrintablePdfReport({
      dir,
      orientation: 'landscape',
      restaurantName: restaurantTitle,
      logoUrl: restaurantMeta.logo_url,
      reportTitle: `${t.reportScheduleTitle} (${rangeLabel}${rolesSuffix})`,
      rangeLabel,
      hideHeaderMeta: true,
      hideFooterMeta: true,
      tableHtml: groupedSections.join(''),
    });

    if (!opened) {
      notify('error', t.popupBlocked);
      return;
    }

    setDownloadModalOpen(false);
    if (activeScheduleTab === 'next_month') {
      setHasNextMonthUnsavedChanges(false);
    }
    notify(
      'success',
      purged ? `${t.exportSuccess} • ${t.previousMonthPurged}` : t.exportSuccess
    );
    if (purged) {
      await loadAllData();
    }
  };

  const openCellEditor = (
    monthTab: ScheduleTabKey,
    staffId: string,
    day: MonthDayMeta
  ) => {
    if (!isFutureScheduleDate(day.isoDate)) {
      notify('warning', t.pastOrTodayLockedMsg);
      return;
    }
    if (approvedLeaveLocksByStaffDate.has(`${staffId}__${day.isoDate}`)) {
      return;
    }
    const sourceDrafts =
      monthTab === 'next_month' ? nextMonthDrafts : currentMonthDrafts;
    const current = sourceDrafts[staffId]?.[day.isoDate] ?? {
      start_time: '09:00',
      end_time: '17:00',
      is_day_off_or_leave: false,
      day_note_type: 'none' as DayNoteType,
      owner_note: '',
    };
    setEditingCell({
      monthTab,
      staffId,
      isoDate: day.isoDate,
      dayKey: day.dayKey,
    });
    setEditDraft({ ...current });
  };

  const handleApplyCellEdit = () => {
    if (!editingCell) return;
    if (!isFutureScheduleDate(editingCell.isoDate)) {
      setEditingCell(null);
      notify('warning', t.pastOrTodayLockedMsg);
      return;
    }
    if (!editDraft.is_day_off_or_leave) {
      if (!editDraft.start_time || !editDraft.end_time) {
        notify('error', t.endAfterStartError);
        return;
      }
      if (editDraft.end_time <= editDraft.start_time) {
        notify('error', t.endAfterStartError);
        return;
      }
    }

    const updatedCell: CellDraft = {
      ...editDraft,
      day_note_type: editDraft.is_day_off_or_leave
        ? editDraft.day_note_type === 'none'
          ? 'day_off'
          : editDraft.day_note_type
        : 'none',
    };

    const sourceDrafts =
      editingCell.monthTab === 'next_month'
        ? nextMonthDrafts
        : currentMonthDrafts;
    const nextDrafts: Record<string, Record<string, CellDraft>> = {
      ...sourceDrafts,
      [editingCell.staffId]: {
        ...(sourceDrafts[editingCell.staffId] || {}),
        [editingCell.isoDate]: updatedCell,
      },
    };

    if (editingCell.monthTab === 'next_month') {
      setNextMonthDrafts(nextDrafts);
    } else {
      setCurrentMonthDrafts(nextDrafts);
    }
    setEditingCell(null);
    triggerSaveScheduleReminder(editingCell.monthTab);
  };

  const handleSaveMonthlySchedule = async () => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingSchedule(true);
    try {
      const payload: Omit<MonthlyScheduleRow, 'id'>[] = [];

      for (const member of staffList) {
        const memberDrafts = activeDrafts[member.id] || {};
        for (const day of activeDays) {
          if (!isFutureScheduleDate(day.isoDate)) continue;

          const cell = memberDrafts[day.isoDate];
          if (!cell) continue;

          if (!cell.is_day_off_or_leave && cell.end_time <= cell.start_time) {
            notify(
              'error',
              `${member.full_name} (${day.isoDate}): ${t.endAfterStartError}`
            );
            setSavingSchedule(false);
            return;
          }

          payload.push({
            restaurant_id: restaurantId,
            staff_id: member.id,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: cell.is_day_off_or_leave
              ? null
              : toTimeWithSeconds(cell.start_time),
            end_time: cell.is_day_off_or_leave
              ? null
              : toTimeWithSeconds(cell.end_time),
            is_day_off_or_leave: cell.is_day_off_or_leave,
            day_note_type: cell.is_day_off_or_leave
              ? cell.day_note_type === 'none'
                ? 'day_off'
                : cell.day_note_type
              : 'none',
            owner_note: cell.owner_note.trim() || null,
          });
        }
      }

      if (payload.length > 0) {
        const { error } = await supabase
          .from('staff_monthly_schedules')
          .upsert(payload, { onConflict: 'staff_id,work_date' });
        if (error) throw error;
      }

      const purged = await purgePreviousMonthFromDay8(supabase);

      if (activeScheduleTab === 'next_month') {
        setHasNextMonthUnsavedChanges(false);
      } else {
        setHasCurrentMonthUnsavedChanges(false);
      }
      notify(
        'success',
        purged
          ? `${t.savedSchedule} (${activeMonthTitle}) • ${t.previousMonthPurged}`
          : `${t.savedSchedule} (${activeMonthTitle})`
      );
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.saveScheduleFailedError
      );
    } finally {
      setSavingSchedule(false);
    }
  };

  const syncLeaveToMonthlySchedules = useCallback(
    async (
      supabase: SupabaseClient,
      leave: Pick<
        LeaveHolidayRow,
        | 'restaurant_id'
        | 'staff_id'
        | 'leave_type'
        | 'date_from'
        | 'date_to'
        | 'reason'
      >
    ) => {
      const dates = enumerateIsoDatesInRange(
        leave.date_from,
        leave.date_to
      ).filter((d) => isFutureScheduleDate(d.isoDate));
      if (dates.length === 0) return;

      const noteType: DayNoteType =
        leave.leave_type === 'holiday' ? 'holiday' : 'vacation';
      const labelNote =
        leave.reason?.trim() ||
        (leave.leave_type === 'holiday' ? t.holiday : t.vacation);

      const payload: Omit<MonthlyScheduleRow, 'id'>[] = dates.map((d) => ({
        restaurant_id: leave.restaurant_id,
        staff_id: leave.staff_id,
        work_date: d.isoDate,
        day_of_week: d.dayKey,
        start_time: null,
        end_time: null,
        is_day_off_or_leave: true,
        day_note_type: noteType,
        owner_note: labelNote,
      }));

      const { error } = await supabase
        .from('staff_monthly_schedules')
        .upsert(payload, { onConflict: 'staff_id,work_date' });
      if (error) throw error;
    },
    [t.holiday, t.vacation, isFutureScheduleDate]
  );

  const handleLeaveStatusChange = async (
    leave: LeaveHolidayRow,
    nextStatus: ApprovalStatus
  ) => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setUpdatingLeaveId(leave.id);
    try {
      let reviewerId: string | null = null;
      if (nextStatus !== 'pending') {
        try {
          const { data: userRes } = await supabase.auth.getUser();
          reviewerId = userRes?.user?.id ?? null;
        } catch {
          reviewerId = null;
        }
      }

      const { error } = await supabase
        .from('staff_leaves_holidays')
        .update({
          approval_status: nextStatus,
          reviewed_by: nextStatus === 'pending' ? null : reviewerId,
          reviewed_at:
            nextStatus === 'pending' ? null : new Date().toISOString(),
        })
        .eq('id', leave.id)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;

      if (nextStatus === 'approved') {
        await syncLeaveToMonthlySchedules(supabase, leave);
        notify('success', t.leaveApprovedSynced);
      } else if (nextStatus === 'rejected') {
        notify('success', t.leaveRejected);
      } else {
        notify('success', t.leaveSaved);
      }

      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.updateLeaveFailedError
      );
    } finally {
      setUpdatingLeaveId(null);
    }
  };

  const handleCreateLeave = async (e: FormEvent) => {
    e.preventDefault();
    if (!restaurantId || !leaveStaffId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (dateTo < dateFrom) {
      notify('error', t.invalidDateRangeError);
      return;
    }

    setSavingLeave(true);
    try {
      let reviewerId: string | null = null;
      if (leaveInitialStatus !== 'pending') {
        try {
          const { data: userRes } = await supabase.auth.getUser();
          reviewerId = userRes?.user?.id ?? null;
        } catch {
          reviewerId = null;
        }
      }

      const newLeavePayload = {
        restaurant_id: restaurantId,
        staff_id: leaveStaffId,
        leave_type: leaveType,
        date_from: dateFrom,
        date_to: dateTo,
        reason: leaveReason.trim() || null,
        approval_status: leaveInitialStatus,
        reviewed_by: leaveInitialStatus === 'pending' ? null : reviewerId,
        reviewed_at:
          leaveInitialStatus === 'pending' ? null : new Date().toISOString(),
      };

      const { error } = await supabase
        .from('staff_leaves_holidays')
        .insert(newLeavePayload);
      if (error) throw error;

      if (leaveInitialStatus === 'approved') {
        await syncLeaveToMonthlySchedules(supabase, newLeavePayload);
      }

      setLeaveReason('');
      notify(
        'success',
        leaveInitialStatus === 'approved' ? t.leaveApprovedSynced : t.leaveSaved
      );
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.saveLeaveFailedError
      );
    } finally {
      setSavingLeave(false);
    }
  };

  const buildInitialScheduleForNewMember = useCallback(
    (staffId: string): Omit<MonthlyScheduleRow, 'id'>[] => {
      const startIso = zonedNow.isoDate;
      const combinedDays = [...monthDays, ...nextMonthDays].filter(
        (day, idx, arr) =>
          day.isoDate >= startIso &&
          arr.findIndex((d) => d.isoDate === day.isoDate) === idx
      );

      const leaveLocksForMember = leavesList.filter(
        (lv) =>
          lv.restaurant_id === restaurantId &&
          lv.staff_id === staffId &&
          lv.approval_status === 'approved' &&
          lv.date_to >= startIso
      );

      return combinedDays.map((day) => {
        const matchedLeave = leaveLocksForMember.find(
          (lv) => day.isoDate >= lv.date_from && day.isoDate <= lv.date_to
        );

        if (matchedLeave) {
          const noteType: DayNoteType =
            matchedLeave.leave_type === 'holiday' ? 'holiday' : 'vacation';
          return {
            restaurant_id: restaurantId,
            staff_id: staffId,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: null,
            end_time: null,
            is_day_off_or_leave: true,
            day_note_type: noteType,
            owner_note:
              matchedLeave.reason?.trim() ||
              (noteType === 'holiday' ? t.holiday : t.vacation),
          };
        }

        const wh = restaurantMeta.working_hours?.[day.dayKey];
        const isClosed =
          wh && typeof wh.is_open === 'boolean'
            ? !wh.is_open
            : day.dayKey === 'sunday';

        if (isClosed) {
          return {
            restaurant_id: restaurantId,
            staff_id: staffId,
            work_date: day.isoDate,
            day_of_week: day.dayKey,
            start_time: null,
            end_time: null,
            is_day_off_or_leave: true,
            day_note_type: 'day_off',
            owner_note: null,
          };
        }

        const startNorm =
          wh?.open && normalizeHhMm(wh.open) ? normalizeHhMm(wh.open)! : '09:00';
        const closeNorm =
          wh?.close && normalizeHhMm(wh.close)
            ? normalizeHhMm(wh.close)!
            : '17:00';
        const safeEnd = closeNorm > startNorm ? closeNorm : '22:00';

        return {
          restaurant_id: restaurantId,
          staff_id: staffId,
          work_date: day.isoDate,
          day_of_week: day.dayKey,
          start_time: toTimeWithSeconds(startNorm),
          end_time: toTimeWithSeconds(safeEnd),
          is_day_off_or_leave: false,
          day_note_type: 'none',
          owner_note: null,
        };
      });
    },
    [
      restaurantId,
      zonedNow.isoDate,
      monthDays,
      nextMonthDays,
      leavesList,
      restaurantMeta.working_hours,
      t.holiday,
      t.vacation,
    ]
  );

  const handleCreateMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (!fullName.trim() || !username.trim() || !passwordPlain.trim()) {
      notify('error', t.requiredStaffFieldsError);
      return;
    }

    const normalizedRole = normalizeStaffRole(role);

    setSavingMember(true);
    try {
      const { data: createdMember, error: staffError } = await supabase
        .from('restaurant_staff')
        .insert({
          restaurant_id: restaurantId,
          full_name: fullName.trim(),
          role: normalizedRole,
          phone: phone.trim() || null,
          username: username.trim(),
          password_plain: passwordPlain.trim(),
          is_active: true,
          preferred_language: lang,
        })
        .select('*')
        .single();
      if (staffError) throw staffError;

      const member = createdMember as StaffMember;
      const memberId = member?.id;
      const memberRestaurantId = member?.restaurant_id || restaurantId;

      if (memberId && memberRestaurantId === restaurantId) {
        const schedulePayload = buildInitialScheduleForNewMember(memberId);

        await supabase
          .from('staff_monthly_schedules')
          .delete()
          .eq('staff_id', memberId)
          .eq('restaurant_id', restaurantId);

        if (schedulePayload.length > 0) {
          const { error: schedError } = await supabase
            .from('staff_monthly_schedules')
            .upsert(schedulePayload, { onConflict: 'staff_id,work_date' });
          if (schedError) throw schedError;
        }
      }

      setFullName('');
      setPhone('');
      setUsername('');
      setPasswordPlain('');
      setShowAddPassword(false);
      setRole('waiter');
      setAddTeamModalOpen(false);
      notify('success', t.memberAdded);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.addMemberFailedError
      );
    } finally {
      setSavingMember(false);
    }
  };

  const handleUpdateMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMember || !restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (
      !editingMember.full_name.trim() ||
      !editingMember.username.trim() ||
      !editingMember.password_plain.trim()
    ) {
      notify('error', t.requiredStaffFieldsError);
      return;
    }

    setUpdatingMember(true);
    try {
      const { error } = await supabase
        .from('restaurant_staff')
        .update({
          full_name: editingMember.full_name.trim(),
          role: normalizeStaffRole(editingMember.role),
          phone: editingMember.phone?.trim() || null,
          username: editingMember.username.trim(),
          password_plain: editingMember.password_plain.trim(),
          is_active: editingMember.is_active,
        })
        .eq('id', editingMember.id)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;

      setEditingMember(null);
      setShowEditPassword(false);
      notify('success', t.memberUpdated);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.updateMemberFailedError
      );
    } finally {
      setUpdatingMember(false);
    }
  };

  const handleDeleteMember = async (memberId: string) => {
    if (typeof window !== 'undefined' && !window.confirm(t.confirmRemove)) {
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase || !restaurantId) return;

    try {
      const { error } = await supabase
        .from('restaurant_staff')
        .delete()
        .eq('id', memberId)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;
      if (attendanceStaffFilter === memberId) {
        setAttendanceStaffFilter('all');
      }
      setCurrentMonthDrafts((prev) => {
        const copy = { ...prev };
        delete copy[memberId];
        return copy;
      });
      setNextMonthDrafts((prev) => {
        const copy = { ...prev };
        delete copy[memberId];
        return copy;
      });
      notify('success', t.memberDeleted);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.deleteMemberFailedError
      );
    }
  };

  const attendanceByStaffDate = useMemo(() => {
    const map = new Map<string, AttendanceRecord>();
    for (const row of attendanceRows) {
      map.set(`${row.staff_id}__${row.work_date}`, row);
    }
    return map;
  }, [attendanceRows]);

  const computeAttendanceAnalytics = useCallback(
    (staffId: string, day: MonthDayMeta, rec?: AttendanceRecord) => {
      const schedRow = scheduleByStaffDate.get(`${staffId}__${day.isoDate}`);
      const schedCell = currentMonthDrafts[staffId]?.[day.isoDate];
      const lockedLeave = approvedLeaveLocksByStaffDate.get(
        `${staffId}__${day.isoDate}`
      );

      const isDayOffOrLeave = Boolean(
        lockedLeave ||
          schedRow?.is_day_off_or_leave ||
          schedCell?.is_day_off_or_leave
      );
      const dayNoteType: DayNoteType = lockedLeave
        ? lockedLeave.noteType
        : schedRow?.day_note_type && schedRow.day_note_type !== 'none'
        ? schedRow.day_note_type
        : schedCell?.day_note_type && schedCell.day_note_type !== 'none'
        ? schedCell.day_note_type
        : isDayOffOrLeave
        ? 'day_off'
        : 'none';

      const scheduledStartMin = schedRow?.is_day_off_or_leave
        ? null
        : parseTimeToMinutes(
            schedRow?.start_time ||
              (schedCell?.is_day_off_or_leave
                ? null
                : schedCell?.start_time || null)
          );
      const scheduledEndMin = schedRow?.is_day_off_or_leave
        ? null
        : parseTimeToMinutes(
            schedRow?.end_time ||
              (schedCell?.is_day_off_or_leave
                ? null
                : schedCell?.end_time || null)
          );

      const meta = parseAttendanceNotes(rec?.notes || null);
      const status: AttendanceStatus =
        rec?.status || (isDayOffOrLeave ? 'off' : 'absent');

      const checkInMin = parseTimeToMinutes(rec?.check_in || null);
      const checkOutMin = parseTimeToMinutes(rec?.check_out || null);

      let lateMinutes = 0;
      if (
        status !== 'off' &&
        status !== 'absent' &&
        checkInMin !== null &&
        scheduledStartMin !== null
      ) {
        const diffIn = checkInMin - scheduledStartMin;
        if (diffIn > 0) {
          lateMinutes = diffIn;
        }
      } else if (
        typeof rec?.late_minutes === 'number' &&
        rec.late_minutes > 0
      ) {
        lateMinutes = rec.late_minutes;
      }

      let overtimeMinutes = 0;
      if (
        status !== 'off' &&
        status !== 'absent' &&
        checkOutMin !== null &&
        scheduledEndMin !== null
      ) {
        const diffOut = checkOutMin - scheduledEndMin;
        if (diffOut > 0) {
          overtimeMinutes = diffOut;
        }
      } else if (
        typeof rec?.overtime_minutes === 'number' &&
        rec.overtime_minutes > 0
      ) {
        overtimeMinutes = rec.overtime_minutes;
      }

      const isOvertime = overtimeMinutes > 0 || status === 'overtime';

      let arrivalLabel = '—';
      let isLate = false;
      if (status === 'off') {
        arrivalLabel = t.statusOff;
      } else if (status === 'absent') {
        arrivalLabel = t.statusAbsent;
      } else if (lateMinutes > 0 || status === 'late') {
        isLate = true;
        arrivalLabel =
          lateMinutes > 0
            ? `${t.late} +${formatMinutesDuration(lateMinutes)}`
            : t.statusLate;
      } else if (status === 'present' || status === 'overtime') {
        arrivalLabel = t.statusPresent;
      }

      let exitLabel = '—';
      let isEarlyExit = false;
      if (status === 'off' || status === 'absent') {
        exitLabel = '—';
      } else if (checkOutMin !== null && scheduledEndMin !== null) {
        const diffOut = scheduledEndMin - checkOutMin;
        if (diffOut > 2) {
          isEarlyExit = true;
          exitLabel = `${t.early} -${diffOut}m`;
        } else if (overtimeMinutes > 0) {
          exitLabel = `${t.extraTime} +${formatMinutesDuration(
            overtimeMinutes
          )}`;
        } else {
          exitLabel = t.statusPresent;
        }
      } else if (checkOutMin !== null) {
        exitLabel = rec?.check_out || '—';
      } else if (
        status === 'present' ||
        status === 'late' ||
        status === 'overtime'
      ) {
        exitLabel = t.active;
      }

      let workedMinutes = 0;
      if (
        (status === 'present' ||
          status === 'late' ||
          status === 'overtime') &&
        checkInMin !== null &&
        checkOutMin !== null
      ) {
        const span =
          checkOutMin >= checkInMin
            ? checkOutMin - checkInMin
            : 24 * 60 - checkInMin + checkOutMin;
        workedMinutes = Math.max(0, span - meta.breakMinutes);
      }

      return {
        status,
        isDayOffOrLeave,
        dayNoteType,
        lateMinutes,
        overtimeMinutes,
        isOvertime,
        checkIn: rec?.check_in ? formatTimeShort(rec.check_in) : '--:--',
        checkOut: rec?.check_out ? formatTimeShort(rec.check_out) : '--:--',
        breakMinutes: meta.breakMinutes,
        workedMinutes,
        workedLabel:
          workedMinutes > 0 ? formatMinutesDuration(workedMinutes) : '—',
        arrivalLabel,
        isLate,
        exitLabel,
        isEarlyExit,
      };
    },
    [
      scheduleByStaffDate,
      currentMonthDrafts,
      approvedLeaveLocksByStaffDate,
      t,
    ]
  );

  const overtimeCandidates = useMemo<OvertimeCandidate[]>(() => {
    const staffMap = new Map(staffList.map((m) => [m.id, m]));
    const results: OvertimeCandidate[] = [];

    for (const rec of attendanceRows) {
      const member = staffMap.get(rec.staff_id);
      if (!member) continue;

      const schedRow = scheduleByStaffDate.get(
        `${rec.staff_id}__${rec.work_date}`
      );
      const draftCell =
        currentMonthDrafts[rec.staff_id]?.[rec.work_date] ??
        nextMonthDrafts[rec.staff_id]?.[rec.work_date];

      const scheduledEnd = schedRow?.end_time
        ? formatTimeShort(schedRow.end_time)
        : draftCell && !draftCell.is_day_off_or_leave
        ? draftCell.end_time
        : null;

      const actualCheckOut = rec.check_out
        ? formatTimeShort(rec.check_out)
        : null;

      const schedEndMin = parseTimeToMinutes(scheduledEnd);
      const checkOutMin = parseTimeToMinutes(actualCheckOut);

      let computedExtra = 0;
      if (
        schedEndMin !== null &&
        checkOutMin !== null &&
        checkOutMin > schedEndMin
      ) {
        computedExtra = checkOutMin - schedEndMin;
      } else if (
        typeof rec.overtime_minutes === 'number' &&
        rec.overtime_minutes > 0
      ) {
        computedExtra = rec.overtime_minutes;
      } else if (rec.status === 'overtime') {
        computedExtra = 1;
      }

      if (computedExtra <= 0) continue;

      const meta = parseAttendanceNotes(rec.notes);
      const decision: 'pending' | 'approved' | 'declined' =
        meta.overtimeDecision === 'approved'
          ? 'approved'
          : meta.overtimeDecision === 'declined'
          ? 'declined'
          : 'pending';

      results.push({
        record: rec,
        staff: member,
        scheduledEnd: scheduledEnd || '--:--',
        actualCheckOut: actualCheckOut || '--:--',
        overtimeMinutes: computedExtra,
        decision,
      });
    }

    return results;
  }, [
    staffList,
    attendanceRows,
    scheduleByStaffDate,
    currentMonthDrafts,
    nextMonthDrafts,
  ]);

  const pendingLeaves = useMemo(
    () => leavesList.filter((lv) => lv.approval_status === 'pending'),
    [leavesList]
  );

  const pendingLeavesCount = pendingLeaves.length;

  const pendingOvertimeCount = useMemo(
    () =>
      overtimeCandidates.filter((item) => item.decision === 'pending').length,
    [overtimeCandidates]
  );

  const handleApproveOvertime = async (candidate: OvertimeCandidate) => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setUpdatingOvertimeId(candidate.record.id);
    try {
      const meta = parseAttendanceNotes(candidate.record.notes);
      const serialized = serializeAttendanceNotes(
        meta.breakMinutes,
        meta.textNote,
        'approved'
      );

      const { error } = await supabase
        .from('staff_attendance')
        .update({
          notes: serialized || null,
        })
        .eq('id', candidate.record.id)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;

      notify('success', t.overtimeApprovedMsg);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.overtimeUpdateFailedError
      );
    } finally {
      setUpdatingOvertimeId(null);
    }
  };

  const handleDeclineOvertime = async (candidate: OvertimeCandidate) => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setUpdatingOvertimeId(candidate.record.id);
    try {
      const meta = parseAttendanceNotes(candidate.record.notes);
      const serialized = serializeAttendanceNotes(
        meta.breakMinutes,
        meta.textNote,
        'declined'
      );

      const resetCheckOut =
        candidate.scheduledEnd !== '--:--'
          ? candidate.scheduledEnd
          : candidate.record.check_out;

      const nextStatus: AttendanceStatus =
        (candidate.record.late_minutes ?? 0) > 0 ? 'late' : 'present';

      const { error } = await supabase
        .from('staff_attendance')
        .update({
          check_out: resetCheckOut,
          overtime_minutes: 0,
          status: nextStatus,
          notes: serialized || null,
        })
        .eq('id', candidate.record.id)
        .eq('restaurant_id', restaurantId);
      if (error) throw error;

      notify('success', t.overtimeDeclinedMsg);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || t.overtimeUpdateFailedError
      );
    } finally {
      setUpdatingOvertimeId(null);
    }
  };

  const openAttendanceEditor = (staffId: string, day: MonthDayMeta) => {
    const existing = attendanceByStaffDate.get(`${staffId}__${day.isoDate}`);
    const schedCell = currentMonthDrafts[staffId]?.[day.isoDate];
    const meta = parseAttendanceNotes(existing?.notes || null);

    setEditingAttendance({
      staffId,
      workDate: day.isoDate,
      status:
        existing?.status || (schedCell?.is_day_off_or_leave ? 'off' : 'present'),
      checkIn: existing?.check_in
        ? formatTimeShort(existing.check_in)
        : schedCell?.is_day_off_or_leave
        ? ''
        : schedCell?.start_time || '09:00',
      checkOut: existing?.check_out
        ? formatTimeShort(existing.check_out)
        : schedCell?.is_day_off_or_leave
        ? ''
        : schedCell?.end_time || '17:00',
      breakMinutes: meta.breakMinutes,
      note: meta.textNote,
    });
  };

  const handleSaveAttendanceRecord = async (e: FormEvent) => {
    e.preventDefault();
    if (!restaurantId || !editingAttendance) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingAttendance(true);
    try {
      const isWorking =
        editingAttendance.status === 'present' ||
        editingAttendance.status === 'late' ||
        editingAttendance.status === 'overtime';
      const existing = attendanceByStaffDate.get(
        `${editingAttendance.staffId}__${editingAttendance.workDate}`
      );
      const existingMeta = parseAttendanceNotes(existing?.notes || null);
      const serializedNotes = serializeAttendanceNotes(
        editingAttendance.breakMinutes,
        editingAttendance.note,
        existingMeta.overtimeDecision
      );

      const { error } = await supabase.from('staff_attendance').upsert(
        {
          restaurant_id: restaurantId,
          staff_id: editingAttendance.staffId,
          work_date: editingAttendance.workDate,
          status: editingAttendance.status,
          check_in: isWorking ? editingAttendance.checkIn.trim() || null : null,
          check_out: isWorking ? editingAttendance.checkOut.trim() || null : null,
          notes: serializedNotes || null,
        },
        { onConflict: 'restaurant_id,staff_id,work_date' }
      );
      if (error) throw error;

      setEditingAttendance(null);
      notify('success', t.attendanceSaved);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          t.saveAttendanceFailedError
      );
    } finally {
      setSavingAttendance(false);
    }
  };

  const attendanceStaffRows = useMemo(() => {
    if (attendanceStaffFilter === 'all') return staffList;
    return staffList.filter((m) => m.id === attendanceStaffFilter);
  }, [staffList, attendanceStaffFilter]);

  const attendanceSummaryByStaff = useMemo(() => {
    const map = new Map<
      string,
      {
        presentDays: number;
        lateCount: number;
        earlyExitCount: number;
        totalMinutes: number;
      }
    >();

    for (const member of staffList) {
      let presentDays = 0;
      let lateCount = 0;
      let earlyExitCount = 0;
      let totalMinutes = 0;

      for (const day of monthDays) {
        const rec = attendanceByStaffDate.get(`${member.id}__${day.isoDate}`);
        const stats = computeAttendanceAnalytics(member.id, day, rec);
        if (
          stats.status === 'present' ||
          stats.status === 'late' ||
          stats.status === 'overtime'
        ) {
          presentDays += 1;
        }
        if (stats.isLate) lateCount += 1;
        if (stats.isEarlyExit) earlyExitCount += 1;
        totalMinutes += stats.workedMinutes;
      }

      map.set(member.id, {
        presentDays,
        lateCount,
        earlyExitCount,
        totalMinutes,
      });
    }
    return map;
  }, [staffList, monthDays, attendanceByStaffDate, computeAttendanceAnalytics]);

  const handleExportAttendance = (format: ExportFormat) => {
    const printedAt = formatPrintTimestamp(restaurantMeta.timezone, lang);
    const restaurantTitle = restaurantMeta.name || restaurantId || 'Restaurant';

    if (format === 'excel') {
      const headers = [
        t.name,
        t.role,
        t.days,
        t.late,
        t.early,
        t.hours,
        ...monthDays.map((d) => `${d.shortLabel} ${d.dayOfMonth}`),
      ];
      const rows = attendanceStaffRows.map((member) => {
        const sum = attendanceSummaryByStaff.get(member.id) || {
          presentDays: 0,
          lateCount: 0,
          earlyExitCount: 0,
          totalMinutes: 0,
        };
        return [
          { value: member.full_name, bold: true },
          { value: getRoleLabel(member.role, t) },
          { value: String(sum.presentDays), tone: 'ok' as const },
          {
            value: String(sum.lateCount),
            tone: sum.lateCount > 0 ? ('late' as const) : undefined,
          },
          {
            value: String(sum.earlyExitCount),
            tone: sum.earlyExitCount > 0 ? ('off' as const) : undefined,
          },
          { value: formatMinutesDuration(sum.totalMinutes) },
          ...monthDays.map((d) => {
            const rec = attendanceByStaffDate.get(`${member.id}__${d.isoDate}`);
            const s = computeAttendanceAnalytics(member.id, d, rec);
            return {
              value: `${getStatusLabel(s.status, t)} (${s.checkIn}-${s.checkOut})`,
              tone:
                s.status === 'off' || s.status === 'absent'
                  ? ('off' as const)
                  : s.isLate
                  ? ('late' as const)
                  : ('ok' as const),
            };
          }),
        ];
      });

      downloadExcelXml(
        `attendance_${zonedNow.year}-${String(zonedNow.month).padStart(
          2,
          '0'
        )}.xls`,
        t.attendanceTab,
        [
          [restaurantTitle, t.reportAttendanceTitle, monthTitle],
          [t.printedAt, printedAt],
        ],
        headers,
        rows
      );
      notify('success', t.exportSuccess);
      return;
    }

    const staffBlocksHtml = attendanceStaffRows
      .map((member) => {
        const sum = attendanceSummaryByStaff.get(member.id) || {
          presentDays: 0,
          lateCount: 0,
          earlyExitCount: 0,
          totalMinutes: 0,
        };

        const dayRowsHtml = monthDays
          .map((d) => {
            const rec = attendanceByStaffDate.get(`${member.id}__${d.isoDate}`);
            const s = computeAttendanceAnalytics(member.id, d, rec);

            const isVacationOrHoliday =
              s.dayNoteType === 'vacation' || s.dayNoteType === 'holiday';
            const isOffDay = s.status === 'off' && !isVacationOrHoliday;

            const statusCls = isVacationOrHoliday
              ? 'leave-gray'
              : isOffDay
              ? 'off-yellow'
              : s.status === 'overtime'
              ? 'overtime'
              : s.status === 'late'
              ? 'late'
              : s.status === 'absent'
              ? 'absent'
              : 'ok';

            const dayOffLeaveText = s.isDayOffOrLeave
              ? `${t.yesLabel} (${getDayOffLabel(s.dayNoteType, t)})`
              : t.noLabel;

            const lateText =
              s.lateMinutes > 0
                ? formatMinutesDuration(s.lateMinutes)
                : '—';

            const extraTimeText =
              s.overtimeMinutes > 0
                ? `${t.statusOvertime} (${formatMinutesDuration(
                    s.overtimeMinutes
                  )})`
                : '—';

            return `<tr>
              <td>${escapeHtml(`${d.shortLabel} ${d.dayOfMonth}`)}</td>
              <td>${escapeHtml(d.isoDate)}</td>
              <td class="${statusCls}">${escapeHtml(
              getStatusLabel(s.status, t)
            )}</td>
              <td class="${
                isVacationOrHoliday
                  ? 'leave-gray'
                  : s.isDayOffOrLeave
                  ? 'off-yellow'
                  : ''
              }">${escapeHtml(dayOffLeaveText)}</td>
              <td>${escapeHtml(s.checkIn)}</td>
              <td>${escapeHtml(s.checkOut)}</td>
              <td class="${s.lateMinutes > 0 ? 'late' : ''}">${escapeHtml(
              lateText
            )}</td>
              <td class="${s.overtimeMinutes > 0 ? 'overtime' : ''}">${escapeHtml(
              extraTimeText
            )}</td>
              <td>${escapeHtml(
                s.breakMinutes > 0 ? `${s.breakMinutes}m` : '—'
              )}</td>
              <td>${escapeHtml(s.workedLabel)}</td>
            </tr>`;
          })
          .join('');

        return `<section class="staff-block">
          <div class="staff-block-header">
            <span>${escapeHtml(member.full_name)} (${escapeHtml(
          getRoleLabel(member.role, t)
        )})</span>
            <span class="staff-block-stats">${escapeHtml(
              `${t.days}: ${sum.presentDays} • ${t.late}: ${
                sum.lateCount
              } • ${t.early}: ${sum.earlyExitCount} • ${
                t.hours
              }: ${formatMinutesDuration(sum.totalMinutes)}`
            )}</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(t.dayLabel)}</th>
                <th>${escapeHtml(t.dateLabel)}</th>
                <th>${escapeHtml(t.status)}</th>
                <th>${escapeHtml(t.dayOffOrLeaveCol)}</th>
                <th>${escapeHtml(t.checkIn)}</th>
                <th>${escapeHtml(t.checkOut)}</th>
                <th>${escapeHtml(t.late)}</th>
                <th>${escapeHtml(t.extraTime)}</th>
                <th>${escapeHtml(t.breakMin)}</th>
                <th>${escapeHtml(t.hours)}</th>
              </tr>
            </thead>
            <tbody>${dayRowsHtml}</tbody>
          </table>
        </section>`;
      })
      .join('');

    const opened = openPrintablePdfReport({
      dir,
      orientation: 'portrait',
      restaurantName: restaurantTitle,
      logoUrl: restaurantMeta.logo_url,
      reportTitle: t.reportAttendanceTitle,
      rangeLabel: monthTitle,
      hideHeaderMeta: true,
      hideFooterMeta: true,
      bodyHtml: staffBlocksHtml,
    });

    if (!opened) {
      notify('error', t.popupBlocked);
      return;
    }

    notify('success', t.exportSuccess);
  };

  const handleCopyPortalLink = async () => {
    const fullUrl =
      typeof window !== 'undefined' && window.location?.origin
        ? `${window.location.origin}${
            restaurantId ? `/staff/${encodeURIComponent(restaurantId)}` : '/staff'
          }`
        : teamPortalUrl;
    try {
      await navigator.clipboard.writeText(fullUrl);
      notify('success', t.copied);
    } catch {
      notify('error', t.copyFailed);
    }
  };

  const staffNameById = useMemo(() => {
    const map = new Map<string, string>();
    staffList.forEach((m) => map.set(m.id, m.full_name));
    return map;
  }, [staffList]);

  const getSkippedReasonLabel = useCallback(
    (reasonKind: SkippedReasonKind): string => {
      if (reasonKind === 'past_or_today') return t.uploadReasonPastOrToday;
      if (reasonKind === 'approved_leave') return t.uploadReasonApprovedLeave;
      return t.uploadReasonInvalidShift;
    },
    [t]
  );

  const BackIcon = dir === 'rtl' ? ArrowRight : ArrowLeft;
  const isScheduleSection =
    activeSection === 'current_month' || activeSection === 'next_month';
  const hasUnsavedActiveSchedule =
    activeScheduleTab === 'next_month'
      ? hasNextMonthUnsavedChanges
      : hasCurrentMonthUnsavedChanges;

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
        @keyframes saveScheduleBlueYellowBlink {
          0%, 100% {
            background-color: #2563eb;
            color: #ffffff;
            border-color: #60a5fa;
            box-shadow: 0 0 0 0 rgba(37, 99, 235, 0.7), 0 0 18px rgba(37, 99, 235, 0.65);
          }
          50% {
            background-color: #eab308;
            color: #0f172a;
            border-color: #fde047;
            box-shadow: 0 0 0 4px rgba(234, 179, 8, 0.35), 0 0 22px rgba(234, 179, 8, 0.8);
          }
        }
        .save-schedule-blink {
          animation: saveScheduleBlueYellowBlink 0.95s ease-in-out infinite;
        }
        @keyframes importFailedBlink {
          0%, 100% {
            background-color: rgba(244, 63, 94, 0.14);
            border-color: rgba(244, 63, 94, 0.55);
            box-shadow: 0 0 0 0 rgba(244, 63, 94, 0.35);
          }
          50% {
            background-color: rgba(245, 158, 11, 0.24);
            border-color: rgba(251, 191, 36, 0.9);
            box-shadow: 0 0 0 3px rgba(245, 158, 11, 0.22);
          }
        }
        .import-failed-blink {
          animation: importFailedBlink 1s ease-in-out infinite;
        }
      `}</style>

      <input
        ref={uploadInputRef}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={handleUploadScheduleFile}
        className="hidden"
      />

      {subscriptionStatus.mode === 'locked' ? (
        <div className="min-h-dvh flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-lg rounded-3xl bg-[rgb(var(--panel))] border border-rose-500/35 p-6 sm:p-7 space-y-5 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/35 flex items-center justify-center shrink-0">
                <ShieldAlert
                  className="w-6 h-6 text-rose-400"
                  aria-hidden
                />
              </div>
              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-black text-rose-400">
                  {t.lockedTitle}
                </h1>
                <p className="text-xs text-[rgb(var(--muted))] truncate">
                  {restaurantMeta.name || restaurantId}
                </p>
              </div>
            </div>

            <p className="text-xs sm:text-sm leading-relaxed text-[rgb(var(--muted))]">
              {t.lockedDesc}
            </p>

            <dl className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[rgb(var(--muted))]">
                  {t.subscriptionExpiresLabel}
                </dt>
                <dd className="font-bold tabular-nums">
                  {formatZonedTimestamp(
                    subscriptionStatus.expiresAt,
                    subscriptionStatus.timezone,
                    lang
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[rgb(var(--muted))]">
                  {t.graceStartedLabel}
                </dt>
                <dd className="font-bold text-rose-400 tabular-nums">
                  {formatZonedTimestamp(
                    subscriptionStatus.graceStartedAt,
                    subscriptionStatus.timezone,
                    lang
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[rgb(var(--muted))]">{t.timezoneLabel}</dt>
                <dd className="font-mono text-[11px]">
                  {subscriptionStatus.timezone}
                </dd>
              </div>
            </dl>

            <div className="rounded-2xl bg-amber-500/10 border border-amber-400/35 p-3.5 flex items-start gap-2.5 text-xs text-amber-200">
              <Camera className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" aria-hidden />
              <span>{t.paymentScreenshotHint}</span>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <a
                href={paymentHref}
                className="flex-1 min-w-[160px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-black transition"
              >
                <CreditCard className="w-4 h-4" aria-hidden />
                <span>{t.paymentPageBtn}</span>
              </a>

              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl bg-rose-600/15 hover:bg-rose-600/25 border border-rose-500/35 text-rose-300 text-xs sm:text-sm font-black transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" aria-hidden />
                <span>{t.logoutBtn}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <>
          <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.95)] backdrop-blur-xl">
            <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <a
                  href={adminHref}
                  aria-label={t.back}
                  className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-xs font-bold shrink-0 transition"
                >
                  <BackIcon className="w-4 h-4" aria-hidden />
                  <span className="hidden sm:inline">{t.back}</span>
                </a>

                <div className="w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] overflow-hidden flex items-center justify-center shrink-0">
                  {restaurantMeta.logo_url ? (
                    <img
                      src={restaurantMeta.logo_url}
                      alt={restaurantMeta.name || t.pageTitle}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Building2
                      className="w-4 h-4 text-indigo-400"
                      aria-hidden
                    />
                  )}
                </div>

                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-black truncate">
                    {t.pageTitle}
                  </h1>
                  <p className="text-[11px] text-[rgb(var(--muted))] truncate">
                    {restaurantMeta.name || restaurantId}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                {subscriptionStatus.mode === 'grace' && (
                  <button
                    type="button"
                    onClick={() =>
                      setSubscriptionStatus((prev) => ({
                        ...prev,
                        showGraceModal: true,
                      }))
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-amber-500/20 border border-amber-400/50 text-amber-300 text-xs font-black transition cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" aria-hidden />
                    <span>{t.graceTitle}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleCopyPortalLink}
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-xs font-bold transition cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5 text-indigo-400" aria-hidden />
                  <span>{t.teamPortalLink}</span>
                </button>

                <a
                  href={teamPortalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-xs font-bold transition"
                >
                  <ExternalLink
                    className="w-3.5 h-3.5 text-indigo-400"
                    aria-hidden
                  />
                  <span className="hidden sm:inline">{t.teamPortal}</span>
                </a>

                <button
                  type="button"
                  onClick={() => setAddTeamModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" aria-hidden />
                  <span>{t.addTeam}</span>
                </button>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={t.toggleThemeAria}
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

          <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-5 space-y-4">
            {feedback && (
              <div
                role="status"
                className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-bold border ${
                  feedback.type === 'success'
                    ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-400'
                    : feedback.type === 'warning'
                    ? 'bg-amber-500/15 border-amber-400/45 text-amber-300'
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

            <nav
              aria-label={t.sectionsNavAria}
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-1.5 flex flex-wrap gap-1.5"
            >
              <button
                type="button"
                onClick={() => setActiveSection('staff')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeSection === 'staff'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <Users className="w-4 h-4" aria-hidden />
                <span>
                  {t.staffTab} ({staffList.length})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('current_month')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeSection === 'current_month'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <CalendarRange className="w-4 h-4" aria-hidden />
                <span>{currentMonthTabLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('next_month')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeSection === 'next_month'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <CalendarPlus className="w-4 h-4" aria-hidden />
                <span>{nextMonthTabLabel}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('attendance')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeSection === 'attendance'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <ClipboardCheck className="w-4 h-4" aria-hidden />
                <span>{t.attendanceTab}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('leaves')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeSection === 'leaves'
                    ? 'bg-indigo-600 text-white'
                    : pendingLeavesCount > 0
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/60 ring-2 ring-amber-400/35 animate-pulse hover:bg-amber-500/30'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <CalendarOff className="w-4 h-4" aria-hidden />
                <span>
                  {t.leavesTab} ({pendingLeavesCount})
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveSection('overtime')}
                className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                  activeSection === 'overtime'
                    ? 'bg-indigo-600 text-white'
                    : pendingOvertimeCount > 0
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-400/60 ring-2 ring-amber-400/35 animate-pulse hover:bg-amber-500/30'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <Timer className="w-4 h-4" aria-hidden />
                <span>
                  {t.overtimeTab} ({pendingOvertimeCount})
                </span>
              </button>
            </nav>

            {loading ? (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-10 flex items-center justify-center gap-2.5 text-xs font-bold text-[rgb(var(--muted))]">
                <Loader2
                  className="w-4 h-4 animate-spin text-indigo-400"
                  aria-hidden
                />
                <span>{t.loading}</span>
              </div>
            ) : activeSection === 'staff' ? (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[220px]">
                    <h2 className="text-sm font-black shrink-0">{t.teamMembers}</h2>
                    <div className="relative flex-1 max-w-sm min-w-[190px]">
                      <Search
                        className="w-3.5 h-3.5 text-[rgb(var(--muted))] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden
                      />
                      <input
                        type="search"
                        value={staffSearch}
                        onChange={(e) => setStaffSearch(e.target.value)}
                        placeholder={t.searchStaffPlaceholder}
                        aria-label={t.searchStaffPlaceholder}
                        className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl ps-8 pe-3 py-1.5 text-xs text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60 transition"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setAddTeamModalOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" aria-hidden />
                    <span>{t.addTeam}</span>
                  </button>
                </div>

                {filteredStaffList.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                    {t.noStaff}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    {filteredStaffList.map((member) => {
                      const isPassVisible = Boolean(visiblePasswords[member.id]);
                      return (
                        <div
                          key={member.id}
                          className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-black truncate">
                              {member.full_name}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-bold shrink-0 ${
                                member.is_active
                                  ? 'bg-emerald-500/15 text-emerald-400'
                                  : 'bg-rose-500/15 text-rose-400'
                              }`}
                            >
                              {member.is_active ? t.active : t.inactive}
                            </span>
                          </div>

                          <dl className="text-[11px] space-y-1 text-[rgb(var(--muted))]">
                            <div className="flex items-center justify-between gap-2">
                              <dt>{t.staffId}</dt>
                              <dd className="inline-flex items-center gap-1 font-mono text-[10px] text-[rgb(var(--fg))] min-w-0">
                                <span className="truncate max-w-[130px]">
                                  {member.id}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopyStaffId(member.id)}
                                  aria-label={t.copyId}
                                  title={t.copyId}
                                  className="p-0.5 rounded hover:bg-[rgb(var(--panel))] text-[rgb(var(--muted))] hover:text-indigo-400 cursor-pointer shrink-0"
                                >
                                  <Copy className="w-3 h-3" aria-hidden />
                                </button>
                              </dd>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <dt>{t.role}</dt>
                              <dd className="font-bold text-[rgb(var(--fg))]">
                                {getRoleLabel(member.role, t)}
                              </dd>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <dt>{t.username}</dt>
                              <dd className="font-bold text-[rgb(var(--fg))] truncate">
                                {member.username}
                              </dd>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <dt>{t.password}</dt>
                              <dd className="inline-flex items-center gap-1 font-mono text-[rgb(var(--fg))]">
                                <span>
                                  {isPassVisible
                                    ? member.password_plain
                                    : '••••••••'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setVisiblePasswords((prev) => ({
                                      ...prev,
                                      [member.id]: !prev[member.id],
                                    }))
                                  }
                                  aria-label={
                                    isPassVisible ? t.hidePassword : t.showPassword
                                  }
                                  className="p-0.5 rounded hover:bg-[rgb(var(--panel))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                                >
                                  {isPassVisible ? (
                                    <EyeOff className="w-3.5 h-3.5" aria-hidden />
                                  ) : (
                                    <Eye className="w-3.5 h-3.5" aria-hidden />
                                  )}
                                </button>
                              </dd>
                            </div>
                            <div className="flex items-center justify-between gap-2">
                              <dt>{t.phoneNumber}</dt>
                              <dd className="font-medium text-[rgb(var(--fg))] truncate">
                                {member.phone || '—'}
                              </dd>
                            </div>
                          </dl>

                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[rgb(var(--line)/0.08)]">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingMember({
                                  ...member,
                                  role: normalizeStaffRole(member.role),
                                });
                                setShowEditPassword(false);
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/15 text-indigo-400 hover:bg-indigo-500/25 text-[11px] font-bold transition cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" aria-hidden />
                              <span>{t.edit}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleDeleteMember(member.id)}
                              aria-label={`${t.remove} ${member.full_name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 text-[11px] font-bold transition cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden />
                              <span>{t.remove}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : isScheduleSection ? (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <h2 className="text-sm font-black">
                      {activeScheduleTab === 'next_month'
                        ? nextMonthTabLabel
                        : currentMonthTabLabel}{' '}
                      — {activeMonthTitle}
                    </h2>
                    {hasUnsavedActiveSchedule ? (
                      <p className="text-xs font-bold text-amber-300">
                        {t.saveScheduleReminder}
                      </p>
                    ) : (
                      t.scheduleHint && (
                        <p className="text-xs text-[rgb(var(--muted))]">
                          {t.scheduleHint}
                        </p>
                      )
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {activeScheduleTab === 'next_month' && (
                      <button
                        type="button"
                        disabled={generatingNextMonth}
                        onClick={handleGenerateNextMonthSchedule}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/15 border border-emerald-500/35 hover:bg-emerald-600/25 text-emerald-300 text-xs font-black transition cursor-pointer disabled:opacity-50"
                      >
                        {generatingNextMonth ? (
                          <Loader2
                            className="w-3.5 h-3.5 animate-spin"
                            aria-hidden
                          />
                        ) : (
                          <CalendarPlus className="w-3.5 h-3.5" aria-hidden />
                        )}
                        <span>
                          {generatingNextMonth
                            ? t.generatingNextMonth
                            : addNextMonthScheduleLabel}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={staffList.length === 0}
                      onClick={() => {
                        setTemplateMode(
                          activeScheduleTab === 'next_month'
                            ? 'next_month'
                            : 'current_month'
                        );
                        setTemplateModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-emerald-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50"
                    >
                      <FileSpreadsheet
                        className="w-3.5 h-3.5 text-emerald-400"
                        aria-hidden
                      />
                      <span>{t.downloadTemplate}</span>
                    </button>

                    <button
                      type="button"
                      disabled={uploadingSchedule || staffList.length === 0}
                      onClick={() => uploadInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-amber-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50"
                    >
                      {uploadingSchedule ? (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin text-amber-400"
                          aria-hidden
                        />
                      ) : (
                        <Upload
                          className="w-3.5 h-3.5 text-amber-400"
                          aria-hidden
                        />
                      )}
                      <span>
                        {uploadingSchedule
                          ? t.uploadingSchedule
                          : t.uploadSchedule}
                      </span>
                    </button>

                    <button
                      type="button"
                      disabled={staffList.length === 0}
                      onClick={() => {
                        const nextWeek = getNextWeekMondayToSundayRange(
                          zonedNow.isoDate
                        );
                        setExportFrom(nextWeek.from);
                        setExportTo(nextWeek.to);
                        setDownloadModalOpen(true);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-indigo-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                        activeScheduleTab === 'next_month'
                          ? nextMonthDownloadBlinkCls
                          : currentMonthDownloadBlinkCls
                      }`}
                    >
                      <Download
                        className="w-3.5 h-3.5 text-indigo-400"
                        aria-hidden
                      />
                      <span>{t.downloadSchedule}</span>
                    </button>

                    {showAddScheduleButton && (
                      <button
                        type="button"
                        disabled={
                          addingScheduleForTab === activeScheduleTab ||
                          staffList.length === 0
                        }
                        onClick={() => handleAddScheduleForTab(activeScheduleTab)}
                        className="save-schedule-blink inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black border transition cursor-pointer disabled:opacity-60"
                      >
                        {addingScheduleForTab === activeScheduleTab ? (
                          <Loader2
                            className="w-3.5 h-3.5 animate-spin"
                            aria-hidden
                          />
                        ) : (
                          <CalendarPlus className="w-3.5 h-3.5" aria-hidden />
                        )}
                        <span>
                          {addingScheduleForTab === activeScheduleTab
                            ? t.addingScheduleBtn
                            : activeScheduleTab === 'next_month'
                            ? addNextMonthScheduleLabel
                            : t.addScheduleBtn}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={savingSchedule || staffList.length === 0}
                      onClick={handleSaveMonthlySchedule}
                      className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-black border transition cursor-pointer disabled:opacity-60 ${
                        hasUnsavedActiveSchedule
                          ? 'save-schedule-blink'
                          : 'bg-indigo-600 hover:bg-indigo-500 text-white border-indigo-500/60'
                      }`}
                    >
                      {savingSchedule ? (
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <Save className="w-3.5 h-3.5" aria-hidden />
                      )}
                      <span>{t.saveMonthlySchedule}</span>
                    </button>
                  </div>
                </div>

                {staffList.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                    {t.noStaff}
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-2xl border border-[rgb(var(--line)/0.12)]">
                    <table className="w-full border-collapse text-xs min-w-[3300px]">
                      <thead>
                        <tr className="bg-amber-500/15 text-[rgb(var(--fg))]">
                          <th
                            rowSpan={2}
                            className="sticky start-0 z-20 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.14)] px-3 py-2 text-start font-black min-w-[175px] whitespace-nowrap"
                          >
                            {t.name}
                          </th>
                          <th
                            rowSpan={2}
                            className="sticky start-[175px] z-20 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.14)] px-3 py-2 text-start font-black min-w-[110px] whitespace-nowrap"
                          >
                            {t.role}
                          </th>
                          {activeDays.map((day) => {
                            const isToday = day.isoDate === zonedNow.isoDate;
                            return (
                              <th
                                key={day.isoDate}
                                colSpan={2}
                                className={`border-e border-b border-[rgb(var(--line)/0.14)] px-2 py-2 text-center font-black min-w-[118px] whitespace-nowrap ${
                                  isToday
                                    ? 'bg-indigo-600 text-white'
                                    : 'bg-[rgb(var(--panel-2))]'
                                }`}
                              >
                                {day.shortLabel} {day.dayOfMonth}
                              </th>
                            );
                          })}
                        </tr>
                        <tr className="bg-[rgb(var(--panel-2))] text-[11px] text-[rgb(var(--muted))]">
                          {activeDays.map((day) => (
                            <th
                              key={`${day.isoDate}-sub`}
                              colSpan={2}
                              className="border-e border-b border-[rgb(var(--line)/0.14)] px-1 py-1.5 text-center font-bold whitespace-nowrap"
                            >
                              <div className="grid grid-cols-2 divide-x divide-[rgb(var(--line)/0.12)]">
                                <span>{t.start}</span>
                                <span>{t.finish}</span>
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>

                      <tbody>
                        {staffList.map((member) => (
                          <tr
                            key={member.id}
                            className="hover:bg-[rgb(var(--panel-2)/0.55)]"
                          >
                            <td className="sticky start-0 z-10 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.12)] px-3 py-2 font-black whitespace-nowrap">
                              {member.full_name}
                            </td>
                            <td className="sticky start-[175px] z-10 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.12)] px-3 py-2 font-bold text-[rgb(var(--muted))] whitespace-nowrap">
                              {getRoleLabel(member.role, t)}
                            </td>

                            {activeDays.map((day) => {
                              const isEditableDate = isFutureScheduleDate(
                                day.isoDate
                              );
                              const lockedLeave =
                                approvedLeaveLocksByStaffDate.get(
                                  `${member.id}__${day.isoDate}`
                                );
                              const cell = activeDrafts[member.id]?.[day.isoDate];
                              const isOff =
                                Boolean(lockedLeave) ||
                                Boolean(cell?.is_day_off_or_leave);

                              if (lockedLeave) {
                                return (
                                  <td
                                    key={day.isoDate}
                                    colSpan={2}
                                    className="border-e border-b border-[rgb(var(--line)/0.12)] p-1"
                                  >
                                    <div
                                      title={`${lockedLeave.reason} (${t.approved})`}
                                      aria-disabled="true"
                                      className="w-full h-10 rounded-lg bg-rose-700/90 text-white font-black text-[11px] flex items-center justify-center gap-1 cursor-not-allowed select-none whitespace-nowrap px-2"
                                    >
                                      <Lock
                                        className="w-3 h-3 shrink-0"
                                        aria-hidden
                                      />
                                      <span>
                                        {getDayOffLabel(lockedLeave.noteType, t)}
                                      </span>
                                    </div>
                                  </td>
                                );
                              }

                              if (!isEditableDate) {
                                return (
                                  <td
                                    key={day.isoDate}
                                    colSpan={2}
                                    className="border-e border-b border-[rgb(var(--line)/0.12)] p-1"
                                  >
                                    <button
                                      type="button"
                                      disabled
                                      aria-disabled="true"
                                      title={t.pastOrTodayLockedMsg}
                                      className={`w-full h-10 rounded-lg font-bold text-[11px] flex items-center justify-center gap-1 cursor-not-allowed opacity-65 select-none whitespace-nowrap px-2 ${
                                        isOff
                                          ? 'bg-rose-600/80 text-white'
                                          : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] border border-[rgb(var(--line)/0.12)]'
                                      }`}
                                    >
                                      <Lock
                                        className="w-3 h-3 shrink-0"
                                        aria-hidden
                                      />
                                      <span>
                                        {isOff
                                          ? getDayOffLabel(
                                              cell?.day_note_type || 'day_off',
                                              t
                                            )
                                          : `${cell?.start_time || '09:00'} - ${
                                              cell?.end_time || '17:00'
                                            }`}
                                      </span>
                                    </button>
                                  </td>
                                );
                              }

                              return (
                                <td
                                  key={day.isoDate}
                                  colSpan={2}
                                  className="border-e border-b border-[rgb(var(--line)/0.12)] p-1"
                                >
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openCellEditor(
                                        activeScheduleTab,
                                        member.id,
                                        day
                                      )
                                    }
                                    className={`w-full h-10 rounded-lg font-bold text-[11px] flex items-center justify-center transition cursor-pointer whitespace-nowrap px-2 ${
                                      isOff
                                        ? 'bg-rose-600 text-white hover:bg-rose-500'
                                        : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--fg))] hover:border-indigo-500/50 border border-[rgb(var(--line)/0.12)]'
                                    }`}
                                  >
                                    {isOff ? (
                                      <span>
                                        {getDayOffLabel(
                                          cell?.day_note_type || 'day_off',
                                          t
                                        )}
                                      </span>
                                    ) : (
                                      <span className="grid grid-cols-2 w-full divide-x divide-[rgb(var(--line)/0.15)] font-mono tabular-nums">
                                        <span className="px-1">
                                          {cell?.start_time || '09:00'}
                                        </span>
                                        <span className="px-1">
                                          {cell?.end_time || '17:00'}
                                        </span>
                                      </span>
                                    )}
                                  </button>
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : activeSection === 'attendance' ? (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-sm font-black">
                      {t.attendanceTitle} — {monthTitle}
                    </h2>
                    {t.attendanceHint && (
                      <p className="text-xs text-[rgb(var(--muted))]">
                        {t.attendanceHint}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={attendanceStaffFilter}
                      onChange={(e) => setAttendanceStaffFilter(e.target.value)}
                      aria-label={t.filterAttendanceAria}
                      className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs font-bold"
                    >
                      <option value="all">{t.allStaff}</option>
                      {staffList.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.full_name}
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={() => handleExportAttendance('pdf')}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-indigo-500/50 text-xs font-black transition cursor-pointer ${attendancePdfBlinkCls}`}
                    >
                      <Printer
                        className="w-3.5 h-3.5 text-indigo-400"
                        aria-hidden
                      />
                      <span>{t.downloadPdf}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleExportAttendance('excel')}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-emerald-500/50 text-xs font-black transition cursor-pointer"
                    >
                      <FileSpreadsheet
                        className="w-3.5 h-3.5 text-emerald-400"
                        aria-hidden
                      />
                      <span>{t.downloadExcel}</span>
                    </button>
                  </div>
                </div>

                {attendanceStaffRows.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                    {t.noStaff}
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-2xl border border-[rgb(var(--line)/0.12)]">
                    <table className="w-full border-collapse text-xs min-w-[2600px]">
                      <thead>
                        <tr className="bg-[rgb(var(--panel-2))]">
                          <th className="sticky start-0 z-20 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.14)] px-3 py-2.5 text-start font-black min-w-[175px]">
                            {t.name}
                          </th>
                          <th className="border-e border-b border-[rgb(var(--line)/0.14)] px-2.5 py-2.5 text-center font-black">
                            {t.days}
                          </th>
                          <th className="border-e border-b border-[rgb(var(--line)/0.14)] px-2.5 py-2.5 text-center font-black">
                            {t.late}
                          </th>
                          <th className="border-e border-b border-[rgb(var(--line)/0.14)] px-2.5 py-2.5 text-center font-black">
                            {t.early}
                          </th>
                          <th className="border-e border-b border-[rgb(var(--line)/0.14)] px-2.5 py-2.5 text-center font-black">
                            {t.hours}
                          </th>
                          {monthDays.map((day) => (
                            <th
                              key={day.isoDate}
                              className="border-e border-b border-[rgb(var(--line)/0.14)] px-2 py-2 text-center font-black min-w-[92px]"
                            >
                              {day.shortLabel} {day.dayOfMonth}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {attendanceStaffRows.map((member) => {
                          const sum = attendanceSummaryByStaff.get(member.id) || {
                            presentDays: 0,
                            lateCount: 0,
                            earlyExitCount: 0,
                            totalMinutes: 0,
                          };
                          return (
                            <tr
                              key={member.id}
                              className="hover:bg-[rgb(var(--panel-2)/0.5)]"
                            >
                              <td className="sticky start-0 z-10 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.12)] px-3 py-2 font-black whitespace-nowrap">
                                {member.full_name}
                              </td>
                              <td className="border-e border-b border-[rgb(var(--line)/0.12)] px-2 py-2 text-center font-bold text-emerald-400">
                                {sum.presentDays}
                              </td>
                              <td className="border-e border-b border-[rgb(var(--line)/0.12)] px-2 py-2 text-center font-bold text-amber-400">
                                {sum.lateCount}
                              </td>
                              <td className="border-e border-b border-[rgb(var(--line)/0.12)] px-2 py-2 text-center font-bold text-rose-400">
                                {sum.earlyExitCount}
                              </td>
                              <td className="border-e border-b border-[rgb(var(--line)/0.12)] px-2 py-2 text-center font-mono font-bold">
                                {formatMinutesDuration(sum.totalMinutes)}
                              </td>
                              {monthDays.map((day) => {
                                const rec = attendanceByStaffDate.get(
                                  `${member.id}__${day.isoDate}`
                                );
                                const stats = computeAttendanceAnalytics(
                                  member.id,
                                  day,
                                  rec
                                );
                                const isVacationOrHoliday =
                                  stats.dayNoteType === 'vacation' ||
                                  stats.dayNoteType === 'holiday';
                                const isOffDay =
                                  stats.status === 'off' &&
                                  !isVacationOrHoliday;

                                const badgeCls = isVacationOrHoliday
                                  ? 'bg-slate-400/25 text-slate-200 border border-slate-400/40'
                                  : isOffDay
                                  ? 'bg-amber-400/25 text-amber-200 border border-amber-400/45'
                                  : stats.isOvertime
                                  ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/35'
                                  : stats.status === 'absent'
                                  ? 'bg-rose-500/20 text-rose-300 border border-rose-500/35'
                                  : stats.isLate
                                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30';

                                return (
                                  <td
                                    key={day.isoDate}
                                    className="border-e border-b border-[rgb(var(--line)/0.12)] p-1"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openAttendanceEditor(member.id, day)
                                      }
                                      className={`w-full rounded-lg px-1.5 py-1.5 text-[10px] font-bold flex flex-col items-center gap-0.5 cursor-pointer transition ${badgeCls}`}
                                    >
                                      <span>
                                        {getStatusLabel(stats.status, t)}
                                      </span>
                                      <span className="font-mono opacity-90">
                                        {stats.checkIn}-{stats.checkOut}
                                      </span>
                                      {stats.lateMinutes > 0 && (
                                        <span className="text-[9px] text-amber-300 font-black">
                                          {t.late} +{stats.lateMinutes}m
                                        </span>
                                      )}
                                      {stats.overtimeMinutes > 0 && (
                                        <span className="text-[9px] text-indigo-200 font-black">
                                          +{formatMinutesDuration(
                                            stats.overtimeMinutes
                                          )}
                                        </span>
                                      )}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ) : activeSection === 'leaves' ? (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-black">{t.leavesTitle}</h2>
                    <p className="text-xs text-[rgb(var(--muted))]">
                      {t.leavesHint}
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handleCreateLeave}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3"
                >
                  <select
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
                    value={leaveType}
                    onChange={(e) =>
                      setLeaveType(e.target.value as LeaveType)
                    }
                    className={inputCls}
                  >
                    <option value="vacation">{t.vacation}</option>
                    <option value="holiday">{t.holiday}</option>
                  </select>

                  <select
                    value={leaveInitialStatus}
                    onChange={(e) =>
                      setLeaveInitialStatus(e.target.value as ApprovalStatus)
                    }
                    className={inputCls}
                  >
                    <option value="pending">{t.pending}</option>
                    <option value="approved">{t.approved}</option>
                    <option value="rejected">{t.rejected}</option>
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

                  <input
                    type="text"
                    value={leaveReason}
                    onChange={(e) => setLeaveReason(e.target.value)}
                    placeholder={t.reasonPlaceholder}
                    className={inputCls}
                  />

                  <button
                    type="submit"
                    disabled={savingLeave || !leaveStaffId}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    {savingLeave ? (
                      <Loader2
                        className="w-4 h-4 animate-spin"
                        aria-hidden
                      />
                    ) : (
                      <span>{t.addRequest}</span>
                    )}
                  </button>
                </form>

                {pendingLeaves.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                    {t.noLeaves}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {pendingLeaves.map((lv) => {
                      const isBusy = updatingLeaveId === lv.id;
                      return (
                        <div
                          key={lv.id}
                          className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-black">
                                {staffNameById.get(lv.staff_id) || lv.staff_id}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/15 text-indigo-300">
                                {lv.leave_type === 'holiday'
                                  ? t.holiday
                                  : t.vacation}
                              </span>
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/15 text-amber-300">
                                {t.pending}
                              </span>
                            </div>
                            <p className="text-[11px] text-[rgb(var(--muted))] font-mono">
                              {lv.date_from} → {lv.date_to}
                              {lv.reason ? ` • ${lv.reason}` : ''}
                            </p>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleLeaveStatusChange(lv, 'approved')
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" aria-hidden />
                              <span>{t.approve}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleLeaveStatusChange(lv, 'rejected')
                              }
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                            >
                              <Ban className="w-3.5 h-3.5" aria-hidden />
                              <span>{t.reject}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            ) : (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-4">
                <div>
                  <h2 className="text-sm font-black">{t.overtimeTitle}</h2>
                  <p className="text-xs text-[rgb(var(--muted))]">
                    {t.overtimeSubtitle}
                  </p>
                </div>

                {overtimeCandidates.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                    {t.noOvertime}
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {overtimeCandidates.map((item) => {
                      const isBusy = updatingOvertimeId === item.record.id;
                      const badgeCls =
                        item.decision === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/35'
                          : item.decision === 'declined'
                          ? 'bg-rose-500/15 text-rose-300 border border-rose-500/35'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/35';
                      const badgeText =
                        item.decision === 'approved'
                          ? t.overtimeDecisionApproved
                          : item.decision === 'declined'
                          ? t.overtimeDecisionDeclined
                          : t.overtimeDecisionPending;

                      return (
                        <div
                          key={item.record.id}
                          className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5 flex flex-wrap items-center justify-between gap-3"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-xs font-black">
                                {item.staff.full_name}
                              </span>
                              <span className="text-[11px] text-[rgb(var(--muted))]">
                                ({getRoleLabel(item.staff.role, t)})
                              </span>
                              <span className="font-mono text-[11px] text-indigo-300">
                                {item.record.work_date}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${badgeCls}`}
                              >
                                {badgeText}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-4 text-[11px] text-[rgb(var(--muted))] font-mono">
                              <span>
                                {t.scheduledEnd}:{' '}
                                <strong className="text-[rgb(var(--fg))]">
                                  {item.scheduledEnd}
                                </strong>
                              </span>
                              <span>
                                {t.actualCheckOut}:{' '}
                                <strong className="text-[rgb(var(--fg))]">
                                  {item.actualCheckOut}
                                </strong>
                              </span>
                              <span>
                                {t.extraTime}:{' '}
                                <strong className="text-indigo-300">
                                  +{formatMinutesDuration(item.overtimeMinutes)}
                                </strong>
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleApproveOvertime(item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2
                                  className="w-3.5 h-3.5 animate-spin"
                                  aria-hidden
                                />
                              ) : (
                                <Check className="w-3.5 h-3.5" aria-hidden />
                              )}
                              <span>{t.approvedExtraHour}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDeclineOvertime(item)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                            >
                              {isBusy ? (
                                <Loader2
                                  className="w-3.5 h-3.5 animate-spin"
                                  aria-hidden
                                />
                              ) : (
                                <Ban className="w-3.5 h-3.5" aria-hidden />
                              )}
                              <span>{t.declinedExtraHours}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            )}
          </main>

          {/* نافذة فترة السماح للاشتراك (Grace Period Modal) */}
          {subscriptionStatus.mode === 'grace' &&
            subscriptionStatus.showGraceModal && (
              <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
                <div className="w-full max-w-md rounded-3xl bg-[rgb(var(--panel))] border border-amber-400/45 p-6 space-y-4 shadow-2xl">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <ShieldAlert
                        className="w-5 h-5 text-amber-400 shrink-0"
                        aria-hidden
                      />
                      <h3 className="text-sm font-black text-amber-300">
                        {t.graceTitle}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSubscriptionStatus((prev) => ({
                          ...prev,
                          showGraceModal: false,
                        }))
                      }
                      aria-label={t.close}
                      className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                    >
                      <X className="w-4 h-4" aria-hidden />
                    </button>
                  </div>

                  <p className="text-xs leading-relaxed text-amber-200 bg-amber-500/10 border border-amber-400/30 rounded-2xl p-3">
                    {t.graceFreezeWarning}
                  </p>

                  <dl className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[rgb(var(--muted))]">
                        {t.subscriptionExpiresLabel}
                      </dt>
                      <dd className="font-bold tabular-nums">
                        {formatZonedTimestamp(
                          subscriptionStatus.expiresAt,
                          subscriptionStatus.timezone,
                          lang
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[rgb(var(--muted))]">
                        {t.graceStartedLabel}
                      </dt>
                      <dd className="font-bold text-amber-300 tabular-nums">
                        {formatZonedTimestamp(
                          subscriptionStatus.graceStartedAt,
                          subscriptionStatus.timezone,
                          lang
                        )}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <dt className="text-[rgb(var(--muted))]">
                        {t.timezoneLabel}
                      </dt>
                      <dd className="font-mono text-[11px]">
                        {subscriptionStatus.timezone}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setSubscriptionStatus((prev) => ({
                          ...prev,
                          showGraceModal: false,
                        }))
                      }
                      className="px-4 py-2.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-black cursor-pointer"
                    >
                      {t.continueBtn}
                    </button>
                    <a
                      href={paymentHref}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition"
                    >
                      <CreditCard className="w-4 h-4" aria-hidden />
                      <span>{t.paymentBtn}</span>
                    </a>
                  </div>
                </div>
              </div>
            )}

          {/* نافذة تنبيه النسخ الاحتياطي الشهري (Backup) */}
          {backupModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-md rounded-3xl bg-[rgb(var(--panel))] border border-amber-400/40 p-6 space-y-4 shadow-2xl">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <DatabaseBackup
                      className="w-5 h-5 text-amber-400 shrink-0"
                      aria-hidden
                    />
                    <h3 className="text-sm font-black text-amber-300">
                      {t.backupModalTitle}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setBackupModalOpen(false)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <p className="text-xs leading-relaxed text-[rgb(var(--muted))]">
                  {t.backupModalBody}
                </p>

                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={staffList.length === 0 || downloadingTemplate}
                    onClick={async () => {
                      setDownloadingTemplate(true);
                      try {
                        await downloadHorizontalScheduleXlsx({
                          filename: `backup_schedule_${zonedNow.year}-${String(
                            zonedNow.month
                          ).padStart(2, '0')}.xlsx`,
                          restaurantName:
                            restaurantMeta.name || restaurantId || 'Restaurant',
                          days: monthDays,
                          staffList,
                          scheduleDrafts: currentMonthDrafts,
                          approvedLeaveLocksByStaffDate,
                          leavesList,
                          lang,
                          t,
                        });
                        notify('success', t.exportSuccess);
                      } catch {
                        notify('error', t.excelExportError);
                      } finally {
                        setDownloadingTemplate(false);
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    <FileSpreadsheet className="w-4 h-4" aria-hidden />
                    <span>{t.backupDownloadSchedule}</span>
                  </button>

                  <button
                    type="button"
                    disabled={staffList.length === 0}
                    onClick={() => handleExportAttendance('pdf')}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    <Printer className="w-4 h-4" aria-hidden />
                    <span>{t.backupDownloadAttendancePdf}</span>
                  </button>

                  <button
                    type="button"
                    disabled={staffList.length === 0}
                    onClick={() => handleExportAttendance('excel')}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-emerald-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    <Download
                      className="w-4 h-4 text-emerald-400"
                      aria-hidden
                    />
                    <span>{t.backupDownloadAttendanceExcel}</span>
                  </button>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setBackupModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold cursor-pointer"
                  >
                    {t.close}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* نافذة اختيار نطاق تحميل قالب إكسل */}
          {templateModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-md rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black">{t.templateModalTitle}</h3>
                  <button
                    type="button"
                    onClick={() => setTemplateModalOpen(false)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <div className="space-y-2 text-xs">
                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] cursor-pointer">
                    <input
                      type="radio"
                      name="templateMode"
                      checked={templateMode === 'current_month'}
                      onChange={() => setTemplateMode('current_month')}
                    />
                    <span className="font-bold">
                      {currentMonthTabLabel} ({monthTitle})
                    </span>
                  </label>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] cursor-pointer">
                    <input
                      type="radio"
                      name="templateMode"
                      checked={templateMode === 'next_month'}
                      onChange={() => setTemplateMode('next_month')}
                    />
                    <span className="font-bold">
                      {nextMonthTabLabel} ({nextMonthTitle})
                    </span>
                  </label>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] cursor-pointer">
                    <input
                      type="radio"
                      name="templateMode"
                      checked={templateMode === 'current_week'}
                      onChange={() => setTemplateMode('current_week')}
                    />
                    <span className="font-bold">{t.templateCurrentWeek}</span>
                  </label>

                  <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] cursor-pointer">
                    <input
                      type="radio"
                      name="templateMode"
                      checked={templateMode === 'next_week'}
                      onChange={() => setTemplateMode('next_week')}
                    />
                    <span className="font-bold">{t.templateNextWeek}</span>
                  </label>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setTemplateModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingTemplate}
                    onClick={handleDownloadScheduleTemplate}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer disabled:opacity-50"
                  >
                    {downloadingTemplate ? (
                      <Loader2
                        className="w-4 h-4 animate-spin"
                        aria-hidden
                      />
                    ) : (
                      <Download className="w-4 h-4" aria-hidden />
                    )}
                    <span>{t.downloadTemplate}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* تقرير استيراد الجدول من إكسل */}
          {uploadModalState && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-2xl rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4 max-h-[88vh] overflow-y-auto">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-black">
                      {t.uploadModalTitle}
                    </h3>
                    <p className="text-[11px] text-[rgb(var(--muted))]">
                      {t.teamMembers}: {uploadModalState.matchedMembersCount}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUploadModalState(null)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-emerald-300">
                        {t.uploadAppliedCardTitle}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-emerald-500/20 text-emerald-200">
                        {uploadModalState.appliedDetails.length}
                      </span>
                    </div>
                    {uploadModalState.appliedDetails.length === 0 ? (
                      <p className="text-[11px] text-[rgb(var(--muted))]">
                        {t.uploadNoApplied}
                      </p>
                    ) : (
                      <ul className="space-y-1.5 max-h-52 overflow-y-auto pe-1">
                        {uploadModalState.appliedDetails.map((item, idx) => (
                          <li
                            key={`${item.staffId}-${item.isoDate}-ok-${idx}`}
                            className="rounded-xl bg-[rgb(var(--panel)/0.7)] border border-emerald-500/20 px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2"
                          >
                            <span className="font-bold truncate">
                              {item.staffName}
                            </span>
                            <span className="font-mono text-[10px] text-[rgb(var(--muted))] shrink-0">
                              {item.isoDate} • {item.summary}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      uploadModalState.skippedDetails.length > 0
                        ? 'import-failed-blink'
                        : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.12)]'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-rose-300">
                        {t.uploadFailedCardTitle}
                      </span>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-black bg-rose-500/25 text-rose-200">
                        {uploadModalState.skippedDetails.length}
                      </span>
                    </div>
                    {uploadModalState.skippedDetails.length === 0 ? (
                      <p className="text-[11px] text-[rgb(var(--muted))]">
                        {t.uploadNoLocked}
                      </p>
                    ) : (
                      <ul className="space-y-1.5 max-h-52 overflow-y-auto pe-1">
                        {uploadModalState.skippedDetails.map((item, idx) => (
                          <li
                            key={`${item.staffId}-${item.isoDate}-skip-${idx}`}
                            className="rounded-xl bg-[rgb(var(--panel)/0.8)] border border-rose-500/30 px-2.5 py-1.5 text-[11px] space-y-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold truncate">
                                {item.staffName}
                              </span>
                              <span className="font-mono text-[10px] text-rose-200 shrink-0">
                                {item.isoDate}
                              </span>
                            </div>
                            <p className="text-[10px] text-amber-200 font-bold">
                              {getSkippedReasonLabel(item.reasonKind)}
                              {item.attemptedValue
                                ? ` (${item.attemptedValue})`
                                : ''}
                            </p>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-3.5 space-y-2">
                  <div className="text-xs font-black text-rose-300">
                    {t.uploadLockedListTitle} ({uploadModalState.lockedDetails.length})
                  </div>
                  {uploadModalState.lockedDetails.length === 0 ? (
                    <p className="text-[11px] text-[rgb(var(--muted))]">
                      {t.uploadNoLocked}
                    </p>
                  ) : (
                    <ul className="space-y-1.5 max-h-40 overflow-y-auto pe-1">
                      {uploadModalState.lockedDetails.map((lk, idx) => (
                        <li
                          key={`${lk.staffId}-${lk.isoDate}-${idx}`}
                          className="rounded-xl bg-[rgb(var(--panel)/0.75)] border border-rose-500/20 px-2.5 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="font-bold">
                            {lk.staffName} — {lk.isoDate}
                          </span>
                          <span className="text-[10px] font-bold text-rose-200">
                            {lk.noteType === 'holiday' ? t.holiday : t.vacation}
                            {lk.reason ? `: ${lk.reason}` : ''}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setUploadModalState(null)}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
                  >
                    {t.close}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* نافذة تحميل الجدول PDF */}
          {downloadModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-md rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black">{t.exportTitle}</h3>
                  <button
                    type="button"
                    onClick={() => setDownloadModalOpen(false)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <div>
                    <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                      {t.exportRange}
                    </label>
                    <select
                      value={exportRangeMode}
                      onChange={(e) =>
                        setExportRangeMode(e.target.value as ExportRangeMode)
                      }
                      className={inputCls}
                    >
                      <option value="month">{t.exportFullMonth}</option>
                      <option value="next_week">{t.exportNextWeek}</option>
                      <option value="custom">{t.exportCustom}</option>
                    </select>
                  </div>

                  {exportRangeMode === 'custom' && (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                          {t.exportFrom}
                        </label>
                        <input
                          type="date"
                          value={exportFrom}
                          onChange={(e) => setExportFrom(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                          {t.exportTo}
                        </label>
                        <input
                          type="date"
                          value={exportTo}
                          onChange={(e) => setExportTo(e.target.value)}
                          className={inputCls}
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[rgb(var(--muted))] font-bold">
                        {t.exportRoles}
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setExportRoles(
                            exportRoles.length === ROLE_ORDER.length
                              ? [ROLE_ORDER[0]]
                              : [...ROLE_ORDER]
                          )
                        }
                        className="text-[11px] font-bold text-indigo-400 hover:underline cursor-pointer"
                      >
                        {t.exportAllRoles}
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl p-2.5 max-h-40 overflow-y-auto">
                      {ROLE_ORDER.map((r) => {
                        const checked = exportRoles.includes(r);
                        return (
                          <label
                            key={r}
                            className="flex items-center gap-2 text-xs font-bold cursor-pointer py-0.5"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleExportRole(r)}
                              className="rounded accent-indigo-600"
                            />
                            <span>{getRoleLabel(r, t)}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setDownloadModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSchedulePdf}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
                  >
                    <Printer className="w-4 h-4" aria-hidden />
                    <span>{t.exportAction}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* نافذة إضافة عضو فريق */}
          {addTeamModalOpen && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-lg rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black">{t.addTeam}</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setAddTeamModalOpen(false);
                      setShowAddPassword(false);
                    }}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <form onSubmit={handleCreateMember} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.fullName}
                      </label>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.role}
                      </label>
                      <select
                        value={role}
                        onChange={(e) =>
                          setRole(normalizeStaffRole(e.target.value))
                        }
                        className={inputCls}
                      >
                        {ROLE_ORDER.map((r) => (
                          <option key={r} value={r}>
                            {getRoleLabel(r, t)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.phoneNumber}
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.username}
                      </label>
                      <input
                        type="text"
                        required
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.password}
                      </label>
                      <div className="relative">
                        <input
                          type={showAddPassword ? 'text' : 'password'}
                          required
                          value={passwordPlain}
                          onChange={(e) => setPasswordPlain(e.target.value)}
                          className={`${inputCls} pe-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowAddPassword((prev) => !prev)}
                          aria-label={
                            showAddPassword ? t.hidePassword : t.showPassword
                          }
                          className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                        >
                          {showAddPassword ? (
                            <EyeOff className="w-4 h-4" aria-hidden />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setAddTeamModalOpen(false);
                        setShowAddPassword(false);
                      }}
                      className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-bold cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={savingMember}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer disabled:opacity-50"
                    >
                      {savingMember ? (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <UserPlus className="w-4 h-4" aria-hidden />
                      )}
                      <span>{t.saveMember}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* نافذة تعديل عضو فريق */}
          {editingMember && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-lg rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black">{t.editMember}</h3>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingMember(null);
                      setShowEditPassword(false);
                    }}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <form onSubmit={handleUpdateMember} className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.fullName}
                      </label>
                      <input
                        type="text"
                        required
                        value={editingMember.full_name}
                        onChange={(e) =>
                          setEditingMember({
                            ...editingMember,
                            full_name: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.role}
                      </label>
                      <select
                        value={normalizeStaffRole(editingMember.role)}
                        onChange={(e) =>
                          setEditingMember({
                            ...editingMember,
                            role: normalizeStaffRole(e.target.value),
                          })
                        }
                        className={inputCls}
                      >
                        {ROLE_ORDER.map((r) => (
                          <option key={r} value={r}>
                            {getRoleLabel(r, t)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.phoneNumber}
                      </label>
                      <input
                        type="tel"
                        value={editingMember.phone || ''}
                        onChange={(e) =>
                          setEditingMember({
                            ...editingMember,
                            phone: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.username}
                      </label>
                      <input
                        type="text"
                        required
                        value={editingMember.username}
                        onChange={(e) =>
                          setEditingMember({
                            ...editingMember,
                            username: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.password}
                      </label>
                      <div className="relative">
                        <input
                          type={showEditPassword ? 'text' : 'password'}
                          required
                          value={editingMember.password_plain}
                          onChange={(e) =>
                            setEditingMember({
                              ...editingMember,
                              password_plain: e.target.value,
                            })
                          }
                          className={`${inputCls} pe-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowEditPassword((prev) => !prev)}
                          aria-label={
                            showEditPassword ? t.hidePassword : t.showPassword
                          }
                          className="absolute end-2.5 top-1/2 -translate-y-1/2 p-1 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                        >
                          {showEditPassword ? (
                            <EyeOff className="w-4 h-4" aria-hidden />
                          ) : (
                            <Eye className="w-4 h-4" aria-hidden />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingMember.is_active}
                      onChange={(e) =>
                        setEditingMember({
                          ...editingMember,
                          is_active: e.target.checked,
                        })
                      }
                    />
                    <span>{t.activeAccount}</span>
                  </label>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMember(null);
                        setShowEditPassword(false);
                      }}
                      className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-bold cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={updatingMember}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer disabled:opacity-50"
                    >
                      {updatingMember ? (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <Save className="w-4 h-4" aria-hidden />
                      )}
                      <span>{t.updateMember}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* نافذة تعديل الحضور */}
          {editingAttendance && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-md rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black">
                    {staffNameById.get(editingAttendance.staffId)} •{' '}
                    {editingAttendance.workDate}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingAttendance(null)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <form
                  onSubmit={handleSaveAttendanceRecord}
                  className="space-y-3 text-xs"
                >
                  <div>
                    <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                      {t.status}
                    </label>
                    <select
                      value={editingAttendance.status}
                      onChange={(e) =>
                        setEditingAttendance({
                          ...editingAttendance,
                          status: e.target.value as AttendanceStatus,
                        })
                      }
                      className={inputCls}
                    >
                      <option value="present">{t.statusPresent}</option>
                      <option value="late">{t.statusLate}</option>
                      <option value="absent">{t.statusAbsent}</option>
                      <option value="off">{t.statusOff}</option>
                      <option value="overtime">{t.statusOvertime}</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                        <Clock className="w-3.5 h-3.5 inline me-1" aria-hidden />
                        {t.checkIn}
                      </label>
                      <input
                        type="time"
                        value={editingAttendance.checkIn}
                        onChange={(e) =>
                          setEditingAttendance({
                            ...editingAttendance,
                            checkIn: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                        <Clock className="w-3.5 h-3.5 inline me-1" aria-hidden />
                        {t.checkOut}
                      </label>
                      <input
                        type="time"
                        value={editingAttendance.checkOut}
                        onChange={(e) =>
                          setEditingAttendance({
                            ...editingAttendance,
                            checkOut: e.target.value,
                          })
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                      <Coffee className="w-3.5 h-3.5 inline me-1" aria-hidden />
                      {t.breakMin}
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={480}
                      value={editingAttendance.breakMinutes}
                      onChange={(e) =>
                        setEditingAttendance({
                          ...editingAttendance,
                          breakMinutes: Number(e.target.value) || 0,
                        })
                      }
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                      {t.note}
                    </label>
                    <input
                      type="text"
                      value={editingAttendance.note}
                      onChange={(e) =>
                        setEditingAttendance({
                          ...editingAttendance,
                          note: e.target.value,
                        })
                      }
                      className={inputCls}
                    />
                  </div>

                  <div className="flex items-center justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditingAttendance(null)}
                      className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] font-bold cursor-pointer"
                    >
                      {t.cancel}
                    </button>
                    <button
                      type="submit"
                      disabled={savingAttendance}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black cursor-pointer disabled:opacity-50"
                    >
                      {savingAttendance ? (
                        <Loader2
                          className="w-4 h-4 animate-spin"
                          aria-hidden
                        />
                      ) : (
                        <Save className="w-4 h-4" aria-hidden />
                      )}
                      <span>{t.saveAttendance}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* نافذة تعديل خلية الجدول */}
          {editingCell && (
            <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
              <div className="w-full max-w-md rounded-3xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black">
                    {staffNameById.get(editingCell.staffId)} •{' '}
                    {editingCell.isoDate}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingCell(null)}
                    aria-label={t.close}
                    className="p-1.5 rounded-xl bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden />
                  </button>
                </div>

                <div className="space-y-3 text-xs">
                  <label className="flex items-center gap-2 font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editDraft.is_day_off_or_leave}
                      onChange={(e) =>
                        setEditDraft((prev) => ({
                          ...prev,
                          is_day_off_or_leave: e.target.checked,
                          day_note_type: e.target.checked
                            ? prev.day_note_type === 'none'
                              ? 'day_off'
                              : prev.day_note_type
                            : 'none',
                        }))
                      }
                    />
                    <span className="text-rose-400">{t.dayOffRed}</span>
                  </label>

                  {editDraft.is_day_off_or_leave ? (
                    <div>
                      <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                        {t.leaveType}
                      </label>
                      <select
                        value={
                          editDraft.day_note_type === 'none'
                            ? 'day_off'
                            : editDraft.day_note_type
                        }
                        onChange={(e) =>
                          setEditDraft((prev) => ({
                            ...prev,
                            day_note_type: e.target.value as DayNoteType,
                          }))
                        }
                        className={inputCls}
                      >
                        <option value="day_off">{t.dayOffOption}</option>
                        <option value="vacation">{t.vacationOption}</option>
                        <option value="holiday">{t.holidayOption}</option>
                      </select>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                          {t.start}
                        </label>
                        <input
                          type="time"
                          value={editDraft.start_time}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              start_time: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                          {t.finish}
                        </label>
                        <input
                          type="time"
                          value={editDraft.end_time}
                          onChange={(e) =>
                            setEditDraft((prev) => ({
                              ...prev,
                              end_time: e.target.value,
                            }))
                          }
                          className={inputCls}
                        />
                      </div>
                    </div>
                  )}

                  <div>
                    <label className="block text-[rgb(var(--muted))] font-bold mb-1">
                      {t.note}
                    </label>
                    <input
                      type="text"
                      value={editDraft.owner_note}
                      onChange={(e) =>
                        setEditDraft((prev) => ({
                          ...prev,
                          owner_note: e.target.value,
                        }))
                      }
                      className={inputCls}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingCell(null)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyCellEdit}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black cursor-pointer"
                  >
                    {t.apply}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}