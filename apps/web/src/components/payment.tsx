'use client'
import { loanStatus, splitPayment } from '@vaddi/engine'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Say, useI18n, type Key } from '@/i18n'
import { lineKind, type BankLoan, type LedgerLine } from '@/lib/book'
import { receipt } from '@/lib/messages'
import { formatPaise, parseRupees, plainAmount, today } from '@/lib/money'
import { useBook } from './book-provider'
import { dueOf, modes, ownerOf, type Loan, type Side } from './parts'
import { canShare, SendMessage, theirLanguage, useLoanName } from './remind'
import { Sheet } from './sheet'
import { text, useSubmit } from './use-submit'

type Towards = 'interest' | 'principal' | 'both' | 'emi'

export function RecordButton({ side, loan, name, main }: { side: Side; loan: Loan; name: string; main?: boolean }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button className={`relative z-1 button ${main ? '' : 'quiet'}`} aria-label={main ? undefined : t('recordFor', { name })} onClick={() => setOpen(true)}>{t(main ? 'recordPayment' : 'record')}</button>
      {open && <PaymentSheet side={side} loan={loan} onClose={() => setOpen(false)} />}
    </>
  )
}

/** What to fill in to begin with. The amount is in hundredths, as everywhere. */
type Draft = { amount?: number; towards?: Towards; date?: string; mode?: string; note?: string }

/** Records money received on a loan given, or paid on a bank loan. With `corrects`, the new payment takes the place of that one. */
export function PaymentSheet({ side, loan, draft, corrects, onSaved, onClose, children }: { side: Side; loan: Loan; draft?: Draft; corrects?: LedgerLine; onSaved?: () => void; onClose: () => void; children?: ReactNode }) {
  const { t, day } = useI18n()
  const { record } = useBook()
  const ids = useRef({ payment: crypto.randomUUID(), first: crypto.randomUUID(), second: crypto.randomUUID() })
  const amountBox = useRef<HTMLInputElement>(null)
  const towardsBox = useRef<HTMLSelectElement>(null)
  const thenReceipt = useRef(false)
  const nameLoan = useLoanName()
  const isLent = side === 'lent'
  const isEmi = !isLent && (loan as BankLoan).repayment === 'emi'
  const name = 'borrower' in loan ? loan.borrower.name : loan.bank_name
  const filled: Draft | undefined = corrects ? { amount: corrects.interest + corrects.principal, towards: lineKind(corrects), date: corrects.date, mode: corrects.mode ?? '', note: corrects.note ?? '' } : draft
  // A corrected payment is split as if the wrong one had never been there.
  const others = corrects
    ? loan.lines.filter((line) => line.id !== corrects.id && line.reversed === undefined).flatMap(({ date, interest, principal }) => [{ kind: 'interest', amount: interest, date } as const, { kind: 'principal', amount: principal, date } as const])
    : loan.payments
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const amount = parseRupees(text(form, 'amount'))
    if (!amount) throw new Say('enterAmount')
    const paid_on = text(form, 'date')
    const towards = text(form, 'towards') as Towards
    const split = towards === 'interest' ? { interest: amount, principal: 0 }
      : towards === 'principal' ? { interest: 0, principal: amount }
      : splitPayment(loanStatus(loan.terms, others, paid_on).interestDue, amount)
    const parts = [
      { id: ids.current.first, kind: 'interest', amount_paise: split.interest },
      { id: ids.current.second, kind: 'principal', amount_paise: split.principal },
    ].filter((part) => part.amount_paise > 0)
    await record(corrects ? t('correctedDone') : t(isLent ? 'savedIn' : 'savedOut', { amount: formatPaise(amount), name }), {
      table: 'ledger_entries',
      rows: parts.map((part) => ({
        ...part, ...ownerOf(side, loan.id), paid_on, payment_id: ids.current.payment, is_emi: towards === 'emi', mode: text(form, 'mode') || null, note: text(form, 'note') || null, ...(corrects && { corrects_id: corrects.id }),
      })),
    })
    onSaved?.()
    onClose()
    if (thenReceipt.current) showReceipt({ loan: loan.id, payment: ids.current.payment })
  })
  const options: [Towards, Key][] = [
    ...(isEmi ? [['emi', 'towardsEmi'] as [Towards, Key]] : []),
    ['interest', isLent ? 'towardsVaddi' : 'towardsInterest'],
    ['principal', isEmi ? 'towardsExtra' : 'towardsPrincipal'],
    ...(isEmi ? [] : [['both', isLent ? 'towardsBothVaddi' : 'towardsBothInterest'] as [Towards, Key]]),
  ]
  // Only money already due is filled in; what falls due later is one tap away.
  const overdue = loan.dues.overdue
  const next = corrects || overdue > 0 ? null : dueOf(loan)
  const amount = filled?.amount ?? overdue
  return (
    <Sheet title={t(corrects ? 'correctEntry' : 'recordPayment')} detail={'borrower' in loan ? nameLoan(loan) : name} onClose={onClose}>
      <form onSubmit={onSubmit} data-side={side} className="form-grid">
        {corrects && <p className="wide text-ink-soft">{t('correctHint')}</p>}
        <div className="wide grid gap-2">
          <label className="field money">{t(isLent ? 'amountReceived' : 'amountPaid')}
            <input ref={amountBox} name="amount" inputMode="decimal" autoComplete="off" required defaultValue={amount > 0 ? plainAmount(amount) : ''} />
          </label>
          {next && <button type="button" className="link min-h-8 justify-self-start text-sm" onClick={() => {
            amountBox.current!.value = plainAmount(next.amount)
            if (next === loan.final && !isEmi) towardsBox.current!.value = 'both' // it holds the principal as well as the interest
          }}>{t('useAmount', { amount: formatPaise(next.amount), date: day(next.date) })}</button>}
        </div>
        <label className="field wide">{t('paidTowards')}
          <select ref={towardsBox} name="towards" defaultValue={filled?.towards}>{options.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select>
        </label>
        <label className="field">{t(isLent ? 'dateReceived' : 'datePaid')}<input name="date" type="date" required defaultValue={filled?.date ?? today()} min={loan.start_date} max={today()} /></label>
        <label className="field">{t('paidBy')}
          <select name="mode" defaultValue={filled?.mode}><option value="">{t('notSaid')}</option>{Object.entries(modes).map(([mode, label]) => <option key={mode} value={mode}>{t(label)}</option>)}</select>
        </label>
        <label className="field wide">{t('noteOptional')}<input name="note" maxLength={500} autoComplete="off" defaultValue={filled?.note} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="wide grid gap-3">
          <button className="button large" disabled={busy} onClick={() => { thenReceipt.current = false }}>{t(corrects ? 'saveCorrection' : 'savePayment')}</button>
          {'borrower' in loan && (loan.borrower.phone || canShare()) && <button className="button quiet large disabled:before:hidden" disabled={busy} onClick={() => { thenReceipt.current = true }}>{t('saveAndReceipt')}</button>}
        </div>
      </form>
      {children && <div className="mt-6 grid border-t border-line pt-5">{children}</div>}
    </Sheet>
  )
}

