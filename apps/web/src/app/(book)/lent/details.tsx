'use client'
import { addMonths, vaddiToAnnualBps } from '@vaddi/engine'
import { useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Facts, NotesField, useLoanLine } from '@/components/parts'
import { PersonPicker } from '@/components/person-picker'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { Say, useI18n } from '@/i18n'
import { backend } from '@/lib/backend'
import type { LentLoan } from '@/lib/book'
import { sure } from '@/lib/changes'
import { parseRupees, plainAmount, today } from '@/lib/money'
import { LAST_DAY } from '@/lib/place'

/** Where a promissory note is good for a known number of months, that day is filled in. */
export function useNoteMonths() {
  return useBook().book.lender?.country === 'IN' ? 36 : null
}

const MOST = 8333 // the database takes up to 1,000% a year
export function readTerms(form: FormData) {
  const vaddi = parseRupees(text(form, 'vaddi'))
  return { principal: parseRupees(text(form, 'principal')), vaddi: vaddi !== null && vaddi <= MOST ? vaddi : null }
}
export function UnpaidField({ value }: { value?: string }) {
  const { t } = useI18n()
  return (
    <label className="field self-end">{t('unpaidVaddi')}
      <select name="compounding" defaultValue={value}><option value="none">{t('staysSimple')}</option><option value="yearly">{t('joinsYearly')}</option></select>
    </label>
  )
}

/** What was agreed besides the money. All of it is optional, and can be changed later. */
export function DetailFields({ start, loan }: { start: string; loan?: LentLoan }) {
  const { t } = useI18n()
  const months = useNoteMonths()
  return (
    <>
      <label className="field wide">{t('loanEnds')}<input name="ends" type="date" max={LAST_DAY} defaultValue={loan?.ends_on ?? ''} /></label>
      <div className="field wide">
        <label htmlFor="note-until">{t('loanNoteUntil')}</label>
        <input key={start} id="note-until" name="noteUntil" type="date" max={LAST_DAY} defaultValue={loan ? loan.note_until ?? '' : months && start ? addMonths(start, months) : ''} aria-describedby={!loan && months ? 'note-hint' : undefined} />
        {!loan && months && <span id="note-hint" className="hint">{t('loanNoteHint')}</span>}
      </div>
      <label className="field wide">{t('loanPledged')}<input name="pledged" maxLength={500} autoComplete="off" defaultValue={loan?.pledged ?? ''} /></label>
      <label className="field wide">{t('loanGuarantor')}<input name="guarantor" maxLength={200} autoComplete="off" defaultValue={loan?.guarantor ?? ''} /></label>
      <NotesField value={loan?.notes} />
    </>
  )
}
export function readDetails(form: FormData, start: string, day: (date: string) => string) {
  const ends_on = text(form, 'ends') || null
  const note_until = text(form, 'noteUntil') || null
  for (const date of [ends_on, note_until]) if (date && date <= start) throw new Say('dateAfter', { date: day(start) })
  return { ends_on, note_until, pledged: text(form, 'pledged') || null, guarantor: text(form, 'guarantor') || null, notes: text(form, 'notes') || null }
}

export function LoanDetails({ loan }: { loan: LentLoan }) {
  const { t, day } = useI18n()
  const [open, setOpen] = useState(false)
  const rows: Parameters<typeof Facts>[0]['rows'] = [
    [t('loanEndsShort'), loan.ends_on && day(loan.ends_on)],
    [t('loanPledgedShort'), loan.pledged],
    [t('loanGuarantorShort'), loan.guarantor],
    [t('loanNoteUntilShort'), loan.note_until && day(loan.note_until)],
    [t('unpaidVaddi'), loan.compounding === 'yearly' && t('joinsYearly')],
  ]
  const none = !loan.notes && rows.every(([, value]) => !value)
  return (
    <section aria-labelledby="details" className="panel grid gap-4">
      <div className="flex items-center justify-between gap-4">
        <h2 id="details" className="panel-title">{t('details')}</h2>
        {!loan.waiting && <button className="link min-h-8 text-sm" onClick={() => setOpen(true)}>{t('editDetails')}</button>}
      </div>
      {none ? <p className="text-ink-soft">{t('loanNoDetails')}</p> : <Facts rows={rows} />}
      {loan.notes && <p className="leading-relaxed break-words whitespace-pre-line text-ink-soft">{loan.notes}</p>}
      {open && <EditDetails loan={loan} onClose={() => setOpen(false)} />}
    </section>
  )
}

/** Puts right what was written down wrongly. The database refuses what no longer fits the entries on the loan; a closed loan keeps its terms. */
function EditDetails({ loan, onClose }: { loan: LentLoan; onClose: () => void }) {
  const { t, day } = useI18n()
  const { book, refresh, notify } = useBook()
  const { lentNumber } = useLoanLine()
  const [borrowerId, setBorrowerId] = useState<string | undefined>(loan.borrower_id)
  const [start, setStart] = useState(loan.start_date)
  const vaddiNow = plainAmount(loan.annual_bps / 12)
  function readAgreed(form: FormData) {
    const { principal, vaddi } = readTerms(form)
    if (!borrowerId) throw new Say('pickPerson')
    if (!principal) throw new Say('enterAmount')
    if (vaddi === null) throw new Say('enterVaddi')
    // A rate that came from elsewhere may not be a whole number of paise a month. It is kept unless it was changed here.
    return { borrower_id: borrowerId, principal_paise: principal, annual_bps: text(form, 'vaddi') === vaddiNow ? loan.annual_bps : vaddiToAnnualBps(vaddi), start_date: start, compounding: text(form, 'compounding') }
  }
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const details = readDetails(form, start, day)
    await sure(backend().from('loans').update(loan.closing ? details : { ...details, ...readAgreed(form) }).eq('id', loan.id))
    await refresh()
    onClose()
    notify(t('saved'))
  })
  return (
    <Sheet title={t('editDetails')} detail={t('numberAnd', { number: lentNumber(loan), rest: loan.borrower.name })} onClose={onClose}>
      <form onSubmit={onSubmit} className="form-grid">
        {loan.closing ? <p className="wide text-ink-soft">{t('termsClosed')}</p> : (
          <>
            <PersonPicker chosen={book.people.find((person) => person.id === borrowerId)} onChoose={(person) => setBorrowerId(person?.id)} />
            <label className="field money wide">{t('amountLent')}<input name="principal" inputMode="decimal" autoComplete="off" required defaultValue={plainAmount(loan.principal_paise)} /></label>
            <div className="field">
              <label htmlFor="vaddi">{t('vaddiRate')}</label>
              <input id="vaddi" name="vaddi" inputMode="decimal" autoComplete="off" required defaultValue={vaddiNow} aria-describedby={loan.changes.length ? 'vaddi-first' : undefined} />
              {loan.changes.length > 0 && <span id="vaddi-first" className="hint">{t('rateAtStart')}</span>}
            </div>
            <label className="field">{t('dateGiven')}<input name="start" type="date" required value={start} max={today()} onChange={(e) => setStart(e.target.value)} /></label>
            <UnpaidField value={loan.compounding} />
          </>
        )}
        <DetailFields start={loan.start_date} loan={loan} />
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button large wide" disabled={busy}>{t('saveChanges')}</button>
      </form>
    </Sheet>
  )
}
