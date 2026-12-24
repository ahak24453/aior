'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Calendar,
  CalendarClock,
  Clock,
  Users,
  Phone,
  FileText,
  UserCheck,
  UserX,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Timer,
  Eye,
  X,
  Mail,
  User,
  UtensilsCrossed,
  Save,
  ArrowRight,
  ArrowLeft,
  Lock,
  CreditCard,
  AlertTriangle,
  ShieldCheck,
  ImagePlus,
  LogOut,
} from 'lucide-react';

type LangCode = 'en' | 'fr' | 'es' | 'ru' | 'ar';
type ReservationStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed';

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

interface ClientProfileRow {
  id: string;
  user_id: string;
  full_name: string | null;
  mobile_number: string | null;
  preferred_language: string;
  created_at: string;
  updated_at: string;
}

interface RestaurantMeta {
  id: string;
  owner_id: string;
  slug: string | null;
  name: string;
  logo_url: string | null;
  timezone: string;
  preferred_language?: string | null;
  is_active?: boolean | null;
  subscription_status?: string | null;
  subscription_expires_at?: string | null;
  grace_period_started_at?: string | null;
  payment_proof_url?: string | null;
}

interface ReservationsPageProps {
  restaurantId?: string;
}

type GlobalWithSupabase = typeof globalThis & {
  __allinone_supabase__?: SupabaseClient;
};

const SUPPORTED_LANGS: LangCode[] = ['en', 'fr', 'es', 'ru', 'ar'];
const STATUS_OPTIONS: ReservationStatus[] = [
  'pending',
  'confirmed',
  'cancelled',
  'completed',
];
const NEXT_PAGE_SIZE = 2;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const UI_TEXT: Record<
  LangCode,
  {
    langLabel: string;
    pageTitle: string;
    back: string;
    refresh: string;
    loading: string;
    nextReservations: string;
    prev: string;
    next: string;
    noUpcoming: string;
    now: string;
    people: string;
    viewProfile: string;
    attend: string;
    noShow: string;
    guestAttend: string;
    guestNotAttend: string;
    dayReservations: string;
    reservationCount: string;
    noDayReservations: string;
    save: string;
    saving: string;
    statusSaved: string;
    statusCompletedDeleted: string;
    attendedDeleted: string;
    noShowDeleted: string;
    deleteError: string;
    saveError: string;
    loadError: string;
    restaurantNotFound: string;
    supabaseNotReady: string;
    modalTitle: string;
    clientSection: string;
    fullName: string;
    phone: string;
    preferredLang: string;
    reservationSection: string;
    dateTime: string;
    partySize: string;
    status: string;
    notes: string;
    createdAt: string;
    close: string;
    lockedPageInPrefix: string;
    lockedPageInSuffix: string;
    graceTitle: string;
    graceSubtitle: string;
    graceExpiresLabel: string;
    graceEndsLabel: string;
    graceDaysLeftLabel: string;
    graceWarningNote: string;
    continueBtn: string;
    goToPaymentBtn: string;
    lockedTitle: string;
    lockedSubtitle: string;
    lockedReasonLabel: string;
    lockedGraceDateLabel: string;
    lockedProofStepTitle: string;
    lockedProofStepBody: string;
    proofUploadedBadge: string;
    openPaymentPageBtn: string;
    logout: string;
    loggingOut: string;
    statuses: Record<ReservationStatus, string>;
    weekdays: string[];
  }
