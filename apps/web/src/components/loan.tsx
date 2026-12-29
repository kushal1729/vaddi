'use client'
import { loanStatus } from '@vaddi/engine'
import Link from 'next/link'
import { useCallback, useEffect, useRef, useState } from 'react'
import { backend, insertOnce, readAll, toPayment, toTerms } from '@/lib/backend'
import { formatDate, formatPaise, parseRupees, today } from '@/lib/money'
import { useSubmit } from './use-submit'

async function load(id: string) {
  const db = backend()
  const { data: loan, error } = await db.from('loans').select('*').eq('id', id).maybeSingle()
  if (error) throw new Error(error.message)
  if (!loan) return null
  const [borrower, entries, reversals] = await Promise.all([
    db.from('borrowers').select('name, phone').eq('id', loan.borrower_id).single(),
    readAll((a, b) => db.from('ledger_entries').select('*').eq('loan_id', id).order('paid_on').order('created_at').order('id').range(a, b)),
    readAll((a, b) => db.from('ledger_reversals').select('entry_id, reason').order('entry_id').range(a, b)),
  ])
  if (borrower.error) throw new Error(borrower.error.message)
  const reasons = new Map(reversals.map((r) => [r.entry_id, r.reason]))
  const rows = entries.map((e) => ({ ...e, reversed: reasons.get(e.id) }))
  return {
    loan,
    borrower: borrower.data!,
    entries: rows,
    status: loanStatus(toTerms(loan), rows.filter((e) => !e.reversed).map(toPayment), today()),
  }
}
type Data = NonNullable<Awaited<ReturnType<typeof load>>>

export function Loan({ id }: { id: string }) {
  const [data, setData] = useState<Data | null>()
  const [error, setError] = useState('')
  const refresh = useCallback(() => load(id).then((d) => { setData(d); setError('') }, (e: Error) => setError(e.message)), [id])
  useEffect(() => { void refresh() }, [refresh])

  if (error) return <p role="alert" className="error">This loan did not load: {error} <button className="link" onClick={refresh}>Try again</button></p>
  if (data === undefined) return <p role="status">Opening the page…</p>
  if (data === null) return <p>There is no loan here. <Link href="/" className="link">See all loans</Link></p>

  const { loan, borrower, entries, status } = data
  return (
    <>
      <div>
        <Link href="/" className="link">All loans</Link>
        <h1 className="mt-3 text-4xl leading-tight font-bold break-words">{borrower.name}</h1>
        <p className="mt-1 text-lg">
          {formatPaise(loan.principal_paise)} at {formatPaise(loan.annual_bps / 12)} vaddi, given {formatDate(loan.start_date)}.
          {loan.compounding === 'yearly' && ' Unpaid vaddi joins the principal every year.'}
          {borrower.phone && <> <a className="link" href={`tel:${borrower.phone}`}>{borrower.phone}</a></>}
        </p>
      </div>
      <dl className="grid gap-x-10 gap-y-3 sm:grid-cols-3">
        <Figure label={status.interestDue < 0 ? 'Vaddi paid ahead' : 'Vaddi due today'} paise={Math.abs(status.interestDue)} />
        <Figure label={status.principalDue < 0 ? 'Principal overpaid' : 'Principal left'} paise={Math.abs(status.principalDue)} />
        <Figure label="Vaddi received so far" paise={status.interestCollected} />
      </dl>
      <AddPayment key={entries.length} loanId={id} startDate={loan.start_date} onSaved={refresh} />
      <section aria-labelledby="ledger">
        <h2 id="ledger" className="mb-3 text-2xl font-semibold">Ledger</h2>
        <ol className="rounded-sm bg-page">
          <Row date={loan.start_date} text="Loan given" paise={loan.principal_paise} />
          {entries.map((e) => (
            <Row key={e.id} date={e.paid_on} text={e.kind === 'interest' ? 'Vaddi received' : 'Principal received'} note={e.note} paise={e.amount_paise} reversed={e.reversed}>
              {!e.reversed && <Reverse entryId={e.id} onSaved={refresh} />}
            </Row>
          ))}
        </ol>
      </section>
    </>
  )
}

