'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type FormEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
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
import type { AppLanguage } from '@/i18n/types';
import { normalizeLanguage as normalizeI18nLanguage } from '@/i18n/detect';
import { useI18n } from '@/i18n/provider';

interface RestaurantSummary {
  id: string;
  owner_id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  is_active: boolean;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SESSION_STORAGE_PREFIX = 'allinone_staff_session_';

const PAGE_COPY: Record<
  AppLanguage,
  {
    backToStaff: string;
    toggleTheme: string;
    badge: string;
    loadingRestaurant: string;
    restaurantLabel: string;
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    togglePassword: string;
    submit: string;
    errResolveRestaurant: string;
    errRestaurantNotFound: string;
    errLoadRestaurant: string;
    errSupabaseMissing: string;
    errMissingRestaurantData: string;
    errRestaurantInactive: string;
    errMissingCredentials: string;
    errInvalidCredentials: string;
    errNotOwner: string;
    errAccountType: string;
    errLoginFailed: string;
    successRedirect: string;
  }
> = {
  ar: {
    backToStaff: 'العودة لبوابة الموظفين',
    toggleTheme: 'تبديل الوضع',
    badge: 'دخول المدير بصلاحية صاحب المطعم',
    loadingRestaurant: 'جاري تحميل بيانات المطعم...',
    restaurantLabel: 'اسم المطعم (للقراءة فقط)',
    emailLabel: 'إيميل صاحب المطعم',
    emailPlaceholder: 'owner@example.com',
    passwordLabel: 'كلمة السر',
    togglePassword: 'إظهار أو إخفاء كلمة السر',
    submit: 'تسجيل الدخول إلى لوحة المطعم',
    errResolveRestaurant: 'تعذر تحديد المطعم من الرابط.',
    errRestaurantNotFound: 'المطعم غير موجود.',
    errLoadRestaurant: 'تعذر جلب معلومات المطعم من قاعدة البيانات.',
    errSupabaseMissing: 'إعدادات Supabase غير متوفرة.',
    errMissingRestaurantData: 'لم يتم العثور على بيانات المطعم.',
    errRestaurantInactive: 'هذا المطعم غير مفعل حالياً.',
    errMissingCredentials: 'المرجو إدخال البريد الإلكتروني وكلمة السر.',
    errInvalidCredentials: 'البريد الإلكتروني أو كلمة السر غير صحيحة.',
    errNotOwner: 'هذا الحساب لا يملك صلاحية صاحب هذا المطعم.',
    errAccountType: 'نوع الحساب غير مسموح له بالدخول إلى لوحة المطعم.',
    errLoginFailed: 'حدث خطأ أثناء تسجيل الدخول.',
    successRedirect: 'تم التحقق من صاحب المطعم، جاري التوجيه...',
  },
  en: {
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
    errRestaurantInactive: 'This restaurant is currently inactive.',
    errMissingCredentials: 'Please enter both email and password.',
    errInvalidCredentials: 'Invalid email or password.',
    errNotOwner: 'This account does not own this restaurant.',
    errAccountType: 'This account type is not allowed into the dashboard.',
    errLoginFailed: 'An error occurred while signing in.',
    successRedirect: 'Owner verified, redirecting...',
  },
  fr: {
    backToStaff: 'Retour au portail équipe',
    toggleTheme: 'Changer le thème',
    badge: 'Connexion manager en tant que propriétaire',
    loadingRestaurant: 'Chargement des informations du restaurant...',
    restaurantLabel: 'Nom du restaurant (lecture seule)',
    emailLabel: 'E-mail du propriétaire',
    emailPlaceholder: 'owner@example.com',
    passwordLabel: 'Mot de passe',
    togglePassword: 'Afficher ou masquer le mot de passe',
    submit: 'Connexion au tableau de bord',
    errResolveRestaurant: 'Impossible de déterminer le restaurant depuis l’URL.',
    errRestaurantNotFound: 'Restaurant introuvable.',
    errLoadRestaurant: 'Échec du chargement des données du restaurant.',
    errSupabaseMissing: 'Configuration Supabase manquante.',
    errMissingRestaurantData: 'Données du restaurant introuvables.',
    errRestaurantInactive: 'Ce restaurant est actuellement inactif.',
    errMissingCredentials: 'Veuillez saisir l’e-mail et le mot de passe.',
    errInvalidCredentials: 'E-mail ou mot de passe incorrect.',
    errNotOwner: 'Ce compte n’est pas le propriétaire de ce restaurant.',
    errAccountType: 'Ce type de compte n’est pas autorisé.',
    errLoginFailed: 'Une erreur est survenue lors de la connexion.',
    successRedirect: 'Propriétaire vérifié, redirection...',
  },
  es: {
    backToStaff: 'Volver al portal del personal',
    toggleTheme: 'Cambiar tema',
    badge: 'Acceso de gerente como propietario',
    loadingRestaurant: 'Cargando datos del restaurante...',
    restaurantLabel: 'Nombre del restaurante (solo lectura)',
    emailLabel: 'Correo del propietario',
    emailPlaceholder: 'owner@example.com',
    passwordLabel: 'Contraseña',
    togglePassword: 'Mostrar u ocultar contraseña',
    submit: 'Iniciar sesión en el panel',
    errResolveRestaurant: 'No se pudo identificar el restaurante en la URL.',
    errRestaurantNotFound: 'Restaurante no encontrado.',
    errLoadRestaurant: 'Error al cargar los datos del restaurante.',
    errSupabaseMissing: 'Falta la configuración de Supabase.',
    errMissingRestaurantData: 'No se encontraron datos del restaurante.',
    errRestaurantInactive: 'Este restaurante está inactivo.',
    errMissingCredentials: 'Ingresa el correo y la contraseña.',
    errInvalidCredentials: 'Correo o contraseña incorrectos.',
    errNotOwner: 'Esta cuenta no es propietaria de este restaurante.',
    errAccountType: 'Este tipo de cuenta no tiene acceso al panel.',
    errLoginFailed: 'Ocurrió un error al iniciar sesión.',
    successRedirect: 'Propietario verificado, redirigiendo...',
  },
  ru: {
    backToStaff: 'Назад к порталу персонала',
    toggleTheme: 'Сменить тему',
    badge: 'Вход менеджера как владельца',
    loadingRestaurant: 'Загрузка данных ресторана...',
    restaurantLabel: 'Название ресторана (только чтение)',
    emailLabel: 'Email владельца ресторана',
    emailPlaceholder: 'owner@example.com',
    passwordLabel: 'Пароль',
    togglePassword: 'Показать или скрыть пароль',
    submit: 'Войти в панель ресторана',
    errResolveRestaurant: 'Не удалось определить ресторан по ссылке.',
    errRestaurantNotFound: 'Ресторан не найден.',
    errLoadRestaurant: 'Не удалось загрузить данные ресторана.',
    errSupabaseMissing: 'Отсутствует конфигурация Supabase.',
    errMissingRestaurantData: 'Данные ресторана не найдены.',
    errRestaurantInactive: 'Ресторан сейчас неактивен.',
    errMissingCredentials: 'Введите email и пароль.',
    errInvalidCredentials: 'Неверный email или пароль.',
    errNotOwner: 'Этот аккаунт не является владельцем ресторана.',
    errAccountType: 'Этот тип аккаунта не допущен к панели.',
    errLoginFailed: 'Ошибка при входе в систему.',
    successRedirect: 'Владелец подтверждён, перенаправление...',
  },
};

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

export default function StaffManagerOwnerLoginPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const { syncRestaurantLanguage } = useI18n();

