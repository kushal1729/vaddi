'use client'
import { loanStatus } from '@vaddi/engine'
import { useState } from 'react'
import { useI18n } from '@/i18n'
import { lineKind, type LedgerLine } from '@/lib/book'
import { formatPaise } from '@/lib/money'
import { useBook } from './book-provider'
import { modes, NotSent, useEntryName, useWhyGone, type Loan, type Mode, type Side } from './parts'
import { PaymentSheet } from './payment'
import { text, useSubmit } from './use-submit'

/** One loan's entries, newest first, with the principal left after each. One that is wrong can be corrected or removed; it stays here, crossed out. */
export function Passbook({ side, loan }: { side: Side; loan: Loan }) {
  const { t, day } = useI18n()
  const nameOf = useEntryName()
  const whyGone = useWhyGone()
  const [correcting, setCorrecting] = useState<LedgerLine>()
  const interest = t(side === 'lent' ? 'whatVaddi' : 'whatInterest')
  const balance = (date: string) => loanStatus(loan.terms, loan.payments, date).principalDue
  const columns = 'grid grid-cols-[1fr_auto] gap-x-4 @lg:grid-cols-[6.5rem_1fr_7rem_7rem]'
  return (
    <section aria-labelledby="passbook" className="panel">
      <h2 id="passbook" className="panel-title">{t('ledger')}</h2>
      <div aria-hidden className={`${columns} mt-4 border-b border-line pb-2 text-sm text-ink-soft @max-lg:hidden`}>
        <span>{t('date')}</span><span>{t('details')}</span><span className="text-right">{t('amount')}</span><span className="text-right">{t('balance')}</span>
      </div>
      <ol className="divide-y divide-line">
        {loan.closing && (
          <li className={`${columns} py-3`}>
            <span className="text-ink-soft @max-lg:order-1 @max-lg:col-span-2 @max-lg:text-sm">{day(loan.closing.closed_on)}</span>
            <span className="font-medium">{nameOf(side, loan.closing.reason === 'written_off' ? 'lost' : 'closed')}</span>
            <span className="amount text-ink-soft">{loan.letGo > 0 && formatPaise(loan.letGo)}</span>
          </li>
        )}
        {loan.lines.toReversed().map((line) => {
          const struck = line.reversed !== undefined ? 'text-ink-soft line-through' : ''
          return (
            <li key={line.id} className={`${columns} py-3`}>
              <span className="text-ink-soft @max-lg:order-1 @max-lg:col-span-2 @max-lg:text-sm">{day(line.date)}</span>
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-4">
                <span className={`font-medium ${struck}`}>{nameOf(side, lineKind(line))}</span>
                {line.waiting ? <NotSent /> : line.reversed === undefined && !loan.closing && (
                  <button className="link text-sm text-ink-soft" aria-label={t('changeEntry', { entry: nameOf(side, lineKind(line)), date: day(line.date) })} onClick={() => setCorrecting(line)}>{t('personChange')}</button>
                )}
                {line.interest > 0 && line.principal > 0 && <span className={`basis-full text-sm ${struck || 'text-ink-soft'}`}>{t('paymentSplit', { what: interest, interest: formatPaise(line.interest), principal: formatPaise(line.principal) })}</span>}
                {(line.note || line.mode || line.reversed !== undefined) && <span className="basis-full text-sm break-words text-ink-soft">{line.reversed !== undefined ? whyGone(line.reversed) : [line.mode && t(modes[line.mode as Mode]), line.note].filter(Boolean).join('. ')}</span>}
              </div>
              <span className={`amount ${struck}`}>{formatPaise(line.interest + line.principal)}</span>
              <span className="amount font-normal! text-ink-soft @max-lg:hidden">{line.reversed === undefined && formatPaise(balance(line.date))}</span>
            </li>
          )
        })}
        <li className={`${columns} py-3`}>
          <span className="text-ink-soft @max-lg:order-1 @max-lg:col-span-2 @max-lg:text-sm">{day(loan.start_date)}</span>
          <span className="font-medium">{nameOf(side, 'loan')}</span>
          <span className="amount">{formatPaise(loan.principal_paise)}</span>
          <span className="amount font-normal! text-ink-soft @max-lg:hidden">{formatPaise(loan.principal_paise)}</span>
        </li>
      </ol>
      {correcting && (
        <PaymentSheet side={side} loan={loan} corrects={correcting} onClose={() => setCorrecting(undefined)}>
          <Remove line={correcting} onDone={() => setCorrecting(undefined)} />
        </PaymentSheet>
      )}
    </section>
  )
}

/** For an entry that should never have been there. */
function Remove({ line, onDone }: { line: LedgerLine; onDone: () => void }) {
  const { t } = useI18n()
  const { record } = useBook()
  const [open, setOpen] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const reason = text(form, 'reason') || 'removed'
    await record(t('reversedDone'), { table: 'ledger_reversals', rows: line.entryIds.map((entry_id) => ({ entry_id, reason })) })
    onDone()
  })
  if (!open) return <button className="link min-h-8 justify-self-start text-sm text-ink-soft" onClick={() => setOpen(true)}>{t('reverse')}</button>
  return (
    <form onSubmit={onSubmit} className="grid gap-3 rounded-control bg-owe-tint p-4">
      <label className="field">{t('whyWrong')}<input name="reason" maxLength={500} autoComplete="off" autoFocus /></label>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button className="button danger" disabled={busy}>{t('reverseEntry')}</button>
        <button type="button" className="button quiet" onClick={() => setOpen(false)}>{t('keepIt')}</button>
      </div>
    </form>
  )
}
