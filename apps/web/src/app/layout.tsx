import type { Metadata, Viewport } from 'next'
import { Anek_Devanagari, Anek_Telugu } from 'next/font/google'
import './globals.css'

const telugu = Anek_Telugu({ variable: '--font-telugu', subsets: ['latin', 'telugu'] })
const devanagari = Anek_Devanagari({ variable: '--font-devanagari', subsets: ['devanagari'] })

export const metadata: Metadata = {
  title: 'Vaddi',
  description: 'One book for the money you lent and the money you owe',
}
export const viewport: Viewport = { themeColor: '#252b63' }

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en" className={`${telugu.variable} ${devanagari.variable}`}>
      <body>{children}</body>
    </html>
  )
}
