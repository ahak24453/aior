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
import { useParams, usePathname } from 'next/navigation';
import ExcelJS from 'exceljs';
import {
  Users,
  UserPlus,
  CalendarRange,
  ClipboardCheck,
  CalendarOff,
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
} from 'lucide-react';
import {
  SubscriptionGate,
  type SubscriptionState,
} from '@/components/subscription/SubscriptionGate';

type StaffRole = 'chef' | 'waiter' | 'cashier';
type AttendanceStatus = 'present' | 'late' | 'absent' | 'off';
type DayNoteType = 'none' | 'vacation' | 'holiday' | 'day_off';
type LeaveType = 'holiday' | 'vacation';
type ApprovalStatus = 'pending' | 'approved' | 'rejected';
type PreferredLanguage = 'en' | 'fr' | 'es' | 'ru' | 'ar';
type ExportRangeMode = 'month' | 'next_week' | 'custom';
type ExportFormat = 'pdf' | 'excel';
type TemplateRangeMode = 'month' | 'current_week' | 'next_week';
type WeekDayKey =
  | 'monday'
  | 'tuesday'
  | 'wednesday'
  | 'thursday'
  | 'friday'
  | 'saturday'
  | 'sunday';

interface RestaurantMeta {
  name: string;
  logo_url: string | null;
  timezone: string;
  preferred_language: PreferredLanguage;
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
}