  const routeParamId = useMemo(() => {
    if (typeof params?.id === 'string' && params.id.trim()) {
      return decodeURIComponent(params.id.trim());
    }
    const match = pathname?.match(/\/staff\/([^/]+)\/manager/i);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, pathname]);

  const [staffLang, setStaffLang] = useState<AppLanguage>('ar');
  const dir = staffLang === 'ar' ? 'rtl' : 'ltr';
  const copy = PAGE_COPY[staffLang];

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

  const [loadingRestaurant, setLoadingRestaurant] = useState(true);
  const [restaurant, setRestaurant] = useState<RestaurantSummary | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const supabase = getSupabaseClient();

    if (!supabase || !routeParamId) {
      setLoadingRestaurant(false);
      setErrorMsg(PAGE_COPY.ar.errResolveRestaurant);
      return;
    }

    (async () => {
      setLoadingRestaurant(true);
      setErrorMsg(null);
      try {
        const query = supabase
          .from('restaurants')
          .select('id, owner_id, slug, name, logo_url, is_active');

        const { data, error } = UUID_REGEX.test(routeParamId)
          ? await query.eq('id', routeParamId).maybeSingle()
          : await query.eq('slug', routeParamId).maybeSingle();

        if (error) throw error;
        if (cancelled) return;

        if (!data) {
          setRestaurant(null);
          setErrorMsg(PAGE_COPY.ar.errRestaurantNotFound);
          return;
        }

        const rest = data as RestaurantSummary;
        setRestaurant(rest);

        // 1) محاولة قراءة لغة الموظف من sessionStorage أولاً
        let resolvedLang: AppLanguage | null = null;
        let storedStaffId: string | null = null;

        try {
          for (const key of [
            `${SESSION_STORAGE_PREFIX}${rest.id}`,
            `${SESSION_STORAGE_PREFIX}${routeParamId}`,
          ]) {
            const raw = sessionStorage.getItem(key);
            if (!raw) continue;
            const parsed = JSON.parse(raw) as {
              id?: string;
              preferred_language?: string;
            };
            if (parsed?.id) storedStaffId = String(parsed.id);
            const normalized = normalizeI18nLanguage(parsed?.preferred_language);
            if (normalized) {
              resolvedLang = normalized;
              break;
            }
          }
        } catch {
          // ignore
        }

        // 2) جلب preferred_language من جدول restaurant_staff
        if (storedStaffId) {
          const { data: staffRow } = await supabase
            .from('restaurant_staff')
            .select('preferred_language')
            .eq('id', storedStaffId)
            .eq('restaurant_id', rest.id)
            .maybeSingle();

          const dbLang = normalizeI18nLanguage(staffRow?.preferred_language);
          if (dbLang) resolvedLang = dbLang;
        } else {
          const { data: managerRow } = await supabase
            .from('restaurant_staff')
            .select('preferred_language')
            .eq('restaurant_id', rest.id)
            .eq('role', 'manager')
            .eq('is_active', true)
            .order('created_at', { ascending: false })
            .limit(1)
            .maybeSingle();

          const dbLang = normalizeI18nLanguage(managerRow?.preferred_language);
          if (dbLang) resolvedLang = dbLang;
        }

        if (!cancelled && resolvedLang) {
          setStaffLang(resolvedLang);
          syncRestaurantLanguage(resolvedLang, true);
        }
      } catch {
        if (!cancelled) {
          setErrorMsg(PAGE_COPY.ar.errLoadRestaurant);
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
  }, [routeParamId, syncRestaurantLanguage]);

  const handleOwnerLogin = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg(copy.errSupabaseMissing);
      return;
    }

    if (!restaurant) {
      setErrorMsg(copy.errMissingRestaurantData);
      return;
    }

    if (!restaurant.is_active) {
      setErrorMsg(copy.errRestaurantInactive);
      return;
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setErrorMsg(copy.errMissingCredentials);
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
        setErrorMsg(copy.errInvalidCredentials);
        return;
      }

      const authUser = authData.user;

      if (authUser.id !== restaurant.owner_id) {
        await supabase.auth.signOut();
        setErrorMsg(copy.errNotOwner);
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
        await supabase.auth.signOut();
        setErrorMsg(copy.errAccountType);
        return;
      }

      setSuccessMsg(copy.successRedirect);
      router.replace(`/admin/${encodeURIComponent(restaurant.id)}`);
    } catch {
      setErrorMsg(copy.errLoginFailed);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      dir={dir}
      className="min-h-dvh bg-[rgb(var(--bg))] text-[rgb(var(--fg))] flex flex-col"
    >
      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:244 245 248; --fg:10 12 20; --muted:92 100 112; --line:0 0 0; }
        .dark { --bg:5 6 10; --panel:11 13 20; --panel-2:15 17 25; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
      `}</style>

      {/* Header */}
      <header className="border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--panel)/0.85)] backdrop-blur-xl">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() =>
              router.push(`/staff/${encodeURIComponent(routeParamId)}`)
            }
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] cursor-pointer"
          >
            <ArrowLeft
              className={`w-4 h-4 ${dir === 'rtl' ? 'rotate-180' : ''}`}
              aria-hidden
            />
            <span>{copy.backToStaff}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={copy.toggleTheme}
            className="w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center cursor-pointer"
          >
            {mounted && theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" aria-hidden />
            ) : (
              <Moon className="w-4 h-4 text-indigo-500" aria-hidden />
            )}
          </button>
        </div>
      </header>

      {/* Center Card */}
      <main className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl p-6 sm:p-7 shadow-2xl space-y-5">
          <div className="flex items-center gap-2 text-indigo-400 text-xs font-black">
            <ShieldCheck className="w-4 h-4" aria-hidden />
            <span>{copy.badge}</span>
          </div>

          {loadingRestaurant ? (
            <div className="py-10 flex items-center justify-center gap-2 text-xs font-bold text-[rgb(var(--muted))]">
              <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
              <span>{copy.loadingRestaurant}</span>
            </div>
          ) : (
            <>
              {/* اسم المطعم واللوغو (للقراءة فقط) */}
              <div className="p-3.5 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] flex items-center gap-3.5">
                {restaurant?.logo_url ? (
                  <img
                    src={restaurant.logo_url}
                    alt={restaurant.name}
                    className="w-14 h-14 rounded-2xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0 select-none"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] flex items-center justify-center shrink-0">
                    {restaurant ? (
                      <ImageIcon className="w-6 h-6 text-[rgb(var(--muted))]" />
                    ) : (
                      <ChefHat className="w-6 h-6 text-[rgb(var(--muted))]" />
                    )}
                  </div>
                )}

                <div className="flex-1 min-w-0 space-y-1">
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))]">
                    {copy.restaurantLabel}
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={restaurant?.name || '—'}
                    className="w-full bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-xl px-3 py-2 text-sm font-black text-[rgb(var(--fg))] cursor-not-allowed select-all"
                  />
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-bold bg-rose-500/10 border border-rose-500/25 text-rose-400"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {successMsg && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-bold bg-emerald-500/10 border border-emerald-500/25 text-emerald-400"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{successMsg}</span>
                </div>
              )}

              <form onSubmit={handleOwnerLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                    {copy.emailLabel}
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3.5 top-1/2 -translate-y-1/2"
                      aria-hidden
                    />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={copy.emailPlaceholder}
                      className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl ps-10 pe-3.5 py-2.5 text-sm focus:outline-none focus:border-indigo-500/60"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                    {copy.passwordLabel}
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 text-[rgb(var(--muted))] absolute start-3.5 top-1/2 -translate-y-1/2"
                      aria-hidden
                    />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl ps-10 pe-10 py-2.5 text-sm focus:outline-none focus:border-indigo-500/60"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={copy.togglePassword}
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
                  disabled={submitting || !restaurant || !restaurant.is_active}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-sm font-black flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                  ) : (
                    <KeyRound className="w-4 h-4" aria-hidden />
                  )}
                  <span>{copy.submit}</span>
                </button>
              </form>
            </>
          )}
        </div>
      </main>
    </div>
  );
}