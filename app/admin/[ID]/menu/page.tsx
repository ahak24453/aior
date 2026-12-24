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
import Link from 'next/link';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  Plus,
  Search,
  Moon,
  Sun,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  X,
  CheckCircle2,
  AlertCircle,
  Loader2,
  UtensilsCrossed,
  Layers,
  Image as ImageIcon,
  Copy,
  QrCode,
  ExternalLink,
  Clock,
  ShoppingBag,
  Lock,
  CreditCard,
  AlertTriangle,
  Calendar,
  ShieldCheck,
  ImagePlus,
  LogOut,
} from 'lucide-react';
import MenuImageUploader from '@/components/MenuImageUploader';

type LangCode = 'ar' | 'en' | 'es' | 'fr' | 'ru';

interface ItemTranslation {
  name: string;
  badge: string;
  description: string;
}

type TranslationsMap = Record<LangCode, ItemTranslation>;
type TitleI18nMap = Record<LangCode, string>;

interface MenuCategory {
  id: string;
  restaurant_id: string;
  category_key: string;
  title_i18n: TitleI18nMap;
  sort_order: number;
  is_active: boolean;
}

interface MenuItem {
  id: string;
  restaurant_id: string;
  category_id: string | null;
  category_key: string;
  price: number;
  price_label: string | null;
  image_url: string | null;
  preparation_time_minutes: number;
  translations: TranslationsMap;
  is_available: boolean;
  sort_order: number;
}

interface RestaurantSubscriptionRow {
  name?: string | null;
  logo_url?: string | null;
  currency_code?: string | null;
  preferred_language?: string | null;
  timezone?: string | null;
  is_active?: boolean | null;
  subscription_status?: string | null;
  subscription_expires_at?: string | null;
  grace_period_started_at?: string | null;
  payment_proof_url?: string | null;
}

const STORAGE_BUCKET = 'restaurant-media';
const STORAGE_FOLDER = 'menu-images';
const DEFAULT_PREP_MINUTES = 15;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

const LANGS: { code: LangCode; label: string; short: string }[] = [
  { code: 'ar', label: 'العربية', short: 'AR' },
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'es', label: 'Español', short: 'ES' },
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'ru', label: 'Русский', short: 'RU' },
];

const SUPPORTED_LANGS: LangCode[] = ['ar', 'en', 'es', 'fr', 'ru'];

const UI_TEXT: Record<
  LangCode,
  {
    menuBuilder: string;
    back: string;
    ordersPlatforms: string;
    customerQrMenu: string;
    customerMenu: string;
    copyLink: string;
    openPlatform: string;
    openMenu: string;
    addCategory: string;
    newCategory: string;
    editCategory: string;
    addItem: string;
    newItem: string;
    editItem: string;
    categories: string;
    totalItems: string;
    availableCount: string;
    loadingMenu: string;
    noCategories: string;
    itemsLabel: string;
    active: string;
    hidden: string;
    searchPlaceholder: string;
    noItemsInView: string;
    minutesShort: string;
    minutesFull: string;
    available: string;
    unavailable: string;
    restaurantName: string;
    categoryTitles: string;
    categoryActive: string;
    saveCategory: string;
    category: string;
    noCategory: string;
    price: string;
    priceLabel: string;
    prepTime: string;
    itemPhoto: string;
    deletePhoto: string;
    name: string;
    description: string;
    itemAvailable: string;
    saveItem: string;
    close: string;
    toggleTheme: string;
    linkCopiedOrders: string;
    linkCopiedMenu: string;
    copyFailed: string;
    imageDeleted: string;
    imageDeleteFailed: string;
    enterCategoryTitle: string;
    categoryUpdated: string;
    categorySaved: string;
    categoryDeleted: string;
    enterItemName: string;
    itemUpdated: string;
    itemSaved: string;
    itemDeleted: string;
    rlsCategoryError: string;
    rlsItemError: string;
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
  }
