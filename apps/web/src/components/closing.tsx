'use client'
import { addMonths, dueCount, settlement, splitPayment, type BrokenMonth } from '@vaddi/engine'
import { CircleCheck, Flag } from 'lucide-react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useRef, useState } from 'react'
import { Say, useI18n, type Key } from '@/i18n'
import { backend } from '@/lib/backend'
import { sure, type Change } from '@/lib/changes'
import { formatPaise, parseRupees, plainAmount, today } from '@/lib/money'
import { useBook } from './book-provider'
import { Choices, ConfirmDelete, Facts, loanHref, ownerOf, useLoanLine, type Loan, type Side } from './parts'
import { Sheet } from './sheet'
import { text, useSubmit } from './use-submit'

const brokenWords: Record<BrokenMonth, Key> = { days: 'closeByDays', half: 'closeByHalf', full: 'closeByFull' }

/** How a closed loan ended, with a way to open it again. */
export function Closed({ loan }: { loan: Loan }) {
  const { t, day } = useI18n()
  const { refresh, notify } = useBook()
  const { closing, letGo } = loan
  if (!closing) return null
  const lost = closing.reason === 'written_off'
  const values = { date: day(closing.closed_on), amount: formatPaise(letGo) }
  return (
    <section aria-label={t('closeEnded')} className="panel flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
      <div className="flex min-w-0 items-start gap-3">
        {lost ? <Flag aria-hidden size={22} className="mt-0.5 shrink-0 text-ink-soft" /> : <CircleCheck aria-hidden size={22} className="mt-0.5 shrink-0 text-lent" />}
        <div className="min-w-0">
          <p className="text-lg leading-snug font-semibold">{t(lost ? 'closedLostLine' : letGo ? 'closedLetGo' : 'closedLine', values)}</p>
          {closing.note && <p className="mt-1 break-words text-ink-soft">{closing.note}</p>}
        </div>
      </div>
      <ConfirmDelete label={t('reopen')} ask={t('reopenAsk')} act={t('reopen')} onDelete={async () => {
        await sure(backend().from('closings').delete().eq('id', closing.id))
        await refresh()
        notify(t('reopened'))
      }} />
    </section>
  )
}

/** Ends a loan. The last money can be recorded with it, and whatever is left after that is let go, or counted as lost. */
export function CloseLoan({ side, loan }: { side: Side; loan: Loan }) {
  const { t } = useI18n()
  const router = useRouter()
  const closing = useSearchParams().has('close')
  if (loan.settled) return null
  const here = loanHref(side, loan.id)
  return (
    <>
      <Link href={`${here}&close`} scroll={false} className="button quiet justify-self-start">{t('closeLoan')}</Link>
      {closing && <ClosingSheet side={side} loan={loan} onClose={() => router.replace(here, { scroll: false })} />}
    </>
  )
}

