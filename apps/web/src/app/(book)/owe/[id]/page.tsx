'use client'
import Link from 'next/link'
import { use, useRef, useState } from 'react'
import { useBook } from '@/components/book-provider'
import { ConfirmDelete, DeleteLoan, DueLine, Figure, Heading, Ledger, PaymentForm } from '@/components/parts'
import { Proofs } from '@/components/proofs'
import { text, useSubmit } from '@/components/use-submit'
import { Say, useI18n } from '@/i18n'
import { backend, insertOnce } from '@/lib/backend'
import type { BankLoan } from '@/lib/book'
import { formatPaise, parsePercent, today } from '@/lib/money'

export default function BankLoanPage({ params }: PageProps<'/owe/[id]'>) {
  const { id } = use(params)
  const { t, day } = useI18n()
  const { book } = useBook()
  const loan = book.bank.find((l) => l.id === id)
  if (!loan) return <p data-side="owe">{t('loanNotFound')} <Link href="/owe" className="link">{t('seeAll')}</Link></p>
  const { status } = loan
  const uses = loan.uses.filter((use) => use.inUse > 0)
  return (
    <div data-side="owe" className="grid gap-8">
      <Heading side="owe" title={loan.bank_name} back>
        <p className="text-lg">{t('bankLine', { principal: formatPaise(loan.principal_paise), rate: loan.rate / 100, date: day(loan.start_date) })}</p>
        {loan.repayment === 'emi' && <p>{t('emiLine', { amount: formatPaise(loan.emi_paise!), paid: loan.emisPaid, total: loan.emi_months! })}</p>}
        {loan.ends_on && <p>{t('endsLine', { date: day(loan.ends_on) })}</p>}
        {loan.notes && <p className="break-words text-ink-soft">{loan.notes}</p>}
      </Heading>
      <dl className="grid gap-x-10 gap-y-3 sm:grid-cols-3">
        <Figure label={t(status.interestDue < 0 ? 'interestAhead' : 'interestDue')} paise={Math.abs(status.interestDue)} />
        <Figure label={t(status.principalDue < 0 ? 'principalOver' : 'principalLeft')} paise={Math.abs(status.principalDue)} />
        <Figure label={t('interestPaid')} paise={status.interestCollected} />
      </dl>
      <div className="rounded-sm bg-tint p-4 text-lg"><DueLine loan={loan} /></div>
      <div className="grid items-start gap-8 lg:grid-cols-[3fr_2fr]">
        <div className="grid gap-8">
          <PaymentForm key={`${loan.lines.length}:${loan.dues.overdue}`} side="owe" loan={loan} isEmi={loan.repayment === 'emi'} />
          <Ledger side="owe" loan={loan} />
          <p className="text-ink-soft">{t('estimateNote')}</p>
        </div>
        <div className="grid gap-8">
          <section aria-labelledby="uses" className="sheet grid gap-3">
            <h2 id="uses" className="text-2xl font-semibold">{t('lentFromThis')}</h2>
            {uses.length === 0 ? <p>{t('noneLentFromThis')}</p> : (
              <ul>
                {uses.map((use) => (
                  <li key={use.loan_id} data-side="lent" className="flex justify-between gap-4 border-b border-rule py-2">
                    <Link href={`/lent/${use.loan_id}`} className="link truncate text-side">{book.lent.find((l) => l.id === use.loan_id)!.borrower.name}</Link>
                    <span className="amount">{formatPaise(use.inUse)}</span>
                  </li>
                ))}
              </ul>
            )}
            {loan.free > 0 && <p>{t('notLentYet', { amount: formatPaise(loan.free) })}</p>}
          </section>
          <Proofs side="owe" loanId={id} documents={loan.documents} usual={loan.kind === 'gold' ? 'gold_receipt' : 'agreement'} />
          <RateChanges key={loan.changes.length} loan={loan} />
          <DeleteLoan side="owe" loan={loan} />
        </div>
      </div>
    </div>
  )
}

function RateChanges({ loan }: { loan: BankLoan }) {
  const { t, day } = useI18n()
  const { refresh } = useBook()
  const id = useRef(crypto.randomUUID())
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const rate = parsePercent(text(form, 'rate'))
    if (rate === null || rate > 100000) throw new Say('enterRate')
    await insertOnce('bank_rate_changes', { id: id.current, bank_loan_id: loan.id, annual_bps: rate, changed_on: text(form, 'from') })
    await refresh()
  })
  return (
    <section className="grid gap-3">
      {loan.changes.map((change) => {
        const line = t('rateFrom', { rate: change.annual_bps / 100, date: day(change.changed_on) })
        return (
          <div key={change.id} className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span>{line}</span>
            <ConfirmDelete label={t('delete')} ask={line} onDelete={async () => {
              const { error } = await backend().from('bank_rate_changes').delete().eq('id', change.id)
              if (error) throw new Error(error.message)
              await refresh()
            }} />
          </div>
        )
      })}
      {open ? (
        <form onSubmit={onSubmit} className="sheet grid gap-3">
          <label className="field">{t('newRate')}<input name="rate" inputMode="decimal" required autoFocus /></label>
          <label className="field">{t('fromDate')}<input name="from" type="date" required defaultValue={today()} min={loan.start_date} /></label>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="flex flex-wrap items-center gap-5">
            <button className="button" disabled={busy}>{t('saveRate')}</button>
            <button type="button" className="link" onClick={() => setOpen(false)}>{t('cancel')}</button>
          </div>
        </form>
      ) : <button className="link justify-self-start" onClick={() => setOpen(true)}>{t('rateChanged')}</button>}
    </section>
  )
}
