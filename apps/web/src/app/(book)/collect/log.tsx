'use client'
import { useState } from 'react'
import { useBook } from '@/components/book-provider'
import { Choices, ConfirmDelete } from '@/components/parts'
import { useLoanName } from '@/components/remind'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { useI18n, type Key } from '@/i18n'
import { addDays, contactsOf, dayOf } from '@/lib/alerts'
import { backend } from '@/lib/backend'
import type { LentLoan } from '@/lib/book'
import { sure } from '@/lib/changes'
import { capital } from '@/lib/messages'

const kinds = { call: 'logCall', visit: 'logVisit', promise: 'logPromise' } as const
export type Kind = keyof typeof kinds
/** What was done, as the last contact names it. */
export const contactName: Record<string, Key> = { reminder: 'kindReminder', call: 'kindCall', visit: 'kindVisit', promise: 'kindPromise' }

/** Notes a call, a visit or a promise to pay on one loan, and shows what was noted before. */
export function LogSheet({ loan, start, onClose }: { loan: LentLoan; start: Kind; onClose: () => void }) {
  const { t, day } = useI18n()
  const { book, record, refresh } = useBook()
  const nameLoan = useLoanName()
  const [kind, setKind] = useState(start)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    await record(t('saved'), {
      table: 'follow_ups',
      rows: [{ id: crypto.randomUUID(), loan_id: loan.id, kind, promised_on: kind === 'promise' ? text(form, 'promised') : null, note: text(form, 'note') || null }],
    })
    onClose()
  })
  async function forget(id: string) {
    await sure(backend().from('follow_ups').delete().eq('id', id))
    await refresh()
  }
  const { today } = book
  const earlier = contactsOf(loan)
  return (
    <Sheet title={t('logTitle')} detail={nameLoan(loan)} onClose={onClose}>
      <div className="grid gap-8">
        <form onSubmit={onSubmit} className="grid gap-5">
          <Choices name="kind" legend="logWhat" options={Object.keys(kinds) as Kind[]} value={kind} onChange={setKind} show={(option) => t(kinds[option])} />
          {kind === 'promise' && <label className="field">{t('logPayOn')}<input name="promised" type="date" required min={today} max={addDays(today, 366)} /></label>}
          <label className="field">{t('noteOptional')}<input name="note" maxLength={500} autoComplete="off" /></label>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="button large" disabled={busy}>{t('logSave')}</button>
        </form>
        {earlier.length > 0 && (
          <section aria-labelledby="earlier">
            <h3 id="earlier" className="font-semibold">{t('logEarlier')}</h3>
            <ul className="mt-1 divide-y divide-line">
              {earlier.map((contact) => (
                <li key={contact.id} className="grid gap-1 py-3">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-4"><span className="font-medium">{capital(contact.promised_on ? t('reasonPromised', { date: day(contact.promised_on) }) : t(contactName[contact.kind]!))}</span><span className="text-sm text-ink-soft">{day(dayOf(contact.created_at))}</span></p>
                  {contact.note && <p className="text-sm break-words text-ink-soft">{contact.note}</p>}
                  {!('waiting' in contact) && <ConfirmDelete label={t('delete')} ask={t('logDeleteAsk')} onDelete={() => forget(contact.id)} />}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </Sheet>
  )
}