> = {
  ar: {
    langLabel: 'العربية (AR)',
    pageTitle: 'حجوزات المطعم',
    back: 'رجوع',
    refresh: 'تحديث الحجوزات',
    loading: 'جاري التحميل...',
    nextReservations: 'الحجوزات القادمة',
    prev: 'السابق',
    next: 'التالي',
    noUpcoming: 'لا توجد حجوزات قادمة حالياً.',
    now: 'حان الوقت الآن',
    people: 'أشخاص',
    viewProfile: 'الملف',
    attend: 'حضور',
    noShow: 'لم يحضر',
    guestAttend: 'حضور الزبون',
    guestNotAttend: 'عدم حضور الزبون',
    dayReservations: 'حجوزات يوم',
    reservationCount: 'حجز',
    noDayReservations: 'لا توجد حجوزات في هذا اليوم.',
    save: 'حفظ',
    saving: 'جاري الحفظ...',
    statusSaved: 'تم تحديث حالة الحجز.',
    statusCompletedDeleted: 'تم إكمال الحجز وحذفه من قاعدة البيانات.',
    attendedDeleted: 'تم تسجيل الحضور وحذف الحجز.',
    noShowDeleted: 'تم تسجيل عدم الحضور وحذف الحجز.',
    deleteError: 'تعذر حذف الحجز.',
    saveError: 'تعذر حفظ حالة الحجز.',
    loadError: 'تعذر تحميل الحجوزات.',
    restaurantNotFound: 'تعذر تحديد المطعم الخاص بالحجوزات.',
    supabaseNotReady: 'Supabase غير مهيأ.',
    modalTitle: 'ملف الزبون ومعلومات الحجز',
    clientSection: 'معلومات الزبون',
    fullName: 'الاسم الكامل',
    phone: 'الهاتف',
    preferredLang: 'اللغة المفضلة',
    reservationSection: 'معلومات الحجز',
    dateTime: 'الموعد',
    partySize: 'عدد الأشخاص',
    status: 'الحالة',
    notes: 'ملاحظات',
    createdAt: 'تاريخ الإنشاء',
    close: 'إغلاق',
    lockedPageInPrefix: 'تُقفل الصفحة خلال',
    lockedPageInSuffix: 'أيام',
    graceTitle: 'انتهى اشتراكك — أنت في فترة السماح',
    graceSubtitle:
      'نُعلمك أن اشتراكك قد انتهى بتاريخ {expiresDate}، ويمكنك الاستمرار في العمل إلى غاية {graceDate} (نهاية فترة السماح).',
    graceExpiresLabel: 'تاريخ انتهاء الاشتراك',
    graceEndsLabel: 'نهاية فترة السماح',
    graceDaysLeftLabel: 'الأيام المتبقية',
    graceWarningNote:
      'تنبيه مهم: إذا تجاوزت فترة السماح دون تجديد، فلن يتمكن الزبناء من رؤية مطعمك وسيتم تجميد الحساب بالكامل.',
    continueBtn: 'متابعة العمل',
    goToPaymentBtn: 'الانتقال إلى الدفع',
    lockedTitle: 'تم إغلاق الصفحة وتجميد الوصول',
    lockedSubtitle:
      'لقد تجاوزت اليوم المسموح به لاستدراك الاشتراك وتجاوزت فترة السماح. تم إغلاق جميع الوحدات والأدوات باستثناء صفحة الدفع وتسجيل الخروج.',
    lockedReasonLabel: 'حالة الاشتراك',
    lockedGraceDateLabel: 'انتهت فترة السماح بتاريخ',
    lockedProofStepTitle: 'طريقة فتح الوحدات بعد الدفع',
    lockedProofStepBody:
      'بعد إتمام الدفع، يمكنك إرفاق لقطة الشاشة (إثبات الدفع) داخل صفحة الدفع. سيقوم فريقنا بمراجعتها وتأكيدها، وبعدها سيتم فتح جميع الوحدات لمطعمك.',
    proofUploadedBadge: 'تم إرفاق إثبات الدفع',
    openPaymentPageBtn: 'صفحة الدفع (Payment)',
    logout: 'تسجيل الخروج',
    loggingOut: 'جاري الخروج...',
    statuses: {
      pending: 'قيد الانتظار',
      confirmed: 'مؤكد',
      cancelled: 'ملغى',
      completed: 'مكتمل',
    },
    weekdays: ['إث', 'ثل', 'أر', 'خم', 'جم', 'سب', 'أح'],
  },
  en: {
    langLabel: 'English (EN)',
    pageTitle: 'Reservations',
    back: 'Back',
    refresh: 'Refresh reservations',
    loading: 'Loading...',
    nextReservations: 'Next Reservations',
    prev: 'Prev',
    next: 'Next',
    noUpcoming: 'No upcoming reservations.',
    now: 'Time is now',
    people: 'guests',
    viewProfile: 'Profile',
    attend: 'Attend',
    noShow: 'No-Show',
    guestAttend: 'Guest Attend',
    guestNotAttend: 'Guest Not Attend',
    dayReservations: 'Reservations on',
    reservationCount: 'bookings',
    noDayReservations: 'No reservations for this day.',
    save: 'Save',
    saving: 'Saving...',
    statusSaved: 'Reservation status updated.',
    statusCompletedDeleted: 'Reservation completed and removed from database.',
    attendedDeleted: 'Attendance recorded and reservation deleted.',
    noShowDeleted: 'No-show recorded and reservation deleted.',
    deleteError: 'Failed to delete reservation.',
    saveError: 'Failed to save reservation status.',
    loadError: 'Failed to load reservations.',
    restaurantNotFound: 'Could not resolve restaurant for reservations.',
    supabaseNotReady: 'Supabase is not configured.',
    modalTitle: 'Guest & Reservation Details',
    clientSection: 'Guest Info',
    fullName: 'Full Name',
    phone: 'Phone',
    preferredLang: 'Preferred Language',
    reservationSection: 'Reservation Info',
    dateTime: 'Date & Time',
    partySize: 'Party Size',
    status: 'Status',
    notes: 'Notes',
    createdAt: 'Created At',
    close: 'Close',
    lockedPageInPrefix: 'locked page in',
    lockedPageInSuffix: 'days',
    graceTitle: 'Your Subscription Has Expired',
    graceSubtitle:
      'Your subscription expired on {expiresDate}. You can continue working until {graceDate} (grace period end).',
    graceExpiresLabel: 'Subscription expired at',
    graceEndsLabel: 'Grace period ends at',
    graceDaysLeftLabel: 'Days remaining',
    graceWarningNote:
      'Important: If the grace period passes without renewal, customers will no longer see your restaurant and your account will be frozen.',
    continueBtn: 'Continue',
    goToPaymentBtn: 'Go to Payment',
    lockedTitle: 'Account & Modules Locked',
    lockedSubtitle:
      'You have passed the allowed renewal date and exceeded the grace period. All modules and workspace controls are locked except Payment and Logout.',
    lockedReasonLabel: 'Status',
    lockedGraceDateLabel: 'Grace period ended on',
    lockedProofStepTitle: 'How to unlock your modules',
    lockedProofStepBody:
      'Once you complete payment, attach your payment screenshot on the Payment page. Our team will review and verify it, then unlock all modules for your restaurant.',
    proofUploadedBadge: 'Payment proof attached',
    openPaymentPageBtn: 'Payment Page',
    logout: 'Logout',
    loggingOut: 'Logging out...',
    statuses: {
      pending: 'Pending',
      confirmed: 'Confirmed',
      cancelled: 'Cancelled',
      completed: 'Completed',
    },
    weekdays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  },
  fr: {
    langLabel: 'Français (FR)',
    pageTitle: 'Réservations',
    back: 'Retour',
    refresh: 'Actualiser',
    loading: 'Chargement...',
    nextReservations: 'Prochaines réservations',
    prev: 'Préc.',
    next: 'Suiv.',
    noUpcoming: 'Aucune réservation à venir.',
    now: "C'est l'heure",
    people: 'personnes',
    viewProfile: 'Profil',
    attend: 'Présent',
    noShow: 'Absent',
    guestAttend: 'Client présent',
    guestNotAttend: 'Client absent',
    dayReservations: 'Réservations du',
    reservationCount: 'réservations',
    noDayReservations: 'Aucune réservation ce jour.',
    save: 'Enregistrer',
    saving: 'Enregistrement...',
    statusSaved: 'Statut mis à jour.',
    statusCompletedDeleted: 'Réservation terminée et supprimée.',
    attendedDeleted: 'Présence enregistrée et réservation supprimée.',
    noShowDeleted: 'Absence enregistrée et réservation supprimée.',
    deleteError: 'Impossible de supprimer la réservation.',
    saveError: "Impossible d'enregistrer le statut.",
    loadError: 'Impossible de charger les réservations.',
    restaurantNotFound: 'Restaurant introuvable.',
    supabaseNotReady: "Supabase n'est pas configuré.",
    modalTitle: 'Profil client et réservation',
    clientSection: 'Infos client',
    fullName: 'Nom complet',
    phone: 'Téléphone',
    preferredLang: 'Langue préférée',
    reservationSection: 'Infos réservation',
    dateTime: 'Date et heure',
    partySize: 'Personnes',
    status: 'Statut',
    notes: 'Notes',
    createdAt: 'Créé le',
    close: 'Fermer',
    lockedPageInPrefix: 'verrouillage dans',
    lockedPageInSuffix: 'jours',
    graceTitle: 'Votre abonnement a expiré',
    graceSubtitle:
      'Votre abonnement a expiré le {expiresDate}. Vous pouvez continuer jusqu’au {graceDate} (fin de la période de grâce).',
    graceExpiresLabel: 'Expiration de l’abonnement',
    graceEndsLabel: 'Fin de la période de grâce',
    graceDaysLeftLabel: 'Jours restants',
    graceWarningNote:
      'Important : si la période de grâce est dépassée sans renouvellement, les clients ne verront plus votre restaurant et le compte sera gelé.',
    continueBtn: 'Continuer',
    goToPaymentBtn: 'Aller au paiement',
    lockedTitle: 'Accès et modules verrouillés',
    lockedSubtitle:
      'Vous avez dépassé la date autorisée et la période de grâce. Tout est verrouillé sauf Paiement et Déconnexion.',
    lockedReasonLabel: 'Statut',
    lockedGraceDateLabel: 'Fin de grâce le',
    lockedProofStepTitle: 'Comment débloquer vos modules',
    lockedProofStepBody:
      'Après paiement, joignez la capture d’écran sur la page Paiement. Notre équipe la vérifiera puis débloquera vos modules.',
    proofUploadedBadge: 'Preuve de paiement jointe',
    openPaymentPageBtn: 'Page Paiement',
    logout: 'Déconnexion',
    loggingOut: 'Déconnexion...',
    statuses: {
      pending: 'En attente',
      confirmed: 'Confirmée',
      cancelled: 'Annulée',
      completed: 'Terminée',
    },
    weekdays: ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'],
  },
  es: {
    langLabel: 'Español (ES)',
    pageTitle: 'Reservas',
    back: 'Volver',
    refresh: 'Actualizar',
    loading: 'Cargando...',
    nextReservations: 'Próximas reservas',
    prev: 'Ant.',
    next: 'Sig.',
    noUpcoming: 'No hay próximas reservas.',
    now: 'Es la hora',
    people: 'personas',
    viewProfile: 'Perfil',
    attend: 'Asistió',
    noShow: 'No asistió',
    guestAttend: 'Cliente asistió',
    guestNotAttend: 'Cliente no asistió',
    dayReservations: 'Reservas del',
    reservationCount: 'reservas',
    noDayReservations: 'No hay reservas este día.',
    save: 'Guardar',
    saving: 'Guardando...',
    statusSaved: 'Estado actualizado.',
    statusCompletedDeleted: 'Reserva completada y eliminada.',
    attendedDeleted: 'Asistencia registrada y reserva eliminada.',
    noShowDeleted: 'Inasistencia registrada y reserva eliminada.',
    deleteError: 'No se pudo eliminar la reserva.',
    saveError: 'No se pudo guardar el estado.',
    loadError: 'No se pudieron cargar las reservas.',
    restaurantNotFound: 'No se encontró el restaurante.',
    supabaseNotReady: 'Supabase no está configurado.',
    modalTitle: 'Perfil del cliente y reserva',
    clientSection: 'Datos del cliente',
    fullName: 'Nombre completo',
    phone: 'Teléfono',
    preferredLang: 'Idioma preferido',
    reservationSection: 'Datos de la reserva',
    dateTime: 'Fecha y hora',
    partySize: 'Personas',
    status: 'Estado',
    notes: 'Notas',
    createdAt: 'Creado el',
    close: 'Cerrar',
    lockedPageInPrefix: 'bloqueo en',
    lockedPageInSuffix: 'días',
    graceTitle: 'Tu suscripción ha vencido',
    graceSubtitle:
      'Tu suscripción venció el {expiresDate}. Puedes continuar hasta el {graceDate} (fin del período de gracia).',
    graceExpiresLabel: 'Vencimiento',
    graceEndsLabel: 'Fin del período de gracia',
    graceDaysLeftLabel: 'Días restantes',
    graceWarningNote:
      'Importante: si supera el período de gracia sin renovar, los clientes no verán tu restaurante y la cuenta se congelará.',
    continueBtn: 'Continuar',
    goToPaymentBtn: 'Ir a pago',
    lockedTitle: 'Módulos bloqueados',
    lockedSubtitle:
      'Superaste la fecha permitida y el período de gracia. Todo está bloqueado excepto Pago y Cerrar sesión.',
    lockedReasonLabel: 'Estado',
    lockedGraceDateLabel: 'Gracia finalizada el',
    lockedProofStepTitle: 'Cómo desbloquear tus módulos',
    lockedProofStepBody:
      'Al pagar, adjunta la captura de pantalla en la página de Pago. Nuestro equipo la revisará y abrirá los módulos.',
    proofUploadedBadge: 'Comprobante adjunto',
    openPaymentPageBtn: 'Página de Pago',
    logout: 'Cerrar sesión',
    loggingOut: 'Cerrando sesión...',
    statuses: {
      pending: 'Pendiente',
      confirmed: 'Confirmada',
      cancelled: 'Cancelada',
      completed: 'Completada',
    },
    weekdays: ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'],
  },
  ru: {
    langLabel: 'Русский (RU)',
    pageTitle: 'Бронирования',
    back: 'Назад',
    refresh: 'Обновить',
    loading: 'Загрузка...',
    nextReservations: 'Ближайшие брони',
    prev: 'Назад',
    next: 'Вперёд',
    noUpcoming: 'Нет предстоящих броней.',
    now: 'Время пришло',
    people: 'гостей',
    viewProfile: 'Профиль',
    attend: 'Пришёл',
    noShow: 'Не пришёл',
    guestAttend: 'Гость пришёл',
    guestNotAttend: 'Гость не пришёл',
    dayReservations: 'Брони за',
    reservationCount: 'броней',
    noDayReservations: 'На этот день броней нет.',
    save: 'Сохранить',
    saving: 'Сохранение...',
    statusSaved: 'Статус обновлён.',
    statusCompletedDeleted: 'Бронь завершена и удалена из базы.',
    attendedDeleted: 'Посещение отмечено, бронь удалена.',
    noShowDeleted: 'Неявка отмечена, бронь удалена.',
    deleteError: 'Не удалось удалить бронь.',
    saveError: 'Не удалось сохранить статус.',
    loadError: 'Не удалось загрузить брони.',
    restaurantNotFound: 'Ресторан не найден.',
    supabaseNotReady: 'Supabase не настроен.',
    modalTitle: 'Профиль гостя и бронь',
    clientSection: 'Данные гостя',
    fullName: 'Полное имя',
    phone: 'Телефон',
    preferredLang: 'Язык',
    reservationSection: 'Данные брони',
    dateTime: 'Дата и время',
    partySize: 'Гостей',
    status: 'Статус',
    notes: 'Заметки',
    createdAt: 'Создано',
    close: 'Закрыть',
    lockedPageInPrefix: 'блокировка через',
    lockedPageInSuffix: 'дн.',
    graceTitle: 'Подписка истекла',
    graceSubtitle:
      'Подписка истекла {expiresDate}. Вы можете продолжить работу до {graceDate}.',
    graceExpiresLabel: 'Дата окончания',
    graceEndsLabel: 'Конец льготного периода',
    graceDaysLeftLabel: 'Осталось дней',
    graceWarningNote:
      'Важно: если льготный период пройдёт без оплаты, клиенты не увидят ресторан и аккаунт будет заморожен.',
    continueBtn: 'Продолжить',
    goToPaymentBtn: 'Перейти к оплате',
    lockedTitle: 'Модули заблокированы',
    lockedSubtitle:
      'Вы превысили допустимую дату и льготный период. Доступны только оплата и выход.',
    lockedReasonLabel: 'Статус',
    lockedGraceDateLabel: 'Период завершён',
    lockedProofStepTitle: 'Как разблокировать модули',
    lockedProofStepBody:
      'После оплаты прикрепите скриншот на странице оплаты. Команда проверит его и откроет модули.',
    proofUploadedBadge: 'Чек прикреплён',
    openPaymentPageBtn: 'Страница оплаты',
    logout: 'Выйти',
    loggingOut: 'Выход...',
    statuses: {
      pending: 'Ожидание',
      confirmed: 'Подтверждено',
      cancelled: 'Отменено',
      completed: 'Завершено',
    },
    weekdays: ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'],
  },
};

