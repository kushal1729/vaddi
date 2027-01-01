'use client'
import { CircleAlert, Copy, Flag, MessagesSquare, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { AiConsent, callAi, NoAccess, useAccess } from '@/components/ai-access'
import { useBook } from '@/components/book-provider'
import { Heading } from '@/components/parts'
import { DraftCard } from '@/components/say-payment'
import { Sheet } from '@/components/sheet'
import { SpeakBox } from '@/components/speak-box'
import { text, useSubmit } from '@/components/use-submit'
import { ListenButton } from '@/components/voice'
import { useI18n, type Key } from '@/i18n'
import { dayOf } from '@/lib/alerts'
import type { Reply, Step } from '@/lib/assistant'
import { backend } from '@/lib/backend'
import { sure } from '@/lib/changes'
import { formatPaise } from '@/lib/money'
import { companyOf } from '@/lib/providers'

type Turn = { question: string } & Partial<Reply>
const suggestions: Key[] = ['askZero', 'askMonth', 'askCover', 'askLate', 'askMore']
const stepNames: Record<string, Key> = {
  book_summary: 'stepSummary', find_loans: 'stepFindLoans', repayment_record: 'stepRecord', due_between: 'stepDue', amount_to_close: 'stepClose',
  past_payments: 'stepPastPayments', look_ahead: 'stepLookAhead', loan_interest: 'stepInterest', calculate: 'stepCalculate', draft_payment: 'stepDraft',
}

export default function Ask() {
  const { t, lang } = useI18n()
  const { book, notify } = useBook()
  const { access, failed, reload } = useAccess()
  const [chat, setChat] = useState<{ id?: string; turns: Turn[] }>({ turns: [] })
  const [draft, setDraft] = useState('')
  const [past, setPast] = useState(false)
  const newest = useRef<HTMLLIElement>(null)
  const asking = useRef<AbortController>(null)
  const { busy, error, run } = useSubmit(async (form) => {
    const question = text(form, 'question')
    if (!question) return
    const stop = asking.current = new AbortController()
    setDraft('')
    setChat({ ...chat, turns: [...chat.turns, { question }] })
    try {
      const { chatId, ...reply } = await callAi('/api/assistant', { method: 'POST', body: JSON.stringify({ question, chatId: chat.id, lang }), signal: stop.signal })
      setChat({ id: chatId ?? chat.id, turns: [...chat.turns, { question, ...reply }] })
      if (!chatId) notify(t('answerNotSaved'))
    } catch (e) {
      setChat(chat)
      setDraft(question) // so it is not typed twice
      if (!stop.signal.aborted) throw e
    }
  })
  useEffect(() => { newest.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [chat])
  useEffect(() => () => asking.current?.abort(), []) // nobody is waiting for it once the page is left
  const send = (question: string) => { const form = new FormData(); form.set('question', question); void run(form) }
  const payer = book.lent.find((loan) => !loan.settled && loan.monthly > 0)

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <Heading title={t('askTitle')} detail={t('askHint')}>
        {chat.turns.length > 0 && <button className="button quiet" disabled={busy} onClick={() => setChat({ turns: [] })}><Plus aria-hidden size={18} />{t('newQuestion')}</button>}
        <button className="button quiet" onClick={() => setPast(true)}><MessagesSquare aria-hidden size={18} />{t('pastQuestions')}</button>
      </Heading>

      {chat.turns.length > 0 && (
        <ol className="grid gap-6">
          {chat.turns.map((turn, i) => (
            <li key={i} ref={i === chat.turns.length - 1 ? newest : undefined} className="grid scroll-mt-6 scroll-mb-48 gap-3">
              <p className="max-w-[85%] justify-self-end rounded-panel rounded-br-sm bg-vault px-4 pt-3 pb-2.5 leading-relaxed break-words text-white">{turn.question}</p>
              {turn.answer === undefined ? <p role="status" className="flex items-center gap-3 text-ink-soft"><span aria-hidden className="size-4 animate-spin rounded-full border-2 border-gold border-t-transparent" />{t('thinking')}</p> : <Answer {...(turn as Turn & Reply)} />}
            </li>
          ))}
        </ol>
      )}

      {!access ? <p role="status" className="text-ink-soft">{t(failed ? 'loadFailed' : 'opening')}</p>
        : !access.companies.length ? <section className="panel grid gap-6"><NoAccess access={access} reload={reload} /></section>
        : !access.agreed ? <section className="panel"><AiConsent access={access} reload={reload} /></section>
        : (
          <>
            {chat.turns.length === 0 && (
              <ul className="grid gap-3 sm:grid-cols-2">
                {[...suggestions.map((key) => t(key)), ...(payer ? [t('askPaid', { name: payer.borrower.name, amount: formatPaise(payer.monthly) })] : [])].map((question) => (
                  <li key={question} className="grid"><button disabled={busy} onClick={() => send(question.slice(0, 500))} className="cursor-pointer rounded-panel bg-surface px-5 pt-5 pb-4 text-left leading-snug font-medium break-words ring-1 ring-line transition-shadow hover:ring-edge">{question}</button></li>
                ))}
              </ul>
            )}
            <div className="sticky bottom-24 z-10 lg:bottom-6">
              <SpeakBox label="yourQuestion" value={draft} onChange={setDraft} onSend={() => send(draft)} busy={busy} onStop={() => asking.current?.abort()} error={error} canSpeak={access.voice} />
            </div>
            <p className="hint">{t('aiNotice', { company: companyOf(access.companies[0]!) })}</p>
          </>
        )}
      {past && <Past onClose={() => setPast(false)} onOpen={(id, turns) => { setChat({ id, turns }); setPast(false) }} onDeleted={(id) => { if (chat.id === id) setChat({ turns: [] }) }} />}
    </div>
  )
}

function Answer({ question, answer, steps, checked, drafts }: Turn & Reply) {
  const { t } = useI18n()
  const { notify } = useBook()
  const [reporting, setReporting] = useState(false)
  const action = 'link inline-flex min-h-6 items-center gap-1.5 text-sm'
  return (
    <div className="panel grid gap-4">
      {/* Shown as plain text, so nothing in an answer can become a link or a picture. */}
      <p className="leading-relaxed break-words whitespace-pre-line">{answer}</p>
      {!checked && <p className="flex items-start gap-2 rounded-control bg-late-tint px-4 py-3 text-sm leading-relaxed text-late"><CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />{t('notChecked')}</p>}
      {drafts.map((draft, i) => <DraftCard key={i} draft={draft} />)}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        {steps.length > 0 && (
          <details className="text-sm">
            <summary className="min-h-6 cursor-pointer font-medium text-ink-soft hover:text-ink">{t('workedOut')}</summary>
            <ul className="mt-2 list-disc pl-5 text-ink-soft">{steps.map((step, i) => stepNames[step.tool] && <li key={i}>{t(stepNames[step.tool]!, { sum: step.sum ?? '' })}</li>)}</ul>
          </details>
        )}
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          <ListenButton text={answer} />
          <button type="button" className={action} onClick={() => void navigator.clipboard.writeText(answer).then(() => notify(t('copied')))}><Copy aria-hidden size={16} />{t('copy')}</button>
          <button type="button" className={action} onClick={() => setReporting(true)}><Flag aria-hidden size={16} />{t('reportShort')}</button>
        </div>
      </div>
      {reporting && <Report question={question} answer={answer} onClose={() => setReporting(false)} />}
    </div>
  )
}

const reasons: Record<string, Key> = { wrong: 'reportWrong', missed: 'reportMissed', harm: 'reportHarm', other: 'reportOther' }

/** Tells whoever runs the app about a bad answer. Both app stores require a way to do this from inside the app. */
function Report({ question, answer, onClose }: { question: string; answer: string; onClose: () => void }) {
  const { t } = useI18n()
  const { notify } = useBook()
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    await sure(backend().from('feedback').insert({ kind: 'ai_answer', message: [`Reason: ${text(form, 'reason')}`, text(form, 'more'), `Question: ${question}`, `Answer: ${answer}`].filter(Boolean).join('\n\n') }))
    onClose()
    notify(t('reportDone'))
  })
  return (
    <Sheet title={t('reportTitle')} onClose={onClose}>
      <form onSubmit={onSubmit} className="grid gap-5">
        <label className="field">{t('reportReason')}<select name="reason">{Object.entries(reasons).map(([id, words]) => <option key={id} value={id}>{t(words)}</option>)}</select></label>
        <label className="field">{t('reportMore')}<textarea name="more" rows={3} maxLength={1000} /></label>
        <p className="hint">{t('reportSends')}</p>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button justify-self-start" disabled={busy}>{t('reportSend')}</button>
      </form>
    </Sheet>
  )
}

