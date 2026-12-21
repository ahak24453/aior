'use client';

import {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  type FormEvent,
} from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { useParams, usePathname, useRouter } from 'next/navigation';
import {
  ChefHat,
  KeyRound,
  LogOut,
  Moon,
  Sun,
  Clock,
  CalendarDays,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Eye,
  EyeOff,
  UserCog,
  Store,
  MapPin,
  Coffee,
  X,
  Navigation,
  ScanFace,
  Camera,
  Image as ImageIcon,
  BellOff,
  Trash2,
  Palmtree,
  Send,
  ChevronLeft,
  ChevronRight,
  MonitorSmartphone,
  ShieldCheck,
  Sparkles,
  RefreshCw,
  Repeat,
} from 'lucide-react';
import {
  extractCoordsFromMapsUrl,
  resolveGoogleMapsCoords,
  haversineDistanceMeters,
  type LatLng,
} from '@/lib/googleMaps';

/* ============================================================
   TYPES & CONSTANTS
   ============================================================ */
type LangCode = 'en' | 'ar' | 'es' | 'fr' | 'ru';
type StaffRole = 'chef' | 'waiter' | 'cashier';
type AttendanceStatus = 'present' | 'late' | 'absent' | 'off' | 'overtime';
type DayNoteType = 'none' | 'vacation' | 'holiday' | 'day_off';
type LeaveType = 'vacation' | 'holiday';
type ApprovalStatus = 'pending' | 'approved' | 'rejected';
type WeekDayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';
type PunchActionType = 'check_in' | 'check_out' | 'break_toggle';

interface TimeRange {
  start: string;
  end: string | null;
}

interface StaffSessionMember {
  id: string;
  restaurant_id: string;
  full_name: string;
  role: StaffRole;
  phone: string | null;
  username: string;
  is_active: boolean;
  preferred_language: LangCode;
  restaurant_name?: string | null;
}

interface StaffAttendance {
  id: string;
  restaurant_id: string;
  staff_id: string;
  work_date: string;
  status: AttendanceStatus;
  check_in: string | null;
  check_out: string | null;
  late_minutes?: number | null;
  overtime_minutes?: number | null;
  notes: string | null;
  created_at?: string;
}

interface MonthlyScheduleRow {
  id: string;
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

interface StaffLeaveRequest {
  id: string;
  restaurant_id: string;
  staff_id: string;
  leave_type: LeaveType;
  date_from: string;
  date_to: string;
  reason: string | null;
  approval_status: ApprovalStatus;
  reviewed_at: string | null;
  created_at: string;
}

interface GeoCoords extends LatLng {
  accuracy?: number;
}

const SUPPORTED_LANGS: { code: LangCode; label: string }[] = [
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'العربية' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'ru', label: 'Русский' },
];

const ROLE_POS_SEGMENTS: Record<StaffRole, 'kitchen' | 'pos' | 'cashier'> = {
  chef: 'kitchen',
  waiter: 'pos',
  cashier: 'cashier',
};

function isStaffRole(v: unknown): v is StaffRole {
  return v === 'chef' || v === 'waiter' || v === 'cashier';
}

const PORTAL_COPY: Record<
  LangCode,
  {
    portalSubtitle: string;
    signInBadge: string;
    welcomeTitle: string;
    welcomeDesc: string;
    restaurantName: string;
    username: string;
    password: string;
    signIn: string;
    pos: string;
    profile: string;
    signOut: string;
    editProfileTitle: string;
    editProfileDesc: string;
    fullName: string;
    phone: string;
    currentPassword: string;
    newPassword: string;
    repeatPassword: string;
    faceIdPhoto: string;
    camera: string;
    upload: string;
    delete: string;
    captureNow: string;
    saveChanges: string;
    vacationTab: string;
    attendanceTab: string;
    scheduleTab: string;
    locationTitle: string;
    refreshGps: string;
    checkIn: string;
    checkInNextShift: string;
    outsideShiftWindow: string;
    workingHoursLabel: string;
    breakIn: string;
    breakOut: string;
    checkOut: string;
    checkedOut: string;
    holidaysRequestCard: string;
    delayAbsentOvertimeStatus: string;
    myAttendanceTitle: string;
    thisWeekSchedule: string;
    nextWeekBtn: string;
    currentWeekBtn: string;
    vacationRequestTitle: string;
    vacationRequestDesc: string;
    leaveType: string;
    vacation: string;
    holiday: string;
    dateFrom: string;
    dateTo: string;
    reason: string;
    reasonPlaceholder: string;
    submitRequest: string;
    myRequests: string;
    noRequests: string;
    pending: string;
    dateCol: string;
    scheduledCol: string;
    inCol: string;
    breakCol: string;
    outCol: string;
    punctualityCol: string;
    durationCol: string;
    onTime: string;
    late: string;
    overtime: string;
    earlyExit: string;
    dayOff: string;
    absent: string;
    notSet: string;
    today: string;
    faceSaved: string;
    shiftEndedTitle: string;
    shiftEndedDesc: string;
    stopNotification: string;
    timesLabel: string;
    shiftStartLabel: string;
    shiftEndLabel: string;
    workedDurationLabel: string;
    currentStatusLabel: string;
    onBreakStatus: string;
    notCheckedInStatus: string;
    splitShiftReadyStatus: string;
    retakePhoto: string;
    verifyAndPunch: string;
    enrollAndPunch: string;
    restaurantClockLabel: string;
    shiftsCountLabel: string;
  }
> = {
  en: {
    portalSubtitle: 'Staff Portal',
    signInBadge: 'Staff Sign In',
    welcomeTitle: 'Welcome to Your Staff Space',
    welcomeDesc:
      'Sign in with your credentials to view attendance, weekly schedule, and leave requests.',
    restaurantName: 'Restaurant Name',
    username: 'Username',
    password: 'Password',
    signIn: 'Sign In',
    pos: 'POS',
    profile: 'Profile',
    signOut: 'Sign out',
    editProfileTitle: 'Edit Profile',
    editProfileDesc:
      'Update your name, phone, language, password, or Face ID photo.',
    fullName: 'Full Name',
    phone: 'Phone Number',
    currentPassword: 'Current Password',
    newPassword: 'New Password',
    repeatPassword: 'Repeat New Password',
    faceIdPhoto: 'Face ID Photo',
    camera: 'Camera',
    upload: 'Upload',
    delete: 'Delete',
    captureNow: 'Capture Photo',
    saveChanges: 'Save Changes',
    vacationTab: 'Vacation Request',
    attendanceTab: 'My Attendance',
    scheduleTab: 'Weekly Schedule',
    locationTitle: 'Location & Attendance',
    refreshGps: 'Refresh GPS',
    checkIn: 'Check In',
    checkInNextShift: 'Check In (Split Shift)',
    outsideShiftWindow: 'Outside Shift Window',
    workingHoursLabel: 'Working Hours',
    breakIn: 'Break In',
    breakOut: 'Break Out',
    checkOut: 'Check Out',
    checkedOut: 'Checked Out',
    holidaysRequestCard: 'Holidays Request',
    delayAbsentOvertimeStatus: 'Delay / Absent / Overtime',
    myAttendanceTitle: 'Current Month Attendance',
    thisWeekSchedule: 'Weekly Schedule (Mon → Sun)',
    nextWeekBtn: 'Next Week',
    currentWeekBtn: 'Current Week',
    vacationRequestTitle: 'Vacation / Holiday Request',
    vacationRequestDesc:
      'Submit a request for owner approval. Approved leaves sync automatically.',
    leaveType: 'Request Type',
    vacation: 'Vacation',
    holiday: 'Holiday',
    dateFrom: 'From Date',
    dateTo: 'To Date',
    reason: 'Reason',
    reasonPlaceholder: 'Reason (optional)',
    submitRequest: 'Submit Request',
    myRequests: 'My Requests',
    noRequests: 'No leave or holiday requests yet.',
    pending: 'Pending',
    dateCol: 'Day / Date',
    scheduledCol: 'Scheduled',
    inCol: 'Check In',
    breakCol: 'Break',
    outCol: 'Check Out',
    punctualityCol: 'Status / Delay / OT',
    durationCol: 'Hours',
    onTime: 'On Time',
    late: 'Late',
    overtime: 'Overtime',
    earlyExit: 'Early Exit',
    dayOff: 'Day Off',
    absent: 'Absent',
    notSet: 'Not set',
    today: 'Today',
    faceSaved: 'Face ID Enrolled',
    shiftEndedTitle: 'Shift ending soon',
    shiftEndedDesc:
      'Your shift ends in 10 minutes or less. Repeats every 10 minutes until stopped or checked out.',
    stopNotification: 'Stop Notification',
    timesLabel: 'times',
    shiftStartLabel: 'Shift Start',
    shiftEndLabel: 'Shift End',
    workedDurationLabel: 'Worked Duration',
    currentStatusLabel: 'Current Status',
    onBreakStatus: 'On Break',
    notCheckedInStatus: 'Not Checked In',
    splitShiftReadyStatus: 'Shift Closed (Ready for Split)',
    retakePhoto: 'Retake',
    verifyAndPunch: 'Verify & Confirm',
    enrollAndPunch: 'Enroll & Confirm',
    restaurantClockLabel: 'Restaurant Time',
    shiftsCountLabel: 'Shifts',
  },
  ar: {
    portalSubtitle: 'بوابة فريق العمل',
    signInBadge: 'دخول الموظف',
    welcomeTitle: 'مرحباً بك في مساحة الفريق',
    welcomeDesc:
      'أدخل اسم المستخدم وكلمة السر للاطلاع على حضورك وجدول عملك وطلبات الإجازة.',
    restaurantName: 'اسم المطعم',
    username: 'اسم المستخدم',
    password: 'كلمة السر',
    signIn: 'تسجيل الدخول',
    pos: 'POS',
    profile: 'حسابي',
    signOut: 'خروج',
    editProfileTitle: 'تعديل الملف الشخصي',
    editProfileDesc: 'حدّث الاسم، الهاتف، اللغة، كلمة السر، أو صورة Face ID.',
    fullName: 'الاسم الكامل',
    phone: 'رقم الهاتف',
    currentPassword: 'كلمة المرور القديمة',
    newPassword: 'كلمة المرور الجديدة',
    repeatPassword: 'إعادة كلمة المرور الجديدة',
    faceIdPhoto: 'صورة Face ID',
    camera: 'كاميرا',
    upload: 'ملف',
    delete: 'حذف',
    captureNow: 'التقاط الصورة',
    saveChanges: 'حفظ التغييرات',
    vacationTab: 'طلب إجازة',
    attendanceTab: 'حضوري',
    scheduleTab: 'جدول الأسبوع',
    locationTitle: 'الموقع والحضور',
    refreshGps: 'تحديث GPS',
    checkIn: 'دخول العمل',
    checkInNextShift: 'دخول فترة ثانية (Split)',
    outsideShiftWindow: 'خارج نطاق وقت العمل',
    workingHoursLabel: 'ساعات العمل',
    breakIn: 'بدء الاستراحة',
    breakOut: 'إنهاء الاستراحة',
    checkOut: 'خروج من العمل',
    checkedOut: 'تم الخروج',
    holidaysRequestCard: 'Holidays Request',
    delayAbsentOvertimeStatus: 'Delay / Absent / Overtime',
    myAttendanceTitle: 'حضور الشهر الحالي',
    thisWeekSchedule: 'Weekly Schedule (Mon → Sun)',
    nextWeekBtn: 'الأسبوع المقبل',
    currentWeekBtn: 'الأسبوع الحالي',
    vacationRequestTitle: 'طلب إجازة أو عطلة',
    vacationRequestDesc:
      'أرسل طلبك إلى إدارة المطعم وسيتم تحديث جدولك تلقائياً بعد الموافقة.',
    leaveType: 'نوع الطلب',
    vacation: 'إجازة',
    holiday: 'عطلة',
    dateFrom: 'من تاريخ',
    dateTo: 'إلى تاريخ',
    reason: 'السبب',
    reasonPlaceholder: 'سبب الإجازة أو العطلة (اختياري)',
    submitRequest: 'إرسال الطلب',
    myRequests: 'طلباتي السابقة',
    noRequests: 'لا توجد طلبات إجازة أو عطلة بعد.',
    pending: 'قيد الانتظار',
    dateCol: 'اليوم / التاريخ',
    scheduledCol: 'المجدول',
    inCol: 'الدخول',
    breakCol: 'الاستراحة',
    outCol: 'الخروج',
    punctualityCol: 'الحالة / التأخير / الإضافي',
    durationCol: 'المدة',
    onTime: 'في الوقت',
    late: 'تأخير',
    overtime: 'إضافي',
    earlyExit: 'خروج مبكر',
    dayOff: 'راحة',
    absent: 'غياب',
    notSet: 'غير محدد',
    today: 'اليوم',
    faceSaved: 'بصمة الوجه محفوظة',
    shiftEndedTitle: 'تنبيه: اقترب انتهاء وقت عملك',
    shiftEndedDesc:
      'يظهر التنبيه قبل نهاية الدوام بـ 10 دقائق ويتكرر كل 10 دقائق حتى توقفه أو تسجل الخروج (مناسب للوقت الإضافي).',
    stopNotification: 'إيقاف التنبيه',
    timesLabel: 'مرات',
    shiftStartLabel: 'بداية الدوام',
    shiftEndLabel: 'نهاية الدوام',
    workedDurationLabel: 'مدة العمل',
    currentStatusLabel: 'الحالة الحالية',
    onBreakStatus: 'في استراحة',
    notCheckedInStatus: 'لم يسجل الدخول',
    splitShiftReadyStatus: 'منتهي (متاح لدورية Split)',
    retakePhoto: 'إعادة الالتقاط',
    verifyAndPunch: 'تحقق وتأكيد',
    enrollAndPunch: 'حفظ وتأكيد',
    restaurantClockLabel: 'توقيت المطعم',
    shiftsCountLabel: 'فترات',
  },
  fr: {
    portalSubtitle: 'Portail équipe',
    signInBadge: 'Connexion employé',
    welcomeTitle: 'Bienvenue dans votre espace',
    welcomeDesc:
      'Connectez-vous pour consulter votre présence, votre planning et vos congés.',
    restaurantName: 'Nom du restaurant',
    username: 'Identifiant',
    password: 'Mot de passe',
    signIn: 'Connexion',
    pos: 'POS',
    profile: 'Profil',
    signOut: 'Déconnexion',
    editProfileTitle: 'Modifier le profil',
    editProfileDesc:
      'Modifiez votre nom, téléphone, langue, mot de passe ou photo Face ID.',
    fullName: 'Nom complet',
    phone: 'Téléphone',
    currentPassword: 'Mot de passe actuel',
    newPassword: 'Nouveau mot de passe',
    repeatPassword: 'Confirmer le nouveau mot de passe',
    faceIdPhoto: 'Photo Face ID',
    camera: 'Caméra',
    upload: 'Fichier',
    delete: 'Supprimer',
    captureNow: 'Capturer',
    saveChanges: 'Enregistrer',
    vacationTab: 'Vacation Request',
    attendanceTab: 'My Attendance',
    scheduleTab: 'Weekly Schedule',
    locationTitle: 'Localisation & Présence',
    refreshGps: 'Actualiser GPS',
    checkIn: 'Arrivée',
    checkInNextShift: 'Arrivée (Split Shift)',
    outsideShiftWindow: 'Hors plage horaire',
    workingHoursLabel: 'Heures de travail',
    breakIn: 'Début pause',
    breakOut: 'Fin pause',
    checkOut: 'Départ',
    checkedOut: 'Parti',
    holidaysRequestCard: 'Holidays Request',
    delayAbsentOvertimeStatus: 'Delay / Absent / Overtime',
    myAttendanceTitle: 'Présence du mois en cours',
    thisWeekSchedule: 'Weekly Schedule (Mon → Sun)',
    nextWeekBtn: 'Semaine prochaine',
    currentWeekBtn: 'Semaine actuelle',
    vacationRequestTitle: 'Demande de congé / jour férié',
    vacationRequestDesc:
      'Envoyez votre demande à la direction pour validation.',
    leaveType: 'Type',
    vacation: 'Congé',
    holiday: 'Jour férié',
    dateFrom: 'Du',
    dateTo: 'Au',
    reason: 'Motif',
    reasonPlaceholder: 'Motif (optionnel)',
    submitRequest: 'Envoyer la demande',
    myRequests: 'Mes demandes',
    noRequests: 'Aucune demande enregistrée.',
    pending: 'En attente',
    dateCol: 'Jour / Date',
    scheduledCol: 'Prévu',
    inCol: 'Arrivée',
    breakCol: 'Pause',
    outCol: 'Départ',
    punctualityCol: 'Statut / Retard / Sup.',
    durationCol: 'Durée',
    onTime: 'À l’heure',
    late: 'Retard',
    overtime: 'Heures sup.',
    earlyExit: 'Départ anticipé',
    dayOff: 'Repos',
    absent: 'Absent',
    notSet: 'Non défini',
    today: 'Aujourd’hui',
    faceSaved: 'Face ID enregistré',
    shiftEndedTitle: 'Fin de service imminente',
    shiftEndedDesc:
      'Alerte à 10 min de la fin du service, répétée toutes les 10 min jusqu’à arrêt ou départ.',
    stopNotification: 'Stop Notification',
    timesLabel: 'fois',
    shiftStartLabel: 'Début',
    shiftEndLabel: 'Fin',
    workedDurationLabel: 'Durée',
    currentStatusLabel: 'Statut',
    onBreakStatus: 'En pause',
    notCheckedInStatus: 'Non pointé',
    splitShiftReadyStatus: 'Clôturé (Split dispo)',
    retakePhoto: 'Reprendre',
    verifyAndPunch: 'Vérifier',
    enrollAndPunch: 'Enregistrer',
    restaurantClockLabel: 'Heure restaurant',
    shiftsCountLabel: 'Postes',
  },
  es: {
    portalSubtitle: 'Portal del equipo',
    signInBadge: 'Acceso empleado',
    welcomeTitle: 'Bienvenido a tu espacio',
    welcomeDesc:
      'Inicia sesión para ver tu asistencia, horario semanal y vacaciones.',
    restaurantName: 'Restaurante',
    username: 'Usuario',
    password: 'Contraseña',
    signIn: 'Entrar',
    pos: 'POS',
    profile: 'Perfil',
    signOut: 'Salir',
    editProfileTitle: 'Editar perfil',
    editProfileDesc:
      'Actualiza tu nombre, teléfono, idioma, contraseña o Face ID.',
    fullName: 'Nombre completo',
    phone: 'Teléfono',
    currentPassword: 'Contraseña actual',
    newPassword: 'Nueva contraseña',
    repeatPassword: 'Repetir nueva contraseña',
    faceIdPhoto: 'Foto Face ID',
    camera: 'Cámara',
    upload: 'Subir',
    delete: 'Borrar',
    captureNow: 'Capturar',
    saveChanges: 'Guardar',
    vacationTab: 'Vacation Request',
    attendanceTab: 'My Attendance',
    scheduleTab: 'Weekly Schedule',
    locationTitle: 'Ubicación y Asistencia',
    refreshGps: 'Actualizar GPS',
    checkIn: 'Entrada',
    checkInNextShift: 'Entrada (Split Shift)',
    outsideShiftWindow: 'Fuera de horario',
    workingHoursLabel: 'Horas trabajadas',
    breakIn: 'Inicio descanso',
    breakOut: 'Fin descanso',
    checkOut: 'Salida',
    checkedOut: 'Salida hecha',
    holidaysRequestCard: 'Holidays Request',
    delayAbsentOvertimeStatus: 'Delay / Absent / Overtime',
    myAttendanceTitle: 'Asistencia del mes actual',
    thisWeekSchedule: 'Weekly Schedule (Mon → Sun)',
    nextWeekBtn: 'Próxima semana',
    currentWeekBtn: 'Semana actual',
    vacationRequestTitle: 'Solicitud de vacaciones / festivo',
    vacationRequestDesc:
      'Envía tu solicitud para aprobación del propietario.',
    leaveType: 'Tipo',
    vacation: 'Vacaciones',
    holiday: 'Festivo',
    dateFrom: 'Desde',
    dateTo: 'Hasta',
    reason: 'Motivo',
    reasonPlaceholder: 'Motivo (opcional)',
    submitRequest: 'Enviar solicitud',
    myRequests: 'Mis solicitudes',
    noRequests: 'No hay solicitudes aún.',
    pending: 'Pendiente',
    dateCol: 'Día / Fecha',
    scheduledCol: 'Programado',
    inCol: 'Entrada',
    breakCol: 'Descanso',
    outCol: 'Salida',
    punctualityCol: 'Estado / Retraso / Extra',
    durationCol: 'Horas',
    onTime: 'A tiempo',
    late: 'Tarde',
    overtime: 'Extra',
    earlyExit: 'Salida temprana',
    dayOff: 'Libre',
    absent: 'Ausente',
    notSet: 'No definido',
    today: 'Hoy',
    faceSaved: 'Face ID guardado',
    shiftEndedTitle: 'Turno por finalizar',
    shiftEndedDesc:
      'Aviso 10 min antes del fin del turno, repetido cada 10 min hasta detenerlo o salir.',
    stopNotification: 'Stop Notification',
    timesLabel: 'veces',
    shiftStartLabel: 'Inicio',
    shiftEndLabel: 'Fin',
    workedDurationLabel: 'Trabajado',
    currentStatusLabel: 'Estado',
    onBreakStatus: 'En descanso',
    notCheckedInStatus: 'Sin entrada',
    splitShiftReadyStatus: 'Cerrado (Split listo)',
    retakePhoto: 'Repetir',
    verifyAndPunch: 'Verificar',
    enrollAndPunch: 'Guardar',
    restaurantClockLabel: 'Hora local',
    shiftsCountLabel: 'Turnos',
  },
  ru: {
    portalSubtitle: 'Портал команды',
    signInBadge: 'Вход сотрудника',
    welcomeTitle: 'Добро пожаловать',
    welcomeDesc:
      'Войдите, чтобы просматривать посещаемость, график и отпуска.',
    restaurantName: 'Ресторан',
    username: 'Логин',
    password: 'Пароль',
    signIn: 'Войти',
    pos: 'POS',
    profile: 'Профиль',
    signOut: 'Выйти',
    editProfileTitle: 'Редактировать профиль',
    editProfileDesc: 'Обновите имя, телефон, язык, пароль или Face ID.',
    fullName: 'Полное имя',
    phone: 'Телефон',
    currentPassword: 'Текущий пароль',
    newPassword: 'Новый пароль',
    repeatPassword: 'Повторите новый пароль',
    faceIdPhoto: 'Фото Face ID',
    camera: 'Камера',
    upload: 'Файл',
    delete: 'Удалить',
    captureNow: 'Снять',
    saveChanges: 'Сохранить',
    vacationTab: 'Vacation Request',
    attendanceTab: 'My Attendance',
    scheduleTab: 'Weekly Schedule',
    locationTitle: 'Геолокация и учёт',
    refreshGps: 'Обновить GPS',
    checkIn: 'Приход',
    checkInNextShift: 'Приход (Split Shift)',
    outsideShiftWindow: 'Вне окна смены',
    workingHoursLabel: 'Рабочие часы',
    breakIn: 'Начало перерыва',
    breakOut: 'Конец перерыва',
    checkOut: 'Уход',
    checkedOut: 'Смена закрыта',
    holidaysRequestCard: 'Holidays Request',
    delayAbsentOvertimeStatus: 'Delay / Absent / Overtime',
    myAttendanceTitle: 'Посещаемость за текущий месяц',
    thisWeekSchedule: 'Weekly Schedule (Mon → Sun)',
    nextWeekBtn: 'След. неделя',
    currentWeekBtn: 'Тек. неделя',
    vacationRequestTitle: 'Заявка на отпуск / выходной',
    vacationRequestDesc: 'Отправьте заявку на одобрение владельцу.',
    leaveType: 'Тип',
    vacation: 'Отпуск',
    holiday: 'Праздник',
    dateFrom: 'С',
    dateTo: 'По',
    reason: 'Причина',
    reasonPlaceholder: 'Причина (необязательно)',
    submitRequest: 'Отправить',
    myRequests: 'Мои заявки',
    noRequests: 'Заявок пока нет.',
    pending: 'Ожидание',
    dateCol: 'День / Дата',
    scheduledCol: 'План',
    inCol: 'Приход',
    breakCol: 'Перерыв',
    outCol: 'Уход',
    punctualityCol: 'Статус / Опозд. / Сверхур.',
    durationCol: 'Часы',
    onTime: 'Вовремя',
    late: 'Опоздание',
    overtime: 'Сверхурочные',
    earlyExit: 'Ранний уход',
    dayOff: 'Выходной',
    absent: 'Отсутствовал',
    notSet: 'Не задано',
    today: 'Сегодня',
    faceSaved: 'Face ID сохранён',
    shiftEndedTitle: 'Скоро конец смены',
    shiftEndedDesc:
      'Уведомление за 10 мин до конца смены, повтор каждые 10 мин до отключения или ухода.',
    stopNotification: 'Stop Notification',
    timesLabel: 'раз',
    shiftStartLabel: 'Начало',
    shiftEndLabel: 'Конец',
    workedDurationLabel: 'Отработано',
    currentStatusLabel: 'Статус',
    onBreakStatus: 'На перерыве',
    notCheckedInStatus: 'Не отмечен',
    splitShiftReadyStatus: 'Закрыто (Split)',
    retakePhoto: 'Переснять',
    verifyAndPunch: 'Проверить',
    enrollAndPunch: 'Сохранить',
    restaurantClockLabel: 'Время ресторана',
    shiftsCountLabel: 'Смены',
  },
};

