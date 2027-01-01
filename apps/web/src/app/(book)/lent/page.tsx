'use client'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useBook } from '@/components/book-provider'
import { DeletedLoans } from '@/components/deleting'
import { Heading, LoanList, Stat, useLoanLine } from '@/components/parts'
import { useI18n } from '@/i18n'
import { formatPaise } from '@/lib/money'
import { AddLent } from './add'
import { LentLoanPage } from './loan'

export default function Lent() {
  const id = useSearchParams().get('id')
  return id ? <LentLoanPage key={id} id={id} /> : <LentLoans />
}

function LentLoans() {
  const { t } = useI18n()
  const { lentLine } = useLoanLine()
  const { lent, totals } = useBook().book
  const adding = useSearchParams().has('add')
  return (
    <>
      <Heading title={t('lent')} detail={lent.length > 0 ? t('runningCount', { count: lent.filter((loan) => !loan.settled).length }) : t('noneLent')}>
        <Link href="/lent?add" scroll={false} className="button">{t('addLent')}</Link>
      </Heading>
      {lent.length > 0 && (
        <dl className="panel grid gap-x-4 gap-y-5 @xs:grid-cols-2 @max-[38rem]:*:first:col-span-full @2xl:grid-cols-3">
          <Stat label={t('principalLeft')} value={formatPaise(totals.lentPrincipal)} />
          <Stat label={t('vaddiDue')} value={formatPaise(totals.lentInterest)} />
          <Stat label={t('vaddiEachMonth')} value={formatPaise(totals.comesIn)} />
        </dl>
      )}
      <LoanList find side="lent" loans={lent} row={(loan) => ({
        name: loan.borrower.name,
        photo: loan.borrower.photo,
        line: lentLine(loan),
      })} />
      <DeletedLoans side="lent" />
      {adding && <AddLent />}
    </>
  )
}