const STATUS_BADGE_CLS: Record<ReservationStatus, string> = {
  pending: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
  confirmed: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  cancelled: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
  completed: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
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
      storageKey: 'allinone-restaurant-auth',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  g.__allinone_supabase__ = client;
  return client;
}

function isUuid(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    val
  );
}

function parseRestaurantLang(val: unknown): LangCode | null {
  if (typeof val !== 'string') return null;
  const cleaned = val.trim().toLowerCase().slice(0, 2);
  return SUPPORTED_LANGS.includes(cleaned as LangCode)
    ? (cleaned as LangCode)
    : null;
}

function getSafeTimezone(timeZone?: string | null): string {
  const clean = typeof timeZone === 'string' ? timeZone.trim() : '';
  return clean || 'Africa/Casablanca';
}

function getCalendarDayKeyInTimezone(
  isoOrDate: string | Date | null | undefined,
  timeZone?: string | null
): string | null {
  if (!isoOrDate) return null;
  const raw = typeof isoOrDate === 'string' ? isoOrDate.trim() : '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;

  const date = typeof isoOrDate === 'string' ? new Date(raw) : isoOrDate;
  if (Number.isNaN(date.getTime())) return null;

  const safeTz = getSafeTimezone(timeZone);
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
    // fallback to UTC
  }
  return date.toISOString().slice(0, 10);
}

function dayKeyToUtcMs(dayKey: string): number {
  const [y, m, d] = dayKey.split('-').map(Number);
  return Date.UTC(y, (m || 1) - 1, d || 1);
}

