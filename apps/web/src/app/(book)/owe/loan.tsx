'use client'
import { FileText } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Closed, CloseLoan } from '@/components/closing'
import { DeleteLoan } from '@/components/deleting'
import { Bar, Heading, loanHref, Portrait, Stat, StatusChip, useLoanLine } from '@/components/parts'
import { Passbook } from '@/components/passbook'
import { RecordButton } from '@/components/payment'
import { Proofs } from '@/components/proofs'
import { RateChanges } from '@/components/rates'
import { useI18n } from '@/i18n'
import { formatPaise } from '@/lib/money'
import { BankDetails, RenewSheet } from './details'

export function BankLoanPage({ id }: { id: string }) {
  const { t, day } = useI18n()
  const { bankLine } = useLoanLine()
  const { book } = useBook()
  const [renewing, setRenewing] = useState(false)
  const loan = book.bank.find((l) => l.id === id)
  if (!loan) return <Heading title={t('loanNotFound')} back={{ href: '/owe', label: t('owe') }} />
  const { status } = loan
  const uses = loan.uses.filter((use) => use.inUse > 0)
  const isEmi = loan.repayment === 'emi'
  const repaid = loan.principal_paise - Math.max(status.principalDue, 0)
  return (
    <div data-side="owe" className="grid gap-8">
      <Heading
        back={{ href: '/owe', label: t('owe') }}
        portrait={<Portrait side="owe" name={loan.bank_name} large />}
        title={loan.bank_name}
        detail={(
          <>
            <p>{bankLine(loan)}</p>
            {loan.ends_on && <p>{t('endsLine', { date: day(loan.ends_on) })}</p>}
          </>
        )}
      >
        <Link className="button quiet" href={`/reports?bank=${id}`}><FileText aria-hidden size={18} />{t('loanStatement')}</Link>
        {loan.final && <button className="button quiet" onClick={() => setRenewing(true)}>{t('renew')}</button>}
        {!loan.settled && <RecordButton main side="owe" loan={loan} name={loan.bank_name} />}
      </Heading>
      <Closed loan={loan} />
      <dl className="panel grid gap-x-4 gap-y-6 @xs:grid-cols-2 @max-[44rem]:*:first:col-span-full @max-[44rem]:*:nth-2:col-span-full @3xl:grid-cols-[1.4fr_1fr_1fr_1fr] @3xl:gap-x-6">
        <Stat label={t(status.principalDue < 0 ? 'principalOver' : 'principalLeft')} value={formatPaise(Math.abs(status.principalDue))}>
          {isEmi ? <Bar done={loan.emisPaid} total={loan.emi_months!} /> : <Bar done={repaid} total={loan.principal_paise} />}
          <span className="mt-2 block">{isEmi ? t('emiLine', { amount: formatPaise(loan.emi_paise!), paid: loan.emisPaid, total: loan.emi_months! }) : t('repaidLine', { done: formatPaise(repaid), total: formatPaise(loan.principal_paise) })}</span>
        </Stat>
        <Stat label={t(loan.closing ? 'closeInterestLeft' : status.interestDue < 0 ? 'interestAhead' : 'interestDue')} value={formatPaise(loan.closing ? Math.max(status.interestDue, 0) : Math.abs(status.interestDue))}><StatusChip loan={loan} /></Stat>
        <Stat label={t('interestEachMonth')} value={formatPaise(loan.charged)} />
        <Stat label={t('interestPaid')} value={formatPaise(status.interestCollected)} />
      </dl>
      <div className="grid items-start gap-6 @4xl:grid-cols-[1.6fr_1fr]">
        <div className="grid gap-3">
          <Passbook side="owe" loan={loan} />
          <p className="px-1 text-sm text-ink-soft">{t('estimateNote')}</p>
        </div>
        <div className="grid gap-6">
          <BankDetails loan={loan} />
          <section aria-labelledby="uses" className="panel grid gap-4">
            <h2 id="uses" className="panel-title">{t('lentFromThis')}</h2>
            {uses.length === 0 ? <p className="text-ink-soft">{t('noneLentFromThis')}</p> : (
              <ul className="divide-y divide-line">
                {uses.map((use) => (
                  <li key={use.loan_id} className="flex justify-between gap-4 py-3 first:pt-0">
                    <Link href={loanHref('lent', use.loan_id)} className="link truncate font-semibold">{book.lent.find((l) => l.id === use.loan_id)!.borrower.name}</Link>
                    <span className="amount">{formatPaise(use.inUse)}</span>
                  </li>
                ))}
              </ul>
            )}
            {loan.free > 0 && <p className="font-medium">{t('notLentYet', { amount: formatPaise(loan.free) })}</p>}
          </section>
          <Proofs side="owe" loanId={id} documents={loan.documents} usual={loan.kind === 'gold' ? 'gold_receipt' : 'agreement'} />
          <div className="grid gap-4 px-1">
            <RateChanges key={loan.changes.length} loan={loan} />
            <CloseLoan side="owe" loan={loan} />
            <DeleteLoan side="owe" loan={loan} />
          </div>
        </div>
      </div>
      {renewing && <RenewSheet loan={loan} onClose={() => setRenewing(false)} />}
    </div>
  )
}
