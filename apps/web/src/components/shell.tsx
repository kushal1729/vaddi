'use client'
import { ArrowUpRight, Calculator, CalendarDays, ChartLine, FileText, HandCoins, History, Landmark, LayoutGrid, Menu, MessageCircleQuestionMark, Settings, UsersRound, type LucideIcon } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { language, languages, useI18n, type Key, type Lang } from '@/i18n'
import { TERMS_VERSION } from '@/lib/terms'
import { Alerts } from './alerts'
import { useBookState } from './book-provider'
import { Brand, Engraving } from './brand'
import { FirstRun } from './first-run'
import { NewEntry } from './new-entry'
import { Sheet } from './sheet'
import { SyncNotice, useSignOut } from './sync-notice'

type Place = { href: string; label: Key; icon: LucideIcon }
const at = {
  home: { href: '/', label: 'home', icon: LayoutGrid },
  lent: { href: '/lent', label: 'lent', icon: ArrowUpRight },
  owe: { href: '/owe', label: 'owe', icon: Landmark },
  people: { href: '/people', label: 'people', icon: UsersRound },
  collect: { href: '/collect', label: 'collections', icon: HandCoins },
  calendar: { href: '/calendar', label: 'calendar', icon: CalendarDays },
  ahead: { href: '/ahead', label: 'ahead', icon: ChartLine },
  reports: { href: '/reports', label: 'reports', icon: FileText },
  calculator: { href: '/calculator', label: 'calculator', icon: Calculator },
  history: { href: '/history', label: 'history', icon: History },
  ask: { href: '/ask', label: 'ask', icon: MessageCircleQuestionMark },
  settings: { href: '/settings', label: 'settings', icon: Settings },
} satisfies Record<string, Place>
/** The sidebar, in groups: the book, the work, looking back or ahead, and settings at the bottom. */
const groups: Place[][] = [[at.home, at.lent, at.owe, at.people], [at.collect, at.calendar], [at.ahead, at.calculator, at.reports, at.history, at.ask], [at.settings]]
/** On a phone: tabs on both sides of the New button, a few at the top, and the rest behind More. */
const tabs: Place[] = [at.home, at.lent, at.owe]
const top: Place[] = [at.ask, at.settings]
const behindMore: Place[] = [at.people, at.collect, at.calendar, at.ahead, at.reports, at.calculator, at.history, at.ask, at.settings]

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
  const { book, trouble } = useBookState()
  const path = usePathname()
  const [more, setMore] = useState(false)
  const isHere = (href: string) => (href === '/' ? path === '/' : path.startsWith(href))
  const tabLook = 'group grid min-w-0 cursor-pointer content-start justify-items-center gap-1 pt-2 text-[min(0.75rem,13px)] font-medium text-ink-soft aria-[current=page]:text-ink'
  const inTab = (Icon: LucideIcon, label: Key) => (
    <>
      <span className="rounded-full px-4 py-1 transition-colors group-aria-[current=page]:bg-vault group-aria-[current=page]:text-gold"><Icon aria-hidden size={20} /></span>
      <span className="max-w-full truncate px-0.5">{t(label)}</span>
    </>
  )
  const tab = ({ href, label, icon }: Place) => <Link key={href} href={href} aria-current={isHere(href) ? 'page' : undefined} className={tabLook}>{inTab(icon, label)}</Link>
  const row = ({ href, label, icon: Icon }: Place) => (
    <Link key={href} href={href} aria-current={isHere(href) ? 'page' : undefined} className="flex min-h-10 items-center gap-3 rounded-control px-3 font-medium text-ink-soft transition-colors hover:bg-paper hover:text-ink aria-[current=page]:bg-paper aria-[current=page]:font-semibold aria-[current=page]:text-ink aria-[current=page]:ring-1 aria-[current=page]:ring-line">
      <Icon aria-hidden size={20} className="shrink-0" /> <span className="optical">{t(label)}</span>
    </Link>
  )
  if (!book && !trouble) return <Splash />
  if (book && book.agreed.terms !== TERMS_VERSION) return <Front><FirstRun /></Front>
  return (
    <div className="lg:grid lg:grid-cols-[17rem_1fr] print:block">
      <a href="#page" className="button sr-only z-40 focus:not-sr-only focus:fixed focus:top-3 focus:left-3">{t('skipToPage')}</a>
      <aside className="sticky top-0 hidden h-dvh flex-col gap-5 overflow-y-auto border-r border-line bg-surface px-4 py-6 lg:flex print:hidden">
        <div className="mx-2 flex items-center justify-between"><Link href="/"><Brand /></Link><Alerts /></div>
        <NewEntry label />
        <nav aria-label={t('menu')} className="flex grow flex-col gap-4">
          {groups.map((group, i) => <div key={i} className="grid gap-1 last:mt-auto">{group.map(row)}</div>)}
        </nav>
      </aside>

      <header className="flex items-center gap-2 border-b border-line bg-surface px-4 pt-[max(0.625rem,env(safe-area-inset-top))] pb-2.5 lg:hidden print:hidden">
        <Link href="/" className="mr-auto"><Brand /></Link>
        <nav aria-label={t('more')} className="-mr-2 flex min-w-0">
          <Alerts />
          {top.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-label={t(label)} aria-current={isHere(href) ? 'page' : undefined} className="icon-button shrink aria-[current=page]:bg-vault aria-[current=page]:text-gold"><Icon aria-hidden size={22} /></Link>
          ))}
        </nav>
      </header>

      <main id="page" tabIndex={-1} className="@container mx-auto grid w-full max-w-6xl content-start gap-8 px-4 pt-6 pb-32 outline-none sm:px-6 lg:px-10 lg:pt-10 lg:pb-16 print:max-w-none print:p-0">
        <div className="grid gap-4 empty:hidden print:hidden">{notice}<SyncNotice /></div>
        {book ? children : <Opening />}
      </main>

      <nav aria-label={t('menu')} className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-surface px-1 pb-[max(0.5rem,env(safe-area-inset-bottom))] lg:hidden print:hidden">
        {tabs.slice(0, 2).map(tab)}
        <NewEntry />
        {tabs.slice(2).map(tab)}
        <button type="button" aria-haspopup="dialog" className={tabLook} onClick={() => setMore(true)}>{inTab(Menu, 'moreMenu')}</button>
      </nav>
      {more && (
        <Sheet title={t('moreMenu')} onClose={() => setMore(false)}>
          <nav aria-label={t('moreMenu')} className="grid grid-cols-3 gap-3">
            {behindMore.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} onClick={() => setMore(false)} aria-current={isHere(href) ? 'page' : undefined} className="grid min-h-24 content-center justify-items-center gap-2 rounded-panel p-2 text-center text-sm leading-tight font-medium ring-1 ring-line transition-shadow hover:ring-edge aria-[current=page]:bg-paper aria-[current=page]:ring-ink">
                <Icon aria-hidden size={24} className="text-ink-soft" /><span className="optical max-w-full break-words hyphens-auto">{t(label)}</span>
              </Link>
            ))}
          </nav>
        </Sheet>
      )}
    </div>
  )
}

