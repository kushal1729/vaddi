'use client'
import { FileText } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Closed, CloseLoan } from '@/components/closing'
import { DeleteLoan } from '@/components/deleting'
import { Bar, Heading, loanHref, personHref, Portrait, Stat, StatusChip, useLoanLine } from '@/components/parts'
import { Passbook } from '@/components/passbook'
import { RecordButton } from '@/components/payment'
import { Proofs } from '@/components/proofs'
import { RateChanges } from '@/components/rates'
import { RemindButton } from '@/components/remind'
import { DueMonths, MonthsCount } from '@/components/score'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { Say, useI18n } from '@/i18n'
import { backend } from '@/lib/backend'
import type { LentLoan } from '@/lib/book'
import { sure } from '@/lib/changes'
import { formatPaise, parseRupees, plainAmount } from '@/lib/money'
import { fullPhone } from '@/lib/place'
import { LoanDetails } from './details'

export function LentLoanPage({ id }: { id: string }) {
  const { t } = useI18n()
  const { lentLine } = useLoanLine()
  const loan = useBook().book.lent.find((l) => l.id === id)
  if (!loan) return <Heading title={t('loanNotFound')} back={{ href: '/lent', label: t('lent') }} />
  const { borrower, status } = loan
  const repaid = loan.principal_paise - loan.stillOut
  return (
    <div data-side="lent" className="grid gap-8">
      <Heading
        back={{ href: '/lent', label: t('lent') }}
        portrait={<Portrait side="lent" name={borrower.name} photo={borrower.photo} large />}
        title={borrower.name}
        detail={(
          <>
            <p>{lentLine(loan)}</p>
            <p className="mt-1 flex flex-wrap gap-x-5 gap-y-1">
              {borrower.phone && <a className="link" href={`tel:+${fullPhone(borrower.phone)}`}>{borrower.phone}</a>}
              <Link className="link" href={personHref(borrower.id)}>{t('loanSeePerson')}</Link>
            </p>
          </>
        )}
      >
        <RemindButton loan={loan} />
        <Link className="button quiet" href={`/reports?loan=${id}`}><FileText aria-hidden size={18} />{t('loanStatement')}</Link>
        {!loan.settled && <RecordButton main side="lent" loan={loan} name={borrower.name} />}
      </Heading>
      <Closed loan={loan} />
      <dl className="panel grid gap-x-4 gap-y-6 @xs:grid-cols-2 @max-[44rem]:*:first:col-span-full @max-[44rem]:*:nth-2:col-span-full @3xl:grid-cols-[1.4fr_1fr_1fr_1fr] @3xl:gap-x-6">
        <Stat label={t(status.principalDue < 0 ? 'principalOver' : 'principalLeft')} value={formatPaise(Math.abs(status.principalDue))}>
          <Bar done={repaid} total={loan.principal_paise} />
          <span className="mt-2 block">{t('repaidLine', { done: formatPaise(repaid), total: formatPaise(loan.principal_paise) })}</span>
        </Stat>
        <Stat label={t(loan.closing ? 'closeVaddiLeft' : status.interestDue < 0 ? 'vaddiAhead' : 'vaddiDue')} value={formatPaise(loan.closing ? Math.max(status.interestDue, 0) : Math.abs(status.interestDue))}><StatusChip loan={loan} /></Stat>
        <Stat label={t('vaddiEachMonth')} value={formatPaise(loan.monthly)} />
        <Stat label={t('vaddiReceived')} value={formatPaise(status.interestCollected)} />
      </dl>
      <div className="grid items-start gap-6 @4xl:grid-cols-[1.6fr_1fr]">
        <div className="grid gap-6">
          <Passbook side="lent" loan={loan} />
          <section aria-labelledby="months" className="panel grid gap-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-6">
              <h2 id="months" className="panel-title">{t('monthsTitle')}</h2>
              <p className="text-sm text-ink-soft"><MonthsCount loan={loan} /></p>
            </div>
            <DueMonths loan={loan} />
          </section>
        </div>
        <div className="grid gap-6">
          <LoanDetails loan={loan} />
          <Proofs side="lent" loanId={id} documents={loan.documents} usual="promissory_note" />
          <Funding key={loan.sources.length} loan={loan} />
          <div className="grid gap-4 px-1">
            <RateChanges key={loan.changes.length} loan={loan} />
            <CloseLoan side="lent" loan={loan} />
            <DeleteLoan side="lent" loan={loan} />
          </div>
        </div>
      </div>
    </div>
  )
}