function Figure({ label, paise }: { label: string; paise: number }) {
  return (
    <div className="flex flex-row-reverse items-baseline justify-between gap-1 sm:flex-col sm:items-start">
      <dd className="text-2xl font-bold tabular-nums sm:order-2 sm:text-3xl">{formatPaise(paise)}</dd>
      <dt>{label}</dt>
    </div>
  )
}

/** One ruled line of the book: the date sits left of the red margin. */
function Row({ date, text, note, paise, reversed, children }: { date: string; text: string; note?: string | null; paise: number; reversed?: string; children?: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[6.75rem_1fr] border-b border-rule last:border-0 sm:grid-cols-[8rem_1fr]">
      <span className="border-r-2 border-cover px-3 py-3 whitespace-nowrap sm:px-4">{formatDate(date)}</span>
      <div className="grid grid-cols-[1fr_auto] gap-x-3 px-3 py-3 sm:px-5">
        <span className={reversed ? 'text-ink-soft line-through' : 'font-medium'}>{text}</span>
        <span className={`amount ${reversed ? 'text-ink-soft line-through' : 'font-semibold'}`}>{formatPaise(paise)}</span>
        {(note || reversed) && <span className="col-span-2 break-words text-ink-soft">{reversed ? `Reversed: ${reversed}` : note}</span>}
        {children && <div className="col-span-2">{children}</div>}
      </div>
    </li>
  )
}

function AddPayment({ loanId, startDate, onSaved }: { loanId: string; startDate: string; onSaved: () => Promise<void> }) {
  const entryId = useRef(crypto.randomUUID())
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const amount = parseRupees(String(form.get('amount')))
    if (!amount) throw new Error('Enter the amount in rupees, like 2,000.')
    await insertOnce('ledger_entries', {
      id: entryId.current,
      loan_id: loanId,
      kind: String(form.get('kind')),
      amount_paise: amount,
      paid_on: String(form.get('date')),
      note: String(form.get('note')).trim() || null,
    })
    await onSaved()
  })
  return (
    <form onSubmit={onSubmit} className="grid gap-4 rounded-sm bg-page p-4 sm:grid-cols-2 sm:p-6">
      <h2 className="text-2xl font-semibold sm:col-span-2">Record a payment</h2>
      <label className="field">Amount received (₹)<input name="amount" inputMode="decimal" required /></label>
      <label className="field">Paid towards
        <select name="kind"><option value="interest">Vaddi</option><option value="principal">Principal</option></select>
      </label>
      <label className="field">Date received<input name="date" type="date" required defaultValue={today()} min={startDate} max={today()} /></label>
      <label className="field">Note (optional)<input name="note" maxLength={500} /></label>
      {error && <p role="alert" className="error sm:col-span-2">{error}</p>}
      <div className="sm:col-span-2"><button className="button" disabled={busy}>Record payment</button></div>
    </form>
  )
}

function Reverse({ entryId, onSaved }: { entryId: string; onSaved: () => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const { error } = await backend().from('ledger_reversals').insert({ entry_id: entryId, reason: String(form.get('reason')).trim() })
    // A conflict means it is already reversed, from another tab or a lost reply.
    if (error && error.code !== 'WRITE_CONFLICT') throw new Error(error.message)
    await onSaved()
  })
  if (!open) return <button className="link text-ink-soft" onClick={() => setOpen(true)}>Reverse</button>
  return (
    <form onSubmit={onSubmit} className="mt-2 grid gap-3">
      <label className="field">Why is this entry wrong?<input name="reason" required pattern=".*\S.*" maxLength={500} autoFocus /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex items-center gap-5">
        <button className="button" disabled={busy}>Reverse entry</button>
        <button type="button" className="link" onClick={() => setOpen(false)}>Keep it</button>
      </div>
    </form>
  )
}