const SESSION_STORAGE_PREFIX = 'allinone_staff_session_';
const LANG_STORAGE_PREFIX = 'allinone_staff_lang_';
const FACE_REF_STORAGE_PREFIX = 'allinone_staff_face_ref_';
const SHIFT_ALERT_DISMISSED_PREFIX = 'allinone_shift_alert_dismissed_';
const DEFAULT_TIMEZONE = 'Africa/Casablanca';
const DEFAULT_RANGE_METERS = 150;
const SHIFT_END_REMINDER_MS = 10 * 60 * 1000;
const SHIFT_END_LEAD_MINUTES = 10;
const EARLY_CHECKIN_GRACE_MINUTES = 45;

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ROLE_LABELS: Record<StaffRole, { ar: string; en: string }> = {
  chef: { ar: 'طباخ', en: 'Chef' },
  waiter: { ar: 'نادل', en: 'Waiter' },
  cashier: { ar: 'كاشير', en: 'Cashier' },
};

const WEEK_DAYS_MON_TO_SUN: {
  key: WeekDayKey;
  ar: string;
  en: string;
}[] = [
  { key: 'monday', ar: 'الإثنين', en: 'Mon' },
  { key: 'tuesday', ar: 'الثلاثاء', en: 'Tue' },
  { key: 'wednesday', ar: 'الأربعاء', en: 'Wed' },
  { key: 'thursday', ar: 'الخميس', en: 'Thu' },
  { key: 'friday', ar: 'الجمعة', en: 'Fri' },
  { key: 'saturday', ar: 'السبت', en: 'Sat' },
  { key: 'sunday', ar: 'الأحد', en: 'Sun' },
];

/* ============================================================
   TIMEZONE-SAFE HELPERS (RESTAURANT CLOCK)
   ============================================================ */
function normalizeTimezone(tz: string | null | undefined): string {
  const candidate = (tz || '').trim() || DEFAULT_TIMEZONE;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

function getRestaurantDateAndTime(timeZone: string): {
  dateIso: string;
  timeHhMm: string;
} {
  const tz = normalizeTimezone(timeZone);
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour || '00';
  const minute = map.minute || '00';
  return {
    dateIso: `${map.year || '2026'}-${map.month || '01'}-${map.day || '01'}`,
    timeHhMm: `${hour}:${minute}`,
  };
}

function isLangCode(v: unknown): v is LangCode {
  return (
    typeof v === 'string' &&
    (['en', 'ar', 'es', 'fr', 'ru'] as string[]).includes(v)
  );
}

function formatTimeHhMm(t: string | null | undefined): string {
  if (!t) return '--:--';
  return String(t).slice(0, 5);
}

function parseHhMmToMinutes(t: string | null | undefined): number | null {
  if (!t) return null;
  const match = String(t)
    .trim()
    .match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

function computeSpanMinutes(
  start: string | null | undefined,
  end: string | null | undefined
): number | null {
  const sMin = parseHhMmToMinutes(start);
  const eMin = parseHhMmToMinutes(end);
  if (sMin === null || eMin === null) return null;
  let diff = eMin - sMin;
  if (diff < 0) diff += 24 * 60;
  return Math.max(0, diff);
}

function parseRangeList(raw: string | undefined): TimeRange[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .map((pair) => {
      const [s, e] = pair.split('-');
      return {
        start: formatTimeHhMm(s),
        end: e && e !== 'OPEN' ? formatTimeHhMm(e) : null,
      };
    })
    .filter((r) => /^\d{2}:\d{2}$/.test(r.start));
}

function serializeRangeList(ranges: TimeRange[]): string {
  return ranges
    .map(
      (r) => `${formatTimeHhMm(r.start)}-${r.end ? formatTimeHhMm(r.end) : 'OPEN'}`
    )
    .join(',');
}

function parseAttendanceIntervals(att: StaffAttendance | null | undefined): {
  shifts: TimeRange[];
  breaks: TimeRange[];
} {
  const notes = att?.notes || '';
  const shiftsMatch = notes.match(/Shifts:([^\s|]+)/);
  const breaksMatch = notes.match(/Breaks:([^\s|]+)/);

  let shifts = parseRangeList(shiftsMatch?.[1]);
  if (shifts.length === 0 && att?.check_in) {
    shifts = [
      {
        start: formatTimeHhMm(att.check_in),
        end: att.check_out ? formatTimeHhMm(att.check_out) : null,
      },
    ];
  }

  let breaks = parseRangeList(breaksMatch?.[1]);
  if (breaks.length === 0) {
    const bIn = notes.match(/BreakIn:(\d{2}:\d{2})/)?.[1] || null;
    const bOut = notes.match(/BreakOut:(\d{2}:\d{2})/)?.[1] || null;
    if (bIn) {
      breaks = [{ start: bIn, end: bOut }];
    }
  }

  return { shifts, breaks };
}

function computeTotalRangeMinutes(
  ranges: TimeRange[],
  nowHhMm: string | null
): number {
  let total = 0;
  for (const r of ranges) {
    const endTime = r.end ?? nowHhMm;
    if (!endTime) continue;
    const span = computeSpanMinutes(r.start, endTime);
    if (span !== null) total += span;
  }
  return total;
}

function formatDurationHoursMinutes(
  totalMinutes: number | null,
  rtl: boolean
): string {
  if (totalMinutes === null) return '—';
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (rtl) {
    if (hours > 0 && mins > 0) return `${hours} س ${mins} د`;
    if (hours > 0) return `${hours} س`;
    return `${mins} د`;
  }
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
}

function formatHoursDecimal(totalMinutes: number, rtl: boolean): string {
  const safe = Math.max(0, Math.round(totalMinutes));
  const hours = (safe / 60).toFixed(1);
  return rtl ? `${hours} س` : `${hours}h`;
}

function playShiftEndRingtone() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const notes = [587.33, 783.99, 987.77, 783.99];
    notes.forEach((freq, idx) => {
      const start = ctx.currentTime + idx * 0.18;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.17);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.18);
    });
    window.setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // ignore
  }
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDaysToIsoDate(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, (d || 1) + days);
  return toIsoDate(dt);
}

function getMondayOfDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  const jsDay = dt.getDay();
  const diffFromMonday = jsDay === 0 ? 6 : jsDay - 1;
  const monday = new Date(dt);
  monday.setDate(dt.getDate() - diffFromMonday);
  return monday;
}

function buildCurrentMonthDates(dateStr: string): {
  iso: string;
  dayNum: number;
  dayMeta: (typeof WEEK_DAYS_MON_TO_SUN)[number];
}[] {
  const [y, m] = dateStr.split('-').map(Number);
  const year = y || 2026;
  const month = m || 1;
  const daysInMonth = new Date(year, month, 0).getDate();
  const list: {
    iso: string;
    dayNum: number;
    dayMeta: (typeof WEEK_DAYS_MON_TO_SUN)[number];
  }[] = [];

  for (let d = 1; d <= daysInMonth; d++) {
    const dt = new Date(year, month - 1, d);
    const jsDay = dt.getDay();
    const monIdx = jsDay === 0 ? 6 : jsDay - 1;
    list.push({
      iso: `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(
        2,
        '0'
      )}`,
      dayNum: d,
      dayMeta: WEEK_DAYS_MON_TO_SUN[monIdx],
    });
  }
  return list;
}

function isWithinScheduleWindow(params: {
  schedule: MonthlyScheduleRow | null;
  nowHhMm: string;
  graceBeforeMinutes?: number;
}): boolean {
  const { schedule, nowHhMm, graceBeforeMinutes = EARLY_CHECKIN_GRACE_MINUTES } =
    params;
  if (!schedule || schedule.is_day_off_or_leave) return false;

  const startMin = parseHhMmToMinutes(schedule.start_time);
  const endMin = parseHhMmToMinutes(schedule.end_time);
  const nowMin = parseHhMmToMinutes(nowHhMm);
  if (startMin === null || endMin === null || nowMin === null) return false;

  const windowStart = (startMin - graceBeforeMinutes + 24 * 60) % (24 * 60);
  const isOvernight = endMin <= startMin;

  if (!isOvernight) {
    const earliest = Math.max(0, startMin - graceBeforeMinutes);
    return nowMin >= earliest && nowMin <= endMin;
  }

  return nowMin >= windowStart || nowMin <= endMin;
}

function parseCoordsFromAtOrQuery(rawUrl: string): LatLng | null {
  if (!rawUrl) return null;
  const decoded = (() => {
    try {
      return decodeURIComponent(rawUrl);
    } catch {
      return rawUrl;
    }
  })();

  const atMatch = decoded.match(/@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      return { lat, lng };
    }
  }

  const qMatch = decoded.match(
    /[?&](?:q|ll|query|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/
  );
  if (qMatch) {
    const lat = Number(qMatch[1]);
    const lng = Number(qMatch[2]);
    if (
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      Math.abs(lat) <= 90 &&
      Math.abs(lng) <= 180
    ) {
      return { lat, lng };
    }
  }

  return extractCoordsFromMapsUrl(decoded);
}

function getSingleHighAccuracyPosition(): Promise<GeoCoords> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      reject(new Error('GEOLOCATION_UNSUPPORTED'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy)
            ? Math.round(pos.coords.accuracy)
            : undefined,
        });
      },
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  });
}

async function getBestGpsPosition(): Promise<GeoCoords> {
  const samples: GeoCoords[] = [];
  for (let i = 0; i < 3; i++) {
    try {
      const reading = await getSingleHighAccuracyPosition();
      samples.push(reading);
      if (typeof reading.accuracy === 'number' && reading.accuracy <= 15) {
        break;
      }
    } catch (err) {
      if (samples.length === 0) throw err;
      break;
    }
  }
  samples.sort(
    (a, b) =>
      (a.accuracy ?? Number.POSITIVE_INFINITY) -
      (b.accuracy ?? Number.POSITIVE_INFINITY)
  );
  return samples[0];
}

function computeFaceVector(imgEl: HTMLImageElement): number[] {
  const size = 48;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(imgEl, 0, 0, size, size);
  const data = ctx.getImageData(0, 0, size, size).data;
  const gray: number[] = [];
  for (let i = 0; i < data.length; i += 4) {
    gray.push(
      (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) / 255
    );
  }
  const mean = gray.reduce((acc, v) => acc + v, 0) / gray.length;
  const std =
    Math.sqrt(
      gray.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / gray.length
    ) || 1;
  return gray.map((v) => (v - mean) / std);
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function readFileAsPortraitDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 512;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.88));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = String(reader.result || '');
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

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

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition';

const readOnlyCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2)/0.65)] border border-[rgb(var(--line)/0.1)] rounded-xl px-3 py-2 text-xs font-semibold text-[rgb(var(--muted))] select-all cursor-not-allowed';

/* ============================================================
   COMPONENT
   ============================================================ */