/** Until it is known who is here and what is in their book. */
export function Splash() {
  const { t } = useI18n()
  return <div className="grid min-h-dvh content-center justify-items-center gap-4"><Brand /><p role="status" className="text-ink-soft">{t('opening')}</p></div>
}

/** When the book did not arrive. */
function Opening() {
  const { t } = useI18n()
  const { trouble, refresh } = useBookState()
  const out = useSignOut()
  return (
    <div role="alert" className="grid justify-items-start gap-4">
      <p className="error">{t(trouble === 'offline' ? 'offline' : 'loadFailed')}</p>
      <div className="flex flex-wrap gap-3"><button className="button" onClick={refresh}>{t('tryAgain')}</button><button className="button quiet" disabled={out.busy} onClick={out.ask}>{t('signOut')}</button></div>
      <LeaveWaiting out={out} />
      {out.error && <p className="error">{out.error}</p>}
    </div>
  )
}

/** Shown when signing out would lose entries that only this device has. */
export function LeaveWaiting({ out }: { out: ReturnType<typeof useSignOut> }) {
  const { t } = useI18n()
  return out.asking && (
    <div role="alert" className="grid gap-3 rounded-control bg-owe-tint p-4">
      <p className="font-medium">{t('signOutWaiting', { count: out.count })}</p>
      <div className="flex flex-wrap gap-3">
        <button className="button" onClick={out.stay}>{t('staySignedIn')}</button>
        <button className="button danger" disabled={out.busy} onClick={out.leave}>{t('signOutAnyway')}</button>
      </div>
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
