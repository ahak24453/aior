import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { cookies } from 'next/headers';
import Script from 'next/script';
import { GoogleTranslateBridge } from '@/components/GoogleTranslateBridge';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const SUPPORTED_LANGS = new Set(['en', 'fr', 'es', 'ru', 'ar']);

export const metadata: Metadata = {
  title: 'AIOR Operation System',
  description:
    'Synchronize order flow, recipe-level stock, margins, staff shifts, vendor billing, and guest loyalty—engineered as one living operational core.',
  manifest: '/manifest.webmanifest',
  formatDetection: {
    telephone: false,
    address: false,
    email: false,
  },
  appleWebApp: {
    capable: true,
    title: 'AIOR OS',
    statusBarStyle: 'black-translucent',
  },
};

export const viewport: Viewport = {
  themeColor: '#4f46e5',
  colorScheme: 'dark light',
};

function parseGoogTransTargetLang(rawCookie: string | undefined): string {
  if (!rawCookie) return 'en';
  const decoded = decodeURIComponent(rawCookie).trim();
  if (!decoded) return 'en';
  const parts = decoded.split('/').filter(Boolean);
  const target = parts[parts.length - 1]?.trim().toLowerCase().slice(0, 2);
  if (target && SUPPORTED_LANGS.has(target)) {
    return target;
  }
  return 'en';
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const cookieStore = await cookies();
  const googTransCookie = cookieStore.get('googtrans')?.value;
  const activeLang = parseGoogTransTargetLang(googTransCookie);
  const activeDir = activeLang === 'ar' ? 'rtl' : 'ltr';

  return (
    <html
      lang={activeLang}
      dir={activeDir}
      className="dark"
      suppressHydrationWarning
    >
      <body
        suppressHydrationWarning
        className={`${inter.className} ${inter.variable} font-sans antialiased min-h-dvh selection:bg-indigo-600 selection:text-white`}
      >
        <style>{`
          .goog-te-banner-frame,
          .goog-te-balloon-frame,
          #goog-gt-tt,
          .goog-te-gadget-icon,
          iframe.skiptranslate {
            display: none !important;
            visibility: hidden !important;
          }
          body {
            top: 0 !important;
            position: static !important;
          }
        `}</style>

        <div
          id="google_translate_element"
          className="fixed -top-[9999px] -start-[9999px] opacity-0 pointer-events-none"
          aria-hidden="true"
        />

        <GoogleTranslateBridge />
        {children}

        <Script
          src="https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit"
          strategy="afterInteractive"
        />
      </body>
    </html>
  );
}