'use client'
import { useState } from 'react'
import { useI18n, type Key } from '@/i18n'
import { documents, fill } from '@/i18n/documents'
import { backend } from '@/lib/backend'
import { sure } from '@/lib/changes'
import { useBook } from './book-provider'
import { Choices } from './parts'
import { PublicLinks } from './shell'
import { Opener, TextBlocks } from './text-blocks'
import { text, useSubmit } from './use-submit'

const kinds = ['problem', 'idea', 'privacy'] as const
type Kind = (typeof kinds)[number]
const kindWords: Record<Kind, Key> = { problem: 'helpProblem', idea: 'helpIdea', privacy: 'helpPrivacy' }

/** Questions, problems and privacy requests, sent to whoever runs the app. */
export function Help() {
  const { t, lang } = useI18n()
  const { notify } = useBook()
  const [kind, setKind] = useState<Kind>('problem')
  const [sent, setSent] = useState(0) // a new form after each message
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    await sure(backend().from('feedback').insert({ kind, message: text(form, 'message') }))
    setSent(sent + 1)
    notify(t('helpSent'))
  })
  return (
    <div className="grid gap-8">
      <section className="grid gap-1">
        <h3 className="mb-1 text-lg font-semibold">{t('helpQuestions')}</h3>
        {documents[lang].support.parts.filter(([id]) => id !== 'reach').map(([id, question, answer]) => (
          <details key={id} className="group border-b border-line py-1 last:border-0">
            <Opener>{fill(lang, question, {})}</Opener>
            <div className="grid max-w-prose gap-3 pt-1 pb-4 leading-relaxed text-ink-soft"><TextBlocks text={fill(lang, answer, {})} /></div>
          </details>
        ))}
      </section>
      <form key={sent} onSubmit={onSubmit} className="grid gap-4">
        <h3 className="text-lg font-semibold">{t('helpWrite')}</h3>
        <Choices name="kind" legend="helpAbout" options={kinds} value={kind} onChange={setKind} show={(option) => t(kindWords[option])} />
        {kind === 'privacy' && <p className="hint">{t('helpPrivacyHint')}</p>}
        <label className="field">{t('helpMessage')}
          <textarea name="message" required maxLength={4000} rows={5} aria-describedby="help-hint" />
          <span id="help-hint" className="hint">{t('helpMessageHint')}</span>
        </label>
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button justify-self-start" disabled={busy}>{t('helpSend')}</button>
      </form>
      <div>
        <PublicLinks />
        <p className="hint">{t('appVersion', { version: process.env.APP_VERSION ?? '' })}</p>
      </div>
    </div>
  )
}
