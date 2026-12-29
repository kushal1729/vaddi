'use client'
import { ArrowUpRight, ChartLine, History, Landmark, LayoutGrid, MessageCircleQuestionMark, Settings, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, type ReactNode } from 'react'
import { language, languages, useI18n, type Key, type Lang } from '@/i18n'
import { useBookState } from './book-provider'
import { Brand, Engraving } from './brand'
import { NewEntry } from './new-entry'

type Place = { href: string; label: Key; icon: LucideIcon }
/** On a phone these are the tabs, and the rest are at the top. */
const places: Place[] = [
  { href: '/', label: 'home', icon: LayoutGrid },
  { href: '/lent', label: 'lent', icon: ArrowUpRight },
  { href: '/owe', label: 'owe', icon: Landmark },
  { href: '/ahead', label: 'ahead', icon: ChartLine },
]
const more: Place[] = [
  { href: '/history', label: 'history', icon: History },
  { href: '/ask', label: 'ask', icon: MessageCircleQuestionMark },
]
const settings: Place = { href: '/settings', label: 'settings', icon: Settings }

function Language() {
  const { t, lang } = useI18n()
  return (
    <label className="field w-36 self-end">
      <span className="sr-only">{t('language')}</span>
      <select value={lang} onChange={(e) => language.set(e.target.value as Lang)}>
        {Object.entries(languages).map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
      </select>
    </label>
  )
}

function usePageLanguage() {
  const { lang } = useI18n()
  useEffect(() => { document.documentElement.lang = lang }, [lang])
}

/** The frame around the open book: a sidebar on a wide screen; a top bar and thumb-reach tabs on a phone. */
export function Shell({ children, notice }: { children: ReactNode; notice?: ReactNode }) {
  const { t } = useI18n()
  usePageLanguage()
  const { book, failed, refresh, signOut } = useBookState()
  const path = usePathname()
  const isHere = (href: string) => (href === '/' ? path === '/' : path.startsWith(href))
  const tab = ({ href, label, icon: Icon }: Place) => (
    <Link key={href} href={href} aria-current={isHere(href) ? 'page' : undefined} className="group grid min-w-0 justify-items-center gap-1 pt-2 text-xs font-medium text-ink-soft aria-[current=page]:text-ink">
      <span className="rounded-full px-4 py-1 transition-colors group-aria-[current=page]:bg-vault group-aria-[current=page]:text-gold"><Icon aria-hidden size={20} /></span>
      <span className="max-w-full truncate px-0.5">{t(label)}</span>
    </Link>
  )
  const row = ({ href, label, icon: Icon }: Place, extra = '') => (
    <Link key={href} href={href} aria-current={isHere(href) ? 'page' : undefined} className={`flex min-h-11 items-center gap-3 rounded-control px-3 font-medium text-ink-soft transition-colors hover:bg-paper hover:text-ink aria-[current=page]:bg-paper aria-[current=page]:font-semibold aria-[current=page]:text-ink aria-[current=page]:ring-1 aria-[current=page]:ring-line ${extra}`}>
      <Icon aria-hidden size={20} className="shrink-0" /> <span className="optical">{t(label)}</span>
    </Link>
  )
  return (
    <div className="lg:grid lg:grid-cols-[17rem_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 border-r border-line bg-surface px-4 py-6 lg:flex">
        <Link href="/" className="mx-2 self-start"><Brand /></Link>
        <NewEntry label />
        <nav aria-label={t('menu')} className="grid gap-1">
          {[...places, ...more].map((place) => row(place))}
        </nav>
        {row(settings, 'mt-auto')}
      </aside>

      <header className="flex items-center gap-2 border-b border-line bg-surface px-4 py-2.5 lg:hidden">
        <Link href="/" className="mr-auto"><Brand /></Link>
        <nav aria-label={t('more')} className="-mr-2 flex min-w-0">
          {[...more, settings].map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-label={t(label)} aria-current={isHere(href) ? 'page' : undefined} className="icon-button shrink aria-[current=page]:bg-vault aria-[current=page]:text-gold"><Icon aria-hidden size={22} /></Link>
          ))}
        </nav>
      </header>

      <main className="@container mx-auto grid w-full max-w-6xl content-start gap-8 px-4 pt-6 pb-32 sm:px-6 lg:px-10 lg:pt-10 lg:pb-16">
        {notice}
        {failed && <p role="alert" className="error">{t('loadFailed')} <button className="link" onClick={refresh}>{t('tryAgain')}</button> <button className="link" onClick={() => signOut()}>{t('signOut')}</button></p>}
        {book ? children : !failed && <p role="status" className="text-ink-soft">{t('opening')}</p>}
      </main>

      <nav aria-label={t('menu')} className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-surface px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden">
        {places.slice(0, 2).map(tab)}
        <NewEntry />
        {places.slice(2).map(tab)}
      </nav>
    </div>
  )
}

/** The cover, for anyone not signed in. */
export function Front({ children, notice }: { children: ReactNode; notice?: ReactNode }) {
  const { t } = useI18n()
  usePageLanguage()
  return (
    <div className="grid min-h-dvh content-start lg:grid-cols-[1.1fr_1fr] lg:content-stretch">
      <div className="vault relative overflow-hidden bg-vault px-6 py-8 text-white sm:px-10 lg:flex lg:flex-col lg:p-14">
        <Engraving className="absolute -top-24 -right-52 w-[28rem] text-gold/45 lg:top-auto lg:-right-80 lg:-bottom-72 lg:w-[54rem]" />
        <Brand className="relative" />
        <div className="relative mt-10 max-w-lg lg:my-auto">
          <h1 className="text-3xl leading-tight font-semibold sm:text-4xl sm:leading-tight lg:text-5xl lg:leading-[1.15]">{t('heroTitle')}</h1>
          <p className="mt-5 hidden max-w-md text-lg leading-relaxed text-white/75 sm:block">{t('heroText')}</p>
        </div>
      </div>
      <div className="flex flex-col gap-8 px-6 py-6 sm:px-10 lg:p-10">
        <Language />
        <div className="mx-auto grid w-full max-w-sm gap-6 lg:my-auto">{notice}{children}</div>
      </div>
    </div>
  )
}
