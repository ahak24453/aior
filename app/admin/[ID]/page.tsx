'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type ComponentType,
  type FormEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import ExcelJS from 'exceljs';
import {
  Users,
  Wallet,
  CreditCard,
  HelpCircle,
  Plug,
  Warehouse,
  Award,
  Megaphone,
  UtensilsCrossed,
  Percent,
  ClipboardList,
  MonitorSmartphone,
  ShoppingBag,
  BookOpen,
  BarChart3,
  CalendarCheck,
  Star,
  Settings,
  UserCog,
  Truck,
  Trash2,
  ChefHat,
  LogOut,
  User,
  Menu,
  X,
  Moon,
  Sun,
  Globe,
  ChevronDown,
  Check,
  Copy,
  PanelLeftClose,
  PanelLeftOpen,
  Loader2,
  Mail,
  Phone,
  Building2,
  AlertTriangle,
  Lock,
  MessageCircle,
  CheckCircle2,
  Calendar,
  Download,
  FileSpreadsheet,
  ShieldAlert,
} from 'lucide-react';

/* ============================================================
   SUPABASE (SAFE LAZY CLIENT)
   ============================================================ */
let cachedSupabase: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient | null {
  if (cachedSupabase) return cachedSupabase;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return null;
  }

  cachedSupabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return cachedSupabase;
}

/* ============================================================
   BACKUP & RETENTION HELPERS (DAYS 1..8 WINDOW, PREVIOUS MONTH)
   ============================================================ */
type BackupDatasetKey = 'attendance' | 'schedule' | 'invoices' | 'payments';

interface BackupWindow {
  dayOfMonth: number;
  isDownloadWindow: boolean; // Days 1..8 of every month
  currentMonthStart: string; // YYYY-MM-01 (deletion cutoff: < this)
  prevMonthStart: string; // YYYY-MM-01 of previous month
  prevMonthEnd: string; // YYYY-MM-lastDay of previous month
  prevMonthLabel: string; // YYYY-MM
}

interface StaffMemberRow {
  id: string;
  full_name: string;
  role: 'chef' | 'waiter' | 'cashier' | string;
  phone: string | null;
  is_active: boolean;
}

interface AttendanceRow {
  id: string;
  restaurant_id: string;
  staff_id: string;
  work_date: string;
  status: 'present' | 'late' | 'absent' | 'off' | 'overtime';
  check_in: string | null;
  check_out: string | null;
  notes: string | null;
  late_minutes: number | null;
  overtime_minutes: number | null;
}

interface ScheduleRow {
  id: string;
  restaurant_id: string;
  staff_id: string;
  work_date: string;
  day_of_week: string;
  start_time: string | null;
  end_time: string | null;
  is_day_off_or_leave: boolean;
  day_note_type: 'none' | 'vacation' | 'holiday' | 'day_off';
  owner_note: string | null;
}

type WorkingHoursMap = Record<
  string,
  { open?: string; close?: string; is_open?: boolean }
>;

function formatIsoDateUtc(d: Date): string {
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function getBackupWindow(now = new Date()): BackupWindow {
  const year = now.getFullYear();
  const monthIdx = now.getMonth();
  const dayOfMonth = now.getDate();

  const currentMonthStartDate = new Date(Date.UTC(year, monthIdx, 1));
  const prevMonthEndDate = new Date(Date.UTC(year, monthIdx, 0));
  const prevMonthStartDate = new Date(
    Date.UTC(prevMonthEndDate.getUTCFullYear(), prevMonthEndDate.getUTCMonth(), 1)
  );

  const currentMonthStart = formatIsoDateUtc(currentMonthStartDate);
  const prevMonthStart = formatIsoDateUtc(prevMonthStartDate);
  const prevMonthEnd = formatIsoDateUtc(prevMonthEndDate);

  return {
    dayOfMonth,
    isDownloadWindow: dayOfMonth >= 1 && dayOfMonth <= 22,
    currentMonthStart,
    prevMonthStart,
    prevMonthEnd,
    prevMonthLabel: prevMonthStart.slice(0, 7),
  };
}

function isMissingTableError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code === '42P01' || e.code === 'PGRST205') return true;
  const msg = (e.message || '').toLowerCase();
  return msg.includes('does not exist') || msg.includes('schema cache');
}

function parseTimeToMinutes(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (!match) return null;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (Number.isNaN(hours) || Number.isNaN(mins) || hours > 23 || mins > 59) {
    return null;
  }
  return hours * 60 + mins;
}

function formatMinutesHm(totalMinutes: number): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function getWeekdayKeyFromIsoDate(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 'monday';
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  const names = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
  ];
  return names[d.getUTCDay()] || 'monday';
}

function resolveShiftWindow(
  row: AttendanceRow,
  sched: ScheduleRow | undefined,
  workingHours: WorkingHoursMap | null
): { startTime: string | null; endTime: string | null; dayName: string } {
  const dayName =
    sched?.day_of_week || getWeekdayKeyFromIsoDate(row.work_date);
  const restDay = workingHours?.[dayName];

  const startTime =
    sched?.start_time?.slice(0, 5) ||
    (restDay?.is_open !== false ? restDay?.open?.slice(0, 5) ?? null : null);
  const endTime =
    sched?.end_time?.slice(0, 5) ||
    (restDay?.is_open !== false ? restDay?.close?.slice(0, 5) ?? null : null);

  return { startTime, endTime, dayName };
}

function computeLateMinutes(
  row: AttendanceRow,
  sched: ScheduleRow | undefined,
  workingHours: WorkingHoursMap | null
): number {
  const { startTime } = resolveShiftWindow(row, sched, workingHours);
  const checkInMin = parseTimeToMinutes(row.check_in);
  const schedStartMin = parseTimeToMinutes(startTime);

  if (checkInMin !== null && schedStartMin !== null) {
    return checkInMin > schedStartMin ? checkInMin - schedStartMin : 0;
  }
  if (typeof row.late_minutes === 'number' && row.late_minutes > 0) {
    return row.late_minutes;
  }
  return 0;
}

/**
 * Overtime starts at employee shift end time (`end_time`) and finishes at `check_out`.
 * Supports overnight shifts cleanly.
 */
function computeOvertimeMinutes(
  row: AttendanceRow,
  sched: ScheduleRow | undefined,
  workingHours: WorkingHoursMap | null
): number {
  const { endTime } = resolveShiftWindow(row, sched, workingHours);
  const endMin = parseTimeToMinutes(endTime);
  const checkOutMin = parseTimeToMinutes(row.check_out);

  if (endMin !== null && checkOutMin !== null) {
    const checkInMin = parseTimeToMinutes(row.check_in);
    const isOvernightShift =
      checkInMin !== null && checkOutMin < checkInMin;

    if (isOvernightShift) {
      return checkOutMin > endMin ? checkOutMin - endMin : 0;
    }
    if (checkOutMin >= endMin) {
      return checkOutMin - endMin;
    }
    // Overnight checkout past midnight when shift ends late evening (e.g. end 22:00, out 01:30)
    if (endMin >= 18 * 60 && checkOutMin < 12 * 60) {
      return 24 * 60 - endMin + checkOutMin;
    }
    return 0;
  }

  if (typeof row.overtime_minutes === 'number' && row.overtime_minutes > 0) {
    return row.overtime_minutes;
  }

  return 0;
}

async function fetchLogoBuffer(
  logoUrl: string | null
): Promise<{ buffer: ArrayBuffer; extension: 'png' | 'jpeg' } | null> {
  if (!logoUrl) return null;
  try {
    const res = await fetch(logoUrl, { cache: 'no-store' });
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const buffer = await res.arrayBuffer();
    if (!buffer.byteLength) return null;
    const isJpeg =
      contentType.includes('jpeg') ||
      contentType.includes('jpg') ||
      logoUrl.toLowerCase().includes('.jpg') ||
      logoUrl.toLowerCase().includes('.jpeg');
    return { buffer, extension: isJpeg ? 'jpeg' : 'png' };
  } catch {
    return null;
  }
}

function applyHeaderBanner(
  sheet: ExcelJS.Worksheet,
  workbook: ExcelJS.Workbook,
  params: {
    title: string;
    subtitle: string;
    restaurantName: string;
    periodLabel: string;
    colCount: number;
    rtl: boolean;
    logoAsset: { buffer: ArrayBuffer; extension: 'png' | 'jpeg' } | null;
  }
) {
  const { title, subtitle, restaurantName, periodLabel, colCount, rtl, logoAsset } =
    params;
  const lastColLetter = sheet.getColumn(colCount).letter || 'A';

  sheet.views = [{ showGridLines: true, rightToLeft: rtl }];

  sheet.mergeCells(`A1:${lastColLetter}1`);
  sheet.mergeCells(`A2:${lastColLetter}2`);
  sheet.mergeCells(`A3:${lastColLetter}3`);

  const titleCell = sheet.getCell('A1');
  titleCell.value = `${restaurantName} — ${title}`;
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E1B4B' } };
  titleCell.alignment = {
    vertical: 'middle',
    horizontal: rtl ? 'right' : 'left',
    indent: logoAsset ? 9 : 1,
  };
  sheet.getRow(1).height = 36;

  const subCell = sheet.getCell('A2');
  subCell.value = subtitle;
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: 'FFE0E7FF' } };
  subCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF312E81' } };
  subCell.alignment = {
    vertical: 'middle',
    horizontal: rtl ? 'right' : 'left',
    indent: logoAsset ? 9 : 1,
  };
  sheet.getRow(2).height = 20;

  const metaCell = sheet.getCell('A3');
  metaCell.value = `Period: ${periodLabel}   |   Generated: ${new Date().toISOString().slice(0, 19).replace('T', ' ')} UTC`;
  metaCell.font = { name: 'Calibri', size: 9, bold: true, color: { argb: 'FF1E1B4B' } };
  metaCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF2FF' } };
  metaCell.alignment = {
    vertical: 'middle',
    horizontal: rtl ? 'right' : 'left',
    indent: 1,
  };
  sheet.getRow(3).height = 22;

  if (logoAsset) {
    const imgId = workbook.addImage({
      buffer: logoAsset.buffer,
      extension: logoAsset.extension,
    });
    sheet.addImage(imgId, {
      tl: { col: rtl ? colCount - 0.85 : 0.15, row: 0.15 },
      ext: { width: 58, height: 50 },
    });
  }
}

