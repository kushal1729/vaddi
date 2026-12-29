'use client'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, type ReactNode } from 'react'
import { languages, setLang, useI18n, type Lang } from '@/i18n'

/** The page frame: the cover of the book, its stitching, and the way around it. */
export function Cover({ children, onSignOut }: { children: ReactNode; onSignOut?: () => void }) {
  const { t, lang } = useI18n()
  useEffect(() => { document.documentElement.lang = lang }, [lang])
  return (
    <>
      <header className="on-cover bg-cover text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-8 gap-y-2 px-4 py-3 sm:px-6">
          <Link href="/" className="pt-1 text-3xl font-bold tracking-tight">{t('appName')}</Link>
          {onSignOut && <Tabs />}
          <div className="ml-auto flex items-center gap-4">
            <select aria-label={t('language')} value={lang} onChange={(e) => setLang(e.target.value as Lang)} className="h-11 rounded-sm border border-white/50 bg-cover px-2 pt-1">
              {Object.entries(languages).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
            </select>
            {onSignOut && <button className="link min-h-11" onClick={onSignOut}>{t('signOut')}</button>}
          </div>
        </div>
        <div aria-hidden className="border-t-2 border-dashed border-thread bg-cover-deep pb-2" />
      </header>
      <main className={`mx-auto grid max-w-6xl gap-8 px-4 pt-8 sm:px-6 ${onSignOut ? 'pb-28 md:pb-12' : 'pb-12'}`}>{children}</main>
    </>
  )
}

/** Along the bottom on a phone, where the thumb is; in the cover on a wider screen. */
function Tabs() {
  const { t } = useI18n()
  const path = usePathname()
  const tabs = [
    { href: '/', label: t('home'), current: path === '/', side: undefined },
    { href: '/lent', label: t('lent'), current: path.startsWith('/lent'), side: 'lent' },
    { href: '/owe', label: t('owe'), current: path.startsWith('/owe'), side: 'owe' },
  ]
  return (
    <nav className="fixed inset-x-0 bottom-0 z-10 flex border-t border-rule bg-page text-ink md:static md:gap-1 md:border-0 md:bg-transparent md:text-white">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          data-side={tab.side}
          aria-current={tab.current ? 'page' : undefined}
          className="flex min-h-14 flex-1 items-center justify-center border-t-4 border-transparent px-4 pt-1 font-semibold aria-[current=page]:border-side aria-[current=page]:bg-tint aria-[current=page]:text-side md:min-h-11 md:flex-none md:rounded-sm md:border-0 md:aria-[current=page]:bg-page"
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  )
}
