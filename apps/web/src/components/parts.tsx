'use client'
import { loanStatus } from '@vaddi/engine'
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, CircleAlert, CircleCheck, Clock, CloudUpload, Flag, Landmark } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState, type ReactNode } from 'react'
import { useI18n, type Key } from '@/i18n'
import { backend } from '@/lib/backend'
import { lineKind, type BankLoan, type HistoryItem, type LentLoan } from '@/lib/book'
import { sure } from '@/lib/changes'
import { formatPaise } from '@/lib/money'
import { useBook } from './book-provider'
import { usePhoto } from './use-photo'
import { text, useSubmit } from './use-submit'

export type Side = 'lent' | 'owe'
export type Loan = LentLoan | BankLoan
/** Every row that belongs to a loan points at it through one of these two columns. */
export const ownerOf = (side: Side, id: string) => (side === 'lent' ? { loan_id: id } : { bank_loan_id: id })

/** A loan's own page. The id is a parameter, not a path, so the page also works offline and inside the phone app. */
export const loanHref = (side: Side, id: string) => `/${side}?id=${id}`
export const personHref = (id: string) => `/people?id=${id}`

/** A borrower's picture or initial, or a bank. Indian scripts join several characters into one letter, so letters are split by script rules. */
export function Portrait({ side, name, photo, large }: { side: Side; name: string; photo?: string; large?: boolean }) {
  const [first] = new Intl.Segmenter().segment(name.trim())
  const url = usePhoto(photo)
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element -- a private picture held in memory; there is nothing to optimise
    return <img src={url} alt={''} className={`shrink-0 rounded-full object-cover ring-1 ring-line ${large ? 'size-16' : 'size-11'}`} />
  }
  return (
    <span aria-hidden data-side={side} className={`grid shrink-0 place-items-center rounded-full bg-tint font-semibold text-side ${large ? 'size-16 text-2xl' : 'size-11 text-lg'}`}>
      {side === 'owe' ? <Landmark size={large ? 28 : 20} /> : <span className="optical">{first?.segment.toUpperCase()}</span>}
    </span>
  )
}

/** What a loan needs next, or null when nothing is waiting. */
export function dueOf(loan: Loan) {
  if (loan.settled) return null
  if (loan.dues.overdue > 0) return { date: loan.dues.since!, amount: loan.dues.overdue }
  return loan.dues.next ?? ('final' in loan ? loan.final : null)
}

export function DueChip({ date }: { date: string }) {
  const { t, day } = useI18n()
  const now = useBook().book.today
  if (date < now) return <span className="chip late"><CircleAlert aria-hidden size={14} />{t('lateSince', { date: day(date) })}</span>
  if (date === now) return <span className="chip late"><Clock aria-hidden size={14} />{t('dueToday')}</span>
  return <span className="chip">{t('dueOn', { date: day(date) })}</span>
}