> = {
  en: {
    menuBuilder: 'Menu Builder',
    back: 'Back',
    ordersPlatforms: 'Orders & Delivery Platforms',
    customerQrMenu: 'Customer QR Menu',
    customerMenu: 'Customer Menu',
    copyLink: 'Copy Link',
    openPlatform: 'Open Platform',
    openMenu: 'Open Menu',
    addCategory: 'Add Category',
    newCategory: 'New Category',
    editCategory: 'Edit Category',
    addItem: 'Add Item',
    newItem: 'New Menu Item',
    editItem: 'Edit Menu Item',
    categories: 'Categories',
    totalItems: 'Total Items',
    availableCount: 'Available',
    loadingMenu: 'Loading menu...',
    noCategories: 'No categories yet.',
    itemsLabel: 'items',
    active: 'Active',
    hidden: 'Hidden',
    searchPlaceholder: 'Search item or description...',
    noItemsInView: 'No menu items in this view.',
    minutesShort: 'min',
    minutesFull: 'min',
    available: 'Available',
    unavailable: 'Unavailable',
    restaurantName: 'Restaurant Name',
    categoryTitles: 'Category Titles',
    categoryActive: 'Category is active',
    saveCategory: 'Save Category',
    category: 'Category',
    noCategory: 'No category',
    price: 'Price',
    priceLabel: 'Price label',
    prepTime: 'Preparation Time (minutes)',
    itemPhoto: 'Item photo',
    deletePhoto: 'Delete Product Image',
    name: 'Name',
    description: 'Description',
    itemAvailable: 'Item is available',
    saveItem: 'Save Item',
    close: 'Close',
    toggleTheme: 'Toggle theme',
    linkCopiedOrders: 'Orders & Delivery Platforms link copied.',
    linkCopiedMenu: 'Menu link copied.',
    copyFailed: 'Failed to copy link.',
    imageDeleted: 'Item image deleted from storage.',
    imageDeleteFailed: 'Failed to delete image.',
    enterCategoryTitle: 'Please enter a category title.',
    categoryUpdated: 'Category updated.',
    categorySaved: 'Category saved.',
    categoryDeleted: 'Category deleted.',
    enterItemName: 'Please enter an item name.',
    itemUpdated: 'Menu item updated.',
    itemSaved: 'Menu item saved.',
    itemDeleted: 'Menu item deleted.',
    rlsCategoryError: 'Category was not updated (check RLS policies).',
    rlsItemError: 'Menu item was not updated (check RLS policies or item ID).',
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
  },
  ar: {
    menuBuilder: 'بناء المنيو',
    back: 'رجوع',
    ordersPlatforms: 'الطلبات ومنصات التوصيل',
    customerQrMenu: 'QR منيو الزبناء',
    customerMenu: 'منيو الزبناء',
    copyLink: 'نسخ الرابط',
    openPlatform: 'فتح المنصة',
    openMenu: 'فتح المنيو',
    addCategory: 'إضافة قسم',
    newCategory: 'إضافة قسم جديد',
    editCategory: 'تعديل القسم',
    addItem: 'إضافة صنف',
    newItem: 'إضافة صنف جديد',
    editItem: 'تعديل الصنف',
    categories: 'الأقسام',
    totalItems: 'إجمالي الأصناف',
    availableCount: 'المتوفرة حالياً',
    loadingMenu: 'جاري تحميل المنيو...',
    noCategories: 'لا توجد أقسام بعد.',
    itemsLabel: 'أصناف',
    active: 'نشط',
    hidden: 'مخفي',
    searchPlaceholder: 'ابحث عن صنف أو وصف...',
    noItemsInView: 'لا توجد أصناف في هذا العرض حالياً.',
    minutesShort: 'د',
    minutesFull: 'دقائق',
    available: 'متوفر',
    unavailable: 'غير متوفر',
    restaurantName: 'اسم المطعم',
    categoryTitles: 'عناوين القسم',
    categoryActive: 'القسم نشط',
    saveCategory: 'حفظ القسم',
    category: 'القسم',
    noCategory: 'بدون قسم',
    price: 'السعر',
    priceLabel: 'تسمية السعر',
    prepTime: 'مدة التحضير (بالدقائق)',
    itemPhoto: 'صورة الصنف',
    deletePhoto: 'حذف صورة المنتج',
    name: 'الاسم',
    description: 'الوصف',
    itemAvailable: 'الصنف متوفر للطلب',
    saveItem: 'حفظ الصنف',
    close: 'إغلاق',
    toggleTheme: 'تبديل المظهر',
    linkCopiedOrders: 'تم نسخ رابط الطلبات والمنصات.',
    linkCopiedMenu: 'تم نسخ رابط المنيو.',
    copyFailed: 'تعذر نسخ الرابط.',
    imageDeleted: 'تم حذف صورة الصنف من التخزين.',
    imageDeleteFailed: 'تعذر حذف الصورة.',
    enterCategoryTitle: 'يرجى إدخال عنوان القسم.',
    categoryUpdated: 'تم تحديث القسم بنجاح.',
    categorySaved: 'تم حفظ القسم بنجاح.',
    categoryDeleted: 'تم حذف القسم.',
    enterItemName: 'يرجى إدخال اسم الصنف.',
    itemUpdated: 'تم تحديث الصنف بنجاح.',
    itemSaved: 'تم حفظ الصنف بنجاح.',
    itemDeleted: 'تم حذف الصنف.',
    rlsCategoryError: 'لم يتم تحديث القسم (تحقق من صلاحيات RLS).',
    rlsItemError: 'لم يتم تحديث الصنف (تحقق من صلاحيات RLS أو معرف الصنف).',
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
  },
  fr: {
    menuBuilder: 'Créateur de menu',
    back: 'Retour',
    ordersPlatforms: 'Commandes & plateformes',
    customerQrMenu: 'QR menu client',
    customerMenu: 'Menu client',
    copyLink: 'Copier le lien',
    openPlatform: 'Ouvrir la plateforme',
    openMenu: 'Ouvrir le menu',
    addCategory: 'Ajouter catégorie',
    newCategory: 'Nouvelle catégorie',
    editCategory: 'Modifier la catégorie',
    addItem: 'Ajouter plat',
    newItem: 'Nouveau plat',
    editItem: 'Modifier le plat',
    categories: 'Catégories',
    totalItems: 'Total plats',
    availableCount: 'Disponibles',
    loadingMenu: 'Chargement du menu...',
    noCategories: 'Aucune catégorie pour le moment.',
    itemsLabel: 'plats',
    active: 'Actif',
    hidden: 'Masqué',
    searchPlaceholder: 'Rechercher un plat ou une description...',
    noItemsInView: 'Aucun plat dans cette vue.',
    minutesShort: 'min',
    minutesFull: 'min',
    available: 'Disponible',
    unavailable: 'Indisponible',
    restaurantName: 'Nom du restaurant',
    categoryTitles: 'Titres de catégorie',
    categoryActive: 'Catégorie active',
    saveCategory: 'Enregistrer',
    category: 'Catégorie',
    noCategory: 'Sans catégorie',
    price: 'Prix',
    priceLabel: 'Libellé du prix',
    prepTime: 'Temps de préparation (min)',
    itemPhoto: 'Photo du plat',
    deletePhoto: 'Supprimer la photo',
    name: 'Nom',
    description: 'Description',
    itemAvailable: 'Plat disponible',
    saveItem: 'Enregistrer',
    close: 'Fermer',
    toggleTheme: 'Changer le thème',
    linkCopiedOrders: 'Lien commandes & plateformes copié.',
    linkCopiedMenu: 'Lien du menu copié.',
    copyFailed: 'Impossible de copier le lien.',
    imageDeleted: 'Image supprimée du stockage.',
    imageDeleteFailed: "Échec de la suppression de l'image.",
    enterCategoryTitle: 'Veuillez saisir un titre de catégorie.',
    categoryUpdated: 'Catégorie mise à jour.',
    categorySaved: 'Catégorie enregistrée.',
    categoryDeleted: 'Catégorie supprimée.',
    enterItemName: 'Veuillez saisir un nom de plat.',
    itemUpdated: 'Plat mis à jour.',
    itemSaved: 'Plat enregistré.',
    itemDeleted: 'Plat supprimé.',
    rlsCategoryError: 'Catégorie non mise à jour (vérifiez RLS).',
    rlsItemError: 'Plat non mis à jour (vérifiez RLS ou ID).',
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
  },
  es: {
    menuBuilder: 'Editor de menú',
    back: 'Volver',
    ordersPlatforms: 'Pedidos y plataformas',
    customerQrMenu: 'QR menú cliente',
    customerMenu: 'Menú cliente',
    copyLink: 'Copiar enlace',
    openPlatform: 'Abrir plataforma',
    openMenu: 'Abrir menú',
    addCategory: 'Añadir categoría',
    newCategory: 'Nueva categoría',
    editCategory: 'Editar categoría',
    addItem: 'Añadir plato',
    newItem: 'Nuevo plato',
    editItem: 'Editar plato',
    categories: 'Categorías',
    totalItems: 'Total platos',
    availableCount: 'Disponibles',
    loadingMenu: 'Cargando menú...',
    noCategories: 'Aún no hay categorías.',
    itemsLabel: 'platos',
    active: 'Activo',
    hidden: 'Oculto',
    searchPlaceholder: 'Buscar plato o descripción...',
    noItemsInView: 'No hay platos en esta vista.',
    minutesShort: 'min',
    minutesFull: 'min',
    available: 'Disponible',
    unavailable: 'No disponible',
    restaurantName: 'Nombre del restaurante',
    categoryTitles: 'Títulos de categoría',
    categoryActive: 'Categoría activa',
    saveCategory: 'Guardar categoría',
    category: 'Categoría',
    noCategory: 'Sin categoría',
    price: 'Precio',
    priceLabel: 'Etiqueta de precio',
    prepTime: 'Tiempo de preparación (min)',
    itemPhoto: 'Foto del plato',
    deletePhoto: 'Eliminar foto',
    name: 'Nombre',
    description: 'Descripción',
    itemAvailable: 'Plato disponible',
    saveItem: 'Guardar plato',
    close: 'Cerrar',
    toggleTheme: 'Cambiar tema',
    linkCopiedOrders: 'Enlace de pedidos y plataformas copiado.',
    linkCopiedMenu: 'Enlace del menú copiado.',
    copyFailed: 'No se pudo copiar el enlace.',
    imageDeleted: 'Imagen eliminada del almacenamiento.',
    imageDeleteFailed: 'Error al eliminar la imagen.',
    enterCategoryTitle: 'Introduce un título para la categoría.',
    categoryUpdated: 'Categoría actualizada.',
    categorySaved: 'Categoría guardada.',
    categoryDeleted: 'Categoría eliminada.',
    enterItemName: 'Introduce un nombre para el plato.',
    itemUpdated: 'Plato actualizado.',
    itemSaved: 'Plato guardado.',
    itemDeleted: 'Plato eliminado.',
    rlsCategoryError: 'Categoría no actualizada (revisa RLS).',
    rlsItemError: 'Plato no actualizado (revisa RLS o ID).',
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
  },
  ru: {
    menuBuilder: 'Конструктор меню',
    back: 'Назад',
    ordersPlatforms: 'Заказы и площадки',
    customerQrMenu: 'QR-меню гостей',
    customerMenu: 'Меню гостей',
    copyLink: 'Копировать ссылку',
    openPlatform: 'Открыть платформу',
    openMenu: 'Открыть меню',
    addCategory: 'Добавить раздел',
    newCategory: 'Новый раздел',
    editCategory: 'Изменить раздел',
    addItem: 'Добавить блюдо',
    newItem: 'Новое блюдо',
    editItem: 'Изменить блюдо',
    categories: 'Разделы',
    totalItems: 'Всего блюд',
    availableCount: 'Доступно',
    loadingMenu: 'Загрузка меню...',
    noCategories: 'Разделов пока нет.',
    itemsLabel: 'блюд',
    active: 'Активен',
    hidden: 'Скрыт',
    searchPlaceholder: 'Поиск блюда или описания...',
    noItemsInView: 'В этом разделе нет блюд.',
    minutesShort: 'мин',
    minutesFull: 'мин',
    available: 'Доступно',
    unavailable: 'Недоступно',
    restaurantName: 'Название ресторана',
    categoryTitles: 'Названия раздела',
    categoryActive: 'Раздел активен',
    saveCategory: 'Сохранить раздел',
    category: 'Раздел',
    noCategory: 'Без раздела',
    price: 'Цена',
    priceLabel: 'Подпись цены',
    prepTime: 'Время готовки (мин)',
    itemPhoto: 'Фото блюда',
    deletePhoto: 'Удалить фото',
    name: 'Название',
    description: 'Описание',
    itemAvailable: 'Блюдо доступно',
    saveItem: 'Сохранить блюдо',
    close: 'Закрыть',
    toggleTheme: 'Сменить тему',
    linkCopiedOrders: 'Ссылка на заказы и площадки скопирована.',
    linkCopiedMenu: 'Ссылка на меню скопирована.',
    copyFailed: 'Не удалось скопировать ссылку.',
    imageDeleted: 'Изображение удалено из хранилища.',
    imageDeleteFailed: 'Не удалось удалить изображение.',
    enterCategoryTitle: 'Введите название раздела.',
    categoryUpdated: 'Раздел обновлён.',
    categorySaved: 'Раздел сохранён.',
    categoryDeleted: 'Раздел удалён.',
    enterItemName: 'Введите название блюда.',
    itemUpdated: 'Блюдо обновлено.',
    itemSaved: 'Блюдо сохранено.',
    itemDeleted: 'Блюдо удалено.',
    rlsCategoryError: 'Раздел не обновлён (проверьте RLS).',
    rlsItemError: 'Блюдо не обновлён (проверьте RLS или ID).',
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
  },
};