async function triggerWorkbookDownload(
  workbook: ExcelJS.Workbook,
  filename: string
) {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/* ============================================================
   AIOR TEAM CONTACT & SUBSCRIPTION HELPERS
   ============================================================ */
const AIOR_TEAM_PROFILE_ID = '2d23d212-3f06-4a6a-828e-dcd7a1f56948';

interface AiorTeamContact {
  id: string;
  full_name: string;
  email: string;
  whatsapp: string;
}

const FALLBACK_AIOR_TEAM: AiorTeamContact = {
  id: AIOR_TEAM_PROFILE_ID,
  full_name: 'AIOR Team',
  email: process.env.NEXT_PUBLIC_OWNER_EMAIL?.trim() || 'owner@aior-system.com',
  whatsapp: process.env.NEXT_PUBLIC_OWNER_WHATSAPP?.trim() || '212600000000',
};

function normalizeWhatsappDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

const GRACE_PERIOD_DAYS = 15;
type SubscriptionStatus = 'paid' | 'unpaid' | 'suspended';

interface SubscriptionState {
  status: SubscriptionStatus;
  isActive: boolean;
  daysRemaining: number | null;
  isLocked: boolean;
  nextBillingDate: string | null;
}

function formatNextBillingDate(
  expiresAt?: string | null,
  lastPaidAt?: string | null,
  locale = 'en'
): string | null {
  let targetMs: number | null = null;

  if (expiresAt) {
    const parsed = Date.parse(expiresAt);
    if (!Number.isNaN(parsed)) targetMs = parsed;
  } else if (lastPaidAt) {
    const parsed = Date.parse(lastPaidAt);
    if (!Number.isNaN(parsed)) {
      targetMs = parsed + 30 * 24 * 60 * 60 * 1000;
    }
  }

  if (!targetMs) return null;

  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(targetMs));
  } catch {
    return new Date(targetMs).toISOString().slice(0, 10);
  }
}

function evaluateSubscription(params: {
  subscriptionStatus?: string | null;
  gracePeriodStartedAt?: string | null;
  subscriptionExpiresAt?: string | null;
  lastPaidAt?: string | null;
  isActive?: boolean | null;
  locale?: string;
}): SubscriptionState {
  const status: SubscriptionStatus =
    params.subscriptionStatus === 'unpaid' ||
    params.subscriptionStatus === 'suspended'
      ? params.subscriptionStatus
      : 'paid';

  const isActive = params.isActive !== false;
  const nextBillingDate = formatNextBillingDate(
    params.subscriptionExpiresAt,
    params.lastPaidAt,
    params.locale
  );

  const msPerDay = 24 * 60 * 60 * 1000;
  const expiresMs = params.subscriptionExpiresAt
    ? Date.parse(params.subscriptionExpiresAt)
    : NaN;
  const hasValidExpiry = !Number.isNaN(expiresMs);

  const expiryDaysRemaining = hasValidExpiry
    ? Math.max(0, Math.ceil((expiresMs - Date.now()) / msPerDay))
    : null;

  if (status === 'suspended' || !isActive) {
    return {
      status,
      isActive,
      daysRemaining: expiryDaysRemaining ?? 0,
      isLocked: true,
      nextBillingDate,
    };
  }

  if (status === 'unpaid') {
    if (hasValidExpiry) {
      const remaining = expiryDaysRemaining ?? 0;
      return {
        status,
        isActive,
        daysRemaining: remaining,
        isLocked: remaining <= 0,
        nextBillingDate,
      };
    }

    const startMs = params.gracePeriodStartedAt
      ? Date.parse(params.gracePeriodStartedAt)
      : NaN;
    if (Number.isNaN(startMs)) {
      return {
        status,
        isActive,
        daysRemaining: 0,
        isLocked: true,
        nextBillingDate,
      };
    }

    const deadlineMs = startMs + GRACE_PERIOD_DAYS * msPerDay;
    const daysRemaining = Math.max(
      0,
      Math.ceil((deadlineMs - Date.now()) / msPerDay)
    );

    return {
      status,
      isActive,
      daysRemaining,
      isLocked: daysRemaining <= 0,
      nextBillingDate,
    };
  }

  return {
    status: 'paid',
    isActive,
    daysRemaining: expiryDaysRemaining,
    isLocked: false,
    nextBillingDate,
  };
}

/* ============================================================
   SIDEBAR MODULES
   ============================================================ */
interface AdminModuleItem {
  slug: string;
  labelEn: string;
  labelAr: string;
  labelFr: string;
  labelEs: string;
  labelRu: string;
  icon: ComponentType<{ className?: string }>;
}

const ADMIN_MODULES: AdminModuleItem[] = [
  { slug: 'customers', labelEn: 'Customers', labelAr: 'العملاء', labelFr: 'Clients', labelEs: 'Clientes', labelRu: 'Клиенты', icon: Users },
  { slug: 'finances', labelEn: 'Finances', labelAr: 'المالية', labelFr: 'Finances', labelEs: 'Finanzas', labelRu: 'Финансы', icon: Wallet },
  { slug: 'payment', labelEn: 'Payment', labelAr: 'الدفع', labelFr: 'Paiement', labelEs: 'Pago', labelRu: 'Оплата', icon: CreditCard },
  { slug: 'help', labelEn: 'Help', labelAr: 'المساعدة', labelFr: 'Aide', labelEs: 'Ayuda', labelRu: 'Помощь', icon: HelpCircle },
  { slug: 'integrations', labelEn: 'Integrations', labelAr: 'التكاملات', labelFr: 'Intégrations', labelEs: 'Integraciones', labelRu: 'Интеграции', icon: Plug },
  { slug: 'inventory', labelEn: 'Inventory', labelAr: 'المخزون', labelFr: 'Inventaire', labelEs: 'Inventario', labelRu: 'Склад', icon: Warehouse },
  { slug: 'loyalty', labelEn: 'Loyalty', labelAr: 'الولاء', labelFr: 'Fidélité', labelEs: 'Lealtad', labelRu: 'Лояльность', icon: Award },
  { slug: 'marketing', labelEn: 'Marketing', labelAr: 'التسويق', labelFr: 'Marketing', labelEs: 'Marketing', labelRu: 'Маркетинг', icon: Megaphone },
  { slug: 'menu', labelEn: 'Menu', labelAr: 'المنيو', labelFr: 'Menu', labelEs: 'Menú', labelRu: 'Меню', icon: UtensilsCrossed },
  { slug: 'offers', labelEn: 'Offers', labelAr: 'العروض', labelFr: 'Offres', labelEs: 'Ofertas', labelRu: 'Предложения', icon: Percent },
  { slug: 'orders', labelEn: 'Orders', labelAr: 'الطلبات', labelFr: 'Commandes', labelEs: 'Pedidos', labelRu: 'Заказы', icon: ClipboardList },
  { slug: 'pos', labelEn: 'POS', labelAr: 'نقاط البيع', labelFr: 'POS', labelEs: 'POS', labelRu: 'POS', icon: MonitorSmartphone },
  { slug: 'purchases', labelEn: 'Purchases', labelAr: 'المشتريات', labelFr: 'Achats', labelEs: 'Compras', labelRu: 'Закупки', icon: ShoppingBag },
  { slug: 'recipes', labelEn: 'Recipes', labelAr: 'الوصفات', labelFr: 'Recettes', labelEs: 'Recetas', labelRu: 'Рецепты', icon: BookOpen },
  { slug: 'reports', labelEn: 'Reports', labelAr: 'التقارير', labelFr: 'Rapports', labelEs: 'Reportes', labelRu: 'Отчёты', icon: BarChart3 },
  { slug: 'reservations', labelEn: 'Reservations', labelAr: 'الحجوزات', labelFr: 'Réservations', labelEs: 'Reservas', labelRu: 'Бронирования', icon: CalendarCheck },
  { slug: 'reviews', labelEn: 'Reviews', labelAr: 'التقييمات', labelFr: 'Avis', labelEs: 'Reseñas', labelRu: 'Отзывы', icon: Star },
  { slug: 'settings', labelEn: 'Settings', labelAr: 'الإعدادات', labelFr: 'Paramètres', labelEs: 'Ajustes', labelRu: 'Настройки', icon: Settings },
  { slug: 'staff', labelEn: 'Staff', labelAr: 'الموظفون', labelFr: 'Personnel', labelEs: 'Personal', labelRu: 'Персонал', icon: UserCog },
  { slug: 'suppliers', labelEn: 'Suppliers', labelAr: 'الموردون', labelFr: 'Fournisseurs', labelEs: 'Proveedores', labelRu: 'Поставщики', icon: Truck },
  { slug: 'waste', labelEn: 'Waste', labelAr: 'الهدر', labelFr: 'Pertes', labelEs: 'Mermas', labelRu: 'Списания', icon: Trash2 },
];

/* ============================================================
   LANGUAGES & UI TEXTS
   ============================================================ */
type Language = 'en' | 'fr' | 'ru' | 'ar' | 'es';

const SUPPORTED_LANGS = new Set<Language>(['en', 'fr', 'ru', 'ar', 'es']);

function normalizeLanguage(raw: string | null | undefined): Language | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase().slice(0, 2) as Language;
  return SUPPORTED_LANGS.has(cleaned) ? cleaned : null;
}

const LANGS: { code: Language; label: string; short: string; flag: string }[] = [
  { code: 'en', label: 'English', short: 'EN', flag: '🇺🇸' },
  { code: 'fr', label: 'Français', short: 'FR', flag: '🇫🇷' },
  { code: 'ru', label: 'Русский', short: 'RU', flag: '🇷🇺' },
  { code: 'ar', label: 'العربية', short: 'AR', flag: '🇸🇦' },
  { code: 'es', label: 'Español', short: 'ES', flag: '🇪🇸' },
];

const UI_TEXT: Record<
  Language,
  {
    modules: string;
    restaurantDefault: string;
    profile: string;
    logout: string;
    loggingOut: string;
    menu: string;
    close: string;
    collapseSidebar: string;
    expandSidebar: string;
    toggleThemeLabel: string;
    profileModalTitle: string;
    profileModalDesc: string;
    fullName: string;
    email: string;
    phone: string;
    restaurantName: string;
    saveProfile: string;
    saving: string;
    savedOk: string;
    notProvided: string;
    nextPaymentLabel: string;
    warningTitle: string;
    warningBody: string;
    lockedTitle: string;
    lockedBody: string;
    remainingLabel: string;
    daysUnit: string;
    copyEmail: string;
    copiedEmail: string;
    teamContactTitle: string;
    teamDefaultName: string;
    teamEmailLabel: string;
    teamWhatsappLabel: string;
    paymentButton: string;
    downloadBackup: string;
    backupLockedTooltip: string;
    backupWarningText: string;
    backupReadyText: string;
    viewBackup: string;
    attendanceBackup: string;
    scheduleBackup: string;
    invoicesBackup: string;
    paymentBackup: string;
    doneAllBackup: string;
    makeSureBackupConfirm: string;
    confirmDelete: string;
    cancel: string;
    purging: string;
    backupDownloadedOk: string;
    purgeDoneOk: string;
    purgeError: string;
  }
