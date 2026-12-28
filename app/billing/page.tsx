'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useDeferredValue,
} from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { useRouter } from 'next/navigation';
import {
  Search,
  Save,
  MessageSquareWarning,
  BadgeCheck,
  CheckCircle2,
  AlertTriangle,
  Ban,
  Loader2,
  Image as ImageIcon,
  ShieldCheck,
  LogOut,
  RefreshCw,
  Building2,
  ArrowRight,
  X,
  Mail,
  Copy,
  Check,
  Eye,
  Clock,
} from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase/client';
import {
  performFullSessionCleanupAndLogout,
  buildHomeRedirectUrl,
} from '@/lib/session-idle-guard';

type SubscriptionStatus = 'paid' | 'unpaid' | 'suspended';
type StatusFilterValue = 'all' | SubscriptionStatus | 'grace';

const PLATFORM_OWNER_RESTAURANT_ID = 'ae98b6f1-01d6-4e2f-8726-7c569ff81509';
const PROOF_BUCKET = 'payment-proofs';
const MEDIA_BUCKET = 'restaurant-media';

interface RestaurantBillingRow {
  id: string;
  owner_id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  country_code: string;
  currency_code: string;
  timezone: string;
  is_active: boolean;
  whatsapp_phone: string | null;
  preferred_language: string;
  subscription_status: SubscriptionStatus;
  subscription_expires_at: string | null;
  grace_period_started_at: string | null;
  delivery_platform_url: string | null;
  payment_proof_url: string | null;
  owner_email: string | null;
}

interface BillingDraftState {
  subscription_status: SubscriptionStatus;
  is_active: boolean;
  subscription_expires_at: string;
  grace_period_started_at: string;
  whatsapp_phone: string;
}

const OWNER_EMAILS = new Set(
  (process.env.NEXT_PUBLIC_AIOR_OWNER_EMAIL ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean)
);

function getCalendarDayKeyInTimezone(
  dateInput: Date | string,
  timeZone?: string | null
): string | null {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  if (Number.isNaN(date.getTime())) return null;

  const safeTz =
    typeof timeZone === 'string' && timeZone.trim().length > 0
      ? timeZone.trim()
      : 'Africa/Casablanca';

  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: safeTz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);

    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) return `${year}-${month}-${day}`;
  } catch {
    // Fallback to UTC
  }
  return date.toISOString().slice(0, 10);
}

function isInGracePeriod(
  expiresAt: string | null | undefined,
  graceStartedAt: string | null | undefined,
  timeZone: string | null | undefined
): boolean {
  if (!expiresAt?.trim()) return false;

  const todayKey = getCalendarDayKeyInTimezone(new Date(), timeZone);
  const expiresKey = getCalendarDayKeyInTimezone(expiresAt, timeZone);
  if (!todayKey || !expiresKey) return false;

  if (todayKey < expiresKey) return false;

  if (graceStartedAt?.trim()) {
    const graceKey = getCalendarDayKeyInTimezone(graceStartedAt, timeZone);
    if (graceKey && todayKey > graceKey) return false;
  }

  return true;
}

function isPastGraceStart(
  graceStartedAt: string | null | undefined,
  timeZone: string | null | undefined
): boolean {
  if (!graceStartedAt?.trim()) return false;

  const todayKey = getCalendarDayKeyInTimezone(new Date(), timeZone);
  const graceKey = getCalendarDayKeyInTimezone(graceStartedAt, timeZone);
  if (!todayKey || !graceKey) return false;

  return todayKey >= graceKey;
}

function getHourInTimezone(timezone: string | null | undefined): number {
  const tz = timezone?.trim() || 'Africa/Casablanca';
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      hour12: false,
      timeZone: tz,
    }).format(new Date());
    const parsed = Number.parseInt(hourStr, 10);
    if (!Number.isNaN(parsed)) return parsed % 24;
  } catch {
    // Fallback to device clock
  }
  return new Date().getHours();
}

function getGreetingByTimezone(timezone: string | null | undefined): string {
  const hour = getHourInTimezone(timezone);
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function formatExpirationDate(isoOrDate: string | null | undefined): string {
  if (!isoOrDate?.trim()) return '—';
  const raw = isoOrDate.trim();
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw)
    ? new Date(`${raw}T00:00:00.000Z`)
    : new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;

  try {
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    return parsed.toISOString().slice(0, 10);
  }
}