function parseRestaurantLang(val: unknown): LangCode | null {
  if (typeof val !== 'string') return null;
  const normalized = val.trim().toLowerCase().slice(0, 2);
  return SUPPORTED_LANGS.includes(normalized as LangCode)
    ? (normalized as LangCode)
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

const emptyTitles = (): TitleI18nMap => ({
  ar: '',
  en: '',
  es: '',
  fr: '',
  ru: '',
});

const emptyTranslations = (): TranslationsMap => ({
  ar: { name: '', badge: '', description: '' },
  en: { name: '', badge: '', description: '' },
  es: { name: '', badge: '', description: '' },
  fr: { name: '', badge: '', description: '' },
  ru: { name: '', badge: '', description: '' },
});

function slugifyKey(raw: string): string {
  return (
    raw
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'category'
  );
}

function normalizePrepMinutes(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return DEFAULT_PREP_MINUTES;
  return Math.min(1440, Math.max(0, Math.round(n)));
}

function normalizeTitles(raw: unknown): TitleI18nMap {
  const base = emptyTitles();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, unknown>;
  SUPPORTED_LANGS.forEach((k) => {
    if (typeof obj[k] === 'string') base[k] = obj[k] as string;
  });
  return base;
}

function normalizeTranslations(raw: unknown): TranslationsMap {
  const base = emptyTranslations();
  if (!raw || typeof raw !== 'object') return base;
  const obj = raw as Record<string, Record<string, unknown>>;
  SUPPORTED_LANGS.forEach((k) => {
    const entry = obj[k];
    if (entry && typeof entry === 'object') {
      base[k] = {
        name: typeof entry.name === 'string' ? entry.name : '',
        badge: typeof entry.badge === 'string' ? entry.badge : '',
        description:
          typeof entry.description === 'string' ? entry.description : '',
      };
    }
  });
  return base;
}

function extractStoragePath(
  url: string | null | undefined,
  bucketName: string
): string | null {
  if (!url) return null;
  try {
    const marker = `/storage/v1/object/public/${bucketName}/`;
    const idx = url.indexOf(marker);
    if (idx === -1) return null;
    return decodeURIComponent(url.slice(idx + marker.length).split('?')[0]);
  } catch {
    return null;
  }
}

function RealQrCodeBox({ value }: { value: string }) {
  const [dataUrl, setDataUrl] = useState<string>('');
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);

    QRCode.toDataURL(value, {
      width: 260,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#020617',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setDataUrl(url);
      })
      .catch(() => {
        if (active) setFailed(true);
      });

    return () => {
      active = false;
    };
  }, [value]);

  return (
    <div className="inline-flex flex-col items-center justify-center p-3.5 sm:p-4 rounded-2xl bg-white text-slate-950 border border-slate-200 shadow-inner">
      {dataUrl && !failed ? (
        <img
          src={dataUrl}
          alt="QR Menu Code"
          className="w-44 h-44 sm:w-52 sm:h-52 object-contain"
        />
      ) : (
        <div className="w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center text-xs font-bold text-slate-500">
          {failed ? 'QR Error' : 'Generating QR...'}
        </div>
      )}
    </div>
  );
}

type GlobalWithSupabase = typeof globalThis & {
  __allinone_supabase_default__?: SupabaseClient;
};

function getSupabaseClient(): SupabaseClient | null {
  if (typeof window === 'undefined') return null;
  const g = globalThis as GlobalWithSupabase;
  if (g.__allinone_supabase_default__) return g.__allinone_supabase_default__;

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
  g.__allinone_supabase_default__ = client;
  return client;
}

const inputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] rounded-xl px-3.5 py-2.5 text-sm text-[rgb(var(--fg))] placeholder:text-[rgb(var(--muted))]/65 focus:outline-none focus:border-indigo-500/60 focus:ring-2 focus:ring-indigo-500/20 transition';

const readOnlyInputCls =
  'w-full min-w-0 bg-[rgb(var(--panel-2)/0.65)] border border-[rgb(var(--line)/0.1)] rounded-xl px-3.5 py-2.5 text-xs font-semibold text-[rgb(var(--muted))] select-all cursor-not-allowed';

function FeedbackBanner({
  feedback,
  className = '',
}: {
  feedback: { type: 'success' | 'error'; text: string } | null;
  className?: string;
}) {
  if (!feedback) return null;
  return (
    <div
      role="status"
      className={`flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-bold border ${
        feedback.type === 'success'
          ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-500'
          : 'bg-rose-500/10 border-rose-500/25 text-rose-500'
      } ${className}`}
    >
      {feedback.type === 'success' ? (
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden />
      ) : (
        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden />
      )}
      <span className="break-words">{feedback.text}</span>
    </div>
  );
}

