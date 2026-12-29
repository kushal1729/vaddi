import type { Metadata } from 'next'
import { Anek_Telugu } from 'next/font/google'
import './globals.css'

const anek = Anek_Telugu({ variable: '--font-anek', subsets: ['latin', 'telugu'] })

export const metadata: Metadata = {
  title: 'Vaddi',
  description: 'A private ledger for money you have lent and borrowed',
}

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="en-IN" className={anek.variable}>
      <body>{children}</body>
    </html>
  )
}
