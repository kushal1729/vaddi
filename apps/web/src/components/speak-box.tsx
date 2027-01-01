'use client'
import { ArrowUp, Square } from 'lucide-react'
import { useState } from 'react'
import { useI18n, type Key, type Say } from '@/i18n'
import { MicButton } from './voice'

/** A box to type in or speak to. What was heard is written into it, to be checked before it is sent. */
export function SpeakBox({ label, hint, value, onChange, onSend, busy, onStop, error, canSpeak }: { label: Key; hint?: string; value: string; onChange: (value: string) => void; onSend: () => void; busy: boolean; onStop?: () => void; error?: string; canSpeak: boolean }) {
  const { t } = useI18n()
  const [voice, setVoice] = useState<{ status: string; problem?: Say }>({ status: '' })
  return (
    <div className="grid gap-2">
      {(error || voice.problem) && <p role="alert" className="error rounded-control bg-owe-tint px-4 py-3">{error ?? t(voice.problem!.key)}</p>}
      <form onSubmit={(e) => { e.preventDefault(); setVoice({ status: '' }); onSend() }} className="flex items-end gap-1 rounded-sheet bg-surface p-2 shadow-lg ring-1 ring-edge focus-within:ring-2 focus-within:ring-ink">
        <textarea
          name="words" rows={1} required maxLength={500} aria-label={t(label)} placeholder={voice.status || hint || t(label)} value={value} onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); e.currentTarget.form!.requestSubmit() } }}
          className="field-sizing-content max-h-40 min-h-11 min-w-0 grow resize-none bg-transparent px-3 pt-[calc(0.5rem+0.34em)] pb-1.5 leading-normal outline-none placeholder:text-ink-soft"
        />
        <MicButton allowed={canSpeak} onText={(said) => onChange(`${value} ${said}`.trim().slice(0, 500))} onStatus={(status) => setVoice((v) => ({ ...v, status }))} onProblem={(problem) => setVoice({ status: '', problem })} />
        {busy && onStop
          ? <button type="button" key="stop" aria-label={t('stopAnswer')} title={t('stopAnswer')} onClick={onStop} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-ink text-surface transition-colors hover:bg-ink-lift"><Square aria-hidden size={16} fill="currentColor" /></button>
          : <button key="send" aria-label={t('send')} disabled={busy} className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-ink text-surface transition-colors hover:bg-ink-lift disabled:cursor-wait disabled:opacity-60"><ArrowUp aria-hidden size={22} /></button>}
      </form>
      <p role="status" className="sr-only">{voice.status}</p>
    </div>
  )
}
