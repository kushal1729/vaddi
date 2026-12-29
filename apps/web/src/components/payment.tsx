'use client'
import { loanStatus, splitPayment } from '@vaddi/engine'
import { useRef, useState } from 'react'
import { Say, useI18n, type Key } from '@/i18n'
import type { BankLoan } from '@/lib/book'
import { formatPaise, parseRupees, plainAmount, today } from '@/lib/money'
import { useBook } from './book-provider'
import { dueOf, modes, ownerOf, type Loan, type Side } from './parts'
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

/** Records money received on a loan given, or paid on a bank loan. */
export function PaymentSheet({ side, loan, onClose }: { side: Side; loan: Loan; onClose: () => void }) {
  const { t, day } = useI18n()
  const { record } = useBook()
  const ids = useRef({ payment: crypto.randomUUID(), first: crypto.randomUUID(), second: crypto.randomUUID() })
  const amountBox = useRef<HTMLInputElement>(null)
  const isLent = side === 'lent'
  const isEmi = !isLent && (loan as BankLoan).repayment === 'emi'
  const name = 'borrower' in loan ? loan.borrower.name : loan.bank_name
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
    await record(t(isLent ? 'savedIn' : 'savedOut', { amount: formatPaise(amount), name }), {
      table: 'ledger_entries',
      rows: parts.map((part) => ({
        ...part, ...ownerOf(side, loan.id), paid_on, payment_id: ids.current.payment, is_emi: towards === 'emi', mode: text(form, 'mode') || null, note: text(form, 'note') || null,
      })),
    })
    onClose()
  })
  const options: [Towards, Key][] = [
    ...(isEmi ? [['emi', 'towardsEmi'] as [Towards, Key]] : []),
    ['interest', isLent ? 'towardsVaddi' : 'towardsInterest'],
    ['principal', isEmi ? 'towardsExtra' : 'towardsPrincipal'],
    ...(isEmi ? [] : [['both', isLent ? 'towardsBothVaddi' : 'towardsBothInterest'] as [Towards, Key]]),
  ]
  // Only money already due is filled in; what falls due later is one tap away.
  const overdue = loan.dues.overdue
  const next = overdue > 0 ? null : dueOf(loan)
  return (
    <Sheet title={t('recordPayment')} detail={name} onClose={onClose}>
      <form onSubmit={onSubmit} data-side={side} className="form-grid">
        <div className="wide grid gap-2">
          <label className="field money">{t(isLent ? 'amountReceived' : 'amountPaid')}
            <input ref={amountBox} name="amount" inputMode="decimal" autoComplete="off" required defaultValue={overdue > 0 ? plainAmount(overdue) : ''} />
          </label>
          {next && <button type="button" className="link min-h-8 justify-self-start text-sm" onClick={() => { amountBox.current!.value = plainAmount(next.amount) }}>{t('useAmount', { amount: formatPaise(next.amount), date: day(next.date) })}</button>}
        </div>
        <label className="field wide">{t('paidTowards')}
          <select name="towards">{options.map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select>
        </label>
        <label className="field">{t(isLent ? 'dateReceived' : 'datePaid')}<input name="date" type="date" required defaultValue={today()} min={loan.start_date} max={today()} /></label>
        <label className="field">{t('paidBy')}
          <select name="mode"><option value="">{t('notSaid')}</option>{Object.entries(modes).map(([mode, label]) => <option key={mode} value={mode}>{t(label)}</option>)}</select>
        </label>
        <label className="field wide">{t('noteOptional')}<input name="note" maxLength={500} autoComplete="off" /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button large wide" disabled={busy}>{t('savePayment')}</button>
      </form>
    </Sheet>
  )
}
