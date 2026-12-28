'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChefHat,
  Eye,
  EyeOff,
  Image as ImageIcon,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
} from 'lucide-react';

import { getSupabaseClient } from '@/lib/supabase/client';
import {
  DEFAULT_LANGUAGE,
  getLanguageDirection,
  normalizeAppLanguage,
  useManagedLanguage,
  type AppLanguage,
  type LanguageTarget,
  type SupabaseLikeClient,
} from '@/lib/language-manager';
import {
  evaluateSubscription,
  type RestaurantSubscriptionInput,
} from '@/components/subscription';
import {
  buildHomeRedirectUrl,
  performFullSessionCleanupAndLogout,
} from '@/lib/session-idle-guard';

interface RestaurantSummary extends RestaurantSubscriptionInput {
  id: string;
  owner_id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  preferred_language?: AppLanguage | null;
  is_active: boolean;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SESSION_STORAGE_PREFIX = 'allinone_staff_session_';

const COPY = {
  backToStaff: 'Back to Staff Portal',
  toggleTheme: 'Toggle theme',
  badge: 'Manager Sign-In as Restaurant Owner',
  loadingRestaurant: 'Loading restaurant details...',
  restaurantLabel: 'Restaurant Name (Read-only)',
  emailLabel: 'Restaurant Owner Email',
  emailPlaceholder: 'owner@example.com',
  passwordLabel: 'Password',
  togglePassword: 'Toggle password visibility',
  submit: 'Sign In to Restaurant Dashboard',
  errResolveRestaurant: 'Could not determine restaurant from URL.',
  errRestaurantNotFound: 'Restaurant not found.',
  errLoadRestaurant: 'Failed to fetch restaurant details from database.',
  errSupabaseMissing: 'Supabase configuration is missing.',
  errMissingRestaurantData: 'Restaurant data was not found.',
  errRestaurantInactive: 'This restaurant is currently inactive or locked.',
  errMissingCredentials: 'Please enter both email and password.',
  errInvalidCredentials: 'Invalid email or password.',
  errNotOwner: 'This account does not own this restaurant.',
  errAccountType: 'This account type is not allowed into the dashboard.',
  errLoginFailed: 'An error occurred while signing in.',
  successRedirect: 'Owner verified, redirecting...',
  pageUnavailable: 'This page is currently unavailable. Please try again later.',
} as const;

export default function StaffManagerOwnerLoginPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const pathname = usePathname();

  const supabase = useMemo(() => getSupabaseClient(), []);

  const routeParamId = useMemo(() => {
    if (typeof params?.id === 'string' && params.id.trim()) {
      return decodeURIComponent(params.id.trim());
    }
    const match = pathname?.match(/\/staff\/([^/]+)\/manager/i);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, pathname]);

  const [loadingRestaurant, setLoadingRestaurant] = useState(true);
  const [restaurant, setRestaurant] = useState<RestaurantSummary | null>(null);
  const [staffTargetInfo, setStaffTargetInfo] = useState<{
    id: string | null;
    username: string | null;
    preferred_language: AppLanguage | null;
  }>({
    id: null,
    username: null,
    preferred_language: null,
  });

  const staffLanguageTarget = useMemo<LanguageTarget>(() => {
    if (staffTargetInfo.id || staffTargetInfo.username) {
      return {
        scope: 'staff',
        recordId: staffTargetInfo.id,
        username: staffTargetInfo.username,
      };
    }
    return {
      scope: 'restaurant',
      recordId: restaurant?.id || routeParamId || null,
    };
  }, [
    staffTargetInfo.id,
    staffTargetInfo.username,
    restaurant?.id,
    routeParamId,
  ]);

  const initialManagedDbLanguage = useMemo<AppLanguage | null>(() => {
    if (staffTargetInfo.preferred_language) {
      return normalizeAppLanguage(staffTargetInfo.preferred_language);
    }
    if (restaurant?.preferred_language) {
      return normalizeAppLanguage(restaurant.preferred_language);
    }
    return null;
  }, [staffTargetInfo.preferred_language, restaurant?.preferred_language]);

  const { language: managedLang } = useManagedLanguage({
    supabase: supabase as unknown as SupabaseLikeClient | null,
    target: staffLanguageTarget,
    initialDbLanguage: initialManagedDbLanguage,
    askAdminOnOpen: false,
    syncDocument: true,
    syncGoogleTranslateCookie: true,
  });

