import type { AppLanguage } from './types';

export function normalizeLanguage(raw: unknown): AppLanguage | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toLowerCase().split(/[-_]/)[0];
  if (code === 'ar' || code === 'en' || code === 'fr' || code === 'es' || code === 'ru') {
    return code;
  }
  return null;
}

export function detectDeviceLanguage(): AppLanguage {
  if (typeof navigator === 'undefined') return 'ar';
  const candidates = [
    ...(Array.isArray(navigator.languages) ? navigator.languages : []),
    navigator.language,
  ];
  for (const c of candidates) {
    const normalized = normalizeLanguage(c);
    if (normalized) return normalized;
  }
  return 'ar';
}