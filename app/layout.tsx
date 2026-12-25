import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { cookies } from 'next/headers';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'AIOR Operation System',
  description:
    'Unify point-of-sale, inventory, finance, staff scheduling, supplier invoices, and guest loyalty inside a single real-time platform.',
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
  const decoded = decodeURIComponent(rawCookie);
  const parts = decoded.split('/').filter(Boolean);
  const target = parts[parts.length - 1]?.trim().toLowerCase().slice(0, 2);
  if (
    target === 'en' ||
    target === 'fr' ||
    target === 'es' ||
    target === 'ru' ||
    target === 'ar'
  ) {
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
        {children}
      </body>
    </html>
  );
}