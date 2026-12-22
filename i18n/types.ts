export type AppLanguage = 'ar' | 'en' | 'fr' | 'es' | 'ru';

export type LanguageSource = 'manual' | 'device' | 'restaurant';

export interface Dictionary {
  common: {
    back: string;
    save: string;
    cancel: string;
    close: string;
    loading: string;
    search: string;
    copy: string;
    copied: string;
    edit: string;
    delete: string;
    status: string;
    role: string;
    name: string;
    deviceLanguage: string;
  };
  cart: {
    title: string;
    empty: string;
    subtotal: string;
    checkout: string;
    itemCount: string;
  };
  staff: {
    pageTitle: string;
    teamPortal: string;
    teamPortalLink: string;
    addTeam: string;
    staffTab: string;
    attendanceTab: string;
    leavesTab: string;
    overtimeTab: string;
    downloadPdf: string;
    downloadExcel: string;
    noStaff: string;
    active: string;
    inactive: string;
  };
}