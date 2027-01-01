'use client'
import { Copy, MessageCircle, MessageSquareText, Share2, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useI18n, type Lang } from '@/i18n'
import { isLanguage } from '@/i18n/all'
import { contactsOf, dayOf, owedNow } from '@/lib/alerts'
import type { LentLoan } from '@/lib/book'
import { capital, isDecentHour, reminder } from '@/lib/messages'
import { fullPhone } from '@/lib/place'
import { useBook, useBookState } from './book-provider'
import { useLoanLine } from './parts'
import { Sheet } from './sheet'
import { useSubmit } from './use-submit'

export const canShare = () => 'share' in navigator
/** A borrower reads messages in their own language. */
export const theirLanguage = ({ borrower }: LentLoan, mine: Lang): Lang => (borrower.language && isLanguage(borrower.language) ? borrower.language : mine)

/** "Loan 5: Ravi Kumar". A name alone is not enough: one person can have several loans, and two people one name. */
export function useLoanName() {
  const { t } = useI18n()
  const { lentNumber } = useLoanLine()
  return (loan: LentLoan) => t('numberAnd', { number: lentNumber(loan), rest: loan.borrower.name })
}

/** A message to look over and change, and the ways it can leave. The lender's own phone sends it, never this app. */
export function SendMessage({ draft, lang, loan, focus, onSent }: { draft: string; lang: Lang; loan: LentLoan; focus?: boolean; onSent: (copied: boolean) => Promise<void> }) {
  const { t } = useI18n()
  const { sample } = useBookState()
  const [message, setMessage] = useState(draft)
  const first = useRef<HTMLAnchorElement>(null)
  useEffect(() => { if (focus) first.current?.focus() }, [focus])
  const { busy, error, run } = useSubmit(async (form) => {
    const way = form.get('way')
    if (way === 'copy') await navigator.clipboard.writeText(message)
    if (way === 'share') {
      try {
        await navigator.share({ text: message })
      } catch (e) {
        if ((e as Error).name === 'AbortError') return // they changed their mind
        throw e
      }
    }
    await onSent(way === 'copy')
  })
  const send = (way: 'open' | 'share' | 'copy') => () => {
    const form = new FormData()
    form.set('way', way)
    void run(form)
  }
  const { name, phone } = loan.borrower
  const to = phone ? fullPhone(phone) : ''
  const text = encodeURIComponent(message)
  return (
    <div className="grid gap-5">
      <label className="grid gap-1.5 leading-snug font-medium">{t('messageLabel')}
        <textarea value={message} lang={lang} rows={6} onChange={(e) => setMessage(e.target.value)} className="field-sizing-content min-h-40 w-full resize-none rounded-control border border-edge bg-surface px-3.5 pt-3 pb-2 text-base leading-relaxed font-normal transition-shadow focus-visible:border-ink focus-visible:shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-ink)_18%,transparent)] focus-visible:outline-none" />
        <span className="hint">{t('messageHint', { name })}</span>
      </label>
      {error && <p role="alert" className="error">{error}</p>}
      {sample ? <p role="note" className="rounded-control bg-paper p-4 font-medium">{t('sampleOnly')}</p> : (
        <div className="grid gap-3">
          <a ref={first} className="button large" target="_blank" rel="noreferrer" href={`https://wa.me/${to}?text=${text}`} onClick={send('open')}><MessageCircle aria-hidden size={20} />{t('byWhatsapp')}</a>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(7rem,1fr))] gap-3">
            {to && <a className="button quiet" href={`sms:+${to}?&body=${text}`} onClick={send('open')}><MessageSquareText aria-hidden size={18} />{t('bySms')}</a>}
            {canShare() && <button type="button" className="button quiet" disabled={busy} onClick={send('share')}><Share2 aria-hidden size={18} />{t('byShare')}</button>}
            <button type="button" className="button quiet" disabled={busy} onClick={send('copy')}><Copy aria-hidden size={18} />{t('copy')}</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Asks one borrower for what is late, or due soon, on one loan. */
export function RemindSheet({ loan, onClose }: { loan: LentLoan; onClose: () => void }) {
  const { t, lang } = useI18n()
  const { owner, book, record } = useBook()
  const nameLoan = useLoanName()
  const { name } = loan.borrower
  const theirs = theirLanguage(loan, lang)
  // Decided once, when the sheet opens: sending a reminder must not turn into a warning about that same reminder.
  const [warnings] = useState(() => [
    !isDecentHour(book.lender?.time_zone) && t('decentHours'),
    contactsOf(loan).some(({ kind, created_at }) => kind === 'reminder' && dayOf(created_at) === book.today) && t('remindedToday', { name }),
  ].filter((warning) => warning !== false))
  const [agreed, setAgreed] = useState(false)
  async function sent(copied: boolean) {
    await record(t(copied ? 'remindCopied' : 'remindNoted', { name }), { table: 'follow_ups', rows: [{ id: crypto.randomUUID(), loan_id: loan.id, kind: 'reminder' }] })
    onClose()
  }
  return (
    <Sheet title={capital(t('kindReminder'))} detail={nameLoan(loan)} onClose={onClose}>
      {warnings.length > 0 && !agreed ? (
        <div className="grid justify-items-start gap-5">
          <div className="grid w-full grid-cols-[auto_1fr] gap-3 rounded-control bg-late-tint p-4 text-late">
            <TriangleAlert aria-hidden size={20} />
            <div className="grid gap-2">{warnings.map((warning) => <p key={warning} className="font-medium">{warning}</p>)}</div>
          </div>
          <button className="button quiet" onClick={() => setAgreed(true)}>{t('continueAnyway')}</button>
        </div>
      ) : <SendMessage draft={reminder(theirs, loan, book.today, book.lender?.business || owner.name)} lang={theirs} loan={loan} focus={agreed} onSent={sent} />}
    </Sheet>
  )
}

/** For a loan's own page: shown while there is something to ask for. */
export function RemindButton({ loan }: { loan: LentLoan }) {
  const { t } = useI18n()
  const { today } = useBook().book
  const [open, setOpen] = useState(false)
  const { late, soon } = owedNow(loan, today)
  return (
    <>
      {late.length + soon.length > 0 && <button className="button quiet" onClick={() => setOpen(true)}><MessageCircle aria-hidden size={18} />{t('remindShort')}</button>}
      {open && <RemindSheet loan={loan} onClose={() => setOpen(false)} />}
    </>
  )
}
