import type { AppLanguage } from './types';

export const SUPPORTED_LANGUAGES: readonly AppLanguage[] = [
  'en',
  'ar',
  'es',
  'fr',
  'ru',
] as const;

export function normalizeLanguage(raw: unknown): AppLanguage | null {
  if (typeof raw !== 'string') return null;

  const cleaned = raw.trim().toLowerCase().split(/[-_]/)[0];
  if (
    cleaned === 'en' ||
    cleaned === 'ar' ||
    cleaned === 'es' ||
    cleaned === 'fr' ||
    cleaned === 'ru'
  ) {
    return cleaned;
  }

  return null;
}

export function detectDeviceLanguage(): AppLanguage {
  if (typeof navigator === 'undefined') return 'ar';

  const candidates = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language,
  ];

  for (const candidate of candidates) {
    const normalized = normalizeLanguage(candidate);
    if (normalized) return normalized;
  }

  return 'ar';
}

export function getLanguageDir(lang: AppLanguage): 'rtl' | 'ltr' {
  return lang === 'ar' ? 'rtl' : 'ltr';
}