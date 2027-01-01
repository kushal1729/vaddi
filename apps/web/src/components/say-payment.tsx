'use client'
import { CircleCheck, Mic } from 'lucide-react'
import { useState } from 'react'
import { useI18n } from '@/i18n'
import type { PaymentDraft } from '@/lib/drafts'
import { formatPaise } from '@/lib/money'
import { AiConsent, callAi, useAccess } from './ai-access'
import { useBook } from './book-provider'
import { useLoanLine, type Loan } from './parts'
import { PaymentSheet } from './payment'
import { SpeakBox } from './speak-box'
import { useSubmit } from './use-submit'

export function useDraftLoans() {
  const { book } = useBook()
  return ({ side, loans }: PaymentDraft): Loan[] => (side === 'lent' ? book.lent : book.bank).filter(({ id }) => loans.includes(id))
}

/** A payment an AI understood. It opens the usual form, filled in; only the person can save it. */
export function DraftCard({ draft }: { draft: PaymentDraft }) {
  const { t, day } = useI18n()
  const loans = useDraftLoans()(draft)
  const { lentLine, bankLine } = useLoanLine()
  const [open, setOpen] = useState<Loan>()
  const [saved, setSaved] = useState(false)
  if (!loans.length) return null
  const isLent = draft.side === 'lent'
  const name = [...new Set(loans.map((loan) => ('borrower' in loan ? loan.borrower.name : loan.bank_name)))].join(' / ')
  const title = draft.amount ? t(isLent ? 'draftIn' : 'draftOut', { amount: formatPaise(draft.amount), name }) : t(isLent ? 'draftInOpen' : 'draftOutOpen', { name })
  return (
    <section data-side={draft.side} aria-label={title} className="grid gap-3 rounded-control bg-tint p-4">
      <div><p className="text-lg leading-snug font-semibold">{title}</p>{!saved && <p className="hint">{t('draftNotSaved', { date: day(draft.date) })}</p>}</div>
      {saved ? <p role="status" className="flex items-center gap-2 font-medium text-side"><CircleCheck aria-hidden size={18} />{t('saved')}</p>
        : loans.length === 1 ? <button type="button" className="button justify-self-start" onClick={() => setOpen(loans[0])}>{t('draftCheck')}</button>
        : (
          <div className="grid gap-2">
            <p className="font-medium">{t('draftWhich')}</p>
            {loans.map((loan) => <button type="button" key={loan.id} className="button quiet h-auto min-h-11 justify-start text-left whitespace-normal" onClick={() => setOpen(loan)}>{'borrower' in loan ? lentLine(loan) : bankLine(loan)}</button>)}
          </div>
        )}
      {open && <PaymentSheet side={draft.side} loan={open} draft={draft} onSaved={() => setSaved(true)} onClose={() => setOpen(undefined)} />}
    </section>
  )
}

/** "Ravi paid 5,000 today": finds the loan and fills in the form. Only for those an AI may answer. */
export function SayPayment({ example, onDrafts }: { example?: string; onDrafts: (drafts: PaymentDraft[]) => void }) {
  const { t } = useI18n()
  const { access, reload } = useAccess()
  const [asking, setAsking] = useState(false)
  const [words, setWords] = useState('')
  const { busy, error, run } = useSubmit(async () => {
    const { drafts } = await callAi('/api/draft', { method: 'POST', body: JSON.stringify({ words }) })
    onDrafts(drafts)
  })
  if (!access?.companies.length) return null
  if (access.agreed) return <SpeakBox label="sayPayment" hint={example && t('sayExample', { name: example })} value={words} onChange={setWords} onSend={() => void run(new FormData())} busy={busy} error={error} canSpeak={access.voice} />
  if (asking) return <div className="rounded-panel p-4 ring-1 ring-line"><AiConsent access={access} reload={reload} notNow={() => setAsking(false)} /></div>
  return <button type="button" className="button quiet justify-self-start" onClick={() => setAsking(true)}><Mic aria-hidden size={18} />{t('sayOffer')}</button>
}