interface ParsedAttendanceMeta {
  breakMinutes: number;
  textNote: string;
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

interface UploadSummaryModalState {
  appliedCount: number;
  matchedMembersCount: number;
  lockedDetails: LockedSkipDetail[];
}

const ROLE_ORDER: StaffRole[] = ['chef', 'waiter', 'cashier'];

const UI_COPY: Record<
  PreferredLanguage,
  {
    pageTitle: string;
    back: string;
    teamPortalLink: string;
    teamPortal: string;
    addTeam: string;
    staffTab: string;
    scheduleTab: string;
    attendanceTab: string;
    leavesTab: string;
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
    monthlySchedule: string;
    scheduleHint: string;
    downloadTemplate: string;
    uploadSchedule: string;
    templateModalTitle: string;
    templateCurrentWeek: string;
    templateNextWeek: string;
    downloadSchedule: string;
    saveMonthlySchedule: string;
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
    uploadAppliedLabel: string;
    uploadLockedLabel: string;
    uploadLockedListTitle: string;
    uploadNoLocked: string;
    uploadReviewHint: string;
    close: string;
    excelNoticesTitle: string;
    excelNoticeSubtitle: string;
  }
> = {
  ar: {
    pageTitle: 'إدارة الموظفين',
    back: 'رجوع',
    teamPortalLink: 'نسخ رابط بوابة الفريق',
    teamPortal: 'بوابة الفريق',
    addTeam: 'إضافة موظف',
    staffTab: 'إدارة الموظفين',
    scheduleTab: 'الجدول الشهري',
    attendanceTab: 'الحضور',
    leavesTab: 'الإجازات والعطل',
    loading: 'جاري تحميل السجلات...',
    teamMembers: 'أعضاء الفريق',
    searchStaffPlaceholder: 'ابحث عن موظف (الاسم، الدور، المستخدم...)',
    noStaff: 'لا يوجد موظفون مطابقون.',
    staffId: 'معرف الموظف (ID)',
    copyId: 'نسخ ID',
    idCopied: 'تم نسخ معرف الموظف (ID).',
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
    monthlySchedule: 'الجدول الشهري',
    scheduleHint: '',
    downloadTemplate: 'تحميل قالب Excel',
    uploadSchedule: 'رفع الجدول',
    templateModalTitle: 'تحميل قالب Excel',
    templateCurrentWeek: 'الأسبوع الحالي (الإثنين → الأحد)',
    templateNextWeek: 'الأسبوع المقبل (الإثنين → الأحد)',
    downloadSchedule: 'تحميل الجدول',
    saveMonthlySchedule: 'حفظ الجدول الشهري',
    name: 'الاسم',
    start: 'البداية',
    finish: 'النهاية',
    attendanceTitle: 'حضور الشهر',
    attendanceHint: '',
    downloadPdf: 'تصدير PDF',
    downloadExcel: 'تصدير Excel',
    allStaff: 'كل الموظفين',
    days: 'أيام',
    late: 'تأخير',
    early: 'مبكر',
    hours: 'الساعات',
    leavesTitle: 'الإجازات والعطل',
    leavesHint: '',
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
    noLeaves: 'لا توجد إجازات أو عطل مطابقة لهذا الفلتر.',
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
    dayOffOption: 'راحة (OFF)',
    vacationOption: 'إجازة (VAC)',
    holidayOption: 'عطلة (HOL)',
    apply: 'تطبيق',
    copied: 'تم نسخ رابط بوابة الفريق.',
    copyFailed: 'تعذر نسخ الرابط.',
    savedSchedule: 'تم حفظ الجدول الشهري الكامل.',
    leaveApprovedSynced: 'تم قبول الطلب ومزامنته مع الجدول الشهري.',
    leaveRejected: 'تم رفض الطلب.',
    leaveSaved: 'تم حفظ الطلب بنجاح.',
    memberAdded: 'تمت إضافة الموظف بنجاح.',
    memberUpdated: 'تم تحديث بيانات الموظف.',
    memberDeleted: 'تم حذف الموظف.',
    attendanceSaved: 'تم حفظ سجل الحضور.',
    exportTitle: 'تحميل الجدول (PDF)',
    exportRange: 'نطاق الفترة',
    exportRoles: 'الفئات / الأدوار',
    exportAllRoles: 'الكل',
    exportFullMonth: 'الشهر الكامل',
    exportNextWeek: 'الأسبوع المقبل (الإثنين → الأحد)',
    exportCustom: 'مخصص (من تاريخ إلى تاريخ)',
    exportFrom: 'من تاريخ',
    exportTo: 'إلى تاريخ',
    exportFormat: 'صيغة الملف',
    exportAction: 'تحميل PDF',
    exportSuccess: 'تم تجهيز التقرير بنجاح.',
    popupBlocked: 'يرجى السماح بالنوافذ المنبثقة لطباعة/تصدير PDF.',
    printedAt: 'وقت الطبع',
    reportScheduleTitle: 'Schedule',
    reportAttendanceTitle: 'تقرير الحضور الشهري',
    uploadModalTitle: 'تقرير استيراد الجدول من Excel',
    uploadAppliedLabel: 'خلايا تم تحميلها',
    uploadLockedLabel: 'أيام مقفولة تم تجاوزها',
    uploadLockedListTitle: 'الموظفون والأيام المقفولة (إجازات/عطل معتمدة)',
    uploadNoLocked: 'لا توجد أيام مقفولة تم تجاوزها.',
    uploadReviewHint:
      'راجع الجدول ثم اضغط "حفظ الجدول الشهري" لتثبيت التغييرات في قاعدة البيانات.',
    close: 'إغلاق',
    excelNoticesTitle: 'إشعارات العطل والإجازات المعتمدة',
    excelNoticeSubtitle:
      'يرجى مراعاة الأيام التالية عند تعديل الجدول لأنها مقفولة بموجب طلبات معتمدة:',
  },
  en: {
    pageTitle: 'Staff Management',
    back: 'Back',
    teamPortalLink: 'Copy Team Portal Link',
    teamPortal: 'Team Portal',
    addTeam: 'Add Team',
    staffTab: 'Staff Management',
    scheduleTab: 'Monthly Schedule',
    attendanceTab: 'Attendance',
    leavesTab: 'Leaves & Holidays',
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
    monthlySchedule: 'Monthly Schedule',
    scheduleHint: '',
    downloadTemplate: 'Download Excel Template',
    uploadSchedule: 'Upload Schedule',
    templateModalTitle: 'Download Excel Template',
    templateCurrentWeek: 'Current Week (Mon → Sun)',
    templateNextWeek: 'Next Week (Mon → Sun)',
    downloadSchedule: 'Download Schedule',
    saveMonthlySchedule: 'Save Monthly Schedule',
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
    leavesTitle: 'Leaves & Holidays',
    leavesHint: '',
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
    noLeaves: 'No leaves or holidays matching this filter.',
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
    dayOffOption: 'Day Off (OFF)',
    vacationOption: 'Vacation (VAC)',
    holidayOption: 'Holiday (HOL)',
    apply: 'Apply',
    copied: 'Team Portal Link copied.',
    copyFailed: 'Could not copy link.',
    savedSchedule: 'Full monthly schedule saved.',
    leaveApprovedSynced: 'Leave approved and synced to Monthly Schedule.',
    leaveRejected: 'Leave request rejected.',
    leaveSaved: 'Leave request saved.',
    memberAdded: 'Team member added successfully.',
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
    uploadAppliedLabel: 'Cells Loaded',
    uploadLockedLabel: 'Locked Days Skipped',
    uploadLockedListTitle: 'Locked Staff & Dates (Approved Leaves / Holidays)',
    uploadNoLocked: 'No locked days were skipped.',
    uploadReviewHint:
      'Review the schedule and click "Save Monthly Schedule" to persist changes.',
    close: 'Close',
    excelNoticesTitle: 'Approved Leaves & Holidays Notices',
    excelNoticeSubtitle:
      'Please note that these dates are locked by approved leave/holiday requests:',
  },
  fr: {
    pageTitle: 'Gestion du personnel',
    back: 'Retour',
    teamPortalLink: 'Copier le lien du portail',
    teamPortal: 'Portail équipe',
    addTeam: 'Ajouter',
    staffTab: 'Personnel',
    scheduleTab: 'Planning mensuel',
    attendanceTab: 'Présence',
    leavesTab: 'Congés & Jours fériés',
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
    monthlySchedule: 'Planning mensuel',
    scheduleHint: '',
    downloadTemplate: 'Télécharger modèle Excel',
    uploadSchedule: 'Importer planning',
    templateModalTitle: 'Télécharger modèle Excel',
    templateCurrentWeek: 'Semaine actuelle (Lun → Dim)',
    templateNextWeek: 'Semaine prochaine (Lun → Dim)',
    downloadSchedule: 'Télécharger planning',
    saveMonthlySchedule: 'Enregistrer le planning',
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
    leavesTitle: 'Congés & Jours fériés',
    leavesHint: '',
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
    noLeaves: 'Aucune demande pour ce filtre.',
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
    dayOffOption: 'Repos (OFF)',
    vacationOption: 'Congé (VAC)',
    holidayOption: 'Férié (HOL)',
    apply: 'Appliquer',
    copied: 'Lien copié.',
    copyFailed: 'Impossible de copier le lien.',
    savedSchedule: 'Planning mensuel enregistré.',
    leaveApprovedSynced: 'Congé approuvé et synchronisé.',
    leaveRejected: 'Demande refusée.',
    leaveSaved: 'Demande enregistrée.',
    memberAdded: 'Membre ajouté.',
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
    popupBlocked: 'Autorisez les pop-ups pour exporter en PDF.',
    printedAt: 'Imprimé le',
    reportScheduleTitle: 'Schedule',
    reportAttendanceTitle: 'Rapport Présence Mensuelle',
    uploadModalTitle: 'Rapport d’import Excel',
    uploadAppliedLabel: 'Cellules chargées',
    uploadLockedLabel: 'Jours verrouillés ignorés',
    uploadLockedListTitle: 'Employés et dates verrouillés',
    uploadNoLocked: 'Aucun jour verrouillé ignoré.',
    uploadReviewHint:
      'Vérifiez le planning puis cliquez sur "Enregistrer le planning".',
    close: 'Fermer',
    excelNoticesTitle: 'Avis congés & jours fériés approuvés',
    excelNoticeSubtitle:
      'Ces dates sont verrouillées par des demandes approuvées :',
  },
  es: {
    pageTitle: 'Gestión de personal',
    back: 'Volver',
    teamPortalLink: 'Copiar enlace del portal',
    teamPortal: 'Portal equipo',
    addTeam: 'Añadir',
    staffTab: 'Personal',
    scheduleTab: 'Horario mensual',
    attendanceTab: 'Asistencia',
    leavesTab: 'Permisos y festivos',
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
    monthlySchedule: 'Horario mensual',
    scheduleHint: '',
    downloadTemplate: 'Descargar plantilla Excel',
    uploadSchedule: 'Subir horario',
    templateModalTitle: 'Descargar plantilla Excel',
    templateCurrentWeek: 'Semana actual (Lun → Dom)',
    templateNextWeek: 'Próxima semana (Lun → Dom)',
    downloadSchedule: 'Descargar horario',
    saveMonthlySchedule: 'Guardar horario',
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
    leavesTitle: 'Permisos y festivos',
    leavesHint: '',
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
    noLeaves: 'No hay solicitudes con este filtro.',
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
    dayOffOption: 'Libre (OFF)',
    vacationOption: 'Vacaciones (VAC)',
    holidayOption: 'Festivo (HOL)',
    apply: 'Aplicar',
    copied: 'Enlace copiado.',
    copyFailed: 'No se pudo copiar.',
    savedSchedule: 'Horario mensual guardado.',
    leaveApprovedSynced: 'Permiso aprobado y sincronizado.',
    leaveRejected: 'Solicitud rechazada.',
    leaveSaved: 'Solicitud guardada.',
    memberAdded: 'Miembro añadido.',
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
    reportScheduleTitle: 'Schedule',
    reportAttendanceTitle: 'Informe de Asistencia Mensual',
    uploadModalTitle: 'Informe de importación Excel',
    uploadAppliedLabel: 'Celdas cargadas',
    uploadLockedLabel: 'Días bloqueados omitidos',
    uploadLockedListTitle: 'Empleados y fechas bloqueados',
    uploadNoLocked: 'No se omitieron días bloqueados.',
    uploadReviewHint:
      'Revisa el horario y pulsa "Guardar horario" para guardar.',
    close: 'Cerrar',
    excelNoticesTitle: 'Avisos de permisos y festivos aprobados',
    excelNoticeSubtitle:
      'Estas fechas están bloqueadas por solicitudes aprobadas:',
  },
  ru: {
    pageTitle: 'Управление персоналом',
    back: 'Назад',
    teamPortalLink: 'Копировать ссылку портала',
    teamPortal: 'Портал команды',
    addTeam: 'Добавить',
    staffTab: 'Персонал',
    scheduleTab: 'График месяца',
    attendanceTab: 'Посещаемость',
    leavesTab: 'Отпуска и праздники',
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
    monthlySchedule: 'График месяца',
    scheduleHint: '',
    downloadTemplate: 'Скачать шаблон Excel',
    uploadSchedule: 'Загрузить график',
    templateModalTitle: 'Скачать шаблон Excel',
    templateCurrentWeek: 'Текущая неделя (Пн → Вс)',
    templateNextWeek: 'След. неделя (Пн → Вс)',
    downloadSchedule: 'Скачать график',
    saveMonthlySchedule: 'Сохранить график',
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
    leavesTitle: 'Отпуска и праздники',
    leavesHint: '',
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
    noLeaves: 'Нет заявок по выбранному фильтру.',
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
    dayOffOption: 'Выходной (OFF)',
    vacationOption: 'Отпуск (VAC)',
    holidayOption: 'Праздник (HOL)',
    apply: 'Применить',
    copied: 'Ссылка скопирована.',
    copyFailed: 'Не удалось скопировать.',
    savedSchedule: 'График сохранён.',
    leaveApprovedSynced: 'Заявка одобрена и синхронизирована.',
    leaveRejected: 'Заявка отклонена.',
    leaveSaved: 'Заявка сохранена.',
    memberAdded: 'Сотрудник добавлен.',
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
    reportScheduleTitle: 'Schedule',
    reportAttendanceTitle: 'Табель посещаемости',
    uploadModalTitle: 'Отчёт импорта Excel',
    uploadAppliedLabel: 'Загружено ячеек',
    uploadLockedLabel: 'Пропущено заблокированных дней',
    uploadLockedListTitle: 'Заблокированные сотрудники и даты',
    uploadNoLocked: 'Заблокированных дней не пропущено.',
    uploadReviewHint:
      'Проверьте график и нажмите «Сохранить график».',
    close: 'Закрыть',
    excelNoticesTitle: 'Уведомления об отпусках и праздниках',
    excelNoticeSubtitle:
      'Эти даты заблокированы утверждёнными заявками:',
  },
};

const WEEK_DAYS: { key: WeekDayKey; short: string }[] = [
  { key: 'monday', short: 'Mon' },
  { key: 'tuesday', short: 'Tue' },
  { key: 'wednesday', short: 'Wed' },
  { key: 'thursday', short: 'Thu' },
  { key: 'friday', short: 'Fri' },
  { key: 'saturday', short: 'Sat' },
  { key: 'sunday', short: 'Sun' },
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
  if (
    lang === 'en' ||
    lang === 'fr' ||
    lang === 'es' ||
    lang === 'ru' ||
    lang === 'ar'
  ) {
    return lang;
  }
  return 'ar';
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

function buildMonthDays(year: number, month: number): MonthDayMeta[] {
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
      shortLabel: dayMeta.short,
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

function enumerateDaysBetween(fromIso: string, toIso: string): MonthDayMeta[] {
  return enumerateIsoDatesInRange(fromIso, toIso).map((item) => {
    const dayOfMonth = Number(item.isoDate.slice(8, 10)) || 1;
    const meta = WEEK_DAYS.find((w) => w.key === item.dayKey) ?? WEEK_DAYS[0];
    return {
      isoDate: item.isoDate,
      dayOfMonth,
      dayKey: meta.key,
      shortLabel: meta.short,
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
  const m = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

function extractExcelCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value instanceof Date) {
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
  const locale =
    lang === 'ar'
      ? 'ar-MA'
      : lang === 'fr'
      ? 'fr-FR'
      : lang === 'es'
      ? 'es-ES'
      : lang === 'ru'
      ? 'ru-RU'
      : 'en-US';
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: timeZone || 'Africa/Casablanca',
      dateStyle: 'full',
      timeStyle: 'medium',
    }).format(new Date());
  } catch {
    return new Date().toISOString();
  }
}

async function fetchLogoBase64ViaProxy(
  logoUrl: string | null
): Promise<{ base64: string; extension: 'png' | 'jpeg' } | null> {
  if (!logoUrl) return null;
  try {
    const proxyUrl = `/api/logo-proxy?url=${encodeURIComponent(logoUrl)}`;
    const res = await fetch(proxyUrl);
    if (!res.ok) return null;
    const blob = await res.blob();
    const ext: 'png' | 'jpeg' = blob.type.includes('png') ? 'png' : 'jpeg';
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    const base64 = dataUrl.split(',')[1];
    return base64 ? { base64, extension: ext } : null;
  } catch {
    return null;
  }
}

async function downloadHorizontalScheduleXlsx(params: {
  filename: string;
  restaurantName: string;
  logoUrl: string | null;
  rangeLabel: string;
  days: MonthDayMeta[];
  staffList: StaffMember[];
  monthlyDrafts: Record<string, Record<string, CellDraft>>;
  approvedLeaveLocksByStaffDate: Map<string, ApprovedLeaveLock>;
  leavesList: LeaveHolidayRow[];
  lang: PreferredLanguage;
  noticesTitle: string;
  noticeSubtitle: string;
}) {
  const {
    filename,
    restaurantName,
    logoUrl,
    rangeLabel,
    days,
    staffList,
    monthlyDrafts,
    approvedLeaveLocksByStaffDate,
    leavesList,
    lang,
    noticesTitle,
    noticeSubtitle,
  } = params;

  const isRtl = lang === 'ar';
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Schedule', {
    views: [{ state: 'frozen', xSplit: 3, ySplit: 7, rightToLeft: isRtl }],
  });

  // Clean square logo frame (B2:C5)
  for (let r = 2; r <= 5; r++) {
    for (let c = 2; c <= 3; c++) {
      const cell = sheet.getCell(r, c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFF8FAFC' },
      };
      cell.border = {
        top: { style: r === 2 ? 'medium' : 'thin', color: { argb: 'FF4F46E5' } },
        bottom: { style: r === 5 ? 'medium' : 'thin', color: { argb: 'FF4F46E5' } },
        left: { style: c === 2 ? 'medium' : 'thin', color: { argb: 'FF4F46E5' } },
        right: { style: c === 3 ? 'medium' : 'thin', color: { argb: 'FF4F46E5' } },
      };
    }
  }

  const logoData = await fetchLogoBase64ViaProxy(logoUrl);
  if (logoData) {
    const imageId = workbook.addImage({
      base64: logoData.base64,
      extension: logoData.extension,
    });
    sheet.addImage(imageId, {
      tl: { col: 1.22, row: 1.2 },
      ext: { width: 78, height: 78 },
    });
  } else {
    sheet.mergeCells('B2:C5');
    const fallbackLogo = sheet.getCell('B2');
    fallbackLogo.value = (restaurantName || 'R').slice(0, 2).toUpperCase();
    fallbackLogo.font = { bold: true, size: 20, color: { argb: 'FF4F46E5' } };
    fallbackLogo.alignment = { horizontal: 'center', vertical: 'middle' };
  }

  // Organized restaurant header card (D2:headerEndCol5)
  const headerEndCol = Math.max(8, 3 + days.length);
  sheet.mergeCells(2, 4, 3, headerEndCol);
  const nameCell = sheet.getCell(2, 4);
  nameCell.value = restaurantName;
  nameCell.font = { bold: true, size: 17, color: { argb: 'FF0F172A' } };
  nameCell.alignment = {
    vertical: 'middle',
    horizontal: isRtl ? 'right' : 'left',
    indent: 1,
  };

  sheet.mergeCells(4, 4, 5, headerEndCol);
  const subCell = sheet.getCell(4, 4);
  subCell.value = `${isRtl ? 'الجدول الزمني' : 'Schedule'}  •  ${rangeLabel}  •  ${
    isRtl ? 'العطل والإجازات المعتمدة مدمجة' : 'Approved Leaves & Holidays Synced'
  }`;
  subCell.font = { size: 11, bold: true, color: { argb: 'FF312E81' } };
  subCell.alignment = {
    vertical: 'middle',
    horizontal: isRtl ? 'right' : 'left',
    indent: 1,
    wrapText: true,
  };

  for (let r = 2; r <= 5; r++) {
    for (let c = 4; c <= headerEndCol; c++) {
      const cell = sheet.getCell(r, c);
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FFEEF2FF' },
      };
      cell.border = {
        top: { style: r === 2 ? 'medium' : 'thin', color: { argb: 'FFC7D2FE' } },
        bottom: { style: r === 5 ? 'medium' : 'thin', color: { argb: 'FFC7D2FE' } },
        left: { style: 'thin', color: { argb: 'FFC7D2FE' } },
        right: { style: c === headerEndCol ? 'medium' : 'thin', color: { argb: 'FFC7D2FE' } },
      };
    }
  }

