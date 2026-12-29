'use client'
import { loanStatus, splitPayment } from '@vaddi/engine'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useRef, useState, type ReactNode } from 'react'
import { Say, useI18n, type Key } from '@/i18n'
import { backend, insertOnce } from '@/lib/backend'
import type { BankLoan, LedgerLine, LentLoan } from '@/lib/book'
import { formatPaise, parseRupees, plainAmount, today } from '@/lib/money'
import { useBook } from './book-provider'
import { text, useSubmit } from './use-submit'

export type Side = 'lent' | 'owe'
/** Every loan row is owned by one of these two columns. */
export const ownerOf = (side: Side, id: string) => (side === 'lent' ? { loan_id: id } : { bank_loan_id: id })

export function DueLabel({ date }: { date: string }) {
  const { t, day } = useI18n()
  const now = useBook().book.today
  if (date > now) return <span>{t('dueOn', { date: day(date) })}</span>
  return <strong className="text-side">{date === now ? t('dueToday') : t('lateSince', { date: day(date) })}</strong>
}

/** The one line that says what a loan needs next. */
export function DueLine({ loan }: { loan: LentLoan | BankLoan }) {
  const { t } = useI18n()
  const due = loan.dues.overdue > 0 ? { date: loan.dues.since!, amount: loan.dues.overdue } : loan.dues.next
  if (loan.settled) return <span className="text-ink-soft">{t('settled')}</span>
  if (!due) return <span className="text-ink-soft">{t('nothingDue')}</span>
  return <span className="flex flex-wrap justify-between gap-x-4"><DueLabel date={due.date} /><span className="amount">{formatPaise(due.amount)}</span></span>
}

export function Figure({ label, paise }: { label: string; paise: number }) {
  return (
    <div className="flex flex-row-reverse items-baseline justify-between gap-1 sm:flex-col-reverse sm:items-start sm:justify-end">
      <dd className="text-2xl font-bold tabular-nums text-side sm:text-3xl">{formatPaise(paise)}</dd>
      <dt>{label}</dt>
    </div>
  )
}

/** The title band shared by the list pages and the loan pages. */
export function Heading({ side, title, back, children }: { side: Side; title: string; back?: boolean; children?: ReactNode }) {
  const { t } = useI18n()
  return (
    <div>
      {back && <Link href={`/${side}`} className="link">{t(side)}</Link>}
      <h1 className="mt-1 text-3xl leading-snug font-bold break-words text-side sm:text-4xl sm:leading-snug">{title}</h1>
      {children}
    </div>
  )
}

