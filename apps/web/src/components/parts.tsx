'use client'
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Clock, CloudUpload, Flag, Landmark, Search } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { useI18n, type Key } from '@/i18n'
import type { BankLoan, HistoryItem, LentLoan } from '@/lib/book'
import { formatPaise } from '@/lib/money'
import { useBook } from './book-provider'
import { usePhoto } from './use-photo'
import { useSubmit } from './use-submit'

export type Side = 'lent' | 'owe'
export type Loan = LentLoan | BankLoan
/** Every row that belongs to a loan points at it through one of these two columns. */
export const ownerOf = (side: Side, id: string) => (side === 'lent' ? { loan_id: id } : { bank_loan_id: id })

/** A loan's own page. The id is a parameter, not a path, so the page also works offline and inside the phone app. */
export const loanHref = (side: Side, id: string) => `/${side}?id=${id}`
export const personHref = (id: string) => `/people?id=${id}`

/**
 * A borrower's picture or initial, or a bank. `mark` replaces the initial, such as a loan's number.
 * Indian scripts join several characters into one letter, so letters are split by script rules.
 */
export function Portrait({ side, name, photo, mark, large, huge }: { side?: Side; name: string; photo?: string; mark?: string; large?: boolean; huge?: boolean }) {
  const [first] = new Intl.Segmenter().segment(name.trim())
  const url = usePhoto(photo)
  const size = huge ? 'size-20 text-3xl' : large ? 'size-16 text-2xl' : 'size-11 text-lg'
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- a private picture held in memory; there is nothing to optimise
    return <img src={url} alt={''} className={`shrink-0 rounded-full object-cover ring-1 ring-line ${size}`} />
  }
  return (
    <span aria-hidden data-side={side} className={`grid shrink-0 place-items-center rounded-full bg-tint font-semibold text-side ${size}`}>
      {side === 'owe' ? <Landmark size={large ? 28 : 20} /> : <span className="optical">{mark ?? first?.segment.toUpperCase()}</span>}
    </span>
  )
}

/** What a loan needs next, or null when nothing is waiting. */
export function dueOf(loan: Loan) {
  if (loan.settled) return null
  if (loan.dues.overdue > 0) return { date: loan.dues.since!, amount: loan.dues.overdue }
  return loan.dues.next ?? ('final' in loan ? loan.final : null)
}
/** The day that matters first: interest that is late or due next, or the principal if it was to be back sooner. */
export const dueDateOf = (loan: Loan) => [dueOf(loan)?.date, loan.final?.date].flatMap((date) => date ?? []).sort()[0]

export function DueChip({ date }: { date: string }) {
  const { t, day } = useI18n()
  const now = useBook().book.today
  if (date < now) return <span className="chip late"><CircleAlert aria-hidden size={14} />{t('lateSince', { date: day(date) })}</span>
  if (date === now) return <span className="chip late"><Clock aria-hidden size={14} />{t('dueToday')}</span>
  return <span className="chip">{t('dueOn', { date: day(date) })}</span>
}

export function StatusChip({ loan }: { loan: Loan }) {
  const { t } = useI18n()
  const due = dueDateOf(loan)
  if (loan.closing?.reason === 'written_off') return <span className="chip"><Flag aria-hidden size={14} />{t('closedLost')}</span>
  if (loan.settled) return <span className="chip done"><CircleCheck aria-hidden size={14} />{t('settled')}</span>
  return due ? <DueChip date={due} /> : <span className="chip">{t('nothingDue')}</span>
}

export function Stat({ label, value, children }: { label: string; value: string; children?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="figure mt-1 text-2xl">{value}</dd>
      {children && <dd className="mt-2 text-sm text-ink-soft">{children}</dd>}
    </div>
  )
}

