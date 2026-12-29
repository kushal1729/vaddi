'use client'
import { ArrowUp, CircleAlert, MessagesSquare, Plus, Trash2 } from 'lucide-react'
import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { callAi, Pro, useAccess } from '@/components/ai-access'
import { useBook } from '@/components/book-provider'
import { Heading } from '@/components/parts'
import { Sheet } from '@/components/sheet'
import { text, useSubmit } from '@/components/use-submit'
import { ListenButton, MicButton } from '@/components/voice'
import { useI18n, type Key, type Say } from '@/i18n'
import type { Reply, Step } from '@/lib/assistant'
import { backend } from '@/lib/backend'
import { providers } from '@/lib/providers'

type Turn = { question: string } & Partial<Reply>
const suggestions: Key[] = ['askZero', 'askCover', 'askLate', 'askMore']
const stepNames: Record<string, Key> = { book_summary: 'stepSummary', find_loans: 'stepFindLoans', past_payments: 'stepPastPayments', look_ahead: 'stepLookAhead', loan_interest: 'stepInterest', calculate: 'stepCalculate' }

export default function Ask() {
  const { t, lang } = useI18n()
  const { notify } = useBook()
  const { access, reload } = useAccess()
  const [chat, setChat] = useState<{ id?: string; turns: Turn[] }>({ turns: [] })
  const [draft, setDraft] = useState('')
  const [voice, setVoice] = useState<{ status: string; problem?: Say }>({ status: '' })
  const [past, setPast] = useState(false)
  const newest = useRef<HTMLLIElement>(null)
  const { busy, error, run, onSubmit } = useSubmit(async (form) => {
    const question = text(form, 'question')
    if (!question) return
    setDraft('')
    setVoice({ status: '' })
    setChat({ ...chat, turns: [...chat.turns, { question }] })
    try {
      const { chatId, ...reply } = await callAi('/api/assistant', { method: 'POST', body: JSON.stringify({ question, chatId: chat.id, lang }) })
      setChat({ id: chatId ?? chat.id, turns: [...chat.turns, { question, ...reply }] })
      if (!chatId) notify(t('answerNotSaved'))
    } catch (e) {
      setChat(chat)
      setDraft(question) // so it is not typed twice
      throw e
    }
  })
  useEffect(() => { newest.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [chat])
  const send = (question: string) => { const form = new FormData(); form.set('question', question); void run(form) }
  const locked = access && !access.pro && !access.key
  const service = access?.key ? providers[access.key.provider].name : providers.groq.name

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
              <p className="max-w-[85%] justify-self-end rounded-panel rounded-br-sm bg-vault px-4 pt-3 pb-2.5 leading-relaxed text-white">{turn.question}</p>
              {turn.answer === undefined ? <p role="status" className="flex items-center gap-3 text-ink-soft"><span aria-hidden className="size-4 animate-spin rounded-full border-2 border-gold border-t-transparent" />{t('thinking')}</p> : <Answer {...(turn as Turn & Reply)} />}
            </li>
          ))}
        </ol>
      )}

      {locked ? (
        <section className="panel grid gap-6">
          <p className="font-medium">{t('askLocked')}</p>
          <Pro access={access} reload={reload} />
          <div className="grid justify-items-start gap-3 border-t border-line pt-5">
            <div><h3 className="font-semibold">{t('ownKey')}</h3><p className="hint mt-1">{t('ownKeyHint')}</p></div>
            <Link href="/settings?part=assistant" className="button quiet">{t('settings')}</Link>
          </div>
        </section>
      ) : (
        <>
          {chat.turns.length === 0 && (
            <ul className="grid gap-3 sm:grid-cols-2">
              {suggestions.map((key) => <li key={key} className="grid"><button disabled={busy} onClick={() => send(t(key))} className="cursor-pointer rounded-panel bg-surface px-5 pt-5 pb-4 text-left leading-snug font-medium ring-1 ring-line transition-shadow hover:ring-edge">{t(key)}</button></li>)}
            </ul>
          )}
          <div className="sticky bottom-24 z-10 grid gap-2 lg:bottom-6">
            {(error || voice.problem) && <p role="alert" className="error rounded-control bg-owe-tint px-4 py-3">{error ?? t(voice.problem!.key)}</p>}
            <form onSubmit={onSubmit} className="flex items-end gap-1 rounded-sheet bg-surface p-2 shadow-lg ring-1 ring-edge focus-within:ring-2 focus-within:ring-ink">
              <textarea
                name="question" rows={1} required maxLength={500} aria-label={t('yourQuestion')} placeholder={voice.status || t('yourQuestion')} value={draft} onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form!.requestSubmit() } }}
                className="field-sizing-content max-h-40 min-h-11 min-w-0 grow resize-none bg-transparent px-3 pt-[calc(0.5rem+0.34em)] pb-1.5 leading-normal outline-none placeholder:text-ink-soft"
              />
              <MicButton allowed={access?.voice ?? true} onText={(said) => setDraft((before) => `${before} ${said}`.trim().slice(0, 500))} onStatus={(status) => setVoice((v) => ({ ...v, status }))} onProblem={(problem) => setVoice({ status: '', problem })} />
              <button aria-label={t('send')} disabled={busy} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-ink text-surface transition-colors hover:bg-ink-lift disabled:cursor-wait disabled:opacity-60"><ArrowUp aria-hidden size={22} /></button>
            </form>
            <p role="status" className="sr-only">{voice.status}</p>
          </div>
          <p className="hint">{t('askPrivacy', { name: service })}</p>
        </>
      )}
      {past && <Past onClose={() => setPast(false)} onOpen={(id, turns) => { setChat({ id, turns }); setPast(false) }} onDeleted={(id) => { if (chat.id === id) setChat({ turns: [] }) }} />}
    </div>
  )
}

function Answer({ answer, steps, checked }: Reply) {
  const { t } = useI18n()
  return (
    <div className="panel grid gap-4">
      {/* Shown as plain text, so nothing in an answer can become a link or a picture. */}
      <p className="leading-relaxed whitespace-pre-line">{answer}</p>
      {!checked && <p className="flex items-start gap-2 rounded-control bg-late-tint px-4 py-3 text-sm leading-relaxed text-late"><CircleAlert aria-hidden size={18} className="mt-0.5 shrink-0" />{t('notChecked')}</p>}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        {steps.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer font-medium text-ink-soft hover:text-ink">{t('workedOut')}</summary>
            <ul className="mt-2 list-disc pl-5 text-ink-soft">{steps.map((step, i) => stepNames[step.tool] && <li key={i}>{t(stepNames[step.tool]!, { sum: step.sum ?? '' })}</li>)}</ul>
          </details>
        )}
        <ListenButton text={answer} />
      </div>
    </div>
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
    const { data, error } = await backend().from('assistant_answers').select('question, answer, steps, checked').eq('chat_id', id).order('id').limit(200)
    if (error) throw new Error(error.message)
    onOpen(id, data.map((turn) => ({ ...turn, steps: turn.steps as Step[] })))
  })
  const remove = useSubmit(async (form) => {
    const id = text(form, 'id')
    const { error } = await backend().from('assistant_chats').delete().eq('id', id)
    if (error) throw new Error(error.message)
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
                <button className="w-full cursor-pointer py-3 text-left"><span className="line-clamp-2 font-medium">{chat.title}</span><span className="hint block">{day(new Date(chat.created_at).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))}</span></button>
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