function ClosingSheet({ side, loan, onClose }: { side: Side; loan: Loan; onClose: () => void }) {
  const { t, day } = useI18n()
  const { book, record } = useBook()
  const { lentNumber } = useLoanLine()
  const isLent = side === 'lent'
  const ids = useRef({ closing: crypto.randomUUID(), payment: crypto.randomUUID(), first: crypto.randomUUID(), second: crypto.randomUUID() })
  const [date, setDate] = useState(today())
  const [typed, setTyped] = useState('')
  const [reason, setReason] = useState<'settled' | 'written_off'>('settled')
  // A loan cannot end before the last thing that happened on it.
  const earliest = loan.payments.map((payment) => payment.date).sort().at(-1) ?? loan.start_date
  // The lender's own custom is for money they lent. A bank counts in its own way.
  const broken = isLent ? ((book.lender?.broken_month ?? 'days') as BrokenMonth) : 'days'
  const due = date >= earliest && date <= today() ? settlement(loan.terms, loan.payments, date, broken) : null
  const isBroken = due && addMonths(loan.start_date, dueCount(addMonths(loan.start_date, 1), date)) !== date
  const total = due ? due.principal + due.interest : 0
  const left = total - (parseRupees(typed) ?? 0)
  const ending = isLent && left > 0 ? reason : 'settled'

  const { busy, error, onSubmit } = useSubmit(async (form) => {
    if (!due) throw new Say('dateWrong')
    const amount = typed.trim() ? parseRupees(typed) : 0
    if (amount === null) throw new Say('enterAmount')
    const changes: Change[] = []
    if (amount) {
      // Vaddi first, then the principal. Anything above both is extra vaddi.
      const principal = Math.min(splitPayment(due.interest, amount).principal, due.principal)
      const common = { ...ownerOf(side, loan.id), paid_on: date, payment_id: ids.current.payment }
      changes.push({ table: 'ledger_entries', rows: [
        { ...common, id: ids.current.first, kind: 'interest', amount_paise: amount - principal },
        { ...common, id: ids.current.second, kind: 'principal', amount_paise: principal },
      ].filter((row) => row.amount_paise > 0) })
    }
    changes.push({ table: 'closings', rows: [{ id: ids.current.closing, ...ownerOf(side, loan.id), reason: ending, closed_on: date, note: text(form, 'note') || null }] })
    await record(t('loanClosedEvent'), ...changes)
    onClose()
  })
  const sum = (amount: number) => <span className="amount">{formatPaise(amount)}</span>
  return (
    <Sheet title={t('closeLoan')} detail={'borrower' in loan ? t('numberAnd', { number: lentNumber(loan), rest: loan.borrower.name }) : loan.bank_name} onClose={onClose}>
      <form onSubmit={onSubmit} data-side={side} className="grid gap-6">
        <p className="text-ink-soft">{t(isLent ? 'closeLoanHint' : 'closeBankHint')}</p>
        <label className="field">{t('closedOn')}<input name="date" type="date" required value={date} min={earliest} max={today()} onChange={(event) => setDate(event.target.value)} /></label>
        {due && (
          <section aria-label={t('closeOwed', { date: day(date) })} className="grid gap-3 rounded-panel p-5 ring-1 ring-line">
            <h3 className="font-semibold">{t('closeOwed', { date: day(date) })}</h3>
            <Facts rows={[[t('whatPrincipalOnly'), sum(due.principal)], [t(isLent ? 'whatVaddi' : 'whatInterest'), sum(due.interest)], [t('closeTotal'), <span key="total" className="figure text-xl">{formatPaise(total)}</span>]]} />
            {(!isLent || isBroken) && <p className="hint">{t(isLent ? brokenWords[broken] : 'estimateNote')}</p>}
          </section>
        )}
        {isLent && total > 0 && (
          <div className="grid gap-2">
            <label className="field money">{t('closeLast')}<input name="amount" inputMode="decimal" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} /></label>
            <button type="button" className="link min-h-8 justify-self-start text-sm" onClick={() => setTyped(plainAmount(total))}>{t('closeUseAll', { amount: formatPaise(total) })}</button>
          </div>
        )}
        {isLent && left > 0 && <Choices name="reason" legend="howClosed" options={['settled', 'written_off'] as const} value={reason} onChange={setReason} show={(option) => <span className="optical">{t(option === 'settled' ? 'closedSettled' : 'closedLost')}</span>} />}
        {due && (
          <p aria-live="polite" className={`rounded-control px-4 py-3 leading-snug font-medium ${left === 0 ? 'bg-lent-tint text-lent' : 'bg-late-tint text-late'}`}>
            {left === 0 ? t('nothingLeft') : t(left < 0 ? 'closeOver' : !isLent ? 'closeClearing' : ending === 'settled' ? 'closeLeaving' : 'closeLosing', { amount: formatPaise(Math.abs(left)) })}
          </p>
        )}
        <label className="field">{t('noteOptional')}<input name="note" maxLength={500} autoComplete="off" /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button large" disabled={busy}>{t('closeLoan')}</button>
      </form>
    </Sheet>
  )
}