function formatDateLabel(
  iso: string | null | undefined,
  locale: LangCode,
  timeZone?: string | null
): string | null {
  const dayKey = getCalendarDayKeyInTimezone(iso, timeZone);
  if (!dayKey) return null;
  const parsed = new Date(`${dayKey}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return dayKey;
  try {
    return new Intl.DateTimeFormat(locale, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  } catch {
    return dayKey;
  }
}

function getZonedDateKey(isoString: string, timeZone: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(date);
    const y = parts.find((p) => p.type === 'year')?.value ?? '1970';
    const m = parts.find((p) => p.type === 'month')?.value ?? '01';
    const d = parts.find((p) => p.type === 'day')?.value ?? '01';
    return `${y}-${m}-${d}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function getZonedTimeLabel(isoString: string, timeZone: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '--:--';
  try {
    return new Intl.DateTimeFormat('en-GB', {
      timeZone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  } catch {
    return date.toTimeString().slice(0, 5);
  }
}

function getZonedDateTimeLabel(
  isoString: string,
  timeZone: string,
  locale: string
): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone,
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleString();
  }
}

function formatCountdown(
  targetIso: string,
  nowMs: number,
  nowLabel: string
): { label: string; isNow: boolean } {
  const diffMs = new Date(targetIso).getTime() - nowMs;
  if (diffMs <= 0) {
    return { label: nowLabel, isNow: true };
  }
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  if (days > 0) {
    return { label: `${days}d ${hours}h ${minutes}m`, isNow: false };
  }
  return {
    label: `${String(hours).padStart(2, '0')}:${String(minutes).padStart(
      2,
      '0'
    )}:${String(seconds).padStart(2, '0')}`,
    isNow: false,
  };
}

function buildCalendarDays(monthCursor: Date, timeZone: string) {
  const year = monthCursor.getFullYear();
  const month = monthCursor.getMonth();
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startWeekday = (firstDay.getDay() + 6) % 7;
  const daysInMonth = lastDay.getDate();
  const todayKey = getZonedDateKey(new Date().toISOString(), timeZone);

  const cells: {
    key: string | null;
    dayNumber: number | null;
    isToday: boolean;
    isPast: boolean;
  }[] = [];

  for (let i = 0; i < startWeekday; i++) {
    cells.push({ key: null, dayNumber: null, isToday: false, isPast: false });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const key = `${year}-${String(month + 1).padStart(2, '0')}-${String(
      d
    ).padStart(2, '0')}`;
    cells.push({
      key,
      dayNumber: d,
      isToday: key === todayKey,
      isPast: key < todayKey,
    });
  }

  return cells;
}

export default function RestaurantReservationsPage({
  restaurantId: propRestaurantId,
}: ReservationsPageProps) {
  const router = useRouter();
  const params = useParams<Record<string, string | string[]>>();
  const searchParams = useSearchParams();

  const [restaurant, setRestaurant] = useState<RestaurantMeta | null>(null);
  const [restaurantLang, setRestaurantLang] = useState<LangCode>('ar');
  const langInitializedFromDbRef = useRef(false);
  const [graceModalOpen, setGraceModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [reservations, setReservations] = useState<ReservationRow[]>([]);
  const [clientsMap, setClientsMap] = useState(
    () => new Map<string, ClientProfileRow>()
  );
  const [profileReservation, setProfileReservation] =
    useState<ReservationRow | null>(null);

  const [nextPageIndex, setNextPageIndex] = useState<number>(0);
  const [draftStatuses, setDraftStatuses] = useState<
    Record<string, ReservationStatus>
  >({});
  const [modalStatus, setModalStatus] = useState<ReservationStatus>('pending');
  const [savingId, setSavingId] = useState<string | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [monthCursor, setMonthCursor] = useState<Date>(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState<string>('');

  const t = UI_TEXT[restaurantLang];
  const isRtl = restaurantLang === 'ar';

  const locale = useMemo(() => {
    switch (restaurantLang) {
      case 'ar':
        return 'ar-MA';
      case 'fr':
        return 'fr-FR';
      case 'es':
        return 'es-ES';
      case 'ru':
        return 'ru-RU';
      default:
        return 'en-US';
    }
  }, [restaurantLang]);

  const timeZone = getSafeTimezone(restaurant?.timezone);
  const todayKey = useMemo(
    () => getZonedDateKey(new Date().toISOString(), timeZone),
    [timeZone]
  );

  const routeRestaurantId = useMemo(() => {
    const fromProp = propRestaurantId?.trim();
    const rawParam =
      params?.id ??
      params?.ID ??
      params?.slug ??
      params?.restaurantId ??
      Object.values(params ?? {})[0];
    const fromRoute = Array.isArray(rawParam) ? rawParam[0] : rawParam;
    const fromQuery =
      searchParams?.get('restaurantId') ?? searchParams?.get('id');
    return (fromProp || fromRoute || fromQuery || '').trim();
  }, [propRestaurantId, params, searchParams]);

  const activeRestaurantId = restaurant?.id || routeRestaurantId;

  const paymentHref = useMemo(
    () =>
      activeRestaurantId
        ? `/admin/${encodeURIComponent(activeRestaurantId)}/payment`
        : '/admin',
    [activeRestaurantId]
  );

  const adminBackHref = useMemo(() => {
    const target = (activeRestaurantId || '').trim();
    return target ? `/admin/${target}` : '/admin';
  }, [activeRestaurantId]);

  const subEval = useMemo(() => {
    const tz = getSafeTimezone(restaurant?.timezone);
    const currentDayKey = getCalendarDayKeyInTimezone(new Date(), tz);
    const expiresKey = getCalendarDayKeyInTimezone(
      restaurant?.subscription_expires_at,
      tz
    );
    const graceKey = getCalendarDayKeyInTimezone(
      restaurant?.grace_period_started_at,
      tz
    );

    const isLocked = Boolean(currentDayKey && graceKey && currentDayKey >= graceKey);
    const isInGrace =
      !isLocked &&
      Boolean(currentDayKey && expiresKey && currentDayKey >= expiresKey);

    const daysRemaining =
      currentDayKey && graceKey
        ? Math.max(
            0,
            Math.round(
              (dayKeyToUtcMs(graceKey) - dayKeyToUtcMs(currentDayKey)) /
                MS_PER_DAY
            )
          )
        : null;

    return {
      isLocked,
      isInGrace,
      daysRemaining,
      expiresLabel: formatDateLabel(
        restaurant?.subscription_expires_at,
        restaurantLang,
        tz
      ),
      graceLabel: formatDateLabel(
        restaurant?.grace_period_started_at,
        restaurantLang,
        tz
      ),
      status: restaurant?.subscription_status || 'paid',
      hasProof: Boolean(
        restaurant?.payment_proof_url && restaurant.payment_proof_url.trim()
      ),
    };
  }, [restaurant, restaurantLang]);

  const subscriptionLocked = subEval.isLocked;

  const handleLogout = useCallback(async () => {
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
  }, [router]);

  useEffect(() => {
    langInitializedFromDbRef.current = false;
  }, [routeRestaurantId]);

  useEffect(() => {
    document.documentElement.lang = restaurantLang;
    document.documentElement.dir = isRtl ? 'rtl' : 'ltr';
  }, [restaurantLang, isRtl]);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!profileReservation && !graceModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setProfileReservation(null);
        setGraceModalOpen(false);
      }
    };
    window.addEventListener('keydown', onEsc);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onEsc);
    };
  }, [profileReservation, graceModalOpen]);

  const showToast = useCallback(
    (type: 'success' | 'error', text: string) => {
      setToast({ type, text });
      window.setTimeout(() => {
        setToast((prev) => (prev?.text === text ? null : prev));
      }, 4000);
    },
    []
  );

  const openProfileModal = useCallback((res: ReservationRow) => {
    setProfileReservation(res);
    setModalStatus(res.status);
  }, []);

  const resolveRestaurant = useCallback(
    async (supabase: SupabaseClient): Promise<RestaurantMeta | null> => {
      const candidate = routeRestaurantId;
      const selectCols =
        'id, owner_id, slug, name, logo_url, timezone, preferred_language, is_active, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url';

      if (candidate) {
        const col = isUuid(candidate) ? 'id' : 'slug';
        const { data, error } = await supabase
          .from('restaurants')
          .select(selectCols)
          .eq(col, candidate)
          .maybeSingle();

        if (!error && data) {
          return {
            id: String(data.id),
            owner_id: String(data.owner_id || ''),
            slug: data.slug ? String(data.slug) : null,
            name: String(data.name || ''),
            logo_url: data.logo_url ? String(data.logo_url) : null,
            timezone: String(data.timezone || 'Africa/Casablanca'),
            preferred_language: data.preferred_language
              ? String(data.preferred_language)
              : null,
            is_active: data.is_active,
            subscription_status: data.subscription_status,
            subscription_expires_at: data.subscription_expires_at,
            grace_period_started_at: data.grace_period_started_at,
            payment_proof_url: data.payment_proof_url
              ? String(data.payment_proof_url)
              : null,
          };
        }
      }

      const { data: authData } = await supabase.auth.getUser();
      const uid = authData?.user?.id;
      if (uid) {
        const { data: owned } = await supabase
          .from('restaurants')
          .select(selectCols)
          .eq('owner_id', uid)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        if (owned) {
          return {
            id: String(owned.id),
            owner_id: String(owned.owner_id || ''),
            slug: owned.slug ? String(owned.slug) : null,
            name: String(owned.name || ''),
            logo_url: owned.logo_url ? String(owned.logo_url) : null,
            timezone: String(owned.timezone || 'Africa/Casablanca'),
            preferred_language: owned.preferred_language
              ? String(owned.preferred_language)
              : null,
            is_active: owned.is_active,
            subscription_status: owned.subscription_status,
            subscription_expires_at: owned.subscription_expires_at,
            grace_period_started_at: owned.grace_period_started_at,
            payment_proof_url: owned.payment_proof_url
              ? String(owned.payment_proof_url)
              : null,
          };
        }
      }

      return null;
    },
    [routeRestaurantId]
  );

  const loadReservationsData = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (!supabase) {
      setErrorMsg(t.supabaseNotReady);
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg(null);

    try {
      const rest = await resolveRestaurant(supabase);
      if (!rest) {
        setRestaurant(null);
        setReservations([]);
        setErrorMsg(t.restaurantNotFound);
        return;
      }

      setRestaurant(rest);
      const parsedRestLang = parseRestaurantLang(rest.preferred_language);
      if (parsedRestLang) {
        langInitializedFromDbRef.current = true;
        setRestaurantLang(parsedRestLang);
      }

      const tz = getSafeTimezone(rest.timezone);
      const currentTodayKey = getCalendarDayKeyInTimezone(new Date(), tz) ?? '';
      const expiresKey = getCalendarDayKeyInTimezone(
        rest.subscription_expires_at,
        tz
      );
      const graceKey = getCalendarDayKeyInTimezone(
        rest.grace_period_started_at,
        tz
      );
      const isLockedNow = Boolean(
        currentTodayKey && graceKey && currentTodayKey >= graceKey
      );
      const isInGraceNow =
        !isLockedNow &&
        Boolean(currentTodayKey && expiresKey && currentTodayKey >= expiresKey);
      setGraceModalOpen(isInGraceNow);

      if (currentTodayKey) {
        const [y, m] = currentTodayKey.split('-').map(Number);
        if (y && m) setMonthCursor(new Date(y, m - 1, 1));
      }

      const { data, error } = await supabase
        .from('reservations')
        .select(
          'id, restaurant_id, client_id, guest_name, guest_phone, party_size, reserved_at, status, notes, created_at'
        )
        .eq('restaurant_id', rest.id)
        .order('reserved_at', { ascending: true });

      if (error) throw error;

      const rows = (data ?? []) as ReservationRow[];
      setReservations(rows);

      const nextDrafts: Record<string, ReservationStatus> = {};
      for (const r of rows) {
        nextDrafts[r.id] = r.status;
      }
      setDraftStatuses(nextDrafts);

      const rawClientIds = Array.from(
        new Set(
          rows
            .map((r) => r.client_id)
            .filter((id): id is string => Boolean(id))
        )
      );

      if (rawClientIds.length > 0) {
        const nextMap = new Map<string, ClientProfileRow>();

        const { data: byId } = await supabase
          .from('clients')
          .select(
            'id, user_id, full_name, mobile_number, preferred_language, created_at, updated_at'
          )
          .in('id', rawClientIds);
        for (const c of (byId ?? []) as ClientProfileRow[]) {
          nextMap.set(c.id, c);
        }

        const missingIds = rawClientIds.filter((id) => !nextMap.has(id));
        if (missingIds.length > 0) {
          const { data: byUserId } = await supabase
            .from('clients')
            .select(
              'id, user_id, full_name, mobile_number, preferred_language, created_at, updated_at'
            )
            .in('user_id', missingIds);
          for (const c of (byUserId ?? []) as ClientProfileRow[]) {
            nextMap.set(c.user_id, c);
          }
        }

        setClientsMap(nextMap);
      } else {
        setClientsMap(new Map<string, ClientProfileRow>());
      }

      setSelectedDateKey((prev) => prev || currentTodayKey);
    } catch (err) {
      setErrorMsg((err as { message?: string })?.message || t.loadError);
    } finally {
      setLoading(false);
    }
  }, [resolveRestaurant, t.loadError, t.restaurantNotFound, t.supabaseNotReady]);

  useEffect(() => {
    loadReservationsData();
  }, [loadReservationsData]);

  const deleteReservation = useCallback(
    async (reservation: ReservationRow, successMessage: string) => {
      if (!restaurant || subscriptionLocked) return;
      const supabase = getSupabaseClient();
      if (!supabase) return;

      setDeletingId(reservation.id);
      try {
        const { error } = await supabase
          .from('reservations')
          .delete()
          .eq('id', reservation.id)
          .eq('restaurant_id', restaurant.id);

        if (error) throw error;

        setReservations((prev) => prev.filter((r) => r.id !== reservation.id));
        setDraftStatuses((prev) => {
          const copy = { ...prev };
          delete copy[reservation.id];
          return copy;
        });
        if (profileReservation?.id === reservation.id) {
          setProfileReservation(null);
        }
        showToast('success', successMessage);
      } catch (err) {
        showToast(
          'error',
          (err as { message?: string })?.message || t.deleteError
        );
      } finally {
        setDeletingId(null);
      }
    },
    [restaurant, subscriptionLocked, profileReservation, showToast, t.deleteError]
  );

  const handleAttendanceDecision = async (
    reservation: ReservationRow,
    attended: boolean
  ) => {
    await deleteReservation(
      reservation,
      attended ? t.attendedDeleted : t.noShowDeleted
    );
  };

  const handleSaveStatus = async (
    reservation: ReservationRow,
    nextStatus: ReservationStatus
  ) => {
    if (!restaurant || subscriptionLocked) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (nextStatus === 'completed') {
      await deleteReservation(reservation, t.statusCompletedDeleted);
      return;
    }

    setSavingId(reservation.id);
    try {
      const { error } = await supabase
        .from('reservations')
        .update({ status: nextStatus })
        .eq('id', reservation.id)
        .eq('restaurant_id', restaurant.id);

      if (error) throw error;

      setReservations((prev) =>
        prev.map((r) =>
          r.id === reservation.id ? { ...r, status: nextStatus } : r
        )
      );
      setDraftStatuses((prev) => ({ ...prev, [reservation.id]: nextStatus }));
      if (profileReservation?.id === reservation.id) {
        setProfileReservation((prev) =>
          prev ? { ...prev, status: nextStatus } : null
        );
      }
      showToast('success', t.statusSaved);
    } catch (err) {
      showToast(
        'error',
        (err as { message?: string })?.message || t.saveError
      );
    } finally {
      setSavingId(null);
    }
  };

  const orderedUpcomingReservations = useMemo(() => {
    const active = reservations.filter((r) => r.status !== 'cancelled');
    return [...active].sort(
      (a, b) =>
        new Date(a.reserved_at).getTime() - new Date(b.reserved_at).getTime()
    );
  }, [reservations]);

  const totalNextPages = Math.max(
    1,
    Math.ceil(orderedUpcomingReservations.length / NEXT_PAGE_SIZE)
  );
  const safeNextPage = Math.min(nextPageIndex, totalNextPages - 1);

  useEffect(() => {
    if (nextPageIndex > totalNextPages - 1) {
      setNextPageIndex(Math.max(0, totalNextPages - 1));
    }
  }, [nextPageIndex, totalNextPages]);

  const visibleNextReservations = useMemo(() => {
    const start = safeNextPage * NEXT_PAGE_SIZE;
    return orderedUpcomingReservations.slice(start, start + NEXT_PAGE_SIZE);
  }, [orderedUpcomingReservations, safeNextPage]);

  const countsByDate = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of reservations) {
      const key = getZonedDateKey(r.reserved_at, timeZone);
      if (!key) continue;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [reservations, timeZone]);

  const calendarCells = useMemo(
    () => buildCalendarDays(monthCursor, timeZone),
    [monthCursor, timeZone]
  );

  const monthTitle = useMemo(() => {
    try {
      return new Intl.DateTimeFormat(locale, {
        month: 'long',
        year: 'numeric',
      }).format(monthCursor);
    } catch {
      return `${monthCursor.getFullYear()}-${monthCursor.getMonth() + 1}`;
    }
  }, [monthCursor, locale]);

  const dayReservations = useMemo(() => {
    const targetKey = selectedDateKey || todayKey;
    return reservations
      .filter((r) => getZonedDateKey(r.reserved_at, timeZone) === targetKey)
      .sort(
        (a, b) =>
          new Date(a.reserved_at).getTime() - new Date(b.reserved_at).getTime()
      );
  }, [reservations, selectedDateKey, todayKey, timeZone]);

  const selectedClientProfile = useMemo(() => {
    if (!profileReservation?.client_id) return null;
    return clientsMap.get(profileReservation.client_id) ?? null;
  }, [profileReservation, clientsMap]);

  const graceSubtitleText = t.graceSubtitle
    .replace('{expiresDate}', subEval.expiresLabel || '—')
    .replace('{graceDate}', subEval.graceLabel || '—');

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className="min-h-dvh w-full overflow-x-clip bg-[#06080d] text-[#f4f6fa]"
    >
      {subscriptionLocked ? (
        <main className="mx-auto w-full max-w-2xl px-4 py-12 sm:py-16">
          <section
            role="alert"
            className="rounded-3xl border border-rose-500/35 bg-[#0d1019] p-6 sm:p-8 shadow-2xl space-y-6"
          >
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                <Lock className="w-6 h-6 text-rose-400" aria-hidden />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h1 className="text-lg sm:text-2xl font-black text-rose-400">
                  {t.lockedTitle}
                </h1>
                <p className="text-xs sm:text-sm text-[#98a1b2] leading-relaxed">
                  {t.lockedSubtitle}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5">
                <span className="block text-[#98a1b2] font-bold mb-1">
                  {t.lockedReasonLabel}
                </span>
                <span className="font-black text-rose-400 uppercase">
                  {subEval.status}
                </span>
              </div>
              <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5">
                <span className="block text-[#98a1b2] font-bold mb-1">
                  {t.lockedGraceDateLabel}
                </span>
                <span className="font-black tabular-nums flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-rose-400" aria-hidden />
                  {subEval.graceLabel || '—'}
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-indigo-500/10 border border-indigo-500/25 p-4 sm:p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-indigo-300">
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden />
                  <span>{t.lockedProofStepTitle}</span>
                </div>
                {subEval.hasProof && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold">
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden />
                    {t.proofUploadedBadge}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[#98a1b2] leading-relaxed">
                {t.lockedProofStepBody}
              </p>
            </div>

            <div className="pt-1 flex flex-col sm:flex-row gap-3">
              <Link
                href={paymentHref}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3.5 px-5 text-sm shadow-lg shadow-indigo-600/30 transition"
              >
                <CreditCard className="w-4 h-4 shrink-0" aria-hidden />
                <span>{t.openPaymentPageBtn}</span>
              </Link>

              <button
                type="button"
                onClick={handleLogout}
                disabled={loggingOut}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-rose-500/10 border border-rose-500/25 text-rose-400 hover:bg-rose-500/20 font-black py-3.5 px-5 text-sm transition cursor-pointer disabled:opacity-60"
              >
                {loggingOut ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                ) : (
                  <LogOut className="w-4 h-4" aria-hidden />
                )}
                <span>{loggingOut ? t.loggingOut : t.logout}</span>
              </button>
            </div>
          </section>
        </main>
      ) : (
        <div className="mx-auto w-full max-w-[1200px] min-h-dvh px-3 sm:px-6 lg:px-8 py-4 sm:py-6 pb-14 space-y-5">
          {/* HEADER */}
          <header className="flex items-center justify-between gap-2.5 bg-[#0d1019] border border-white/10 rounded-2xl px-3.5 sm:px-5 py-3 min-w-0">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => router.push(adminBackHref)}
                className="h-9 px-3 rounded-xl bg-[#131724] border border-white/15 hover:border-indigo-500/60 transition inline-flex items-center gap-1.5 text-xs font-black cursor-pointer shrink-0"
              >
                {isRtl ? (
                  <ArrowRight
                    className="w-4 h-4 text-indigo-400"
                    aria-hidden
                  />
                ) : (
                  <ArrowLeft
                    className="w-4 h-4 text-indigo-400"
                    aria-hidden
                  />
                )}
                <span>{t.back}</span>
              </button>

              {restaurant?.logo_url ? (
                <img
                  src={restaurant.logo_url}
                  alt={restaurant.name}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl object-cover border border-white/15 shrink-0"
                />
              ) : (
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center shrink-0">
                  <UtensilsCrossed
                    className="w-5 h-5 text-indigo-400"
                    aria-hidden
                  />
                </div>
              )}

              <div className="min-w-0">
                <h1 className="text-sm sm:text-lg font-black truncate">
                  {restaurant?.name || t.pageTitle}
                </h1>
                <p className="text-[11px] text-[#98a1b2] truncate hidden sm:block">
                  {t.pageTitle}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {subEval.isInGrace && subEval.daysRemaining !== null && (
                <button
                  type="button"
                  onClick={() => setGraceModalOpen(true)}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[11px] sm:text-xs font-black shrink-0 animate-pulse cursor-pointer"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span className="tabular-nums">
                    {t.lockedPageInPrefix} {subEval.daysRemaining}{' '}
                    {t.lockedPageInSuffix}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={loadReservationsData}
                disabled={loading}
                aria-label={t.refresh}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#131724] border border-white/15 flex items-center justify-center hover:border-indigo-500/60 transition cursor-pointer shrink-0 disabled:opacity-60"
              >
                <RefreshCw
                  className={`w-4 h-4 text-indigo-400 ${
                    loading ? 'animate-spin' : ''
                  }`}
                  aria-hidden
                />
              </button>
            </div>
          </header>

          {/* TOAST */}
          {toast && (
            <div
              role="status"
              className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-bold border ${
                toast.type === 'success'
                  ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'
                  : 'bg-rose-500/12 border-rose-500/30 text-rose-300'
              }`}
            >
              {toast.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
              )}
              <span className="break-words">{toast.text}</span>
            </div>
          )}

          {/* MAIN GRID */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            {/* LEFT / TOP COLUMN */}
            <div className="lg:col-span-5 space-y-5 min-w-0">
              {/* NEXT RESERVATIONS */}
              <section className="rounded-3xl bg-gradient-to-br from-indigo-600/20 via-[#0d1019] to-violet-600/15 border border-indigo-500/35 p-4 sm:p-5 shadow-xl space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-black text-indigo-300">
                    <CalendarClock
                      className="w-4 h-4 text-indigo-400 shrink-0"
                      aria-hidden
                    />
                    <span>{t.nextReservations}</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-bold text-[#98a1b2] tabular-nums me-1">
                      {safeNextPage + 1}/{totalNextPages}
                    </span>
                    <button
                      type="button"
                      disabled={safeNextPage <= 0}
                      onClick={() =>
                        setNextPageIndex((p) => Math.max(0, p - 1))
                      }
                      aria-label={t.prev}
                      className="h-7 px-2 rounded-lg bg-[#131724] border border-white/15 text-[11px] font-bold inline-flex items-center gap-0.5 hover:border-indigo-500/60 cursor-pointer disabled:opacity-35"
                    >
                      {isRtl ? (
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden />
                      ) : (
                        <ChevronLeft className="w-3.5 h-3.5" aria-hidden />
                      )}
                      <span>{t.prev}</span>
                    </button>
                    <button
                      type="button"
                      disabled={safeNextPage >= totalNextPages - 1}
                      onClick={() =>
                        setNextPageIndex((p) =>
                          Math.min(totalNextPages - 1, p + 1)
                        )
                      }
                      aria-label={t.next}
                      className="h-7 px-2 rounded-lg bg-[#131724] border border-white/15 text-[11px] font-bold inline-flex items-center gap-0.5 hover:border-indigo-500/60 cursor-pointer disabled:opacity-35"
                    >
                      <span>{t.next}</span>
                      {isRtl ? (
                        <ChevronLeft className="w-3.5 h-3.5" aria-hidden />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5" aria-hidden />
                      )}
                    </button>
                  </div>
                </div>

                {loading ? (
                  <div className="py-6 flex items-center justify-center gap-2 text-xs text-[#98a1b2]">
                    <Loader2
                      className="w-4 h-4 animate-spin text-indigo-400"
                      aria-hidden
                    />
                    <span>{t.loading}</span>
                  </div>
                ) : visibleNextReservations.length === 0 ? (
                  <div className="py-5 text-center text-xs text-[#98a1b2] font-bold">
                    {t.noUpcoming}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {visibleNextReservations.map((res, idx) => {
                      const globalIndex = safeNextPage * NEXT_PAGE_SIZE + idx;
                      const cd = formatCountdown(res.reserved_at, nowMs, t.now);
                      const isBusy =
                        deletingId === res.id || savingId === res.id;

                      return (
                        <div
                          key={res.id}
                          className="rounded-2xl bg-black/35 border border-white/10 p-3.5 space-y-2.5 min-w-0"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-6 h-6 rounded-lg bg-indigo-500/20 text-indigo-300 text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">
                                {globalIndex + 1}
                              </span>
                              <h2 className="text-sm font-black truncate">
                                {res.guest_name}
                              </h2>
                            </div>

                            <div
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black tabular-nums border shrink-0 ${
                                cd.isNow
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 animate-pulse'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                              }`}
                            >
                              <Timer className="w-3 h-3" aria-hidden />
                              <span>{cd.label}</span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#cbd5e1]">
                            <span className="truncate">
                              {getZonedDateTimeLabel(
                                res.reserved_at,
                                timeZone,
                                locale
                              )}
                            </span>
                            <span className="font-bold tabular-nums shrink-0">
                              {res.party_size} {t.people}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-lg text-[10px] font-black border shrink-0 ${
                                STATUS_BADGE_CLS[res.status]
                              }`}
                            >
                              {t.statuses[res.status]}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                            <button
                              type="button"
                              onClick={() => openProfileModal(res)}
                              className="py-2 px-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/30 text-indigo-200 text-[11px] font-black inline-flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Eye
                                className="w-3.5 h-3.5 shrink-0"
                                aria-hidden
                              />
                              <span className="truncate">{t.viewProfile}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleAttendanceDecision(res, true)}
                              className="py-2 px-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-black inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              {deletingId === res.id ? (
                                <Loader2
                                  className="w-3.5 h-3.5 animate-spin shrink-0"
                                  aria-hidden
                                />
                              ) : (
                                <UserCheck
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden
                                />
                              )}
                              <span className="truncate">{t.attend}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() =>
                                handleAttendanceDecision(res, false)
                              }
                              className="py-2 px-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-60"
                            >
                              {deletingId === res.id ? (
                                <Loader2
                                  className="w-3.5 h-3.5 animate-spin shrink-0"
                                  aria-hidden
                                />
                              ) : (
                                <UserX
                                  className="w-3.5 h-3.5 shrink-0"
                                  aria-hidden
                                />
                              )}
                              <span className="truncate">{t.noShow}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* CALENDAR */}
              <section className="bg-[#0d1019] border border-white/10 rounded-3xl p-4 sm:p-5 space-y-3 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 text-sm font-black min-w-0">
                    <Calendar
                      className="w-4 h-4 text-emerald-400 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">{monthTitle}</span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      aria-label="Previous month"
                      onClick={() =>
                        setMonthCursor(
                          (prev) =>
                            new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                        )
                      }
                      className="w-8 h-8 rounded-xl bg-[#131724] border border-white/10 flex items-center justify-center hover:border-indigo-500/50 cursor-pointer"
                    >
                      {isRtl ? (
                        <ChevronRight className="w-4 h-4" aria-hidden />
                      ) : (
                        <ChevronLeft className="w-4 h-4" aria-hidden />
                      )}
                    </button>
                    <button
                      type="button"
                      aria-label="Next month"
                      onClick={() =>
                        setMonthCursor(
                          (prev) =>
                            new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                        )
                      }
                      className="w-8 h-8 rounded-xl bg-[#131724] border border-white/10 flex items-center justify-center hover:border-indigo-500/50 cursor-pointer"
                    >
                      {isRtl ? (
                        <ChevronLeft className="w-4 h-4" aria-hidden />
                      ) : (
                        <ChevronRight className="w-4 h-4" aria-hidden />
                      )}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[#98a1b2]">
                  {t.weekdays.map((d) => (
                    <div key={d} className="py-1">
                      {d}
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {calendarCells.map((cell, idx) => {
                    if (!cell.key || cell.dayNumber === null) {
                      return <div key={`empty-${idx}`} className="h-10" />;
                    }
                    const count = countsByDate.get(cell.key) ?? 0;
                    const isSelected =
                      cell.key === (selectedDateKey || todayKey);
                    const hasReservations = count > 0;

                    return (
                      <button
                        key={cell.key}
                        type="button"
                        onClick={() => setSelectedDateKey(cell.key!)}
                        className={`h-10 rounded-xl flex flex-col items-center justify-center text-xs font-black transition relative cursor-pointer border ${
                          isSelected
                            ? 'bg-indigo-600 text-white border-indigo-300 ring-2 ring-emerald-400/50'
                            : hasReservations
                            ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/60 hover:bg-emerald-500/35'
                            : cell.isPast
                            ? 'bg-white/[0.02] text-white/35 border-transparent hover:border-white/10'
                            : cell.isToday
                            ? 'bg-white/10 text-white border-white/25'
                            : 'bg-[#131724] text-[#f4f6fa] border-white/5 hover:border-indigo-500/40'
                        }`}
                      >
                        <span className="tabular-nums">{cell.dayNumber}</span>
                        {hasReservations && (
                          <span className="text-[9px] leading-none font-black text-emerald-300 tabular-nums">
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>

            {/* RIGHT / BOTTOM COLUMN */}
            <section className="lg:col-span-7 space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2 px-1 flex-wrap">
                <h2 className="text-sm sm:text-base font-black">
                  {t.dayReservations}{' '}
                  <span className="text-emerald-400 tabular-nums">
                    {selectedDateKey || todayKey}
                  </span>
                </h2>
                <span className="text-xs font-bold text-[#98a1b2] tabular-nums">
                  {dayReservations.length} {t.reservationCount}
                </span>
              </div>

              {errorMsg ? (
                <div className="bg-rose-500/10 border border-rose-500/25 text-rose-300 rounded-2xl p-4 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
                  <span className="break-words">{errorMsg}</span>
                </div>
              ) : dayReservations.length === 0 ? (
                <div className="bg-[#0d1019] border border-white/10 rounded-2xl p-8 text-center text-xs text-[#98a1b2] font-bold">
                  {t.noDayReservations}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {dayReservations.map((res) => {
                    const draftStatus = draftStatuses[res.id] ?? res.status;
                    const isBusy =
                      deletingId === res.id || savingId === res.id;

                    return (
                      <article
                        key={res.id}
                        className="bg-[#0d1019] border border-white/10 rounded-2xl p-4 space-y-3 min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-300 text-xs font-black tabular-nums shrink-0">
                              <Clock className="w-3.5 h-3.5" aria-hidden />
                              {getZonedTimeLabel(res.reserved_at, timeZone)}
                            </span>
                            <h3 className="text-sm font-black truncate">
                              {res.guest_name}
                            </h3>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openProfileModal(res)}
                              aria-label={t.viewProfile}
                              title={t.viewProfile}
                              className="w-8 h-8 rounded-xl bg-indigo-500/15 border border-indigo-400/30 text-indigo-300 flex items-center justify-center hover:bg-indigo-500/25 cursor-pointer"
                            >
                              <Eye className="w-4 h-4" aria-hidden />
                            </button>
                            <span
                              className={`px-2 py-1 rounded-lg text-[10px] font-black border ${
                                STATUS_BADGE_CLS[res.status]
                              }`}
                            >
                              {t.statuses[res.status]}
                            </span>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-xs text-[#cbd5e1]">
                          <div className="bg-[#131724] rounded-xl px-3 py-2 flex items-center gap-2 min-w-0">
                            <Phone
                              className="w-3.5 h-3.5 text-indigo-400 shrink-0"
                              aria-hidden
                            />
                            <span className="truncate tabular-nums" dir="ltr">
                              {res.guest_phone || '—'}
                            </span>
                          </div>

                          <div className="bg-[#131724] rounded-xl px-3 py-2 flex items-center gap-2 min-w-0">
                            <Users
                              className="w-3.5 h-3.5 text-emerald-400 shrink-0"
                              aria-hidden
                            />
                            <span className="font-bold tabular-nums truncate">
                              {res.party_size} {t.people}
                            </span>
                          </div>
                        </div>

                        {res.notes && (
                          <div className="bg-[#131724] rounded-xl px-3 py-2 text-xs text-[#98a1b2] flex items-start gap-2">
                            <FileText
                              className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5"
                              aria-hidden
                            />
                            <span className="break-words">{res.notes}</span>
                          </div>
                        )}

                        <div className="flex items-center gap-2">
                          <select
                            aria-label={t.status}
                            value={draftStatus}
                            disabled={isBusy}
                            onChange={(e) =>
                              setDraftStatuses((prev) => ({
                                ...prev,
                                [res.id]: e.target.value as ReservationStatus,
                              }))
                            }
                            className="flex-1 min-w-0 bg-[#131724] border border-white/15 rounded-xl px-3 py-2 text-xs font-bold text-[#f4f6fa] focus:outline-none focus:border-indigo-500"
                          >
                            {STATUS_OPTIONS.map((st) => (
                              <option key={st} value={st}>
                                {t.statuses[st]}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleSaveStatus(res, draftStatus)}
                            className="py-2 px-3.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 shrink-0"
                          >
                            {savingId === res.id ? (
                              <Loader2
                                className="w-3.5 h-3.5 animate-spin"
                                aria-hidden
                              />
                            ) : (
                              <Save className="w-3.5 h-3.5" aria-hidden />
                            )}
                            <span>{savingId === res.id ? t.saving : t.save}</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-0.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAttendanceDecision(res, true)}
                            className="py-2 px-3 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            {deletingId === res.id ? (
                              <Loader2
                                className="w-3.5 h-3.5 animate-spin"
                                aria-hidden
                              />
                            ) : (
                              <UserCheck className="w-3.5 h-3.5" aria-hidden />
                            )}
                            <span className="truncate">{t.guestAttend}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAttendanceDecision(res, false)}
                            className="py-2 px-3 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            {deletingId === res.id ? (
                              <Loader2
                                className="w-3.5 h-3.5 animate-spin"
                                aria-hidden
                              />
                            ) : (
                              <UserX className="w-3.5 h-3.5" aria-hidden />
                            )}
                            <span className="truncate">{t.guestNotAttend}</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* GRACE PERIOD MODAL */}
      {graceModalOpen && !subscriptionLocked && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setGraceModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-amber-400/35 bg-[#0d1019] p-5 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/35 flex items-center justify-center shrink-0">
                  <AlertTriangle
                    className="w-5 h-5 text-amber-300"
                    aria-hidden
                  />
                </div>
                <h2 className="text-base font-black text-amber-300">
                  {t.graceTitle}
                </h2>
              </div>
              <button
                type="button"
                aria-label={t.close}
                onClick={() => setGraceModalOpen(false)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-[#98a1b2] leading-relaxed">
              {graceSubtitleText}
            </p>

            <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5 space-y-2 text-xs">
              {subEval.expiresLabel && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#98a1b2] font-bold">
                    {t.graceExpiresLabel}
                  </span>
                  <span className="font-black tabular-nums">
                    {subEval.expiresLabel}
                  </span>
                </div>
              )}
              {subEval.graceLabel && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-amber-300 font-bold">
                    {t.graceEndsLabel}
                  </span>
                  <span className="font-black text-amber-300 tabular-nums">
                    {subEval.graceLabel}
                  </span>
                </div>
              )}
              {subEval.daysRemaining !== null && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[#98a1b2] font-bold">
                    {t.graceDaysLeftLabel}
                  </span>
                  <span className="font-black tabular-nums">
                    {subEval.daysRemaining} {t.lockedPageInSuffix}
                  </span>
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-3 text-xs text-rose-300 leading-relaxed font-semibold">
              {t.graceWarningNote}
            </div>

            <div className="flex flex-col sm:flex-row gap-2 pt-1">
              <Link
                href={paymentHref}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3 px-4 text-xs sm:text-sm transition"
              >
                <CreditCard className="w-4 h-4 shrink-0" aria-hidden />
                <span>{t.goToPaymentBtn}</span>
              </Link>
              <button
                type="button"
                onClick={() => setGraceModalOpen(false)}
                className="rounded-2xl bg-white/10 hover:bg-white/15 font-bold py-3 px-4 text-xs sm:text-sm transition cursor-pointer"
              >
                {t.continueBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VIEW PROFILE MODAL */}
      {profileReservation && !subscriptionLocked && (
        <div
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
          onClick={() => setProfileReservation(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            dir={isRtl ? 'rtl' : 'ltr'}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-[#0d1019] border border-white/15 p-5 space-y-4 shadow-2xl max-h-[90dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-base font-black">
                <User className="w-4 h-4 text-indigo-400" aria-hidden />
                <span>{t.modalTitle}</span>
              </div>
              <button
                type="button"
                aria-label={t.close}
                onClick={() => setProfileReservation(null)}
                className="w-8 h-8 rounded-full bg-[#131724] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>
            </div>

            <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5 space-y-2 text-xs">
              <div className="text-[11px] font-black text-indigo-300">
                {t.clientSection}
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#98a1b2]">{t.fullName}:</span>
                <span className="font-bold text-end">
                  {selectedClientProfile?.full_name ||
                    profileReservation.guest_name}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#98a1b2]">{t.phone}:</span>
                <span className="font-bold tabular-nums" dir="ltr">
                  {selectedClientProfile?.mobile_number ||
                    profileReservation.guest_phone ||
                    '—'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#98a1b2]">{t.preferredLang}:</span>
                <span className="font-bold">
                  {selectedClientProfile?.preferred_language
                    ? UI_TEXT[
                        parseRestaurantLang(
                          selectedClientProfile.preferred_language
                        ) ?? restaurantLang
                      ].langLabel
                    : '—'}
                </span>
              </div>
            </div>

            <div className="rounded-2xl bg-[#131724] border border-white/10 p-3.5 space-y-2 text-xs">
              <div className="text-[11px] font-black text-emerald-300">
                {t.reservationSection}
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#98a1b2]">{t.dateTime}:</span>
                <span className="font-bold text-end">
                  {getZonedDateTimeLabel(
                    profileReservation.reserved_at,
                    timeZone,
                    locale
                  )}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#98a1b2]">{t.partySize}:</span>
                <span className="font-bold tabular-nums">
                  {profileReservation.party_size}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[#98a1b2]">{t.status}:</span>
                <select
                  aria-label={t.status}
                  value={modalStatus}
                  disabled={
                    savingId === profileReservation.id ||
                    deletingId === profileReservation.id
                  }
                  onChange={(e) =>
                    setModalStatus(e.target.value as ReservationStatus)
                  }
                  className="bg-[#0d1019] border border-white/15 rounded-xl px-2.5 py-1.5 text-xs font-bold text-[#f4f6fa] focus:outline-none focus:border-indigo-500"
                >
                  {STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {t.statuses[st]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#98a1b2]">{t.notes}:</span>
                <span className="font-bold text-end break-words">
                  {profileReservation.notes || '—'}
                </span>
              </div>
              <div className="flex justify-between gap-2 font-mono text-[10px] text-[#98a1b2]">
                <span className="inline-flex items-center gap-1 shrink-0">
                  <Mail className="w-3 h-3" aria-hidden /> {t.createdAt}:
                </span>
                <span className="text-end">
                  {new Date(profileReservation.created_at).toLocaleString(
                    locale
                  )}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={
                savingId === profileReservation.id ||
                deletingId === profileReservation.id
              }
              onClick={() => handleSaveStatus(profileReservation, modalStatus)}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              {savingId === profileReservation.id ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
              ) : (
                <Save className="w-4 h-4" aria-hidden />
              )}
              <span>{savingId === profileReservation.id ? t.saving : t.save}</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={
                  deletingId === profileReservation.id ||
                  savingId === profileReservation.id
                }
                onClick={() => handleAttendanceDecision(profileReservation, true)}
                className="py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {t.guestAttend}
              </button>
              <button
                type="button"
                disabled={
                  deletingId === profileReservation.id ||
                  savingId === profileReservation.id
                }
                onClick={() =>
                  handleAttendanceDecision(profileReservation, false)
                }
                className="py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {t.guestNotAttend}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}