function Funding({ loan }: { loan: LentLoan }) {
  const { t } = useI18n()
  const { book, record, refresh } = useBook()
  const [open, setOpen] = useState(false)
  const own = Math.max(loan.stillOut - loan.sources.reduce((sum, s) => sum + s.inUse, 0), 0)
  const unlinked = loan.principal_paise - loan.sources.reduce((sum, s) => sum + s.amount_paise, 0)
  const banks = book.bank.filter((b) => b.free > 0 && !loan.sources.some((s) => s.bank_loan_id === b.id))
  const link = useSubmit(async (form) => {
    const bank = banks.find((b) => b.id === text(form, 'bank'))!
    const most = Math.min(unlinked, bank.free)
    const typed = text(form, 'amount')
    const amount = typed ? parseRupees(typed) : most
    if (!amount) throw new Say('enterAmount')
    if (amount > most) throw new Say('tooMuchFromBank', { amount: formatPaise(most) })
    await record(t('saved'), { table: 'funding_links', rows: [{ loan_id: loan.id, bank_loan_id: bank.id, amount_paise: amount }] })
  })
  const unlink = useSubmit(async (form) => {
    await sure(backend().from('funding_links').delete().match({ loan_id: loan.id, bank_loan_id: text(form, 'bank') }))
    await refresh()
  })
  return (
    <section aria-labelledby="funding" className="panel grid gap-4">
      <h2 id="funding" className="panel-title">{t('fundedBy')}</h2>
      {loan.sources.length === 0 ? <p className="text-ink-soft">{t('allOwn')}</p> : (
        <>
          <ul className="divide-y divide-line">
            {loan.sources.map((source) => (
              <li key={source.bank_loan_id} className="grid grid-cols-[1fr_auto] gap-x-4 py-3 first:pt-0">
                <Link href={loanHref('owe', source.bank_loan_id)} className="link truncate font-semibold">{source.bank.bank_name}</Link>
                <span className="amount">{formatPaise(source.inUse)}</span>
                <span className="text-sm text-ink-soft">{t('costsYou', { amount: formatPaise(source.cost) })}</span>
                <form onSubmit={unlink.onSubmit} className="text-right"><input type="hidden" name="bank" value={source.bank_loan_id} /><button className="link text-sm text-ink-soft" disabled={unlink.busy}>{t('unlink')}</button></form>
              </li>
            ))}
            {own > 0 && <li className="flex justify-between gap-4 py-3"><span>{t('fromOwn')}</span><span className="amount">{formatPaise(own)}</span></li>}
          </ul>
          {unlink.error && <p role="alert" className="error">{unlink.error}</p>}
          {!loan.settled && <p data-side={loan.keeps < 0 ? 'owe' : 'lent'} className="rounded-control bg-tint px-4 py-3 font-medium text-side">{t(loan.keeps < 0 ? 'youLose' : 'youKeep', { amount: formatPaise(Math.abs(loan.keeps)) })}</p>}
        </>
      )}
      {banks.length > 0 && unlinked > 0 && !loan.settled && <button className="button quiet" onClick={() => setOpen(true)}>{t('linkBank')}</button>}
      {open && (
        <Sheet title={t('linkBank')} detail={loan.borrower.name} onClose={() => setOpen(false)}>
          <form onSubmit={link.onSubmit} className="grid gap-5">
            <label className="field">{t('moneyFrom')}
              <select name="bank">{banks.map((b) => <option key={b.id} value={b.id}>{t('bankFree', { bank: b.bank_name, amount: formatPaise(b.free) })}</option>)}</select>
            </label>
            <label className="field money">{t('amountFromBank')}<input name="amount" inputMode="decimal" autoComplete="off" placeholder={plainAmount(Math.min(unlinked, banks[0]?.free ?? 0))} /></label>
            {link.error && <p role="alert" className="error">{link.error}</p>}
            <button className="button large" disabled={link.busy}>{t('saveLink')}</button>
          </form>
        </Sheet>
      )}
    </section>
  )
}