> = {
  en: {
    modules: 'Modules',
    restaurantDefault: 'Restaurant',
    profile: 'Profile',
    logout: 'Logout',
    loggingOut: 'Logging out...',
    menu: 'Menu',
    close: 'Close',
    collapseSidebar: 'Collapse sidebar',
    expandSidebar: 'Expand sidebar',
    toggleThemeLabel: 'Toggle theme',
    profileModalTitle: 'Owner & Venue Profile',
    profileModalDesc: 'Manage your account and restaurant details.',
    fullName: 'Full name',
    email: 'Email address',
    phone: 'Mobile number',
    restaurantName: 'Restaurant name',
    saveProfile: 'Save changes',
    saving: 'Saving...',
    savedOk: 'Profile updated successfully.',
    notProvided: 'Not provided',
    nextPaymentLabel: 'Next payment:',
    warningTitle: 'Notice: Subscription unpaid!',
    warningBody:
      'You have {days} day(s) left before your platform and customer menu are locked.',
    lockedTitle: 'Notice: Subscription unpaid!',
    lockedBody:
      'Your subscription is unpaid and modules access is disabled. Contact AIOR Team or proceed to payment.',
    remainingLabel: 'Time remaining',
    daysUnit: 'day(s)',
    copyEmail: 'Copy email',
    copiedEmail: 'Copied',
    teamContactTitle: 'AIOR Team Contact',
    teamDefaultName: 'AIOR Team',
    teamEmailLabel: 'Email',
    teamWhatsappLabel: 'WhatsApp',
    paymentButton: 'Go to Payment',
    downloadBackup: 'Download Backup',
    backupLockedTooltip: 'Available only from the 1st to the 8th of each month.',
    backupWarningText:
      'You must download your backup to your device to avoid losing your files because we regenerate new files monthly and old files will be deleted.',
    backupReadyText: 'Here is your backup.',
    viewBackup: 'View Backup',
    attendanceBackup: 'Attendance Backup',
    scheduleBackup: 'Schedule Backup',
    invoicesBackup: 'Invoices Backup',
    paymentBackup: 'Payment Backup',
    doneAllBackup: 'Done All Backup',
    makeSureBackupConfirm:
      'Make sure that you have all the backup before you confirm all backup. This deletes previous months records only and never touches the current month.',
    confirmDelete: 'Confirm',
    cancel: 'Cancel',
    purging: 'Cleaning...',
    backupDownloadedOk: 'Backup exported.',
    purgeDoneOk: 'Previous records cleaned successfully.',
    purgeError: 'Failed to export/clean records.',
  },
  ar: {
    modules: 'الوحدات',
    restaurantDefault: 'المطعم',
    profile: 'الملف الشخصي',
    logout: 'تسجيل الخروج',
    loggingOut: 'جاري الخروج...',
    menu: 'القائمة',
    close: 'إغلاق',
    collapseSidebar: 'طي القائمة الجانبية',
    expandSidebar: 'توسيع القائمة الجانبية',
    toggleThemeLabel: 'تبديل المظهر',
    profileModalTitle: 'الملف الشخصي وبيانات المطعم',
    profileModalDesc: 'إدارة بيانات حسابك والمطعم.',
    fullName: 'الاسم الكامل',
    email: 'البريد الإلكتروني',
    phone: 'رقم الهاتف',
    restaurantName: 'اسم المطعم',
    saveProfile: 'حفظ التغييرات',
    saving: 'جاري الحفظ...',
    savedOk: 'تم تحديث الملف الشخصي بنجاح.',
    notProvided: 'غير محدد',
    nextPaymentLabel: 'Next payment:',
    warningTitle: 'تنبيه: الاشتراك غير مؤدى!',
    warningBody:
      'باقي لك {days} يوم قبل إغلاق حسابك وحجب المطعم عن الزبناء.',
    lockedTitle: 'تنبيه: الاشتراك غير مؤدى!',
    lockedBody:
      'تم إخفاء الوحدات ومنع الدخول إلى أي قسم باستثناء تسجيل الخروج. تواصل مع فريق AIOR أو انتقل لصفحة الدفع.',
    remainingLabel: 'الوقت المتبقي',
    daysUnit: 'يوم',
    copyEmail: 'نسخ البريد',
    copiedEmail: 'تم النسخ',
    teamContactTitle: 'التواصل مع فريق AIOR',
    teamDefaultName: 'فريق AIOR',
    teamEmailLabel: 'البريد الإلكتروني',
    teamWhatsappLabel: 'واتساب',
    paymentButton: 'الانتقال إلى الدفع',
    downloadBackup: 'Download Backup',
    backupLockedTooltip: 'متاح فقط من 1 إلى 8 من كل شهر.',
    backupWarningText:
      'You must download your backup to your device to avoid losing your files because we regenerate new files monthly and old files will be deleted.',
    backupReadyText: 'Here is your backup.',
    viewBackup: 'View Backup',
    attendanceBackup: 'Attendance Backup',
    scheduleBackup: 'Schedule Backup',
    invoicesBackup: 'Invoices Backup',
    paymentBackup: 'Payment Backup',
    doneAllBackup: 'Done All Backup',
    makeSureBackupConfirm:
      'Make sure that you have all the backup before you confirm all backup. سيتم حذف الأشهر السابقة فقط دون لمس الشهر الحالي.',
    confirmDelete: 'Confirm',
    cancel: 'إلغاء',
    purging: 'جاري المسح...',
    backupDownloadedOk: 'تم تحميل النسخة الاحتياطية.',
    purgeDoneOk: 'تم مسح السجلات القديمة بنجاح.',
    purgeError: 'تعذر إتمام العملية.',
  },
  fr: {
    modules: 'Modules',
    restaurantDefault: 'Restaurant',
    profile: 'Profil',
    logout: 'Déconnexion',
    loggingOut: 'Déconnexion...',
    menu: 'Menu',
    close: 'Fermer',
    collapseSidebar: 'Réduire le menu',
    expandSidebar: 'Étendre le menu',
    toggleThemeLabel: 'Changer le thème',
    profileModalTitle: 'Profil & Établissement',
    profileModalDesc: 'Gérez les informations de votre compte et restaurant.',
    fullName: 'Nom complet',
    email: 'Adresse email',
    phone: 'Téléphone',
    restaurantName: 'Nom du restaurant',
    saveProfile: 'Enregistrer',
    saving: 'Enregistrement...',
    savedOk: 'Profil mis à jour avec succès.',
    notProvided: 'Non renseigné',
    nextPaymentLabel: 'Next payment:',
    warningTitle: 'Avis : abonnement impayé !',
    warningBody:
      'Il vous reste {days} jour(s) avant le verrouillage de la plateforme et du menu client.',
    lockedTitle: 'Avis : abonnement impayé !',
    lockedBody:
      'Les modules sont masqués et tout accès est bloqué sauf la déconnexion. Contactez l’équipe AIOR ou réglez le paiement.',
    remainingLabel: 'Temps restant',
    daysUnit: 'jour(s)',
    copyEmail: 'Copier',
    copiedEmail: 'Copié',
    teamContactTitle: 'Contact équipe AIOR',
    teamDefaultName: 'Équipe AIOR',
    teamEmailLabel: 'Email',
    teamWhatsappLabel: 'WhatsApp',
    paymentButton: 'Aller au paiement',
    downloadBackup: 'Download Backup',
    backupLockedTooltip: 'Disponible uniquement du 1er au 8 de chaque mois.',
    backupWarningText:
      'You must download your backup to your device to avoid losing your files because we regenerate new files monthly and old files will be deleted.',
    backupReadyText: 'Here is your backup.',
    viewBackup: 'View Backup',
    attendanceBackup: 'Attendance Backup',
    scheduleBackup: 'Schedule Backup',
    invoicesBackup: 'Invoices Backup',
    paymentBackup: 'Payment Backup',
    doneAllBackup: 'Done All Backup',
    makeSureBackupConfirm:
      'Make sure that you have all the backup before you confirm all backup. Le mois en cours ne sera jamais supprimé.',
    confirmDelete: 'Confirm',
    cancel: 'Annuler',
    purging: 'Nettoyage...',
    backupDownloadedOk: 'Sauvegarde téléchargée.',
    purgeDoneOk: 'Anciennes données supprimées.',
    purgeError: 'Échec de l’opération.',
  },
  es: {
    modules: 'Módulos',
    restaurantDefault: 'Restaurante',
    profile: 'Perfil',
    logout: 'Cerrar sesión',
    loggingOut: 'Cerrando sesión...',
    menu: 'Menú',
    close: 'Cerrar',
    collapseSidebar: 'Contraer barra',
    expandSidebar: 'Expandir barra',
    toggleThemeLabel: 'Cambiar tema',
    profileModalTitle: 'Perfil y Local',
    profileModalDesc: 'Administra los datos de tu cuenta y restaurante.',
    fullName: 'Nombre completo',
    email: 'Correo electrónico',
    phone: 'Teléfono',
    restaurantName: 'Nombre del restaurante',
    saveProfile: 'Guardar cambios',
    saving: 'Guardando...',
    savedOk: 'Perfil actualizado correctamente.',
    notProvided: 'No especificado',
    nextPaymentLabel: 'Next payment:',
    warningTitle: 'Aviso: ¡suscripción pendiente!',
    warningBody:
      'Te quedan {days} día(s) antes de bloquear la plataforma y el menú para clientes.',
    lockedTitle: 'Aviso: ¡suscripción pendiente!',
    lockedBody:
      'Los módulos están ocultos y el acceso está bloqueado salvo cerrar sesión. Contacta al equipo AIOR o ve a pago.',
    remainingLabel: 'Tiempo restante',
    daysUnit: 'día(s)',
    copyEmail: 'Copiar',
    copiedEmail: 'Copiado',
    teamContactTitle: 'Contacto equipo AIOR',
    teamDefaultName: 'Equipo AIOR',
    teamEmailLabel: 'Correo',
    teamWhatsappLabel: 'WhatsApp',
    paymentButton: 'Ir a pago',
    downloadBackup: 'Download Backup',
    backupLockedTooltip: 'Disponible solo del día 1 al 8 de cada mes.',
    backupWarningText:
      'You must download your backup to your device to avoid losing your files because we regenerate new files monthly and old files will be deleted.',
    backupReadyText: 'Here is your backup.',
    viewBackup: 'View Backup',
    attendanceBackup: 'Attendance Backup',
    scheduleBackup: 'Schedule Backup',
    invoicesBackup: 'Invoices Backup',
    paymentBackup: 'Payment Backup',
    doneAllBackup: 'Done All Backup',
    makeSureBackupConfirm:
      'Make sure that you have all the backup before you confirm all backup. Nunca se borra el mes actual.',
    confirmDelete: 'Confirm',
    cancel: 'Cancelar',
    purging: 'Limpiando...',
    backupDownloadedOk: 'Respaldo descargado.',
    purgeDoneOk: 'Registros antiguos limpiados.',
    purgeError: 'Error en la operación.',
  },
  ru: {
    modules: 'Модули',
    restaurantDefault: 'Ресторан',
    profile: 'Профиль',
    logout: 'Выйти',
    loggingOut: 'Выход...',
    menu: 'Меню',
    close: 'Закрыть',
    collapseSidebar: 'Свернуть панель',
    expandSidebar: 'Развернуть панель',
    toggleThemeLabel: 'Сменить тему',
    profileModalTitle: 'Профиль и заведение',
    profileModalDesc: 'Управление данными аккаунта и ресторана.',
    fullName: 'Полное имя',
    email: 'Эл. почта',
    phone: 'Телефон',
    restaurantName: 'Название ресторана',
    saveProfile: 'Сохранить',
    saving: 'Сохранение...',
    savedOk: 'Профиль успешно обновлён.',
    notProvided: 'Не указано',
    nextPaymentLabel: 'Next payment:',
    warningTitle: 'Внимание: подписка не оплачена!',
    warningBody:
      'Осталось {days} дн. до блокировки платформы и меню для клиентов.',
    lockedTitle: 'Внимание: подписка не оплачена!',
    lockedBody:
      'Модули скрыты, доступ заблокирован (кроме выхода). Свяжитесь с командой AIOR или перейдите к оплате.',
    remainingLabel: 'Осталось времени',
    daysUnit: 'дн.',
    copyEmail: 'Копировать',
    copiedEmail: 'Скопировано',
    teamContactTitle: 'Контакт команды AIOR',
    teamDefaultName: 'Команда AIOR',
    teamEmailLabel: 'Email',
    teamWhatsappLabel: 'WhatsApp',
    paymentButton: 'Перейти к оплате',
    downloadBackup: 'Download Backup',
    backupLockedTooltip: 'Доступно только с 1 по 8 число каждого месяца.',
    backupWarningText:
      'You must download your backup to your device to avoid losing your files because we regenerate new files monthly and old files will be deleted.',
    backupReadyText: 'Here is your backup.',
    viewBackup: 'View Backup',
    attendanceBackup: 'Attendance Backup',
    scheduleBackup: 'Schedule Backup',
    invoicesBackup: 'Invoices Backup',
    paymentBackup: 'Payment Backup',
    doneAllBackup: 'Done All Backup',
    makeSureBackupConfirm:
      'Make sure that you have all the backup before you confirm all backup. Текущий месяц никогда не удаляется.',
    confirmDelete: 'Confirm',
    cancel: 'Отмена',
    purging: 'Очистка...',
    backupDownloadedOk: 'Бэкап скачан.',
    purgeDoneOk: 'Старые записи удалены.',
    purgeError: 'Ошибка операции.',
  },
};