/** Earlier questions, newest first. */
function Past({ onClose, onOpen, onDeleted }: { onClose: () => void; onOpen: (id: string, turns: Turn[]) => void; onDeleted: (id: string) => void }) {
  const { t, day } = useI18n()
  const [chats, setChats] = useState<{ id: string; title: string; created_at: string }[]>()
  useEffect(() => {
    // shortcut: the latest 100, add paging when someone needs older ones.
    void backend().from('assistant_chats').select('id, title, created_at').order('created_at', { ascending: false }).limit(100).then(({ data, error }) => { if (error) console.error(error); setChats(data ?? []) })
  }, [])
  const open = useSubmit(async (form) => {
    const id = text(form, 'id')
    const turns = await sure(backend().from('assistant_answers').select('question, answer, steps, checked').eq('chat_id', id).order('id').limit(200))
    onOpen(id, (turns ?? []).map((turn) => ({ ...turn, steps: turn.steps as Step[], drafts: [] })))
  })
  const remove = useSubmit(async (form) => {
    const id = text(form, 'id')
    await sure(backend().from('assistant_chats').delete().eq('id', id))
    setChats((all) => all?.filter((chat) => chat.id !== id))
    onDeleted(id)
  })
  return (
    <Sheet title={t('pastQuestions')} onClose={onClose}>
      {(open.error || remove.error) && <p role="alert" className="error mb-3">{open.error ?? remove.error}</p>}
      {!chats ? <p role="status" className="text-ink-soft">{t('opening')}</p> : chats.length === 0 ? <p className="text-ink-soft">{t('noPastQuestions')}</p> : (
        <ul className="divide-y divide-line">
          {chats.map((chat) => (
            <li key={chat.id} className="flex items-center gap-2">
              <form onSubmit={open.onSubmit} className="min-w-0 grow">
                <input type="hidden" name="id" value={chat.id} />
                <button className="w-full cursor-pointer py-3 text-left"><span className="line-clamp-2 font-medium break-words">{chat.title}</span><span className="hint block">{day(dayOf(chat.created_at))}</span></button>
              </form>
              <form onSubmit={remove.onSubmit}>
                <input type="hidden" name="id" value={chat.id} />
                <button className="icon-button" aria-label={t('deleteChat')} disabled={remove.busy}><Trash2 aria-hidden size={18} /></button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