export default function MenuBuilderPage() {
  const params = useParams<{ id: string }>();
  const pathname = usePathname();
  const router = useRouter();

  const resolvedRestaurantId = useMemo(() => {
    if (typeof params?.id === 'string' && params.id.trim()) {
      return params.id.trim();
    }
    const match = pathname?.match(/\/admin\/([^/]+)\/menu/);
    return match?.[1] ? decodeURIComponent(match[1]) : '';
  }, [params?.id, pathname]);

  const paymentHref = useMemo(
    () =>
      resolvedRestaurantId
        ? `/admin/${encodeURIComponent(resolvedRestaurantId)}/payment`
        : '/admin',
    [resolvedRestaurantId]
  );

  const customerMenuPath = useMemo(
    () => `/restaurant-menu/${encodeURIComponent(resolvedRestaurantId)}`,
    [resolvedRestaurantId]
  );

  const ordersPlatformsPath = useMemo(
    () => `/whatsapp-orders/${encodeURIComponent(resolvedRestaurantId)}`,
    [resolvedRestaurantId]
  );

  const [mounted, setMounted] = useState(false);
  const [accountLang, setAccountLang] = useState<LangCode>('ar');
  const [modalLangTab, setModalLangTab] = useState<LangCode>('ar');
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');

  const [restoSub, setRestoSub] = useState<RestaurantSubscriptionRow | null>(null);
  const [graceModalOpen, setGraceModalOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const [menuDropdownOpen, setMenuDropdownOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [ordersModalOpen, setOrdersModalOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const [restaurantName, setRestaurantName] = useState<string>('');
  const [restaurantLogoUrl, setRestaurantLogoUrl] = useState<string | null>(
    null
  );
  const [currencyCode, setCurrencyCode] = useState<string>('USD');

  const [categories, setCategories] = useState<MenuCategory[]>([]);
  const [items, setItems] = useState<MenuItem[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [deletingImage, setDeletingImage] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<MenuCategory | null>(null);
  const [catTitles, setCatTitles] = useState<TitleI18nMap>(emptyTitles());
  const [catActive, setCatActive] = useState(true);

  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [initialItemImageUrl, setInitialItemImageUrl] = useState<string | null>(
    null
  );
  const [itemCategoryId, setItemCategoryId] = useState<string>('');
  const [itemPrice, setItemPrice] = useState<string>('0');
  const [itemPriceLabel, setItemPriceLabel] = useState<string>('');
  const [itemPrepMinutes, setItemPrepMinutes] = useState<string>(
    String(DEFAULT_PREP_MINUTES)
  );
  const [itemImageUrl, setItemImageUrl] = useState<string | null>(null);
  const [itemAvailable, setItemAvailable] = useState<boolean>(true);
  const [itemTranslations, setItemTranslations] =
    useState<TranslationsMap>(emptyTranslations());

  const rtl = accountLang === 'ar';
  const trUi = UI_TEXT[accountLang] ?? UI_TEXT.en;

  useEffect(() => {
    setMounted(true);
    try {
      const saved =
        (localStorage.getItem('theme') as 'light' | 'dark' | null) ?? 'dark';
      setTheme(saved);
      document.documentElement.classList.toggle('dark', saved === 'dark');
    } catch {
      setTheme('dark');
      document.documentElement.classList.add('dark');
    }
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const prevLang = document.documentElement.lang;
    const prevDir = document.documentElement.dir;

    document.documentElement.lang = accountLang;
    document.documentElement.dir = rtl ? 'rtl' : 'ltr';

    return () => {
      if (prevLang) document.documentElement.lang = prevLang;
      if (prevDir) document.documentElement.dir = prevDir;
    };
  }, [mounted, accountLang, rtl]);

  useEffect(() => {
    if (!menuDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(e.target as Node)
      ) {
        setMenuDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [menuDropdownOpen]);

  useEffect(() => {
    const anyModalOpen =
      qrModalOpen || ordersModalOpen || catModalOpen || itemModalOpen || graceModalOpen;
    if (!anyModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [qrModalOpen, ordersModalOpen, catModalOpen, itemModalOpen, graceModalOpen]);

  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuDropdownOpen(false);
      setQrModalOpen(false);
      setOrdersModalOpen(false);
      setCatModalOpen(false);
      setItemModalOpen(false);
      setGraceModalOpen(false);
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, []);

  const toggleTheme = () => {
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
  };

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((cur) => (cur?.text === text ? null : cur));
    }, 5000);
  }, []);

  const subEval = useMemo(() => {
    const tz = getSafeTimezone(restoSub?.timezone);
    const todayKey = getCalendarDayKeyInTimezone(new Date(), tz);
    const expiresKey = getCalendarDayKeyInTimezone(
      restoSub?.subscription_expires_at,
      tz
    );
    const graceKey = getCalendarDayKeyInTimezone(
      restoSub?.grace_period_started_at,
      tz
    );

    const isLocked = Boolean(todayKey && graceKey && todayKey >= graceKey);
    const isInGrace =
      !isLocked && Boolean(todayKey && expiresKey && todayKey >= expiresKey);

    const daysRemaining =
      todayKey && graceKey
        ? Math.max(
            0,
            Math.round(
              (dayKeyToUtcMs(graceKey) - dayKeyToUtcMs(todayKey)) / MS_PER_DAY
            )
          )
        : null;

    return {
      isLocked,
      isInGrace,
      daysRemaining,
      expiresLabel: formatDateLabel(
        restoSub?.subscription_expires_at,
        accountLang,
        tz
      ),
      graceLabel: formatDateLabel(
        restoSub?.grace_period_started_at,
        accountLang,
        tz
      ),
      status: restoSub?.subscription_status || 'paid',
      hasProof: Boolean(
        restoSub?.payment_proof_url && restoSub.payment_proof_url.trim()
      ),
    };
  }, [restoSub, accountLang]);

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

  const getFullCustomerMenuUrl = useCallback(() => {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}${customerMenuPath}`;
    }
    return customerMenuPath;
  }, [customerMenuPath]);

  const getFullOrdersPlatformsUrl = useCallback(() => {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}${ordersPlatformsPath}`;
    }
    return ordersPlatformsPath;
  }, [ordersPlatformsPath]);

  const closeAllModals = () => {
    setMenuDropdownOpen(false);
    setQrModalOpen(false);
    setOrdersModalOpen(false);
    setCatModalOpen(false);
    setItemModalOpen(false);
  };

  const handleCopyOrdersPlatformsLink = async () => {
    setMenuDropdownOpen(false);
    try {
      await navigator.clipboard.writeText(getFullOrdersPlatformsUrl());
      notify('success', trUi.linkCopiedOrders);
    } catch {
      notify('error', trUi.copyFailed);
    }
  };

  const deleteStorageImageIfExists = useCallback(
    async (url: string | null | undefined) => {
      const storagePath = extractStoragePath(url, STORAGE_BUCKET);
      if (!storagePath) return;
      const supabase = getSupabaseClient();
      if (!supabase) return;
      const { error } = await supabase.storage
        .from(STORAGE_BUCKET)
        .remove([storagePath]);
      if (error) {
        console.warn('Failed to remove image from bucket:', error.message);
      }
    },
    []
  );

  const handleDeleteCurrentItemImage = async () => {
    if (!itemImageUrl || subscriptionLocked) return;
    setDeletingImage(true);
    try {
      await deleteStorageImageIfExists(itemImageUrl);
      if (itemImageUrl === initialItemImageUrl) {
        setInitialItemImageUrl(null);
      }
      setItemImageUrl(null);

      if (editingItem && resolvedRestaurantId) {
        const supabase = getSupabaseClient();
        if (supabase) {
          await supabase
            .from('menu_items')
            .update({
              image_url: null,
              updated_at: new Date().toISOString(),
            })
            .eq('id', editingItem.id);

          setItems((prev) =>
            prev.map((m) =>
              m.id === editingItem.id ? { ...m, image_url: null } : m
            )
          );
        }
      }

      notify('success', trUi.imageDeleted);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || trUi.imageDeleteFailed
      );
    } finally {
      setDeletingImage(false);
    }
  };

  const loadMenuData = useCallback(async () => {
    if (!resolvedRestaurantId) return;
    const supabase = getSupabaseClient();
    if (!supabase) {
      notify('error', 'Supabase is not configured.');
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const [restoRes, catsRes, itemsRes] = await Promise.all([
        supabase
          .from('restaurants')
          .select(
            'name, logo_url, currency_code, preferred_language, timezone, is_active, subscription_status, subscription_expires_at, grace_period_started_at, payment_proof_url'
          )
          .eq('id', resolvedRestaurantId)
          .maybeSingle(),
        supabase
          .from('menu_categories')
          .select('*')
          .eq('restaurant_id', resolvedRestaurantId)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
        supabase
          .from('menu_items')
          .select('*')
          .eq('restaurant_id', resolvedRestaurantId)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
      ]);

      if (restoRes.error) throw restoRes.error;

      const row = (restoRes.data ?? {}) as RestaurantSubscriptionRow;
      setRestoSub(row);

      const restoLang = parseRestaurantLang(row.preferred_language);
      if (restoLang) {
        setAccountLang(restoLang);
        setModalLangTab(restoLang);
      }

      const tz = getSafeTimezone(row.timezone);
      const todayKey = getCalendarDayKeyInTimezone(new Date(), tz);
      const expiresKey = getCalendarDayKeyInTimezone(
        row.subscription_expires_at,
        tz
      );
      const graceKey = getCalendarDayKeyInTimezone(
        row.grace_period_started_at,
        tz
      );
      const isLockedNow = Boolean(todayKey && graceKey && todayKey >= graceKey);
      const isInGraceNow =
        !isLockedNow && Boolean(todayKey && expiresKey && todayKey >= expiresKey);
      setGraceModalOpen(isInGraceNow);

      if (typeof row.name === 'string') {
        setRestaurantName(row.name);
      }
      setRestaurantLogoUrl(
        typeof row.logo_url === 'string' && row.logo_url ? row.logo_url : null
      );
      if (typeof row.currency_code === 'string' && row.currency_code) {
        setCurrencyCode(row.currency_code);
      }

      if (catsRes.error) throw catsRes.error;
      if (itemsRes.error) throw itemsRes.error;

      const parsedCats: MenuCategory[] = (catsRes.data ?? []).map((c) => ({
        id: c.id,
        restaurant_id: c.restaurant_id,
        category_key: c.category_key,
        title_i18n: normalizeTitles(c.title_i18n),
        sort_order: Number(c.sort_order ?? 0),
        is_active: Boolean(c.is_active),
      }));

      const parsedItems: MenuItem[] = (itemsRes.data ?? []).map((m) => ({
        id: m.id,
        restaurant_id: m.restaurant_id,
        category_id: m.category_id,
        category_key: m.category_key,
        price: Number(m.price ?? 0),
        price_label: m.price_label ?? null,
        image_url: m.image_url ?? null,
        preparation_time_minutes: normalizePrepMinutes(
          m.preparation_time_minutes
        ),
        translations: normalizeTranslations(m.translations),
        is_available: Boolean(m.is_available),
        sort_order: Number(m.sort_order ?? 0),
      }));

      setCategories(parsedCats);
      setItems(parsedItems);
      setSelectedCategoryId((prev) =>
        prev && parsedCats.some((c) => c.id === prev)
          ? prev
          : parsedCats[0]?.id ?? ''
      );
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to load menu data.'
      );
    } finally {
      setLoading(false);
    }
  }, [resolvedRestaurantId, notify]);

  useEffect(() => {
    loadMenuData();
  }, [loadMenuData]);

  const getCategoryTitle = useCallback((cat: MenuCategory, lang: LangCode) => {
    const ordered: LangCode[] = [lang, 'en', 'fr', 'es', 'ru', 'ar'];
    for (const k of ordered) {
      if (cat.title_i18n[k]?.trim()) return cat.title_i18n[k].trim();
    }
    return cat.category_key;
  }, []);

  const getItemTranslation = useCallback(
    (item: MenuItem, lang: LangCode): ItemTranslation => {
      const ordered: LangCode[] = [lang, 'en', 'fr', 'es', 'ru', 'ar'];
      let name = '';
      let description = '';
      for (const k of ordered) {
        if (!name && item.translations[k]?.name?.trim()) {
          name = item.translations[k].name.trim();
        }
        if (!description && item.translations[k]?.description?.trim()) {
          description = item.translations[k].description.trim();
        }
      }
      return {
        name,
        badge: item.translations[lang]?.badge || '',
        description,
      };
    },
    []
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      const matchesCat =
        !selectedCategoryId || item.category_id === selectedCategoryId;
      if (!matchesCat) return false;
      if (!q) return true;

      const tr = getItemTranslation(item, accountLang);
      const anyMatch = Object.values(item.translations).some(
        (entry) =>
          entry.name.toLowerCase().includes(q) ||
          entry.description.toLowerCase().includes(q)
      );
      return (
        anyMatch ||
        tr.name.toLowerCase().includes(q) ||
        item.category_key.toLowerCase().includes(q)
      );
    });
  }, [items, selectedCategoryId, searchQuery, accountLang, getItemTranslation]);

  const openNewCategoryModal = () => {
    if (subscriptionLocked) return;
    setFeedback(null);
    closeAllModals();
    setEditingCat(null);
    setCatTitles(emptyTitles());
    setCatActive(true);
    setCatModalOpen(true);
  };

  const openEditCategoryModal = (cat: MenuCategory) => {
    if (subscriptionLocked) return;
    setFeedback(null);
    closeAllModals();
    setEditingCat(cat);
    setCatTitles({ ...cat.title_i18n });
    setCatActive(cat.is_active);
    setCatModalOpen(true);
  };

  const saveCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || subscriptionLocked) return;

    const supabase = getSupabaseClient();
    if (!supabase || !resolvedRestaurantId) {
      notify('error', 'Supabase or restaurant_id is missing.');
      return;
    }

    const sourceTitle =
      catTitles[accountLang]?.trim() ||
      SUPPORTED_LANGS.map((l) => catTitles[l]?.trim()).find(Boolean) ||
      '';

    if (!sourceTitle) {
      notify('error', trUi.enterCategoryTitle);
      return;
    }

    setSaving(true);
    try {
      if (editingCat) {
        const { data: updatedCat, error } = await supabase
          .from('menu_categories')
          .update({ title_i18n: catTitles, is_active: catActive })
          .eq('id', editingCat.id)
          .select('id')
          .maybeSingle();

        if (error) throw error;
        if (!updatedCat) throw new Error(trUi.rlsCategoryError);
        notify('success', trUi.categoryUpdated);
      } else {
        const nextOrder =
          categories.length > 0
            ? Math.max(...categories.map((c) => c.sort_order)) + 1
            : 0;
        const finalKey = `${slugifyKey(sourceTitle)}_${Date.now().toString(36)}`;

        const { data: inserted, error } = await supabase
          .from('menu_categories')
          .insert({
            restaurant_id: resolvedRestaurantId,
            category_key: finalKey,
            title_i18n: catTitles,
            sort_order: nextOrder,
            is_active: catActive,
          })
          .select()
          .single();

        if (error) throw error;
        if (inserted) setSelectedCategoryId(inserted.id);
        notify('success', trUi.categorySaved);
      }

      setCatModalOpen(false);
      await loadMenuData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to save category.'
      );
    } finally {
      setSaving(false);
    }
  };

  const moveCategory = async (index: number, direction: -1 | 1) => {
    if (subscriptionLocked) return;
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const reordered = [...categories];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIndex, 0, moved);

    const updated = reordered.map((c, idx) => ({ ...c, sort_order: idx }));
    setCategories(updated);

    try {
      for (const c of updated) {
        const { error } = await supabase
          .from('menu_categories')
          .update({ sort_order: c.sort_order })
          .eq('id', c.id);
        if (error) throw error;
      }
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to reorder category.'
      );
      await loadMenuData();
    }
  };

  const toggleCategoryActive = async (cat: MenuCategory) => {
    if (subscriptionLocked) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const nextVal = !cat.is_active;
    setCategories((prev) =>
      prev.map((c) => (c.id === cat.id ? { ...c, is_active: nextVal } : c))
    );
    const { error } = await supabase
      .from('menu_categories')
      .update({ is_active: nextVal })
      .eq('id', cat.id);
    if (error) {
      notify('error', error.message);
      await loadMenuData();
    }
  };

  const deleteCategory = async (cat: MenuCategory) => {
    if (subscriptionLocked) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('menu_categories')
        .delete()
        .eq('id', cat.id);
      if (error) throw error;
      if (selectedCategoryId === cat.id) setSelectedCategoryId('');
      notify('success', trUi.categoryDeleted);
      await loadMenuData();
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to delete category.'
      );
    } finally {
      setSaving(false);
    }
  };

  const openNewItemModal = () => {
    if (subscriptionLocked) return;
    setFeedback(null);
    closeAllModals();
    const defaultCat =
      categories.find((c) => c.id === selectedCategoryId) ?? categories[0];
    setEditingItem(null);
    setInitialItemImageUrl(null);
    setModalLangTab(accountLang);
    setItemCategoryId(defaultCat?.id ?? '');
    setItemPrice('0');
    setItemPriceLabel('');
    setItemPrepMinutes(String(DEFAULT_PREP_MINUTES));
    setItemImageUrl(null);
    setItemAvailable(true);
    setItemTranslations(emptyTranslations());
    setItemModalOpen(true);
  };

  const openEditItemModal = (item: MenuItem) => {
    if (subscriptionLocked) return;
    setFeedback(null);
    closeAllModals();
    setEditingItem(item);
    setInitialItemImageUrl(item.image_url ?? null);
    setModalLangTab(accountLang);
    setItemCategoryId(item.category_id ?? '');
    setItemPrice(String(item.price ?? 0));
    setItemPriceLabel(item.price_label ?? '');
    setItemPrepMinutes(
      String(normalizePrepMinutes(item.preparation_time_minutes))
    );
    setItemImageUrl(item.image_url ?? null);
    setItemAvailable(item.is_available);
    setItemTranslations(normalizeTranslations(item.translations));
    setItemModalOpen(true);
  };

  const saveItem = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || subscriptionLocked) return;

    const supabase = getSupabaseClient();
    const targetRestaurantId =
      editingItem?.restaurant_id || resolvedRestaurantId;
    if (!supabase || !targetRestaurantId) {
      notify('error', 'Supabase or restaurant_id is missing.');
      return;
    }

    const normalizedTr = normalizeTranslations(itemTranslations);
    const hasAnyName = SUPPORTED_LANGS.some(
      (l) => normalizedTr[l]?.name?.trim().length > 0
    );
    if (!hasAnyName) {
      notify('error', trUi.enterItemName);
      return;
    }

    const chosenCat = categories.find((c) => c.id === itemCategoryId) ?? null;
    const fallbackKey =
      chosenCat?.category_key ||
      editingItem?.category_key ||
      categories.find((c) => c.id === selectedCategoryId)?.category_key ||
      categories[0]?.category_key ||
      'general';

    const parsedNum = Number(itemPrice);
    const numericPrice = Number.isFinite(parsedNum)
      ? Math.max(0, Number(parsedNum.toFixed(2)))
      : 0;
    const prepMinutes = normalizePrepMinutes(itemPrepMinutes);
    const nextImageUrl = itemImageUrl?.trim() || null;

    setSaving(true);
    try {
      if (editingItem) {
        const updatePayload = {
          category_id: chosenCat ? chosenCat.id : null,
          category_key: fallbackKey,
          price: numericPrice,
          price_label: itemPriceLabel.trim() || null,
          image_url: nextImageUrl,
          preparation_time_minutes: prepMinutes,
          translations: normalizedTr,
          is_available: itemAvailable,
          updated_at: new Date().toISOString(),
        };

        const { data: updatedRow, error } = await supabase
          .from('menu_items')
          .update(updatePayload)
          .eq('id', editingItem.id)
          .select()
          .maybeSingle();

        if (error) throw error;
        if (!updatedRow) throw new Error(trUi.rlsItemError);

        if (initialItemImageUrl && initialItemImageUrl !== nextImageUrl) {
          await deleteStorageImageIfExists(initialItemImageUrl);
        }

        setItems((prev) =>
          prev.map((m) =>
            m.id === editingItem.id
              ? {
                  ...m,
                  ...updatePayload,
                  translations: normalizeTranslations(updatePayload.translations),
                }
              : m
          )
        );
        notify('success', trUi.itemUpdated);
      } else {
        const nextOrder =
          items.length > 0 ? Math.max(...items.map((m) => m.sort_order)) + 1 : 0;

        const { data: inserted, error } = await supabase
          .from('menu_items')
          .insert({
            restaurant_id: targetRestaurantId,
            category_id: chosenCat ? chosenCat.id : null,
            category_key: fallbackKey,
            price: numericPrice,
            price_label: itemPriceLabel.trim() || null,
            image_url: nextImageUrl,
            preparation_time_minutes: prepMinutes,
            translations: normalizedTr,
            is_available: itemAvailable,
            sort_order: nextOrder,
          })
          .select()
          .single();

        if (error) throw error;
        if (inserted) {
          setItems((prev) => [
            ...prev,
            {
              id: inserted.id,
              restaurant_id: inserted.restaurant_id,
              category_id: inserted.category_id,
              category_key: inserted.category_key,
              price: Number(inserted.price ?? 0),
              price_label: inserted.price_label ?? null,
              image_url: inserted.image_url ?? null,
              preparation_time_minutes: normalizePrepMinutes(
                inserted.preparation_time_minutes
              ),
              translations: normalizeTranslations(inserted.translations),
              is_available: Boolean(inserted.is_available),
              sort_order: Number(inserted.sort_order ?? 0),
            },
          ]);
        }
        notify('success', trUi.itemSaved);
      }

      setItemModalOpen(false);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to save menu item.'
      );
    } finally {
      setSaving(false);
    }
  };

  const toggleItemAvailable = async (item: MenuItem) => {
    if (subscriptionLocked) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const nextVal = !item.is_available;
    setItems((prev) =>
      prev.map((m) => (m.id === item.id ? { ...m, is_available: nextVal } : m))
    );
    const { error } = await supabase
      .from('menu_items')
      .update({
        is_available: nextVal,
        updated_at: new Date().toISOString(),
      })
      .eq('id', item.id);
    if (error) {
      notify('error', error.message);
      await loadMenuData();
    }
  };

  const deleteItem = async (item: MenuItem) => {
    if (subscriptionLocked) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('menu_items')
        .delete()
        .eq('id', item.id);
      if (error) throw error;

      await deleteStorageImageIfExists(item.image_url);
      setItems((prev) => prev.filter((m) => m.id !== item.id));
      notify('success', trUi.itemDeleted);
    } catch (err) {
      notify(
        'error',
        (err as { message?: string })?.message || 'Failed to delete item.'
      );
    } finally {
      setSaving(false);
    }
  };

  const displayRestaurantName = restaurantName.trim() || resolvedRestaurantId;
  const graceSubtitleText = trUi.graceSubtitle
    .replace('{expiresDate}', subEval.expiresLabel || '—')
    .replace('{graceDate}', subEval.graceLabel || '—');

  return (
    <div
      dir={mounted && rtl ? 'rtl' : 'ltr'}
      suppressHydrationWarning
      className="bg-[rgb(var(--bg))] text-[rgb(var(--fg))] min-h-dvh w-full max-w-full overflow-x-clip"
    >
      {subscriptionLocked ? (
        <main className="max-w-2xl mx-auto px-3 sm:px-6 py-10 sm:py-16">
          <section
            role="alert"
            className="rounded-3xl border border-rose-500/35 bg-[rgb(var(--panel))] p-6 sm:p-8 shadow-2xl space-y-6"
          >
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center shrink-0">
                <Lock className="w-6 h-6 text-rose-400" aria-hidden />
              </div>
              <div className="space-y-1.5 min-w-0">
                <h1 className="text-lg sm:text-2xl font-black text-rose-400">
                  {trUi.lockedTitle}
                </h1>
                <p className="text-xs sm:text-sm text-[rgb(var(--muted))] leading-relaxed">
                  {trUi.lockedSubtitle}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5">
                <span className="block text-[rgb(var(--muted))] font-bold mb-1">
                  {trUi.lockedReasonLabel}
                </span>
                <span className="font-black text-rose-400 uppercase">
                  {subEval.status}
                </span>
              </div>
              <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5">
                <span className="block text-[rgb(var(--muted))] font-bold mb-1">
                  {trUi.lockedGraceDateLabel}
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
                  <span>{trUi.lockedProofStepTitle}</span>
                </div>
                {subEval.hasProof && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold">
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden />
                    {trUi.proofUploadedBadge}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-[rgb(var(--muted))] leading-relaxed">
                {trUi.lockedProofStepBody}
              </p>
            </div>

            <div className="pt-1 flex flex-col sm:flex-row gap-3">
              <Link
                href={paymentHref}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3.5 px-5 text-sm shadow-lg shadow-indigo-600/30 transition"
              >
                <CreditCard className="w-4 h-4 shrink-0" aria-hidden />
                <span>{trUi.openPaymentPageBtn}</span>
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
                <span>{loggingOut ? trUi.loggingOut : trUi.logout}</span>
              </button>
            </div>
          </section>
        </main>
      ) : (
        <>
          <header className="sticky top-0 z-30 border-b border-[rgb(var(--line)/0.08)] bg-[rgb(var(--bg)/0.92)] backdrop-blur-xl">
            <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 h-14 sm:h-20 flex items-center justify-between gap-2 min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => router.push(`/admin/${resolvedRestaurantId}`)}
                  className="inline-flex items-center gap-1 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-2.5 sm:px-3 py-2 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <ArrowLeft
                    className="w-4 h-4 rtl:rotate-180 shrink-0"
                    aria-hidden
                  />
                  <span className="hidden sm:inline">{trUi.back}</span>
                </button>

                {restaurantLogoUrl ? (
                  <img
                    src={restaurantLogoUrl}
                    alt={displayRestaurantName}
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl object-cover border border-[rgb(var(--line)/0.12)] shadow-sm shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl sm:rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] flex items-center justify-center shrink-0">
                    <ImageIcon
                      className="w-4 h-4 text-[rgb(var(--muted))]"
                      aria-hidden
                    />
                  </div>
                )}

                <div className="min-w-0 leading-[1.25]">
                  <h1 className="text-xs sm:text-base font-black truncate max-w-[105px] sm:max-w-[260px]">
                    {displayRestaurantName}
                  </h1>
                  <p className="text-[10px] text-[rgb(var(--muted))] font-semibold truncate">
                    {trUi.menuBuilder}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 sm:gap-2 shrink-0">
                {subEval.isInGrace && subEval.daysRemaining !== null && (
                  <button
                    type="button"
                    onClick={() => setGraceModalOpen(true)}
                    className="flex items-center gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[11px] sm:text-xs font-black shrink-0 animate-pulse cursor-pointer"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                    <span className="tabular-nums">
                      {trUi.lockedPageInPrefix} {subEval.daysRemaining}{' '}
                      {trUi.lockedPageInSuffix}
                    </span>
                  </button>
                )}

                <div className="relative" ref={dropdownRef}>
                  <button
                    type="button"
                    onClick={() => setMenuDropdownOpen((prev) => !prev)}
                    aria-label={trUi.customerQrMenu}
                    aria-expanded={menuDropdownOpen}
                    className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] hover:border-indigo-500/40 transition cursor-pointer shrink-0"
                  >
                    <QrCode className="w-4 h-4" aria-hidden />
                  </button>

                  {menuDropdownOpen && (
                    <div
                      role="menu"
                      className="absolute end-0 mt-2 w-60 rounded-2xl bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] shadow-2xl p-1.5 z-50 space-y-1"
                    >
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeAllModals();
                          setOrdersModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-start hover:bg-[rgb(var(--panel-2))] transition cursor-pointer"
                      >
                        <ShoppingBag
                          className="w-4 h-4 text-indigo-500 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">{trUi.ordersPlatforms}</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeAllModals();
                          setQrModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold text-start hover:bg-[rgb(var(--panel-2))] transition cursor-pointer"
                      >
                        <QrCode
                          className="w-4 h-4 text-emerald-500 shrink-0"
                          aria-hidden
                        />
                        <span className="truncate">{trUi.customerQrMenu}</span>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={trUi.toggleTheme}
                  className="w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] text-[rgb(var(--muted))] hover:text-[rgb(var(--fg))] transition cursor-pointer shrink-0"
                >
                  {theme === 'dark' ? (
                    <Sun className="w-4 h-4" aria-hidden />
                  ) : (
                    <Moon className="w-4 h-4" aria-hidden />
                  )}
                </button>

                <button
                  type="button"
                  onClick={openNewCategoryModal}
                  className="hidden sm:inline-flex items-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 px-3.5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer shrink-0"
                >
                  <Layers className="w-4 h-4 text-indigo-500" aria-hidden />
                  <span>{trUi.addCategory}</span>
                </button>

                <button
                  type="button"
                  onClick={openNewItemModal}
                  className="inline-flex items-center gap-1 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white px-2.5 sm:px-3.5 py-2 sm:py-2.5 rounded-xl text-xs font-black shadow-lg shadow-indigo-600/25 transition cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4 shrink-0" aria-hidden />
                  <span>{trUi.addItem}</span>
                </button>
              </div>
            </div>
          </header>

          <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-6 space-y-4 sm:space-y-5">
            {!itemModalOpen && !catModalOpen && (
              <FeedbackBanner feedback={feedback} />
            )}

            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 sm:p-3.5 min-w-0">
                <div className="text-[10px] sm:text-[11px] font-bold text-[rgb(var(--muted))] truncate">
                  {trUi.categories}
                </div>
                <div className="text-lg sm:text-2xl font-black mt-0.5 tabular-nums">
                  {categories.length}
                </div>
              </div>
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 sm:p-3.5 min-w-0">
                <div className="text-[10px] sm:text-[11px] font-bold text-[rgb(var(--muted))] truncate">
                  {trUi.totalItems}
                </div>
                <div className="text-lg sm:text-2xl font-black mt-0.5 tabular-nums">
                  {items.length}
                </div>
              </div>
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 sm:p-3.5 min-w-0">
                <div className="text-[10px] sm:text-[11px] font-bold text-[rgb(var(--muted))] truncate">
                  {trUi.availableCount}
                </div>
                <div className="text-lg sm:text-2xl font-black text-emerald-500 mt-0.5 tabular-nums">
                  {items.filter((i) => i.is_available).length}
                </div>
              </div>
            </div>

            <div className="flex sm:hidden gap-2">
              <button
                type="button"
                onClick={openNewCategoryModal}
                className="flex-1 inline-flex items-center justify-center gap-1.5 bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] py-2.5 rounded-xl text-xs font-bold cursor-pointer"
              >
                <Layers
                  className="w-4 h-4 text-indigo-500 shrink-0"
                  aria-hidden
                />
                <span>{trUi.addCategory}</span>
              </button>
            </div>

            {loading ? (
              <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-12 flex items-center justify-center gap-3 text-sm font-bold text-[rgb(var(--muted))]">
                <Loader2
                  className="w-5 h-5 animate-spin text-indigo-500"
                  aria-hidden
                />
                <span>{trUi.loadingMenu}</span>
              </div>
            ) : (
              <div className="space-y-4 sm:space-y-5">
                <section className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-3.5 sm:p-4 space-y-3">
                  <h2 className="text-xs sm:text-sm font-black flex items-center gap-2">
                    <Layers
                      className="w-4 h-4 text-indigo-500 shrink-0"
                      aria-hidden
                    />
                    <span>{trUi.categories}</span>
                  </h2>

                  {categories.length === 0 ? (
                    <p className="text-xs text-[rgb(var(--muted))] py-3 text-center">
                      {trUi.noCategories}
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {categories.map((cat, idx) => {
                        const count = items.filter(
                          (i) => i.category_id === cat.id
                        ).length;
                        const active = selectedCategoryId === cat.id;
                        return (
                          <div
                            key={cat.id}
                            className={`rounded-2xl border p-2.5 transition flex flex-col justify-between gap-2 min-w-0 ${
                              active
                                ? 'bg-indigo-500/10 border-indigo-500/40'
                                : 'bg-[rgb(var(--panel-2))] border-[rgb(var(--line)/0.08)]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2 min-w-0">
                              <button
                                type="button"
                                onClick={() => setSelectedCategoryId(cat.id)}
                                className="flex-1 text-start min-w-0 cursor-pointer"
                              >
                                <div className="text-xs font-black truncate">
                                  {getCategoryTitle(cat, accountLang)}
                                </div>
                                <div className="text-[10px] text-[rgb(var(--muted))] truncate">
                                  {count} {trUi.itemsLabel}
                                </div>
                              </button>

                              <button
                                type="button"
                                onClick={() => toggleCategoryActive(cat)}
                                className={`px-2 py-0.5 rounded-lg text-[10px] font-bold cursor-pointer shrink-0 ${
                                  cat.is_active
                                    ? 'bg-emerald-500/15 text-emerald-500'
                                    : 'bg-[rgb(var(--panel))] text-[rgb(var(--muted))]'
                                }`}
                              >
                                {cat.is_active ? trUi.active : trUi.hidden}
                              </button>
                            </div>

                            <div className="flex items-center justify-end gap-1 pt-1.5 border-t border-[rgb(var(--line)/0.06)]">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() => moveCategory(idx, -1)}
                                aria-label="Move category up"
                                className="p-1 rounded-lg hover:bg-[rgb(var(--panel))] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" aria-hidden />
                              </button>
                              <button
                                type="button"
                                disabled={idx === categories.length - 1}
                                onClick={() => moveCategory(idx, 1)}
                                aria-label="Move category down"
                                className="p-1 rounded-lg hover:bg-[rgb(var(--panel))] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown
                                  className="w-3.5 h-3.5"
                                  aria-hidden
                                />
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditCategoryModal(cat)}
                                aria-label="Edit category"
                                className="p-1 rounded-lg hover:bg-[rgb(var(--panel))] text-indigo-500 cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden />
                              </button>
                              <button
                                type="button"
                                onClick={() => deleteCategory(cat)}
                                aria-label="Delete category"
                                className="p-1 rounded-lg hover:bg-[rgb(var(--panel))] text-rose-500 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="space-y-3 min-w-0">
                  <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-2.5 sm:p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <div className="relative flex-1 min-w-0">
                      <Search
                        className="w-4 h-4 opacity-50 absolute start-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden
                      />
                      <input
                        type="search"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={trUi.searchPlaceholder}
                        className={`${inputCls} ps-10`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={openNewItemModal}
                      className="inline-flex items-center justify-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2.5 rounded-xl text-xs font-black transition cursor-pointer shrink-0"
                    >
                      <Plus className="w-4 h-4 shrink-0" aria-hidden />
                      <span>{trUi.addItem}</span>
                    </button>
                  </div>

                  {filteredItems.length === 0 ? (
                    <div className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-3xl p-10 text-center space-y-2.5">
                      <UtensilsCrossed
                        className="w-8 h-8 text-indigo-500 mx-auto"
                        aria-hidden
                      />
                      <p className="text-sm font-bold text-[rgb(var(--muted))]">
                        {trUi.noItemsInView}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {filteredItems.map((item) => {
                        const tr = getItemTranslation(item, accountLang);
                        const catObj = categories.find(
                          (c) => c.id === item.category_id
                        );
                        const catLabel = catObj
                          ? getCategoryTitle(catObj, accountLang)
                          : item.category_key;
                        const prepMins = normalizePrepMinutes(
                          item.preparation_time_minutes
                        );

                        return (
                          <article
                            key={item.id}
                            className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.1)] rounded-2xl p-3 flex flex-col justify-between gap-2.5 min-w-0"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              {item.image_url ? (
                                <img
                                  src={item.image_url}
                                  alt={tr.name}
                                  className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl object-cover border border-[rgb(var(--line)/0.1)] shrink-0"
                                />
                              ) : (
                                <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] flex items-center justify-center shrink-0">
                                  <ImageIcon
                                    className="w-5 h-5 text-[rgb(var(--muted))]"
                                    aria-hidden
                                  />
                                </div>
                              )}

                              <div className="flex-1 min-w-0">
                                <h3 className="text-xs sm:text-sm font-black truncate">
                                  {tr.name}
                                </h3>
                                <div className="flex items-center gap-1.5 flex-wrap text-[10px] text-[rgb(var(--muted))] mt-0.5">
                                  <span className="truncate">{catLabel}</span>
                                  <span className="inline-flex items-center gap-0.5 font-bold text-amber-500 tabular-nums shrink-0">
                                    <Clock className="w-3 h-3" aria-hidden />
                                    {prepMins} {trUi.minutesShort}
                                  </span>
                                </div>
                                {tr.description && (
                                  <p className="text-[11px] text-[rgb(var(--muted))] mt-1 line-clamp-2 leading-[1.45]">
                                    {tr.description}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-[rgb(var(--line)/0.08)] min-w-0">
                              <div className="flex items-baseline gap-1 min-w-0">
                                <span className="text-xs sm:text-sm font-black text-indigo-500 tabular-nums shrink-0">
                                  {Number(item.price).toFixed(2)}{' '}
                                  {currencyCode}
                                </span>
                                {item.price_label && (
                                  <span className="text-[10px] font-bold text-[rgb(var(--muted))] truncate">
                                    ({item.price_label})
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => toggleItemAvailable(item)}
                                  className={`px-2 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                                    item.is_available
                                      ? 'bg-emerald-500/15 text-emerald-500'
                                      : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
                                  }`}
                                >
                                  {item.is_available
                                    ? trUi.available
                                    : trUi.unavailable}
                                </button>

                                <button
                                  type="button"
                                  onClick={() => openEditItemModal(item)}
                                  aria-label="Edit item"
                                  className="p-1.5 rounded-lg bg-[rgb(var(--panel-2))] hover:text-indigo-500 transition cursor-pointer"
                                >
                                  <Pencil
                                    className="w-3.5 h-3.5"
                                    aria-hidden
                                  />
                                </button>

                                <button
                                  type="button"
                                  onClick={() => deleteItem(item)}
                                  aria-label="Delete item"
                                  className="p-1.5 rounded-lg bg-[rgb(var(--panel-2))] hover:text-rose-500 transition cursor-pointer"
                                >
                                  <Trash2
                                    className="w-3.5 h-3.5"
                                    aria-hidden
                                  />
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}
          </main>

          {/* GRACE PERIOD MODAL */}
          {graceModalOpen && (
            <div
              role="dialog"
              aria-modal="true"
              onClick={() => setGraceModalOpen(false)}
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-md rounded-3xl border border-amber-400/35 bg-[rgb(var(--panel))] p-5 sm:p-6 shadow-2xl space-y-4"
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
                      {trUi.graceTitle}
                    </h2>
                  </div>
                  <button
                    type="button"
                    aria-label={trUi.close}
                    onClick={() => setGraceModalOpen(false)}
                    className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs sm:text-sm text-[rgb(var(--muted))] leading-relaxed">
                  {graceSubtitleText}
                </p>

                <div className="rounded-2xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.1)] p-3.5 space-y-2 text-xs">
                  {subEval.expiresLabel && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[rgb(var(--muted))] font-bold">
                        {trUi.graceExpiresLabel}
                      </span>
                      <span className="font-black tabular-nums">
                        {subEval.expiresLabel}
                      </span>
                    </div>
                  )}
                  {subEval.graceLabel && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-amber-300 font-bold">
                        {trUi.graceEndsLabel}
                      </span>
                      <span className="font-black text-amber-300 tabular-nums">
                        {subEval.graceLabel}
                      </span>
                    </div>
                  )}
                  {subEval.daysRemaining !== null && (
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[rgb(var(--muted))] font-bold">
                        {trUi.graceDaysLeftLabel}
                      </span>
                      <span className="font-black tabular-nums">
                        {subEval.daysRemaining} {trUi.lockedPageInSuffix}
                      </span>
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-rose-500/10 border border-rose-500/25 p-3 text-xs text-rose-300 leading-relaxed font-semibold">
                  {trUi.graceWarningNote}
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <Link
                    href={paymentHref}
                    className="flex-1 inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-black py-3 px-4 text-xs sm:text-sm transition"
                  >
                    <CreditCard className="w-4 h-4 shrink-0" aria-hidden />
                    <span>{trUi.goToPaymentBtn}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setGraceModalOpen(false)}
                    className="rounded-2xl bg-white/10 hover:bg-white/15 font-bold py-3 px-4 text-xs sm:text-sm transition cursor-pointer"
                  >
                    {trUi.continueBtn}
                  </button>
                </div>
              </div>
            </div>
          )}

          {ordersModalOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
              onClick={() => setOrdersModalOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                onClick={(e) => e.stopPropagation()}
                className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-sm w-full p-5 sm:p-6 relative shadow-2xl space-y-4 max-h-[90dvh] overflow-y-auto"
              >
                <button
                  type="button"
                  onClick={() => setOrdersModalOpen(false)}
                  aria-label={trUi.close}
                  className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>

                <div className="space-y-1 pe-8">
                  <h3 className="text-base font-black">
                    {trUi.ordersPlatforms}
                  </h3>
                  <p className="text-[11px] text-[rgb(var(--muted))] font-mono break-all">
                    {getFullOrdersPlatformsUrl()}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={handleCopyOrdersPlatformsLink}
                    className="inline-flex items-center justify-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer"
                  >
                    <Copy
                      className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">{trUi.copyLink}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOrdersModalOpen(false);
                      router.push(ordersPlatformsPath);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-2.5 rounded-xl text-xs font-black transition cursor-pointer"
                  >
                    <ExternalLink
                      className="w-3.5 h-3.5 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">{trUi.openPlatform}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {qrModalOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
              onClick={() => setQrModalOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                onClick={(e) => e.stopPropagation()}
                className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-sm w-full p-5 sm:p-7 relative shadow-2xl text-center space-y-4 max-h-[90dvh] overflow-y-auto"
              >
                <button
                  type="button"
                  onClick={() => setQrModalOpen(false)}
                  aria-label={trUi.close}
                  className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>

                <div className="space-y-1 pe-6">
                  <h3 className="text-base sm:text-lg font-black">
                    {trUi.customerMenu}
                  </h3>
                  <p className="text-[11px] text-[rgb(var(--muted))] font-mono break-all">
                    {getFullCustomerMenuUrl()}
                  </p>
                </div>

                <div className="flex justify-center">
                  <RealQrCodeBox value={getFullCustomerMenuUrl()} />
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(
                          getFullCustomerMenuUrl()
                        );
                        notify('success', trUi.linkCopiedMenu);
                      } catch {
                        notify('error', trUi.copyFailed);
                      }
                    }}
                    className="inline-flex items-center justify-center gap-1.5 bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.12)] hover:border-indigo-500/40 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer"
                  >
                    <Copy
                      className="w-3.5 h-3.5 text-indigo-500 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">{trUi.copyLink}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      window.open(
                        customerMenuPath,
                        '_blank',
                        'noopener,noreferrer'
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white py-2.5 rounded-xl text-xs font-black transition cursor-pointer"
                  >
                    <ExternalLink
                      className="w-3.5 h-3.5 shrink-0"
                      aria-hidden
                    />
                    <span className="truncate">{trUi.openMenu}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {catModalOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
              onClick={() => setCatModalOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                onClick={(e) => e.stopPropagation()}
                className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-lg w-full p-5 sm:p-7 relative shadow-2xl max-h-[90dvh] overflow-y-auto"
              >
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  aria-label={trUi.close}
                  className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>

                <h3 className="text-base sm:text-lg font-black mb-4 pe-8">
                  {editingCat ? trUi.editCategory : trUi.newCategory}
                </h3>

                <FeedbackBanner feedback={feedback} className="mb-4" />

                <form onSubmit={saveCategory} noValidate className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-[rgb(var(--panel-2)/0.5)] border border-[rgb(var(--line)/0.08)]">
                    <div className="min-w-0">
                      <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                        {trUi.restaurantName}
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={displayRestaurantName}
                        className={readOnlyInputCls}
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                        Restaurant ID
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={resolvedRestaurantId}
                        className={readOnlyInputCls}
                      />
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))]">
                      {trUi.categoryTitles}
                    </label>

                    {LANGS.map((l) => (
                      <div
                        key={l.code}
                        className="flex items-center gap-2 min-w-0"
                      >
                        <span className="w-9 text-center text-[11px] font-black bg-[rgb(var(--panel-2))] py-2 rounded-lg shrink-0">
                          {l.short}
                        </span>
                        <input
                          value={catTitles[l.code]}
                          onChange={(e) =>
                            setCatTitles((prev) => ({
                              ...prev,
                              [l.code]: e.target.value,
                            }))
                          }
                          placeholder={l.label}
                          className={inputCls}
                        />
                      </div>
                    ))}
                  </div>

                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={catActive}
                      onChange={(e) => setCatActive(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    <span>{trUi.categoryActive}</span>
                  </label>

                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {saving && (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                    )}
                    <span>{trUi.saveCategory}</span>
                  </button>
                </form>
              </div>
            </div>
          )}

          {itemModalOpen && (
            <div
              className="fixed inset-0 z-50 bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-4"
              onClick={() => setItemModalOpen(false)}
            >
              <div
                role="dialog"
                aria-modal="true"
                onClick={(e) => e.stopPropagation()}
                className="bg-[rgb(var(--panel))] border border-[rgb(var(--line)/0.12)] rounded-3xl max-w-xl w-full p-5 sm:p-7 relative shadow-2xl max-h-[90dvh] overflow-y-auto"
              >
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  aria-label={trUi.close}
                  className="absolute top-4 end-4 w-8 h-8 rounded-full bg-[rgb(var(--panel-2))] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden />
                </button>

                <h3 className="text-base sm:text-lg font-black mb-4 pe-8">
                  {editingItem ? trUi.editItem : trUi.newItem}
                </h3>

                <FeedbackBanner feedback={feedback} className="mb-4" />

                <form onSubmit={saveItem} noValidate className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-[rgb(var(--panel-2)/0.5)] border border-[rgb(var(--line)/0.08)]">
                    <div className="min-w-0">
                      <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                        {trUi.restaurantName}
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={displayRestaurantName}
                        className={readOnlyInputCls}
                      />
                    </div>
                    <div className="min-w-0">
                      <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                        Restaurant ID
                      </label>
                      <input
                        type="text"
                        readOnly
                        value={
                          editingItem?.restaurant_id || resolvedRestaurantId
                        }
                        className={readOnlyInputCls}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                        {trUi.category}
                      </label>
                      <select
                        value={itemCategoryId}
                        onChange={(e) => setItemCategoryId(e.target.value)}
                        className={inputCls}
                      >
                        <option value="">{trUi.noCategory}</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {getCategoryTitle(c, accountLang)}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="min-w-0">
                      <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                        {trUi.price} ({currencyCode})
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={itemPrice}
                        onChange={(e) => setItemPrice(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="min-w-0">
                      <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                        {trUi.priceLabel}
                      </label>
                      <input
                        value={itemPriceLabel}
                        onChange={(e) => setItemPriceLabel(e.target.value)}
                        className={inputCls}
                      />
                    </div>

                    <div className="min-w-0">
                      <label className="flex items-center gap-1.5 text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                        <Clock
                          className="w-3.5 h-3.5 text-amber-500 shrink-0"
                          aria-hidden
                        />
                        <span>{trUi.prepTime}</span>
                      </label>
                      <div className="relative flex items-center">
                        <input
                          type="number"
                          step="1"
                          min="0"
                          max="1440"
                          value={itemPrepMinutes}
                          onChange={(e) => setItemPrepMinutes(e.target.value)}
                          className={`${inputCls} pe-14 tabular-nums`}
                        />
                        <span className="pointer-events-none absolute end-3 text-[11px] font-black text-[rgb(var(--muted))]">
                          {trUi.minutesFull}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1.5">
                      {trUi.itemPhoto}
                    </label>
                    <div className="flex items-center gap-3 flex-wrap">
                      <MenuImageUploader
                        restaurantId={
                          editingItem?.restaurant_id || resolvedRestaurantId
                        }
                        currentImageUrl={itemImageUrl}
                        onImageChange={setItemImageUrl}
                        rtl={rtl}
                        bucket={STORAGE_BUCKET}
                        folder={STORAGE_FOLDER}
                      />
                      {itemImageUrl && (
                        <button
                          type="button"
                          disabled={deletingImage}
                          onClick={handleDeleteCurrentItemImage}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-500 bg-rose-500/10 hover:bg-rose-500/15 transition cursor-pointer disabled:opacity-60"
                        >
                          {deletingImage ? (
                            <Loader2
                              className="w-3.5 h-3.5 animate-spin"
                              aria-hidden
                            />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" aria-hidden />
                          )}
                          <span>{trUi.deletePhoto}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-3 pt-2 border-t border-[rgb(var(--line)/0.08)]">
                    <div className="flex items-center justify-end gap-1 flex-wrap">
                      {LANGS.map((l) => (
                        <button
                          key={l.code}
                          type="button"
                          onClick={() => setModalLangTab(l.code)}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black cursor-pointer ${
                            modalLangTab === l.code
                              ? 'bg-indigo-600 text-white'
                              : 'bg-[rgb(var(--panel-2))] text-[rgb(var(--muted))]'
                          }`}
                        >
                          {l.short}
                        </button>
                      ))}
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                        {trUi.name} ({modalLangTab.toUpperCase()})
                      </label>
                      <input
                        value={itemTranslations[modalLangTab].name}
                        onChange={(e) =>
                          setItemTranslations((prev) => ({
                            ...prev,
                            [modalLangTab]: {
                              ...prev[modalLangTab],
                              name: e.target.value,
                            },
                          }))
                        }
                        className={inputCls}
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[rgb(var(--muted))] mb-1">
                        {trUi.description} ({modalLangTab.toUpperCase()})
                      </label>
                      <textarea
                        rows={2}
                        value={itemTranslations[modalLangTab].description}
                        onChange={(e) =>
                          setItemTranslations((prev) => ({
                            ...prev,
                            [modalLangTab]: {
                              ...prev[modalLangTab],
                              description: e.target.value,
                            },
                          }))
                        }
                        className={inputCls}
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={itemAvailable}
                      onChange={(e) => setItemAvailable(e.target.checked)}
                      className="accent-indigo-600"
                    />
                    <span>{trUi.itemAvailable}</span>
                  </label>

                  <button
                    type="submit"
                    disabled={saving}
                    className="w-full bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white py-3 rounded-xl text-sm font-black transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    {saving && (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                    )}
                    <span>{trUi.saveItem}</span>
                  </button>
                </form>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}