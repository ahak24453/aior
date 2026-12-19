'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  Calendar,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Image as ImageIcon,
  Loader2,
  ArrowLeft,
  Maximize2,
  X,
  RefreshCw,
} from 'lucide-react';

type SubscriptionStatus = 'paid' | 'unpaid' | 'suspended';

interface RestaurantPaymentRow {
  id: string;
  name: string;
  logo_url: string | null;
  subscription_status: SubscriptionStatus;
  subscription_expires_at: string | null;
  grace_period_started_at: string | null;
  last_paid_at: string | null;
  payment_proof_url: string | null;
  preferred_language: string | null;
  is_active: boolean;
}

const STORAGE_BUCKET = 'restaurant-media';
const GRACE_PERIOD_DAYS = 15;

type GlobalWithSupabase = typeof globalThis & {
  __allinone_payment_supabase__?: SupabaseClient;
};

function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const g = globalThis as GlobalWithSupabase;
  if (g.__allinone_payment_supabase__) return g.__allinone_payment_supabase__;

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
  g.__allinone_payment_supabase__ = client;
  return client;
}

function resolveMediaUrl(
  rawUrl: string | null | undefined,
  supabase: SupabaseClient | null
): string | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const trimmed = rawUrl.trim();
  if (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:')
  ) {
    return trimmed;
  }
  if (!supabase) return null;
  const normalizedPath = trimmed
    .replace(/^\/+/, '')
    .replace(new RegExp(`^${STORAGE_BUCKET}/`), '');
  const { data } = supabase.storage
    .from(STORAGE_BUCKET)
    .getPublicUrl(normalizedPath);
  return data?.publicUrl || null;
}

function normalizeStatus(raw: unknown): SubscriptionStatus {
  const val = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (val === 'paid' || val === 'unpaid' || val === 'suspended') return val;
  return 'paid';
}

function computeDueDateInfo(row: RestaurantPaymentRow, locale: string): {
  dueDateLabel: string;
  daysRemaining: number | null;
  isExpired: boolean;
} {
  const msPerDay = 24 * 60 * 60 * 1000;
  let targetMs: number | null = null;

  if (row.subscription_expires_at) {
    const parsed = Date.parse(row.subscription_expires_at);
    if (!Number.isNaN(parsed)) targetMs = parsed;
  } else if (row.grace_period_started_at) {
    const parsed = Date.parse(row.grace_period_started_at);
    if (!Number.isNaN(parsed)) {
      targetMs = parsed + GRACE_PERIOD_DAYS * msPerDay;
    }
  } else if (row.last_paid_at) {
    const parsed = Date.parse(row.last_paid_at);
    if (!Number.isNaN(parsed)) {
      targetMs = parsed + 30 * msPerDay;
    }
  }

  if (targetMs === null) {
    return { dueDateLabel: '—', daysRemaining: null, isExpired: false };
  }

  const diffDays = Math.ceil((targetMs - Date.now()) / msPerDay);
  let dueDateLabel: string;
  try {
    dueDateLabel = new Intl.DateTimeFormat(locale || 'ar', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(targetMs));
  } catch {
    dueDateLabel = new Date(targetMs).toISOString().slice(0, 10);
  }

  return {
    dueDateLabel,
    daysRemaining: diffDays,
    isExpired: Date.now() >= targetMs,
  };
}

