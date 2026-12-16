import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
});

export const metadata: Metadata = {
  title: 'AIOR - All In One Restaurant Management',
  description:
    'The ultimate restaurant management platform combining POS, inventory, analytics, and customer experience.',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        className={`${inter.variable} font-sans antialiased min-h-dvh selection:bg-indigo-600 selection:text-white`}
      >
        {children}
      </body>
    </html>
  );
}