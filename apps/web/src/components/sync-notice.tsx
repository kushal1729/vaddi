'use client'
import { CloudOff, CloudUpload, TriangleAlert } from 'lucide-react'
import Link from 'next/link'
import { useState } from 'react'
import { Say, useI18n } from '@/i18n'
import { explain, type Waiting } from '@/lib/changes'
import { dropWaiting, setWaiting } from '@/lib/device-store'
import { formatPaise } from '@/lib/money'
import { useBookState } from './book-provider'
import { useSubmit } from './use-submit'

/** What this device knows that the account does not yet, entries the account refused, and loans no figure can be shown for. */
export function SyncNotice() {
  const { t, moment } = useI18n()
  const { book, at, trouble, waiting, refresh } = useBookState()
  const send = useSubmit(refresh)
  const refused = waiting.filter((item) => item.problem)
  const unsent = waiting.length - refused.length
  const when = at && moment(at)
  return (
    <>
      {book && (trouble === 'offline' || unsent > 0) && (
        <div role="status" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-control bg-late-tint px-4 py-3 text-late">
          {trouble === 'offline' ? <CloudOff aria-hidden size={20} className="shrink-0" /> : <CloudUpload aria-hidden size={20} className="shrink-0" />}
          <p className="min-w-0 grow basis-48 font-medium">
            {trouble === 'offline' && when && <span className="block">{t('offlineCopy', { when })}</span>}
            {unsent > 0 && <span className="block">{t('waitingLine', { count: unsent })}</span>}
          </p>
          <form onSubmit={send.onSubmit}><button className="link text-late!" disabled={send.busy}>{t(unsent > 0 ? 'sendNow' : 'tryAgain')}</button></form>
        </div>
      )}
      {book && book.leftOut.length > 0 && (
        <section role="alert" className="grid gap-2 rounded-control bg-owe-tint p-4">
          <h2 className="font-semibold text-owe">{t('leftOutTitle', { names: book.leftOut.map((loan) => loan.name).join(', ') })}</h2>
          <p>{t('leftOutText')} <Link href="/support" className="link">{t('helpPage')}</Link></p>
        </section>
      )}
      {refused.length > 0 && (
        <section role="alert" className="grid gap-3 rounded-control bg-owe-tint p-4">
          <h2 className="flex items-center gap-2 font-semibold text-owe"><TriangleAlert aria-hidden size={20} className="shrink-0" />{t('refusedTitle')}</h2>
          <ul className="divide-y divide-line">{refused.map((item) => <Refused key={item.key} item={item} />)}</ul>
        </section>
      )}
    </>
  )
}

function Refused({ item }: { item: Waiting }) {
  const { t } = useI18n()
  const { refresh } = useBookState()
  const [sure, setSure] = useState(false)
  const { key, problem, ...change } = item
  const why = explain(problem!)
  const amount = item.table === 'ledger_entries' ? item.rows.reduce((sum, row) => sum + row.amount_paise, 0)
    : item.table === 'loans' || item.table === 'bank_loans' ? item.rows[0]!.principal_paise : 0
  const what = item.table === 'ledger_entries' ? t('waitingPayment', { amount: formatPaise(amount) }) : amount ? t('waitingLoan', { amount: formatPaise(amount) }) : t('waitingOther')
  const again = useSubmit(async () => { await setWaiting(key, change); await refresh() })
  const discard = useSubmit(async () => { await dropWaiting(key); await refresh() })
  return (
    <li className="grid gap-2 py-3 first:pt-0 last:pb-0">
      <p><strong className="font-semibold">{t('refusedLine', { what })}</strong> {why instanceof Say && t(why.key)}</p>
      {sure ? (
        <form onSubmit={discard.onSubmit} className="flex flex-wrap items-center gap-3">
          <p className="basis-full">{t('discardAsk')}</p>
          <button className="button danger" disabled={discard.busy}>{t('discard')}</button>
          <button type="button" className="button quiet" onClick={() => setSure(false)}>{t('keepIt')}</button>
        </form>
      ) : (
        <form onSubmit={again.onSubmit} className="flex flex-wrap gap-4">
          <button className="link" disabled={again.busy}>{t('tryAgain')}</button>
          <button type="button" className="link" onClick={() => setSure(true)}>{t('discard')}</button>
        </form>
      )}
    </li>
  )
}

/** Asks before leaving entries behind that only this device has. */
export function useSignOut() {
  const { waiting, signOut } = useBookState()
  const [asking, setAsking] = useState(false)
  const out = useSubmit(() => signOut())
  return { asking, busy: out.busy, error: out.error, count: waiting.length, leave: () => void out.run(new FormData()), stay: () => setAsking(false), ask: () => (waiting.length ? setAsking(true) : void out.run(new FormData())) }
}