export default function AdminRestaurantPaymentPage() {
  const params = useParams<Record<string, string | string[]>>();
  const searchParams = useSearchParams();

  const restaurantId = useMemo(() => {
    const fromParams =
      params?.ID ??
      params?.id ??
      params?.restaurantId ??
      Object.values(params ?? {})[0];
    const val = Array.isArray(fromParams) ? fromParams[0] : fromParams;
    return (val || searchParams?.get('id') || '').trim();
  }, [params, searchParams]);

  const [restaurant, setRestaurant] = useState<RestaurantPaymentRow | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [logoBroken, setLogoBroken] = useState<boolean>(false);
  const [proofBroken, setProofBroken] = useState<boolean>(false);
  const [lightboxOpen, setLightboxOpen] = useState<boolean>(false);

  const loadRestaurant = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg('Supabase is not configured.');
      setLoading(false);
      return;
    }
    if (!restaurantId) {
      setErrorMsg('معرف المطعم غير موجود.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    setLogoBroken(false);
    setProofBroken(false);

    try {
      const { data, error } = await supabase
        .from('restaurants')
        .select(
          'id, name, logo_url, subscription_status, subscription_expires_at, grace_period_started_at, last_paid_at, payment_proof_url, preferred_language, is_active'
        )
        .eq('id', restaurantId)
        .maybeSingle();

      if (error) throw error;
      if (!data) {
        setRestaurant(null);
        setErrorMsg('المطعم غير موجود.');
        return;
      }

      const row = data as Record<string, unknown>;
      setRestaurant({
        id: String(row.id),
        name: String(row.name ?? 'Restaurant'),
        logo_url: resolveMediaUrl(
          typeof row.logo_url === 'string' ? row.logo_url : null,
          supabase
        ),
        subscription_status: normalizeStatus(row.subscription_status),
        subscription_expires_at:
          typeof row.subscription_expires_at === 'string'
            ? row.subscription_expires_at
            : null,
        grace_period_started_at:
          typeof row.grace_period_started_at === 'string'
            ? row.grace_period_started_at
            : null,
        last_paid_at:
          typeof row.last_paid_at === 'string' ? row.last_paid_at : null,
        payment_proof_url: resolveMediaUrl(
          typeof row.payment_proof_url === 'string'
            ? row.payment_proof_url
            : null,
          supabase
        ),
        preferred_language:
          typeof row.preferred_language === 'string'
            ? row.preferred_language
            : 'ar',
        is_active: row.is_active !== false,
      });
    } catch (err) {
      setErrorMsg(
        (err as { message?: string })?.message || 'تعذر تحميل بيانات الدفع.'
      );
    } finally {
      setLoading(false);
    }
  }, [restaurantId]);

  useEffect(() => {
    loadRestaurant();
  }, [loadRestaurant]);

  const dueInfo = useMemo(() => {
    if (!restaurant) {
      return { dueDateLabel: '—', daysRemaining: null, isExpired: false };
    }
    return computeDueDateInfo(
      restaurant,
      restaurant.preferred_language || 'ar'
    );
  }, [restaurant]);

  const statusMeta = useMemo(() => {
    const st = restaurant?.subscription_status ?? 'paid';
    if (st === 'paid') {
      return {
        label: 'مؤدى (Paid)',
        badgeCls:
          'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
        Icon: CheckCircle2,
      };
    }
    if (st === 'suspended') {
      return {
        label: 'موقوف (Suspended)',
        badgeCls: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
        Icon: Lock,
      };
    }
    return {
      label: 'غير مؤدى (Unpaid)',
      badgeCls: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
      Icon: AlertTriangle,
    };
  }, [restaurant?.subscription_status]);

  const StatusIcon = statusMeta.Icon;
  const backHref = restaurantId ? `/admin/${encodeURIComponent(restaurantId)}` : '/admin';

  return (
    <div
      dir="rtl"
      className="min-h-dvh w-full bg-[#06080d] text-[#f4f6fa] px-4 py-6 sm:px-6 sm:py-10"
    >
      <div className="max-w-4xl mx-auto space-y-5">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={backHref}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#0d1019] border border-white/10 text-xs font-bold text-slate-200 hover:border-indigo-500/50 transition"
          >
            <ArrowLeft className="w-4 h-4 rotate-180" aria-hidden />
            <span>العودة إلى لوحة المطعم</span>
          </Link>

          <button
            type="button"
            onClick={loadRestaurant}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#131724] border border-white/10 text-xs font-bold hover:border-indigo-500/50 transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-indigo-400 ${
                loading ? 'animate-spin' : ''
              }`}
              aria-hidden
            />
            <span>تحديث</span>
          </button>
        </div>

        {loading ? (
          <div className="rounded-3xl bg-[#0d1019] border border-white/10 p-14 flex items-center justify-center gap-2.5 text-sm text-slate-300">
            <Loader2 className="w-5 h-5 animate-spin text-indigo-400" aria-hidden />
            <span>جاري تحميل بيانات الدفع...</span>
          </div>
        ) : errorMsg || !restaurant ? (
          <div className="rounded-3xl bg-rose-500/10 border border-rose-500/30 p-8 text-center text-sm font-bold text-rose-300">
            {errorMsg || 'لا توجد بيانات.'}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Restaurant info & payment status */}
            <section className="lg:col-span-6 rounded-3xl bg-[#0d1019] border border-white/10 p-5 sm:p-6 space-y-5 shadow-xl">
              <div className="flex items-center gap-4 min-w-0">
                {restaurant.logo_url && !logoBroken ? (
                  <img
                    src={restaurant.logo_url}
                    alt={restaurant.name}
                    onError={() => setLogoBroken(true)}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-white/15 shrink-0 bg-[#131724]"
                  />
                ) : (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-2xl font-black text-indigo-400 shrink-0">
                    {restaurant.name.trim().charAt(0).toUpperCase() || 'R'}
                  </div>
                )}

                <div className="min-w-0 space-y-1.5">
                  <h1 className="text-lg sm:text-xl font-black truncate">
                    {restaurant.name}
                  </h1>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-xs font-black ${statusMeta.badgeCls}`}
                  >
                    <StatusIcon className="w-3.5 h-3.5 shrink-0" aria-hidden />
                    <span>{statusMeta.label}</span>
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="rounded-2xl bg-[#131724] border border-white/8 p-4 space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-slate-400 font-bold">
                    <Calendar className="w-4 h-4 text-indigo-400" aria-hidden />
                    <span>آخر يوم للدفع</span>
                  </div>
                  <div className="text-base font-black tabular-nums">
                    {dueInfo.dueDateLabel}
                  </div>
                  {dueInfo.daysRemaining !== null && (
                    <div
                      className={`text-[11px] font-bold tabular-nums ${
                        dueInfo.isExpired ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      {dueInfo.isExpired
                        ? 'انتهت المهلة'
                        : `متبقي ${dueInfo.daysRemaining} يوم`}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-[#131724] border border-white/8 p-4 space-y-1">
                  <div className="text-xs text-slate-400 font-bold">
                    حالة الحساب
                  </div>
                  <div className="text-base font-black">
                    {restaurant.is_active ? 'نشط' : 'غير نشط'}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    ID: {restaurant.id}
                  </div>
                </div>
              </div>
            </section>

            {/* Payment proof image */}
            <section className="lg:col-span-6 rounded-3xl bg-[#0d1019] border border-white/10 p-5 sm:p-6 space-y-4 shadow-xl flex flex-col">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-black">
                  <ImageIcon className="w-4 h-4 text-indigo-400" aria-hidden />
                  <span>صورة الدفع</span>
                </div>

                {restaurant.payment_proof_url && !proofBroken && (
                  <button
                    type="button"
                    onClick={() => setLightboxOpen(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#131724] border border-white/10 text-xs font-bold text-indigo-300 hover:border-indigo-500/50 transition cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" aria-hidden />
                    <span>تكبير</span>
                  </button>
                )}
              </div>

              {restaurant.payment_proof_url && !proofBroken ? (
                <button
                  type="button"
                  onClick={() => setLightboxOpen(true)}
                  className="group relative flex-1 min-h-[240px] rounded-2xl overflow-hidden bg-[#131724] border border-white/10 flex items-center justify-center cursor-pointer"
                >
                  <img
                    src={restaurant.payment_proof_url}
                    alt={`إثبات دفع ${restaurant.name}`}
                    onError={() => setProofBroken(true)}
                    className="w-full h-full max-h-[380px] object-contain group-hover:scale-[1.02] transition duration-300"
                  />
                </button>
              ) : (
                <div className="flex-1 min-h-[240px] rounded-2xl bg-[#131724] border border-dashed border-white/15 flex flex-col items-center justify-center gap-2 p-6 text-center text-xs text-slate-400">
                  <ImageIcon className="w-8 h-8 text-slate-500" aria-hidden />
                  <span>لا توجد صورة دفع مرفوعة حالياً.</span>
                </div>
              )}
            </section>
          </div>
        )}
      </div>

      {/* Lightbox */}
      {lightboxOpen && restaurant?.payment_proof_url && !proofBroken && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full bg-[#0d1019] border border-white/15 rounded-3xl p-3 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              aria-label="إغلاق"
              className="absolute top-4 end-4 z-10 w-9 h-9 rounded-full bg-black/70 text-white flex items-center justify-center hover:bg-black cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>
            <img
              src={restaurant.payment_proof_url}
              alt={`إثبات دفع ${restaurant.name}`}
              className="w-full max-h-[82dvh] object-contain rounded-2xl"
            />
          </div>
        </div>
      )}
    </div>
  );
}