/** One choice out of a few, all visible. It applies at once. */
export function Choices<T extends string>({ name, legend, hideLegend, options, value, onChange, show }: { name: string; legend: Key; hideLegend?: boolean; options: readonly T[]; value: T; onChange: (value: T) => void; show: (option: T) => ReactNode }) {
  const { t } = useI18n()
  return (
    <fieldset className="min-w-0">
      <legend className={hideLegend ? 'sr-only' : 'mb-2 font-medium'}>{t(legend)}</legend>
      <div className={`grid gap-3 ${options.length === 4 ? 'grid-cols-2 @md:grid-cols-4' : 'grid-cols-[repeat(auto-fit,minmax(5rem,1fr))]'}`}>
        {options.map((option) => (
          <label key={option} className="choice">
            <input type="radio" name={name} value={option} checked={option === value} onChange={() => onChange(option)} className="sr-only" />
            {show(option)}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
/** Room for a few lines of notes. */
export function NotesField({ value }: { value?: string | null }) {
  const { t } = useI18n()
  return (
    <label className="field wide">{t('notesOptional')}
      <textarea name="notes" maxLength={1000} rows={2} defaultValue={value ?? ''} className="field-sizing-content min-h-20 resize-none" />
    </label>
  )
}

export function Bar({ done, total }: { done: number; total: number }) {
  return <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-tint"><span className="block h-full rounded-full bg-mark" style={{ width: `${Math.min(total ? (done / total) * 100 : 0, 100)}%` }} /></span>
}

/** Short facts, one on a line. The ones with nothing to say are left out. */
export function Facts({ rows }: { rows: [label: string, value: ReactNode][] }) {
  return (
    <dl className="divide-y divide-line">
      {rows.filter(([, value]) => value).map(([label, value]) => (
        <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-0.5 py-2.5 first:pt-0 last:pb-0">
          <dt className="text-ink-soft">{label}</dt>
          <dd className="min-w-0 font-medium break-words">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** The top of a page: where you are, and the main thing to do here. */
export function Heading({ title, detail, back, portrait, children }: { title: string; detail?: ReactNode; back?: { href: string; label: string }; portrait?: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid gap-4">
      {back && <Link href={back.href} className="-ml-1 inline-flex min-h-8 max-w-full items-center gap-1 justify-self-start font-medium text-ink-soft transition-colors hover:text-ink"><ChevronLeft aria-hidden size={18} className="shrink-0" /><span className="optical truncate">{back.label}</span></Link>}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 items-center gap-4">
          {portrait}
          <div className="min-w-0">
            <h1 className="text-3xl leading-tight font-semibold break-words">{title}</h1>
            {detail && <div className="mt-1 text-ink-soft">{detail}</div>}
          </div>
        </div>
        {children && <div className="flex flex-wrap items-center gap-3 @max-2xl:has-[>:nth-child(2)]:w-full @max-2xl:*:not-only:grow">{children}</div>}
      </div>
    </div>
  )
}

/** A long list, a part at a time: thousands of rows at once would freeze a phone. With `onPaper`, printing draws all of it. */
export function useFirst<T>(items: T[], step = 100, onPaper = false): [first: T[], more: ReactNode] {
  const { t } = useI18n()
  const [most, setMost] = useState(step)
  useEffect(() => {
    if (!onPaper) return
    const all = () => flushSync(() => setMost(Infinity))
    window.addEventListener('beforeprint', all)
    return () => window.removeEventListener('beforeprint', all)
  }, [onPaper])
  const left = items.length - most
  return [items.slice(0, most), left > 0 && <button type="button" className="button quiet my-3 justify-self-center" onClick={() => setMost(most + step)}>{t('showMore', { count: left })}</button>]
}

export function SearchBox({ label, value, onChange, className = '' }: { label: string; value: string; onChange: (typed: string) => void; className?: string }) {
  return (
    <label className={`field relative ${className}`}>
      <span className="sr-only">{label}</span>
      <Search aria-hidden size={18} className="absolute top-3.25 left-3.5 text-ink-soft" />
      <input type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={label} autoComplete="off" className="pl-10! text-ellipsis" />
    </label>
  )
}

/** The loans on one side: running ones first, ended ones folded away while others run. `find` adds a search box once the list is long. */
export function LoanList<T extends Loan>({ side, loans, row, find }: { side: Side; loans: T[]; row: (loan: T) => { name: string; photo?: string; mark?: string; line: string }; find?: boolean }) {
  const { t } = useI18n()
  const [typed, setTyped] = useState('')
  const wanted = typed.trim().toLocaleLowerCase()
  const found = wanted ? loans.filter((loan) => row(loan).name.toLocaleLowerCase().includes(wanted)) : loans
  const list = (some: T[]) => (
    <ul className="panel divide-y divide-line py-0! sm:py-0!">
      {some.map((loan) => {
        const { name, photo, mark, line } = row(loan)
        return (
          <li key={loan.id}>
            <Link href={loanHref(side, loan.id)} className="group -mx-5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-paper sm:-mx-6 sm:px-6 @2xl:grid-cols-[auto_minmax(0,1fr)_auto_9rem_auto]">
              <Portrait side={side} name={name} photo={photo} mark={mark} />
              <span className="min-w-0 @max-xs:col-span-2"><span className="block truncate text-lg leading-snug font-semibold">{name}</span><span className="block text-sm text-ink-soft">{line}</span></span>
              <span className="@max-2xl:order-last @max-2xl:col-span-2 @max-2xl:col-start-2"><StatusChip loan={loan} /></span>
              <span className="amount text-lg @max-2xl:self-start @max-xs:col-span-2 @max-xs:col-start-2 @max-xs:text-left">{formatPaise(loan.principalOut)}</span>
              <ChevronRight aria-hidden size={20} className="hidden text-edge transition-transform group-hover:translate-x-0.5 @2xl:block" />
            </Link>
          </li>
        )
      })}
    </ul>
  )
  // Whoever needs attention first is at the top.
  const dueDate = (loan: T) => dueDateOf(loan) ?? '9999'
  const running = found.filter((loan) => !loan.settled).sort((a, b) => dueDate(a).localeCompare(dueDate(b)))
  const ended = found.filter((loan) => loan.settled) // paid back, closed, or lost
  const [firstRunning, moreRunning] = useFirst(running), [firstEnded, moreEnded] = useFirst(ended)
  return (
    <>
      {find && loans.length > 10 && <SearchBox label={t('search')} value={typed} onChange={setTyped} className="sm:max-w-xs" />}
      {wanted && found.length === 0 && <p role="status" className="text-ink-soft">{t('nothingFound')}</p>}
      {running.length > 0 && <div className="grid">{list(firstRunning)}{moreRunning}</div>}
      {ended.length > 0 && <details open={running.length === 0}><summary className="mb-3 cursor-pointer font-medium text-ink-soft hover:text-ink">{t('endedCount', { count: ended.length })}</summary><div className="grid">{list(firstEnded)}{moreEnded}</div></details>}
    </>
  )
}

/** A loan's terms in one line. */
export function useLoanLine() {
  const { t, day } = useI18n()
  const lentNumber = (loan: LentLoan) => (loan.number ? t('loanNumber', { number: loan.number }) : t('loanNumberNew')) // the server gives the number
  const lentTerms = (loan: LentLoan) => t('loanLine', { principal: formatPaise(loan.principal_paise), rate: formatPaise(loan.rate / 12), date: day(loan.start_date) })
  return {
    lentNumber, lentTerms,
    lentLine: (loan: LentLoan) => t('numberAnd', { number: lentNumber(loan), rest: lentTerms(loan) }),
    bankLine: (loan: BankLoan) => t('bankLine', { principal: formatPaise(loan.principal_paise), rate: loan.rate / 100, date: day(loan.start_date) }),
  }
}

/** Names an entry: "Vaddi received", "EMI paid", "Loan given". */
export function useEntryName() {
  const { t } = useI18n()
  return (side: Side, what: HistoryItem['what']) => {
    if (what === 'loan') return t(side === 'lent' ? 'loanGiven' : 'loanTaken')
    if (what === 'closed') return t('loanClosedEvent')
    if (what === 'lost') return t('loanLostEvent')
    const interest = t(side === 'lent' ? 'whatVaddi' : 'whatInterest')
    const name = { interest, emi: t('whatEmi'), principal: t('whatPrincipalOnly'), both: t('whatBoth', { what: interest }) }[what]
    return t(side === 'lent' ? 'received' : 'paid', { what: name })
  }
}

/** Why an entry no longer counts: one of the app's own two reasons, or what its owner wrote. */
export function useWhyGone() {
  const { t } = useI18n()
  return (reason: string) => (reason === 'corrected' ? t('corrected') : reason === 'removed' || reason === '-' ? t('removed') : t('reversed', { reason }))
}

/** Entries from both sides. The arrow and the sign show which way the money moved; the colour shows which side it belongs to. */
export function HistoryList({ items }: { items: HistoryItem[] }) {
  const { t, day } = useI18n()
  const nameOf = useEntryName()
  const whyGone = useWhyGone()
  return (
    <ul className="divide-y divide-line">
      {items.map((item) => {
        const Arrow = item.cashIn === null ? Flag : item.cashIn ? ArrowDownLeft : ArrowUpRight
        const sign = item.cashIn === null ? '' : item.cashIn ? '+' : '−'
        const struck = item.reversed !== undefined ? 'text-ink-soft line-through' : ''
        return (
          <li key={item.id} data-side={item.side} className="relative -mx-5 flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-paper sm:-mx-6 sm:px-6">
            <span aria-hidden className="grid size-10 shrink-0 place-items-center rounded-full bg-tint text-side"><Arrow size={18} /></span>
            <span className="min-w-0 grow">
              <Link href={loanHref(item.side, item.loanId)} className="block truncate font-semibold after:absolute after:inset-0">{item.name}</Link>
              <span className="block truncate text-sm text-ink-soft">{item.reversed !== undefined ? whyGone(item.reversed) : item.number ? t('numberAnd', { number: t('loanNumber', { number: item.number }), rest: nameOf(item.side, item.what) }) : nameOf(item.side, item.what)}</span>
              {item.waiting && <NotSent />}
            </span>
            <span className="shrink-0">
              <span className={`amount block ${struck}`}>{(item.cashIn !== null || item.amount > 0) && `${sign}${formatPaise(item.amount)}`}</span>
              <span className="block text-right text-sm text-ink-soft">{day(item.date)}</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** How money changed hands. */
export const modes = { cash: 'byCash', upi: 'byUpi', bank: 'byBank', cheque: 'byCheque' } as const satisfies Record<string, Key>
export type Mode = keyof typeof modes

/** Marks an entry that only this device has so far. */
export function NotSent() {
  const { t } = useI18n()
  return <span className="chip late mt-1"><CloudUpload aria-hidden size={14} />{t('waitingChip')}</span>
}

/** A link that asks once more before it acts. It deletes, unless `act` names something gentler. */
export function ConfirmDelete({ label, ask, act, onDelete }: { label: string; ask: string; act?: string; onDelete: () => Promise<void> }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(onDelete)
  if (!open) return <button className="link min-h-8 justify-self-start text-sm text-ink-soft" onClick={() => setOpen(true)}>{label}</button>
  return (
    <form onSubmit={onSubmit} className={`grid gap-3 rounded-control p-4 ${act ? 'bg-paper' : 'bg-owe-tint'}`}>
      <p className="font-medium">{ask}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button className={`button ${act ? '' : 'danger'}`} disabled={busy}>{act ?? t('delete')}</button>
        <button type="button" className="button quiet" onClick={() => setOpen(false)}>{t('keepIt')}</button>
      </div>
    </form>
  )
}
