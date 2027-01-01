'use client'
import { vaddiToAnnualBps } from '@vaddi/engine'
import { useRef, useState } from 'react'
import { Say, useI18n } from '@/i18n'
import { backend } from '@/lib/backend'
import type { BankLoan, LentLoan } from '@/lib/book'
import { sure } from '@/lib/changes'
import { formatPaise, parsePercent, parseRupees, today } from '@/lib/money'
import { LAST_DAY } from '@/lib/place'
import { useBook } from './book-provider'
import { ConfirmDelete, ownerOf } from './parts'
import { Sheet } from './sheet'
import { text, useSubmit } from './use-submit'

/** Changes of the rate during a loan: as vaddi on money lent, as % a year on a bank loan. A closed loan only shows them. */
export function RateChanges({ loan }: { loan: LentLoan | BankLoan }) {
  const { t, day } = useI18n()
  const { record, refresh } = useBook()
  const lent = 'borrower' in loan
  const id = useRef(crypto.randomUUID())
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const read = (value: string) => {
    const rate = lent ? parseRupees(value) : parsePercent(value)
    const bps = rate !== null && lent ? vaddiToAnnualBps(rate) : rate
    return bps !== null && bps <= 100_000 ? bps : null
  }
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const annual_bps = read(text(form, 'rate'))
    const changed_on = text(form, 'from')
    if (annual_bps === null) throw new Say(lent ? 'enterVaddi' : 'enterRate')
    if (loan.changes.some((change) => change.changed_on === changed_on)) throw new Say('rateSameDay', { date: day(changed_on) })
    await record(t('saved'), { table: 'rate_changes', rows: [{ id: id.current, ...ownerOf(lent ? 'lent' : 'owe', loan.id), annual_bps, changed_on }] })
  })
  const yearly = lent && typed ? read(typed) : null
  return (
    <section className="grid gap-3 empty:hidden">
      {loan.changes.map((change) => {
        const date = day(change.changed_on)
        const line = lent ? t('vaddiFrom', { rate: formatPaise(change.annual_bps / 12), date }) : t('rateFrom', { rate: change.annual_bps / 100, date })
        return (
          <div key={change.id} className="flex flex-wrap items-baseline justify-between gap-x-4">
            <span>{line}</span>
            {!loan.closing && (
              <ConfirmDelete label={t('delete')} ask={line} onDelete={async () => {
                await sure(backend().from('rate_changes').delete().eq('id', change.id))
                await refresh()
              }} />
            )}
          </div>
        )
      })}
      {!loan.settled && <button className="link min-h-8 justify-self-start text-sm text-ink-soft" onClick={() => setOpen(true)}>{t(lent ? 'vaddiChanged' : 'rateChanged')}</button>}
      {open && (
        <Sheet title={t(lent ? 'vaddiChanged' : 'rateChanged')} detail={lent ? loan.borrower.name : loan.bank_name} onClose={() => setOpen(false)}>
          <form onSubmit={onSubmit} className="grid gap-5">
            <label className="field">{t(lent ? 'vaddiNew' : 'newRate')}<input name="rate" inputMode="decimal" autoComplete="off" required onChange={(event) => setTyped(event.target.value)} />
              {yearly !== null && <span className="hint">{t('vaddiYearly', { rate: yearly / 100 })}</span>}
            </label>
            <label className="field">{t('fromDate')}<input name="from" type="date" required defaultValue={today()} min={loan.start_date} max={LAST_DAY} /></label>
            {error && <p role="alert" className="error">{error}</p>}
            <button className="button large" disabled={busy}>{t(lent ? 'vaddiSave' : 'saveRate')}</button>
          </form>
        </Sheet>
      )}
    </section>
  )
}
