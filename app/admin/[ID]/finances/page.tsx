'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import {
  Wallet,
  Users,
  Calendar,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Palmtree,
  FileCheck2,
  Moon,
  Sun,
  X,
  Loader2,
  Receipt,
  TrendingUp,
  TrendingDown,
  BadgeDollarSign,
  Eye,
  FileText,
  ArrowLeft,
  Search,
  BarChart3,
  Save,
  SlidersHorizontal,
  Download,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  DEFAULT_LANGUAGE,
  normalizeAppLanguage,
  useManagedLanguage,
  type AppLanguage,
  type LanguageTarget,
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

type AttendanceStatus = 'present' | 'late' | 'absent' | 'off' | 'overtime';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

interface RestaurantRow extends RestaurantSubscriptionInput {
  id: string;
  owner_id?: string | null;
  name: string;
  logo_url: string | null;
  currency_code: string;
  timezone: string;
  preferred_language: AppLanguage;
  working_hours: Record<string, unknown> | null;
  duty_hours: number;
}

interface StaffRow {
  id: string;
  restaurant_id: string;
  full_name: string;
  role: string;
  username: string;
  is_active: boolean;
  monthly_salary: number | null;
}

interface AttendanceRow {
  id: string;
  restaurant_id?: string;
  staff_id: string;
  work_date: string;
  status: AttendanceStatus;
  check_in: string | null;
  check_out: string | null;
  notes: string | null;
  late_minutes: number;
  overtime_minutes: number;
}

interface OrderMonthRow {
  id: string;
  restaurant_id: string;
  status: string;
  payment_status: string;
  total_amount: number | string | null;
  tip_amount: number | string | null;
  created_at: string;
}

interface DayBreakdown {
  id: string;
  date: string;
  dayLabel: string;
  status: AttendanceStatus;
  checkIn: string | null;
  checkOut: string | null;
  lateMinutes: number;
  overtimeMinutes: number;
  notes: string | null;
}

interface PayrollCalculation {
  staff: StaffRow;
  baseSalary: number;
  daysInMonth: number;
  recordedDays: number;
  workHoursPerDay: number;
  overtimeMultiplier: number;
  presentDays: number;
  lateDays: number;
  absentDays: number;
  offDays: number;
  overtimeDays: number;
  totalLateMinutes: number;
  totalOvertimeMinutes: number;
  dailyRate: number;
  minuteRate: number;
  absenceDeduction: number;
  lateDeduction: number;
  overtimePay: number;
  netPay: number;
  days: DayBreakdown[];
}

interface CustomLossItem {
  id: string;
  label: string;
  amount: number;
}

interface PnLExpensesDraft {
  rent: string;
  electricity: string;
  internet: string;
  suppliers: string;
  customLosses: CustomLossItem[];
}

const DEFAULT_WORK_HOURS_PER_DAY = 8;
const DEFAULT_OVERTIME_MULTIPLIER = 1.5;
const PRESET_MULTIPLIERS = [1, 1.25, 1.5, 1.75, 2];

let cachedSupabase: SupabaseClient | null = null;
function getSupabase(): SupabaseClient | null {
  if (cachedSupabase) return cachedSupabase;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !key) return null;
  cachedSupabase = createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return cachedSupabase;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function parseNonNegative(raw: string): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? roundMoney(n) : 0;
}

function sanitizeDutyHours(raw: unknown, fallback = DEFAULT_WORK_HOURS_PER_DAY): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num > 24) return fallback;
  return Math.round(num * 100) / 100;
}

function sanitizeMultiplier(raw: unknown, fallback = DEFAULT_OVERTIME_MULTIPLIER): number {
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0 || num > 10) return fallback;
  return Math.round(num * 100) / 100;
}

function getOvertimeStorageKey(restaurantId: string): string {
  return `aior_overtime_multiplier_${restaurantId}`;
}

function getPnlStorageKey(restaurantId: string, month: string): string {
  return `aior_pnl_draft_${restaurantId}_${month}`;
}

function getMonthDateRange(monthStr: string): {
  start: string;
  end: string;
  startIso: string;
  endIso: string;
  daysInMonth: number;
} {
  const [yStr, mStr] = monthStr.split('-');
  const year = Number(yStr) || new Date().getUTCFullYear();
  const monthIndex = (Number(mStr) || new Date().getUTCMonth() + 1) - 1;
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(daysInMonth).padStart(2, '0');
  const start = `${year}-${mm}-01`;
  const end = `${year}-${mm}-${dd}`;
  const startIso = new Date(Date.UTC(year, monthIndex, 1, 0, 0, 0, 0)).toISOString();
  const endIso = new Date(Date.UTC(year, monthIndex, daysInMonth, 23, 59, 59, 999)).toISOString();
  return { start, end, startIso, endIso, daysInMonth };
}

function computeStaffPayroll(
  staff: StaffRow,
  baseSalaryInput: number,
  daysInMonth: number,
  attendance: AttendanceRow[],
  overtimeMultiplier: number,
  dutyHoursPerDay: number
): PayrollCalculation {
  const baseSalary =
    Number.isFinite(baseSalaryInput) && baseSalaryInput >= 0 ? roundMoney(baseSalaryInput) : 0;
  const safeDaysInMonth = Math.max(daysInMonth, 1);
  const workHoursPerDay = sanitizeDutyHours(dutyHoursPerDay, DEFAULT_WORK_HOURS_PER_DAY);
  const multiplier = sanitizeMultiplier(overtimeMultiplier, DEFAULT_OVERTIME_MULTIPLIER);

  const staffAttendance = attendance
    .filter(
      (a) =>
        a.staff_id === staff.id &&
        (!a.restaurant_id || a.restaurant_id === staff.restaurant_id)
    )
    .sort((a, b) => a.work_date.localeCompare(b.work_date));

  let presentDays = 0;
  let lateDays = 0;
  let absentDays = 0;
  let offDays = 0;
  let overtimeDays = 0;
  let totalLateMinutes = 0;
  let totalOvertimeMinutes = 0;

  const days: DayBreakdown[] = staffAttendance.map((att) => {
    const lateMin =
      typeof att.late_minutes === 'number' && Number.isFinite(att.late_minutes)
        ? Math.max(0, Math.round(att.late_minutes))
        : 0;
    const otMin =
      typeof att.overtime_minutes === 'number' && Number.isFinite(att.overtime_minutes)
        ? Math.max(0, Math.round(att.overtime_minutes))
        : 0;

    if (att.status === 'present') presentDays += 1;
    else if (att.status === 'late') {
      lateDays += 1;
      presentDays += 1;
    } else if (att.status === 'absent') absentDays += 1;
    else if (att.status === 'off') offDays += 1;
    else if (att.status === 'overtime') {
      overtimeDays += 1;
      presentDays += 1;
    }

    totalLateMinutes += lateMin;
    totalOvertimeMinutes += otMin;

    const dayLabel = new Date(`${att.work_date}T00:00:00Z`).toLocaleDateString('en-US', {
      weekday: 'short',
      day: '2-digit',
      timeZone: 'UTC',
    });

    return {
      id: att.id,
      date: att.work_date,
      dayLabel,
      status: att.status,
      checkIn: att.check_in ? att.check_in.slice(0, 5) : null,
      checkOut: att.check_out ? att.check_out.slice(0, 5) : null,
      lateMinutes: lateMin,
      overtimeMinutes: otMin,
      notes: att.notes ?? null,
    };
  });

  const dailyRate = baseSalary / safeDaysInMonth;
  const minuteRate = dailyRate / (workHoursPerDay * 60);

  const absenceDeduction = roundMoney(dailyRate * absentDays);
  const lateDeduction = roundMoney(totalLateMinutes * minuteRate);
  const overtimePay = roundMoney(totalOvertimeMinutes * minuteRate * multiplier);
  const netPay = roundMoney(Math.max(0, baseSalary - absenceDeduction - lateDeduction + overtimePay));

  return {
    staff,
    baseSalary,
    daysInMonth: safeDaysInMonth,
    recordedDays: days.length,
    workHoursPerDay,
    overtimeMultiplier: multiplier,
    presentDays,
    lateDays,
    absentDays,
    offDays,
    overtimeDays,
    totalLateMinutes,
    totalOvertimeMinutes,
    dailyRate,
    minuteRate,
    absenceDeduction,
    lateDeduction,
    overtimePay,
    netPay,
    days,
  };
}

