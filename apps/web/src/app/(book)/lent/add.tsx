'use client'
import { addMonths, monthlyInterest, vaddiToAnnualBps } from '@vaddi/engine'
import { ChevronRight, CircleAlert } from 'lucide-react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useRef, useState } from 'react'
import { useBook } from '@/components/book-provider'
import { loanHref, personHref } from '@/components/parts'
import { PersonPicker } from '@/components/person-picker'
import { PhotoField, type NewPhoto } from '@/components/photo-button'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { Say, useI18n } from '@/i18n'
import type { Change } from '@/lib/changes'
import { formatPaise, parseRupees, plainAmount, today } from '@/lib/money'
import { tidyName } from '@/lib/names'
import { photoRow, showWhile } from '@/lib/photo-file'
import { DetailFields, readDetails, readTerms, UnpaidField, useNoteMonths } from './details'

export function AddLent() {
  const { t, day } = useI18n()
  const router = useRouter()
  const asked = useSearchParams().get('to')
  const { book, record } = useBook()
  const ids = useRef({ borrower: crypto.randomUUID(), loan: crypto.randomUUID(), payment: crypto.randomUUID(), entry: crypto.randomUUID() })
  const [borrowerId, setBorrowerId] = useState(asked)
  const [photo, setPhoto] = useState<NewPhoto>()
  const [terms, setTerms] = useState<ReturnType<typeof readTerms>>()
  const [start, setStart] = useState(today())
  const [bankId, setBankId] = useState('')
  const [more, setMore] = useState(false)
  const noteMonths = useNoteMonths()
  const borrower = book.people.find((person) => person.id === borrowerId)
  const banks = book.bank.filter((b) => b.free > 0 && !b.settled)
  const bank = banks.find((b) => b.id === bankId)
  const most = book.lender?.most_vaddi
  const bps = terms?.vaddi != null ? vaddiToAnnualBps(terms.vaddi) : null
  const month = bps !== null && terms?.principal ? monthlyInterest(terms.principal, bps) : 0

  const { busy, error, onSubmit } = useSubmit(async (form) => {
    // Everything is checked before the first save, so a mistake cannot leave half a loan behind.
    const { principal, vaddi } = readTerms(form)
    const name = tidyName(text(form, 'name'))
    if (!borrower && !name) throw new Say('enterName')
    if (!principal) throw new Say('enterAmount')
    if (vaddi === null) throw new Say('enterVaddi')
    const typed = text(form, 'fromBank')
    const fromBank = bank ? (typed ? parseRupees(typed) : Math.min(principal, bank.free)) : 0
    if (bank && !fromBank) throw new Say('enterAmount')
    if (bank && fromBank! > Math.min(principal, bank.free)) throw new Say('tooMuchFromBank', { amount: formatPaise(Math.min(principal, bank.free)) })
    let details
    try {
      details = readDetails(form, start, day)
    } catch (e) {
      setMore(true) // so the wrong date can be seen
      throw e
    }

    const { borrower: newId, loan, payment, entry } = ids.current
    const annual_bps = vaddiToAnnualBps(vaddi)
    const changes: Change[] = []
    if (!borrower) changes.push({ table: 'borrowers', rows: [{ id: newId, name, phone: text(form, 'phone') || null, place: text(form, 'place') || null }] })
    if (!borrower && photo) changes.push({ table: 'photos', rows: [await photoRow(photo.id, newId, photo.picture)] })
    changes.push({ table: 'loans', rows: [{ id: loan, borrower_id: borrower?.id ?? newId, principal_paise: principal, annual_bps, start_date: start, compounding: text(form, 'compounding'), ...details }] })
    const first = form.has('first') ? monthlyInterest(principal, annual_bps) : 0
    if (first) changes.push({ table: 'ledger_entries', rows: [{ id: entry, payment_id: payment, loan_id: loan, kind: 'interest', amount_paise: first, paid_on: start }] })
    if (bank) changes.push({ table: 'funding_links', rows: [{ loan_id: loan, bank_loan_id: bank.id, amount_paise: fromBank! }] })
    const save = () => record(t('saved'), ...changes)
    await (!borrower && photo ? showWhile(photo.id, photo.picture, save) : save())
    router.replace(loanHref('lent', loan))
  })
  return (
    <Sheet title={t('addLent')} onClose={() => router.replace(asked ? personHref(asked) : '/lent', { scroll: false })}>
      <form onSubmit={onSubmit} onChange={(event) => setTerms(readTerms(new FormData(event.currentTarget)))} className="form-grid">
        <PersonPicker chosen={borrower} onChoose={(person) => setBorrowerId(person?.id ?? null)} />
        {!borrower && (
          <>
            <label className="field">{t('phoneOptional')}<input name="phone" type="tel" maxLength={20} autoComplete="off" /></label>
            <label className="field">{t('personPlace')}<input name="place" maxLength={120} autoComplete="off" /></label>
            <div className="wide"><PhotoField photo={photo} onPick={setPhoto} /></div>
          </>
        )}
        <label className="field money wide">{t('amountLent')}<input name="principal" inputMode="decimal" autoComplete="off" required placeholder={plainAmount(1_00_000_00)} /></label>
        <div className="field">
          <label htmlFor="vaddi">{t('vaddiRate')}</label>
          <input id="vaddi" name="vaddi" inputMode="decimal" autoComplete="off" required placeholder="2" aria-describedby="vaddi-year vaddi-most" />
          {bps !== null && <span id="vaddi-year" className="hint">{t('vaddiYearly', { rate: bps / 100 })}</span>}
        </div>
        <label className="field">{t('dateGiven')}<input name="start" type="date" required value={start} max={today()} onChange={(e) => setStart(e.target.value)} /></label>
        <p id="vaddi-most" role="status" className="wide flex items-start gap-2 rounded-control bg-late-tint px-4 py-3 leading-snug font-medium text-late empty:hidden">
          {most && terms?.vaddi != null && terms.vaddi > most ? <><CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />{t('vaddiOverMost', { most: formatPaise(most) })}</> : null}
        </p>
        <label className="wide flex min-h-11 cursor-pointer items-start gap-3 leading-snug">
          <input name="first" type="checkbox" className="mt-0.5 size-5 shrink-0 accent-ink" />
          <span><span className="font-medium">{t('firstTaken')}</span><span className="hint block">{month && start ? t('firstTakenLine', { amount: formatPaise(month), date: day(start) }) : t('firstTakenHint')}</span></span>
        </label>
        <UnpaidField />
        {banks.length > 0 && (
          <label className="field self-end">{t('moneyFrom')}
            <select value={bankId} onChange={(e) => setBankId(e.target.value)}>
              <option value="">{t('ownMoney')}</option>
              {banks.map((b) => <option key={b.id} value={b.id}>{t('bankFree', { bank: b.bank_name, amount: formatPaise(b.free) })}</option>)}
            </select>
          </label>
        )}
        {bank && <label className="field">{t('amountFromBank')}<input name="fromBank" inputMode="decimal" autoComplete="off" placeholder={plainAmount(bank.free)} /></label>}
        <details open={more} onToggle={(e) => setMore(e.currentTarget.open)} className="wide group rounded-panel ring-1 ring-line">
          <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 rounded-panel px-4 py-3 [&::-webkit-details-marker]:hidden">
            <ChevronRight aria-hidden size={18} className="shrink-0 text-ink-soft transition-transform group-open:rotate-90" />
            <span className="leading-snug"><span className="block font-medium">{t('loanMore')}</span><span className="hint block">{noteMonths && start ? t('loanMoreNote', { date: day(addMonths(start, noteMonths)) }) : t('loanMoreHint')}</span></span>
          </summary>
          <div className="form-grid border-t border-line p-4"><DetailFields start={start} /></div>
        </details>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button large wide" disabled={busy}>{t('saveLoan')}</button>
      </form>
    </Sheet>
  )
}