  for (let r = 1; r <= 5; r++) {
    sheet.getRow(r).height = r === 1 ? 14 : 24;
  }

  const headerRowIdx = 7;
  const headers = [
    isRtl ? 'الاسم' : 'Name',
    isRtl ? 'الدور' : 'Role',
    'Staff ID',
    ...days.map((d) => `${d.shortLabel} ${d.dayOfMonth} (${d.isoDate})`),
  ];

  const headerRow = sheet.getRow(headerRowIdx);
  headers.forEach((h, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = h;
    cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 10 };
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E1B4B' },
    };
    cell.alignment = {
      horizontal: 'center',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF312E81' } },
      bottom: { style: 'medium', color: { argb: 'FF312E81' } },
      left: { style: 'thin', color: { argb: 'FF4338CA' } },
      right: { style: 'thin', color: { argb: 'FF4338CA' } },
    };
  });
  headerRow.height = 30;

  staffList.forEach((member, rIdx) => {
    const row = sheet.getRow(headerRowIdx + 1 + rIdx);
    const zebraBg = rIdx % 2 === 0 ? 'FFFFFFFF' : 'FFF8FAFC';

    row.getCell(1).value = member.full_name;
    row.getCell(2).value = member.role.toUpperCase();
    row.getCell(3).value = member.id;

    [1, 2, 3].forEach((cIdx) => {
      const c = row.getCell(cIdx);
      c.font = {
        bold: cIdx === 1,
        size: cIdx === 3 ? 9 : 10,
        color: { argb: cIdx === 3 ? 'FF475569' : 'FF0F172A' },
      };
      c.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: zebraBg },
      };
      c.alignment = {
        horizontal: cIdx === 1 ? (isRtl ? 'right' : 'left') : 'center',
        vertical: 'middle',
      };
      c.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });

    days.forEach((day, dIdx) => {
      const colIdx = 4 + dIdx;
      const cell = row.getCell(colIdx);
      const locked = approvedLeaveLocksByStaffDate.get(
        `${member.id}__${day.isoDate}`
      );
      const draft = monthlyDrafts[member.id]?.[day.isoDate];

      let val = '09:00-17:00';
      let isLocked = false;
      let isOff = false;

      if (locked) {
        val = getDayOffLabel(locked.noteType);
        isLocked = true;
        isOff = true;
      } else if (draft?.is_day_off_or_leave) {
        val = getDayOffLabel(draft.day_note_type || 'day_off');
        isOff = true;
      } else if (draft) {
        val = `${draft.start_time || '09:00'}-${draft.end_time || '17:00'}`;
      }

      cell.value = val;
      cell.alignment = { horizontal: 'center', vertical: 'middle' };
      cell.font = {
        bold: isOff || isLocked,
        size: 10,
        color: { argb: isOff || isLocked ? 'FFFFFFFF' : 'FF0F172A' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: {
          argb: isLocked ? 'FF9F1239' : isOff ? 'FFE11D48' : zebraBg,
        },
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      };
    });

    row.height = 25;
  });

  // Below-schedule notices section for approved leaves & holidays overlapping the range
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

  const noticesStartRow = headerRowIdx + staffList.length + 3;
  const noticeMergeEndCol = Math.min(8, Math.max(5, 3 + days.length));
  sheet.mergeCells(noticesStartRow, 1, noticesStartRow, noticeMergeEndCol);
  const noticeHeading = sheet.getCell(noticesStartRow, 1);
  noticeHeading.value = noticesTitle;
  noticeHeading.font = { bold: true, size: 12, color: { argb: 'FF9F1239' } };
  noticeHeading.alignment = {
    horizontal: isRtl ? 'right' : 'left',
    vertical: 'middle',
  };

  sheet.mergeCells(
    noticesStartRow + 1,
    1,
    noticesStartRow + 1,
    noticeMergeEndCol
  );
  const noticeSub = sheet.getCell(noticesStartRow + 1, 1);
  noticeSub.value = noticeSubtitle;
  noticeSub.font = { size: 10, color: { argb: 'FF475569' } };
  noticeSub.alignment = {
    horizontal: isRtl ? 'right' : 'left',
    vertical: 'middle',
  };

  const noticeHeadersRow = sheet.getRow(noticesStartRow + 2);
  const noticeHeaders = isRtl
    ? ['الموظف', 'النوع', 'من تاريخ', 'إلى تاريخ', 'السبب / الإشعار']
    : ['Staff', 'Type', 'From', 'To', 'Reason / Notice'];

  noticeHeaders.forEach((h, i) => {
    const c = noticeHeadersRow.getCell(i + 1);
    c.value = h;
    c.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    c.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF881337' },
    };
    c.alignment = { horizontal: 'center', vertical: 'middle' };
  });
  noticeHeadersRow.height = 24;

  if (relevantLeaves.length === 0) {
    const emptyRow = sheet.getRow(noticesStartRow + 3);
    emptyRow.getCell(1).value = isRtl
      ? 'لا توجد إجازات أو عطل معتمدة ضمن هذا النطاق.'
      : 'No approved leaves or holidays in this range.';
    emptyRow.getCell(1).font = {
      italic: true,
      size: 10,
      color: { argb: 'FF64748B' },
    };
  } else {
    relevantLeaves.forEach((lv, idx) => {
      const r = sheet.getRow(noticesStartRow + 3 + idx);
      const member = staffMap.get(lv.staff_id);
      const typeLabel =
        lv.leave_type === 'holiday'
          ? isRtl
            ? 'عطلة (HOL)'
            : 'Holiday (HOL)'
          : isRtl
          ? 'إجازة (VAC)'
          : 'Vacation (VAC)';
      const noticeText = lv.reason?.trim()
        ? isRtl
          ? `الموظف لديه ${
              lv.leave_type === 'holiday' ? 'يوم عطلة' : 'يوم إجازة'
            } — السبب: ${lv.reason.trim()}`
          : `Staff has ${lv.leave_type} — Reason: ${lv.reason.trim()}`
        : isRtl
        ? `الموظف لديه ${
            lv.leave_type === 'holiday' ? 'يوم عطلة' : 'يوم إجازة'
          }`
        : `Staff has ${lv.leave_type}`;

      const vals = [
        member?.full_name || lv.staff_id,
        typeLabel,
        lv.date_from,
        lv.date_to,
        noticeText,
      ];
      vals.forEach((val, i) => {
        const c = r.getCell(i + 1);
        c.value = val;
        c.font = { size: 10, bold: i === 0, color: { argb: 'FF0F172A' } };
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'FFFFF1F2' },
        };
        c.alignment = {
          horizontal: i === 0 || i === 4 ? (isRtl ? 'right' : 'left') : 'center',
          vertical: 'middle',
          wrapText: true,
        };
        c.border = {
          top: { style: 'thin', color: { argb: 'FFFECDD3' } },
          bottom: { style: 'thin', color: { argb: 'FFFECDD3' } },
          left: { style: 'thin', color: { argb: 'FFFECDD3' } },
          right: { style: 'thin', color: { argb: 'FFFECDD3' } },
        };
      });
      r.height = 24;
    });
  }

  sheet.getColumn(1).width = 25;
  sheet.getColumn(2).width = 14;
  sheet.getColumn(3).width = 38;
  for (let c = 4; c <= 3 + days.length; c++) {
    sheet.getColumn(c).width = 19;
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
    .ok { background: #dcfce7; color: #166534; font-weight: 700; }
    .late { background: #fef3c7; color: #92400e; font-weight: 700; }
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
    };
    if (parsed && typeof parsed === 'object') {
      const br =
        typeof parsed.break_minutes === 'number' &&
        Number.isFinite(parsed.break_minutes)
          ? Math.max(0, Math.round(parsed.break_minutes))
          : 0;
      const txt = typeof parsed.note === 'string' ? parsed.note : '';
      return { breakMinutes: br, textNote: txt };
    }
  } catch {
    // plain text fallback
  }
  return { breakMinutes: 0, textNote: notes };
}

function serializeAttendanceNotes(breakMinutes: number, textNote: string): string {
  const cleanBreak = Math.max(0, Math.round(breakMinutes || 0));
  const cleanNote = textNote.trim();
  if (cleanBreak === 0 && !cleanNote) return '';
  return JSON.stringify({ break_minutes: cleanBreak, note: cleanNote });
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

function getDayOffLabel(noteType: DayNoteType): string {
  if (noteType === 'vacation') return 'VAC';
  if (noteType === 'holiday') return 'HOL';
  return 'OFF';
}

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] focus:outline-none focus:border-indigo-500/60 transition';

