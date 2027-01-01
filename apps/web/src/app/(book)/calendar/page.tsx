'use client'
import { addMonths } from '@vaddi/engine'
import { ArrowDownLeft, ArrowUpRight, CalendarPlus, Check, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, FileText } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMemo } from 'react'
import { useBook } from '@/components/book-provider'
import { Heading, loanHref, useEntryName, useFirst, type Side } from '@/components/parts'
import { Sheet } from '@/components/sheet'
import { useI18n, type Lang } from '@/i18n'
import { duesAhead } from '@/lib/dues-ahead'
import { toIcs } from '@/lib/ics'
import { formatPaise } from '@/lib/money'
import { saveFile } from '@/lib/save-file'

const FARTHEST = 60 // months ahead
const sides = ['lent', 'owe'] as const
type State = 'late' | 'due' | 'note' | 'done'
type Item = { key: string; id: string; side: Side; name: string; what: string; date: string; amount: number; state: State }
const sum = (items: Item[]) => items.reduce((total, item) => total + item.amount, 0)
/** Whose loans these are. Two people may share a name, but one loan is named once. */
const namesOf = (items: Item[]) => [...new Map(items.map((item) => [item.id, item.name])).values()].join(', ')

const dayIn = (lang: Lang, date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00Z`).toLocaleDateString(`${lang}-IN-u-nu-latn`, { ...options, timeZone: 'UTC' })
/** The day a week starts on where the lender is: 1 is Monday, 7 is Sunday. */
function weekStart(country = 'IN') {
  const place: Intl.Locale & { getWeekInfo?: () => { firstDay: number } } = new Intl.Locale(`en-${country}`)
  return place.getWeekInfo?.().firstDay ?? 7 // some browsers cannot say
}

/** One month of money on both sides: what is due each day, and what has been received and paid. ?on= holds the month, or the day that is open. */
export default function Calendar() {
  const { t, lang, month: monthName } = useI18n()
  const { book, notify } = useBook()
  const nameOf = useEntryName()
  const router = useRouter()
  const on = useSearchParams().get('on') ?? ''
  const { today, history } = book

  const now = today.slice(0, 7)
  const oldest = [history.at(-1)?.date.slice(0, 7) ?? now, now].sort()[0]!
  const farthest = addMonths(`${now}-01`, FARTHEST).slice(0, 7)
  const asked = on.slice(0, 7)
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked >= oldest && asked <= farthest ? asked : now
  const next = addMonths(`${month}-01`, 1).slice(0, 7)
  const until = month < now ? today : `${month}-31` // compared as text, so it ends a shorter month too
  const dues = useMemo(() => duesAhead(book, until), [book, until])

  const numbered = (number: number | undefined, what: string) => (number ? t('numberAnd', { number: t('loanNumber', { number }), rest: what }) : what)
  const open = dues.map((due): Item => ({
    ...due, key: `${due.id}-${due.what}-${due.date}`, what: numbered(due.number, t(due.what === 'noteEnds' ? 'calNoteEnds' : due.what)),
    state: due.what === 'noteEnds' ? 'note' : due.date < today ? 'late' : 'due',
  }))
  const items = [
    ...open.filter((item) => item.date.startsWith(month)),
    ...history.filter((entry) => entry.date.startsWith(month) && entry.what !== 'loan' && entry.cashIn !== null && entry.reversed === undefined).reverse()
      .map((entry): Item => ({ key: entry.id, id: entry.loanId, side: entry.side, name: entry.name, what: numbered(entry.number, nameOf(entry.side, entry.what)), date: entry.date, amount: entry.amount, state: 'done' })),
  ]
  const before = month === now ? open.filter((item) => item.date < `${now}-01`) : []
  const days = Map.groupBy(items, (item) => item.date)
  const opened = days.has(on) ? on : null

  function save() {
    const events = duesAhead(book, addMonths(today, 12)).filter((due) => due.date >= today).map((due) => {
      const values = { name: due.name, amount: formatPaise(due.amount) }
      return {
        id: `${due.id}-${due.what}-${due.date}@vaddi`, date: due.date,
        title: t(due.what === 'noteEnds' ? 'calEventNote' : due.side === 'lent' ? 'calEventCollect' : 'calEventPay', values),
        detail: numbered(due.number, t(due.what === 'noteEnds' ? 'calNoteEnds' : due.what)),
      }
    })
    if (events.length === 0) return notify(t('calNothingAhead'))
    saveFile(new Blob([toIcs(events, new Date())], { type: 'text/calendar' }), `vaddi-${today}.ics`)
    notify(t('calSaved'))
  }

  const turn = (to: string, label: string, Icon: typeof ChevronLeft) =>
    to < oldest || to > farthest ? <span className="size-11" /> : <Link replace scroll={false} href={`/calendar?on=${to}`} aria-label={label} className="icon-button bg-surface ring-1 ring-line"><Icon aria-hidden size={20} /></Link>
  const undone = items.filter((item) => item.state !== 'done')
  const done = items.filter((item) => item.state === 'done')
  return (
    <>
      <Heading title={t('calendar')}><button type="button" className="button quiet" aria-describedby="add-hint" onClick={save}><CalendarPlus aria-hidden size={18} />{t('calAdd')}</button></Heading>

      <div className="grid gap-5">
        <div className="flex flex-wrap items-center gap-3">
          {turn(addMonths(`${month}-01`, -1).slice(0, 7), t('calBack'), ChevronLeft)}
          {turn(next, t('calNext'), ChevronRight)}
          <h2 aria-live="polite" className="ml-1 text-xl font-semibold">{monthName(month, 'long')}</h2>
          {month !== now && <Link replace scroll={false} href="/calendar" className="link @md:ml-auto">{t('calThisMonth')}</Link>}
        </div>
        <dl className="panel grid gap-5 [&>div]:min-w-0 @[17rem]:grid-cols-2">
          {sides.map((side) => {
            const lent = side === 'lent'
            const due = sum([...before, ...undone].filter((item) => item.side === side)), got = sum(done.filter((item) => item.side === side))
            const past = month < now
            const Arrow = lent ? ArrowDownLeft : ArrowUpRight
            return (
              <div key={side} data-side={side}>
                <dt className="flex items-center gap-2 text-sm text-ink-soft"><Arrow aria-hidden size={18} className="shrink-0 text-side" /><span className="optical">{t(past ? (lent ? 'calReceived' : 'calPaid') : lent ? 'calToCollect' : 'calToPay')}</span></dt>
                <dd className="figure mt-1 text-lg @md:text-3xl">{formatPaise(past ? got : due)}</dd>
                {past ? due > 0 && <dd className="mt-1 text-sm text-late">{t('calLate', { amount: formatPaise(due) })}</dd> : month === now && <dd className="mt-1 text-sm leading-snug text-ink-soft">{t(lent ? 'calReceivedSoFar' : 'calPaidSoFar', { amount: formatPaise(got) })}</dd>}
              </div>
            )
          })}
        </dl>
      </div>

      {before.length > 0 && (
        <details className="group panel">
          <summary className="flex cursor-pointer items-center gap-3 font-semibold">
            <CircleAlert aria-hidden size={20} className="shrink-0 text-late" />
            <span className="optical flex grow flex-wrap justify-between gap-x-4">{t('calBefore')}<span className="amount">{formatPaise(sum(before))}</span></span>
            <ChevronDown aria-hidden size={20} className="shrink-0 text-ink-soft transition-transform group-open:rotate-180" />
          </summary>
          <div className="mt-4 border-t border-line pt-1"><DayList items={before} /></div>
        </details>
      )}

      {/* A list of days on a phone, and a month at a glance where there is room for seven columns. */}
      <div className="grid gap-4 @[40rem]:hidden">
        {undone.length > 0 ? <Agenda items={undone} /> : (month >= now || done.length === 0) && <p className="text-ink-soft">{t(done.length ? 'calNoMore' : 'nothingThisMonth')}</p>}
        {done.length > 0 && <details open={undone.length === 0}><summary className="mb-3 cursor-pointer font-medium text-ink-soft hover:text-ink">{t('calDone', { count: done.length })}</summary><Agenda items={done} /></details>}
      </div>
      <MonthGrid month={month} days={days} start={weekStart(book.lender?.country)} />

      <div className="grid gap-2 px-1 text-sm text-ink-soft">
        <p>{t('calAssumes')}</p>
        <p id="add-hint">{t('calAddHint')}</p>
      </div>
      {opened && <Sheet title={dayIn(lang, opened, { weekday: 'long', day: 'numeric', month: 'long' })} onClose={() => router.replace(`/calendar?on=${month}`, { scroll: false })}><DayList items={days.get(opened)!} /></Sheet>}
    </>
  )
}

const icons = { late: CircleAlert, done: Check, note: FileText }
const iconOf = (item: Pick<Item, 'state' | 'side'>) => (item.state === 'due' ? (item.side === 'lent' ? ArrowDownLeft : ArrowUpRight) : icons[item.state])

/** What falls on one day. Each line leads to its loan. */
function DayList({ items }: { items: Item[] }) {
  const { t, day } = useI18n()
  const [first, more] = useFirst(items)
  return <div className="grid">
    <ul className="divide-y divide-line">
      {first.map((item) => {
        const Icon = iconOf(item)
        return (
          <li key={item.key} data-side={item.side} className="relative flex items-center gap-3.5 py-3.5">
            <span aria-hidden className={`grid size-10 shrink-0 place-items-center rounded-full ${item.state === 'late' ? 'bg-late-tint text-late' : 'bg-tint text-side'}`}><Icon size={18} /></span>
            <span className="min-w-0 grow">
              <Link href={loanHref(item.side, item.id)} className="line-clamp-3 font-semibold break-words after:absolute after:inset-0">{item.name}</Link>
              <span className="block text-sm leading-snug text-ink-soft">{item.what}</span>
              {item.state === 'late' && <span className="block text-sm leading-snug text-late">{t('lateSince', { date: day(item.date) })}</span>}
            </span>
            {item.amount > 0 && <span className="amount">{formatPaise(item.amount)}</span>}
          </li>
        )
      })}
    </ul>
    {more}
  </div>
}

function Agenda({ items }: { items: Item[] }) {
  const { lang } = useI18n()
  const [first, more] = useFirst(items)
  return (
    <div className="panel grid divide-y divide-line py-0! sm:py-0!">
      {[...Map.groupBy(first, (item) => item.date)].map(([date, some]) => (
        <section key={date} aria-label={dayIn(lang, date, { day: 'numeric', month: 'long' })} className="pt-4 pb-1">
          <h3 className="text-sm font-medium text-ink-soft">{dayIn(lang, date, { weekday: 'long', day: 'numeric', month: 'short' })}</h3>
          <DayList items={some} />
        </section>
      ))}
      {more}
    </div>
  )
}

function MonthGrid({ month, days, start }: { month: string; days: Map<string, Item[]>; start: number }) {
  const { t, lang, day, month: monthName } = useI18n()
  const { today } = useBook().book
  const first = `${month}-01`
  const weekday = new Date(`${first}T00:00:00Z`).getUTCDay() || 7
  const lead = (weekday - start + 7) % 7
  const length = new Date(Date.parse(addMonths(first, 1)) - 86_400_000).getUTCDate()
  const weeks = Array.from({ length: Math.ceil((lead + length) / 7) }, (_, week) => Array.from({ length: 7 }, (_, i) => week * 7 + i - lead + 1))
  const labels = {
    lent: { due: t('calToCollect'), late: t('late'), done: t('calReceived'), note: t('calNoteEnds') },
    owe: { due: t('calToPay'), late: t('late'), done: t('calPaid'), note: t('calNoteEnds') },
  }
  return (
    <div className="overflow-hidden rounded-panel bg-surface ring-1 ring-line @max-[40rem]:hidden">
      <table className="w-full table-fixed border-collapse">
        <caption className="sr-only">{monthName(month, 'long')}</caption>
        {/* 1 January 2023 was a Sunday. */}
        <thead><tr>{weeks[0]!.map((_, i) => <th key={i} scope="col" className="px-2 pt-3 pb-2 text-left text-sm font-medium text-ink-soft">{dayIn(lang, `2023-01-0${((start + i) % 7) + 1}`, { weekday: 'short' })}</th>)}</tr></thead>
        <tbody>
          {weeks.map((week) => (
            <tr key={week[0]} className="divide-x divide-line border-t border-line">
              {week.map((n) => {
                if (n < 1 || n > length) return <td key={n} className="bg-paper/60" />
                const date = `${month}-${String(n).padStart(2, '0')}`
                const groups = [...Map.groupBy(days.get(date) ?? [], (item) => `${item.side} ${item.state}`).values()]
                return (
                  <td key={n} aria-current={date === today ? 'date' : undefined} className="relative h-28 p-1.5 align-top transition-colors has-[a:hover]:bg-paper">
                    <span className={`grid size-7 place-items-center rounded-full text-sm tabular-nums ${date === today ? 'bg-ink font-semibold text-surface' : date < today ? 'text-ink-soft' : ''}`}><span className="optical">{n}</span></span>
                    {groups.length > 0 && <Link scroll={false} href={`/calendar?on=${date}`} aria-label={`${day(date)}: ${groups.map((items) => `${labels[items[0]!.side][items[0]!.state]} ${items[0]!.state === 'note' ? namesOf(items) : formatPaise(sum(items))}`).join(', ')}`} className="absolute inset-0 rounded-sm focus-visible:-outline-offset-2" />}
                    {groups.map((items) => {
                      const { side, state } = items[0]!
                      const Icon = iconOf(items[0]!)
                      return (
                        <span key={side + state} aria-hidden data-side={side} className={`mt-1 block rounded-md px-1.5 pt-1.5 pb-0.5 text-xs leading-snug ${state === 'done' ? 'bg-paper text-ink-soft' : 'bg-tint text-side'}`}>
                          <span className="block font-semibold break-words tabular-nums">{state === 'note' ? labels[side].note : formatPaise(sum(items))}</span>
                          <span className="flex gap-1"><Icon size={13} className={`shrink-0 ${state === 'late' ? 'text-late' : 'text-side'}`} /><span className="truncate">{namesOf(items)}</span></span>
                        </span>
                      )
                    })}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