type Paid = { loan: string; payment: string }
const PAID = 'vaddi.paid'
/** Opens the receipt for a payment that is in the book. */
export const showReceipt = (paid: Paid) => window.dispatchEvent(new CustomEvent<Paid>(PAID, { detail: paid }))

/** Where receipts open: in the frame, because the row that was paid may leave its page at that moment. */
export function Receipts() {
  const { t, lang } = useI18n()
  const { owner, book, notify } = useBook()
  const nameLoan = useLoanName()
  const [paid, setPaid] = useState<Paid>()
  const spot = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    // The frame holds this twice, in the sidebar and in the phone's header. Only the one on screen answers.
    const open = (event: Event) => { if (spot.current!.getClientRects().length) setPaid((event as CustomEvent<Paid>).detail) }
    window.addEventListener(PAID, open)
    return () => window.removeEventListener(PAID, open)
  }, [])
  const loan = book.lent.find(({ id }) => id === paid?.loan)
  const line = loan?.lines.find(({ id }) => id === paid?.payment)
  const close = () => setPaid(undefined)
  async function sent(copied: boolean) {
    if (copied) notify(t('copied'))
    close()
  }
  return (
    <span ref={spot}>
      {loan && line && createPortal(
        <Sheet title={t('receiptTitle')} detail={nameLoan(loan)} onClose={close}>
          <SendMessage draft={receipt(theirLanguage(loan, lang), loan, line, book.lender, owner.name)} lang={theirLanguage(loan, lang)} loan={loan} onSent={sent} />
        </Sheet>, document.body)}
    </span>
  )
}