export default function StaffManagementPage() {
  const params = useParams<{ ID?: string; id?: string }>();
  const pathname = usePathname();
  const uploadInputRef = useRef<HTMLInputElement | null>(null);
  const loadRequestRef = useRef<number>(0);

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

  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [origin, setOrigin] = useState<string>('');
  const [restaurantMeta, setRestaurantMeta] = useState<RestaurantMeta>({
    name: '',
    logo_url: null,
    timezone: 'Africa/Casablanca',
    preferred_language: 'ar',
  });
  const [activeSection, setActiveSection] = useState<
    'staff' | 'schedule' | 'attendance' | 'leaves'
  >('staff');

  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffSearch, setStaffSearch] = useState<string>('');
  const [schedules, setSchedules] = useState<MonthlyScheduleRow[]>([]);
  const [attendanceRows, setAttendanceRows] = useState<AttendanceRecord[]>([]);
  const [leavesList, setLeavesList] = useState<LeaveHolidayRow[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const [visiblePasswords, setVisiblePasswords] = useState<
    Record<string, boolean>
  >({});

  const [monthlyDrafts, setMonthlyDrafts] = useState<
    Record<string, Record<string, CellDraft>>
  >({});
  const [editingCell, setEditingCell] = useState<{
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

  const [templateModalOpen, setTemplateModalOpen] = useState<boolean>(false);
  const [templateMode, setTemplateMode] = useState<TemplateRangeMode>('month');
  const [downloadingTemplate, setDownloadingTemplate] = useState<boolean>(false);

  const [uploadModalState, setUploadModalState] =
    useState<UploadSummaryModalState | null>(null);

  const [downloadModalOpen, setDownloadModalOpen] = useState<boolean>(false);
  const [exportRangeMode, setExportRangeMode] =
    useState<ExportRangeMode>('month');
  const [exportFrom, setExportFrom] = useState<string>('');
  const [exportTo, setExportTo] = useState<string>('');
  const [exportRoles, setExportRoles] = useState<StaffRole[]>([
    'chef',
    'waiter',
    'cashier',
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

  const [leaveStatusFilter, setLeaveStatusFilter] = useState<
    'all' | ApprovalStatus
  >('all');
  const [leaveStaffId, setLeaveStaffId] = useState<string>('');
  const [leaveType, setLeaveType] = useState<LeaveType>('vacation');
  const [leaveInitialStatus, setLeaveInitialStatus] =
    useState<ApprovalStatus>('approved');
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
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const lang = restaurantMeta.preferred_language;
  const dir: 'ltr' | 'rtl' = lang === 'ar' ? 'rtl' : 'ltr';
  const t = UI_COPY[lang];

  const handleSubscriptionState = useCallback((state: SubscriptionState) => {
    setRestaurantMeta((prev) => ({
      name: prev.name || state.restaurantName || '',
      logo_url: prev.logo_url,
      timezone: prev.timezone,
      preferred_language:
        state.language === 'ar' || state.language === 'en'
          ? state.language
          : prev.preferred_language,
    }));
  }, []);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  }, []);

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
  }, [theme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setTemplateModalOpen(false);
      setUploadModalState(null);
      setDownloadModalOpen(false);
      setEditingMember(null);
      setEditingAttendance(null);
      setEditingCell(null);
      setAddTeamModalOpen(false);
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

  useEffect(() => {
    const nextWeek = getNextWeekMondayToSundayRange(zonedNow.isoDate);
    setExportFrom((prev) => prev || nextWeek.from);
    setExportTo((prev) => prev || nextWeek.to);
  }, [zonedNow.isoDate]);

  const monthDays = useMemo(
    () => buildMonthDays(zonedNow.year, zonedNow.month),
    [zonedNow.year, zonedNow.month]
  );

  const monthStartIso =
    monthDays[0]?.isoDate ??
    `${zonedNow.year}-${String(zonedNow.month).padStart(2, '0')}-01`;
  const monthEndIso = monthDays[monthDays.length - 1]?.isoDate ?? monthStartIso;

  const monthTitle = useMemo(() => {
    try {
      const locale =
        lang === 'ar'
          ? 'ar-MA'
          : lang === 'fr'
          ? 'fr-FR'
          : lang === 'es'
          ? 'es-ES'
          : lang === 'ru'
          ? 'ru-RU'
          : 'en-US';
      return new Intl.DateTimeFormat(locale, {
        timeZone: 'UTC',
        month: 'long',
        year: 'numeric',
      }).format(new Date(Date.UTC(zonedNow.year, zonedNow.month - 1, 1)));
    } catch {
      return `${zonedNow.year}-${String(zonedNow.month).padStart(2, '0')}`;
    }
  }, [zonedNow.year, zonedNow.month, lang]);

  const loadAllData = useCallback(async () => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase environment variables are missing.');
      return;
    }

    const reqId = ++loadRequestRef.current;
    setLoading(true);
    try {
      const [restRes, staffRes, schedRes, attRes, leavesRes] =
        await Promise.all([
          supabase
            .from('restaurants')
            .select('name, logo_url, timezone, preferred_language')
            .eq('id', restaurantId)
            .maybeSingle(),
          supabase
            .from('restaurant_staff')
            .select('*')
            .eq('restaurant_id', restaurantId)
            .order('full_name', { ascending: true }),
          supabase
            .from('staff_monthly_schedules')
            .select('*')
            .eq('restaurant_id', restaurantId)
            .gte('work_date', monthStartIso)
            .lte('work_date', monthEndIso),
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

      if (restRes.data) {
        setRestaurantMeta({
          name: String(restRes.data.name || ''),
          logo_url: restRes.data.logo_url
            ? String(restRes.data.logo_url)
            : null,
          timezone: String(restRes.data.timezone || 'Africa/Casablanca'),
          preferred_language: normalizeLanguage(
            restRes.data.preferred_language
          ),
        });
      }

      if (staffRes.error) throw staffRes.error;
      if (schedRes.error) throw schedRes.error;
      if (attRes.error) throw attRes.error;
      if (leavesRes.error) throw leavesRes.error;

      const members = (staffRes.data ?? []) as StaffMember[];
      setStaffList(members);
      setSchedules((schedRes.data ?? []) as MonthlyScheduleRow[]);
      setAttendanceRows((attRes.data ?? []) as AttendanceRecord[]);
      setLeavesList((leavesRes.data ?? []) as LeaveHolidayRow[]);
      setLeaveStaffId((prev) =>
        members.some((m) => m.id === prev) ? prev : members[0]?.id || ''
      );
    } catch (err) {
      if (reqId !== loadRequestRef.current) return;
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to load staff data.'
      );
    } finally {
      if (reqId === loadRequestRef.current) {
        setLoading(false);
      }
    }
  }, [restaurantId, monthStartIso, monthEndIso, notify]);

  useEffect(() => {
    loadAllData();
  }, [loadAllData]);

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
    const byStaffDate = new Map<string, MonthlyScheduleRow>();
    for (const row of schedules) {
      byStaffDate.set(`${row.staff_id}__${row.work_date}`, row);
    }

    const next: Record<string, Record<string, CellDraft>> = {};
    for (const member of staffList) {
      const memberMap: Record<string, CellDraft> = {};
      for (const day of monthDays) {
        const lockedLeave = approvedLeaveLocksByStaffDate.get(
          `${member.id}__${day.isoDate}`
        );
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
            start_time: src.start_time
              ? formatTimeShort(src.start_time)
              : '09:00',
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
          const isSunday = day.dayKey === 'sunday';
          memberMap[day.isoDate] = {
            start_time: isSunday ? '10:00' : '09:00',
            end_time: isSunday ? '18:00' : '17:00',
            is_day_off_or_leave: isSunday,
            day_note_type: isSunday ? 'day_off' : 'none',
            owner_note: '',
          };
        }
      }
      next[member.id] = memberMap;
    }
    setMonthlyDrafts(next);
  }, [staffList, schedules, monthDays, approvedLeaveLocksByStaffDate]);

  const scheduleByStaffDate = useMemo(() => {
    const map = new Map<string, MonthlyScheduleRow>();
    for (const row of schedules) {
      map.set(`${row.staff_id}__${row.work_date}`, row);
    }
    return map;
  }, [schedules]);

  const handleCopyStaffId = async (staffId: string) => {
    try {
      await navigator.clipboard.writeText(staffId);
      notify('success', t.idCopied);
    } catch {
      notify('error', t.copyFailed);
    }
  };

  const handleDownloadScheduleTemplate = async () => {
    let days: MonthDayMeta[] = monthDays;
    let rangeLabel = `${monthStartIso} - ${monthEndIso}`;
    let suffix = `${zonedNow.year}-${String(zonedNow.month).padStart(2, '0')}`;

    if (templateMode === 'current_week') {
      const r = getCurrentWeekMondayToSundayRange(zonedNow.isoDate);
      days = enumerateDaysBetween(r.from, r.to);
      rangeLabel = `${r.from} - ${r.to}`;
      suffix = `week_${r.from}_to_${r.to}`;
    } else if (templateMode === 'next_week') {
      const r = getNextWeekMondayToSundayRange(zonedNow.isoDate);
      days = enumerateDaysBetween(r.from, r.to);
      rangeLabel = `${r.from} - ${r.to}`;
      suffix = `next_week_${r.from}_to_${r.to}`;
    }

    setDownloadingTemplate(true);
    try {
      await downloadHorizontalScheduleXlsx({
        filename: `schedule_template_${suffix}.xlsx`,
        restaurantName: restaurantMeta.name || restaurantId || 'Restaurant',
        logoUrl: restaurantMeta.logo_url,
        rangeLabel,
        days,
        staffList,
        monthlyDrafts,
        approvedLeaveLocksByStaffDate,
        leavesList,
        lang,
        noticesTitle: t.excelNoticesTitle,
        noticeSubtitle: t.excelNoticeSubtitle,
      });
      setTemplateModalOpen(false);
      notify('success', t.exportSuccess);
    } catch {
      notify('error', 'تعذر توليد ملف Excel (.xlsx).');
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleUploadScheduleFile = async (
    e: ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    try {
      const buffer = await file.arrayBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      const sheet =
        workbook.getWorksheet('Schedule') || workbook.worksheets[0];
      if (!sheet) {
        notify('error', 'الملف لا يحتوي على ورقة عمل صالحة.');
        return;
      }

      let headerRowNum = -1;
      const dateColMap = new Map<number, string>();

      sheet.eachRow((row, rowNumber) => {
        if (headerRowNum !== -1) return;
        const col3 = extractExcelCellText(row.getCell(3).value)
          .trim()
          .toLowerCase();
        if (col3.includes('staff id') || col3 === 'staff_id') {
          headerRowNum = rowNumber;
          row.eachCell((cell, colNumber) => {
            if (colNumber < 4) return;
            const txt = extractExcelCellText(cell.value);
            const fullIso = txt.match(/\((\d{4}-\d{2}-\d{2})\)/)?.[1];
            if (fullIso) {
              dateColMap.set(colNumber, fullIso);
              return;
            }
            const mmdd = txt.match(/\((\d{2}-\d{2})\)/)?.[1];
            if (mmdd) {
              const mm = Number(mmdd.slice(0, 2));
              let year = zonedNow.year;
              if (zonedNow.month === 12 && mm === 1) year += 1;
              if (zonedNow.month === 1 && mm === 12) year -= 1;
              dateColMap.set(colNumber, `${year}-${mmdd}`);
            }
          });
        }
      });

      if (headerRowNum === -1 || dateColMap.size === 0) {
        notify(
          'error',
          'تعذر التعرف على رؤوس الأعمدة أو التواريخ في ملف Excel.'
        );
        return;
      }

      const byId = new Map(staffList.map((m) => [m.id.toLowerCase(), m]));
      const byName = new Map(
        staffList.map((m) => [m.full_name.trim().toLowerCase(), m])
      );

      let appliedCount = 0;
      const matchedMembers = new Set<string>();
      const lockedDetails: LockedSkipDetail[] = [];
      const seenLockedKeys = new Set<string>();

      setMonthlyDrafts((prev) => {
        const next: Record<string, Record<string, CellDraft>> = { ...prev };

        for (let r = headerRowNum + 1; r <= sheet.rowCount; r++) {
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
          if (!member) continue;

          matchedMembers.add(member.id);
          next[member.id] = { ...(next[member.id] || {}) };

          dateColMap.forEach((isoDate, colIdx) => {
            const rawVal = extractExcelCellText(row.getCell(colIdx).value).trim();
            if (!rawVal) return;

            const lockedLeave = approvedLeaveLocksByStaffDate.get(
              `${member.id}__${isoDate}`
            );
            if (lockedLeave) {
              const lockKey = `${member.id}__${isoDate}`;
              if (!seenLockedKeys.has(lockKey)) {
                seenLockedKeys.add(lockKey);
                lockedDetails.push({
                  staffId: member.id,
                  staffName: member.full_name,
                  isoDate,
                  noteType: lockedLeave.noteType,
                  reason: lockedLeave.reason,
                  attemptedValue: rawVal,
                });
              }
              return;
            }

            const upper = rawVal.toUpperCase();
            const existing = next[member.id][isoDate] ?? {
              start_time: '09:00',
              end_time: '17:00',
              is_day_off_or_leave: false,
              day_note_type: 'none' as DayNoteType,
              owner_note: '',
            };

            if (upper === 'OFF' || upper === 'VAC' || upper === 'HOL') {
              next[member.id][isoDate] = {
                ...existing,
                is_day_off_or_leave: true,
                day_note_type:
                  upper === 'VAC'
                    ? 'vacation'
                    : upper === 'HOL'
                    ? 'holiday'
                    : 'day_off',
              };
              appliedCount++;
              return;
            }

            const m = rawVal.match(
              /^(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})$/
            );
            if (m) {
              const start = normalizeHhMm(m[1]);
              const end = normalizeHhMm(m[2]);
              if (start && end && end > start) {
                next[member.id][isoDate] = {
                  ...existing,
                  start_time: start,
                  end_time: end,
                  is_day_off_or_leave: false,
                  day_note_type: 'none',
                };
                appliedCount++;
              }
            }
          });
        }

        return next;
      });

      setUploadModalState({
        appliedCount,
        matchedMembersCount: matchedMembers.size,
        lockedDetails,
      });
    } catch {
      notify('error', 'تعذر قراءة ملف Excel (.xlsx).');
    }
  };

  const handleExportSchedulePdf = async () => {
    const selectedRolesSet = new Set<StaffRole>(
      exportRoles.length > 0 ? exportRoles : ROLE_ORDER
    );

    let rangeDays: MonthDayMeta[] = monthDays;
    let rangeLabel = `${monthStartIso} - ${monthEndIso}`;

    if (exportRangeMode === 'next_week') {
      const nextWeek = getNextWeekMondayToSundayRange(zonedNow.isoDate);
      rangeDays = enumerateDaysBetween(nextWeek.from, nextWeek.to);
      rangeLabel = `${nextWeek.from} - ${nextWeek.to}`;
    } else if (exportRangeMode === 'custom') {
      if (!exportFrom || !exportTo || exportTo < exportFrom) {
        notify('error', 'Invalid custom date range.');
        return;
      }
      rangeDays = enumerateDaysBetween(exportFrom, exportTo);
      rangeLabel = `${exportFrom} - ${exportTo}`;
    }

    let rangeSchedulesMap = scheduleByStaffDate;
    const supabase = getSupabaseClient();
    if (
      supabase &&
      restaurantId &&
      rangeDays.length > 0 &&
      (rangeDays[0].isoDate < monthStartIso ||
        rangeDays[rangeDays.length - 1].isoDate > monthEndIso)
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

    const restaurantTitle = restaurantMeta.name || restaurantId || 'Restaurant';

    const resolveCell = (member: StaffMember, day: MonthDayMeta) => {
      const locked = approvedLeaveLocksByStaffDate.get(
        `${member.id}__${day.isoDate}`
      );
      if (locked) {
        return { text: getDayOffLabel(locked.noteType), isOff: true };
      }
      const draft = monthlyDrafts[member.id]?.[day.isoDate];
      if (draft) {
        if (draft.is_day_off_or_leave) {
          return {
            text: getDayOffLabel(draft.day_note_type || 'day_off'),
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
        return { text: getDayOffLabel(row.day_note_type), isOff: true };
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
          `<th>${escapeHtml(d.shortLabel)} ${d.dayOfMonth}<br/><span style="font-weight:400;font-size:8px">${d.isoDate.slice(
            5
          )}</span></th>`
      )
      .join('');

    const groupedSections: string[] = [];
    const totalCols = 2 + rangeDays.length;

    for (const roleKey of ROLE_ORDER) {
      if (!selectedRolesSet.has(roleKey)) continue;
      const roleMembers = staffList.filter((m) => m.role === roleKey);
      if (roleMembers.length === 0) continue;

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
          )}</td><td>${escapeHtml(
            member.role.toUpperCase()
          )}</td>${cells}</tr>`;
        })
        .join('');

      groupedSections.push(
        `<table><thead><tr><th>${escapeHtml(t.name)}</th><th>${escapeHtml(
          t.role
        )}</th>${thDays}</tr></thead><tbody><tr class="role-row"><td colspan="${totalCols}">${escapeHtml(
          roleKey.toUpperCase()
        )} (${roleMembers.length})</td></tr>${bodyRows}</tbody></table>`
      );
    }

    const rolesSuffix =
      exportRoles.length === ROLE_ORDER.length
        ? ''
        : ` • ${exportRoles.map((r) => r.toUpperCase()).join(', ')}`;

    const opened = openPrintablePdfReport({
      dir,
      orientation: 'landscape',
      restaurantName: restaurantTitle,
      logoUrl: restaurantMeta.logo_url,
      reportTitle: `Schedule (${rangeLabel}${rolesSuffix})`,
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
    notify('success', t.exportSuccess);
  };

  const openCellEditor = (staffId: string, day: MonthDayMeta) => {
    if (approvedLeaveLocksByStaffDate.has(`${staffId}__${day.isoDate}`)) {
      return;
    }
    const current = monthlyDrafts[staffId]?.[day.isoDate] ?? {
      start_time: '09:00',
      end_time: '17:00',
      is_day_off_or_leave: false,
      day_note_type: 'none' as DayNoteType,
      owner_note: '',
    };
    setEditingCell({
      staffId,
      isoDate: day.isoDate,
      dayKey: day.dayKey,
    });
    setEditDraft({ ...current });
  };

  const handleApplyCellEdit = () => {
    if (!editingCell) return;
    if (!editDraft.is_day_off_or_leave) {
      if (!editDraft.start_time || !editDraft.end_time) {
        notify('error', 'Start and end time are required.');
        return;
      }
      if (editDraft.end_time <= editDraft.start_time) {
        notify('error', 'End time must be later than start time.');
        return;
      }
    }

    setMonthlyDrafts((prev) => ({
      ...prev,
      [editingCell.staffId]: {
        ...(prev[editingCell.staffId] || {}),
        [editingCell.isoDate]: {
          ...editDraft,
          day_note_type: editDraft.is_day_off_or_leave
            ? editDraft.day_note_type === 'none'
              ? 'day_off'
              : editDraft.day_note_type
            : 'none',
        },
      },
    }));
    setEditingCell(null);
  };

  const handleSaveMonthlySchedule = async () => {
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    setSavingSchedule(true);
    try {
      const payload: Omit<MonthlyScheduleRow, 'id'>[] = [];

      for (const member of staffList) {
        const memberDrafts = monthlyDrafts[member.id] || {};
        for (const day of monthDays) {
          const cell = memberDrafts[day.isoDate];
          if (!cell) continue;

          if (!cell.is_day_off_or_leave && cell.end_time <= cell.start_time) {
            notify(
              'error',
              `${member.full_name} (${day.isoDate}): End time must be later than start time.`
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

      notify('success', `${t.savedSchedule} (${monthTitle})`);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message ||
          'Failed to save monthly schedule.'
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
      const dates = enumerateIsoDatesInRange(leave.date_from, leave.date_to);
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
    [t.holiday, t.vacation]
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
        (err as { message?: string })?.message ||
          'Failed to update leave status.'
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
      notify('error', 'End date must be on or after start date.');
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
        (err as { message?: string })?.message || 'Failed to save leave.'
      );
    } finally {
      setSavingLeave(false);
    }
  };

  const handleCreateMember = async (e: FormEvent) => {
    e.preventDefault();
    if (!restaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    if (!fullName.trim() || !username.trim() || !passwordPlain.trim()) {
      notify('error', 'Please fill full name, username, and password.');
      return;
    }

    setSavingMember(true);
    try {
      const { error } = await supabase.from('restaurant_staff').insert({
        restaurant_id: restaurantId,
        full_name: fullName.trim(),
        role,
        phone: phone.trim() || null,
        username: username.trim(),
        password_plain: passwordPlain.trim(),
        is_active: true,
        preferred_language: lang,
      });
      if (error) throw error;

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
        (err as { message?: string })?.message || 'Failed to add team member.'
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
      notify('error', 'Please fill full name, username, and password.');
      return;
    }

    setUpdatingMember(true);
    try {
      const { error } = await supabase
        .from('restaurant_staff')
        .update({
          full_name: editingMember.full_name.trim(),
          role: editingMember.role,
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
        (err as { message?: string })?.message ||
          'Failed to update team member.'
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
      notify('success', t.memberDeleted);
      await loadAllData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to delete member.'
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
      const schedCell = monthlyDrafts[staffId]?.[day.isoDate];
      const scheduledStartMin = schedCell?.is_day_off_or_leave
        ? null
        : parseTimeToMinutes(schedCell?.start_time || null);
      const scheduledEndMin = schedCell?.is_day_off_or_leave
        ? null
        : parseTimeToMinutes(schedCell?.end_time || null);

      const meta = parseAttendanceNotes(rec?.notes || null);
      const status: AttendanceStatus =
        rec?.status || (schedCell?.is_day_off_or_leave ? 'off' : 'absent');

      const checkInMin = parseTimeToMinutes(rec?.check_in || null);
      const checkOutMin = parseTimeToMinutes(rec?.check_out || null);

      let arrivalLabel = '—';
      let isLate = false;
      if (status === 'off') {
        arrivalLabel = 'OFF';
      } else if (status === 'absent') {
        arrivalLabel = 'Absent';
      } else if (checkInMin !== null && scheduledStartMin !== null) {
        const diffIn = checkInMin - scheduledStartMin;
        if (diffIn > 2 || status === 'late') {
          isLate = true;
          arrivalLabel = `Late +${Math.max(1, diffIn)}m`;
        } else {
          arrivalLabel = 'On Time';
        }
      } else if (status === 'late') {
        isLate = true;
        arrivalLabel = 'Late';
      } else if (status === 'present') {
        arrivalLabel = 'On Time';
      }

      let exitLabel = '—';
      let isEarlyExit = false;
      if (status === 'off' || status === 'absent') {
        exitLabel = '—';
      } else if (checkOutMin !== null && scheduledEndMin !== null) {
        const diffOut = scheduledEndMin - checkOutMin;
        if (diffOut > 2) {
          isEarlyExit = true;
          exitLabel = `Early -${diffOut}m`;
        } else if (diffOut < -2) {
          exitLabel = `OT +${Math.abs(diffOut)}m`;
        } else {
          exitLabel = 'On Time';
        }
      } else if (checkOutMin !== null) {
        exitLabel = rec?.check_out || 'Out';
      } else if (status === 'present' || status === 'late') {
        exitLabel = 'Working';
      }

      let workedMinutes = 0;
      if (
        (status === 'present' || status === 'late') &&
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
    [monthlyDrafts]
  );

  const openAttendanceEditor = (staffId: string, day: MonthDayMeta) => {
    const existing = attendanceByStaffDate.get(`${staffId}__${day.isoDate}`);
    const schedCell = monthlyDrafts[staffId]?.[day.isoDate];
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
        editingAttendance.status === 'late';
      const serializedNotes = serializeAttendanceNotes(
        editingAttendance.breakMinutes,
        editingAttendance.note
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
          'Failed to save attendance.'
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
        if (stats.status === 'present' || stats.status === 'late') {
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
          { value: member.role.toUpperCase() },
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
              value: `${s.status.toUpperCase()} (${s.checkIn}-${s.checkOut})`,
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
        'Attendance',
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
            const meta = parseAttendanceNotes(rec?.notes || null);
            const cls =
              s.status === 'off' || s.status === 'absent'
                ? 'off'
                : s.isLate
                ? 'late'
                : 'ok';

            return `<tr>
              <td>${escapeHtml(`${d.shortLabel} ${d.dayOfMonth}`)}</td>
              <td>${escapeHtml(d.isoDate)}</td>
              <td class="${cls}">${escapeHtml(s.status.toUpperCase())}</td>
              <td>${escapeHtml(s.checkIn)}</td>
              <td>${escapeHtml(s.checkOut)}</td>
              <td>${escapeHtml(
                s.breakMinutes > 0 ? `${s.breakMinutes}m` : '—'
              )}</td>
              <td>${escapeHtml(s.workedLabel)}</td>
              <td>${escapeHtml(
                [
                  s.arrivalLabel,
                  s.isEarlyExit ? s.exitLabel : '',
                  meta.textNote || '',
                ]
                  .filter(Boolean)
                  .join(' • ')
              )}</td>
            </tr>`;
          })
          .join('');

        return `<section class="staff-block">
          <div class="staff-block-header">
            <span>${escapeHtml(member.full_name)} (${escapeHtml(
          member.role.toUpperCase()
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
                <th>Day</th>
                <th>Date</th>
                <th>${escapeHtml(t.status)}</th>
                <th>${escapeHtml(t.checkIn)}</th>
                <th>${escapeHtml(t.checkOut)}</th>
                <th>${escapeHtml(t.breakMin)}</th>
                <th>${escapeHtml(t.hours)}</th>
                <th>${escapeHtml(t.note)}</th>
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

  const filteredLeaves = useMemo(() => {
    if (leaveStatusFilter === 'all') return leavesList;
    return leavesList.filter((lv) => lv.approval_status === leaveStatusFilter);
  }, [leavesList, leaveStatusFilter]);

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

  const BackIcon = dir === 'rtl' ? ArrowRight : ArrowLeft;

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
      `}</style>

      <input
        ref={uploadInputRef}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={handleUploadScheduleFile}
        className="hidden"
      />

      <SubscriptionGate
        restaurantId={restaurantId}
        paymentHref={`/admin/${encodeURIComponent(restaurantId)}/payment`}
        onStateChange={handleSubscriptionState}
      >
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
                    alt={restaurantMeta.name || 'Restaurant logo'}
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
                aria-label="Toggle theme"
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
            aria-label="Sections"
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
              onClick={() => setActiveSection('schedule')}
              className={`inline-flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-black transition cursor-pointer ${
                activeSection === 'schedule'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <CalendarRange className="w-4 h-4" aria-hidden />
              <span>{t.scheduleTab}</span>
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
                  : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
              }`}
            >
              <CalendarOff className="w-4 h-4" aria-hidden />
              <span>
                {t.leavesTab} ({leavesList.length})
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
                            <dd className="font-bold uppercase text-[rgb(var(--fg))]">
                              {member.role}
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
                              setEditingMember({ ...member });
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
          ) : activeSection === 'schedule' ? (
            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h2 className="text-sm font-black">
                    {t.monthlySchedule} — {monthTitle}
                  </h2>
                  {t.scheduleHint && (
                    <p className="text-xs text-[rgb(var(--muted))]">
                      {t.scheduleHint}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={staffList.length === 0}
                    onClick={() => setTemplateModalOpen(true)}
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
                    disabled={staffList.length === 0}
                    onClick={() => uploadInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-amber-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    <Upload
                      className="w-3.5 h-3.5 text-amber-400"
                      aria-hidden
                    />
                    <span>{t.uploadSchedule}</span>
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
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.16)] hover:border-indigo-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    <Download
                      className="w-3.5 h-3.5 text-indigo-400"
                      aria-hidden
                    />
                    <span>{t.downloadSchedule}</span>
                  </button>

                  <button
                    type="button"
                    disabled={savingSchedule || staffList.length === 0}
                    onClick={handleSaveMonthlySchedule}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black transition cursor-pointer disabled:opacity-60"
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
                        {monthDays.map((day) => {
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
                        {monthDays.map((day) => (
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
                          <td className="sticky start-[175px] z-10 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.12)] px-3 py-2 font-bold uppercase text-[rgb(var(--muted))] whitespace-nowrap">
                            {member.role}
                          </td>

                          {monthDays.map((day) => {
                            const lockedLeave =
                              approvedLeaveLocksByStaffDate.get(
                                `${member.id}__${day.isoDate}`
                              );
                            const cell = monthlyDrafts[member.id]?.[day.isoDate];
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
                                    title={`${lockedLeave.reason} (Locked)`}
                                    aria-disabled="true"
                                    className="w-full h-10 rounded-lg bg-rose-700/90 text-white font-black text-[11px] tracking-wider flex items-center justify-center gap-1 cursor-not-allowed select-none whitespace-nowrap px-2"
                                  >
                                    <Lock
                                      className="w-3 h-3 shrink-0"
                                      aria-hidden
                                    />
                                    <span>
                                      {getDayOffLabel(lockedLeave.noteType)}
                                    </span>
                                  </div>
                                </td>
                              );
                            }

                            if (isOff) {
                              return (
                                <td
                                  key={day.isoDate}
                                  colSpan={2}
                                  className="border-e border-b border-[rgb(var(--line)/0.12)] p-1"
                                >
                                  <button
                                    type="button"
                                    onClick={() => openCellEditor(member.id, day)}
                                    title={cell?.owner_note || 'OFF'}
                                    className="w-full h-10 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-black text-[11px] tracking-wider cursor-pointer transition whitespace-nowrap px-2"
                                  >
                                    {getDayOffLabel(
                                      cell?.day_note_type || 'day_off'
                                    )}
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
                                  onClick={() => openCellEditor(member.id, day)}
                                  title={cell?.owner_note || ''}
                                  className="w-full h-10 grid grid-cols-2 items-center divide-x divide-[rgb(var(--line)/0.12)] rounded-lg bg-[rgb(var(--panel-2))] hover:border-indigo-500/50 border border-transparent text-[11px] font-bold tabular-nums cursor-pointer transition whitespace-nowrap"
                                >
                                  <span className="px-1.5 text-center">
                                    {cell?.start_time || '09:00'}
                                  </span>
                                  <span className="px-1.5 text-center">
                                    {cell?.end_time || '17:00'}
                                  </span>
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
                    <p className="text-[11px] text-[rgb(var(--muted))]">
                      {t.attendanceHint}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={staffList.length === 0}
                    onClick={() => handleExportAttendance('excel')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.15)] hover:border-emerald-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    <FileSpreadsheet
                      className="w-3.5 h-3.5 text-emerald-400"
                      aria-hidden
                    />
                    <span>{t.downloadExcel}</span>
                  </button>

                  <button
                    type="button"
                    disabled={staffList.length === 0}
                    onClick={() => handleExportAttendance('pdf')}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.15)] hover:border-rose-500/50 text-xs font-black transition cursor-pointer disabled:opacity-50"
                  >
                    <Printer
                      className="w-3.5 h-3.5 text-rose-400"
                      aria-hidden
                    />
                    <span>{t.downloadPdf}</span>
                  </button>

                  <select
                    aria-label="Filter attendance by staff"
                    value={attendanceStaffFilter}
                    onChange={(e) => setAttendanceStaffFilter(e.target.value)}
                    className="bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] rounded-xl px-3 py-2 text-xs font-bold"
                  >
                    <option value="all">
                      {t.allStaff} ({staffList.length})
                    </option>
                    {staffList.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.full_name} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {staffList.length === 0 ? (
                <p className="text-xs text-[rgb(var(--muted))] py-8 text-center">
                  {t.noStaff}
                </p>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-[rgb(var(--line)/0.12)]">
                  <table className="w-full border-collapse text-[10px] min-w-[2600px]">
                    <thead>
                      <tr className="bg-[rgb(var(--panel-2))] text-[rgb(var(--fg))]">
                        <th className="sticky start-0 z-20 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.14)] px-3 py-2 text-start font-black min-w-[165px]">
                          {t.name} / {t.role}
                        </th>
                        {monthDays.map((day) => {
                          const isToday = day.isoDate === zonedNow.isoDate;
                          return (
                            <th
                              key={day.isoDate}
                              className={`border-e border-b border-[rgb(var(--line)/0.14)] px-2 py-1.5 text-center font-black min-w-[116px] ${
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
                    </thead>

                    <tbody>
                      {attendanceStaffRows.map((member) => (
                        <tr
                          key={member.id}
                          className="hover:bg-[rgb(var(--panel-2)/0.4)]"
                        >
                          <td className="sticky start-0 z-10 bg-[rgb(var(--panel))] border-e border-b border-[rgb(var(--line)/0.12)] px-3 py-2 whitespace-nowrap">
                            <div className="text-xs font-black">
                              {member.full_name}
                            </div>
                            <div className="text-[10px] uppercase text-[rgb(var(--muted))] font-bold">
                              {member.role}
                            </div>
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

                            const statusBadgeCls =
                              stats.status === 'present'
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : stats.status === 'late'
                                ? 'bg-amber-500/20 text-amber-400'
                                : stats.status === 'off'
                                ? 'bg-rose-600/20 text-rose-400'
                                : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))]';

                            return (
                              <td
                                key={day.isoDate}
                                className="border-e border-b border-[rgb(var(--line)/0.12)] p-1 align-top"
                              >
                                <div className="rounded-lg bg-[rgb(var(--panel-2))] p-1.5 space-y-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <span
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-black uppercase ${statusBadgeCls}`}
                                    >
                                      {stats.status}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openAttendanceEditor(member.id, day)
                                      }
                                      aria-label={`${t.edit} ${member.full_name} ${day.isoDate}`}
                                      className="p-0.5 rounded hover:bg-[rgb(var(--panel))] text-[rgb(var(--muted))] hover:text-indigo-400 cursor-pointer"
                                    >
                                      <Edit3 className="w-3 h-3" aria-hidden />
                                    </button>
                                  </div>

                                  <div className="text-[9px] tabular-nums text-[rgb(var(--muted))] flex items-center justify-between">
                                    <span className="inline-flex items-center gap-0.5">
                                      <Clock
                                        className="w-2.5 h-2.5"
                                        aria-hidden
                                      />
                                      {stats.checkIn}→{stats.checkOut}
                                    </span>
                                    {stats.breakMinutes > 0 && (
                                      <span className="inline-flex items-center gap-0.5 text-amber-400">
                                        <Coffee
                                          className="w-2.5 h-2.5"
                                          aria-hidden
                                        />
                                        {stats.breakMinutes}m
                                      </span>
                                    )}
                                  </div>

                                  <div className="text-[9px] font-bold flex flex-wrap gap-1">
                                    <span
                                      className={
                                        stats.isLate
                                          ? 'text-amber-400'
                                          : 'text-emerald-400'
                                      }
                                    >
                                      {stats.arrivalLabel}
                                    </span>
                                    {stats.isEarlyExit && (
                                      <span className="text-rose-400">
                                        {stats.exitLabel}
                                      </span>
                                    )}
                                  </div>

                                  <div className="text-[9px] font-black text-indigo-400 tabular-nums">
                                    {stats.workedLabel}
                                  </div>
                                </div>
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
          ) : (
            <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-black">{t.leavesTitle}</h2>
                  {t.leavesHint && (
                    <p className="text-[11px] text-[rgb(var(--muted))]">
                      {t.leavesHint}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['all', t.all],
                      ['pending', t.pending],
                      ['approved', t.approved],
                      ['rejected', t.rejected],
                    ] as const
                  ).map(([st, label]) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setLeaveStatusFilter(st)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer transition ${
                        leaveStatusFilter === st
                          ? 'bg-indigo-600 text-white'
                          : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <form
                onSubmit={handleCreateLeave}
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 bg-[rgb(var(--panel-2))] p-3.5 rounded-2xl border border-[rgb(var(--line)/0.08)]"
              >
                <select
                  aria-label={t.name}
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
                  aria-label={t.leaveType}
                  value={leaveType}
                  onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                  className={inputCls}
                >
                  <option value="vacation">{t.vacation}</option>
                  <option value="holiday">{t.holiday}</option>
                </select>

                <select
                  aria-label={t.status}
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

                <button
                  type="submit"
                  disabled={savingLeave || !leaveStaffId}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                >
                  {savingLeave && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                  )}
                  <span>{t.addRequest}</span>
                </button>

                <input
                  type="text"
                  value={leaveReason}
                  onChange={(e) => setLeaveReason(e.target.value)}
                  placeholder={t.reasonPlaceholder}
                  className={`${inputCls} sm:col-span-2 lg:col-span-6`}
                />
              </form>

              {filteredLeaves.length === 0 ? (
                <p className="text-xs text-[rgb(var(--muted))] py-6 text-center">
                  {t.noLeaves}
                </p>
              ) : (
                <div className="space-y-2">
                  {filteredLeaves.map((lv) => {
                    const statusCls =
                      lv.approval_status === 'approved'
                        ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/25'
                        : lv.approval_status === 'rejected'
                        ? 'bg-rose-500/15 text-rose-400 border-rose-500/25'
                        : 'bg-amber-500/15 text-amber-400 border-amber-500/25';

                    const isBusy = updatingLeaveId === lv.id;

                    return (
                      <div
                        key={lv.id}
                        className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-black text-sm">
                              {staffNameById.get(lv.staff_id) || lv.staff_id}
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-[rgb(var(--panel))] text-[10px] font-bold">
                              {lv.leave_type === 'holiday'
                                ? t.holiday
                                : t.vacation}
                            </span>
                            <span
                              className={`px-2.5 py-0.5 rounded-lg border text-[10px] font-black ${statusCls}`}
                            >
                              {t[lv.approval_status]}
                            </span>
                          </div>
                          <div className="text-[rgb(var(--muted))] font-mono">
                            {lv.date_from} → {lv.date_to}
                            {lv.reason ? ` • ${lv.reason}` : ''}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`${t.status} - ${
                              staffNameById.get(lv.staff_id) || lv.staff_id
                            }`}
                            disabled={isBusy}
                            value={lv.approval_status}
                            onChange={(e) =>
                              handleLeaveStatusChange(
                                lv,
                                e.target.value as ApprovalStatus
                              )
                            }
                            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-xl px-2.5 py-1.5 text-xs font-bold cursor-pointer"
                          >
                            <option value="pending">{t.pending}</option>
                            <option value="approved">{t.approved}</option>
                            <option value="rejected">{t.rejected}</option>
                          </select>

                          <button
                            type="button"
                            disabled={
                              isBusy || lv.approval_status === 'approved'
                            }
                            onClick={() =>
                              handleLeaveStatusChange(lv, 'approved')
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black cursor-pointer disabled:opacity-45 transition"
                          >
                            {isBusy ? (
                              <Loader2
                                className="w-3.5 h-3.5 animate-spin"
                                aria-hidden
                              />
                            ) : (
                              <Check className="w-3.5 h-3.5" aria-hidden />
                            )}
                            <span>{t.approve}</span>
                          </button>

                          <button
                            type="button"
                            disabled={
                              isBusy || lv.approval_status === 'rejected'
                            }
                            onClick={() =>
                              handleLeaveStatusChange(lv, 'rejected')
                            }
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-600/15 hover:bg-rose-600/25 text-rose-400 border border-rose-500/25 text-xs font-black cursor-pointer disabled:opacity-45 transition"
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
          )}
        </main>

        {/* Upload Schedule Report Modal */}
        {uploadModalState && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
            onClick={() => setUploadModalState(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-lg w-full p-5 sm:p-6 relative shadow-2xl space-y-4"
            >
              <button
                type="button"
                onClick={() => setUploadModalState(null)}
                aria-label={t.close}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <div className="flex items-center gap-2.5">
                {uploadModalState.appliedCount > 0 ? (
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-400 shrink-0"
                    aria-hidden
                  />
                ) : (
                  <AlertCircle
                    className="w-5 h-5 text-amber-400 shrink-0"
                    aria-hidden
                  />
                )}
                <h3 className="text-base font-black">{t.uploadModalTitle}</h3>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 p-3">
                  <div className="text-[rgb(var(--muted))] font-bold">
                    {t.uploadAppliedLabel}
                  </div>
                  <div className="text-lg font-black text-emerald-400 tabular-nums">
                    {uploadModalState.appliedCount}
                  </div>
                </div>
                <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-3">
                  <div className="text-[rgb(var(--muted))] font-bold">
                    {t.uploadLockedLabel}
                  </div>
                  <div className="text-lg font-black text-rose-400 tabular-nums">
                    {uploadModalState.lockedDetails.length}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-black text-[rgb(var(--fg))]">
                  {t.uploadLockedListTitle}
                </div>
                {uploadModalState.lockedDetails.length === 0 ? (
                  <p className="text-xs text-[rgb(var(--muted))] bg-[rgb(var(--panel-2))] rounded-2xl p-3">
                    {t.uploadNoLocked}
                  </p>
                ) : (
                  <div className="max-h-56 overflow-y-auto space-y-1.5 pe-1">
                    {uploadModalState.lockedDetails.map((item) => (
                      <div
                        key={`${item.staffId}__${item.isoDate}`}
                        className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="space-y-0.5">
                          <div className="font-black text-[rgb(var(--fg))]">
                            {item.staffName}
                          </div>
                          <div className="text-[11px] text-[rgb(var(--muted))]">
                            {item.noteType === 'holiday'
                              ? t.holiday
                              : t.vacation}{' '}
                            • {item.reason}
                          </div>
                        </div>
                        <div className="text-end font-mono text-[11px]">
                          <div className="font-bold text-rose-400">
                            {item.isoDate}
                          </div>
                          <div className="text-[10px] text-[rgb(var(--muted))]">
                            {item.attemptedValue}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <p className="text-xs text-[rgb(var(--muted))]">
                {t.uploadReviewHint}
              </p>

              <div className="flex justify-end gap-2 pt-1">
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

        {/* Template Download Modal (.xlsx) */}
        {templateModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
            onClick={() => setTemplateModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-md w-full p-5 relative shadow-2xl space-y-4"
            >
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                aria-label={t.cancel}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <h3 className="text-base font-black">{t.templateModalTitle}</h3>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-[rgb(var(--muted))] mb-1">
                    {t.exportRange}
                  </label>
                  <select
                    value={templateMode}
                    onChange={(e) =>
                      setTemplateMode(e.target.value as TemplateRangeMode)
                    }
                    className={inputCls}
                  >
                    <option value="month">{t.exportFullMonth}</option>
                    <option value="current_week">{t.templateCurrentWeek}</option>
                    <option value="next_week">{t.templateNextWeek}</option>
                  </select>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setTemplateModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={downloadingTemplate}
                    onClick={handleDownloadScheduleTemplate}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black cursor-pointer disabled:opacity-60"
                  >
                    {downloadingTemplate ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                    ) : (
                      <Download className="w-4 h-4" aria-hidden />
                    )}
                    <span>{t.downloadTemplate}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Download Schedule Modal (PDF only + Roles selector) */}
        {downloadModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
            onClick={() => setDownloadModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-md w-full p-5 relative shadow-2xl space-y-4"
            >
              <button
                type="button"
                onClick={() => setDownloadModalOpen(false)}
                aria-label={t.cancel}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <h3 className="text-base font-black">{t.exportTitle}</h3>

              <div className="space-y-3 text-xs">
                <div>
                  <label className="block font-bold text-[rgb(var(--muted))] mb-1">
                    {t.exportRange}
                  </label>
                  <select
                    value={exportRangeMode}
                    onChange={(e) => {
                      const mode = e.target.value as ExportRangeMode;
                      setExportRangeMode(mode);
                      if (mode === 'next_week') {
                        const nextWeek = getNextWeekMondayToSundayRange(
                          zonedNow.isoDate
                        );
                        setExportFrom(nextWeek.from);
                        setExportTo(nextWeek.to);
                      }
                    }}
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
                      <label className="block font-bold text-[rgb(var(--muted))] mb-1">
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
                      <label className="block font-bold text-[rgb(var(--muted))] mb-1">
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
                    <label className="block font-bold text-[rgb(var(--muted))]">
                      {t.exportRoles}
                    </label>
                    <button
                      type="button"
                      onClick={() => setExportRoles([...ROLE_ORDER])}
                      className="text-[11px] font-bold text-indigo-400 hover:underline cursor-pointer"
                    >
                      {t.exportAllRoles}
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {ROLE_ORDER.map((r) => {
                      const checked = exportRoles.includes(r);
                      return (
                        <label
                          key={r}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border font-bold uppercase cursor-pointer transition ${
                            checked
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))] border-[rgb(var(--line)/0.14)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleExportRole(r)}
                            className="sr-only"
                          />
                          <span>{r}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setDownloadModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={handleExportSchedulePdf}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black cursor-pointer"
                  >
                    <Printer className="w-4 h-4" aria-hidden />
                    <span>{t.exportAction}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Edit Team Member Modal */}
        {editingMember && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
            onClick={() => setEditingMember(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-md w-full p-5 sm:p-6 relative shadow-2xl space-y-4"
            >
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                aria-label={t.cancel}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <h3 className="text-base font-black">{t.editMember}</h3>

              <form onSubmit={handleUpdateMember} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    {t.fullName}
                  </label>
                  <input
                    required
                    value={editingMember.full_name}
                    onChange={(e) =>
                      setEditingMember((prev) =>
                        prev ? { ...prev, full_name: e.target.value } : prev
                      )
                    }
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    {t.role}
                  </label>
                  <select
                    value={editingMember.role}
                    onChange={(e) =>
                      setEditingMember((prev) =>
                        prev
                          ? { ...prev, role: e.target.value as StaffRole }
                          : prev
                      )
                    }
                    className={inputCls}
                  >
                    <option value="waiter">Waiter</option>
                    <option value="chef">Chef</option>
                    <option value="cashier">Cashier</option>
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
                      setEditingMember((prev) =>
                        prev ? { ...prev, phone: e.target.value } : prev
                      )
                    }
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    {t.username}
                  </label>
                  <input
                    required
                    value={editingMember.username}
                    onChange={(e) =>
                      setEditingMember((prev) =>
                        prev ? { ...prev, username: e.target.value } : prev
                      )
                    }
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    {t.password}
                  </label>
                  <div className="relative">
                    <input
                      required
                      type={showEditPassword ? 'text' : 'password'}
                      value={editingMember.password_plain}
                      onChange={(e) =>
                        setEditingMember((prev) =>
                          prev
                            ? { ...prev, password_plain: e.target.value }
                            : prev
                        )
                      }
                      className={`${inputCls} pe-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditPassword((v) => !v)}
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

                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingMember.is_active}
                    onChange={(e) =>
                      setEditingMember((prev) =>
                        prev ? { ...prev, is_active: e.target.checked } : prev
                      )
                    }
                  />
                  <span>{t.activeAccount}</span>
                </label>

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setEditingMember(null)}
                    className="px-4 py-2.5 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={updatingMember}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                  >
                    {updatingMember && (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        aria-hidden
                      />
                    )}
                    <span>{t.updateMember}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Attendance Editor Modal */}
        {editingAttendance && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
            onClick={() => setEditingAttendance(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-md w-full p-5 relative shadow-2xl space-y-4"
            >
              <button
                type="button"
                onClick={() => setEditingAttendance(null)}
                aria-label={t.cancel}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <div>
                <h3 className="text-sm font-black">
                  {staffNameById.get(editingAttendance.staffId) ||
                    t.attendanceTab}
                </h3>
                <p className="text-xs text-[rgb(var(--muted))]">
                  {editingAttendance.workDate}
                </p>
              </div>

              <form onSubmit={handleSaveAttendanceRecord} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    {t.status}
                  </label>
                  <select
                    value={editingAttendance.status}
                    onChange={(e) =>
                      setEditingAttendance((prev) =>
                        prev
                          ? {
                              ...prev,
                              status: e.target.value as AttendanceStatus,
                            }
                          : prev
                      )
                    }
                    className={inputCls}
                  >
                    <option value="present">present</option>
                    <option value="late">late</option>
                    <option value="absent">absent</option>
                    <option value="off">off</option>
                  </select>
                </div>

                {(editingAttendance.status === 'present' ||
                  editingAttendance.status === 'late') && (
                  <>
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                          {t.checkIn}
                        </label>
                        <input
                          type="time"
                          value={editingAttendance.checkIn}
                          onChange={(e) =>
                            setEditingAttendance((prev) =>
                              prev ? { ...prev, checkIn: e.target.value } : prev
                            )
                          }
                          className={inputCls}
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                          {t.checkOut}
                        </label>
                        <input
                          type="time"
                          value={editingAttendance.checkOut}
                          onChange={(e) =>
                            setEditingAttendance((prev) =>
                              prev ? { ...prev, checkOut: e.target.value } : prev
                            )
                          }
                          className={inputCls}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                        {t.breakMin}
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={360}
                        value={editingAttendance.breakMinutes}
                        onChange={(e) =>
                          setEditingAttendance((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  breakMinutes: Math.max(
                                    0,
                                    Number(e.target.value) || 0
                                  ),
                                }
                              : prev
                          )
                        }
                        className={inputCls}
                      />
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    {t.note}
                  </label>
                  <input
                    type="text"
                    value={editingAttendance.note}
                    onChange={(e) =>
                      setEditingAttendance((prev) =>
                        prev ? { ...prev, note: e.target.value } : prev
                      )
                    }
                    className={inputCls}
                  />
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingAttendance(null)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={savingAttendance}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                  >
                    {savingAttendance && (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        aria-hidden
                      />
                    )}
                    <span>{t.saveAttendance}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Schedule Cell Editor Modal */}
        {editingCell && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
            onClick={() => setEditingCell(null)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-sm w-full p-5 relative shadow-2xl space-y-4"
            >
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                aria-label={t.cancel}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <div>
                <h3 className="text-sm font-black">
                  {staffNameById.get(editingCell.staffId) || t.scheduleTab}
                </h3>
                <p className="text-xs text-[rgb(var(--muted))]">
                  {editingCell.isoDate} • {editingCell.dayKey}
                </p>
              </div>

              <div className="space-y-3">
                <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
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
                  <span>{t.dayOffRed}</span>
                </label>

                {!editDraft.is_day_off_or_leave ? (
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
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
                      <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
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
                ) : (
                  <div>
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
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
                )}

                <div>
                  <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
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

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setEditingCell(null)}
                    className="px-4 py-2 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    onClick={handleApplyCellEdit}
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer"
                  >
                    {t.apply}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Add Team Modal */}
        {addTeamModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
            onClick={() => setAddTeamModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.14)] rounded-3xl max-w-md w-full p-5 sm:p-6 relative shadow-2xl space-y-4"
            >
              <button
                type="button"
                onClick={() => setAddTeamModalOpen(false)}
                aria-label={t.cancel}
                className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden />
              </button>

              <h3 className="text-base font-black">{t.addTeam}</h3>

              <form onSubmit={handleCreateMember} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    {t.fullName}
                  </label>
                  <input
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
                    onChange={(e) => setRole(e.target.value as StaffRole)}
                    className={inputCls}
                  >
                    <option value="waiter">Waiter</option>
                    <option value="chef">Chef</option>
                    <option value="cashier">Cashier</option>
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
                    required
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[rgb(var(--muted))] mb-1">
                    {t.password}
                  </label>
                  <div className="relative">
                    <input
                      required
                      type={showAddPassword ? 'text' : 'password'}
                      value={passwordPlain}
                      onChange={(e) => setPasswordPlain(e.target.value)}
                      className={`${inputCls} pe-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowAddPassword((v) => !v)}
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

                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setAddTeamModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-[rgb(var(--panel-2))] text-xs font-bold cursor-pointer"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={savingMember}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-black cursor-pointer disabled:opacity-60"
                  >
                    {savingMember && (
                      <Loader2
                        className="w-3.5 h-3.5 animate-spin"
                        aria-hidden
                      />
                    )}
                    <span>{t.saveMember}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </SubscriptionGate>
    </div>
  );
}