'use client';

import { useEffect } from 'react';

const SUPPORTED = new Set(['en', 'fr', 'es', 'ru', 'ar']);

declare global {
  interface Window {
    googleTranslateElementInit?: () => void;
    google?: {
      translate?: {
        TranslateElement: new (
          options: {
            pageLanguage: string;
            includedLanguages: string;
            autoDisplay: boolean;
          },
          elementId: string
        ) => unknown;
      };
    };
  }
}

function readGoogTransTarget(): string {
  if (typeof document === 'undefined') return 'en';
  const match = document.cookie.match(/(?:^|;\s*)googtrans=([^;]+)/);
  if (!match) return 'en';
  try {
    const raw = decodeURIComponent(match[1]).trim();
    if (!raw) return 'en';
    const parts = raw.split('/').filter(Boolean);
    const target = (parts[parts.length - 1] || 'en').toLowerCase().slice(0, 2);
    return SUPPORTED.has(target) ? target : 'en';
  } catch {
    return 'en';
  }
}

function applyComboLanguage(target: string): boolean {
  const combo = document.querySelector<HTMLSelectElement>('.goog-te-combo');
  if (!combo) return false;
  if (combo.value !== target) {
    combo.value = target;
    combo.dispatchEvent(new Event('change'));
  }
  return true;
}

export function GoogleTranslateBridge() {
  useEffect(() => {
    const activeLang = readGoogTransTarget();
    document.documentElement.lang = activeLang;
    document.documentElement.dir = activeLang === 'ar' ? 'rtl' : 'ltr';

    let retryTimer: number | undefined;
    let hideRaf: number | undefined;

    const hideBanner = () => {
      if (document.body.style.top && document.body.style.top !== '0px') {
        document.body.style.top = '0px';
      }
      if (document.documentElement.style.top && document.documentElement.style.top !== '0px') {
        document.documentElement.style.top = '0px';
      }
      const selectors = [
        '.goog-te-banner-frame',
        '.goog-te-balloon-frame',
        'iframe.skiptranslate',
        '#goog-gt-tt',
      ];
      for (const selector of selectors) {
        document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
          if (el.style.display !== 'none') el.style.display = 'none';
          if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
        });
      }
    };

    const initTranslate = () => {
      const translateApi = window.google?.translate;
      const container = document.getElementById('google_translate_element');
      if (!translateApi || !container) return;

      if (!container.hasChildNodes()) {
        new translateApi.TranslateElement(
          {
            pageLanguage: 'en',
            includedLanguages: 'en,fr,es,ru,ar',
            autoDisplay: false,
          },
          'google_translate_element'
        );
      }

      if (activeLang !== 'en' && !applyComboLanguage(activeLang)) {
        let attempts = 0;
        retryTimer = window.setInterval(() => {
          attempts += 1;
          if (applyComboLanguage(activeLang) || attempts >= 24) {
            window.clearInterval(retryTimer);
          }
          hideBanner();
        }, 250);
      }
      hideBanner();
    };

    window.googleTranslateElementInit = initTranslate;
    if (window.google?.translate) {
      initTranslate();
    }

    hideBanner();

    const observer = new MutationObserver(() => {
      if (hideRaf !== undefined) return;
      hideRaf = window.requestAnimationFrame(() => {
        hideRaf = undefined;
        hideBanner();
      });
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'class'],
    });

    return () => {
      if (retryTimer !== undefined) window.clearInterval(retryTimer);
      if (hideRaf !== undefined) window.cancelAnimationFrame(hideRaf);
      observer.disconnect();
    };
  }, []);

  return null;
}