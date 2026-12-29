'use client'
import { loanStatus, vaddiToAnnualBps } from '@vaddi/engine'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { backend, insertOnce, readAll, toPayment, toTerms } from '@/lib/backend'
import { formatDate, formatPaise, parseRupees, today } from '@/lib/money'
import { useSubmit } from './use-submit'

async function load() {
  const db = backend()
  const [borrowers, loans, entries] = await Promise.all([
    readAll((a, b) => db.from('borrowers').select('id, name').order('name').order('id').range(a, b)),
    readAll((a, b) => db.from('loans').select('*').order('start_date', { ascending: false }).order('id').range(a, b)),
    readAll((a, b) => db.from('active_ledger_entries').select('id, loan_id, kind, amount_paise, paid_on').not('loan_id', 'is', null).order('id').range(a, b)),
  ])
  const names = new Map(borrowers.map((b) => [b.id, b.name]))
  const payments = Map.groupBy(entries, (e) => e.loan_id)
  return {
    borrowers,
    loans: loans.map((loan) => ({
      ...loan,
      borrower: names.get(loan.borrower_id) ?? 'Unknown',
      status: loanStatus(toTerms(loan), (payments.get(loan.id) ?? []).map(toPayment), today()),
    })),
  }
}
type Data = Awaited<ReturnType<typeof load>>

export function Loans() {
  const [data, setData] = useState<Data>()
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const refresh = useCallback(() => load().then((d) => { setData(d); setError('') }, (e: Error) => setError(e.message)), [])
  useEffect(() => { void refresh() }, [refresh])

  if (error) return <p role="alert" className="error">Your loans did not load: {error} <button className="link" onClick={refresh}>Try again</button></p>
  if (!data) return <p role="status">Opening your ledger…</p>

  const sum = (key: 'principalDue' | 'interestDue') => data.loans.reduce((n, l) => n + Math.max(l.status[key], 0), 0)
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl leading-tight font-bold text-balance sm:text-4xl">
            {data.loans.length ? `You are owed ${formatPaise(sum('principalDue') + sum('interestDue'))}` : 'Nothing lent yet'}
          </h1>
          <p className="mt-1 text-lg">
            {data.loans.length
              ? `${formatPaise(sum('principalDue'))} principal and ${formatPaise(sum('interestDue'))} vaddi, as of ${formatDate(today())}.`
              : 'Add the first loan and its vaddi starts counting from the day you gave it.'}
          </p>
        </div>
        {!adding && <button className="button" onClick={() => setAdding(true)}>Add a loan</button>}
      </div>
      {adding && <AddLoan borrowers={data.borrowers} onClose={() => setAdding(false)} onSaved={async () => { await refresh(); setAdding(false) }} />}
      {data.loans.length > 0 && (
        <ul className="rounded-sm bg-page">
          {data.loans.map((loan) => (
            <li key={loan.id} className="border-b border-rule last:border-0">
              <Link href={`/loans/${loan.id}`} className="grid grid-cols-[1fr_auto] gap-x-4 px-4 py-3 hover:bg-desk sm:px-6">
                <span className="truncate text-xl font-semibold">{loan.borrower}</span>
                <span className="amount text-xl font-semibold">{formatPaise(loan.status.principalDue + loan.status.interestDue)}</span>
                <span className="text-ink-soft">{formatPaise(loan.principal_paise)} at {formatPaise(loan.annual_bps / 12)} vaddi from {formatDate(loan.start_date)}</span>
                <span className="amount text-ink-soft">{loan.status.interestDue < 0 ? `${formatPaise(-loan.status.interestDue)} paid ahead` : `${formatPaise(loan.status.interestDue)} vaddi due`}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function AddLoan({ borrowers, onClose, onSaved }: { borrowers: Data['borrowers']; onClose: () => void; onSaved: () => Promise<void> }) {
  const ids = useRef({ borrower: crypto.randomUUID(), loan: crypto.randomUUID() })
  const [borrower, setBorrower] = useState('')
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const principal = parseRupees(String(form.get('principal')))
    const vaddi = parseRupees(String(form.get('vaddi')))
    if (!principal) throw new Error('Enter the amount in rupees, like 1,00,000.')
    if (vaddi === null || vaddi > 8333) throw new Error('Enter the vaddi in rupees per ₹100 a month, like 2 or 1.50.')
    if (!borrower) {
      const name = String(form.get('name')).trim()
      if (!name) throw new Error('Enter the borrower’s name.')
      await insertOnce('borrowers', { id: ids.current.borrower, name, phone: String(form.get('phone')).trim() || null })
    }
    await insertOnce('loans', {
      id: ids.current.loan,
      borrower_id: borrower || ids.current.borrower,
      principal_paise: principal,
      annual_bps: vaddiToAnnualBps(vaddi),
      start_date: String(form.get('start')),
      compounding: String(form.get('compounding')),
    })
    await onSaved()
  })
  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-sm bg-page p-4 sm:grid-cols-2 sm:p-6">
      <h2 className="text-2xl font-semibold sm:col-span-2">Add a loan</h2>
      {borrowers.length > 0 && (
        <label className="field sm:col-span-2">Borrower
          <select value={borrower} onChange={(e) => setBorrower(e.target.value)}>
            <option value="">Someone new</option>
            {borrowers.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
      )}
      {!borrower && (
        <>
          <label className="field">Name<input name="name" required maxLength={200} /></label>
          <label className="field">Phone (optional)<input name="phone" type="tel" maxLength={20} /></label>
        </>
      )}
      <label className="field">Amount lent (₹)<input name="principal" inputMode="decimal" required placeholder="1,00,000" /></label>
      <label className="field">Vaddi (₹ per ₹100 a month)<input name="vaddi" inputMode="decimal" required placeholder="2" /></label>
      <label className="field">Date given<input name="start" type="date" required defaultValue={today()} max={today()} /></label>
      <label className="field">Unpaid vaddi
        <select name="compounding">
          <option value="none">Stays separate (simple)</option>
          <option value="yearly">Joins the principal every year</option>
        </select>
      </label>
      {error && <p role="alert" className="error sm:col-span-2">{error}</p>}
      <div className="flex items-center gap-5 sm:col-span-2">
        <button className="button" disabled={busy}>Save loan</button>
        <button type="button" className="link" onClick={onClose}>Cancel</button>
      </div>
    </form>
  )
}
