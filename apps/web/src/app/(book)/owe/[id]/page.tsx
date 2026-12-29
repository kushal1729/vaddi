'use client'
import Link from 'next/link'
import { use, useRef, useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Bar, ConfirmDelete, DeleteLoan, Heading, Passbook, Portrait, Stat, StatusChip, useLoanLine } from '@/components/parts'
import { RecordButton } from '@/components/payment'
import { Proofs } from '@/components/proofs'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { Say, useI18n } from '@/i18n'
import { backend, insertOnce } from '@/lib/backend'
import type { BankLoan } from '@/lib/book'
import { formatPaise, parsePercent, today } from '@/lib/money'

export default function BankLoanPage({ params }: PageProps<'/owe/[id]'>) {
  const { id } = use(params)
  const { t, day } = useI18n()
  const { bankLine } = useLoanLine()
  const { book } = useBook()
  const loan = book.bank.find((l) => l.id === id)
  if (!loan) return <p data-side="owe">{t('loanNotFound')} <Link href="/owe" className="link">{t('seeAll')}</Link></p>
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
        {!loan.settled && <RecordButton main side="owe" loan={loan} name={loan.bank_name} />}
      </Heading>
      <dl className="panel grid gap-x-4 gap-y-6 @xs:grid-cols-2 @max-[44rem]:*:first:col-span-full @max-[44rem]:*:nth-2:col-span-full @3xl:grid-cols-[1.4fr_1fr_1fr_1fr] @3xl:gap-x-6">
        <Stat label={t(status.principalDue < 0 ? 'principalOver' : 'principalLeft')} value={formatPaise(Math.abs(status.principalDue))}>
          {isEmi ? <Bar done={loan.emisPaid} total={loan.emi_months!} /> : <Bar done={repaid} total={loan.principal_paise} />}
          <span className="mt-2 block">{isEmi ? t('emiLine', { amount: formatPaise(loan.emi_paise!), paid: loan.emisPaid, total: loan.emi_months! }) : t('repaidLine', { done: formatPaise(repaid), total: formatPaise(loan.principal_paise) })}</span>
        </Stat>
        <Stat label={t(status.interestDue < 0 ? 'interestAhead' : 'interestDue')} value={formatPaise(Math.abs(status.interestDue))}><StatusChip loan={loan} /></Stat>
        <Stat label={t('interestEachMonth')} value={formatPaise(loan.charged)} />
        <Stat label={t('interestPaid')} value={formatPaise(status.interestCollected)} />
      </dl>
      <div className="grid items-start gap-6 @4xl:grid-cols-[1.6fr_1fr]">
        <div className="grid gap-3">
          <Passbook side="owe" loan={loan} />
          <p className="px-1 text-sm text-ink-soft">{t('estimateNote')}</p>
        </div>
        <div className="grid gap-6">
          <section aria-labelledby="uses" className="panel grid gap-4">
            <h2 id="uses" className="panel-title">{t('lentFromThis')}</h2>
            {uses.length === 0 ? <p className="text-ink-soft">{t('noneLentFromThis')}</p> : (
              <ul className="divide-y divide-line">
                {uses.map((use) => (
                  <li key={use.loan_id} className="flex justify-between gap-4 py-3 first:pt-0">
                    <Link href={`/lent/${use.loan_id}`} className="link truncate font-semibold">{book.lent.find((l) => l.id === use.loan_id)!.borrower.name}</Link>
                    <span className="amount">{formatPaise(use.inUse)}</span>
                  </li>
                ))}
              </ul>
            )}
            {loan.free > 0 && <p className="font-medium">{t('notLentYet', { amount: formatPaise(loan.free) })}</p>}
          </section>
          <Proofs side="owe" loanId={id} documents={loan.documents} usual={loan.kind === 'gold' ? 'gold_receipt' : 'agreement'} />
          {loan.notes && <p className="px-1 break-words text-ink-soft">{loan.notes}</p>}
          <div className="grid justify-items-start gap-3 px-1">
            <RateChanges key={loan.changes.length} loan={loan} />
            <DeleteLoan side="owe" loan={loan} />
          </div>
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
      <button className="link min-h-8 justify-self-start text-sm text-ink-soft" onClick={() => setOpen(true)}>{t('rateChanged')}</button>
      {open && (
        <Sheet title={t('rateChanged')} detail={loan.bank_name} onClose={() => setOpen(false)}>
          <form onSubmit={onSubmit} className="grid gap-5">
            <label className="field">{t('newRate')}<input name="rate" inputMode="decimal" autoComplete="off" required /></label>
            <label className="field">{t('fromDate')}<input name="from" type="date" required defaultValue={today()} min={loan.start_date} /></label>
            {error && <p role="alert" className="error">{error}</p>}
            <button className="button large" disabled={busy}>{t('saveRate')}</button>
          </form>
        </Sheet>
      )}
    </section>
  )
}