function downloadStaffPayrollPdf(
  calc: PayrollCalculation,
  restaurant: RestaurantRow | null,
  month: string,
  dir: 'ltr' | 'rtl'
) {
  const currency = restaurant?.currency_code || 'USD';
  const restName = escapeHtml(restaurant?.name || 'AIOR Restaurant');
  const logoHtml = restaurant?.logo_url
    ? `<img src="${escapeHtml(restaurant.logo_url)}" alt="${restName}" class="logo" />`
    : `<div class="logo-fallback">${escapeHtml(restName.slice(0, 2).toUpperCase())}</div>`;

  const rowsHtml =
    calc.days.length > 0
      ? calc.days
          .map(
            (d) => `
      <tr>
        <td>${escapeHtml(d.date)} (${escapeHtml(d.dayLabel)})</td>
        <td>${escapeHtml(d.checkIn || '--')}</td>
        <td>${escapeHtml(d.checkOut || '--')}</td>
        <td><span class="badge b-${d.status}">${escapeHtml(d.status.toUpperCase())}</span></td>
        <td class="num">${d.lateMinutes}m</td>
        <td class="num">${d.overtimeMinutes}m</td>
      </tr>`
          )
          .join('')
      : `<tr><td colspan="6" style="text-align:center;color:#64748b;padding:14px;">No staff_attendance records for this month.</td></tr>`;

  const html = `<!doctype html>
<html lang="${dir === 'rtl' ? 'ar' : 'en'}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <title>Payslip - ${escapeHtml(calc.staff.full_name)} (${escapeHtml(month)})</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 28px; color: #0f172a; background: #fff; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #4f46e5; padding-bottom: 16px; margin-bottom: 20px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo { width: 54px; height: 54px; border-radius: 12px; object-fit: cover; border: 1px solid #e2e8f0; }
    .logo-fallback { width: 54px; height: 54px; border-radius: 12px; background: #4f46e5; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; }
    .meta { text-align: end; font-size: 12px; color: #475569; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 18px; }
    .card { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; background: #f8fafc; }
    .card .k { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .card .v { font-size: 16px; font-weight: 800; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 20px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 7px 8px; text-align: start; }
    th { background: #f1f5f9; font-weight: 800; color: #334155; }
    .num { text-align: end; font-variant-numeric: tabular-nums; }
    .badge { padding: 2px 6px; border-radius: 999px; font-size: 9px; font-weight: 800; }
    .b-present { background: #dcfce7; color: #166534; }
    .b-late { background: #fef3c7; color: #92400e; }
    .b-absent { background: #fee2e2; color: #991b1b; }
    .b-overtime { background: #e0e7ff; color: #3730a3; }
    .b-off { background: #f1f5f9; color: #475569; }
    .summary { border: 2px solid #4f46e5; border-radius: 14px; padding: 16px 20px; background: #eef2ff; display: flex; justify-content: space-between; align-items: center; }
    .summary .breakdown { font-size: 12px; color: #334155; line-height: 1.7; }
    .summary .total { text-align: end; }
    .summary .total .lbl { font-size: 11px; font-weight: 800; color: #4338ca; text-transform: uppercase; }
    .summary .total .amt { font-size: 26px; font-weight: 900; color: #0f172a; }
    @media print { body { padding: 12px; } }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      ${logoHtml}
      <div>
        <div style="font-size:18px;font-weight:900;">${restName}</div>
        <div style="font-size:12px;color:#475569;">Monthly Staff Payslip · ${escapeHtml(month)}</div>
      </div>
    </div>
    <div class="meta">
      <div><strong>Employee:</strong> ${escapeHtml(calc.staff.full_name)}</div>
      <div><strong>Role:</strong> ${escapeHtml(calc.staff.role)}</div>
      <div><strong>Duty Hours/Day:</strong> ${calc.workHoursPerDay}h · <strong>Days:</strong> ${calc.recordedDays} / ${calc.daysInMonth}d</div>
    </div>
  </div>
  <div class="grid">
    <div class="card"><div class="k">Present</div><div class="v">${calc.presentDays}</div></div>
    <div class="card"><div class="k">Late Days / Min</div><div class="v">${calc.lateDays} / ${calc.totalLateMinutes}m</div></div>
    <div class="card"><div class="k">Absent Days</div><div class="v">${calc.absentDays}</div></div>
    <div class="card"><div class="k">Overtime</div><div class="v">${calc.totalOvertimeMinutes}m</div></div>
  </div>
  <table>
    <thead><tr><th>Date</th><th>Check In</th><th>Check Out</th><th>Status</th><th class="num">Late</th><th class="num">OT</th></tr></thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <div class="summary">
    <div class="breakdown">
      <div>Base Salary: <strong>${calc.baseSalary.toFixed(2)} ${escapeHtml(currency)}</strong></div>
      <div>Absence Deduction (${calc.absentDays}d): <strong>-${calc.absenceDeduction.toFixed(2)} ${escapeHtml(currency)}</strong></div>
      <div>Late Deduction (${calc.totalLateMinutes}m @ ${calc.workHoursPerDay}h/d): <strong>-${calc.lateDeduction.toFixed(2)} ${escapeHtml(currency)}</strong></div>
      <div>Overtime Pay (${calc.totalOvertimeMinutes}m × ${calc.overtimeMultiplier}): <strong>+${calc.overtimePay.toFixed(2)} ${escapeHtml(currency)}</strong></div>
    </div>
    <div class="total">
      <div class="lbl">Net Monthly Salary</div>
      <div class="amt">${calc.netPay.toFixed(2)} ${escapeHtml(currency)}</div>
    </div>
  </div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=880,height=960');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}

function downloadProfitAndLossPdf(params: {
  restaurant: RestaurantRow | null;
  month: string;
  dir: 'ltr' | 'rtl';
  ordersRevenue: number;
  totalProfits: number;
  payrollTotal: number;
  tipsTotal: number;
  rent: number;
  electricity: number;
  internet: number;
  suppliers: number;
  customLosses: CustomLossItem[];
  totalLosses: number;
  netProfit: number;
}) {
  const {
    restaurant,
    month,
    dir,
    ordersRevenue,
    totalProfits,
    payrollTotal,
    tipsTotal,
    rent,
    electricity,
    internet,
    suppliers,
    customLosses,
    totalLosses,
    netProfit,
  } = params;
  const currency = escapeHtml(restaurant?.currency_code || 'USD');
  const restName = escapeHtml(restaurant?.name || 'AIOR Restaurant');
  const logoHtml = restaurant?.logo_url
    ? `<img src="${escapeHtml(restaurant.logo_url)}" alt="${restName}" class="logo" />`
    : `<div class="logo-fallback">${escapeHtml(restName.slice(0, 2).toUpperCase())}</div>`;
  const isPositive = netProfit >= 0;

  const customRowsHtml = customLosses
    .map(
      (item) =>
        `<div class="row"><span>${escapeHtml(item.label)}</span><strong>${item.amount.toFixed(2)} ${currency}</strong></div>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="${dir === 'rtl' ? 'ar' : 'en'}" dir="${dir}">
<head>
  <meta charset="utf-8" />
  <title>Profit & Loss - ${restName} (${escapeHtml(month)})</title>
  <style>
    * { box-sizing: border-box; }
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; padding: 30px; color: #0f172a; background: #fff; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 3px solid #4f46e5; padding-bottom: 14px; margin-bottom: 22px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .logo { width: 56px; height: 56px; border-radius: 12px; object-fit: cover; border: 1px solid #e2e8f0; }
    .logo-fallback { width: 56px; height: 56px; border-radius: 12px; background: #4f46e5; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 900; font-size: 16px; }
    .title { font-size: 22px; font-weight: 900; margin: 2px 0 0; color: #1e1b4b; }
    .rest { font-size: 12px; font-weight: 800; color: #4f46e5; text-transform: uppercase; letter-spacing: 0.04em; }
    .meta { font-size: 12px; color: #475569; text-align: end; }
    .cols { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-bottom: 20px; }
    .box { border: 1px solid #cbd5e1; border-radius: 12px; padding: 14px 16px; background: #f8fafc; }
    .box h3 { margin: 0 0 10px; font-size: 13px; font-weight: 900; text-transform: uppercase; }
    .box.p h3 { color: #047857; }
    .box.l h3 { color: #be123c; }
    .row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px dashed #e2e8f0; font-size: 12px; }
    .row:last-child { border-bottom: none; }
    .total-row { display: flex; justify-content: space-between; margin-top: 10px; padding-top: 10px; border-top: 2px solid #0f172a; font-size: 13px; font-weight: 900; }
    .net { border-radius: 14px; padding: 18px 22px; display: flex; justify-content: space-between; align-items: center; border: 2px solid ${isPositive ? '#059669' : '#e11d48'}; background: ${isPositive ? '#ecfdf5' : '#fff1f2'}; }
    .net .lbl { font-size: 13px; font-weight: 900; text-transform: uppercase; color: ${isPositive ? '#065f46' : '#9f1239'}; }
    .net .val { font-size: 28px; font-weight: 900; color: ${isPositive ? '#047857' : '#be123c'}; font-variant-numeric: tabular-nums; }
  </style>
</head>
<body>
  <div class="header">
    <div class="brand">
      ${logoHtml}
      <div>
        <div class="rest">${restName}</div>
        <h1 class="title">Profit &amp; Loss</h1>
      </div>
    </div>
    <div class="meta">
      <div><strong>Period:</strong> ${escapeHtml(month)}</div>
      <div><strong>Currency:</strong> ${currency}</div>
    </div>
  </div>

  <div class="cols">
    <div class="box p">
      <h3>Profits</h3>
      <div class="row"><span>Orders Revenue</span><strong>${ordersRevenue.toFixed(2)} ${currency}</strong></div>
      <div class="total-row"><span>Total Profits</span><span>${totalProfits.toFixed(2)} ${currency}</span></div>
    </div>

    <div class="box l">
      <h3>Losses</h3>
      <div class="row"><span>Payroll</span><strong>${payrollTotal.toFixed(2)} ${currency}</strong></div>
      <div class="row"><span>Tips</span><strong>${tipsTotal.toFixed(2)} ${currency}</strong></div>
      <div class="row"><span>Rent</span><strong>${rent.toFixed(2)} ${currency}</strong></div>
      <div class="row"><span>Electricity</span><strong>${electricity.toFixed(2)} ${currency}</strong></div>
      <div class="row"><span>Internet</span><strong>${internet.toFixed(2)} ${currency}</strong></div>
      <div class="row"><span>Suppliers</span><strong>${suppliers.toFixed(2)} ${currency}</strong></div>
      ${customRowsHtml}
      <div class="total-row"><span>Total Losses</span><span>${totalLosses.toFixed(2)} ${currency}</span></div>
    </div>
  </div>

  <div class="net">
    <div class="lbl">Net Profit</div>
    <div class="val">${netProfit >= 0 ? '+' : ''}${netProfit.toFixed(2)} ${currency}</div>
  </div>

  <script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };</script>
</body>
</html>`;

  const win = window.open('', '_blank', 'width=900,height=920');
  if (!win) return;
  win.document.open();
  win.document.write(html);
  win.document.close();
}

function ProfitLossChart({
  items,
  totalProfits,
  totalLosses,
  netProfit,
  currency,
}: {
  items: { label: string; amount: number; tone: 'profit' | 'loss' | 'net' }[];
  totalProfits: number;
  totalLosses: number;
  netProfit: number;
  currency: string;
}) {
  const maxVal = Math.max(...items.map((i) => Math.abs(i.amount)), totalProfits, totalLosses, 1);

  return (
    <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="w-4 h-4 text-indigo-400" aria-hidden />
          <h3 className="text-xs font-black uppercase tracking-wide">Profit vs Loss Chart</h3>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[10px] font-black tabular-nums notranslate" translate="no">
          <span className="text-emerald-400">P: {totalProfits.toFixed(2)}</span>
          <span className="text-rose-400">L: {totalLosses.toFixed(2)}</span>
          <span className={netProfit >= 0 ? 'text-indigo-400' : 'text-amber-400'}>
            Net: {netProfit >= 0 ? '+' : ''}
            {netProfit.toFixed(2)} {currency}
          </span>
        </div>
      </div>

      <div className="space-y-2 text-xs">
        {items.map((item) => {
          const pct = Math.min(100, Math.round((Math.abs(item.amount) / maxVal) * 100));
          const barClass =
            item.tone === 'profit'
              ? 'bg-emerald-500'
              : item.tone === 'net'
                ? item.amount >= 0
                  ? 'bg-indigo-500'
                  : 'bg-amber-500'
                : 'bg-rose-500';
          const textClass =
            item.tone === 'profit'
              ? 'text-emerald-400'
              : item.tone === 'net'
                ? item.amount >= 0
                  ? 'text-indigo-400'
                  : 'text-amber-400'
                : 'text-rose-400';

          return (
            <div key={item.label}>
              <div className="flex justify-between gap-2 font-bold mb-1">
                <span className={`${textClass} truncate`}>{item.label}</span>
                <span className="tabular-nums shrink-0 notranslate" translate="no">
                  {item.tone === 'net' && item.amount >= 0 ? '+' : ''}
                  {item.amount.toFixed(2)} {currency}
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-[rgb(var(--panel-2))] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${barClass}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: AttendanceStatus }) {
  const styles: Record<AttendanceStatus, { cls: string; label: string }> = {
    present: { cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30', label: 'Present' },
    late: { cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30', label: 'Late' },
    absent: { cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30', label: 'Absent' },
    overtime: { cls: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30', label: 'Overtime' },
    off: { cls: 'bg-white/5 text-[rgb(var(--muted))] border-[rgb(var(--line)/0.12)]', label: 'Off' },
  };
  const cfg = styles[status];
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black border shrink-0 ${cfg.cls}`}
    >
      {cfg.label}
    </span>
  );
}

export default function FinancePayrollPage() {
  const params = useParams<Record<string, string | string[]>>();
  const searchParams = useSearchParams();

  const restaurantId = useMemo(() => {
    const raw =
      params?.restaurantId ??
      params?.id ??
      searchParams?.get('restaurantId') ??
      searchParams?.get('id') ??
      '';
    const val = Array.isArray(raw) ? raw[0] : raw;
    return val && UUID_REGEX.test(val.trim()) ? val.trim() : '';
  }, [params, searchParams]);

  const supabase = useMemo(() => getSupabase(), []);
  const managedSupabase = useMemo(
    () => supabase as unknown as SupabaseLikeClient | null,
    [supabase]
  );

  useIdleSessionGuard(supabase, restaurantId || undefined);

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [activeTab, setActiveTab] = useState<'overview' | 'payroll' | 'pnl'>('payroll');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
  });
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(true);
  const [savingSalaryId, setSavingSalaryId] = useState<string | null>(null);
  const [savingOvertime, setSavingOvertime] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [graceModalOpen, setGraceModalOpen] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const [restaurant, setRestaurant] = useState<RestaurantRow | null>(null);
  const [staffList, setStaffList] = useState<StaffRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRow[]>([]);
  const [monthOrders, setMonthOrders] = useState<OrderMonthRow[]>([]);

  const [overtimeMultiplier, setOvertimeMultiplier] = useState<number>(DEFAULT_OVERTIME_MULTIPLIER);
  const [overtimeDraft, setOvertimeDraft] = useState<string>(String(DEFAULT_OVERTIME_MULTIPLIER));
  const [isOvertimeModalOpen, setIsOvertimeModalOpen] = useState(false);

  const [salaryInputs, setSalaryInputs] = useState<Record<string, string>>({});
  const [selectedStaffId, setSelectedStaffId] = useState<string | null>(null);

  const [pnlDraft, setPnlDraft] = useState<PnLExpensesDraft>({
    rent: '0',
    electricity: '0',
    internet: '0',
    suppliers: '0',
    customLosses: [],
  });

  const [isAddLossModalOpen, setIsAddLossModalOpen] = useState(false);
  const [newLossLabel, setNewLossLabel] = useState('');
  const [newLossAmount, setNewLossAmount] = useState('');

  const restaurantLang: AppLanguage = restaurant?.preferred_language ?? DEFAULT_LANGUAGE;
  const shouldTranslateWithGoogle = restaurantLang !== DEFAULT_LANGUAGE;

  const target = useMemo<LanguageTarget>(
    () => ({ scope: 'restaurant', recordId: restaurant?.id || restaurantId || undefined }),
    [restaurant?.id, restaurantId]
  );

  const { dir } = useManagedLanguage({
    supabase: managedSupabase,
    target,
    initialDbLanguage: restaurantLang,
    syncDocument: true,
    syncGoogleTranslateCookie: shouldTranslateWithGoogle,
  });

  const subEval = useMemo(
    () => evaluateSubscription(restaurant, { lockOnSuspended: true }),
    [restaurant]
  );
  const isBlocked = subEval.isLocked;

  const paymentHref = restaurant?.id
    ? `/admin/${encodeURIComponent(restaurant.id)}/payment`
    : '/admin';

  const handleLogout = useCallback(async () => {
    setLoggingOut(true);
    try {
      try {
        window.localStorage.setItem('aior_force_logout_ts', String(Date.now()));
      } catch {
        // ignore
      }
      await performFullSessionCleanupAndLogout(
        supabase,
        buildHomeRedirectUrl('logout', restaurant?.id || restaurantId || undefined)
      );
    } finally {
      setLoggingOut(false);
    }
  }, [supabase, restaurant?.id, restaurantId]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('theme');
      if (saved === 'light' || saved === 'dark') {
        setTheme(saved);
        document.documentElement.classList.toggle('dark', saved === 'dark');
      }
    } catch {
      // ignore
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

  const loadData = useCallback(async () => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setRestaurant(null);
        setLoading(false);
        return;
      }

      let restQuery = supabase
        .from('restaurants')
        .select(
          'id, owner_id, name, logo_url, currency_code, timezone, preferred_language, working_hours, duty_hours, is_active, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url'
        )
        .eq('owner_id', user.id);

      if (restaurantId) restQuery = restQuery.eq('id', restaurantId);
      else restQuery = restQuery.eq('is_active', true).limit(1);

      const { data: restData } = await restQuery.maybeSingle();
      if (!restData) {
        setRestaurant(null);
        setStaffList([]);
        setAttendance([]);
        setMonthOrders([]);
        setLoading(false);
        return;
      }

      const rawRest = restData as Record<string, unknown>;
      const workingHours =
        rawRest.working_hours && typeof rawRest.working_hours === 'object'
          ? (rawRest.working_hours as Record<string, unknown>)
          : null;

      const dutyHours = sanitizeDutyHours(rawRest.duty_hours, DEFAULT_WORK_HOURS_PER_DAY);

      const restRow: RestaurantRow = {
        id: String(rawRest.id ?? ''),
        owner_id: typeof rawRest.owner_id === 'string' ? rawRest.owner_id : null,
        name: String(rawRest.name ?? 'AIOR OS'),
        logo_url: typeof rawRest.logo_url === 'string' ? rawRest.logo_url : null,
        currency_code: String(rawRest.currency_code ?? 'USD'),
        timezone: String(rawRest.timezone ?? 'Africa/Casablanca'),
        preferred_language: normalizeAppLanguage(rawRest.preferred_language),
        working_hours: workingHours,
        duty_hours: dutyHours,
        is_active: typeof rawRest.is_active === 'boolean' ? rawRest.is_active : true,
        subscription_status:
          (rawRest.subscription_status as RestaurantSubscriptionInput['subscription_status']) ??
          null,
        subscription_expires_at:
          typeof rawRest.subscription_expires_at === 'string'
            ? rawRest.subscription_expires_at
            : null,
        grace_period_started_at:
          typeof rawRest.grace_period_started_at === 'string'
            ? rawRest.grace_period_started_at
            : null,
        payment_proof_url:
          typeof rawRest.payment_proof_url === 'string' ? rawRest.payment_proof_url : null,
      };
      setRestaurant(restRow);

      const evalNow = evaluateSubscription(restRow, { lockOnSuspended: true });
      setGraceModalOpen(evalNow.isInGrace);

      let localMultiplier: number | null = null;
      try {
        const cached = localStorage.getItem(getOvertimeStorageKey(restRow.id));
        if (cached !== null) {
          localMultiplier = sanitizeMultiplier(cached, DEFAULT_OVERTIME_MULTIPLIER);
        }
        const rawPnl = localStorage.getItem(getPnlStorageKey(restRow.id, selectedMonth));
        if (rawPnl) {
          const parsedPnl = JSON.parse(rawPnl) as Partial<PnLExpensesDraft>;
          setPnlDraft({
            rent: String(parsedPnl.rent ?? '0'),
            electricity: String(parsedPnl.electricity ?? '0'),
            internet: String(parsedPnl.internet ?? '0'),
            suppliers: String(parsedPnl.suppliers ?? '0'),
            customLosses: Array.isArray(parsedPnl.customLosses)
              ? parsedPnl.customLosses
                  .filter((x) => x && typeof x.label === 'string')
                  .map((x) => ({
                    id: String(x.id || Math.random()),
                    label: String(x.label),
                    amount: parseNonNegative(String(x.amount ?? 0)),
                  }))
              : [],
          });
        } else {
          setPnlDraft({
            rent: '0',
            electricity: '0',
            internet: '0',
            suppliers: '0',
            customLosses: [],
          });
        }
      } catch {
        // ignore
      }

      const dbMultiplier =
        workingHours && workingHours.overtime_multiplier !== undefined
          ? sanitizeMultiplier(workingHours.overtime_multiplier, DEFAULT_OVERTIME_MULTIPLIER)
          : null;

      const resolvedMultiplier = dbMultiplier ?? localMultiplier ?? DEFAULT_OVERTIME_MULTIPLIER;
      setOvertimeMultiplier(resolvedMultiplier);
      setOvertimeDraft(String(resolvedMultiplier));

      const { start, end, startIso, endIso } = getMonthDateRange(selectedMonth);

      const [staffRes, attRes, ordersRes] = await Promise.all([
        supabase
          .from('restaurant_staff')
          .select('id, restaurant_id, full_name, role, username, is_active, monthly_salary')
          .eq('restaurant_id', restRow.id)
          .order('full_name', { ascending: true }),
        supabase
          .from('staff_attendance')
          .select(
            'id, restaurant_id, staff_id, work_date, status, check_in, check_out, notes, late_minutes, overtime_minutes'
          )
          .eq('restaurant_id', restRow.id)
          .gte('work_date', start)
          .lte('work_date', end)
          .order('work_date', { ascending: true }),
        supabase
          .from('orders')
          .select('id, restaurant_id, status, payment_status, total_amount, tip_amount, created_at')
          .eq('restaurant_id', restRow.id)
          .gte('created_at', startIso)
          .lte('created_at', endIso),
      ]);

      const staffRows = ((staffRes.data ?? []) as StaffRow[]).filter(
        (s) => s.restaurant_id === restRow.id
      );
      const attRows = ((attRes.data ?? []) as AttendanceRow[]).filter(
        (a) => !a.restaurant_id || a.restaurant_id === restRow.id
      );
      const orderRows = ((ordersRes.data ?? []) as OrderMonthRow[]).filter((o) => {
        if (o.restaurant_id !== restRow.id) return false;
        if (o.status === 'cancelled' || o.payment_status === 'refunded') return false;
        return true;
      });

      setStaffList(staffRows);
      setAttendance(attRows);
      setMonthOrders(orderRows);

      setSalaryInputs((prev) => {
        const next: Record<string, string> = {};
        for (const s of staffRows) {
          const dbSalary =
            typeof s.monthly_salary === 'number' && Number.isFinite(s.monthly_salary)
              ? String(s.monthly_salary)
              : '2500';
          next[s.id] = prev[s.id] ?? dbSalary;
        }
        return next;
      });
    } finally {
      setLoading(false);
    }
  }, [supabase, restaurantId, selectedMonth]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const persistPnlDraft = useCallback(
    (next: PnLExpensesDraft) => {
      setPnlDraft(next);
      if (!restaurant?.id) return;
      try {
        localStorage.setItem(getPnlStorageKey(restaurant.id, selectedMonth), JSON.stringify(next));
      } catch {
        // ignore
      }
    },
    [restaurant?.id, selectedMonth]
  );

  const handleSaveNewLossItem = useCallback(() => {
    const cleanLabel = newLossLabel.trim();
    const amount = parseNonNegative(newLossAmount);
    if (!cleanLabel) return;
    const nextItem: CustomLossItem = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      label: cleanLabel,
      amount,
    };
    persistPnlDraft({
      ...pnlDraft,
      customLosses: [...pnlDraft.customLosses, nextItem],
    });
    setNewLossLabel('');
    setNewLossAmount('');
    setIsAddLossModalOpen(false);
  }, [newLossLabel, newLossAmount, pnlDraft, persistPnlDraft]);

  const handleRemoveLossItem = useCallback(
    (id: string) => {
      persistPnlDraft({
        ...pnlDraft,
        customLosses: pnlDraft.customLosses.filter((x) => x.id !== id),
      });
    },
    [pnlDraft, persistPnlDraft]
  );

  const { daysInMonth } = useMemo(() => getMonthDateRange(selectedMonth), [selectedMonth]);
  const currency = restaurant?.currency_code || 'USD';
  const dutyHoursPerDay = restaurant?.duty_hours ?? DEFAULT_WORK_HOURS_PER_DAY;
  const backHref = `/admin/${encodeURIComponent(restaurant?.id || restaurantId || '')}`;

  const filteredStaff = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return staffList;
    return staffList.filter(
      (s) =>
        s.full_name.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q)
    );
  }, [staffList, searchQuery]);

  const persistStaffSalary = useCallback(
    async (staffId: string, salaryValue: number) => {
      if (!supabase || !restaurant?.id) return false;
      const safeSalary = Number.isFinite(salaryValue) && salaryValue >= 0 ? roundMoney(salaryValue) : 0;
      setSavingSalaryId(staffId);
      setStatusMessage(null);
      try {
        const { error } = await supabase
          .from('restaurant_staff')
          .update({ monthly_salary: safeSalary })
          .eq('id', staffId)
          .eq('restaurant_id', restaurant.id);

        if (error) {
          setStatusMessage('Failed to save salary.');
          return false;
        }

        setStaffList((prev) =>
          prev.map((row) => (row.id === staffId ? { ...row, monthly_salary: safeSalary } : row))
        );
        setSalaryInputs((prev) => ({ ...prev, [staffId]: String(safeSalary) }));
        setStatusMessage('Salary saved to database.');
        return true;
      } finally {
        setSavingSalaryId(null);
      }
    },
    [supabase, restaurant?.id]
  );

  const handleSaveOvertimeSettings = useCallback(async () => {
    if (!restaurant?.id) return;
    const parsed = Number(overtimeDraft);
    if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 10) {
      setStatusMessage('Please enter a valid overtime multiplier between 0.1 and 10.');
      return;
    }

    const nextMultiplier = sanitizeMultiplier(parsed, DEFAULT_OVERTIME_MULTIPLIER);
    setSavingOvertime(true);
    setStatusMessage(null);

    try {
      try {
        localStorage.setItem(getOvertimeStorageKey(restaurant.id), String(nextMultiplier));
      } catch {
        // ignore
      }

      const nextWorkingHours = {
        ...(restaurant.working_hours ?? {}),
        overtime_multiplier: nextMultiplier,
      };

      if (supabase) {
        const { error } = await supabase
          .from('restaurants')
          .update({ working_hours: nextWorkingHours })
          .eq('id', restaurant.id);

        if (error) {
          setOvertimeMultiplier(nextMultiplier);
          setRestaurant((prev) => (prev ? { ...prev, working_hours: nextWorkingHours } : prev));
          setStatusMessage('Saved locally; database update was blocked.');
          setIsOvertimeModalOpen(false);
          return;
        }
      }

      setOvertimeMultiplier(nextMultiplier);
      setRestaurant((prev) => (prev ? { ...prev, working_hours: nextWorkingHours } : prev));
      setStatusMessage(`Overtime multiplier saved (${nextMultiplier}x).`);
      setIsOvertimeModalOpen(false);
    } finally {
      setSavingOvertime(false);
    }
  }, [restaurant?.id, restaurant?.working_hours, overtimeDraft, supabase]);

  const payrollCalculations = useMemo(() => {
    const map: Record<string, PayrollCalculation> = {};
    for (const staff of staffList) {
      const rawInput = salaryInputs[staff.id];
      const parsed =
        rawInput !== undefined && rawInput.trim() !== ''
          ? Number(rawInput)
          : Number(staff.monthly_salary ?? 0);
      const safeSalary = Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;

      map[staff.id] = computeStaffPayroll(
        { ...staff, monthly_salary: safeSalary },
        safeSalary,
        daysInMonth,
        attendance,
        overtimeMultiplier,
        dutyHoursPerDay
      );
    }
    return map;
  }, [staffList, salaryInputs, daysInMonth, attendance, overtimeMultiplier, dutyHoursPerDay]);

  const selectedPayroll = useMemo(() => {
    if (!selectedStaffId) return null;
    return payrollCalculations[selectedStaffId] ?? null;
  }, [selectedStaffId, payrollCalculations]);

  const totalNetMonthlyPayroll = useMemo(() => {
    const sum = staffList.reduce((acc, s) => acc + (payrollCalculations[s.id]?.netPay ?? 0), 0);
    return roundMoney(sum);
  }, [staffList, payrollCalculations]);

  const ordersTotals = useMemo(() => {
    let ordersRevenue = 0;
    let tipsTotal = 0;
    for (const o of monthOrders) {
      const amt = Number(o.total_amount ?? 0);
      const tip = Number(o.tip_amount ?? 0);
      if (Number.isFinite(amt) && amt > 0) ordersRevenue += amt;
      if (Number.isFinite(tip) && tip > 0) tipsTotal += tip;
    }
    return {
      ordersRevenue: roundMoney(ordersRevenue),
      tipsTotal: roundMoney(tipsTotal),
      ordersCount: monthOrders.length,
    };
  }, [monthOrders]);

  const pnlSummary = useMemo(() => {
    const totalProfits = ordersTotals.ordersRevenue;
    const rent = parseNonNegative(pnlDraft.rent);
    const electricity = parseNonNegative(pnlDraft.electricity);
    const internet = parseNonNegative(pnlDraft.internet);
    const suppliers = parseNonNegative(pnlDraft.suppliers);
    const customTotal = pnlDraft.customLosses.reduce(
      (acc, x) => acc + parseNonNegative(String(x.amount)),
      0
    );
    const totalLosses = roundMoney(
      totalNetMonthlyPayroll + ordersTotals.tipsTotal + rent + electricity + internet + suppliers + customTotal
    );
    const netProfit = roundMoney(totalProfits - totalLosses);
    return {
      ordersRevenue: ordersTotals.ordersRevenue,
      ordersCount: ordersTotals.ordersCount,
      totalProfits,
      tipsTotal: ordersTotals.tipsTotal,
      rent,
      electricity,
      internet,
      suppliers,
      customLosses: pnlDraft.customLosses,
      totalLosses,
      netProfit,
    };
  }, [pnlDraft, totalNetMonthlyPayroll, ordersTotals]);

  const chartItems = useMemo(() => {
    const base: { label: string; amount: number; tone: 'profit' | 'loss' | 'net' }[] = [
      { label: 'Orders Revenue', amount: pnlSummary.ordersRevenue, tone: 'profit' },
      { label: 'Payroll', amount: totalNetMonthlyPayroll, tone: 'loss' },
      { label: 'Tips', amount: pnlSummary.tipsTotal, tone: 'loss' },
      { label: 'Rent', amount: pnlSummary.rent, tone: 'loss' },
      { label: 'Electricity', amount: pnlSummary.electricity, tone: 'loss' },
      { label: 'Internet', amount: pnlSummary.internet, tone: 'loss' },
      { label: 'Suppliers', amount: pnlSummary.suppliers, tone: 'loss' },
    ];
    for (const item of pnlSummary.customLosses) {
      base.push({ label: item.label, amount: item.amount, tone: 'loss' });
    }
    base.push({ label: 'Net Profit', amount: pnlSummary.netProfit, tone: 'net' });
    return base;
  }, [pnlSummary, totalNetMonthlyPayroll]);

  return (
    <div
      dir={dir}
      lang={DEFAULT_LANGUAGE}
      translate={shouldTranslateWithGoogle ? 'yes' : 'no'}
      suppressHydrationWarning
      className={`${
        theme === 'dark' ? 'dark' : ''
      } min-h-dvh w-full max-w-full overflow-x-clip bg-[rgb(var(--bg))] text-[rgb(var(--fg))] pb-10`}
    >
      <style>{`
        :root { --bg:241 244 249; --panel:255 255 255; --panel-2:244 246 250; --fg:12 15 24; --muted:95 103 118; --line:0 0 0; }
        .dark { --bg:6 8 13; --panel:13 16 25; --panel-2:19 23 36; --fg:244 246 250; --muted:152 161 178; --line:255 255 255; }
      `}</style>

      {/* TOP BAR */}
      <header className="sticky top-0 z-30 bg-[rgb(var(--panel)/0.95)] backdrop-blur-xl border-b border-[rgb(var(--line)/0.1)]">
        <div className="max-w-5xl mx-auto px-3 sm:px-5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href={backHref}
              aria-label="Back to admin dashboard"
              className="w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/50 flex items-center justify-center shrink-0 transition"
            >
              <ArrowLeft className="w-4 h-4 rtl:rotate-180" aria-hidden />
            </Link>
            <div className="w-8 h-8 rounded-xl bg-indigo-600/15 border border-indigo-500/30 flex items-center justify-center shrink-0">
              <Wallet className="w-4 h-4 text-indigo-400" aria-hidden />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-black truncate">Finance</h1>
              <p className="text-[10px] text-[rgb(var(--muted))] truncate notranslate" translate="no">
                {restaurant?.name || 'AIOR OS'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 sm:pb-0 shrink-0">
            {!isBlocked && (
              <SubscriptionBadge
                evaluation={subEval}
                lang={restaurantLang}
                onClick={() => setGraceModalOpen(true)}
              />
            )}

            {!isBlocked && (
              <>
                <button
                  type="button"
                  onClick={() => setActiveTab('overview')}
                  className={`px-2.5 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 whitespace-nowrap ${
                    activeTab === 'overview'
                      ? 'bg-indigo-600 text-white'
                      : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                  }`}
                >
                  Overview
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('payroll')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 whitespace-nowrap ${
                    activeTab === 'payroll'
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                      : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                  }`}
                >
                  <BadgeDollarSign className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span>Staff Payroll</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('pnl')}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 whitespace-nowrap ${
                    activeTab === 'pnl'
                      ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/25'
                      : 'bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span>Profit &amp; Loss</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center cursor-pointer shrink-0"
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden />
              ) : (
                <Moon className="w-4 h-4 text-indigo-500" aria-hidden />
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-3 sm:px-5 pt-4 space-y-3 min-w-0">
        {loading ? (
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-8 flex items-center justify-center gap-2 text-xs font-bold text-[rgb(var(--muted))]">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-500" aria-hidden />
            <span>Loading staff_attendance...</span>
          </div>
        ) : (
          <SubscriptionGate
            restaurant={restaurant}
            paymentHref={paymentHref}
            onLogout={handleLogout}
            loggingOut={loggingOut}
            lockOnSuspended={true}
            graceModalOpen={graceModalOpen}
            onGraceModalChange={setGraceModalOpen}
            dir={dir}
            lang={restaurantLang}
          >
            <div className="space-y-3">
              {/* MONTH, SEARCH, OVERTIME SETTING & TOTAL (HIDDEN IN P&L) */}
              {activeTab !== 'pnl' && (
                <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Calendar className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden />
                      <input
                        id="payroll-month"
                        type="month"
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(e.target.value)}
                        className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-2.5 py-1.5 text-xs font-black tabular-nums"
                      />
                    </div>

                    {activeTab === 'payroll' && (
                      <div className="relative flex-1 min-w-[160px] max-w-xs">
                        <Search
                          className="w-3.5 h-3.5 text-[rgb(var(--muted))] absolute start-3 top-1/2 -translate-y-1/2"
                          aria-hidden
                        />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search staff..."
                          aria-label="Search staff"
                          className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl ps-8 pe-3 py-1.5 text-xs font-semibold focus:outline-none focus:border-indigo-500"
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setOvertimeDraft(String(overtimeMultiplier));
                        setIsOvertimeModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-black bg-indigo-600/15 border border-indigo-500/35 text-indigo-300 hover:bg-indigo-600 hover:text-white transition cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden />
                      <span>Over Time Setting</span>
                      <span className="px-1.5 py-0.5 rounded-md bg-black/25 text-[10px] tabular-nums">
                        {overtimeMultiplier}x
                      </span>
                    </button>
                  </div>

                  <div className="text-start md:text-end shrink-0">
                    <div className="text-[10px] font-bold text-[rgb(var(--muted))] uppercase">
                      Generated Total
                    </div>
                    <div
                      className="text-sm font-black text-emerald-400 tabular-nums notranslate"
                      translate="no"
                    >
                      {totalNetMonthlyPayroll.toFixed(2)} {currency}
                    </div>
                  </div>
                </div>
              )}

              {statusMessage && (
                <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/30 px-3 py-2 text-xs font-semibold text-indigo-300 flex items-center justify-between gap-2">
                  <span>{statusMessage}</span>
                  <button
                    type="button"
                    onClick={() => setStatusMessage(null)}
                    className="text-[11px] underline cursor-pointer shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}

              {activeTab === 'overview' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-[rgb(var(--muted))]">
                      <Users className="w-4 h-4 text-indigo-400" aria-hidden />
                      <span>Active Staff</span>
                    </div>
                    <div className="text-xl font-black mt-1.5 tabular-nums">{staffList.length}</div>
                  </div>
                  <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-[rgb(var(--muted))]">
                      <Receipt className="w-4 h-4 text-emerald-400" aria-hidden />
                      <span>Overtime Rate</span>
                    </div>
                    <div className="text-xl font-black mt-1.5 tabular-nums">{overtimeMultiplier}x</div>
                  </div>
                  <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3.5">
                    <div className="flex items-center gap-2 text-xs font-bold text-[rgb(var(--muted))]">
                      <TrendingUp className="w-4 h-4 text-violet-400" aria-hidden />
                      <span>Net Monthly Payout</span>
                    </div>
                    <div
                      className="text-xl font-black mt-1.5 tabular-nums text-emerald-400 notranslate"
                      translate="no"
                    >
                      {totalNetMonthlyPayroll.toFixed(2)} {currency}
                    </div>
                  </div>
                </div>
              ) : activeTab === 'pnl' ? (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <Calendar className="w-4 h-4 text-indigo-400 shrink-0" aria-hidden />
                      <input
                        id="pnl-month-filter"
                        type="month"
                        aria-label="Filter Profit & Loss by month"
                        value={selectedMonth}
                        onChange={(e) => setSelectedMonth(e.target.value)}
                        className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-2.5 py-1.5 text-xs font-black tabular-nums"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        downloadProfitAndLossPdf({
                          restaurant,
                          month: selectedMonth,
                          dir,
                          ordersRevenue: pnlSummary.ordersRevenue,
                          totalProfits: pnlSummary.totalProfits,
                          payrollTotal: totalNetMonthlyPayroll,
                          tipsTotal: pnlSummary.tipsTotal,
                          rent: pnlSummary.rent,
                          electricity: pnlSummary.electricity,
                          internet: pnlSummary.internet,
                          suppliers: pnlSummary.suppliers,
                          customLosses: pnlSummary.customLosses,
                          totalLosses: pnlSummary.totalLosses,
                          netProfit: pnlSummary.netProfit,
                        })
                      }
                      className="h-8 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden />
                      <span>Download P&amp;L</span>
                    </button>
                  </div>

                  {/* PROFITS */}
                  <div className="bg-[rgb(var(--panel))] border border-emerald-500/25 rounded-2xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-emerald-400">
                        <TrendingUp className="w-4 h-4" aria-hidden />
                        <h3 className="text-xs font-black uppercase">Profits</h3>
                      </div>
                      <span className="text-xs font-black text-emerald-400 tabular-nums notranslate" translate="no">
                        {pnlSummary.totalProfits.toFixed(2)} {currency}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-[rgb(var(--panel-2))] rounded-lg px-3 py-1.5 text-xs">
                      <span className="font-bold">Orders ({pnlSummary.ordersCount})</span>
                      <span className="font-black text-emerald-400 tabular-nums notranslate" translate="no">
                        {pnlSummary.ordersRevenue.toFixed(2)} {currency}
                      </span>
                    </div>
                  </div>

                  {/* LOSSES */}
                  <div className="bg-[rgb(var(--panel))] border border-rose-500/25 rounded-2xl p-3.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-rose-400">
                        <TrendingDown className="w-4 h-4" aria-hidden />
                        <h3 className="text-xs font-black uppercase">Losses</h3>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black text-rose-400 tabular-nums notranslate" translate="no">
                          {pnlSummary.totalLosses.toFixed(2)} {currency}
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsAddLossModalOpen(true)}
                          className="h-7 px-2.5 rounded-lg bg-rose-600/15 border border-rose-500/35 text-rose-300 hover:bg-rose-600 hover:text-white text-[11px] font-black inline-flex items-center gap-1 cursor-pointer transition shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden />
                          <span>Add</span>
                        </button>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-[rgb(var(--panel-2))] rounded-lg px-3 py-1.5 text-xs">
                      <span className="font-bold">Payroll</span>
                      <span className="font-black text-indigo-300 tabular-nums notranslate" translate="no">
                        {totalNetMonthlyPayroll.toFixed(2)} {currency}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 bg-[rgb(var(--panel-2))] rounded-lg px-3 py-1.5 text-xs">
                      <span className="font-bold">Tips</span>
                      <span className="font-black text-amber-300 tabular-nums notranslate" translate="no">
                        {pnlSummary.tipsTotal.toFixed(2)} {currency}
                      </span>
                    </div>

                    {(
                      [
                        ['rent', 'Rent'],
                        ['electricity', 'Electricity'],
                        ['internet', 'Internet'],
                        ['suppliers', 'Suppliers'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key} className="flex items-center justify-between gap-2">
                        <label className="text-xs font-bold text-[rgb(var(--muted))]">{label}</label>
                        <div className="relative w-36 shrink-0">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={pnlDraft[key]}
                            onChange={(e) => persistPnlDraft({ ...pnlDraft, [key]: e.target.value })}
                            className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-lg px-2.5 py-1.5 pe-11 text-xs font-black tabular-nums text-end"
                          />
                          <span className="absolute end-2 top-1/2 -translate-y-1/2 text-[9px] font-bold text-[rgb(var(--muted))]">
                            {currency}
                          </span>
                        </div>
                      </div>
                    ))}

                    {pnlSummary.customLosses.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 bg-[rgb(var(--panel-2))] rounded-lg px-3 py-1.5 text-xs"
                      >
                        <span className="font-bold truncate">{item.label}</span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-black text-rose-300 tabular-nums notranslate" translate="no">
                            {item.amount.toFixed(2)} {currency}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveLossItem(item.id)}
                            aria-label={`Remove ${item.label}`}
                            className="text-[rgb(var(--muted))] hover:text-rose-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <ProfitLossChart
                    items={chartItems}
                    totalProfits={pnlSummary.totalProfits}
                    totalLosses={pnlSummary.totalLosses}
                    netProfit={pnlSummary.netProfit}
                    currency={currency}
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {filteredStaff.length === 0 ? (
                    <div className="col-span-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-6 text-center text-xs font-bold text-[rgb(var(--muted))]">
                      No matching staff members found.
                    </div>
                  ) : (
                    filteredStaff.map((staff) => {
                      const calc =
                        payrollCalculations[staff.id] ??
                        computeStaffPayroll(
                          staff,
                          0,
                          daysInMonth,
                          attendance,
                          overtimeMultiplier,
                          dutyHoursPerDay
                        );
                      const isSavingThis = savingSalaryId === staff.id;

                      return (
                        <div
                          key={staff.id}
                          className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-xl p-3 space-y-2 min-w-0"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <h2 className="text-xs font-black truncate">{staff.full_name}</h2>
                                <span className="px-1.5 py-0.5 rounded-md bg-indigo-500/15 text-indigo-300 text-[9px] font-black uppercase shrink-0">
                                  {staff.role}
                                </span>
                              </div>
                              <p className="text-[10px] text-[rgb(var(--muted))] mt-0.5 tabular-nums">
                                {calc.presentDays}P · {calc.lateDays}L ({calc.totalLateMinutes}m) ·{' '}
                                {calc.absentDays}A · {calc.totalOvertimeMinutes}m OT · {calc.recordedDays}d
                              </p>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => downloadStaffPayrollPdf(calc, restaurant, selectedMonth, dir)}
                                className="h-7 px-2 rounded-lg bg-emerald-600/15 border border-emerald-500/35 text-emerald-400 hover:bg-emerald-600 hover:text-white inline-flex items-center gap-1 text-[10px] font-black transition cursor-pointer"
                              >
                                <FileText className="w-3 h-3" aria-hidden />
                                <span>PDF</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => setSelectedStaffId(staff.id)}
                                className="h-7 px-2 rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 inline-flex items-center gap-1 text-[10px] font-black transition cursor-pointer"
                              >
                                <Eye className="w-3 h-3 text-indigo-400" aria-hidden />
                                <span>View</span>
                              </button>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <div className="flex items-center gap-1.5">
                              <div className="relative w-32">
                                <input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={salaryInputs[staff.id] ?? ''}
                                  onChange={(e) =>
                                    setSalaryInputs((prev) => ({
                                      ...prev,
                                      [staff.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Salary"
                                  aria-label={`Monthly salary for ${staff.full_name}`}
                                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-lg px-2 py-1 pe-10 text-[11px] font-black tabular-nums focus:outline-none focus:border-indigo-500"
                                />
                                <span
                                  className="absolute end-2 top-1/2 -translate-y-1/2 text-[9px] font-black text-[rgb(var(--muted))] notranslate"
                                  translate="no"
                                >
                                  {currency}
                                </span>
                              </div>

                              <button
                                type="button"
                                disabled={isSavingThis}
                                onClick={() =>
                                  persistStaffSalary(
                                    staff.id,
                                    Math.max(0, Number(salaryInputs[staff.id] ?? 0) || 0)
                                  )
                                }
                                className="h-7 px-2.5 rounded-lg bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-[10px] font-black inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
                              >
                                {isSavingThis ? (
                                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden />
                                ) : (
                                  <Save className="w-3 h-3 text-indigo-400" aria-hidden />
                                )}
                                <span>Save</span>
                              </button>
                            </div>

                            <span className="font-black text-[11px] text-emerald-400 tabular-nums notranslate" translate="no">
                              Net: {calc.netPay.toFixed(2)} {currency}
                            </span>
                          </div>

                          <div className="pt-1 border-t border-[rgb(var(--line)/0.08)] text-[10px] text-[rgb(var(--muted))] tabular-nums">
                            A:-{calc.absenceDeduction.toFixed(2)} · L:-{calc.lateDeduction.toFixed(2)} · OT:+
                            {calc.overtimePay.toFixed(2)} ({calc.overtimeMultiplier}x)
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </SubscriptionGate>
        )}
      </main>

      {/* ADD LOSS MODAL */}
      {isAddLossModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsAddLossModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl overflow-hidden max-h-[85dvh] overflow-y-auto"
          >
            <div className="p-4 border-b border-[rgb(var(--line)/0.1)] flex items-center justify-between">
              <h2 className="text-sm font-black">Add Loss</h2>
              <button
                type="button"
                onClick={() => setIsAddLossModalOpen(false)}
                className="w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  Expense Name
                </label>
                <input
                  type="text"
                  value={newLossLabel}
                  onChange={(e) => setNewLossLabel(e.target.value)}
                  placeholder="e.g. Gas, Maintenance"
                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  Amount ({currency})
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={newLossAmount}
                  onChange={(e) => setNewLossAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs font-black tabular-nums"
                />
              </div>
              <button
                type="button"
                onClick={handleSaveNewLossItem}
                className="w-full h-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" aria-hidden />
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OVER TIME SETTINGS MODAL */}
      {isOvertimeModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsOvertimeModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="overtime-modal-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl overflow-hidden max-h-[85dvh] overflow-y-auto"
          >
            <div className="p-4 border-b border-[rgb(var(--line)/0.1)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-indigo-400" aria-hidden />
                <h2 id="overtime-modal-title" className="text-sm font-black">
                  Over Time Setting
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsOvertimeModalOpen(false)}
                aria-label="Close overtime settings"
                className="w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <p className="text-xs text-[rgb(var(--muted))] leading-relaxed">
                إذا كان لدى الموظف ساعات إضافية (Overtime)، فما هو المعامل الذي يُحتسب به الأجر
                الإضافي لمطعمك؟
              </p>

              <div className="flex flex-wrap gap-1.5">
                {PRESET_MULTIPLIERS.map((preset) => {
                  const active = Number(overtimeDraft) === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setOvertimeDraft(String(preset))}
                      className={`px-3 py-1.5 rounded-xl text-xs font-black border transition cursor-pointer tabular-nums ${
                        active
                          ? 'bg-indigo-600 text-white border-indigo-500'
                          : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.14)] text-[rgb(var(--fg))] hover:border-indigo-500/40'
                      }`}
                    >
                      {preset}x
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="overtime-multiplier-input"
                  className="block text-[11px] font-black text-[rgb(var(--muted))]"
                >
                  Overtime Multiplier (e.g. 1.5, 2)
                </label>
                <input
                  id="overtime-multiplier-input"
                  type="number"
                  min="0.1"
                  max="10"
                  step="0.05"
                  value={overtimeDraft}
                  onChange={(e) => setOvertimeDraft(e.target.value)}
                  className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-sm font-black tabular-nums focus:outline-none focus:border-indigo-500"
                />
              </div>

              <button
                type="button"
                disabled={savingOvertime}
                onClick={handleSaveOvertimeSettings}
                className="w-full h-10 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-50"
              >
                {savingOvertime ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                ) : (
                  <Save className="w-4 h-4" aria-hidden />
                )}
                <span>Save Overtime Settings</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAYROLL BREAKDOWN MODAL */}
      {selectedPayroll && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setSelectedStaffId(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-t-3xl sm:rounded-3xl max-h-[88dvh] flex flex-col overflow-hidden"
          >
            <div className="p-4 border-b border-[rgb(var(--line)/0.1)] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-black truncate">
                  {selectedPayroll.staff.full_name} — {selectedMonth}
                </h2>
                <p
                  className="text-[11px] text-emerald-400 font-black tabular-nums notranslate"
                  translate="no"
                >
                  Net Pay: {selectedPayroll.netPay.toFixed(2)} {currency} · {selectedPayroll.recordedDays}{' '}
                  attendance days · {selectedPayroll.workHoursPerDay}h/d · OT{' '}
                  {selectedPayroll.overtimeMultiplier}x
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    downloadStaffPayrollPdf(selectedPayroll, restaurant, selectedMonth, dir)
                  }
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-black inline-flex items-center gap-1 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden />
                  <span>Download Payroll</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedStaffId(null)}
                  aria-label="Close breakdown"
                  className="w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>
              </div>
            </div>

            <div className="p-3 grid grid-cols-2 sm:grid-cols-4 gap-2 border-b border-[rgb(var(--line)/0.08)] text-[11px]">
              <div className="bg-[rgb(var(--panel-2))] rounded-xl p-2.5">
                <div className="text-[rgb(var(--muted))] flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden />
                  <span>Present</span>
                </div>
                <div className="font-black mt-0.5 tabular-nums">{selectedPayroll.presentDays}</div>
              </div>
              <div className="bg-[rgb(var(--panel-2))] rounded-xl p-2.5">
                <div className="text-[rgb(var(--muted))] flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-400" aria-hidden />
                  <span>Late Min</span>
                </div>
                <div className="font-black mt-0.5 tabular-nums">
                  {selectedPayroll.totalLateMinutes}m
                </div>
              </div>
              <div className="bg-[rgb(var(--panel-2))] rounded-xl p-2.5">
                <div className="text-[rgb(var(--muted))] flex items-center gap-1">
                  <XCircle className="w-3.5 h-3.5 text-rose-400" aria-hidden />
                  <span>Absent</span>
                </div>
                <div className="font-black mt-0.5 tabular-nums">{selectedPayroll.absentDays}</div>
              </div>
              <div className="bg-[rgb(var(--panel-2))] rounded-xl p-2.5">
                <div className="text-[rgb(var(--muted))] flex items-center gap-1">
                  <Palmtree className="w-3.5 h-3.5 text-sky-400" aria-hidden />
                  <span>Overtime</span>
                </div>
                <div className="font-black mt-0.5 tabular-nums">
                  {selectedPayroll.totalOvertimeMinutes}m
                </div>
              </div>
            </div>

            <div className="p-3 overflow-y-auto space-y-2 flex-1">
              {selectedPayroll.days.length === 0 ? (
                <div className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] rounded-xl p-6 text-center text-xs font-bold text-[rgb(var(--muted))]">
                  No attendance records found in staff_attendance for {selectedMonth}.
                </div>
              ) : (
                selectedPayroll.days.map((d) => (
                  <div
                    key={d.id}
                    className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-black tabular-nums">
                        {d.dayLabel} · {d.date}
                      </div>
                      <div className="text-[10px] text-[rgb(var(--muted))] flex flex-wrap items-center gap-2 mt-0.5 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <FileCheck2 className="w-3 h-3" aria-hidden />
                          In: {d.checkIn || '--'} · Out: {d.checkOut || '--'}
                        </span>
                        {d.lateMinutes > 0 && (
                          <span className="text-amber-300">Late: {d.lateMinutes}m</span>
                        )}
                        {d.overtimeMinutes > 0 && (
                          <span className="text-emerald-400">OT: {d.overtimeMinutes}m</span>
                        )}
                        {d.notes && <span className="truncate max-w-[200px]">{d.notes}</span>}
                      </div>
                    </div>
                    <StatusBadge status={d.status} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}