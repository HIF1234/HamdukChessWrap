import type { Metadata, Viewport } from 'next'
import { Analytics } from '@vercel/analytics/next'
import { Toaster } from 'sonner'
// Self-hosted variable fonts: no build-time Google Fonts fetch, faster on mobile data.
import '@fontsource-variable/atkinson-hyperlegible-next'
import '@fontsource-variable/anybody/wdth.css'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL('https://wrap.chess.hamduk.com.ng'),
  title: 'Hamduk Chess Wrap - Your Year in Chess',
  description: 'Your year in chess, wrapped: openings, rating journey, rivals and coach notes from every game you played on Chess.com, Lichess or Hamduk Chess.',
  keywords: ['chess', 'chess wrap', 'chess analytics', 'chess.com', 'lichess', 'chess statistics', 'hamduk chess', 'nigeria chess'],
  authors: [{ name: 'Hamduk Chess' }],
  openGraph: {
    title: 'Hamduk Chess Wrap',
    description: 'Your year in chess, wrapped. Free for Chess.com, Lichess and Hamduk Chess players.',
    type: 'website',
    siteName: 'Hamduk Chess Wrap',
  },
  twitter: { card: 'summary_large_image' },
  // The Hamduk Chess shield-and-king, same as the main app.
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/icon-32.png', type: 'image/png', sizes: '32x32' },
      { url: '/icon-192.png', type: 'image/png', sizes: '192x192' },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  themeColor: '#00D9FF',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`font-sans antialiased`}>
        {children}
        <Toaster theme="dark" position="top-center" richColors />
        <Analytics />
      </body>
    </html>
  )
}