function buildReminderMessage(
  restaurantName: string,
  status: SubscriptionStatus
): string {
  const note =
    status === 'suspended'
      ? 'Please note your account is currently suspended until payment is settled.'
      : 'Please complete your payment and share the transfer receipt soon to avoid service interruption.';

  return [
    `Hello ${restaurantName} team,`,
    'We are All in One Restaurant Platform (AIOR).',
    "This is a polite reminder that this month's subscription has not been paid yet.",
    note,
    'Thank you for working with us.',
  ].join('\n');
}

function buildPaymentUpdatedMessage(
  restaurantName: string,
  expiresAtRaw: string | null | undefined,
  timezone: string | null | undefined
): string {
  const greeting = getGreetingByTimezone(timezone);
  const formattedDate = formatExpirationDate(expiresAtRaw);

  return [
    `${greeting}, ${restaurantName}`,
    'This is AIOR team',
    'Thank you for your payment',
    `Your next payment is ${formattedDate}`,
    'Please download your invoice from your dashboard',
    'Regards',
  ].join('\n');
}

function buildWhatsAppUrl(phoneDigits: string, message: string): string {
  return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
}

function extractStorageBucketAndPath(
  rawUrl: string
): { bucket: string; path: string } | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    const normalized = trimmed.replace(/^\/+/, '');
    if (normalized.startsWith(`${PROOF_BUCKET}/`)) {
      return {
        bucket: PROOF_BUCKET,
        path: normalized.slice(PROOF_BUCKET.length + 1),
      };
    }
    if (normalized.startsWith(`${MEDIA_BUCKET}/`)) {
      return {
        bucket: MEDIA_BUCKET,
        path: normalized.slice(MEDIA_BUCKET.length + 1),
      };
    }
    return { bucket: PROOF_BUCKET, path: normalized };
  }

  try {
    const parsed = new URL(trimmed);
    const match = parsed.pathname.match(
      /\/storage\/v1\/object\/(?:public|sign|authenticated)\/([^/]+)\/(.+)$/
    );
    if (!match) return null;
    return {
      bucket: decodeURIComponent(match[1]),
      path: decodeURIComponent(match[2]),
    };
  } catch {
    return null;
  }
}

async function resolvePaymentProofUrl(
  rawUrl: string | null | undefined,
  supabase: SupabaseClient | null
): Promise<string | null> {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();

  const storageRef = extractStorageBucketAndPath(trimmed);
  if (supabase && storageRef?.bucket === PROOF_BUCKET) {
    const { data, error } = await supabase.storage
      .from(PROOF_BUCKET)
      .createSignedUrl(storageRef.path, 60 * 60);
    if (!error && data?.signedUrl) return data.signedUrl;
  }

  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }

  if (!supabase || !storageRef) return null;
  const { data } = supabase.storage
    .from(storageRef.bucket)
    .getPublicUrl(storageRef.path);
  return data?.publicUrl || null;
}

function normalizePhoneForWhatsApp(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw.replace(/[^\d]/g, '');
}

function toDateInputValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

function StatusBadge({ status }: { status: SubscriptionStatus }) {
  if (status === 'paid') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border bg-emerald-500/15 text-emerald-300 border-emerald-500/30 shrink-0">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Paid
      </span>
    );
  }
  if (status === 'unpaid') {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border bg-amber-500/15 text-amber-300 border-amber-500/30 shrink-0">
        <AlertTriangle className="w-3.5 h-3.5" />
        Unpaid
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full border bg-rose-500/15 text-rose-300 border-rose-500/30 shrink-0">
      <Ban className="w-3.5 h-3.5" />
      Suspended
    </span>
  );
}

