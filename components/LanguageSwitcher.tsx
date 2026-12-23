'use client';

import { Globe } from 'lucide-react';
import { useI18n } from '@/i18n/provider';
import { SUPPORTED_LANGUAGES, normalizeLanguage } from '@/i18n/detect';
import type { AppLanguage } from '@/i18n/types';

const LABELS: Record<AppLanguage, string> = {
  ar: 'العربية',
  en: 'English',
  fr: 'Français',
  es: 'Español',
  ru: 'Русский',
};

export function LanguageSwitcher() {
  const { lang, source, dict, setLanguage } = useI18n();

  return (
    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[rgb(var(--panel-2))] border border-[rgb(var(--line)/0.14)] text-xs font-bold text-[rgb(var(--fg))] cursor-pointer">
      <Globe className="w-3.5 h-3.5 text-indigo-400 shrink-0" aria-hidden />
      <select
        aria-label={dict.common.deviceLanguage}
        value={source === 'device' ? 'device' : lang}
        onChange={(e) => {
          const val = e.target.value;
          if (val === 'device') {
            setLanguage('device');
            return;
          }
          const next = normalizeLanguage(val);
          if (next) setLanguage(next);
        }}
        className="bg-transparent focus:outline-none cursor-pointer"
      >
        <option value="device">
          {dict.common.deviceLanguage} ({LABELS[lang]})
        </option>
        {SUPPORTED_LANGUAGES.map((code) => (
          <option key={code} value={code}>
            {LABELS[code]}
          </option>
        ))}
      </select>
    </label>
  );
}