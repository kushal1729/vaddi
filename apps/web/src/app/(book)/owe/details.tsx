'use client'
import { addMonths, emi, monthlyInterest, settlement } from '@vaddi/engine'
import { useRef, useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Facts, ownerOf } from '@/components/parts'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { Say, useI18n, type Key } from '@/i18n'
import { backend } from '@/lib/backend'
import type { BankLoan } from '@/lib/book'
import { sure, type Change } from '@/lib/changes'
import { formatPaise, parsePercent, parseRupees, plainAmount, today } from '@/lib/money'
import { LAST_DAY } from '@/lib/place'

export const kinds: Record<string, Key> = { gold: 'gold', home: 'homeLoan', personal: 'personal', other: 'otherLoan' }
export function KindField({ value }: { value?: string }) {
  const { t } = useI18n()
  return <label className="field">{t('kind')}<select name="kind" defaultValue={value}>{Object.entries(kinds).map(([kind, label]) => <option key={kind} value={kind}>{t(label)}</option>)}</select></label>
}
export function EndsField({ repayment, value, min }: { repayment: string; value?: string | null; min: string }) {
  const { t } = useI18n()
  const required = repayment === 'bullet'
  return <label className="field">{t(required ? 'endsOn' : 'endsOnOptional')}<input name="ends" type="date" required={required} min={min} max={LAST_DAY} defaultValue={value ?? ''} /></label>
}

export function BankDetails({ loan }: { loan: BankLoan }) {
  const { t, day } = useI18n()
  const { refresh, notify } = useBook()
  const [open, setOpen] = useState(false)
  async function save({ bank_name, kind, ends_on, notes, ...terms }: BankRow) {
    await sure(backend().from('bank_loans').update({ bank_name, kind, ends_on, notes, ...(loan.closing ? {} : terms) }).eq('id', loan.id))
    await refresh()
    setOpen(false)
    notify(t('saved'))
  }
  return (
    <section aria-labelledby="details" className="panel grid gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2 id="details" className="panel-title">{t('details')}</h2>
        {!loan.waiting && <button className="link min-h-8 text-sm" onClick={() => setOpen(true)}>{t('editDetails')}</button>}
      </div>
      <Facts rows={[[t('kind'), t(kinds[loan.kind]!)], [t('endsOn'), loan.ends_on && day(loan.ends_on)]]} />
      {loan.notes && <p className="leading-relaxed break-words whitespace-pre-line text-ink-soft">{loan.notes}</p>}
      {open && <Sheet title={t('editDetails')} detail={loan.bank_name} onClose={() => setOpen(false)}><BankForm loan={loan} label="saveChanges" save={save} /></Sheet>}
    </section>
  )
}

type BankRow = Pick<BankLoan, 'bank_name' | 'kind' | 'repayment' | 'principal_paise' | 'annual_bps' | 'start_date' | 'first_due_on' | 'ends_on' | 'emi_months' | 'emi_paise' | 'notes'>
/** What was agreed with the bank: for a new loan, and for putting one right. A closed loan keeps its terms. */
export function BankForm({ loan, label, save }: { loan?: BankLoan; label: Key; save: (row: BankRow) => Promise<void> }) {
  const { t, day } = useI18n()
  const [repayment, setRepayment] = useState(loan?.repayment ?? 'emi')
  const [start, setStart] = useState(loan?.start_date ?? today())
  const [suggested, setSuggested] = useState<number>()
  const read = (form: FormData) => ({
    principal: parseRupees(text(form, 'principal')),
    rate: parsePercent(text(form, 'rate')),
    months: /^\d{1,3}$/.test(text(form, 'months')) ? Number(text(form, 'months')) : null,
  })
  const suggest = (form: FormData) => {
    const { principal, rate, months } = read(form)
    setSuggested(principal && rate !== null && rate <= 100_000 && months ? emi(principal, rate, months) : undefined)
  }
  function readTerms(form: FormData) {
    const { principal, rate, months } = read(form)
    if (!principal) throw new Say('enterAmount')
    if (rate === null || rate > 100_000) throw new Say('enterRate')
    const first_due_on = repayment === 'bullet' ? null : text(form, 'first')
    if (first_due_on && first_due_on <= start) throw new Say('dateAfter', { date: day(start) })
    const terms = { repayment, principal_paise: principal, annual_bps: rate, start_date: start, first_due_on }
    if (repayment !== 'emi') return { ...terms, emi_months: null, emi_paise: null }
    if (!months || months > 600) throw new Say('enterMonths')
    const typed = text(form, 'emi')
    const emi_paise = typed ? parseRupees(typed) : emi(principal, rate, months)
    if (!emi_paise) throw new Say('enterAmount')
    if (emi_paise <= monthlyInterest(principal, rate)) throw new Say('emiTooSmall')
    return { ...terms, emi_months: months, emi_paise }
  }
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const { repayment, principal_paise, annual_bps, start_date, first_due_on, emi_months, emi_paise } = loan?.closing ? loan : readTerms(form)
    const ends_on = repayment === 'emi' ? null : text(form, 'ends') || null
    if (ends_on && ends_on <= start_date) throw new Say('dateAfter', { date: day(start_date) })
    await save({ bank_name: text(form, 'bank'), kind: text(form, 'kind'), notes: text(form, 'notes') || null, ends_on, repayment, principal_paise, annual_bps, start_date, first_due_on, emi_months, emi_paise })
  })
  return (
    <form onSubmit={onSubmit} onChange={(e) => suggest(new FormData(e.currentTarget))} className="form-grid">
      <KindField value={loan?.kind} />
      <label className="field">{t('bankName')}<input name="bank" required pattern=".*\S.*" maxLength={200} defaultValue={loan?.bank_name} /></label>
      {loan?.closing ? <p className="wide text-ink-soft">{t('termsClosed')}</p> : (
        <>
          <label className="field money wide">{t('amountOwed')}<input name="principal" inputMode="decimal" required placeholder={plainAmount(1_00_000_00)} defaultValue={loan && plainAmount(loan.principal_paise)} aria-describedby="owed-hint" /><span id="owed-hint" className="hint">{t('amountOwedHint')}</span></label>
          <label className="field">{t('asOn')}<input name="start" type="date" required value={start} max={today()} onChange={(e) => setStart(e.target.value)} /></label>
          <label className="field">{t('yearlyRate')}<input name="rate" inputMode="decimal" required placeholder="10.5" defaultValue={loan && loan.annual_bps / 100} />
            {loan && loan.changes.length > 0 && <span className="hint">{t('rateAtStart')}</span>}
          </label>
          <label className="field">{t('howRepaid')}
            <select value={repayment} onChange={(e) => setRepayment(e.target.value)}>
              <option value="emi">{t('byEmi')}</option><option value="interest">{t('byInterest')}</option><option value="bullet">{t('byBullet')}</option>
            </select>
          </label>
          {repayment !== 'bullet' && start && (
            <label className="field">{t(repayment === 'emi' ? 'firstEmiOn' : 'firstInterestOn')}
              <input key={start} name="first" type="date" required defaultValue={(start === loan?.start_date && loan.first_due_on) || addMonths(start, 1)} min={start} max={LAST_DAY} />
            </label>
          )}
          {repayment === 'emi' && (
            <>
              <label className="field">{t('emisLeft')}<input name="months" inputMode="numeric" required placeholder="24" defaultValue={loan?.emi_months ?? undefined} /></label>
              <label className="field">{t('emiAmount')}
                <input name="emi" inputMode="decimal" required={!suggested} defaultValue={loan?.emi_paise ? plainAmount(loan.emi_paise) : undefined} />
                {suggested && <span className="hint">{t('emiHint', { amount: formatPaise(suggested) })}</span>}
              </label>
            </>
          )}
        </>
      )}
      {repayment !== 'emi' && <EndsField repayment={repayment} value={loan?.ends_on} min={start} />}
      <label className="field wide">{t('bankNotes')}<input name="notes" maxLength={500} defaultValue={loan?.notes ?? ''} /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="button large wide" disabled={busy}>{t(label)}</button>
    </form>
  )
}