function getModuleLabel(item: AdminModuleItem, lang: Language): string {
  switch (lang) {
    case 'ar':
      return item.labelAr;
    case 'fr':
      return item.labelFr;
    case 'es':
      return item.labelEs;
    case 'ru':
      return item.labelRu;
    default:
      return item.labelEn;
  }
}

/* ============================================================
   THEME & LANGUAGE HOOKS
   ============================================================ */
function useTheme() {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    try {
      const saved =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      setTheme(saved);
      document.documentElement.classList.toggle('dark', saved === 'dark');
    } catch {
      document.documentElement.classList.add('dark');
    }
  }, []);

  const toggle = useCallback(() => {
    setTheme((t) => {
      const next = t === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem('theme', next);
      } catch {
        // ignore storage restrictions
      }
      document.documentElement.classList.toggle('dark', next === 'dark');
      return next;
    });
  }, []);

  return { theme, toggle };
}

function LangSwitcher({
  lang,
  setLang,
  disabled = false,
}: {
  lang: Language;
  setLang: (l: Language) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  return (
    <div className="relative shrink-0" ref={ref}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="flex items-center gap-1 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--fg))] text-[11px] sm:text-xs font-bold rounded-xl px-2 sm:px-2.5 py-2 hover:border-[rgb(var(--line)/0.3)] transition cursor-pointer disabled:opacity-40 disabled:pointer-events-none"
      >
        <Globe className="w-3.5 h-3.5 opacity-65 shrink-0" aria-hidden />
        <span>{LANGS.find((l) => l.code === lang)?.short}</span>
        <ChevronDown
          className={`w-3 h-3 opacity-65 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          aria-hidden
        />
      </button>

      {open && !disabled && (
        <div
          role="menu"
          className="absolute end-0 mt-2 w-44 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-2xl p-1.5 shadow-2xl z-50"
        >
          {LANGS.map((l) => (
            <button
              key={l.code}
              type="button"
              role="menuitem"
              onClick={() => {
                setLang(l.code);
                setOpen(false);
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                lang === l.code
                  ? 'bg-indigo-500/15 text-indigo-500'
                  : 'text-[rgb(var(--muted))] hover:bg-[rgb(var(--panel-2))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <span className="text-sm shrink-0" aria-hidden>
                {l.flag}
              </span>
              <span className="truncate">{l.label}</span>
              {lang === l.code && (
                <Check className="w-3.5 h-3.5 ms-auto shrink-0" aria-hidden />
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================================================
   EXECUTIVE HR EXCEL WORKBOOK BUILDERS (EXCELJS)
   ============================================================ */
async function buildAttendanceWorkbook(params: {
  restaurantName: string;
  logoUrl: string | null;
  workingHours: WorkingHoursMap | null;
  backupWindow: BackupWindow;
  staffList: StaffMemberRow[];
  attendanceRows: AttendanceRow[];
  scheduleRows: ScheduleRow[];
  rtl: boolean;
}): Promise<ExcelJS.Workbook> {
  const {
    restaurantName,
    logoUrl,
    workingHours,
    backupWindow,
    staffList,
    attendanceRows,
    scheduleRows,
    rtl,
  } = params;

  const wb = new ExcelJS.Workbook();
  wb.creator = 'AIOR Operation System';
  wb.created = new Date();

  const logoAsset = await fetchLogoBuffer(logoUrl);
  const periodLabel = `${backupWindow.prevMonthStart} to ${backupWindow.prevMonthEnd}`;

  const staffMap = new Map<string, StaffMemberRow>();
  for (const s of staffList) staffMap.set(s.id, s);

  const schedMap = new Map<string, ScheduleRow>();
  for (const sc of scheduleRows) {
    schedMap.set(`${sc.staff_id}_${sc.work_date}`, sc);
  }

  // Sheet 1: HR Summary per Staff
  const summarySheet = wb.addWorksheet('HR Summary');
  applyHeaderBanner(summarySheet, wb, {
    title: 'STAFF ATTENDANCE & OVERTIME REPORT',
    subtitle: 'Executive Summary — Present, Late, Absent, Leave & Overtime (Shift End → Check-Out)',
    restaurantName,
    periodLabel,
    colCount: 11,
    rtl,
    logoAsset,
  });

  const sumHeaders = [
    'Staff Name',
    'Role',
    'Phone',
    'Present Days',
    'Late Days',
    'Absent Days',
    'Off / Leave Days',
    'Overtime Days',
    'Total Late (H:M)',
    'Total Overtime (H:M)',
    'Punctuality %',
  ];

  const sumHeaderRow = summarySheet.getRow(5);
  sumHeaderRow.values = sumHeaders;
  sumHeaderRow.height = 26;
  sumHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  const perStaff = new Map<
    string,
    {
      present: number;
      late: number;
      absent: number;
      off: number;
      overtimeDays: number;
      lateMins: number;
      otMins: number;
    }
  >();

  for (const s of staffList) {
    perStaff.set(s.id, {
      present: 0,
      late: 0,
      absent: 0,
      off: 0,
      overtimeDays: 0,
      lateMins: 0,
      otMins: 0,
    });
  }

  for (const row of attendanceRows) {
    if (!perStaff.has(row.staff_id)) {
      perStaff.set(row.staff_id, {
        present: 0,
        late: 0,
        absent: 0,
        off: 0,
        overtimeDays: 0,
        lateMins: 0,
        otMins: 0,
      });
    }
    const bucket = perStaff.get(row.staff_id)!;
    const sched = schedMap.get(`${row.staff_id}_${row.work_date}`);
    const lateM = computeLateMinutes(row, sched, workingHours);
    const otM = computeOvertimeMinutes(row, sched, workingHours);

    bucket.lateMins += lateM;
    bucket.otMins += otM;

    if (row.status === 'present') bucket.present += 1;
    else if (row.status === 'late') bucket.late += 1;
    else if (row.status === 'absent') bucket.absent += 1;
    else if (row.status === 'off') bucket.off += 1;
    else if (row.status === 'overtime') bucket.overtimeDays += 1;

    if (otM > 0 && row.status !== 'overtime') {
      bucket.overtimeDays += 1;
    }
  }

  let rowIdx = 6;
  const staffIdsOrdered = Array.from(
    new Set([...staffList.map((s) => s.id), ...perStaff.keys()])
  );

  for (const sid of staffIdsOrdered) {
    const info = staffMap.get(sid);
    const stats = perStaff.get(sid)!;
    const workDays = stats.present + stats.late + stats.absent + stats.overtimeDays;
    const punctuality =
      workDays > 0
        ? `${(((stats.present + stats.overtimeDays) / workDays) * 100).toFixed(1)}%`
        : 'N/A';

    const r = summarySheet.getRow(rowIdx);
    r.values = [
      info?.full_name || sid,
      info?.role || '-',
      info?.phone || '-',
      stats.present,
      stats.late,
      stats.absent,
      stats.off,
      stats.overtimeDays,
      formatMinutesHm(stats.lateMins),
      formatMinutesHm(stats.otMins),
      punctuality,
    ];
    r.height = 22;

    const zebra = rowIdx % 2 === 0 ? 'FFF8FAFC' : 'FFFFFFFF';
    r.eachCell((cell, colNumber) => {
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: colNumber === 1,
        color: { argb: 'FF0F172A' },
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: zebra } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 1 ? (rtl ? 'right' : 'left') : 'center',
      };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
      if (colNumber === 6 && stats.absent > 0) {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFB91C1C' } };
      }
      if (colNumber === 10 && stats.otMins > 0) {
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF047857' } };
      }
    });
    rowIdx += 1;
  }

  summarySheet.columns = [
    { width: 26 },
    { width: 13 },
    { width: 18 },
    { width: 14 },
    { width: 12 },
    { width: 14 },
    { width: 15 },
    { width: 15 },
    { width: 18 },
    { width: 20 },
    { width: 15 },
  ];

  // Sheet 2: Full Daily Attendance Details
  const detailSheet = wb.addWorksheet('Attendance Details');
  applyHeaderBanner(detailSheet, wb, {
    title: 'DETAILED ATTENDANCE & OVERTIME LOG',
    subtitle: 'Status (present / late / absent / off / overtime), Shift Window & Overtime (Shift End → Check-Out)',
    restaurantName,
    periodLabel,
    colCount: 11,
    rtl,
    logoAsset,
  });

  const detHeaders = [
    'Date',
    'Day',
    'Staff Name',
    'Role',
    'Status',
    'Shift Start',
    'Shift End',
    'Check-In',
    'Check-Out',
    'Overtime (H:M)',
    'Notes',
  ];
  const detHeaderRow = detailSheet.getRow(5);
  detHeaderRow.values = detHeaders;
  detHeaderRow.height = 25;
  detHeaderRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1E293B' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  const sortedAtt = [...attendanceRows].sort((a, b) =>
    a.work_date.localeCompare(b.work_date)
  );

  let detIdx = 6;
  for (const row of sortedAtt) {
    const staff = staffMap.get(row.staff_id);
    const sched = schedMap.get(`${row.staff_id}_${row.work_date}`);
    const { startTime, endTime, dayName } = resolveShiftWindow(
      row,
      sched,
      workingHours
    );
    const otMins = computeOvertimeMinutes(row, sched, workingHours);
    const lateMins = computeLateMinutes(row, sched, workingHours);

    const noteParts: string[] = [];
    if (lateMins > 0) noteParts.push(`Late ${formatMinutesHm(lateMins)}`);
    if (row.notes) noteParts.push(row.notes);
    if (sched?.owner_note) noteParts.push(sched.owner_note);

    const r = detailSheet.getRow(detIdx);
    r.values = [
      row.work_date,
      dayName,
      staff?.full_name || row.staff_id,
      staff?.role || '-',
      row.status,
      startTime || '-',
      endTime || '-',
      row.check_in || '-',
      row.check_out || '-',
      formatMinutesHm(otMins),
      noteParts.join(' | ') || '-',
    ];
    r.height = 20;

    let badgeArgb: string | null = null;
    if (row.status === 'present') badgeArgb = 'FFDCFCE7';
    else if (row.status === 'late') badgeArgb = 'FFFEF3C7';
    else if (row.status === 'absent') badgeArgb = 'FFFEE2E2';
    else if (row.status === 'overtime') badgeArgb = 'FFD1FAE5';
    else if (row.status === 'off') badgeArgb = 'FFE0E7FF';

    r.eachCell((cell, colNumber) => {
      cell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF0F172A' } };
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          colNumber === 3 || colNumber === 11
            ? rtl
              ? 'right'
              : 'left'
            : 'center',
      };
      if (colNumber === 5 && badgeArgb) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: badgeArgb } };
        cell.font = { name: 'Calibri', size: 9.5, bold: true, color: { argb: 'FF0F172A' } };
      }
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
    detIdx += 1;
  }

  detailSheet.columns = [
    { width: 14 },
    { width: 13 },
    { width: 25 },
    { width: 12 },
    { width: 13 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 12 },
    { width: 16 },
    { width: 34 },
  ];

  return wb;
}

async function buildScheduleWorkbook(params: {
  restaurantName: string;
  logoUrl: string | null;
  backupWindow: BackupWindow;
  staffList: StaffMemberRow[];
  scheduleRows: ScheduleRow[];
  rtl: boolean;
}): Promise<ExcelJS.Workbook> {
  const { restaurantName, logoUrl, backupWindow, staffList, scheduleRows, rtl } =
    params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AIOR Operation System';

  const logoAsset = await fetchLogoBuffer(logoUrl);
  const periodLabel = `${backupWindow.prevMonthStart} to ${backupWindow.prevMonthEnd}`;
  const staffMap = new Map<string, StaffMemberRow>();
  for (const s of staffList) staffMap.set(s.id, s);

  const sheet = wb.addWorksheet('Schedule');
  applyHeaderBanner(sheet, wb, {
    title: 'STAFF SCHEDULE ARCHIVE',
    subtitle: 'Employee Name, Shift Start, Shift End & Leave Notes',
    restaurantName,
    periodLabel,
    colCount: 8,
    rtl,
    logoAsset,
  });

  const headers = [
    'Staff Name',
    'Role',
    'Date',
    'Day',
    'Shift Start',
    'Shift End',
    'Type',
    'Note',
  ];
  const hRow = sheet.getRow(5);
  hRow.values = headers;
  hRow.height = 25;
  hRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  const sorted = [...scheduleRows].sort((a, b) =>
    a.work_date.localeCompare(b.work_date)
  );
  let idx = 6;
  for (const sc of sorted) {
    const staff = staffMap.get(sc.staff_id);
    const r = sheet.getRow(idx);
    r.values = [
      staff?.full_name || sc.staff_id,
      staff?.role || '-',
      sc.work_date,
      sc.day_of_week,
      sc.start_time ? sc.start_time.slice(0, 5) : '-',
      sc.end_time ? sc.end_time.slice(0, 5) : '-',
      sc.is_day_off_or_leave ? sc.day_note_type : 'shift',
      sc.owner_note || '-',
    ];
    r.height = 20;
    r.eachCell((cell, colNumber) => {
      cell.font = {
        name: 'Calibri',
        size: 9.5,
        bold: colNumber === 1,
        color: { argb: 'FF0F172A' },
      };
      cell.alignment = {
        vertical: 'middle',
        horizontal:
          colNumber === 1 || colNumber === 8
            ? rtl
              ? 'right'
              : 'left'
            : 'center',
      };
      cell.border = {
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
    idx += 1;
  }

  sheet.columns = [
    { width: 26 },
    { width: 13 },
    { width: 14 },
    { width: 14 },
    { width: 13 },
    { width: 13 },
    { width: 16 },
    { width: 32 },
  ];

  return wb;
}

async function buildGenericFinanceWorkbook(params: {
  dataset: 'invoices' | 'payments';
  sourceTable: string;
  tableExists: boolean;
  rows: Record<string, unknown>[];
  restaurantName: string;
  logoUrl: string | null;
  backupWindow: BackupWindow;
  rtl: boolean;
}): Promise<ExcelJS.Workbook> {
  const {
    dataset,
    sourceTable,
    tableExists,
    rows,
    restaurantName,
    logoUrl,
    backupWindow,
    rtl,
  } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'AIOR Operation System';

  const logoAsset = await fetchLogoBuffer(logoUrl);
  const periodLabel = `${backupWindow.prevMonthStart} to ${backupWindow.prevMonthEnd}`;
  const sheet = wb.addWorksheet(
    dataset === 'invoices' ? 'Invoices Backup' : 'Payments Backup'
  );

  applyHeaderBanner(sheet, wb, {
    title:
      dataset === 'invoices'
        ? 'MONTHLY INVOICES ARCHIVE'
        : 'MONTHLY PAYMENTS ARCHIVE',
    subtitle: tableExists
      ? `Source: ${sourceTable} — Records: ${rows.length}`
      : `Source (${sourceTable}) ready for schema binding`,
    restaurantName,
    periodLabel,
    colCount: 6,
    rtl,
    logoAsset,
  });

  if (!rows.length) {
    sheet.mergeCells('A5:F5');
    const c = sheet.getCell('A5');
    c.value = tableExists
      ? 'No records found for the previous month period.'
      : 'Waiting for table schema in Supabase.';
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.getRow(5).height = 28;
    sheet.columns = Array.from({ length: 6 }, () => ({ width: 22 }));
    return wb;
  }

  const keys = Array.from(
    new Set(rows.flatMap((r) => Object.keys(r)))
  ).slice(0, 12);

  const hRow = sheet.getRow(5);
  hRow.values = keys;
  hRow.height = 24;
  hRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F172A' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  let idx = 6;
  for (const row of rows) {
    const r = sheet.getRow(idx);
    r.values = keys.map((k) => {
      const val = row[k];
      if (val === null || val === undefined) return '-';
      if (typeof val === 'object') return JSON.stringify(val);
      return String(val);
    });
    r.height = 20;
    idx += 1;
  }

  sheet.columns = keys.map(() => ({ width: 22 }));
  return wb;
}

/* ============================================================
   MONTHLY BACKUP & CLEANUP MODAL
   ============================================================ */
interface BackupModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  rtl: boolean;
  restaurantId: string;
  restaurantName: string;
  restaurantLogo: string | null;
  workingHours: WorkingHoursMap | null;
  backupWindow: BackupWindow;
}

function BackupModal({
  open,
  onClose,
  lang,
  rtl,
  restaurantId,
  restaurantName,
  restaurantLogo,
  workingHours,
  backupWindow,
}: BackupModalProps) {
  const txt = UI_TEXT[lang];
  const [step, setStep] = useState<'warning' | 'exports' | 'confirm'>('warning');
  const [busyDataset, setBusyDataset] = useState<BackupDatasetKey | null>(null);
  const [downloadedSet, setDownloadedSet] = useState<
    Record<BackupDatasetKey, boolean>
  >({
    attendance: false,
    schedule: false,
    invoices: false,
    payments: false,
  });
  const [purging, setPurging] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setStep('warning');
      setStatusMsg(null);
    }
  }, [open]);

  if (!open) return null;

  const handleDownloadDataset = async (key: BackupDatasetKey) => {
    setStatusMsg(null);
    const supabase = getSupabaseClient();
    if (!supabase || !restaurantId) return;

    setBusyDataset(key);
    try {
      const { prevMonthStart, prevMonthEnd, prevMonthLabel } = backupWindow;

      const staffRes = await supabase
        .from('restaurant_staff')
        .select('id, full_name, role, phone, is_active')
        .eq('restaurant_id', restaurantId);
      if (staffRes.error && !isMissingTableError(staffRes.error)) {
        throw staffRes.error;
      }
      const staffList = (staffRes.data ?? []) as StaffMemberRow[];

      if (key === 'attendance') {
        const [attRes, schedRes] = await Promise.all([
          supabase
            .from('staff_attendance')
            .select('*')
            .eq('restaurant_id', restaurantId)
            .gte('work_date', prevMonthStart)
            .lte('work_date', prevMonthEnd)
            .order('work_date', { ascending: true }),
          supabase
            .from('staff_monthly_schedules')
            .select('*')
            .eq('restaurant_id', restaurantId)
            .gte('work_date', prevMonthStart)
            .lte('work_date', prevMonthEnd),
        ]);
        if (attRes.error) throw attRes.error;
        if (schedRes.error && !isMissingTableError(schedRes.error)) {
          throw schedRes.error;
        }

        const wb = await buildAttendanceWorkbook({
          restaurantName,
          logoUrl: restaurantLogo,
          workingHours,
          backupWindow,
          staffList,
          attendanceRows: (attRes.data ?? []) as AttendanceRow[],
          scheduleRows: (schedRes.data ?? []) as ScheduleRow[],
          rtl,
        });
        await triggerWorkbookDownload(
          wb,
          `attendance-backup-${prevMonthLabel}-${restaurantId}.xlsx`
        );
      } else if (key === 'schedule') {
        const schedRes = await supabase
          .from('staff_monthly_schedules')
          .select('*')
          .eq('restaurant_id', restaurantId)
          .gte('work_date', prevMonthStart)
          .lte('work_date', prevMonthEnd)
          .order('work_date', { ascending: true });
        if (schedRes.error) throw schedRes.error;

        const wb = await buildScheduleWorkbook({
          restaurantName,
          logoUrl: restaurantLogo,
          backupWindow,
          staffList,
          scheduleRows: (schedRes.data ?? []) as ScheduleRow[],
          rtl,
        });
        await triggerWorkbookDownload(
          wb,
          `schedule-backup-${prevMonthLabel}-${restaurantId}.xlsx`
        );
      } else {
        const candidates =
          key === 'invoices'
            ? ['invoices', 'restaurant_invoices']
            : ['payments', 'restaurant_payments'];

        let rows: Record<string, unknown>[] = [];
        let sourceTable = candidates[0];
        let tableExists = false;

        for (const table of candidates) {
          const res = await supabase
            .from(table)
            .select('*')
            .eq('restaurant_id', restaurantId);
          if (!res.error) {
            sourceTable = table;
            tableExists = true;
            rows = ((res.data ?? []) as Record<string, unknown>[]).filter(
              (r) => {
                const rawDate = String(
                  r.issue_date ?? r.paid_at ?? r.created_at ?? ''
                ).slice(0, 10);
                if (!rawDate) return true;
                return rawDate >= prevMonthStart && rawDate <= prevMonthEnd;
              }
            );
            break;
          }
          if (!isMissingTableError(res.error)) throw res.error;
        }

        const wb = await buildGenericFinanceWorkbook({
          dataset: key,
          sourceTable,
          tableExists,
          rows,
          restaurantName,
          logoUrl: restaurantLogo,
          backupWindow,
          rtl,
        });
        await triggerWorkbookDownload(
          wb,
          `${key}-backup-${prevMonthLabel}-${restaurantId}.xlsx`
        );
      }

      setDownloadedSet((prev) => ({ ...prev, [key]: true }));
      setStatusMsg({ type: 'ok', text: `${txt.backupDownloadedOk} (${key})` });
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: (err as { message?: string })?.message || txt.purgeError,
      });
    } finally {
      setBusyDataset(null);
    }
  };

  const handleConfirmPurgeOldMonths = async () => {
    setStatusMsg(null);
    const supabase = getSupabaseClient();
    if (!supabase || !restaurantId) return;

    setPurging(true);
    try {
      const cutoff = backupWindow.currentMonthStart;

      const attDel = await supabase
        .from('staff_attendance')
        .delete()
        .eq('restaurant_id', restaurantId)
        .lt('work_date', cutoff);
      if (attDel.error) throw attDel.error;

      const schedDel = await supabase
        .from('staff_monthly_schedules')
        .delete()
        .eq('restaurant_id', restaurantId)
        .lt('work_date', cutoff);
      if (schedDel.error) throw schedDel.error;

      for (const table of ['invoices', 'restaurant_invoices']) {
        const res = await supabase
          .from(table)
          .delete()
          .eq('restaurant_id', restaurantId)
          .lt('created_at', `${cutoff}T00:00:00.000Z`);
        if (res.error && !isMissingTableError(res.error)) throw res.error;
      }

      for (const table of ['payments', 'restaurant_payments']) {
        const res = await supabase
          .from(table)
          .delete()
          .eq('restaurant_id', restaurantId)
          .lt('created_at', `${cutoff}T00:00:00.000Z`);
        if (res.error && !isMissingTableError(res.error)) throw res.error;
      }

      setStatusMsg({ type: 'ok', text: txt.purgeDoneOk });
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: (err as { message?: string })?.message || txt.purgeError,
      });
    } finally {
      setPurging(false);
    }
  };

  const backupButtons: { key: BackupDatasetKey; label: string }[] = [
    { key: 'attendance', label: txt.attendanceBackup },
    { key: 'schedule', label: txt.scheduleBackup },
    { key: 'invoices', label: txt.invoicesBackup },
    { key: 'payments', label: txt.paymentBackup },
  ];

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-lg w-full p-5 sm:p-6 relative shadow-2xl space-y-4"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={txt.close}
          className="absolute top-4 end-4 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] bg-[rgb(var(--panel-2))] w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden />
        </button>

        {step === 'warning' ? (
          <div className="rounded-2xl p-4 sm:p-5 border bg-amber-500/15 border-amber-400/50 text-amber-200 text-xs sm:text-sm font-bold leading-relaxed flex items-start gap-3 pe-8">
            <AlertTriangle
              className="w-5 h-5 text-amber-400 shrink-0 mt-0.5"
              aria-hidden
            />
            <span>{txt.backupWarningText}</span>
          </div>
        ) : (
          <div className="rounded-2xl p-4 border bg-indigo-500/12 border-indigo-400/35 text-indigo-200 text-xs sm:text-sm font-bold pe-8 flex items-center gap-2.5">
            <FileSpreadsheet
              className="w-4 h-4 text-indigo-400 shrink-0"
              aria-hidden
            />
            <span>{txt.backupReadyText}</span>
          </div>
        )}

        {step === 'warning' && (
          <button
            type="button"
            onClick={() => setStep('exports')}
            className="w-full py-3 px-4 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black text-sm transition cursor-pointer flex items-center justify-center gap-2"
          >
            <FileSpreadsheet className="w-4 h-4" aria-hidden />
            <span>{txt.viewBackup}</span>
          </button>
        )}

        {(step === 'exports' || step === 'confirm') && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {backupButtons.map((btn) => {
                const isBusy = busyDataset === btn.key;
                const isDone = downloadedSet[btn.key];
                return (
                  <button
                    key={btn.key}
                    type="button"
                    disabled={isBusy || purging}
                    onClick={() => handleDownloadDataset(btn.key)}
                    className={`flex items-center justify-between gap-2 px-3.5 py-3 rounded-2xl border text-xs font-black transition cursor-pointer disabled:opacity-50 ${
                      isDone
                        ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-300'
                        : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.12)] hover:border-indigo-500/45 text-[rgb(var(--fg))]'
                    }`}
                  >
                    <span className="truncate">{btn.label}</span>
                    {isBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                    ) : isDone ? (
                      <CheckCircle2
                        className="w-4 h-4 text-emerald-400 shrink-0"
                        aria-hidden
                      />
                    ) : (
                      <Download
                        className="w-4 h-4 text-indigo-400 shrink-0"
                        aria-hidden
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {step === 'exports' ? (
              <button
                type="button"
                disabled={purging || busyDataset !== null}
                onClick={() => setStep('confirm')}
                className="w-full py-3 px-4 rounded-2xl bg-rose-600/15 hover:bg-rose-600/25 border border-rose-500/35 text-rose-300 font-black text-sm transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <Trash2 className="w-4 h-4" aria-hidden />
                <span>{txt.doneAllBackup}</span>
              </button>
            ) : (
              <div className="rounded-2xl bg-rose-500/12 border border-rose-500/35 p-4 space-y-3">
                <div className="flex items-start gap-2.5 text-xs font-bold text-rose-200">
                  <ShieldAlert
                    className="w-4 h-4 text-rose-400 shrink-0 mt-0.5"
                    aria-hidden
                  />
                  <span>{txt.makeSureBackupConfirm}</span>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    disabled={purging}
                    onClick={() => setStep('exports')}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold cursor-pointer"
                  >
                    {txt.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={purging}
                    onClick={handleConfirmPurgeOldMonths}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {purging && (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                    )}
                    <span>{purging ? txt.purging : txt.confirmDelete}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {statusMsg && (
          <div
            role="status"
            className={`text-xs font-bold rounded-xl px-3.5 py-2.5 border ${
              statusMsg.type === 'ok'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-400'
            }`}
          >
            {statusMsg.text}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================================================
   PROFILE MODAL
   ============================================================ */
interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  lang: Language;
  restaurantId: string;
  restaurantName: string;
  setRestaurantName: (v: string) => void;
  userId: string | null;
  fullName: string;
  setFullName: (v: string) => void;
  email: string;
  phone: string;
  setPhone: (v: string) => void;
}

function ProfileModal({
  open,
  onClose,
  lang,
  restaurantId,
  restaurantName,
  setRestaurantName,
  userId,
  fullName,
  setFullName,
  email,
  phone,
  setPhone,
}: ProfileModalProps) {
  const txt = UI_TEXT[lang];
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  useEffect(() => {
    setSavedBanner(false);
  }, [open]);

  if (!open) return null;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSavedBanner(false);
    const supabase = getSupabaseClient();
    setSaving(true);
    try {
      if (supabase && userId) {
        await supabase
          .from('profiles')
          .update({
            full_name: fullName.trim(),
            mobile_number: phone.trim(),
            preferred_language: lang,
          })
          .eq('id', userId);

        if (restaurantId) {
          await supabase
            .from('restaurants')
            .update({
              name: restaurantName.trim() || txt.restaurantDefault,
              preferred_language: lang,
            })
            .eq('id', restaurantId);
        }
      }
      setSavedBanner(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={txt.profileModalTitle}
        onClick={(e) => e.stopPropagation()}
        className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full p-5 sm:p-6 relative shadow-2xl max-h-[85dvh] overflow-y-auto"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label={txt.close}
          className="absolute top-4 end-4 text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] bg-[rgb(var(--panel-2))] w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden />
        </button>

        <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center mb-4 shadow-lg shadow-indigo-600/30">
          <User className="w-5 h-5 text-white" aria-hidden />
        </div>

        <h3 className="text-base sm:text-lg font-black text-[rgb(var(--fg))] pe-8">
          {txt.profileModalTitle}
        </h3>
        <p className="text-xs text-[rgb(var(--muted))] mt-1 mb-5">
          {txt.profileModalDesc}
        </p>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {txt.restaurantName}
            </label>
            <div className="relative">
              <Building2
                className="w-4 h-4 opacity-55 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden
              />
              <input
                type="text"
                value={restaurantName}
                onChange={(e) => setRestaurantName(e.target.value)}
                className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl py-2.5 ps-10 pe-3.5 text-sm text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {txt.fullName}
            </label>
            <div className="relative">
              <User
                className="w-4 h-4 opacity-55 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden
              />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl py-2.5 ps-10 pe-3.5 text-sm text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {txt.email}
            </label>
            <div className="relative">
              <Mail
                className="w-4 h-4 opacity-55 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden
              />
              <input
                type="email"
                readOnly
                value={email || txt.notProvided}
                className="w-full bg-[rgb(var(--panel-2))/0.6] border border-[rgb(var(--line)/0.08)] rounded-xl py-2.5 ps-10 pe-3.5 text-sm text-[rgb(var(--muted))] cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
              {txt.phone}
            </label>
            <div className="relative">
              <Phone
                className="w-4 h-4 opacity-55 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 555 000 0000"
                className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl py-2.5 ps-10 pe-3.5 text-sm text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60"
              />
            </div>
          </div>

          {savedBanner && (
            <div className="text-xs font-bold text-emerald-500 bg-emerald-500/10 border border-emerald-500/25 rounded-xl px-3.5 py-2.5">
              {txt.savedOk}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3 rounded-xl text-sm transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden />}
            <span>{saving ? txt.saving : txt.saveProfile}</span>
          </button>
        </form>
      </div>
    </div>
  );
}

/* ============================================================
   MAIN ADMIN PAGE: app/admin/[id]/page.tsx
   ============================================================ */
export default function AdminRestaurantDashboardPage() {
  const params = useParams<{ id?: string | string[] }>();
  const router = useRouter();
  const pathname = usePathname();

  const restaurantId = useMemo(() => {
    const rawParam = Array.isArray(params?.id) ? params.id[0] : params?.id;
    if (rawParam && rawParam.trim()) return rawParam.trim();

    const segments = (pathname || '').split('/').filter(Boolean);
    const adminIndex = segments.indexOf('admin');
    if (adminIndex !== -1 && segments[adminIndex + 1]) {
      return segments[adminIndex + 1];
    }
    return '';
  }, [params, pathname]);

  const adminBasePath = restaurantId ? `/admin/${restaurantId}` : '/admin';
  const paymentHref = restaurantId ? `/admin/${restaurantId}/payment` : '/admin';

  const [mounted, setMounted] = useState(false);
  const [lang, setLang] = useState<Language>('en');
  const langInitializedRef = useRef(false);
  const { theme, toggle: toggleTheme } = useTheme();
  const rtl = lang === 'ar';
  const txt = UI_TEXT[lang];

  const backupWindow = useMemo(() => getBackupWindow(new Date()), []);
  const [backupModalOpen, setBackupModalOpen] = useState(false);

  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [copiedEmail, setCopiedEmail] = useState(false);

  const [userId, setUserId] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState<string>('Restaurant');
  const [restaurantLogo, setRestaurantLogo] = useState<string | null>(null);
  const [workingHours, setWorkingHours] = useState<WorkingHoursMap | null>(null);
  const [fullName, setFullName] = useState<string>('');
  const [email, setEmail] = useState<string>('');
  const [phone, setPhone] = useState<string>('');
  const [aiorTeamContact, setAiorTeamContact] =
    useState<AiorTeamContact>(FALLBACK_AIOR_TEAM);

  const [subscription, setSubscription] = useState<SubscriptionState>({
    status: 'paid',
    isActive: true,
    daysRemaining: null,
    isLocked: false,
    nextBillingDate: null,
  });

  const isBlocked = subscription.isLocked || subscription.status === 'unpaid';

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [mounted, lang, rtl]);

  useEffect(() => {
    let active = true;
    langInitializedRef.current = false;

    async function loadAdminContext() {
      const supabase = getSupabaseClient();
      if (!supabase) return;

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!active) return;

      if (!user) {
        router.replace('/');
        return;
      }

      setUserId(user.id);
      setEmail(user.email ?? '');

      const { data: profile } = await supabase
        .from('profiles')
        .select('full_name, mobile_number, preferred_language')
        .eq('id', user.id)
        .maybeSingle();

      if (!active) return;

      setFullName(
        profile?.full_name ||
          (typeof user.user_metadata?.full_name === 'string'
            ? user.user_metadata.full_name
            : '')
      );
      setPhone(
        profile?.mobile_number ||
          (typeof user.user_metadata?.mobile_number === 'string'
            ? user.user_metadata.mobile_number
            : '')
      );

      const profileLang = normalizeLanguage(profile?.preferred_language);

      const { data: teamProfile, error: teamError } = await supabase
        .from('profiles')
        .select('id, full_name, email, mobile_number')
        .eq('id', AIOR_TEAM_PROFILE_ID)
        .maybeSingle();

      if (active && !teamError && teamProfile) {
        setAiorTeamContact({
          id: String(teamProfile.id),
          full_name: String(teamProfile.full_name || '').trim() || 'AIOR Team',
          email:
            String(teamProfile.email || '').trim() ||
            FALLBACK_AIOR_TEAM.email,
          whatsapp:
            String(teamProfile.mobile_number || '').trim() ||
            FALLBACK_AIOR_TEAM.whatsapp,
        });
      }

      let resolvedLang: Language = profileLang ?? 'en';

      if (restaurantId) {
        const { data: resto } = await supabase
          .from('restaurants')
          .select(
            'name, logo_url, working_hours, preferred_language, is_active, subscription_status, grace_period_started_at, subscription_expires_at, last_paid_at'
          )
          .eq('id', restaurantId)
          .maybeSingle();

        if (!active) return;

        if (resto?.name) {
          setRestaurantName(resto.name);
        }
        if (typeof resto?.logo_url === 'string' && resto.logo_url.trim()) {
          setRestaurantLogo(resto.logo_url.trim());
        }
        if (resto?.working_hours && typeof resto.working_hours === 'object') {
          setWorkingHours(resto.working_hours as WorkingHoursMap);
        }

        const restoLang = normalizeLanguage(resto?.preferred_language);
        resolvedLang = restoLang ?? profileLang ?? 'en';

        const evalSub = evaluateSubscription({
          subscriptionStatus: resto?.subscription_status,
          gracePeriodStartedAt: resto?.grace_period_started_at,
          subscriptionExpiresAt: resto?.subscription_expires_at,
          lastPaidAt: resto?.last_paid_at,
          isActive: resto?.is_active,
          locale: resolvedLang,
        });
        setSubscription(evalSub);

        if (evalSub.isLocked && resto?.is_active !== false) {
          await supabase
            .from('restaurants')
            .update({ is_active: false })
            .eq('id', restaurantId);
        }
      }

      if (active && !langInitializedRef.current) {
        langInitializedRef.current = true;
        setLang(resolvedLang);
      }
    }

    loadAdminContext();
    return () => {
      active = false;
    };
  }, [restaurantId, router]);

  const handleLanguageChange = useCallback(
    async (nextLang: Language) => {
      langInitializedRef.current = true;
      setLang(nextLang);

      const supabase = getSupabaseClient();
      if (!supabase) return;

      if (restaurantId) {
        await supabase
          .from('restaurants')
          .update({ preferred_language: nextLang })
          .eq('id', restaurantId);
      }
      if (userId) {
        await supabase
          .from('profiles')
          .update({ preferred_language: nextLang })
          .eq('id', userId);
      }
    },
    [restaurantId, userId]
  );

  const handleCopyEmail = useCallback(async () => {
    const target = aiorTeamContact.email.trim();
    if (!target) return;

    try {
      await navigator.clipboard.writeText(target);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 1800);
    } catch {
      const el = document.createElement('textarea');
      el.value = target;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      try {
        document.execCommand('copy');
        setCopiedEmail(true);
        setTimeout(() => setCopiedEmail(false), 1800);
      } finally {
        document.body.removeChild(el);
      }
    }
  }, [aiorTeamContact.email]);

  const handleModuleNavigate = useCallback(
    (slug: string) => {
      if (isBlocked) return;
      setMobileDrawerOpen(false);
      if (!restaurantId) return;
      router.push(`/admin/${restaurantId}/${slug}`);
    },
    [restaurantId, router, isBlocked]
  );

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      const supabase = getSupabaseClient();
      if (supabase) {
        await supabase.auth.signOut();
      }
      router.push('/');
    } finally {
      setLoggingOut(false);
    }
  };

  const moduleLinks = useMemo(
    () =>
      ADMIN_MODULES.map((m) => {
        const targetHref = `${adminBasePath}/${m.slug}`;
        return {
          ...m,
          href: targetHref,
          label: getModuleLabel(m, lang),
          active:
            pathname === targetHref || pathname.startsWith(`${targetHref}/`),
        };
      }),
    [adminBasePath, lang, pathname]
  );

  const renderSidebarNav = (compact = false) => (
    <nav
      aria-label={txt.modules}
      className="flex-1 overflow-y-auto px-2 py-2.5 space-y-1"
    >
      {moduleLinks.map((item) => {
        const Icon = item.icon;
        return (
          <Link
            key={item.slug}
            href={item.href}
            aria-disabled={isBlocked}
            onClick={(e) => {
              e.preventDefault();
              handleModuleNavigate(item.slug);
            }}
            title={compact ? item.label : undefined}
            className={`group flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-bold transition ${
              isBlocked
                ? 'opacity-40 pointer-events-none text-[rgb(var(--muted))]'
                : item.active
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                : 'text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] hover:bg-[rgb(var(--panel-2))]'
            } ${compact ? 'justify-center px-2' : ''}`}
          >
            <Icon className="w-4 h-4 shrink-0" aria-hidden />
            {!compact && <span className="truncate flex-1">{item.label}</span>}
          </Link>
        );
      })}
    </nav>
  );

  const teamWhatsappDigits = normalizeWhatsappDigits(aiorTeamContact.whatsapp);
  const teamWhatsappHref = teamWhatsappDigits
    ? `https://wa.me/${teamWhatsappDigits}`
    : null;

  return (
    <div
      dir={mounted && rtl ? 'rtl' : 'ltr'}
      suppressHydrationWarning
      className={`${
        theme === 'dark' ? 'dark' : ''
      } bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip flex flex-col selection:bg-indigo-600 selection:text-white`}
    >
      {/* TOP BAR */}
      <header className="fixed top-0 inset-x-0 z-30 h-14 sm:h-16 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
        <div className="h-full px-2.5 sm:px-6 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {!isBlocked && (
              <>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen((o) => !o)}
                  aria-label={txt.menu}
                  aria-expanded={mobileDrawerOpen}
                  className="lg:hidden w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center text-[rgb(var(--fg))] cursor-pointer shrink-0"
                >
                  {mobileDrawerOpen ? (
                    <X className="w-4 h-4" aria-hidden />
                  ) : (
                    <Menu className="w-4 h-4" aria-hidden />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setDesktopCollapsed((c) => !c)}
                  aria-label={
                    desktopCollapsed ? txt.expandSidebar : txt.collapseSidebar
                  }
                  title={
                    desktopCollapsed ? txt.expandSidebar : txt.collapseSidebar
                  }
                  className="hidden lg:flex w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
                >
                  {desktopCollapsed ? (
                    <PanelLeftOpen className="w-4 h-4" aria-hidden />
                  ) : (
                    <PanelLeftClose className="w-4 h-4" aria-hidden />
                  )}
                </button>
              </>
            )}

            {isBlocked ? (
              <div className="flex items-center gap-2.5 min-w-0 pointer-events-none select-none">
                <img
                  src="/images/aior-logo.png"
                  alt="AIOR Operation System"
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-contain bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-0.5 shrink-0"
                />
                <span className="text-xs sm:text-base font-black tracking-tight truncate">
                  AIOR Operation System
                </span>
              </div>
            ) : (
              <Link
                href={adminBasePath}
                className="flex items-center gap-2.5 min-w-0"
              >
                <img
                  src="/images/aior-logo.png"
                  alt="AIOR Operation System"
                  className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-contain bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] p-0.5 shrink-0"
                />
                <span className="text-xs sm:text-base font-black tracking-tight truncate">
                  AIOR Operation System
                </span>
              </Link>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {!isBlocked && restaurantId && (
              <button
                type="button"
                disabled={!backupWindow.isDownloadWindow}
                aria-disabled={!backupWindow.isDownloadWindow}
                onClick={() => {
                  if (!backupWindow.isDownloadWindow) return;
                  setBackupModalOpen(true);
                }}
                title={
                  backupWindow.isDownloadWindow
                    ? txt.downloadBackup
                    : txt.backupLockedTooltip
                }
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-black transition shrink-0 ${
                  !backupWindow.isDownloadWindow
                    ? 'bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] text-[rgb(var(--muted))] opacity-45 cursor-not-allowed pointer-events-none'
                    : 'bg-amber-500/20 border border-amber-400 text-amber-300 ring-2 ring-amber-400/40 animate-pulse cursor-pointer'
                }`}
              >
                <Download className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span className="hidden sm:inline">{txt.downloadBackup}</span>
              </button>
            )}

            {subscription.status === 'paid' && !isBlocked && (
              <div className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-400 text-[11px] sm:text-xs font-black shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span className="hidden md:inline">{txt.nextPaymentLabel}</span>
                <span className="md:hidden">Next:</span>
                <span className="tabular-nums">
                  {subscription.nextBillingDate || '—'}
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={isBlocked}
              onClick={toggleTheme}
              aria-label={txt.toggleThemeLabel}
              className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0 disabled:opacity-40 disabled:pointer-events-none"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden />
              ) : (
                <Moon className="w-4 h-4" aria-hidden />
              )}
            </button>
            <LangSwitcher
              lang={lang}
              setLang={handleLanguageChange}
              disabled={isBlocked}
            />
          </div>
        </div>
      </header>

      {/* MIDDLE WORKSPACE */}
      <div className="flex-1 flex min-h-0 pt-14 sm:pt-16 pb-14 sm:pb-16">
        {!isBlocked && (
          <aside
            className={`hidden lg:flex flex-col border-e border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel)/0.55)] transition-all duration-200 shrink-0 ${
              desktopCollapsed ? 'w-[4.5rem]' : 'w-64'
            }`}
          >
            {renderSidebarNav(desktopCollapsed)}
          </aside>
        )}

        {!isBlocked && mobileDrawerOpen && (
          <div className="fixed top-14 bottom-14 inset-x-0 z-30 lg:hidden flex">
            <div
              className="fixed top-14 bottom-14 inset-x-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setMobileDrawerOpen(false)}
            />
            <aside className="relative z-10 w-72 max-w-[80vw] h-full bg-[rgb(var(--panel))] border-e border-[rgb(var(--line)/0.12)] flex flex-col shadow-2xl">
              <div className="h-12 px-3.5 border-b border-[rgb(var(--line)/0.08)] flex items-center justify-between shrink-0">
                <span className="text-xs font-black uppercase tracking-wider text-indigo-500">
                  {txt.modules}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label={txt.close}
                  className="w-7 h-7 rounded-lg bg-[rgb(var(--panel-2))] flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>
              </div>
              {renderSidebarNav(false)}
            </aside>
          </div>
        )}

        <main className="flex-1 min-w-0 p-3 sm:p-6 lg:p-8 space-y-4">
          {isBlocked && (
            <div
              role="alert"
              className="max-w-xl mx-auto mt-6 sm:mt-10 rounded-3xl border border-rose-500/35 bg-[rgb(var(--panel))] p-6 sm:p-8 shadow-2xl space-y-5"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                  {subscription.isLocked ? (
                    <Lock className="w-6 h-6 text-rose-400" aria-hidden />
                  ) : (
                    <AlertTriangle className="w-6 h-6 text-amber-400" aria-hidden />
                  )}
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-lg sm:text-xl font-black text-rose-400">
                    {subscription.isLocked ? txt.lockedTitle : txt.warningTitle}
                  </h1>
                  <p className="text-xs sm:text-sm text-[rgb(var(--muted))] leading-relaxed">
                    {subscription.isLocked
                      ? txt.lockedBody
                      : txt.warningBody.replace(
                          '{days}',
                          String(subscription.daysRemaining ?? 0)
                        )}
                  </p>
                  {subscription.daysRemaining !== null && (
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/12 border border-amber-500/30 text-amber-300 text-xs font-bold tabular-nums">
                      <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden />
                      <span>
                        {txt.remainingLabel}: {subscription.daysRemaining} {txt.daysUnit}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-4 space-y-3">
                <div className="text-xs font-black text-[rgb(var(--fg))]">
                  {txt.teamContactTitle}
                </div>

                <div className="rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] p-3 space-y-2.5">
                  <div className="text-xs font-black text-[rgb(var(--fg))]">
                    {aiorTeamContact.full_name || txt.teamDefaultName}
                  </div>

                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 text-xs">
                    {aiorTeamContact.email && (
                      <div className="flex-1 flex items-center gap-1.5 min-w-0">
                        <a
                          href={`mailto:${aiorTeamContact.email}`}
                          className="flex-1 flex items-center gap-2 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 transition font-bold min-w-0"
                        >
                          <Mail
                            className="w-4 h-4 text-indigo-400 shrink-0"
                            aria-hidden
                          />
                          <span className="truncate">{aiorTeamContact.email}</span>
                        </a>
                        <button
                          type="button"
                          onClick={handleCopyEmail}
                          aria-label={copiedEmail ? txt.copiedEmail : txt.copyEmail}
                          title={copiedEmail ? txt.copiedEmail : txt.copyEmail}
                          className="px-2.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 text-[rgb(var(--fg))] transition cursor-pointer shrink-0 flex items-center gap-1"
                        >
                          {copiedEmail ? (
                            <Check className="w-4 h-4 text-emerald-400" aria-hidden />
                          ) : (
                            <Copy className="w-4 h-4 text-indigo-400" aria-hidden />
                          )}
                        </button>
                      </div>
                    )}

                    {teamWhatsappHref && (
                      <a
                        href={teamWhatsappHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 flex items-center justify-center sm:justify-start gap-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20 transition font-bold min-w-0"
                      >
                        <MessageCircle
                          className="w-4 h-4 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">
                          {txt.teamWhatsappLabel}: +{teamWhatsappDigits}
                        </span>
                      </a>
                    )}
                  </div>
                </div>
              </div>

              <Link
                href={paymentHref}
                className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3.5 px-5 text-sm shadow-lg shadow-indigo-600/30 transition"
              >
                <CreditCard className="w-4 h-4 shrink-0" aria-hidden />
                <span>{txt.paymentButton}</span>
              </Link>
            </div>
          )}
        </main>
      </div>

      {/* BOTTOM BAR */}
      <footer className="fixed bottom-0 inset-x-0 z-30 h-14 sm:h-16 border-t border-[rgb(var(--line)/0.1)] bg-[rgb(var(--panel)/0.95)] backdrop-blur-xl">
        <div className="h-full px-2.5 sm:px-6 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            {restaurantLogo ? (
              <img
                src={restaurantLogo}
                alt={restaurantName}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
              />
            ) : (
              <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center text-white shadow-md shadow-indigo-600/25 shrink-0">
                <ChefHat className="w-4 h-4" aria-hidden />
              </div>
            )}
            <span className="text-xs sm:text-sm font-black truncate max-w-[110px] sm:max-w-[240px]">
              {restaurantName || txt.restaurantDefault}
            </span>
          </div>

          <div className="flex-1" aria-hidden="true" />

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              disabled={isBlocked}
              onClick={() => setProfileOpen(true)}
              aria-label={txt.profile}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--fg))] hover:border-indigo-500/40 transition cursor-pointer shrink-0 disabled:opacity-40 disabled:pointer-events-none"
            >
              <User
                className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                aria-hidden
              />
              <span className="hidden sm:inline">{txt.profile}</span>
            </button>

            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              aria-label={loggingOut ? txt.loggingOut : txt.logout}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold bg-rose-500/10 border border-rose-500/25 text-rose-500 hover:bg-rose-500/20 transition cursor-pointer disabled:opacity-60 shrink-0"
            >
              {loggingOut ? (
                <Loader2
                  className="w-3.5 h-3.5 animate-spin shrink-0"
                  aria-hidden
                />
              ) : (
                <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden />
              )}
              <span className="hidden sm:inline">
                {loggingOut ? txt.loggingOut : txt.logout}
              </span>
            </button>
          </div>
        </div>
      </footer>

      <BackupModal
        open={!isBlocked && backupWindow.isDownloadWindow && backupModalOpen}
        onClose={() => setBackupModalOpen(false)}
        lang={lang}
        rtl={rtl}
        restaurantId={restaurantId}
        restaurantName={restaurantName}
        restaurantLogo={restaurantLogo}
        workingHours={workingHours}
        backupWindow={backupWindow}
      />

      <ProfileModal
        open={!isBlocked && profileOpen}
        onClose={() => setProfileOpen(false)}
        lang={lang}
        restaurantId={restaurantId}
        restaurantName={restaurantName}
        setRestaurantName={setRestaurantName}
        userId={userId}
        fullName={fullName}
        setFullName={setFullName}
        email={email}
        phone={phone}
        setPhone={setPhone}
      />
    </div>
  );
}