'use client';


import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Wrench, ArrowLeft, ArrowRight, ShieldAlert, Sparkles } from 'lucide-react';

type SupportedLanguage = 'en' | 'ar' | 'fr' | 'es' | 'ru';

interface MaintenanceCopy {
  badge: string;
  title: string;
  description: string;
  backBtn: string;
  support: string;
}

const TRANSLATIONS: Record<SupportedLanguage, MaintenanceCopy> = {
  en: {
    badge: 'Under Maintenance',
    title: 'We are building something amazing for you!',
    description:
      "This section of your restaurant management suite is currently undergoing scheduled enhancements and updates. We're working around the clock to bring you an extraordinary experience.",
    backBtn: 'Back to Dashboard',
    support: 'Need urgent assistance? Check our help center.',
  },
  ar: {
    badge: 'تحت الصيانة',
    title: 'نحن نبني شيئاً مذهلاً لأجلك!',
    description:
      'هذا القسم من نظام إدارة المطعم يخضع حالياً لتحسينات وتحديثات جدولية. نعمل بكل جهد لتقديم تجربة استثنائية قريباً.',
    backBtn: 'العودة إلى لوحة التحكم',
    support: 'تحتاج مساعدة عاجلة؟ تواصل مع مركز الدعم.',
  },
  fr: {
    badge: 'En maintenance',
    title: "Nous construisons quelque chose d'incroyable pour vous !",
    description:
      "Cette section de votre suite de gestion de restaurant fait actuellement l'objet d'améliorations et de mises à jour planifiées. Nous travaillons sans relâche.",
    backBtn: 'Retour au tableau de bord',
    support: "Besoin d'aide urgente ? Consultez notre centre d'aide.",
  },
  es: {
    badge: 'En mantenimiento',
    title: '¡Estamos construyendo algo increíble para ti!',
    description:
      'Esta sección de su sistema de gestión de restaurantes está actualmente bajo mejoras y actualizaciones programadas. Trabajamos duro para ofrecerle lo mejor.',
    backBtn: 'Volver al tablero',
    support: '¿Necesitas ayuda urgente? Visita nuestro centro de ayuda.',
  },
  ru: {
    badge: 'На обслуживании',
    title: 'Мы создаём для вас кое-что потрясающее!',
    description:
      'Этот раздел вашей системы управления рестораном в настоящее время проходит плановое обновление и улучшение. Мы работаем круглосуточно, чтобы сделать работу ещё удобнее.',
    backBtn: 'Вернуться на панель управления',
    support: 'Нужна срочная помощь? Загляните в наш справочный центр.',
  },
};

let cachedSupabase: SupabaseClient | null = null;

function getSupabaseClient(): SupabaseClient | null {
  if (cachedSupabase) return cachedSupabase;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!supabaseUrl || !supabaseAnonKey) return null;
  cachedSupabase = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  return cachedSupabase;
}

function normalizeLanguage(raw: unknown): SupportedLanguage {
  if (
    raw === 'en' ||
    raw === 'ar' ||
    raw === 'fr' ||
    raw === 'es' ||
    raw === 'ru'
  ) {
    return raw;
  }
  return 'en';
}

export default function MaintenancePage() {
  const params = useParams<{ id?: string | string[] }>();
  const pathname = usePathname();

  const routeId = useMemo(() => {
    const rawParam = Array.isArray(params?.id) ? params.id[0] : params?.id;
    if (rawParam && rawParam.trim()) return rawParam.trim();

    const segments = (pathname || '').split('/').filter(Boolean);
    const adminIdx = segments.indexOf('admin');
    if (adminIdx !== -1 && segments[adminIdx + 1]) {
      return segments[adminIdx + 1];
    }
    return '';
  }, [params, pathname]);

  const [lang, setLang] = useState<SupportedLanguage>('en');
  const [resolvedId, setResolvedId] = useState<string>(routeId);

  useEffect(() => {
    if (routeId) {
      setResolvedId(routeId);
    }
  }, [routeId]);

  useEffect(() => {
    let active = true;

    async function loadOwnerPreferences() {
      const supabase = getSupabaseClient();
      if (!supabase) return;

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!active || !user) return;

        const { data: profile } = await supabase
          .from('profiles')
          .select('preferred_language')
          .eq('id', user.id)
          .maybeSingle();

        if (!active) return;

        if (profile?.preferred_language) {
          setLang(normalizeLanguage(profile.preferred_language));
        }

        if (!routeId) {
          const { data: restaurant } = await supabase
            .from('restaurants')
            .select('id')
            .eq('owner_id', user.id)
            .order('created_at', { ascending: true })
            .limit(1)
            .maybeSingle();

          if (!active) return;

          if (restaurant?.id) {
            setResolvedId(restaurant.id);
          }
        }
      } catch {
        // Fallback to default English and current routeId
      }
    }

    loadOwnerPreferences();
    return () => {
      active = false;
    };
  }, [routeId]);

  const isRtl = lang === 'ar';

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  }, [lang, isRtl]);

  const t = TRANSLATIONS[lang];
  const dashboardHref = resolvedId ? `/admin/${resolvedId}` : '/admin';

  return (
    <div
      className="min-h-[80vh] flex items-center justify-center px-4"
      dir={isRtl ? 'rtl' : 'ltr'}
    >
      <div className="max-w-2xl w-full bg-white border border-gray-100 rounded-[2.5rem] p-8 md:p-12 shadow-xl shadow-indigo-50/50 text-center relative overflow-hidden">
        {/* Decorative background blur shapes */}
        <div className="absolute -top-24 -right-24 w-48 h-48 bg-indigo-100 rounded-full blur-3xl opacity-60 pointer-events-none" />
        <div className="absolute -bottom-24 -left-24 w-48 h-48 bg-purple-100 rounded-full blur-3xl opacity-60 pointer-events-none" />

        {/* Icon Header */}
        <div className="relative mx-auto w-20 h-20 rounded-3xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white flex items-center justify-center shadow-lg shadow-indigo-500/30 mb-8 transform hover:scale-105 transition-transform duration-300">
          <Wrench className="w-9 h-9 animate-bounce" />
          <div className="absolute -bottom-1 -right-1 w-7 h-7 bg-amber-400 rounded-full border-2 border-white flex items-center justify-center text-white shadow-sm">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
        </div>

        {/* Badge */}
        <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-indigo-50 text-indigo-600 text-xs font-black uppercase tracking-wider mb-4 border border-indigo-100/60">
          <ShieldAlert className="w-3.5 h-3.5" />
          <span>{t.badge}</span>
        </div>

        {/* Title */}
        <h1 className="text-2xl md:text-3xl font-black text-gray-900 tracking-tight mb-4">
          {t.title}
        </h1>

        {/* Description */}
        <p className="text-xs md:text-sm text-gray-500 font-bold leading-relaxed max-w-lg mx-auto mb-8">
          {t.description}
        </p>

        {/* Action Button */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link
            href={dashboardHref}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-3 bg-indigo-600 hover:bg-indigo-700 text-white px-8 py-3.5 rounded-2xl text-xs font-black shadow-lg shadow-indigo-600/25 transition-all cursor-pointer hover:-translate-y-0.5"
          >
            {isRtl ? (
              <ArrowRight className="w-4 h-4" />
            ) : (
              <ArrowLeft className="w-4 h-4" />
            )}
            <span>{t.backBtn}</span>
          </Link>
        </div>

        {/* Footer info */}
        <p className="text-[10px] text-gray-400 font-bold mt-10">
          {t.support}
        </p>
      </div>
    </div>
  );
}