/** The bank lets the loan run on: the interest so far is paid, and there is a new last day, sometimes at a new rate. */
export function RenewSheet({ loan, onClose }: { loan: BankLoan; onClose: () => void }) {
  const { t, day } = useI18n()
  const { record, refresh, notify } = useBook()
  const ids = useRef({ entry: crypto.randomUUID(), payment: crypto.randomUUID(), rate: crypto.randomUUID() })
  const [date, setDate] = useState(today())
  const [typed, setTyped] = useState('')
  const earliest = loan.payments.map((payment) => payment.date).sort().at(-1) ?? loan.start_date
  const owed = date >= earliest && date <= today() ? settlement(loan.terms, loan.payments, date, 'days').interest : 0
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const ends_on = text(form, 'ends'), rate = text(form, 'rate')
    const amount = typed.trim() ? parseRupees(typed) : 0
    const annual_bps = rate ? parsePercent(rate) : null
    if (amount === null) throw new Say('enterAmount')
    if (rate && (annual_bps === null || annual_bps > 100_000)) throw new Say('enterRate')
    if (annual_bps !== null && loan.changes.some((change) => change.changed_on === date)) throw new Say('rateSameDay', { date: day(date) })
    if (ends_on <= date) throw new Say('dateAfter', { date: day(date) })
    const changes: Change[] = []
    if (amount) changes.push({ table: 'ledger_entries', rows: [{ id: ids.current.entry, ...ownerOf('owe', loan.id), kind: 'interest', amount_paise: amount, paid_on: date, payment_id: ids.current.payment }] })
    if (annual_bps !== null) changes.push({ table: 'rate_changes', rows: [{ id: ids.current.rate, ...ownerOf('owe', loan.id), annual_bps, changed_on: date }] })
    // Only the new last day needs the server's answer, so it goes first: without a connection nothing is half done.
    await sure(backend().from('bank_loans').update({ ends_on }).eq('id', loan.id))
    await refresh()
    const done = t('renewed', { date: day(ends_on) })
    if (changes.length) await record(done, ...changes)
    else notify(done)
    onClose()
  })
  return (
    <Sheet title={t('renewTitle')} detail={loan.bank_name} onClose={onClose}>
      <form onSubmit={onSubmit} className="form-grid">
        <p className="wide text-ink-soft">{t('renewHint')}</p>
        <label className="field">{t('renewedOn')}<input name="date" type="date" required value={date} min={earliest} max={today()} onChange={(event) => setDate(event.target.value)} /></label>
        <label className="field">{t('endsOn')}<input key={date} name="ends" type="date" required min={date} max={LAST_DAY} defaultValue={date && addMonths(date, 12)} /></label>
        <div className="wide grid gap-2">
          <label className="field money">{t('renewPaid')}<input name="amount" inputMode="decimal" autoComplete="off" value={typed} onChange={(event) => setTyped(event.target.value)} /></label>
          {owed > 0 && <button type="button" className="link min-h-8 justify-self-start text-sm" onClick={() => setTyped(plainAmount(owed))}>{t('renewUse', { amount: formatPaise(owed) })}</button>}
        </div>
        <label className="field wide">{t('renewRate')}<input name="rate" inputMode="decimal" autoComplete="off" placeholder={String(loan.rate / 100)} /></label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button large wide" disabled={busy}>{t('renewSave')}</button>
      </form>
    </Sheet>
  )
}
