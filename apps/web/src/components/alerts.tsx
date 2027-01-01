'use client'
import { BadgeCheck, Bell, CircleAlert, CircleCheck, Clock } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { useI18n, type Key } from '@/i18n'
import { alertsOf, type Alert } from '@/lib/alerts'
import type { Book } from '@/lib/book'
import { capital } from '@/lib/messages'
import { formatPaise } from '@/lib/money'
import { keepAlertsCurrent } from './alert-settings'
import { useBookState } from './book-provider'
import { DueChip, loanHref, Portrait, useFirst } from './parts'
import { Receipts } from './payment'
import { Sheet } from './sheet'

/** Which alerts were looked at on this device: their keys, as JSON. The sample book leaves nothing behind, so it only remembers until the page is closed. */
const SEEN = 'vaddi.seen'
const listeners = new Set<() => void>()
let sampleSeen: string | null = null
const seenStore = {
  subscribe(listener: () => void) {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  },
  read: () => localStorage.getItem(SEEN),
  readSample: () => sampleSeen,
  save(keys: string[], sample?: boolean) {
    const text = JSON.stringify(keys)
    if (sample) sampleSeen = text
    else localStorage.setItem(SEEN, text)
    listeners.forEach((listener) => listener())
  },
}
function keysIn(text: string | null): string[] {
  try {
    return JSON.parse(text ?? '[]')
  } catch {
    return []
  }
}

/** The bell: what needs attention today. */
export function Alerts() {
  const { book } = useBookState()
  return book ? <div className="flex shrink-0"><OpenBell book={book} /><Receipts /></div> : null
}

function OpenBell({ book }: { book: Book }) {
  const { t, lang } = useI18n()
  const { sample } = useBookState()
  useEffect(() => { if (!sample) keepAlertsCurrent(lang).catch(() => {}) }, [sample, lang]) // tried again the next time the book opens
  const seen = keysIn(useSyncExternalStore(seenStore.subscribe, sample ? seenStore.readSample : seenStore.read, () => null))
  const [fresh, setFresh] = useState<string[]>() // what was new when the sheet was opened; undefined while it is closed
  const alerts = useMemo(() => alertsOf(book), [book])
  const unseen = alerts.map(({ key }) => key).filter((key) => !seen.includes(key))
  function open() {
    setFresh(unseen)
    seenStore.save(alerts.map(({ key }) => key), sample)
  }
  const close = () => setFresh(undefined)
  const groups: [title: Key, side: Alert['side'], alerts: Alert[]][] = [
    ['collectNow', 'lent', alerts.filter(({ side, what }) => side === 'lent' && what !== 'note')],
    ['payNow', 'owe', alerts.filter(({ side }) => side === 'owe')],
    ['alertsPapers', undefined, alerts.filter(({ what }) => what === 'note' || what === 'licence')],
  ]
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-label={unseen.length ? t('alertsNew', { count: unseen.length }) : t('alertsTitle')} className="icon-button relative" onClick={open}>
        <Bell aria-hidden size={22} />
        {unseen.length > 0 && <span aria-hidden className="absolute top-0.5 right-0.5 grid h-5 min-w-5 place-items-center rounded-full bg-gold px-1 text-[0.75rem] leading-none font-semibold text-vault ring-2 ring-surface"><span className="optical">{unseen.length > 9 ? '9+' : unseen.length}</span></span>}
      </button>
      {fresh && createPortal(
        <Sheet title={t('alertsTitle')} onClose={close}>
          {alerts.length === 0 ? <p className="flex items-center gap-3 text-ink-soft"><CircleCheck aria-hidden className="shrink-0 text-lent" />{t('alertsNone')}</p> : (
            <div className="grid gap-7">
              {groups.map(([title, side, some]) => some.length > 0 && <Group key={title} title={title} side={side} alerts={some} fresh={fresh} onOpen={close} />)}
            </div>
          )}
        </Sheet>, document.body)}
    </>
  )
}

function Group({ title, side, alerts, fresh, onOpen }: { title: Key; side: Alert['side']; alerts: Alert[]; fresh: string[]; onOpen: () => void }) {
  const { t } = useI18n()
  const [first, more] = useFirst(alerts, 50)
  return (
    <section data-side={side} aria-labelledby={`alerts-${title}`} className="grid">
      <h3 id={`alerts-${title}`} className="font-semibold text-side">{t(title)}</h3>
      <ul className="divide-y divide-line">{first.map((alert) => <Row key={alert.key} alert={alert} fresh={fresh.includes(alert.key)} onOpen={onOpen} />)}</ul>
      {more}
    </section>
  )
}

function Row({ alert: { side, id, what, name, photo, number, date, amount }, fresh, onOpen }: { alert: Alert; fresh: boolean; onOpen: () => void }) {
  const { t, day } = useI18n()
  const { today } = useBookState().book!
  const about = what === 'note' ? t('promissory_note') : what === 'promise' || what === 'licence' ? '' : t(what)
  const line = number ? about ? t('numberAnd', { number: t('loanNumber', { number }), rest: about }) : t('loanNumber', { number }) : about
  return (
    <li className="relative -mx-5 flex gap-4 px-5 py-4 transition-colors hover:bg-paper sm:-mx-8 sm:px-8">
      {side ? <Portrait side={side} name={name!} photo={photo} /> : <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-paper text-ink-soft"><BadgeCheck size={20} /></span>}
      <span className="grid min-w-0 grow content-center gap-1.5">
        <span className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <Link href={side ? loanHref(side, id!) : '/settings?part=business'} onClick={onOpen} className="min-w-0 leading-snug font-semibold break-words after:absolute after:inset-0">{name ?? t('alertLicence')}</Link>
          {fresh && <span className="chip bg-gold/20! text-ink!">{t('newEntry')}</span>}
          {amount > 0 && <span className="amount ml-auto">{formatPaise(amount)}</span>}
        </span>
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {what === 'promise' ? <span className="chip late"><CircleAlert aria-hidden size={14} />{capital(t('reasonBroken', { date: day(date) }))}</span>
            : what !== 'note' && what !== 'licence' ? <DueChip date={date} />
            : date < today ? <span className="chip late"><CircleAlert aria-hidden size={14} />{t('alertRanOut', { date: day(date) })}</span>
            : <span className="chip"><Clock aria-hidden size={14} />{t('alertRunsOut', { date: day(date) })}</span>}
          {line && <span className="optical text-sm leading-tight text-ink-soft">{line}</span>}
        </span>
      </span>
    </li>
  )
}