  const effectiveLang: AppLanguage =
    staffTargetInfo.preferred_language ?? managedLang ?? DEFAULT_LANGUAGE;
  const dir = getLanguageDirection(effectiveLang);

  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    try {
      const saved = localStorage.getItem('theme');
      const next = saved === 'light' ? 'light' : 'dark';
      setTheme(next);
      document.documentElement.classList.toggle('dark', next === 'dark');
    } catch {
      setTheme('dark');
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

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const subscriptionEval = useMemo(
    () =>
      evaluateSubscription(restaurant, {
        now: nowMs,
        lockOnSuspended: true,
      }),
    [restaurant, nowMs]
  );

  const pageUnavailable = useMemo(() => {
    if (!restaurant) return false;
    return restaurant.is_active === false || subscriptionEval.isLocked;
  }, [restaurant, subscriptionEval.isLocked]);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    if (!supabase || !routeParamId) {
      setLoadingRestaurant(false);
      setErrorMsg(
        !supabase ? COPY.errSupabaseMissing : COPY.errResolveRestaurant
      );
      return;
    }

    (async () => {
      setLoadingRestaurant(true);
      setErrorMsg(null);
      try {
        const query = supabase
          .from('restaurants')
          .select(
            'id, owner_id, slug, name, logo_url, preferred_language, timezone, is_active, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url'
          );

        const { data, error } = UUID_REGEX.test(routeParamId)
          ? await query.eq('id', routeParamId).maybeSingle()
          : await query.eq('slug', routeParamId).maybeSingle();

        if (error) throw error;
        if (cancelled) return;

        if (!data) {
          setRestaurant(null);
          setErrorMsg(COPY.errRestaurantNotFound);
          return;
        }

        const rest = data as RestaurantSummary;
        setRestaurant(rest);

        let storedStaffId: string | null = null;
        let storedUsername: string | null = null;
        let staffPreferredLang: AppLanguage | null = null;

        try {
          for (const key of [
            `${SESSION_STORAGE_PREFIX}${rest.id}`,
            `${SESSION_STORAGE_PREFIX}${routeParamId}`,
          ]) {
            const raw = sessionStorage.getItem(key);
            if (!raw) continue;
            const parsed = JSON.parse(raw) as {
              id?: string;
              username?: string;
              preferred_language?: string;
            };
            if (parsed?.id) storedStaffId = String(parsed.id);
            if (parsed?.username) storedUsername = String(parsed.username);
            if (parsed?.preferred_language) {
              staffPreferredLang = normalizeAppLanguage(
                parsed.preferred_language
              );
            }
            break;
          }
        } catch {
          // ignore
        }

        if (storedStaffId) {
          const { data: staffRow } = await supabase
            .from('restaurant_staff')
            .select('id, username, preferred_language')
            .eq('id', storedStaffId)
            .eq('restaurant_id', rest.id)
            .maybeSingle();

          if (staffRow) {
            storedUsername = staffRow.username ?? storedUsername;
            if (staffRow.preferred_language) {
              staffPreferredLang = normalizeAppLanguage(
                staffRow.preferred_language
              );
            }
          }
        } else {
          const { data: managerRow } = await supabase
            .from('restaurant_staff')
            .select('id, username, preferred_language')
            .eq('restaurant_id', rest.id)
            .eq('role', 'manager')
            .eq('is_active', true)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (managerRow) {
            storedStaffId = managerRow.id ?? null;
            storedUsername = managerRow.username ?? null;
            if (managerRow.preferred_language) {
              staffPreferredLang = normalizeAppLanguage(
                managerRow.preferred_language
              );
            }
          }
        }

        const resolvedLang: AppLanguage =
          staffPreferredLang ??
          normalizeAppLanguage(rest.preferred_language) ??
          DEFAULT_LANGUAGE;

        if (!cancelled) {
          setStaffTargetInfo({
            id: storedStaffId,
            username: storedUsername,
            preferred_language: resolvedLang,
          });
        }
      } catch {
        if (!cancelled) {
          setErrorMsg(COPY.errLoadRestaurant);
        }
      } finally {
        if (!cancelled) {
          setLoadingRestaurant(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [routeParamId, supabase]);

  const handleOwnerLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!supabase) {
      setErrorMsg(COPY.errSupabaseMissing);
      return;
    }

    if (!restaurant) {
      setErrorMsg(COPY.errMissingRestaurantData);
      return;
    }

    if (pageUnavailable || !restaurant.is_active) {
      setErrorMsg(COPY.errRestaurantInactive);
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrorMsg(COPY.errMissingCredentials);
      return;
    }

    setSubmitting(true);
    try {
      const { data: authData, error: authError } =
        await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

      if (authError || !authData.user) {
        setErrorMsg(COPY.errInvalidCredentials);
        return;
      }

      const authUser = authData.user;

      if (authUser.id !== restaurant.owner_id) {
        await performFullSessionCleanupAndLogout(
          supabase,
          buildHomeRedirectUrl('unauthorized', restaurant.id),
          { skipStaffRoutes: false }
        );
        setErrorMsg(COPY.errNotOwner);
        return;
      }

      const { data: profileData } = await supabase
        .from('profiles')
        .select('id, email, account_type')
        .eq('id', authUser.id)
        .maybeSingle();

      if (
        profileData &&
        profileData.account_type !== 'restaurant' &&
        profileData.account_type !== 'AIOR_Owner'
      ) {
        await performFullSessionCleanupAndLogout(
          supabase,
          buildHomeRedirectUrl('unauthorized', restaurant.id),
          { skipStaffRoutes: false }
        );
        setErrorMsg(COPY.errAccountType);
        return;
      }

      setSuccessMsg(COPY.successRedirect);
      router.replace(`/admin/${encodeURIComponent(restaurant.id)}`);
    } catch {
      setErrorMsg(COPY.errLoginFailed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir={dir}
      lang={effectiveLang}
      className="min-h-dvh bg-[rgb(var(--bg))] text-[rgb(var(--fg))] flex flex-col overflow-x-clip"
    >
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel)/0.9)] backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              router.push(`/staff/${encodeURIComponent(routeParamId)}`)
            }
            className="inline-flex items-center gap-2 min-w-0 text-xs sm:text-sm font-bold text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer"
          >
            <ArrowLeft
              className={`w-4 h-4 shrink-0 ${dir === 'rtl' ? 'rotate-180' : ''}`}
              aria-hidden
            />
            <span className="truncate">{COPY.backToStaff}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={COPY.toggleTheme}
            className="w-10 h-10 shrink-0 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center transition cursor-pointer"
          >
            {mounted && theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" aria-hidden />
            ) : (
              <Moon className="w-4 h-4 text-indigo-500" aria-hidden />
            )}
          </button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-6 sm:py-10">
        <div className="w-full max-w-md bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl p-5 sm:p-7 shadow-2xl space-y-5 min-w-0">
          <div className="flex items-center gap-2 text-indigo-400 text-xs font-black">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden />
            <span className="break-words">{COPY.badge}</span>
          </div>

          {loadingRestaurant ? (
            <div className="py-10 flex items-center justify-center gap-2.5 text-xs sm:text-sm font-bold text-[rgb(var(--muted))]">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-500 shrink-0" />
              <span>{COPY.loadingRestaurant}</span>
            </div>
          ) : pageUnavailable || !restaurant ? (
            <div className="py-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 mx-auto flex items-center justify-center">
                <AlertCircle className="w-6 h-6 text-amber-400" />
              </div>
              <p className="text-sm font-black break-words">
                {errorMsg || COPY.pageUnavailable}
              </p>
            </div>
          ) : (
            <>
              <div className="p-3.5 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] flex items-center gap-3.5 min-w-0">
                {restaurant.logo_url ? (
                  <img
                    src={restaurant.logo_url}
                    alt={restaurant.name}
                    className="w-14 h-14 rounded-2xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0 select-none"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] flex items-center justify-center shrink-0">
                    {restaurant.name ? (
                      <ImageIcon className="w-6 h-6 text-[rgb(var(--muted))]" />
                    ) : (
                      <ChefHat className="w-6 h-6 text-[rgb(var(--muted))]" />
                    )}
                  </div>
                )}

                <div className="flex-1 min-w-0 space-y-1">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] truncate">
                    {COPY.restaurantLabel}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={restaurant.name || '—'}
                    className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-xl px-3 py-2 text-sm font-black text-[rgb(var(--fg))] cursor-not-allowed select-all truncate"
                  />
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-bold bg-rose-500/10 border border-rose-500/25 text-rose-400"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="break-words">{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="flex items-start gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs font-bold bg-emerald-500/10 border border-emerald-500/25 text-emerald-400"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="break-words">{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleOwnerLogin} className="space-y-4">
                <div className="min-w-0">
                  <label
                    htmlFor="owner-email"
                    className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5"
                  >
                    {COPY.emailLabel}
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden
                    />
                    <input
                      id="owner-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={COPY.emailPlaceholder}
                      className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl ps-10 pe-3.5 py-2.5 text-sm focus:outline-none focus:border-indigo-500/60"
                    />
                  </div>
                </div>

                <div className="min-w-0">
                  <label
                    htmlFor="owner-password"
                    className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5"
                  >
                    {COPY.passwordLabel}
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden
                    />
                    <input
                      id="owner-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl ps-10 pe-11 py-2.5 text-sm focus:outline-none focus:border-indigo-500/60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={COPY.togglePassword}
                      className="w-9 h-9 rounded-lg absolute end-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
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
                  disabled={submitting || !restaurant || !restaurant.is_active}
                  className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden />
                  ) : (
                    <KeyRound className="w-4 h-4 shrink-0" aria-hidden />
                  )}
                  <span className="truncate">{COPY.submit}</span>
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}