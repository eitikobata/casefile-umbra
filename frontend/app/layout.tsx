import type { Metadata } from 'next';
import { VT323, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';
import { ScanlineFrame } from '@/components/ScanlineFrame';

const displayFont = VT323({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-display',
});

const bodyFont = IBM_Plex_Mono({
  weight: ['400', '500', '600'],
  subsets: ['latin'],
  variable: '--font-body',
});

export const metadata: Metadata = {
  title: 'CASEFILE: UMBRA',
  description: 'Umbra Division case management terminal.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${displayFont.variable} ${bodyFont.variable}`}>
        <ScanlineFrame>{children}</ScanlineFrame>
      </body>
    </html>
  );
}
