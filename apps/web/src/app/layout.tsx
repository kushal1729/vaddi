import type { Metadata, Viewport } from 'next'
import { Anek_Devanagari, Anek_Telugu } from 'next/font/google'
import { en } from '@/i18n/en'
import './globals.css'

// One type family drawn for all three scripts, with a width axis for figures and headings.
const telugu = Anek_Telugu({ variable: '--font-telugu', subsets: ['latin', 'telugu'], axes: ['wdth'] })
const devanagari = Anek_Devanagari({ variable: '--font-devanagari', subsets: ['devanagari'], axes: ['wdth'] })

export const metadata: Metadata = { title: en.appName, description: en.appDescription }
export const viewport: Viewport = { themeColor: '#10152e', viewportFit: 'cover' }

// Runs before the first paint, so a dark screen never flashes white.
const applyLook = `for (const name of ['theme', 'size']) { const saved = localStorage.getItem('vaddi.' + name); if (saved) document.documentElement.dataset[name] = saved }`

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${telugu.variable} ${devanagari.variable}`}>
      <body><script dangerouslySetInnerHTML={{ __html: applyLook }} />{children}</body>
    </html>
  )
}
