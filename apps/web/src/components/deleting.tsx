'use client'
import { useRouter } from 'next/navigation'
import { useI18n } from '@/i18n'
import { backend } from '@/lib/backend'
import type { DeletedLoan } from '@/lib/book'
import { sure } from '@/lib/changes'
import { formatPaise } from '@/lib/money'
import { useBook } from './book-provider'
import { ConfirmDelete, type Loan, type Side } from './parts'
import { useSubmit } from './use-submit'

/** Takes a loan out of the book with everything on it. For 30 days it can be brought back. */
export function DeleteLoan({ side, loan }: { side: Side; loan: Loan }) {
  const { t } = useI18n()
  const router = useRouter()
  const { refresh, notify } = useBook()
  if (loan.waiting) return null // the server does not have it yet
  return (
    <ConfirmDelete label={t('deleteLoan')} ask={t('deleteLoanAsk')} onDelete={async () => {
      await sure(backend().rpc('delete_loan', { which: loan.id }))
      router.replace(`/${side}`)
      await refresh()
      notify(t('loanDeletedDone'))
    }} />
  )
}

/** At the end of a list of loans: the ones deleted in the last 30 days. */
export function DeletedLoans({ side }: { side: Side }) {
  const { t } = useI18n()
  const loans = useBook().book.deleted.filter((loan) => loan.side === side)
  if (loans.length === 0) return null
  return (
    <details>
      <summary className="mb-3 cursor-pointer font-medium text-ink-soft hover:text-ink">{t('deletedCount', { count: loans.length })}</summary>
      <ul className="panel divide-y divide-line py-1! sm:py-1!">{loans.map((loan) => <Deleted key={loan.id} loan={loan} />)}</ul>
    </details>
  )
}

function Deleted({ loan }: { loan: DeletedLoan }) {
  const { t, day } = useI18n()
  const { refresh, notify } = useBook()
  const back = useSubmit(async () => {
    await sure(backend().rpc('restore_loan', { which: loan.id }))
    await refresh()
    notify(t('broughtBack'))
  })
  const gone = new Date(Date.parse(loan.deleted_at) + 30 * 86_400_000).toISOString().slice(0, 10)
  return (
    <li className="grid gap-3 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <p className="leading-snug font-semibold break-words">{loan.number ? t('numberAnd', { number: t('loanNumber', { number: loan.number }), rest: loan.name }) : loan.name}</p>
          <p className="text-sm text-ink-soft">{t('deletedLine', { amount: formatPaise(loan.principal_paise), start: day(loan.start_date), date: day(gone) })}</p>
        </div>
        <form onSubmit={back.onSubmit}><button className="button quiet" disabled={back.busy}>{t('bringBack')}</button></form>
      </div>
      {back.error && <p role="alert" className="error">{back.error}</p>}
      <ConfirmDelete label={t('deleteNow')} ask={t('deleteNowAsk')} onDelete={async () => {
        await sure(backend().rpc('erase_loan', { which: loan.id }))
        await refresh()
      }} />
    </li>
  )
}