export default function RestaurantStaffPortalPage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const pathname = usePathname();

  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);

  const routeParamId = useMemo(() => {
    if (typeof params?.id === 'string' && params.id.trim()) {
      return params.id.trim();
    }
    const match = pathname?.match(/\/staff\/([^/]+)/i);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, pathname]);

  const [resolvedRestaurantId, setResolvedRestaurantId] = useState<string>(
    UUID_REGEX.test(routeParamId) ? routeParamId : ''
  );

  const [restaurantName, setRestaurantName] = useState<string>('');
  const [restaurantLogoUrl, setRestaurantLogoUrl] = useState<string | null>(
    null
  );
  const [restaurantTimezone, setRestaurantTimezone] =
    useState<string>(DEFAULT_TIMEZONE);
  const [googleMapsUrl, setGoogleMapsUrl] = useState<string>('');
  const [allowedRangeMeters, setAllowedRangeMeters] = useState<number>(
    DEFAULT_RANGE_METERS
  );
  const [restaurantCoords, setRestaurantCoords] = useState<LatLng | null>(null);
  const [resolvingCoords, setResolvingCoords] = useState<boolean>(false);

  const [restaurantClock, setRestaurantClock] = useState<{
    dateIso: string;
    timeHhMm: string;
  }>(() => getRestaurantDateAndTime(DEFAULT_TIMEZONE));

  useEffect(() => {
    const syncClock = () => {
      setRestaurantClock(getRestaurantDateAndTime(restaurantTimezone));
    };
    syncClock();
    const id = window.setInterval(syncClock, 30000);
    return () => window.clearInterval(id);
  }, [restaurantTimezone]);

  const todayStr = restaurantClock.dateIso;
  const restaurantNowHhMm = restaurantClock.timeHhMm;

  const [weekOffset, setWeekOffset] = useState<0 | 1>(0);
  const prevMondayRef = useRef<string>(toIsoDate(getMondayOfDate(todayStr)));
  useEffect(() => {
    const currentMonday = toIsoDate(getMondayOfDate(todayStr));
    if (prevMondayRef.current !== currentMonday) {
      prevMondayRef.current = currentMonday;
      setWeekOffset(0);
    }
  }, [todayStr]);

  const monthDays = useMemo(() => buildCurrentMonthDates(todayStr), [todayStr]);
  const monthStartIso = monthDays[0]?.iso || `${todayStr.slice(0, 7)}-01`;
  const monthEndIso = monthDays[monthDays.length - 1]?.iso || todayStr;

  useEffect(() => {
    if (UUID_REGEX.test(routeParamId)) {
      setResolvedRestaurantId(routeParamId);
      return;
    }
    if (!routeParamId) {
      setResolvedRestaurantId('');
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase
          .from('restaurants')
          .select('id, name, timezone')
          .eq('slug', routeParamId)
          .maybeSingle();
        if (!cancelled && data?.id) {
          setResolvedRestaurantId(String(data.id));
          if (typeof data.name === 'string' && data.name.trim()) {
            setRestaurantName(data.name.trim());
          }
          if (typeof data.timezone === 'string' && data.timezone.trim()) {
            setRestaurantTimezone(normalizeTimezone(data.timezone));
          }
        }
      } catch {
        // ignore
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [routeParamId]);

  const storageScopeKey = resolvedRestaurantId || routeParamId;
  const sessionKey = useMemo(
    () => `${SESSION_STORAGE_PREFIX}${storageScopeKey}`,
    [storageScopeKey]
  );
  const langKey = useMemo(
    () => `${LANG_STORAGE_PREFIX}${storageScopeKey}`,
    [storageScopeKey]
  );

  const [lang, setLang] = useState<LangCode>('en');
  const langRef = useRef<LangCode>('en');
  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  useEffect(() => {
    try {
      const savedTheme =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      const next = savedTheme === 'light' ? 'light' : 'dark';
      setTheme(next);
      document.documentElement.classList.toggle('dark', next === 'dark');
    } catch {
      setTheme('dark');
      document.documentElement.classList.add('dark');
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

  const [userCoords, setUserCoords] = useState<GeoCoords | null>(null);
  const [gpsStatus, setGpsStatus] = useState<
    'idle' | 'locating' | 'ready' | 'error'
  >('idle');
  const [gpsMessage, setGpsMessage] = useState<string>('');

  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submittingLogin, setSubmittingLogin] = useState(false);

  const [staffMember, setStaffMember] = useState<StaffSessionMember | null>(
    null
  );
  const staffMemberRef = useRef<StaffSessionMember | null>(null);
  useEffect(() => {
    staffMemberRef.current = staffMember;
  }, [staffMember]);

  const [routingPos, setRoutingPos] = useState(false);

  const [activeTab, setActiveTab] = useState<
    'vacation' | 'attendance' | 'schedule'
  >('schedule');

  const [attendanceList, setAttendanceList] = useState<StaffAttendance[]>([]);
  const [monthlySchedules, setMonthlySchedules] = useState<
    MonthlyScheduleRow[]
  >([]);
  const [leaveRequests, setLeaveRequests] = useState<StaffLeaveRequest[]>([]);
  const [loadingPortal, setLoadingPortal] = useState(false);

  const [leaveType, setLeaveType] = useState<LeaveType>('vacation');
  const [dateFrom, setDateFrom] = useState<string>(() =>
    getRestaurantDateAndTime(DEFAULT_TIMEZONE).dateIso
  );
  const [dateTo, setDateTo] = useState<string>(() =>
    getRestaurantDateAndTime(DEFAULT_TIMEZONE).dateIso
  );
  const [leaveReason, setLeaveReason] = useState<string>('');
  const [submittingLeave, setSubmittingLeave] = useState<boolean>(false);

  const punchLockRef = useRef<boolean>(false);
  const [actionBusy, setActionBusy] = useState<boolean>(false);
  const [activePunchType, setActivePunchType] =
    useState<PunchActionType | null>(null);

  const [shiftEndAlertVisible, setShiftEndAlertVisible] = useState(false);
  const [shiftAlertDismissedKey, setShiftAlertDismissedKey] =
    useState<string>('');
  const lastShiftRingAtRef = useRef<number>(0);
  const lastBrowserNotifAtRef = useRef<number>(0);

  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileLang, setProfileLang] = useState<LangCode>('en');
  const [storedPasswordPlain, setStoredPasswordPlain] = useState<string>('');
  const [profileCurrentPassword, setProfileCurrentPassword] = useState('');
  const [profilePassword, setProfilePassword] = useState('');
  const [profileRepeatPassword, setProfileRepeatPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showProfilePassword, setShowProfilePassword] = useState(false);
  const [showProfileRepeatPassword, setShowProfileRepeatPassword] =
    useState(false);
  const [profileFaceDraft, setProfileFaceDraft] = useState<string | null>(null);
  const [profileCamOpen, setProfileCamOpen] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const profileVideoRef = useRef<HTMLVideoElement | null>(null);
  const profileStreamRef = useRef<MediaStream | null>(null);
  const profileFileInputRef = useRef<HTMLInputElement | null>(null);

  const [facePhotoUrl, setFacePhotoUrl] = useState<string | null>(null);
  const [faceModalOpen, setFaceModalOpen] = useState(false);
  const [pendingFaceAction, setPendingFaceAction] = useState<
    'check_in' | 'check_out' | null
  >(null);
  const [capturedSnapUrl, setCapturedSnapUrl] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [faceMatchScore, setFaceMatchScore] = useState<number | null>(null);
  const [faceStatusHint, setFaceStatusHint] = useState<string>('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const enrollFileInputRef = useRef<HTMLInputElement | null>(null);

  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const feedbackTimerRef = useRef<number | null>(null);

  const rtl = lang === 'ar';
  const copy = PORTAL_COPY[lang];

  const faceStorageKey = useCallback(
    (memberId: string) =>
      `${FACE_REF_STORAGE_PREFIX}${storageScopeKey}_${memberId}`,
    [storageScopeKey]
  );

  const applyLang = useCallback(
    (nextLang: LangCode, memberOverride?: StaffSessionMember | null) => {
      if (langRef.current !== nextLang) {
        setLang(nextLang);
        langRef.current = nextLang;
      }
      try {
        localStorage.setItem(langKey, nextLang);
        const targetMember = memberOverride ?? staffMemberRef.current;
        if (targetMember) {
          const updated = { ...targetMember, preferred_language: nextLang };
          sessionStorage.setItem(sessionKey, JSON.stringify(updated));
        }
      } catch {
        // ignore
      }
    },
    [langKey, sessionKey]
  );

  useEffect(() => {
    if (!storageScopeKey) return;
    try {
      const savedLang = localStorage.getItem(langKey);
      if (isLangCode(savedLang)) {
        setLang(savedLang);
        langRef.current = savedLang;
      }
    } catch {
      // ignore
    }
  }, [storageScopeKey, langKey]);

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';
  }, [lang, rtl]);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    if (feedbackTimerRef.current) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
    }, 5000);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const resolveRestaurantCoordinates = useCallback(
    async (
      dbLat: unknown,
      dbLng: unknown,
      mapsUrl: string
    ): Promise<LatLng | null> => {
      if (
        typeof dbLat === 'number' &&
        typeof dbLng === 'number' &&
        Number.isFinite(dbLat) &&
        Number.isFinite(dbLng)
      ) {
        return { lat: dbLat, lng: dbLng };
      }
      if (!mapsUrl) return null;
      const parsed = parseCoordsFromAtOrQuery(mapsUrl);
      if (parsed) return parsed;

      setResolvingCoords(true);
      try {
        const resolved = await resolveGoogleMapsCoords(mapsUrl);
        return resolved || parseCoordsFromAtOrQuery(mapsUrl);
      } catch {
        return parseCoordsFromAtOrQuery(mapsUrl);
      } finally {
        setResolvingCoords(false);
      }
    },
    []
  );

  const loadRestaurantInfo = useCallback(async () => {
    if (!resolvedRestaurantId || !UUID_REGEX.test(resolvedRestaurantId)) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    try {
      const { data } = await supabase
        .from('restaurants')
        .select(
          'id, name, logo_url, timezone, google_maps_url, latitude, longitude, checkin_checkout_range_meters'
        )
        .eq('id', resolvedRestaurantId)
        .maybeSingle();

      if (data) {
        if (typeof data.name === 'string' && data.name.trim()) {
          setRestaurantName(data.name.trim());
        }
        setRestaurantLogoUrl(
          typeof data.logo_url === 'string' && data.logo_url.trim()
            ? data.logo_url.trim()
            : null
        );
        const tz = normalizeTimezone(data.timezone);
        setRestaurantTimezone(tz);
        setRestaurantClock(getRestaurantDateAndTime(tz));

        const mapsUrl =
          typeof data.google_maps_url === 'string'
            ? data.google_maps_url.trim()
            : '';
        setGoogleMapsUrl(mapsUrl);

        const rawRange = Number(data.checkin_checkout_range_meters);
        setAllowedRangeMeters(
          Number.isFinite(rawRange) && rawRange > 0 && rawRange <= 10000
            ? Math.round(rawRange)
            : DEFAULT_RANGE_METERS
        );

        const coords = await resolveRestaurantCoordinates(
          data.latitude,
          data.longitude,
          mapsUrl
        );
        setRestaurantCoords(coords);
      }
    } catch {
      // ignore
    }
  }, [resolvedRestaurantId, resolveRestaurantCoordinates]);

  useEffect(() => {
    loadRestaurantInfo();
  }, [loadRestaurantInfo]);

  const requestGpsLocation = useCallback(async () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setGpsStatus('error');
      setGpsMessage('Geolocation is not supported.');
      return;
    }
    setGpsStatus('locating');
    setGpsMessage('');
    try {
      const best = await getBestGpsPosition();
      setUserCoords(best);
      setGpsStatus('ready');
    } catch (err) {
      setGpsStatus('error');
      setGpsMessage(
        (err as { message?: string })?.message || 'GPS permission required.'
      );
    }
  }, []);

  const requestDevicePermissions = useCallback(async () => {
    if (typeof window === 'undefined') return;
    if ('Notification' in window && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch {
        // ignore
      }
    }
    await requestGpsLocation();
  }, [requestGpsLocation]);

  const distanceMeters = useMemo(() => {
    if (!userCoords || !restaurantCoords) return null;
    return Math.round(haversineDistanceMeters(userCoords, restaurantCoords));
  }, [userCoords, restaurantCoords]);

  const isAtRestaurantSite = useMemo(() => {
    if (!restaurantCoords || !userCoords || distanceMeters === null) {
      return false;
    }
    return distanceMeters <= allowedRangeMeters;
  }, [restaurantCoords, userCoords, distanceMeters, allowedRangeMeters]);

  const loadMemberRecords = useCallback(
    async (member: StaffSessionMember, targetRestIdOverride?: string) => {
      const targetRestId =
        targetRestIdOverride || resolvedRestaurantId || member.restaurant_id;
      if (!targetRestId || member.restaurant_id !== targetRestId) return;
      const supabase = getSupabaseClient();
      if (!supabase) return;

      setLoadingPortal(true);
      try {
        const currentMonday = getMondayOfDate(todayStr);
        const currentMondayIso = toIsoDate(currentMonday);
        const nextWeekEnd = toIsoDate(
          new Date(currentMonday.getTime() + 13 * 24 * 60 * 60 * 1000)
        );
        const tomorrowIso = addDaysToIsoDate(todayStr, 1);
        const scheduleRangeStart =
          currentMondayIso < monthStartIso ? currentMondayIso : monthStartIso;
        const scheduleRangeEnd =
          nextWeekEnd > monthEndIso
            ? nextWeekEnd > tomorrowIso
              ? nextWeekEnd
              : tomorrowIso
            : monthEndIso > tomorrowIso
            ? monthEndIso
            : tomorrowIso;

        const [staffRes, attRes, schedRes, leavesRes] = await Promise.all([
          supabase
            .from('restaurant_staff')
            .select(
              'preferred_language, full_name, phone, password_plain, role, is_active'
            )
            .eq('id', member.id)
            .eq('restaurant_id', targetRestId)
            .maybeSingle(),
          supabase
            .from('staff_attendance')
            .select('*')
            .eq('restaurant_id', targetRestId)
            .eq('staff_id', member.id)
            .gte('work_date', monthStartIso)
            .lte('work_date', monthEndIso)
            .order('work_date', { ascending: false }),
          supabase
            .from('staff_monthly_schedules')
            .select('*')
            .eq('restaurant_id', targetRestId)
            .eq('staff_id', member.id)
            .gte('work_date', scheduleRangeStart)
            .lte('work_date', scheduleRangeEnd)
            .order('work_date', { ascending: true }),
          supabase
            .from('staff_leaves_holidays')
            .select('*')
            .eq('restaurant_id', targetRestId)
            .eq('staff_id', member.id)
            .order('created_at', { ascending: false }),
        ]);

        if (staffRes.data) {
          if (typeof staffRes.data.password_plain === 'string') {
            setStoredPasswordPlain(staffRes.data.password_plain);
          }
          const verifiedRole: StaffRole = isStaffRole(staffRes.data.role)
            ? staffRes.data.role
            : member.role;
          const verifiedActive = staffRes.data.is_active !== false;
          const dbLang = isLangCode(staffRes.data.preferred_language)
            ? staffRes.data.preferred_language
            : member.preferred_language;

          const updatedMember: StaffSessionMember = {
            ...member,
            full_name: staffRes.data.full_name || member.full_name,
            phone: staffRes.data.phone ?? member.phone,
            role: verifiedRole,
            is_active: verifiedActive,
            preferred_language: dbLang,
          };
          setStaffMember(updatedMember);
          try {
            sessionStorage.setItem(sessionKey, JSON.stringify(updatedMember));
          } catch {
            // ignore
          }
          if (langRef.current !== dbLang) {
            applyLang(dbLang, updatedMember);
          }
        }

        if (attRes.error) throw attRes.error;
        if (schedRes.error) throw schedRes.error;
        if (leavesRes.error) throw leavesRes.error;

        setAttendanceList((attRes.data ?? []) as StaffAttendance[]);
        setMonthlySchedules((schedRes.data ?? []) as MonthlyScheduleRow[]);
        setLeaveRequests((leavesRes.data ?? []) as StaffLeaveRequest[]);
      } catch (err) {
        const msg =
          (err as { message?: string })?.message || 'Failed to load records.';
        notify(
          'error',
          msg.includes('Failed to fetch')
            ? 'Network error (Failed to fetch).'
            : msg
        );
      } finally {
        setLoadingPortal(false);
      }
    },
    [
      resolvedRestaurantId,
      monthStartIso,
      monthEndIso,
      todayStr,
      sessionKey,
      applyLang,
      notify,
    ]
  );

  const restoredSessionScopeRef = useRef<string>('');
  useEffect(() => {
    if (!storageScopeKey) return;
    if (restoredSessionScopeRef.current === storageScopeKey) return;
    restoredSessionScopeRef.current = storageScopeKey;

    try {
      const raw = sessionStorage.getItem(sessionKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as StaffSessionMember;
      if (
        parsed?.id &&
        parsed?.username &&
        parsed?.is_active !== false &&
        isStaffRole(parsed?.role) &&
        (!resolvedRestaurantId || parsed?.restaurant_id === resolvedRestaurantId)
      ) {
        const memberLang = isLangCode(parsed.preferred_language)
          ? parsed.preferred_language
          : langRef.current;
        const normalizedMember: StaffSessionMember = {
          ...parsed,
          preferred_language: memberLang,
        };
        setStaffMember(normalizedMember);
        setLang(memberLang);
        langRef.current = memberLang;
        if (parsed.restaurant_name) setRestaurantName(parsed.restaurant_name);
        const savedFace = localStorage.getItem(faceStorageKey(parsed.id));
        if (savedFace) setFacePhotoUrl(savedFace);
        void loadMemberRecords(normalizedMember, parsed.restaurant_id);
      }
    } catch {
      // ignore
    }
  }, [
    storageScopeKey,
    resolvedRestaurantId,
    sessionKey,
    faceStorageKey,
    loadMemberRecords,
  ]);

  const activeStaffId = staffMember?.id ?? null;
  useEffect(() => {
    if (activeStaffId) {
      void requestDevicePermissions();
    }
  }, [activeStaffId, requestDevicePermissions]);

  const handleLogout = useCallback(() => {
    punchLockRef.current = false;
    restoredSessionScopeRef.current = '';
    setActivePunchType(null);
    setActionBusy(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (profileStreamRef.current) {
      profileStreamRef.current.getTracks().forEach((t) => t.stop());
      profileStreamRef.current = null;
    }
    setFaceModalOpen(false);
    setProfileModalOpen(false);
    setShiftEndAlertVisible(false);
    setStaffMember(null);
    setAttendanceList([]);
    setMonthlySchedules([]);
    setLeaveRequests([]);
    setStoredPasswordPlain('');
    setPasswordInput('');
    try {
      sessionStorage.removeItem(sessionKey);
    } catch {
      // ignore
    }
  }, [sessionKey]);

  /* ============================================================
     STRICT POS ROLE ROUTING
     ============================================================ */
  const canAccessPos = useMemo(() => {
    if (!staffMember) return false;
    if (!UUID_REGEX.test(staffMember.id)) return false;
    if (!UUID_REGEX.test(staffMember.restaurant_id)) return false;
    if (staffMember.is_active === false) return false;
    if (
      resolvedRestaurantId &&
      staffMember.restaurant_id !== resolvedRestaurantId
    ) {
      return false;
    }
    return isStaffRole(staffMember.role);
  }, [staffMember, resolvedRestaurantId]);

  const handleOpenPosPortal = useCallback(async () => {
    if (!staffMember || routingPos) return;

    if (!canAccessPos) {
      notify('error', 'You are not authorized to access POS.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase is not configured.');
      return;
    }

    setRoutingPos(true);
    try {
      const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
      const { data, error } = await supabase
        .from('restaurant_staff')
        .select('id, restaurant_id, role, is_active')
        .eq('id', staffMember.id)
        .eq('restaurant_id', targetRestId)
        .maybeSingle();

      if (error) throw error;

      if (!data || data.is_active === false) {
        notify('error', 'This staff account is inactive.');
        handleLogout();
        return;
      }

      if (String(data.restaurant_id) !== String(targetRestId)) {
        notify('error', 'Restaurant mismatch for staff account.');
        return;
      }

      if (!isStaffRole(data.role)) {
        notify('error', 'Unsupported staff role for POS.');
        return;
      }

      const segment = ROLE_POS_SEGMENTS[data.role];
      const staffScopeSegment = routeParamId || String(data.restaurant_id);
      const targetPath = `/staff/${encodeURIComponent(
        staffScopeSegment
      )}/${segment}`;

      router.push(targetPath);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Failed to verify POS access.'
      );
    } finally {
      setRoutingPos(false);
    }
  }, [
    staffMember,
    routingPos,
    canAccessPos,
    resolvedRestaurantId,
    routeParamId,
    router,
    notify,
    handleLogout,
  ]);

  const scheduleByDate = useMemo(() => {
    const map = new Map<string, MonthlyScheduleRow>();
    for (const row of monthlySchedules) {
      map.set(row.work_date, row);
    }
    return map;
  }, [monthlySchedules]);

  const attendanceByDate = useMemo(() => {
    const map = new Map<string, StaffAttendance>();
    for (const row of attendanceList) {
      map.set(row.work_date, row);
    }
    return map;
  }, [attendanceList]);

  const todaySchedule = scheduleByDate.get(todayStr) || null;
  const todayAttendance = attendanceByDate.get(todayStr) || null;
  const isPunchBusy = actionBusy || activePunchType !== null;

  const todayIntervals = useMemo(
    () => parseAttendanceIntervals(todayAttendance),
    [todayAttendance]
  );

  const hasOpenShift = useMemo(
    () => todayIntervals.shifts.some((s) => s.end === null),
    [todayIntervals.shifts]
  );

  const hasCompletedShiftToday = useMemo(
    () => todayIntervals.shifts.some((s) => s.end !== null),
    [todayIntervals.shifts]
  );

  const hasOpenBreak = useMemo(
    () => todayIntervals.breaks.some((b) => b.end === null),
    [todayIntervals.breaks]
  );

  const isWithinShiftWindow = useMemo(
    () =>
      isWithinScheduleWindow({
        schedule: todaySchedule,
        nowHhMm: restaurantNowHhMm,
        graceBeforeMinutes: EARLY_CHECKIN_GRACE_MINUTES,
      }),
    [todaySchedule, restaurantNowHhMm]
  );

  const canCheckInNow = useMemo(() => {
    if (!isAtRestaurantSite || isPunchBusy || hasOpenShift) return false;
    return isWithinShiftWindow;
  }, [isAtRestaurantSite, isPunchBusy, hasOpenShift, isWithinShiftWindow]);

  const todayBreakMinutes = useMemo(() => {
    if (todayIntervals.breaks.length === 0) return null;
    return computeTotalRangeMinutes(
      todayIntervals.breaks,
      hasOpenBreak ? restaurantNowHhMm : null
    );
  }, [todayIntervals.breaks, hasOpenBreak, restaurantNowHhMm]);

  const todayWorkedMinutes = useMemo(() => {
    if (todayIntervals.shifts.length === 0) return null;
    const gross = computeTotalRangeMinutes(
      todayIntervals.shifts,
      hasOpenShift ? restaurantNowHhMm : null
    );
    const breaks = computeTotalRangeMinutes(
      todayIntervals.breaks,
      hasOpenBreak ? restaurantNowHhMm : null
    );
    return Math.max(0, gross - breaks);
  }, [todayIntervals, hasOpenShift, hasOpenBreak, restaurantNowHhMm]);

  const todayScheduledStartTime = useMemo(() => {
    if (
      !todaySchedule ||
      todaySchedule.is_day_off_or_leave ||
      !todaySchedule.start_time
    ) {
      return null;
    }
    return formatTimeHhMm(todaySchedule.start_time);
  }, [todaySchedule]);

  const todayScheduledEndTime = useMemo(() => {
    if (
      !todaySchedule ||
      todaySchedule.is_day_off_or_leave ||
      !todaySchedule.end_time
    ) {
      return null;
    }
    return formatTimeHhMm(todaySchedule.end_time);
  }, [todaySchedule]);

  const currentMemberStatus = useMemo(() => {
    if (todaySchedule?.is_day_off_or_leave) {
      return {
        label: copy.dayOff,
        cls: 'bg-rose-500/15 text-rose-400 border-rose-500/30',
      };
    }
    if (hasOpenBreak) {
      return {
        label: copy.onBreakStatus,
        cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
      };
    }
    if (hasOpenShift) {
      const schedStartMin = parseHhMmToMinutes(todaySchedule?.start_time);
      const inMin = parseHhMmToMinutes(todayAttendance?.check_in);
      const lateMins =
        schedStartMin !== null && inMin !== null
          ? Math.max(0, inMin - schedStartMin)
          : Number(todayAttendance?.late_minutes || 0);

      if (lateMins > 2 || todayAttendance?.status === 'late') {
        return {
          label: `${copy.late} (+${lateMins}m)`,
          cls: 'bg-amber-500/15 text-amber-400 border-amber-500/30',
        };
      }
      return {
        label: copy.onTime,
        cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
      };
    }
    if (hasCompletedShiftToday) {
      return {
        label: copy.splitShiftReadyStatus,
        cls: 'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
      };
    }
    return {
      label: copy.notCheckedInStatus,
      cls: 'bg-slate-500/15 text-[rgb(var(--muted))] border-[rgb(var(--line)/0.15)]',
    };
  }, [
    todaySchedule,
    todayAttendance,
    hasOpenBreak,
    hasOpenShift,
    hasCompletedShiftToday,
    copy,
  ]);

  /* ============================================================
     SMART SHIFT-END ALERT (10 MIN BEFORE END, REPEAT 10 MIN, STOP BTN)
     ============================================================ */
  const currentAlertKey = useMemo(() => {
    if (!staffMember || !todayScheduledEndTime) return '';
    return `${SHIFT_ALERT_DISMISSED_PREFIX}${staffMember.id}_${todayStr}_${todayScheduledEndTime}`;
  }, [staffMember, todayStr, todayScheduledEndTime]);

  useEffect(() => {
    if (!currentAlertKey) {
      setShiftAlertDismissedKey('');
      return;
    }
    try {
      const saved = sessionStorage.getItem(currentAlertKey);
      setShiftAlertDismissedKey(saved === '1' ? currentAlertKey : '');
    } catch {
      setShiftAlertDismissedKey('');
    }
  }, [currentAlertKey]);

  const handleStopShiftNotification = useCallback(() => {
    setShiftEndAlertVisible(false);
    if (currentAlertKey) {
      setShiftAlertDismissedKey(currentAlertKey);
      try {
        sessionStorage.setItem(currentAlertKey, '1');
      } catch {
        // ignore
      }
    }
  }, [currentAlertKey]);

  useEffect(() => {
    if (!staffMember || !todayScheduledEndTime || !hasOpenShift) {
      setShiftEndAlertVisible(false);
      return;
    }

    const nowMin = parseHhMmToMinutes(restaurantNowHhMm);
    const endMin = parseHhMmToMinutes(todayScheduledEndTime);
    if (nowMin === null || endMin === null) {
      setShiftEndAlertVisible(false);
      return;
    }

    const startMin = parseHhMmToMinutes(todayScheduledStartTime);
    const isOvernight = startMin !== null && endMin <= startMin;

    let minutesRemaining: number;
    if (!isOvernight) {
      minutesRemaining = endMin - nowMin;
    } else {
      minutesRemaining =
        nowMin <= endMin ? endMin - nowMin : endMin + 24 * 60 - nowMin;
    }

    // يظهر فقط ابتداءً من 10 دقائق قبل نهاية الدوام (أو بعد نهايته إذا لم يخرج بعد)
    const isInReminderWindow = minutesRemaining <= SHIFT_END_LEAD_MINUTES;
    const isDismissed =
      Boolean(currentAlertKey) && shiftAlertDismissedKey === currentAlertKey;

    const shouldShow = isInReminderWindow && !isDismissed;
    setShiftEndAlertVisible(shouldShow);

    if (shouldShow) {
      const nowTs = Date.now();
      if (nowTs - lastShiftRingAtRef.current >= SHIFT_END_REMINDER_MS) {
        lastShiftRingAtRef.current = nowTs;
        playShiftEndRingtone();
      }
      if (
        typeof window !== 'undefined' &&
        'Notification' in window &&
        Notification.permission === 'granted' &&
        nowTs - lastBrowserNotifAtRef.current >= SHIFT_END_REMINDER_MS
      ) {
        lastBrowserNotifAtRef.current = nowTs;
        try {
          new Notification(`${copy.shiftEndedTitle} (${todayScheduledEndTime})`, {
            body: copy.shiftEndedDesc,
          });
        } catch {
          // ignore
        }
      }
    }
  }, [
    staffMember,
    todayScheduledStartTime,
    todayScheduledEndTime,
    hasOpenShift,
    restaurantNowHhMm,
    currentAlertKey,
    shiftAlertDismissedKey,
    copy.shiftEndedTitle,
    copy.shiftEndedDesc,
  ]);

  const stopProfileCamera = useCallback(() => {
    if (profileStreamRef.current) {
      profileStreamRef.current.getTracks().forEach((t) => t.stop());
      profileStreamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!profileCamOpen || !profileModalOpen) {
      stopProfileCamera();
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) return;
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        profileStreamRef.current = stream;
        if (profileVideoRef.current) {
          profileVideoRef.current.srcObject = stream;
          await profileVideoRef.current.play().catch(() => {});
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      cancelled = true;
      stopProfileCamera();
    };
  }, [profileCamOpen, profileModalOpen, stopProfileCamera]);

  const captureUnmirroredSquare = (
    video: HTMLVideoElement,
    size: number
  ): string => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const vw = video.videoWidth || size;
    const vh = video.videoHeight || size;
    const side = Math.min(vw, vh);
    const sx = (vw - side) / 2;
    const sy = (vh - side) / 2;
    ctx.drawImage(video, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL('image/jpeg', 0.9);
  };

  const handleCaptureProfileFace = () => {
    const vid = profileVideoRef.current;
    if (!vid) return;
    setProfileFaceDraft(captureUnmirroredSquare(vid, 512));
    setProfileCamOpen(false);
  };

  const openProfileModal = async () => {
    if (!staffMember) return;
    const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
    setProfileName(staffMember.full_name || '');
    setProfilePhone(staffMember.phone || '');
    setProfileLang(staffMember.preferred_language || lang);
    setProfileCurrentPassword('');
    setProfilePassword('');
    setProfileRepeatPassword('');
    setShowCurrentPassword(false);
    setShowProfilePassword(false);
    setShowProfileRepeatPassword(false);
    setProfileFaceDraft(facePhotoUrl);
    setProfileCamOpen(false);
    setProfileModalOpen(true);

    const supabase = getSupabaseClient();
    if (supabase && targetRestId) {
      try {
        const { data } = await supabase
          .from('restaurant_staff')
          .select('full_name, phone, password_plain, preferred_language')
          .eq('id', staffMember.id)
          .eq('restaurant_id', targetRestId)
          .maybeSingle();

        if (data) {
          if (typeof data.full_name === 'string') setProfileName(data.full_name);
          setProfilePhone(typeof data.phone === 'string' ? data.phone : '');
          if (isLangCode(data.preferred_language)) {
            setProfileLang(data.preferred_language);
          }
          if (typeof data.password_plain === 'string') {
            setStoredPasswordPlain(data.password_plain);
          }
        }
      } catch {
        // ignore
      }
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!staffMember) return;
    const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
    const trimmedName = profileName.trim();
    if (!trimmedName) {
      notify('error', 'Full name is required.');
      return;
    }

    const wantsPasswordChange = Boolean(
      profilePassword.trim() || profileRepeatPassword.trim()
    );

    if (wantsPasswordChange) {
      if (!profileCurrentPassword.trim()) {
        notify('error', 'Enter your current password first to change it.');
        return;
      }
      if (
        storedPasswordPlain &&
        profileCurrentPassword.trim() !== storedPasswordPlain
      ) {
        notify('error', 'Current password is incorrect.');
        return;
      }
      if (profilePassword !== profileRepeatPassword) {
        notify('error', 'New passwords do not match.');
        return;
      }
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingProfile(true);
    try {
      const payload: {
        full_name: string;
        phone: string | null;
        preferred_language: LangCode;
        password_plain?: string;
      } = {
        full_name: trimmedName,
        phone: profilePhone.trim() || null,
        preferred_language: profileLang,
      };
      if (wantsPasswordChange && profilePassword.trim()) {
        payload.password_plain = profilePassword.trim();
      }

      const { error } = await supabase
        .from('restaurant_staff')
        .update(payload)
        .eq('id', staffMember.id)
        .eq('restaurant_id', targetRestId);
      if (error) throw error;

      if (wantsPasswordChange && profilePassword.trim()) {
        setStoredPasswordPlain(profilePassword.trim());
      }

      try {
        if (profileFaceDraft) {
          localStorage.setItem(faceStorageKey(staffMember.id), profileFaceDraft);
        } else {
          localStorage.removeItem(faceStorageKey(staffMember.id));
        }
      } catch {
        // ignore
      }
      setFacePhotoUrl(profileFaceDraft);

      const updatedMember: StaffSessionMember = {
        ...staffMember,
        full_name: trimmedName,
        phone: payload.phone,
        preferred_language: profileLang,
      };
      setStaffMember(updatedMember);
      applyLang(profileLang, updatedMember);

      stopProfileCamera();
      setProfileCamOpen(false);
      setProfileModalOpen(false);
      notify('success', 'Profile and language updated.');
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to update profile.'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!faceModalOpen) {
      stopCameraStream();
      setCapturedSnapUrl(null);
      setCameraError(null);
      setFaceMatchScore(null);
      setFaceStatusHint('');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError('Camera is not supported on this device.');
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 1080 },
            height: { ideal: 1080 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        if (!cancelled) setCameraError('Camera access denied.');
      }
    })();
    return () => {
      cancelled = true;
      stopCameraStream();
    };
  }, [faceModalOpen, stopCameraStream]);

  const evaluateFaceSnap = useCallback(
    async (snapDataUrl: string) => {
      if (!facePhotoUrl) {
        setFaceMatchScore(null);
        setFaceStatusHint('First-time enrollment ready');
        return;
      }
      const refImg = new Image();
      refImg.src = facePhotoUrl;
      const liveImg = new Image();
      liveImg.src = snapDataUrl;

      await Promise.all([
        new Promise<void>((res) => {
          if (refImg.complete) res();
          else {
            refImg.onload = () => res();
            refImg.onerror = () => res();
          }
        }),
        new Promise<void>((res) => {
          if (liveImg.complete) res();
          else {
            liveImg.onload = () => res();
            liveImg.onerror = () => res();
          }
        }),
      ]);

      const score = cosineSimilarity(
        computeFaceVector(refImg),
        computeFaceVector(liveImg)
      );
      const pct = Math.max(0, Math.min(100, Math.round(score * 100)));
      setFaceMatchScore(pct);
      setFaceStatusHint(
        score >= 0.35
          ? `Biometric match verified (${pct}%)`
          : `Low match (${pct}%) — adjust lighting or retake`
      );
    },
    [facePhotoUrl]
  );

  const handleCaptureCameraPhoto = async () => {
    const video = videoRef.current;
    if (!video) return;
    const dataUrl = captureUnmirroredSquare(video, 512);
    setCapturedSnapUrl(dataUrl);
    await evaluateFaceSnap(dataUrl);
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    const supabase = getSupabaseClient();
    if (!supabase || !storageScopeKey) {
      notify('error', 'Supabase configuration is missing.');
      return;
    }

    const cleanUser = usernameInput.trim();
    const cleanPass = passwordInput.trim();
    if (!cleanUser || !cleanPass) return;

    setSubmittingLogin(true);
    try {
      let targetRestaurantId = UUID_REGEX.test(resolvedRestaurantId)
        ? resolvedRestaurantId
        : '';
      let resolvedStoreTitle = restaurantName;

      if (!targetRestaurantId && routeParamId) {
        const { data: restBySlug } = await supabase
          .from('restaurants')
          .select('id, name, timezone')
          .eq('slug', routeParamId)
          .maybeSingle();
        if (restBySlug?.id) {
          targetRestaurantId = String(restBySlug.id);
          setResolvedRestaurantId(targetRestaurantId);
          if (typeof restBySlug.name === 'string') {
            resolvedStoreTitle = restBySlug.name.trim();
          }
          if (typeof restBySlug.timezone === 'string') {
            setRestaurantTimezone(normalizeTimezone(restBySlug.timezone));
          }
        }
      }

      if (!targetRestaurantId) {
        notify('error', 'Could not resolve restaurant.');
        return;
      }

      const { data: directRow, error: directErr } = await supabase
        .from('restaurant_staff')
        .select(
          'id, restaurant_id, full_name, role, phone, username, is_active, preferred_language, password_plain'
        )
        .eq('restaurant_id', targetRestaurantId)
        .ilike('username', cleanUser)
        .eq('password_plain', cleanPass)
        .maybeSingle();

      if (directErr) throw directErr;
      if (!directRow || !directRow.id) {
        notify('error', 'Invalid credentials.');
        return;
      }
      if (directRow.is_active === false) {
        notify('error', 'Account is inactive.');
        return;
      }

      const memberRole: StaffRole = isStaffRole(directRow.role)
        ? directRow.role
        : 'waiter';
      const memberLang: LangCode = isLangCode(directRow.preferred_language)
        ? directRow.preferred_language
        : lang;

      if (typeof directRow.password_plain === 'string') {
        setStoredPasswordPlain(directRow.password_plain);
      }

      const member: StaffSessionMember = {
        id: String(directRow.id),
        restaurant_id: String(directRow.restaurant_id),
        full_name: String(directRow.full_name),
        role: memberRole,
        phone: directRow.phone ?? null,
        username: String(directRow.username),
        is_active: true,
        preferred_language: memberLang,
        restaurant_name: resolvedStoreTitle || null,
      };

      setStaffMember(member);
      applyLang(memberLang, member);

      try {
        sessionStorage.setItem(sessionKey, JSON.stringify(member));
        const savedFace = localStorage.getItem(faceStorageKey(member.id));
        if (savedFace) setFacePhotoUrl(savedFace);
      } catch {
        // ignore
      }

      await loadMemberRecords(member, targetRestaurantId);
    } catch (err) {
      const msg = (err as { message?: string })?.message || 'Sign in failed.';
      notify(
        'error',
        msg.includes('Failed to fetch')
          ? 'Could not connect to Supabase (Failed to fetch).'
          : msg
      );
    } finally {
      setSubmittingLogin(false);
    }
  };

  const buildUpdatedNotes = (
    existingNotes: string | null | undefined,
    gpsLabel: string,
    shifts: TimeRange[],
    breaks: TimeRange[],
    durationLabel?: string | null
  ) => {
    const cleaned = (existingNotes || '')
      .replace(/Shifts:[^\s|]+/g, '')
      .replace(/Breaks:[^\s|]+/g, '')
      .replace(/BreakIn:\d{2}:\d{2}/g, '')
      .replace(/BreakOut:\d{2}:\d{2}/g, '')
      .replace(/GPS [^|]+/g, '')
      .replace(/Worked:[^|]+/g, '')
      .replace(/\|\s*\|/g, '|')
      .trim()
      .replace(/^\||\|$/g, '')
      .trim();

    const parts = [gpsLabel];
    if (shifts.length > 0) parts.push(`Shifts:${serializeRangeList(shifts)}`);
    if (breaks.length > 0) parts.push(`Breaks:${serializeRangeList(breaks)}`);
    if (durationLabel) parts.push(`Worked:${durationLabel}`);
    if (cleaned) parts.push(cleaned);
    return parts.join(' | ');
  };

  const executePunchInDatabase = async (
    actionType: PunchActionType,
    verifiedFace: boolean
  ) => {
    if (!staffMember || punchLockRef.current) return;
    const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
    const supabase = getSupabaseClient();
    if (!supabase || !targetRestId) return;

    punchLockRef.current = true;
    setActivePunchType(actionType);
    setActionBusy(true);

    try {
      const { data: restRow } = await supabase
        .from('restaurants')
        .select(
          'latitude, longitude, google_maps_url, checkin_checkout_range_meters, timezone'
        )
        .eq('id', targetRestId)
        .maybeSingle();

      const activeTz = normalizeTimezone(
        typeof restRow?.timezone === 'string'
          ? restRow.timezone
          : restaurantTimezone
      );
      setRestaurantTimezone(activeTz);

      const serverClock = getRestaurantDateAndTime(activeTz);
      const activeWorkDate = serverClock.dateIso;
      const nowTime = serverClock.timeHhMm;
      setRestaurantClock(serverClock);

      const freshRange =
        typeof restRow?.checkin_checkout_range_meters === 'number' &&
        restRow.checkin_checkout_range_meters > 0
          ? restRow.checkin_checkout_range_meters
          : allowedRangeMeters;
      setAllowedRangeMeters(freshRange);

      const activeCoords =
        (await resolveRestaurantCoordinates(
          restRow?.latitude,
          restRow?.longitude,
          typeof restRow?.google_maps_url === 'string'
            ? restRow.google_maps_url
            : googleMapsUrl
        )) || restaurantCoords;

      if (!activeCoords) {
        notify('error', 'Could not extract restaurant coordinates.');
        return;
      }

      const freshGps = await getBestGpsPosition();
      setUserCoords(freshGps);
      setGpsStatus('ready');

      const liveDistance = Math.round(
        haversineDistanceMeters(freshGps, activeCoords)
      );
      if (liveDistance > freshRange) {
        notify('error', `Outside range (${liveDistance}m / ${freshRange}m).`);
        return;
      }

      const { data: schedDbRow } = await supabase
        .from('staff_monthly_schedules')
        .select('*')
        .eq('restaurant_id', targetRestId)
        .eq('staff_id', staffMember.id)
        .eq('work_date', activeWorkDate)
        .maybeSingle();

      const schedRow =
        (schedDbRow as MonthlyScheduleRow | null) ||
        scheduleByDate.get(activeWorkDate) ||
        null;

      if (
        actionType === 'check_in' &&
        !isWithinScheduleWindow({
          schedule: schedRow,
          nowHhMm: nowTime,
          graceBeforeMinutes: EARLY_CHECKIN_GRACE_MINUTES,
        })
      ) {
        notify('error', copy.outsideShiftWindow);
        return;
      }

      const { data: latestRow } = await supabase
        .from('staff_attendance')
        .select('*')
        .eq('restaurant_id', targetRestId)
        .eq('staff_id', staffMember.id)
        .eq('work_date', activeWorkDate)
        .maybeSingle();

      const currentAtt = (latestRow as StaffAttendance | null) ?? null;
      const intervals = parseAttendanceIntervals(currentAtt);
      const shifts = [...intervals.shifts];
      const breaks = [...intervals.breaks];

      const schedStartMin = schedRow?.is_day_off_or_leave
        ? null
        : parseHhMmToMinutes(schedRow?.start_time);
      const schedEndMin = schedRow?.is_day_off_or_leave
        ? null
        : parseHhMmToMinutes(schedRow?.end_time);
      const nowMin = parseHhMmToMinutes(nowTime);

      const firstCheckIn = currentAtt?.check_in || shifts[0]?.start || nowTime;
      const firstInMin = parseHhMmToMinutes(firstCheckIn);
      const lateMinutes =
        schedStartMin !== null && firstInMin !== null
          ? Math.max(0, firstInMin - schedStartMin)
          : 0;

      let nextCheckIn = firstCheckIn;
      let nextCheckOut: string | null = currentAtt?.check_out || null;
      let workedDurationStr: string | null = null;
      let overtimeMinutes = Number(currentAtt?.overtime_minutes ?? 0);

      if (actionType === 'check_in') {
        const hasOpen = shifts.some((s) => s.end === null);
        if (!hasOpen) {
          shifts.push({ start: nowTime, end: null });
        }
        nextCheckIn = shifts[0]?.start || nowTime;
        nextCheckOut = null;
      } else if (actionType === 'check_out') {
        const openIdx = shifts.findIndex((s) => s.end === null);
        if (openIdx >= 0) {
          shifts[openIdx] = { ...shifts[openIdx], end: nowTime };
        } else if (shifts.length > 0) {
          shifts[shifts.length - 1] = {
            ...shifts[shifts.length - 1],
            end: nowTime,
          };
        }
        nextCheckOut = nowTime;
        setShiftEndAlertVisible(false);

        const gross = computeTotalRangeMinutes(shifts, null);
        const brk = computeTotalRangeMinutes(breaks, null);
        workedDurationStr = formatDurationHoursMinutes(
          Math.max(0, gross - brk),
          rtl
        );
        overtimeMinutes =
          schedEndMin !== null && nowMin !== null
            ? Math.max(0, nowMin - schedEndMin)
            : 0;
      } else {
        const openBreakIdx = breaks.findIndex((b) => b.end === null);
        if (openBreakIdx >= 0) {
          breaks[openBreakIdx] = { ...breaks[openBreakIdx], end: nowTime };
        } else {
          breaks.push({ start: nowTime, end: null });
        }
      }

      const gpsLabel = `GPS ${liveDistance}m/${freshRange}m${
        verifiedFace ? ' | FaceVerified' : ''
      }`;
      const nextNotes = buildUpdatedNotes(
        currentAtt?.notes,
        gpsLabel,
        shifts,
        breaks,
        workedDurationStr
      );

      const finalStatus: AttendanceStatus =
        actionType === 'check_out' && overtimeMinutes > 2
          ? 'overtime'
          : lateMinutes > 2
          ? 'late'
          : 'present';

      const { error } = await supabase.from('staff_attendance').upsert(
        {
          restaurant_id: targetRestId,
          staff_id: staffMember.id,
          work_date: activeWorkDate,
          status: finalStatus,
          check_in: nextCheckIn,
          check_out: nextCheckOut,
          late_minutes: lateMinutes,
          overtime_minutes: overtimeMinutes,
          notes: nextNotes,
        },
        { onConflict: 'restaurant_id,staff_id,work_date' }
      );
      if (error) throw error;

      if (actionType === 'check_in') {
        notify('success', `${copy.checkIn}: ${nowTime}`);
      } else if (actionType === 'check_out') {
        notify('success', `${copy.checkedOut}: ${nowTime}`);
      } else {
        const openedBreak = breaks.some((b) => b.end === null);
        notify('success', openedBreak ? copy.breakIn : copy.breakOut);
      }

      await loadMemberRecords(staffMember, targetRestId);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to save attendance.'
      );
    } finally {
      punchLockRef.current = false;
      setActivePunchType(null);
      setActionBusy(false);
    }
  };

  const handleAttendancePunch = async (actionType: PunchActionType) => {
    if (punchLockRef.current || isPunchBusy) return;
    if (actionType === 'check_in' && (!canCheckInNow || hasOpenShift)) return;
    if (actionType === 'check_out' && !hasOpenShift) return;
    if (actionType === 'break_toggle' && !hasOpenShift && !hasOpenBreak) return;

    if (actionType === 'check_in' || actionType === 'check_out') {
      setPendingFaceAction(actionType);
      setCapturedSnapUrl(null);
      setFaceMatchScore(null);
      setFaceStatusHint('');
      setFaceModalOpen(true);
      return;
    }
    await executePunchInDatabase(actionType, false);
  };

  const handleConfirmFaceVerification = async () => {
    if (
      punchLockRef.current ||
      isPunchBusy ||
      !pendingFaceAction ||
      !staffMember
    ) {
      return;
    }
    if (!capturedSnapUrl) {
      notify('error', 'Capture a face photo first.');
      return;
    }

    if (!facePhotoUrl) {
      setFacePhotoUrl(capturedSnapUrl);
      try {
        localStorage.setItem(faceStorageKey(staffMember.id), capturedSnapUrl);
      } catch {
        // ignore
      }
      const nextAction = pendingFaceAction;
      setFaceModalOpen(false);
      setPendingFaceAction(null);
      await executePunchInDatabase(nextAction, true);
      return;
    }

    const refImg = new Image();
    refImg.src = facePhotoUrl;
    const liveImg = new Image();
    liveImg.src = capturedSnapUrl;

    await Promise.all([
      new Promise<void>((res) => {
        if (refImg.complete) res();
        else {
          refImg.onload = () => res();
          refImg.onerror = () => res();
        }
      }),
      new Promise<void>((res) => {
        if (liveImg.complete) res();
        else {
          liveImg.onload = () => res();
          liveImg.onerror = () => res();
        }
      }),
    ]);

    const score = cosineSimilarity(
      computeFaceVector(refImg),
      computeFaceVector(liveImg)
    );
    if (score < 0.35) {
      notify('error', 'Face verification failed. Please retry.');
      return;
    }

    const nextAction = pendingFaceAction;
    setFaceModalOpen(false);
    setPendingFaceAction(null);
    await executePunchInDatabase(nextAction, true);
  };

  const handleSubmitLeaveRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (!staffMember) return;
    const targetRestId = resolvedRestaurantId || staffMember.restaurant_id;
    if (!dateFrom || !dateTo || dateTo < dateFrom) {
      notify('error', 'Invalid date range.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSubmittingLeave(true);
    try {
      const { error } = await supabase.from('staff_leaves_holidays').insert({
        restaurant_id: targetRestId,
        staff_id: staffMember.id,
        leave_type: leaveType,
        date_from: dateFrom,
        date_to: dateTo,
        reason: leaveReason.trim() || null,
        approval_status: 'pending',
      });
      if (error) throw error;

      setLeaveReason('');
      notify('success', 'Leave request submitted.');
      await loadMemberRecords(staffMember, targetRestId);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to submit request.'
      );
    } finally {
      setSubmittingLeave(false);
    }
  };

  const displayedWeek = useMemo(() => {
    const baseMonday = getMondayOfDate(todayStr);
    const startMonday = new Date(baseMonday);
    startMonday.setDate(baseMonday.getDate() + weekOffset * 7);

    const cards = Array.from({ length: 7 }, (_, idx) => {
      const dt = new Date(startMonday);
      dt.setDate(startMonday.getDate() + idx);
      const iso = toIsoDate(dt);
      const meta = WEEK_DAYS_MON_TO_SUN[idx];
      const row = scheduleByDate.get(iso) || null;
      return { iso, meta, row };
    });

    return {
      label: `${cards[0]?.iso} → ${cards[6]?.iso}`,
      cards,
    };
  }, [todayStr, weekOffset, scheduleByDate]);

  const delayAbsentOvertimeSummary = useMemo(() => {
    let absentCount = 0;
    let totalLateMinutes = 0;
    let totalOvertimeMinutes = 0;

    for (const day of monthDays) {
      const sched = scheduleByDate.get(day.iso);
      const att = attendanceByDate.get(day.iso);

      if (sched?.is_day_off_or_leave || att?.status === 'off') {
        continue;
      }

      const schedStartMin = parseHhMmToMinutes(sched?.start_time);
      const schedEndMin = parseHhMmToMinutes(sched?.end_time);
      const checkInMin = parseHhMmToMinutes(att?.check_in);
      const checkOutMin = parseHhMmToMinutes(att?.check_out);

      const computedLate =
        schedStartMin !== null && checkInMin !== null
          ? Math.max(0, checkInMin - schedStartMin)
          : Number(att?.late_minutes || 0);

      const computedOvertime =
        schedEndMin !== null && checkOutMin !== null
          ? Math.max(0, checkOutMin - schedEndMin)
          : Number(att?.overtime_minutes || 0);

      if (att?.check_in) {
        if (computedLate > 0) totalLateMinutes += computedLate;
        if (computedOvertime > 0) totalOvertimeMinutes += computedOvertime;
      } else if (att?.status === 'absent' || day.iso < todayStr) {
        absentCount += 1;
      }
    }

    return {
      absentCount,
      totalLateMinutes,
      totalOvertimeMinutes,
    };
  }, [monthDays, scheduleByDate, attendanceByDate, todayStr]);

  const latestLeaveSummary = useMemo(() => {
    if (leaveRequests.length === 0) {
      return { count: 0, latest: null as StaffLeaveRequest | null };
    }
    return { count: leaveRequests.length, latest: leaveRequests[0] };
  }, [leaveRequests]);

  const displayStoreName =
    restaurantName ||
    staffMember?.restaurant_name ||
    resolvedRestaurantId ||
    routeParamId;

  return (
    <div
      dir={rtl ? 'rtl' : 'ltr'}
      className="bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip"
    >
      <style>{`
        :root { --bg:247 248 250; --panel:255 255 255; --panel-2:244 245 248; --fg:10 12 20; --muted:92 100 112; --line:0 0 0; }
        .dark { --bg:5 6 10; --panel:11 13 20; --panel-2:15 17 25; --fg:243 244 246; --muted:156 163 175; --line:255 255 255; }
        @keyframes faceScanSweep {
          0% { transform: translateY(-100%); opacity: 0.15; }
          50% { opacity: 0.9; }
          100% { transform: translateY(340%); opacity: 0.15; }
        }
        .face-scan-line {
          animation: faceScanSweep 2.4s ease-in-out infinite;
        }
      `}</style>

      {/* TOP BAR */}
      <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 min-h-16 py-2 flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            {restaurantLogoUrl ? (
              <img
                src={restaurantLogoUrl}
                alt={displayStoreName}
                className="w-9 h-9 rounded-xl object-cover border border-[rgb(var(--line)/0.12)] shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shrink-0">
                <ChefHat className="w-4 h-4 text-white" aria-hidden />
              </div>
            )}
            <div className="min-w-0 leading-tight">
              <h1 className="text-sm sm:text-base font-black truncate">
                {displayStoreName}
              </h1>
              <p className="text-[11px] text-[rgb(var(--muted))] font-semibold truncate">
                {staffMember
                  ? `${staffMember.full_name} • ${
                      rtl
                        ? ROLE_LABELS[staffMember.role].ar
                        : ROLE_LABELS[staffMember.role].en
                    }`
                  : copy.portalSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme mode"
              suppressHydrationWarning
              className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] hover:border-indigo-500/40 transition cursor-pointer shrink-0"
            >
              {mounted && theme === 'dark' ? (
                <Sun className="w-4 h-4 text-amber-400" aria-hidden />
              ) : (
                <Moon className="w-4 h-4 text-indigo-500" aria-hidden />
              )}
            </button>

            {staffMember && (
              <>
                <button
                  type="button"
                  onClick={handleOpenPosPortal}
                  disabled={!canAccessPos || routingPos}
                  className="inline-flex items-center gap-1.5 bg-gradient-to-r from-indigo-600/15 to-violet-600/15 border border-indigo-500/35 hover:border-indigo-400 text-indigo-400 hover:text-indigo-300 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer shrink-0 disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {routingPos ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                  ) : (
                    <MonitorSmartphone className="w-4 h-4" aria-hidden />
                  )}
                  <span className="hidden sm:inline">{copy.pos}</span>
                </button>

                <button
                  type="button"
                  onClick={openProfileModal}
                  className="inline-flex items-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <UserCog className="w-4 h-4 text-indigo-500" aria-hidden />
                  <span className="hidden sm:inline">{copy.profile}</span>
                </button>

                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20 border border-rose-500/25 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden />
                  <span className="hidden sm:inline">{copy.signOut}</span>
                </button>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">
        {staffMember && shiftEndAlertVisible && (
          <div
            role="alert"
            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl px-4 py-3.5 bg-amber-500/20 border border-amber-400/60 ring-2 ring-amber-400/30 text-amber-300"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <BellOff className="w-5 h-5 shrink-0 mt-0.5" aria-hidden />
              <div className="text-xs font-bold">
                <div className="font-black text-amber-200">
                  {copy.shiftEndedTitle} ({todayScheduledEndTime})
                </div>
                <div className="text-[11px] opacity-95">
                  {copy.shiftEndedDesc}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleStopShiftNotification}
              className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-black shrink-0 cursor-pointer"
            >
              <BellOff className="w-3.5 h-3.5" aria-hidden />
              <span>{copy.stopNotification}</span>
            </button>
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-bold border ${
              feedback.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
                : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
            )}
            <span className="break-words">{feedback.text}</span>
          </div>
        )}

        {!staffMember ? (
          <div className="max-w-md mx-auto mt-3 sm:mt-8 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-5 sm:p-8 shadow-2xl space-y-5">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-500 text-[11px] font-black">
                <KeyRound className="w-3.5 h-3.5" aria-hidden />
                <span>{copy.signInBadge}</span>
              </div>
              <h2 className="text-lg sm:text-xl font-black">
                {copy.welcomeTitle}
              </h2>
              <p className="text-xs text-[rgb(var(--muted))]">
                {copy.welcomeDesc}
              </p>
            </div>

            <div className="p-3.5 rounded-2xl bg-[rgb(var(--panel-2)/0.55)] border border-[rgb(var(--line)/0.08)] flex items-center gap-3 min-w-0">
              {restaurantLogoUrl ? (
                <img
                  src={restaurantLogoUrl}
                  alt={displayStoreName}
                  className="w-10 h-10 rounded-xl object-cover shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-xl bg-[rgb(var(--panel))] flex items-center justify-center shrink-0">
                  <ImageIcon
                    className="w-4 h-4 text-[rgb(var(--muted))]"
                    aria-hidden
                  />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {copy.restaurantName}
                </label>
                <input
                  type="text"
                  readOnly
                  value={displayStoreName || '—'}
                  className={readOnlyCls}
                />
              </div>
            </div>

            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  {copy.username}
                </label>
                <input
                  required
                  autoComplete="username"
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1.5">
                  {copy.password}
                </label>
                <div className="relative">
                  <input
                    required
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    className={`${inputCls} pe-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label="Toggle password visibility"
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
                disabled={submittingLogin}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {submittingLogin && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>{copy.signIn}</span>
              </button>
            </form>
          </div>
        ) : loadingPortal ? (
          <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-10 flex items-center justify-center gap-3 text-sm font-bold text-[rgb(var(--muted))]">
            <Loader2
              className="w-5 h-5 animate-spin text-indigo-500"
              aria-hidden
            />
            <span>{copy.myAttendanceTitle}</span>
          </div>
        ) : (
          <div className="space-y-4 sm:space-y-5">
            {/* MEMBER & RESTAURANT LIVE STATUS HEADER */}
            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-lg bg-indigo-500/15 text-indigo-500 text-[11px] font-black">
                      {rtl
                        ? ROLE_LABELS[staffMember.role].ar
                        : ROLE_LABELS[staffMember.role].en}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-[rgb(var(--muted))]">
                      <Store className="w-3.5 h-3.5" aria-hidden />
                      <span>{displayStoreName}</span>
                    </span>
                    <span
                      className={`px-2.5 py-0.5 rounded-lg border text-[11px] font-black ${currentMemberStatus.cls}`}
                    >
                      {currentMemberStatus.label}
                    </span>
                    <span className="text-[11px] font-mono text-[rgb(var(--muted))] tabular-nums">
                      {copy.restaurantClockLabel}: {todayStr}{' '}
                      {restaurantNowHhMm} ({restaurantTimezone})
                    </span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-black truncate">
                    {staffMember.full_name}
                  </h2>
                </div>

                {facePhotoUrl && (
                  <div className="inline-flex items-center gap-2.5 px-3 py-2 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] shrink-0 self-start sm:self-auto">
                    <img
                      src={facePhotoUrl}
                      alt={staffMember.full_name}
                      className="w-10 h-10 rounded-full object-cover border-2 border-emerald-500/60"
                    />
                    <span className="text-xs font-black text-emerald-500">
                      {copy.faceSaved}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3">
                  <div className="text-[11px] font-bold text-[rgb(var(--muted))]">
                    {copy.currentStatusLabel}
                  </div>
                  <div className="text-xs sm:text-sm font-black mt-0.5 truncate">
                    {currentMemberStatus.label}
                  </div>
                </div>

                <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3">
                  <div className="text-[11px] font-bold text-[rgb(var(--muted))]">
                    {copy.shiftStartLabel} / {copy.shiftEndLabel}
                  </div>
                  <div className="text-xs sm:text-sm font-mono font-black tabular-nums mt-0.5">
                    <span className="text-emerald-400">
                      {todayScheduledStartTime || copy.notSet}
                    </span>{' '}
                    <span className="text-[rgb(var(--muted))]">→</span>{' '}
                    <span className="text-rose-400">
                      {todayScheduledEndTime || copy.notSet}
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3">
                  <div className="text-[11px] font-bold text-[rgb(var(--muted))]">
                    {copy.workedDurationLabel}
                  </div>
                  <div className="text-xs sm:text-sm font-mono font-black text-indigo-400 tabular-nums mt-0.5">
                    {formatDurationHoursMinutes(todayWorkedMinutes, rtl)}
                  </div>
                </div>

                <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3">
                  <div className="text-[11px] font-bold text-[rgb(var(--muted))]">
                    {copy.shiftsCountLabel} / {copy.breakCol}
                  </div>
                  <div className="text-xs sm:text-sm font-mono font-black text-amber-400 tabular-nums mt-0.5">
                    {todayIntervals.shifts.length} {copy.shiftsCountLabel} •{' '}
                    {formatDurationHoursMinutes(todayBreakMinutes, rtl)}
                  </div>
                </div>
              </div>
            </section>

            {/* GPS & PUNCH BUTTONS */}
            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="space-y-0.5 min-w-0">
                  <h3 className="text-sm font-black flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-indigo-500" aria-hidden />
                    <span>{copy.locationTitle}</span>
                  </h3>
                  <p className="text-xs text-[rgb(var(--muted))] break-words">
                    {restaurantCoords && distanceMeters !== null ? (
                      <span
                        className={
                          isAtRestaurantSite
                            ? 'text-emerald-500 font-bold'
                            : 'text-rose-500 font-bold'
                        }
                      >
                        {distanceMeters}m / {allowedRangeMeters}m
                        {typeof userCoords?.accuracy === 'number'
                          ? ` (±${userCoords.accuracy}m)`
                          : ''}
                      </span>
                    ) : resolvingCoords ? (
                      'Resolving coordinates...'
                    ) : (
                      gpsMessage || 'GPS pending...'
                    )}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={requestDevicePermissions}
                  disabled={gpsStatus === 'locating' || isPunchBusy}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-xs font-bold cursor-pointer shrink-0 disabled:opacity-60 w-full sm:w-auto"
                >
                  {gpsStatus === 'locating' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                  ) : (
                    <Navigation
                      className="w-3.5 h-3.5 text-indigo-500"
                      aria-hidden
                    />
                  )}
                  <span>{copy.refreshGps}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  disabled={!canCheckInNow}
                  onClick={() => handleAttendancePunch('check_in')}
                  className="py-3 px-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {activePunchType === 'check_in' ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                  ) : hasCompletedShiftToday ? (
                    <Repeat className="w-4 h-4" aria-hidden />
                  ) : (
                    <ScanFace className="w-4 h-4" aria-hidden />
                  )}
                  <span className="truncate">
                    {hasOpenShift
                      ? `${copy.workingHoursLabel}: ${formatDurationHoursMinutes(
                          todayWorkedMinutes,
                          rtl
                        )}`
                      : !isWithinShiftWindow && !hasCompletedShiftToday
                      ? copy.outsideShiftWindow
                      : hasCompletedShiftToday
                      ? copy.checkInNextShift
                      : copy.checkIn}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={
                    !isAtRestaurantSite ||
                    isPunchBusy ||
                    (!hasOpenShift && !hasOpenBreak)
                  }
                  onClick={() => handleAttendancePunch('break_toggle')}
                  className="py-3 px-3.5 rounded-2xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {activePunchType === 'break_toggle' ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                  ) : (
                    <Coffee className="w-4 h-4" aria-hidden />
                  )}
                  <span className="truncate">
                    {hasOpenBreak
                      ? `${copy.breakOut} (${formatDurationHoursMinutes(
                          todayBreakMinutes,
                          rtl
                        )})`
                      : todayBreakMinutes !== null
                      ? `${copy.breakIn} (${formatDurationHoursMinutes(
                          todayBreakMinutes,
                          rtl
                        )})`
                      : copy.breakIn}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!isAtRestaurantSite || isPunchBusy || !hasOpenShift}
                  onClick={() => handleAttendancePunch('check_out')}
                  className="py-3 px-3.5 rounded-2xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {activePunchType === 'check_out' ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                  ) : (
                    <ScanFace className="w-4 h-4" aria-hidden />
                  )}
                  <span className="truncate">
                    {hasOpenShift
                      ? copy.checkOut
                      : hasCompletedShiftToday
                      ? `${copy.checkedOut} (${formatDurationHoursMinutes(
                          todayWorkedMinutes,
                          rtl
                        )})`
                      : copy.checkOut}
                  </span>
                </button>
              </div>
            </section>

            {/* STATS: HOLIDAYS REQUEST & DELAY / ABSENT / OVERTIME */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('vacation')}
                className="text-start bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 rounded-2xl p-4 transition cursor-pointer flex flex-col justify-between gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[rgb(var(--muted))]">
                    {copy.holidaysRequestCard}
                  </span>
                  <span className="text-lg font-black text-indigo-500 tabular-nums">
                    {latestLeaveSummary.count}
                  </span>
                </div>
                {latestLeaveSummary.latest ? (
                  <div className="flex items-center justify-between gap-2 flex-wrap text-xs">
                    <span className="font-mono text-[11px] text-[rgb(var(--muted))]">
                      {latestLeaveSummary.latest.date_from} →{' '}
                      {latestLeaveSummary.latest.date_to}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-lg text-[10px] font-black border ${
                        latestLeaveSummary.latest.approval_status === 'approved'
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                          : latestLeaveSummary.latest.approval_status ===
                            'rejected'
                          ? 'bg-rose-500/15 text-rose-400 border-rose-500/25'
                          : 'bg-amber-500/15 text-amber-400 border-amber-500/25'
                      }`}
                    >
                      {latestLeaveSummary.latest.approval_status === 'approved'
                        ? 'Approved'
                        : latestLeaveSummary.latest.approval_status ===
                          'rejected'
                        ? 'Rejected'
                        : copy.pending}
                    </span>
                  </div>
                ) : (
                  <div className="text-xs text-[rgb(var(--muted))]">
                    {copy.noRequests}
                  </div>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('attendance')}
                className="text-start bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] hover:border-indigo-500/40 rounded-2xl p-4 transition cursor-pointer space-y-2.5"
              >
                <div className="text-xs font-bold text-[rgb(var(--muted))]">
                  {copy.delayAbsentOvertimeStatus} ({todayStr.slice(0, 7)})
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl bg-amber-500/10 border border-amber-500/25 p-2.5 text-center">
                    <div className="text-[10px] font-bold text-amber-400">
                      {copy.late}
                    </div>
                    <div className="text-sm sm:text-base font-black text-amber-300 tabular-nums mt-0.5">
                      {formatHoursDecimal(
                        delayAbsentOvertimeSummary.totalLateMinutes,
                        rtl
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 p-2.5 text-center">
                    <div className="text-[10px] font-bold text-rose-400">
                      {copy.absent}
                    </div>
                    <div className="text-sm sm:text-base font-black text-rose-300 tabular-nums mt-0.5">
                      {delayAbsentOvertimeSummary.absentCount}{' '}
                      <span className="text-[10px] font-bold opacity-80">
                        {copy.timesLabel}
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 p-2.5 text-center">
                    <div className="text-[10px] font-bold text-emerald-400">
                      {copy.overtime}
                    </div>
                    <div className="text-sm sm:text-base font-black text-emerald-300 tabular-nums mt-0.5">
                      {formatHoursDecimal(
                        delayAbsentOvertimeSummary.totalOvertimeMinutes,
                        rtl
                      )}
                    </div>
                  </div>
                </div>
              </button>
            </div>

            {/* NAVIGATION TABS */}
            <nav className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-1.5 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('schedule')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl text-[11px] sm:text-xs font-black transition cursor-pointer ${
                  activeTab === 'schedule'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <CalendarDays className="w-4 h-4 shrink-0" aria-hidden />
                <span className="truncate">{copy.scheduleTab}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('attendance')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl text-[11px] sm:text-xs font-black transition cursor-pointer ${
                  activeTab === 'attendance'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <Clock className="w-4 h-4 shrink-0" aria-hidden />
                <span className="truncate">{copy.attendanceTab}</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('vacation')}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2.5 rounded-xl text-[11px] sm:text-xs font-black transition cursor-pointer ${
                  activeTab === 'vacation'
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                }`}
              >
                <Palmtree className="w-4 h-4 shrink-0" aria-hidden />
                <span className="truncate">{copy.vacationTab}</span>
              </button>
            </nav>

            {/* TAB: WEEKLY SCHEDULE */}
            {activeTab === 'schedule' && (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <h3 className="text-sm sm:text-base font-black flex items-center gap-2">
                      <CalendarDays
                        className="w-4 h-4 text-indigo-500"
                        aria-hidden
                      />
                      <span>{copy.thisWeekSchedule}</span>
                    </h3>
                    <p className="text-[11px] font-mono text-[rgb(var(--muted))] tabular-nums">
                      {displayedWeek.label}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 self-start sm:self-auto">
                    {weekOffset === 1 ? (
                      <button
                        type="button"
                        onClick={() => setWeekOffset(0)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] hover:border-indigo-500/40 text-xs font-black cursor-pointer"
                      >
                        <ChevronLeft
                          className={`w-4 h-4 ${rtl ? 'rotate-180' : ''}`}
                          aria-hidden
                        />
                        <span>{copy.currentWeekBtn}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setWeekOffset(1)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
                      >
                        <span>{copy.nextWeekBtn}</span>
                        <ChevronRight
                          className={`w-4 h-4 ${rtl ? 'rotate-180' : ''}`}
                          aria-hidden
                        />
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 sm:gap-3">
                  {displayedWeek.cards.map(({ iso, meta, row }) => {
                    const isToday = iso === todayStr;
                    const isOff = Boolean(row?.is_day_off_or_leave);
                    const hasShift =
                      !isOff && Boolean(row?.start_time && row?.end_time);

                    return (
                      <div
                        key={iso}
                        className={`rounded-2xl p-3.5 border flex flex-col justify-between gap-2 min-w-0 ${
                          isToday
                            ? 'bg-indigo-500/10 border-indigo-500/45'
                            : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.08)]'
                        }`}
                      >
                        <div className="space-y-1 border-b border-[rgb(var(--line)/0.08)] pb-2">
                          <div className="text-xs font-black flex items-center justify-between gap-1">
                            <span>{rtl ? meta.ar : meta.en}</span>
                            {isToday && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-600 text-white font-bold">
                                {copy.today}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[rgb(var(--muted))] tabular-nums">
                            {iso}
                          </div>
                        </div>

                        <div className="py-1 space-y-1.5">
                          {isOff ? (
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/15 text-rose-400">
                              {row?.day_note_type === 'holiday'
                                ? copy.holiday
                                : row?.day_note_type === 'vacation'
                                ? copy.vacation
                                : copy.dayOff}
                            </span>
                          ) : hasShift ? (
                            <div className="rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.08)] p-2 space-y-0.5">
                              <div className="text-[10px] text-[rgb(var(--muted))] flex items-center justify-between gap-1">
                                <span>{copy.inCol}</span>
                                <span className="font-mono font-black text-emerald-400 tabular-nums">
                                  {formatTimeHhMm(row?.start_time)}
                                </span>
                              </div>
                              <div className="text-[10px] text-[rgb(var(--muted))] flex items-center justify-between gap-1">
                                <span>{copy.outCol}</span>
                                <span className="font-mono font-black text-rose-400 tabular-nums">
                                  {formatTimeHhMm(row?.end_time)}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <div className="text-[11px] text-[rgb(var(--muted))] py-2 text-center">
                              {copy.notSet}
                            </div>
                          )}
                          {row?.owner_note && (
                            <p className="text-[10px] text-[rgb(var(--muted))] break-words">
                              {row.owner_note}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* TAB: MY ATTENDANCE */}
            {activeTab === 'attendance' && (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-4">
                <h3 className="text-sm sm:text-base font-black flex items-center gap-2 flex-wrap">
                  <Clock className="w-4 h-4 text-indigo-500" aria-hidden />
                  <span>{copy.myAttendanceTitle}</span>
                  <span className="text-[11px] font-mono text-[rgb(var(--muted))]">
                    ({monthStartIso} → {monthEndIso})
                  </span>
                </h3>

                <div className="overflow-x-auto rounded-2xl border border-[rgb(var(--line)/0.12)]">
                  <table className="w-full border-collapse text-xs min-w-[740px]">
                    <thead>
                      <tr className="bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]">
                        <th className="px-3 py-2.5 text-start font-black border-b border-[rgb(var(--line)/0.1)]">
                          {copy.dateCol}
                        </th>
                        <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                          {copy.scheduledCol}
                        </th>
                        <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                          {copy.inCol}
                        </th>
                        <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                          {copy.breakCol}
                        </th>
                        <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                          {copy.outCol}
                        </th>
                        <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                          {copy.punctualityCol}
                        </th>
                        <th className="px-3 py-2.5 text-center font-black border-b border-[rgb(var(--line)/0.1)]">
                          {copy.durationCol}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[rgb(var(--line)/0.08)]">
                      {monthDays.map((day) => {
                        const sched = scheduleByDate.get(day.iso);
                        const att = attendanceByDate.get(day.iso);
                        const isToday = day.iso === todayStr;

                        const schedLabel = sched?.is_day_off_or_leave
                          ? copy.dayOff
                          : sched?.start_time && sched?.end_time
                          ? `${formatTimeHhMm(sched.start_time)} - ${formatTimeHhMm(
                              sched.end_time
                            )}`
                          : copy.notSet;

                        const intervals = parseAttendanceIntervals(att);
                        const hasOpenShiftRow = intervals.shifts.some(
                          (s) => s.end === null
                        );
                        const hasOpenBreakRow = intervals.breaks.some(
                          (b) => b.end === null
                        );

                        const breakMins =
                          intervals.breaks.length > 0
                            ? computeTotalRangeMinutes(
                                intervals.breaks,
                                hasOpenBreakRow ? restaurantNowHhMm : null
                              )
                            : null;

                        const grossMins =
                          intervals.shifts.length > 0
                            ? computeTotalRangeMinutes(
                                intervals.shifts,
                                hasOpenShiftRow ? restaurantNowHhMm : null
                              )
                            : null;

                        const workedMins =
                          grossMins !== null
                            ? Math.max(0, grossMins - (breakMins ?? 0))
                            : null;

                        const schedStartMin = sched?.is_day_off_or_leave
                          ? null
                          : parseHhMmToMinutes(sched?.start_time);
                        const schedEndMin = sched?.is_day_off_or_leave
                          ? null
                          : parseHhMmToMinutes(sched?.end_time);
                        const checkInMin = parseHhMmToMinutes(att?.check_in);
                        const checkOutMin = parseHhMmToMinutes(att?.check_out);

                        const lateDiff =
                          schedStartMin !== null && checkInMin !== null
                            ? Math.max(0, checkInMin - schedStartMin)
                            : Number(att?.late_minutes || 0);
                        const overtimeDiff =
                          schedEndMin !== null && checkOutMin !== null
                            ? Math.max(0, checkOutMin - schedEndMin)
                            : Number(att?.overtime_minutes || 0);
                        const earlyDiff =
                          schedEndMin !== null && checkOutMin !== null
                            ? Math.max(0, schedEndMin - checkOutMin)
                            : 0;

                        let punctLabel = copy.notSet;
                        let punctCls =
                          'bg-slate-500/15 text-[rgb(var(--muted))]';

                        if (
                          sched?.is_day_off_or_leave ||
                          att?.status === 'off'
                        ) {
                          punctLabel = copy.dayOff;
                          punctCls = 'bg-rose-500/15 text-rose-400';
                        } else if (att?.check_in) {
                          if (lateDiff > 2 || att.status === 'late') {
                            punctLabel = `${copy.late} +${lateDiff}m`;
                            punctCls = 'bg-amber-500/15 text-amber-400';
                          } else if (
                            overtimeDiff > 2 ||
                            att.status === 'overtime'
                          ) {
                            punctLabel = `${copy.overtime} +${overtimeDiff}m`;
                            punctCls = 'bg-emerald-500/15 text-emerald-400';
                          } else if (earlyDiff > 2) {
                            punctLabel = `${copy.earlyExit} -${earlyDiff}m`;
                            punctCls = 'bg-orange-500/15 text-orange-400';
                          } else {
                            punctLabel = copy.onTime;
                            punctCls = 'bg-emerald-500/15 text-emerald-400';
                          }
                        } else if (day.iso < todayStr) {
                          punctLabel = copy.absent;
                          punctCls = 'bg-rose-500/15 text-rose-400';
                        }

                        const shiftsSummary =
                          intervals.shifts.length > 1
                            ? intervals.shifts
                                .map((s) => `${s.start}-${s.end || '…'}`)
                                .join(', ')
                            : att?.check_in
                            ? formatTimeHhMm(att.check_in)
                            : '—';

                        return (
                          <tr
                            key={day.iso}
                            className={
                              isToday ? 'bg-indigo-500/10 font-bold' : ''
                            }
                          >
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <span className="font-black">
                                {rtl ? day.dayMeta.ar : day.dayMeta.en}
                              </span>{' '}
                              <span className="font-mono text-[11px] text-[rgb(var(--muted))]">
                                {day.iso}
                              </span>
                              {isToday && (
                                <span className="ms-2 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px]">
                                  {copy.today}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono tabular-nums whitespace-nowrap">
                              {schedLabel}
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                              {shiftsSummary}
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono tabular-nums text-amber-400">
                              {breakMins !== null
                                ? formatDurationHoursMinutes(breakMins, rtl)
                                : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono tabular-nums">
                              {att?.check_out
                                ? formatTimeHhMm(att.check_out)
                                : '—'}
                            </td>
                            <td className="px-3 py-2.5 text-center whitespace-nowrap">
                              <span
                                className={`px-2 py-0.5 rounded-lg text-[11px] font-black ${punctCls}`}
                              >
                                {punctLabel}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-center font-mono tabular-nums text-indigo-400 font-bold">
                              {formatDurationHoursMinutes(workedMins, rtl)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {/* TAB: VACATION REQUEST */}
            {activeTab === 'vacation' && (
              <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-4 sm:p-6 space-y-5">
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-black flex items-center gap-2">
                    <Palmtree className="w-4 h-4 text-indigo-500" aria-hidden />
                    <span>{copy.vacationRequestTitle}</span>
                  </h3>
                  <p className="text-xs text-[rgb(var(--muted))]">
                    {copy.vacationRequestDesc}
                  </p>
                </div>

                <form
                  onSubmit={handleSubmitLeaveRequest}
                  className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-[rgb(var(--panel-2))] p-4 rounded-2xl border border-[rgb(var(--line)/0.08)]"
                >
                  <div>
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                      {copy.leaveType}
                    </label>
                    <select
                      value={leaveType}
                      onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                      className={inputCls}
                    >
                      <option value="vacation">{copy.vacation}</option>
                      <option value="holiday">{copy.holiday}</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                      {copy.dateFrom}
                    </label>
                    <input
                      type="date"
                      required
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className={inputCls}
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                      {copy.dateTo}
                    </label>
                    <input
                      type="date"
                      required
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className={inputCls}
                    />
                  </div>

                  <div className="flex items-end">
                    <button
                      type="submit"
                      disabled={submittingLeave}
                      className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      {submittingLeave ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                      ) : (
                        <Send className="w-4 h-4" aria-hidden />
                      )}
                      <span>{copy.submitRequest}</span>
                    </button>
                  </div>

                  <div className="sm:col-span-2 lg:col-span-4">
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                      {copy.reason}
                    </label>
                    <input
                      type="text"
                      value={leaveReason}
                      onChange={(e) => setLeaveReason(e.target.value)}
                      placeholder={copy.reasonPlaceholder}
                      className={inputCls}
                    />
                  </div>
                </form>

                <div className="space-y-2.5">
                  <h4 className="text-xs font-black text-[rgb(var(--muted))]">
                    {copy.myRequests} ({leaveRequests.length})
                  </h4>
                  {leaveRequests.length === 0 ? (
                    <p className="text-xs text-[rgb(var(--muted))] py-6 text-center">
                      {copy.noRequests}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {leaveRequests.map((lv) => {
                        const badgeCls =
                          lv.approval_status === 'approved'
                            ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                            : lv.approval_status === 'rejected'
                            ? 'bg-rose-500/15 text-rose-400 border-rose-500/25'
                            : 'bg-amber-500/15 text-amber-400 border-amber-500/25';

                        const statusLabel =
                          lv.approval_status === 'approved'
                            ? 'Approved'
                            : lv.approval_status === 'rejected'
                            ? 'Rejected'
                            : copy.pending;

                        return (
                          <div
                            key={lv.id}
                            className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="space-y-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-black">
                                  {lv.leave_type === 'holiday'
                                    ? copy.holiday
                                    : copy.vacation}
                                </span>
                                <span className="font-mono text-[rgb(var(--muted))]">
                                  {lv.date_from} → {lv.date_to}
                                </span>
                              </div>
                              {lv.reason && (
                                <p className="text-[11px] text-[rgb(var(--muted))]">
                                  {lv.reason}
                                </p>
                              )}
                            </div>

                            <span
                              className={`px-2.5 py-1 rounded-lg border text-[11px] font-black ${badgeCls}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      {/* EDIT PROFILE MODAL */}
      {profileModalOpen && staffMember && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
          onClick={() => {
            stopProfileCamera();
            setProfileCamOpen(false);
            setProfileModalOpen(false);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-5 sm:p-7 relative shadow-2xl"
          >
            <button
              type="button"
              onClick={() => {
                stopProfileCamera();
                setProfileCamOpen(false);
                setProfileModalOpen(false);
              }}
              aria-label="Close"
              className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <h3 className="text-lg font-black mb-1">{copy.editProfileTitle}</h3>
            <p className="text-xs text-[rgb(var(--muted))] mb-4">
              {copy.editProfileDesc}
            </p>

            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <div className="p-3.5 rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.08)] space-y-3">
                <div className="flex items-center gap-3.5">
                  {profileFaceDraft ? (
                    <img
                      src={profileFaceDraft}
                      alt="Face ID"
                      className="w-16 h-16 rounded-full object-cover border-2 border-indigo-500/60 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-[rgb(var(--panel))] border border-dashed border-[rgb(var(--line)/0.2)] flex items-center justify-center shrink-0">
                      <ScanFace
                        className="w-6 h-6 text-[rgb(var(--muted))]"
                        aria-hidden
                      />
                    </div>
                  )}

                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="text-xs font-black">{copy.faceIdPhoto}</div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setProfileCamOpen((p) => !p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-500/15 text-indigo-400 text-[11px] font-bold cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" aria-hidden />
                        <span>{copy.camera}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => profileFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] text-[11px] font-bold cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5" aria-hidden />
                        <span>{copy.upload}</span>
                      </button>
                      {profileFaceDraft && (
                        <button
                          type="button"
                          onClick={() => setProfileFaceDraft(null)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-500/10 text-rose-500 text-[11px] font-bold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden />
                          <span>{copy.delete}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <input
                  ref={profileFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const dataUrl = await readFileAsPortraitDataUrl(file);
                    setProfileFaceDraft(dataUrl);
                    e.target.value = '';
                  }}
                />

                {profileCamOpen && (
                  <div className="space-y-2 pt-1">
                    <div className="w-36 h-36 mx-auto rounded-full overflow-hidden bg-black border-2 border-indigo-500/50">
                      <video
                        ref={profileVideoRef}
                        playsInline
                        muted
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleCaptureProfileFace}
                      className="w-full py-2 rounded-xl bg-indigo-600 text-white text-xs font-black cursor-pointer"
                    >
                      {copy.captureNow}
                    </button>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {copy.fullName}
                </label>
                <input
                  required
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {copy.phone}
                </label>
                <input
                  type="tel"
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  Language
                </label>
                <select
                  value={profileLang}
                  onChange={(e) => setProfileLang(e.target.value as LangCode)}
                  className={inputCls}
                >
                  {SUPPORTED_LANGS.map((l) => (
                    <option key={l.code} value={l.code}>
                      {l.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {copy.currentPassword}
                </label>
                <div className="relative">
                  <input
                    type={showCurrentPassword ? 'text' : 'password'}
                    value={profileCurrentPassword}
                    onChange={(e) => setProfileCurrentPassword(e.target.value)}
                    className={`${inputCls} pe-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrentPassword((p) => !p)}
                    aria-label="Toggle current password visibility"
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] cursor-pointer"
                  >
                    {showCurrentPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {copy.newPassword}
                </label>
                <div className="relative">
                  <input
                    type={showProfilePassword ? 'text' : 'password'}
                    value={profilePassword}
                    onChange={(e) => setProfilePassword(e.target.value)}
                    className={`${inputCls} pe-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowProfilePassword((p) => !p)}
                    aria-label="Toggle password visibility"
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] cursor-pointer"
                  >
                    {showProfilePassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden />
                    )}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                  {copy.repeatPassword}
                </label>
                <div className="relative">
                  <input
                    type={showProfileRepeatPassword ? 'text' : 'password'}
                    value={profileRepeatPassword}
                    onChange={(e) => setProfileRepeatPassword(e.target.value)}
                    className={`${inputCls} pe-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowProfileRepeatPassword((p) => !p)}
                    aria-label="Toggle repeat password visibility"
                    className="absolute end-3 top-1/2 -translate-y-1/2 text-[rgb(var(--muted))] cursor-pointer"
                  >
                    {showProfileRepeatPassword ? (
                      <EyeOff className="w-4 h-4" aria-hidden />
                    ) : (
                      <Eye className="w-4 h-4" aria-hidden />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-3 rounded-xl text-sm font-black cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {savingProfile && (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                )}
                <span>{copy.saveChanges}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* BIOMETRIC FACE ID MODAL (UN-MIRRORED, CLEAN ORIENTATION) */}
      {faceModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xl flex items-center justify-center p-3 sm:p-4"
          onClick={() => setFaceModalOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            className="bg-gradient-to-b from-[#111526] to-[#090c16] text-white border border-indigo-500/30 rounded-3xl max-w-md w-full max-h-[92dvh] overflow-y-auto p-5 sm:p-6 relative shadow-[0_24px_80px_rgba(79,70,229,0.35)] space-y-4"
          >
            <button
              type="button"
              onClick={() => setFaceModalOpen(false)}
              aria-label="Close"
              className="absolute top-4 end-4 z-10 w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden />
            </button>

            <div className="space-y-1 pe-8">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 text-[10px] font-black uppercase tracking-wider">
                <Sparkles className="w-3 h-3" aria-hidden />
                <span>Biometric Guard</span>
              </div>
              <h3 className="text-base sm:text-lg font-black flex items-center gap-2">
                <ScanFace className="w-5 h-5 text-indigo-400" aria-hidden />
                <span>
                  {facePhotoUrl ? 'Face ID Verification' : 'Face ID Enrollment'}
                </span>
              </h3>
              <p className="text-[11px] text-slate-400">
                {pendingFaceAction === 'check_out'
                  ? 'Confirm your identity to complete Check Out.'
                  : 'Align your face inside the biometric frame to Check In.'}
              </p>
            </div>

            <div className="relative w-56 sm:w-64 mx-auto aspect-square max-h-[48dvh] rounded-full overflow-hidden bg-black border-2 border-indigo-400/45 shadow-inner flex items-center justify-center">
              {capturedSnapUrl ? (
                <img
                  src={capturedSnapUrl}
                  alt="Captured face"
                  className="w-full h-full object-cover"
                />
              ) : cameraError ? (
                <p className="text-xs text-rose-400 p-4 text-center">
                  {cameraError}
                </p>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-indigo-400/35 to-transparent face-scan-line" />
                </>
              )}

              <div className="pointer-events-none absolute inset-3 rounded-full border border-indigo-300/35" />
            </div>

            {(faceStatusHint || faceMatchScore !== null) && (
              <div
                className={`rounded-2xl px-3.5 py-2.5 border text-xs font-bold flex items-center justify-between gap-2 ${
                  faceMatchScore === null || faceMatchScore >= 35
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                    : 'bg-rose-500/15 border-rose-400/35 text-rose-300'
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden />
                  <span>{faceStatusHint}</span>
                </span>
                {faceMatchScore !== null && (
                  <span className="font-mono font-black tabular-nums">
                    {faceMatchScore}%
                  </span>
                )}
              </div>
            )}

            {!facePhotoUrl && (
              <div>
                <input
                  ref={enrollFileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const dataUrl = await readFileAsPortraitDataUrl(file);
                    setCapturedSnapUrl(dataUrl);
                    await evaluateFaceSnap(dataUrl);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => enrollFileInputRef.current?.click()}
                  className="w-full py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4 text-indigo-400" aria-hidden />
                  <span>{copy.upload}</span>
                </button>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={handleCaptureCameraPhoto}
                className="flex-1 py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {capturedSnapUrl ? (
                  <RefreshCw className="w-4 h-4 text-indigo-400" aria-hidden />
                ) : (
                  <Camera className="w-4 h-4 text-indigo-400" aria-hidden />
                )}
                <span>
                  {capturedSnapUrl ? copy.retakePhoto : copy.captureNow}
                </span>
              </button>

              <button
                type="button"
                disabled={isPunchBusy || !capturedSnapUrl}
                onClick={handleConfirmFaceVerification}
                className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 hover:from-indigo-400 hover:to-violet-500 text-white text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                {isPunchBusy && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                )}
                <span>
                  {facePhotoUrl ? copy.verifyAndPunch : copy.enrollAndPunch}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}