/** The list of loans on one side: running ones first, settled ones folded away. */
export function LoanList<T extends LentLoan | BankLoan>({ side, loans, row }: { side: Side; loans: T[]; row: (loan: T) => { name: string; line: string } }) {
  const { t } = useI18n()
  const list = (some: T[]) => (
    <ul className="rounded-sm bg-page">
      {some.map((loan) => {
        const { name, line } = row(loan)
        return (
          <li key={loan.id} className="border-b border-rule last:border-0">
            <Link href={`/${side}/${loan.id}`} className="grid grid-cols-[1fr_auto] gap-x-4 px-4 py-4 hover:bg-tint sm:px-6">
              <span className="truncate text-xl font-semibold">{name}</span>
              <span className="amount text-xl font-semibold text-side">{formatPaise(Math.max(loan.status.principalDue, 0))}</span>
              <span className="col-span-2 text-ink-soft">{line}</span>
              <span className="col-span-2"><DueLine loan={loan} /></span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
  const running = loans.filter((loan) => !loan.settled)
  const settled = loans.filter((loan) => loan.settled)
  return (
    <>
      {running.length > 0 && list(running)}
      {settled.length > 0 && <details><summary className="cursor-pointer py-2 font-semibold">{t('settledCount', { count: settled.length })}</summary>{list(settled)}</details>}
    </>
  )
}

type Towards = 'interest' | 'principal' | 'both' | 'emi'

/** Records money received on a loan given, or paid on a bank loan. */
export function PaymentForm({ side, loan, isEmi }: { side: Side; loan: LentLoan | BankLoan; isEmi?: boolean }) {
  const { t } = useI18n()
  const { refresh } = useBook()
  const ids = useRef({ payment: crypto.randomUUID(), first: crypto.randomUUID(), second: crypto.randomUUID() })
  const isLent = side === 'lent'
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const amount = parseRupees(text(form, 'amount'))
    if (!amount) throw new Say('enterAmount')
    const paid_on = text(form, 'date')
    const towards = text(form, 'towards') as Towards
    const split = towards === 'interest' ? { interest: amount, principal: 0 }
      : towards === 'principal' ? { interest: 0, principal: amount }
      : splitPayment(loanStatus(loan.terms, loan.payments, paid_on).interestDue, amount)
    const parts = [
      { id: ids.current.first, kind: 'interest', amount_paise: split.interest },
      { id: ids.current.second, kind: 'principal', amount_paise: split.principal },
    ].filter((part) => part.amount_paise > 0)
    await insertOnce('ledger_entries', ...parts.map((part) => ({
      ...part, ...ownerOf(side, loan.id), paid_on, payment_id: ids.current.payment, is_emi: towards === 'emi', note: text(form, 'note') || null,
    })))
    await refresh()
  })
  const options: [Towards, Key][] = [
    ...(isEmi ? [['emi', 'towardsEmi'] as [Towards, Key]] : []),
    ['interest', isLent ? 'towardsVaddi' : 'towardsInterest'],
    ['principal', isEmi ? 'towardsExtra' : 'towardsPrincipal'],
    ...(isEmi ? [] : [['both', isLent ? 'towardsBothVaddi' : 'towardsBothInterest'] as [Towards, Key]]),
  ]
  // Only money already due is filled in, so pressing Save twice cannot record next month too.
  const due = loan.dues.overdue
  return (
    <form onSubmit={onSubmit} className="sheet form-grid">
      <h2 className="text-2xl font-semibold">{t('recordPayment')}</h2>
      <label className="field">{t(isLent ? 'amountReceived' : 'amountPaid')}
        <input name="amount" inputMode="decimal" required defaultValue={due > 0 ? plainAmount(due) : ''} />
      </label>
      <label className="field">{t('paidTowards')}
        <select name="towards">{options.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select>
      </label>
      <label className="field">{t(isLent ? 'dateReceived' : 'datePaid')}<input name="date" type="date" required defaultValue={today()} min={loan.start_date} max={today()} /></label>
      <label className="field">{t('noteOptional')}<input name="note" maxLength={500} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="wide"><button className="button" disabled={busy}>{t('savePayment')}</button></div>
    </form>
  )
}

export function Ledger({ side, loan }: { side: Side; loan: LentLoan | BankLoan }) {
  const { t } = useI18n()
  const interest = side === 'lent' ? 'whatVaddi' : 'whatInterest'
  const what = (line: LedgerLine): Key => (line.isEmi ? 'whatEmi' : !line.principal ? interest : !line.interest ? 'whatPrincipalOnly' : 'whatBoth')
  return (
    <section aria-labelledby="ledger">
      <h2 id="ledger" className="mb-3 text-2xl font-semibold">{t('ledger')}</h2>
      <ol className="rounded-sm bg-page">
        <Row date={loan.start_date} text={t(side === 'lent' ? 'loanGiven' : 'loanTaken')} paise={loan.principal_paise} />
        {loan.lines.map((line) => (
          <Row
            key={line.id}
            date={line.date}
            text={t(side === 'lent' ? 'received' : 'paid', { what: t(what(line), { what: t(interest) }) })}
            paise={line.interest + line.principal}
            split={line.interest && line.principal ? t('paymentSplit', { what: t(interest), interest: formatPaise(line.interest), principal: formatPaise(line.principal) }) : undefined}
            note={line.note}
            reversed={line.reversed}
          >
            {!line.reversed && <Reverse entryIds={line.entryIds} />}
          </Row>
        ))}
      </ol>
    </section>
  )
}

/** One ruled line of the book, with the date left of the margin. */
function Row({ date, text, note, split, paise, reversed, children }: { date: string; text: string; note?: string | null; split?: string; paise: number; reversed?: string; children?: ReactNode }) {
  const { t, day } = useI18n()
  const struck = reversed ? 'text-ink-soft line-through' : ''
  return (
    <li className="grid grid-cols-[7.25rem_1fr] border-b border-rule last:border-0">
      <span className="border-r-2 border-side px-3 py-3 whitespace-nowrap">{day(date)}</span>
      <div className="grid grid-cols-[1fr_auto] gap-x-3 px-3 py-3 sm:px-5">
        <span className={struck || 'font-medium'}>{text}</span>
        <span className={`amount ${struck || 'font-semibold'}`}>{formatPaise(paise)}</span>
        {split && <span className={`col-span-2 ${struck || 'text-ink-soft'}`}>{split}</span>}
        {(note || reversed) && <span className="col-span-2 break-words text-ink-soft">{reversed ? t('reversed', { reason: reversed }) : note}</span>}
        {children && <div className="col-span-2">{children}</div>}
      </div>
    </li>
  )
}

function Reverse({ entryIds }: { entryIds: string[] }) {
  const { t } = useI18n()
  const { refresh } = useBook()
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const { error } = await backend().from('ledger_reversals').insert(entryIds.map((entry_id) => ({ entry_id, reason: text(form, 'reason') })))
    // A conflict means it is already reversed, from another tab or a lost reply.
    if (error && error.code !== 'WRITE_CONFLICT') throw new Error(error.message)
    await refresh()
  })
  if (!open) return <button className="link text-ink-soft" onClick={() => setOpen(true)}>{t('reverse')}</button>
  return (
    <form onSubmit={onSubmit} className="mt-2 grid gap-3">
      <label className="field">{t('whyWrong')}<input name="reason" required pattern=".*\S.*" maxLength={500} autoFocus /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap items-center gap-5">
        <button className="button" disabled={busy}>{t('reverseEntry')}</button>
        <button type="button" className="link" onClick={() => setOpen(false)}>{t('keepIt')}</button>
      </div>
    </form>
  )
}

/** A delete link that asks once more before it acts. */
export function ConfirmDelete({ label, ask, onDelete }: { label: string; ask: string; onDelete: () => Promise<void> }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(onDelete)
  if (!open) return <button className="link text-ink-soft" onClick={() => setOpen(true)}>{label}</button>
  return (
    <form onSubmit={onSubmit} data-side="owe" className="grid gap-3 rounded-sm bg-tint p-3">
      <p className="font-medium text-ink">{ask}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap items-center gap-5">
        <button className="button" disabled={busy}>{t('delete')}</button>
        <button type="button" className="link text-ink" onClick={() => setOpen(false)}>{t('keepIt')}</button>
      </div>
    </form>
  )
}

/** Only for a loan added by mistake: once a payment exists the database refuses. */
export function DeleteLoan({ side, loan }: { side: Side; loan: LentLoan | BankLoan }) {
  const { t } = useI18n()
  const router = useRouter()
  const { refresh } = useBook()
  if (loan.lines.length > 0) return null
  return (
    <ConfirmDelete label={t('deleteLoan')} ask={t('deleteLoanAsk')} onDelete={async () => {
      const { error } = await backend().from(side === 'lent' ? 'loans' : 'bank_loans').delete().eq('id', loan.id)
      if (error) throw new Error(error.message)
      router.replace(`/${side}`)
      await refresh()
    }} />
  )
}
