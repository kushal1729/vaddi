'use client'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useRef } from 'react'
import { useBook } from '@/components/book-provider'
import { DeletedLoans } from '@/components/deleting'
import { Heading, LoanList, loanHref, Stat, useLoanLine } from '@/components/parts'
import { Sheet } from '@/components/sheet'
import { useI18n } from '@/i18n'
import { formatPaise } from '@/lib/money'
import { BankForm, kinds } from './details'
import { BankLoanPage } from './loan'

export default function Owe() {
  const id = useSearchParams().get('id')
  return id ? <BankLoanPage key={id} id={id} /> : <BankLoans />
}

function BankLoans() {
  const { t } = useI18n()
  const { bankLine } = useLoanLine()
  const { bank, totals } = useBook().book
  const adding = useSearchParams().has('add')
  return (
    <>
      <Heading title={t('owe')} detail={bank.length > 0 ? t('runningCount', { count: bank.filter((loan) => !loan.settled).length }) : t('noneOwed')}>
        <Link href="/owe?add" scroll={false} className="button">{t('addOwed')}</Link>
      </Heading>
      {bank.length > 0 && (
        <dl className="panel grid gap-x-4 gap-y-5 @xs:grid-cols-2 @max-[38rem]:*:first:col-span-full @2xl:grid-cols-3">
          <Stat label={t('principalLeft')} value={formatPaise(totals.owedPrincipal)} />
          <Stat label={t('interestDue')} value={formatPaise(totals.owedInterest)} />
          <Stat label={t('interestEachMonth')} value={formatPaise(totals.charged)} />
        </dl>
      )}
      <LoanList find side="owe" loans={bank} row={(loan) => ({
        name: loan.bank_name,
        line: t('kindLine', {
          kind: t(kinds[loan.kind]!),
          line: bankLine(loan),
        }),
      })} />
      <DeletedLoans side="owe" />
      {adding && <AddBankLoan />}
    </>
  )
}

function AddBankLoan() {
  const { t } = useI18n()
  const router = useRouter()
  const { record } = useBook()
  const id = useRef(crypto.randomUUID())
  return (
    <Sheet title={t('addOwed')} onClose={() => router.replace('/owe', { scroll: false })}>
      <BankForm label="saveLoan" save={async (row) => {
        await record(t('saved'), { table: 'bank_loans', rows: [{ id: id.current, ...row }] })
        router.replace(loanHref('owe', id.current))
      }} />
    </Sheet>
  )
}