export default function BillingPage() {
  const router = useRouter();
  const supabase = useMemo(() => getSupabaseClient(), []);

  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authorized, setAuthorized] = useState(false);

  const [loading, setLoading] = useState(true);
  const [loggingOut, setLoggingOut] = useState(false);
  const [restaurants, setRestaurants] = useState<RestaurantBillingRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, BillingDraftState>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [activeManageId, setActiveManageId] = useState<string | null>(null);

  const [proofViewerRow, setProofViewerRow] =
    useState<RestaurantBillingRow | null>(null);
  const [proofViewerUrl, setProofViewerUrl] = useState<string | null>(null);
  const [proofViewerLoading, setProofViewerLoading] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search);
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('all');

  const hydrateDrafts = useCallback((rows: RestaurantBillingRow[]) => {
    const next: Record<string, BillingDraftState> = {};
    for (const r of rows) {
      next[r.id] = {
        subscription_status: r.subscription_status,
        is_active: r.is_active,
        subscription_expires_at: toDateInputValue(r.subscription_expires_at),
        grace_period_started_at: toDateInputValue(r.grace_period_started_at),
        whatsapp_phone: r.whatsapp_phone ?? '',
      };
    }
    setDrafts(next);
  }, []);

  const loadRestaurants = useCallback(async () => {
    if (!supabase) return;

    setLoading(true);
    setFeedback(null);

    try {
      const { data, error } = await supabase
        .from('restaurants')
        .select(
          'id, owner_id, slug, name, logo_url, country_code, currency_code, timezone, is_active, whatsapp_phone, preferred_language, subscription_status, subscription_expires_at, grace_period_started_at, delivery_platform_url, payment_proof_url'
        )
        .neq('id', PLATFORM_OWNER_RESTAURANT_ID)
        .order('created_at', { ascending: false });

      if (error) {
        setFeedback({ type: 'error', text: error.message });
        return;
      }

      const baseRows = (
        (data ?? []) as Omit<RestaurantBillingRow, 'owner_email'>[]
      ).filter((r) => r.id !== PLATFORM_OWNER_RESTAURANT_ID);

      const ownerIds = Array.from(
        new Set(baseRows.map((r) => r.owner_id).filter(Boolean))
      );
      const emailByOwnerId = new Map<string, string | null>();

      if (ownerIds.length > 0) {
        const { data: profilesData } = await supabase
          .from('profiles')
          .select('id, email')
          .in('id', ownerIds);

        for (const p of (profilesData ?? []) as {
          id: string;
          email: string | null;
        }[]) {
          emailByOwnerId.set(p.id, p.email?.trim() || null);
        }
      }

      const rows: RestaurantBillingRow[] = baseRows.map((r) => ({
        ...r,
        timezone: r.timezone || 'Africa/Casablanca',
        owner_email: emailByOwnerId.get(r.owner_id) ?? null,
      }));

      setRestaurants(rows);
      hydrateDrafts(rows);
    } finally {
      setLoading(false);
    }
  }, [hydrateDrafts, supabase]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!supabase) {
        setCheckingAuth(false);
        return;
      }

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.replace('/');
        return;
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('email, account_type')
        .eq('id', user.id)
        .limit(1)
        .maybeSingle();

      const emailLower = (profile?.email ?? user.email ?? '').toLowerCase();
      const isOwner =
        profile?.account_type === 'AIOR_Owner' ||
        (OWNER_EMAILS.size > 0 && OWNER_EMAILS.has(emailLower));

      if (!active) return;

      if (!isOwner) {
        router.replace('/');
        return;
      }

      setAuthorized(true);
      setCheckingAuth(false);
      await loadRestaurants();
    })();

    return () => {
      active = false;
    };
  }, [router, supabase, loadRestaurants]);

  useEffect(() => {
    if (!activeManageId && !proofViewerRow) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (proofViewerRow) {
          setProofViewerRow(null);
          setProofViewerUrl(null);
        } else {
          setActiveManageId(null);
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [activeManageId, proofViewerRow]);

  const closeProofViewer = useCallback(() => {
    setProofViewerRow(null);
    setProofViewerUrl(null);
  }, []);

  const handleOpenProofViewer = useCallback(
    async (row: RestaurantBillingRow) => {
      setProofViewerRow(row);
      setProofViewerUrl(null);

      const rawProof = row.payment_proof_url?.trim();
      if (!rawProof) {
        setProofViewerLoading(false);
        return;
      }

      setProofViewerLoading(true);
      try {
        const resolved = await resolvePaymentProofUrl(rawProof, supabase);
        setProofViewerUrl(resolved);
      } finally {
        setProofViewerLoading(false);
      }
    },
    [supabase]
  );

  const handleCopyEmail = useCallback(async (row: RestaurantBillingRow) => {
    if (!row.owner_email) return;
    try {
      await navigator.clipboard.writeText(row.owner_email);
      setCopiedId(row.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === row.id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard API unavailable
    }
  }, []);

  const updateDraft = useCallback(
    (id: string, patch: Partial<BillingDraftState>) => {
      setDrafts((prev) => ({
        ...prev,
        [id]: {
          ...prev[id],
          ...patch,
        },
      }));
    },
    []
  );

  const handleSave = useCallback(
    async (row: RestaurantBillingRow) => {
      const draft = drafts[row.id];
      if (!supabase || !draft) return;

      setSavingId(row.id);
      setFeedback(null);

      try {
        const expiresIso = draft.subscription_expires_at
          ? new Date(
              `${draft.subscription_expires_at}T23:59:59.000Z`
            ).toISOString()
          : null;

        const graceStartedIso = draft.grace_period_started_at
          ? new Date(
              `${draft.grace_period_started_at}T00:00:00.000Z`
            ).toISOString()
          : null;

        const isNowPaid = draft.subscription_status === 'paid';
        const payload: Record<string, unknown> = {
          subscription_status: draft.subscription_status,
          is_active: draft.is_active,
          whatsapp_phone: draft.whatsapp_phone.trim() || null,
          subscription_expires_at: expiresIso,
          grace_period_started_at: graceStartedIso,
        };

        if (isNowPaid) {
          payload.payment_proof_url = null;
        }

        const { error } = await supabase
          .from('restaurants')
          .update(payload)
          .eq('id', row.id);

        if (error) {
          setFeedback({ type: 'error', text: error.message });
          return;
        }

        if (isNowPaid && row.payment_proof_url) {
          const storageRef = extractStorageBucketAndPath(row.payment_proof_url);
          if (storageRef?.bucket === PROOF_BUCKET) {
            await supabase.storage.from(PROOF_BUCKET).remove([storageRef.path]);
          }
        }

        const nextProofUrl = isNowPaid ? null : row.payment_proof_url;

        setRestaurants((prev) =>
          prev.map((item) =>
            item.id === row.id
              ? {
                  ...item,
                  subscription_status: draft.subscription_status,
                  is_active: draft.is_active,
                  whatsapp_phone: draft.whatsapp_phone.trim() || null,
                  subscription_expires_at: expiresIso,
                  grace_period_started_at: graceStartedIso,
                  payment_proof_url: nextProofUrl,
                }
              : item
          )
        );

        if (proofViewerRow?.id === row.id && isNowPaid) {
          setProofViewerRow((prev) =>
            prev ? { ...prev, payment_proof_url: null } : prev
          );
          setProofViewerUrl(null);
        }

        setFeedback({
          type: 'success',
          text: `Saved subscription status and billing details for "${row.name}".`,
        });
      } finally {
        setSavingId(null);
      }
    },
    [drafts, proofViewerRow?.id, supabase]
  );

  const openWhatsAppForRow = useCallback(
    (row: RestaurantBillingRow, mode: 'remind' | 'payment') => {
      const draft = drafts[row.id];
      const phone = normalizePhoneForWhatsApp(
        draft?.whatsapp_phone ?? row.whatsapp_phone
      );

      if (!phone) {
        setFeedback({
          type: 'error',
          text: `"${row.name}" does not have a valid WhatsApp number.`,
        });
        return;
      }

      const message =
        mode === 'remind'
          ? buildReminderMessage(
              row.name,
              draft?.subscription_status ?? row.subscription_status
            )
          : buildPaymentUpdatedMessage(
              row.name,
              draft?.subscription_expires_at || row.subscription_expires_at,
              row.timezone
            );

      window.open(
        buildWhatsAppUrl(phone, message),
        '_blank',
        'noopener,noreferrer'
      );
    },
    [drafts]
  );

  const handleLogout = useCallback(async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await performFullSessionCleanupAndLogout(
        supabase,
        buildHomeRedirectUrl('logout'),
        { skipStaffRoutes: false }
      );
    } finally {
      setLoggingOut(false);
    }
  }, [loggingOut, supabase]);

  const counts = useMemo(() => {
    let paid = 0;
    let unpaid = 0;
    let suspended = 0;
    let grace = 0;
    for (const r of restaurants) {
      const draft = drafts[r.id];
      const st = draft?.subscription_status ?? r.subscription_status;
      if (st === 'paid') paid++;
      else if (st === 'unpaid') unpaid++;
      else if (st === 'suspended') suspended++;

      const expiresAt =
        draft?.subscription_expires_at || r.subscription_expires_at;
      const graceStarted =
        draft?.grace_period_started_at || r.grace_period_started_at;
      if (isInGracePeriod(expiresAt, graceStarted, r.timezone)) {
        grace++;
      }
    }
    return { grace, paid, unpaid, suspended };
  }, [restaurants, drafts]);

  const filteredRestaurants = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const list = restaurants.filter((r) => {
      if (r.id === PLATFORM_OWNER_RESTAURANT_ID) return false;
      const draft = drafts[r.id];
      const status = draft?.subscription_status ?? r.subscription_status;

      if (statusFilter === 'grace') {
        const expiresAt =
          draft?.subscription_expires_at || r.subscription_expires_at;
        const graceStarted =
          draft?.grace_period_started_at || r.grace_period_started_at;
        if (!isInGracePeriod(expiresAt, graceStarted, r.timezone)) {
          return false;
        }
      } else if (statusFilter !== 'all' && status !== statusFilter) {
        return false;
      }

      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.owner_email ?? '').toLowerCase().includes(q) ||
        (r.whatsapp_phone ?? '').toLowerCase().includes(q) ||
        r.country_code.toLowerCase().includes(q)
      );
    });

    return list.sort((a, b) => {
      const draftA = drafts[a.id];
      const draftB = drafts[b.id];
      const alertA = isPastGraceStart(
        draftA?.grace_period_started_at || a.grace_period_started_at,
        a.timezone
      )
        ? 1
        : 0;
      const alertB = isPastGraceStart(
        draftB?.grace_period_started_at || b.grace_period_started_at,
        b.timezone
      )
        ? 1
        : 0;
      return alertB - alertA;
    });
  }, [restaurants, drafts, deferredSearch, statusFilter]);

  const activeManageRow = useMemo(
    () =>
      activeManageId
        ? restaurants.find((r) => r.id === activeManageId) ?? null
        : null,
    [restaurants, activeManageId]
  );

  const activeManageDraft = activeManageRow
    ? drafts[activeManageRow.id]
    : undefined;

  if (checkingAuth) {
    return (
      <div className="min-h-dvh bg-slate-950 text-slate-100 flex items-center justify-center gap-2 text-sm px-4 text-center">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-400 shrink-0" />
        <span>Verifying platform owner permissions...</span>
      </div>
    );
  }

  if (!authorized) return null;

  return (
    <div className="min-h-dvh bg-slate-950 text-slate-100 overflow-x-clip">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-950/95 backdrop-blur-xl">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-indigo-400" />
            </div>
            <h1 className="text-xs sm:text-base font-black truncate">
              Subscriptions &amp; Billing
            </h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadRestaurants()}
              className="px-2.5 sm:px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <button
              type="button"
              disabled={loggingOut}
              onClick={() => void handleLogout()}
              className="px-2.5 sm:px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition disabled:opacity-60"
            >
              {loggingOut ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <LogOut className="w-3.5 h-3.5" />
              )}
              <span>Logout</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
          <div className="rounded-2xl bg-indigo-500/10 border border-indigo-500/30 px-3 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2 min-w-0">
            <span className="text-xs font-bold text-indigo-300 truncate flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              Grace Period
            </span>
            <span className="text-base sm:text-xl font-black text-indigo-300 tabular-nums shrink-0">
              {counts.grace}
            </span>
          </div>
          <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/30 px-3 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2 min-w-0">
            <span className="text-xs font-bold text-emerald-300 truncate">
              Paid
            </span>
            <span className="text-base sm:text-xl font-black text-emerald-400 tabular-nums shrink-0">
              {counts.paid}
            </span>
          </div>
          <div className="rounded-2xl bg-amber-500/10 border border-amber-500/30 px-3 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2 min-w-0">
            <span className="text-xs font-bold text-amber-300 truncate">
              Unpaid
            </span>
            <span className="text-base sm:text-xl font-black text-amber-400 tabular-nums shrink-0">
              {counts.unpaid}
            </span>
          </div>
          <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 px-3 py-2.5 sm:px-4 sm:py-3 flex items-center justify-between gap-2 min-w-0">
            <span className="text-xs font-bold text-rose-300 truncate">
              Suspended
            </span>
            <span className="text-base sm:text-xl font-black text-rose-400 tabular-nums shrink-0">
              {counts.suspended}
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by restaurant name, email, WhatsApp, or country code..."
              className="w-full rounded-xl bg-slate-900 border border-slate-800 ps-10 pe-4 py-2.5 text-sm focus:outline-none focus:border-indigo-500"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilterValue)}
            className="w-full sm:w-auto rounded-xl bg-slate-900 border border-slate-800 px-4 py-2.5 text-sm font-bold focus:outline-none focus:border-indigo-500 shrink-0"
          >
            <option value="all">All Statuses</option>
            <option value="grace">In Grace Period</option>
            <option value="paid">Paid</option>
            <option value="unpaid">Unpaid</option>
            <option value="suspended">Suspended</option>
          </select>
        </div>

        {feedback && (
          <div
            role="status"
            className={`rounded-2xl border px-4 py-3 text-sm font-semibold flex items-center gap-2 ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/10 border-rose-500/30 text-rose-300'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span className="break-words">{feedback.text}</span>
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-16 gap-2 text-slate-400 text-sm">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
            <span>Loading restaurants...</span>
          </div>
        ) : filteredRestaurants.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
            No restaurants match your filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {filteredRestaurants.map((row) => {
              const draft = drafts[row.id];
              if (!draft) return null;
              const isEmailCopied = copiedId === row.id;
              const isLockAlert = isPastGraceStart(
                draft.grace_period_started_at || row.grace_period_started_at,
                row.timezone
              );

              return (
                <article
                  key={row.id}
                  className={`rounded-2xl border p-4 flex items-center justify-between gap-3 min-w-0 transition ${
                    isLockAlert
                      ? 'border-rose-500/80 bg-rose-950/35 shadow-lg shadow-rose-950/30'
                      : 'border-slate-800 bg-slate-900/80'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {row.logo_url ? (
                      <img
                        src={row.logo_url}
                        alt={row.name}
                        loading="lazy"
                        className="w-12 h-12 rounded-xl object-cover border border-slate-700 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                        <Building2 className="w-6 h-6 text-slate-400" />
                      </div>
                    )}

                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h2 className="text-sm sm:text-base font-black truncate">
                          {row.name}
                        </h2>
                        <StatusBadge status={draft.subscription_status} />
                        <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 shrink-0">
                          {row.preferred_language || 'en'}
                        </span>
                      </div>

                      <p className="text-xs text-slate-400 truncate">
                        WhatsApp:{' '}
                        <span dir="ltr" className="text-slate-200">
                          {draft.whatsapp_phone || 'Not set'}
                        </span>
                      </p>

                      <div className="flex items-center gap-1.5 text-xs text-slate-400 min-w-0">
                        <Mail className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                        <span
                          dir="ltr"
                          className="text-slate-200 font-medium truncate"
                        >
                          {row.owner_email || 'Not set'}
                        </span>
                        {row.owner_email && (
                          <button
                            type="button"
                            onClick={() => void handleCopyEmail(row)}
                            aria-label="Copy email"
                            title={isEmailCopied ? 'Copied' : 'Copy email'}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-[11px] font-bold text-slate-200 shrink-0 cursor-pointer transition"
                          >
                            {isEmailCopied ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-400" />
                                <span className="text-emerald-300">Copied</span>
                              </>
                            ) : (
                              <Copy className="w-3 h-3 text-slate-300" />
                            )}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveManageId(row.id)}
                    aria-label={`View & manage billing — ${row.name}`}
                    title="View & manage billing"
                    className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl border flex items-center justify-center shrink-0 cursor-pointer transition ${
                      isLockAlert
                        ? 'bg-rose-600/30 hover:bg-rose-600/45 border-rose-400/60 text-rose-100'
                        : 'bg-indigo-600/20 hover:bg-indigo-600/35 border-indigo-500/40 text-indigo-300'
                    }`}
                  >
                    <Eye className="w-5 h-5" />
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </main>

      {activeManageRow && activeManageDraft && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveManageId(null)}
          className="fixed inset-0 z-40 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-3xl border border-slate-700 bg-slate-900 p-4 sm:p-6 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                {activeManageRow.logo_url ? (
                  <img
                    src={activeManageRow.logo_url}
                    alt={activeManageRow.name}
                    className="w-11 h-11 rounded-xl object-cover border border-slate-700 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5 text-slate-400" />
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-sm sm:text-base font-black truncate">
                    {activeManageRow.name}
                  </h2>
                  <p className="text-xs text-slate-400 truncate" dir="ltr">
                    {activeManageDraft.whatsapp_phone || 'Not set'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                aria-label="Close"
                onClick={() => setActiveManageId(null)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  Subscription Status
                </label>
                <select
                  value={activeManageDraft.subscription_status}
                  onChange={(e) =>
                    updateDraft(activeManageRow.id, {
                      subscription_status: e.target
                        .value as SubscriptionStatus,
                    })
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs font-bold focus:outline-none focus:border-indigo-500"
                >
                  <option value="paid">Paid</option>
                  <option value="unpaid">Unpaid</option>
                  <option value="suspended">Suspended</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  Subscription Expires At
                </label>
                <input
                  type="date"
                  value={activeManageDraft.subscription_expires_at}
                  onChange={(e) =>
                    updateDraft(activeManageRow.id, {
                      subscription_expires_at: e.target.value,
                    })
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-400 mb-1">
                  Grace Period
                </label>
                <input
                  type="date"
                  value={activeManageDraft.grace_period_started_at}
                  onChange={(e) =>
                    updateDraft(activeManageRow.id, {
                      grace_period_started_at: e.target.value,
                    })
                  }
                  className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="space-y-2 pt-1">
              <button
                type="button"
                onClick={() => void handleOpenProofViewer(activeManageRow)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <ImageIcon className="w-4 h-4 text-indigo-400 shrink-0" />
                <span>Check Payment Proof</span>
              </button>

              <button
                type="button"
                onClick={() => openWhatsAppForRow(activeManageRow, 'remind')}
                className="w-full px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <MessageSquareWarning className="w-4 h-4 shrink-0" />
                <span>Remind restaurant by WhatsApp</span>
              </button>

              <button
                type="button"
                onClick={() => openWhatsAppForRow(activeManageRow, 'payment')}
                className="w-full px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <BadgeCheck className="w-4 h-4 shrink-0" />
                <span>Update restaurant payment</span>
              </button>

              <button
                type="button"
                disabled={savingId === activeManageRow.id}
                onClick={() => void handleSave(activeManageRow)}
                className="w-full px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer transition"
              >
                {savingId === activeManageRow.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4 shrink-0" />
                )}
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {proofViewerRow && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={closeProofViewer}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl border border-slate-700 bg-slate-900 p-4 sm:p-6 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-sm sm:text-base font-black truncate">
                Check Payment Proof — {proofViewerRow.name}
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={closeProofViewer}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {proofViewerLoading ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-950/70 py-14 px-4 flex items-center justify-center gap-2 text-sm text-slate-300">
                <Loader2 className="w-5 h-5 animate-spin text-indigo-400" />
                <span>Loading payment proof image...</span>
              </div>
            ) : proofViewerUrl ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-950 p-2 flex items-center justify-center">
                <img
                  src={proofViewerUrl}
                  alt={`Payment proof for ${proofViewerRow.name}`}
                  className="max-h-[62dvh] w-auto max-w-full rounded-xl object-contain"
                />
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-950/70 py-14 px-4 text-center text-sm text-slate-400">
                No payment proof image is registered for this restaurant.
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={closeProofViewer}
                className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center gap-2 cursor-pointer transition"
              >
                <ArrowRight className="w-4 h-4 rtl:rotate-180" />
                <span>Back</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}