export function StatusChip({ loan }: { loan: Loan }) {
  const { t } = useI18n()
  const due = dueOf(loan)
  if (loan.closing?.reason === 'written_off') return <span className="chip"><Flag aria-hidden size={14} />{t('closedLost')}</span>
  if (loan.settled) return <span className="chip done"><CircleCheck aria-hidden size={14} />{t('settled')}</span>
  return due ? <DueChip date={due.date} /> : <span className="chip">{t('nothingDue')}</span>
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
export function Bar({ done, total }: { done: number; total: number }) {
  return <span aria-hidden className="block h-2 overflow-hidden rounded-full bg-tint"><span className="block h-full rounded-full bg-mark" style={{ width: `${Math.min(total ? (done / total) * 100 : 0, 100)}%` }} /></span>
}

/** The top of a page: where you are, and the main thing to do here. */
export function Heading({ title, detail, back, portrait, children }: { title: string; detail?: ReactNode; back?: { href: string; label: string }; portrait?: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid gap-4">
      {back && <Link href={back.href} className="-ml-1 inline-flex min-h-8 items-center gap-1 justify-self-start font-medium text-ink-soft transition-colors hover:text-ink"><ChevronLeft aria-hidden size={18} /><span className="optical">{back.label}</span></Link>}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex min-w-0 items-center gap-4">
          {portrait}
          <div className="min-w-0">
            <h1 className="text-3xl leading-tight font-semibold break-words">{title}</h1>
            {detail && <div className="mt-1 text-ink-soft">{detail}</div>}
          </div>
        </div>
        {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
      </div>
    </div>
  )
}

/** The loans on one side: running ones first, settled ones folded away. */
export function LoanList<T extends Loan>({ side, loans, row }: { side: Side; loans: T[]; row: (loan: T) => { name: string; photo?: string; line: string } }) {
  const { t } = useI18n()
  const list = (some: T[]) => (
    <ul className="panel divide-y divide-line py-0! sm:py-0!">
      {some.map((loan) => {
        const { name, photo, line } = row(loan)
        return (
          <li key={loan.id}>
            <Link href={loanHref(side, loan.id)} className="group -mx-5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-5 py-4 transition-colors hover:bg-paper sm:-mx-6 sm:px-6 @2xl:grid-cols-[auto_minmax(0,1fr)_auto_9rem_auto]">
              <Portrait side={side} name={name} photo={photo} />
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
  const dueDate = (loan: T) => dueOf(loan)?.date ?? '9999'
  const running = loans.filter((loan) => !loan.settled).sort((a, b) => dueDate(a).localeCompare(dueDate(b)))
  const settled = loans.filter((loan) => loan.settled)
  return (
    <>
      {running.length > 0 && list(running)}
      {settled.length > 0 && <details className="grid gap-4"><summary className="mb-3 cursor-pointer font-medium text-ink-soft hover:text-ink">{t('settledCount', { count: settled.length })}</summary>{list(settled)}</details>}
    </>
  )
}

/** A loan's terms in one line. */
export function useLoanLine() {
  const { t, day } = useI18n()
  return {
    lentLine: (loan: LentLoan) => t('numberAnd', {
      number: loan.number ? t('loanNumber', { number: loan.number }) : t('loanNumberNew'), // the server gives the number
      rest: t('loanLine', { principal: formatPaise(loan.principal_paise), rate: formatPaise(loan.rate / 12), date: day(loan.start_date) }),
    }),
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

/** Entries from both sides. The arrow and the sign show which way the money moved; the colour shows which side it belongs to. */
export function HistoryList({ items }: { items: HistoryItem[] }) {
  const { t, day } = useI18n()
  const nameOf = useEntryName()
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
              <span className="block truncate text-sm text-ink-soft">{item.reversed !== undefined ? t('reversed', { reason: item.reversed }) : item.number ? t('numberAnd', { number: t('loanNumber', { number: item.number }), rest: nameOf(item.side, item.what) }) : nameOf(item.side, item.what)}</span>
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

/** One loan's entries, newest first, with the principal left after each. */
export function Passbook({ side, loan }: { side: Side; loan: Loan }) {
  const { t, day } = useI18n()
  const nameOf = useEntryName()
  const interest = t(side === 'lent' ? 'whatVaddi' : 'whatInterest')
  const balance = (date: string) => loanStatus(loan.terms, loan.payments, date).principalDue
  const columns = 'grid grid-cols-[1fr_auto] gap-x-4 @lg:grid-cols-[6.5rem_1fr_7rem_7rem]'
  return (
    <section aria-labelledby="passbook" className="panel">
      <h2 id="passbook" className="panel-title">{t('ledger')}</h2>
      <div aria-hidden className={`${columns} mt-4 border-b border-line pb-2 text-sm text-ink-soft @max-lg:hidden`}>
        <span>{t('date')}</span><span>{t('details')}</span><span className="text-right">{t('amount')}</span><span className="text-right">{t('balance')}</span>
      </div>
      <ol className="divide-y divide-line">
        {loan.lines.toReversed().map((line) => {
          const struck = line.reversed !== undefined ? 'text-ink-soft line-through' : ''
          return (
            <li key={line.id} className={`${columns} py-3`}>
              <span className="text-ink-soft @max-lg:order-1 @max-lg:col-span-2 @max-lg:text-sm">{day(line.date)}</span>
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-4">
                <span className={`font-medium ${struck}`}>{nameOf(side, lineKind(line))}</span>
                {line.waiting ? <NotSent /> : line.reversed === undefined && !loan.closing && <Reverse entryIds={line.entryIds} />}
                {line.interest > 0 && line.principal > 0 && <span className={`basis-full text-sm ${struck || 'text-ink-soft'}`}>{t('paymentSplit', { what: interest, interest: formatPaise(line.interest), principal: formatPaise(line.principal) })}</span>}
                {(line.note || line.mode || line.reversed !== undefined) && <span className="basis-full text-sm break-words text-ink-soft">{line.reversed !== undefined ? t('reversed', { reason: line.reversed }) : [line.mode && t(modes[line.mode as Mode]), line.note].filter(Boolean).join('. ')}</span>}
              </div>
              <span className={`amount ${struck}`}>{formatPaise(line.interest + line.principal)}</span>
              <span className="amount font-normal! text-ink-soft @max-lg:hidden">{line.reversed === undefined && formatPaise(balance(line.date))}</span>
            </li>
          )
        })}
        <li className={`${columns} py-3`}>
          <span className="text-ink-soft @max-lg:order-1 @max-lg:col-span-2 @max-lg:text-sm">{day(loan.start_date)}</span>
          <span className="font-medium">{nameOf(side, 'loan')}</span>
          <span className="amount">{formatPaise(loan.principal_paise)}</span>
          <span className="amount font-normal! text-ink-soft @max-lg:hidden">{formatPaise(loan.principal_paise)}</span>
        </li>
      </ol>
    </section>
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

function Reverse({ entryIds }: { entryIds: string[] }) {
  const { t } = useI18n()
  const { record } = useBook()
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    await record(t('reversedDone'), { table: 'ledger_reversals', rows: entryIds.map((entry_id) => ({ entry_id, reason: text(form, 'reason') })) })
  })
  if (!open) return <button className="cursor-pointer text-sm text-ink-soft underline decoration-line underline-offset-4 transition-colors hover:text-ink hover:decoration-ink" onClick={() => setOpen(true)}>{t('reverse')}</button>
  return (
    <form onSubmit={onSubmit} className="order-last mt-3 grid basis-full gap-3">
      <label className="field">{t('whyWrong')}<input name="reason" required pattern=".*\S.*" maxLength={500} autoComplete="off" /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button className="button" disabled={busy}>{t('reverseEntry')}</button>
        <button type="button" className="button quiet" onClick={() => setOpen(false)}>{t('keepIt')}</button>
      </div>
    </form>
  )
}

/** A delete link that asks once more before it acts. */
export function ConfirmDelete({ label, ask, onDelete }: { label: string; ask: string; onDelete: () => Promise<void> }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(onDelete)
  if (!open) return <button className="link min-h-8 justify-self-start text-sm text-ink-soft" onClick={() => setOpen(true)}>{label}</button>
  return (
    <form onSubmit={onSubmit} className="grid gap-3 rounded-control bg-owe-tint p-4">
      <p className="font-medium">{ask}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button className="button danger" disabled={busy}>{t('delete')}</button>
        <button type="button" className="button quiet" onClick={() => setOpen(false)}>{t('keepIt')}</button>
      </div>
    </form>
  )
}

/** Only for a loan added by mistake: once a payment exists the database refuses. */
export function DeleteLoan({ side, loan }: { side: Side; loan: Loan }) {
  const { t } = useI18n()
  const router = useRouter()
  const { refresh } = useBook()
  if (loan.lines.length > 0 || loan.closing) return null
  return (
    <ConfirmDelete label={t('deleteLoan')} ask={t('deleteLoanAsk')} onDelete={async () => {
      await sure(backend().from(side === 'lent' ? 'loans' : 'bank_loans').delete().eq('id', loan.id))
      router.replace(`/${side}`)
      await refresh()
    }} />
  )
}

