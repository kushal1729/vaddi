'use client'
import { Copy, ExternalLink, KeyRound } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useI18n, type Key } from '@/i18n'
import { backend } from '@/lib/backend'
import { sure } from '@/lib/changes'
import { inApp, serverUrl } from '@/lib/native'
import { companyOf, providers, type ProviderId } from '@/lib/providers'
import { aiVersion } from '@/lib/terms'
import { AiConsent, callAi, NoAccess, Pro, useAccess, type Access } from './ai-access'
import { useBook } from './book-provider'
import { Choices } from './parts'
import { useSubmit, text } from './use-submit'

/** Who may be sent questions, and the switch that stops it. */
function Allowed({ access, reload }: { access: Access; reload: () => Promise<void> }) {
  const { t } = useI18n()
  const { notify } = useBook()
  const { busy, error, onSubmit } = useSubmit(async () => {
    await sure(backend().from('consents').insert({ topic: 'ai', version: aiVersion(access.companies[0]!), given: false }))
    await reload()
    notify(t('aiTurnedOff'))
  })
  if (!access.agreed) return <AiConsent access={access} reload={reload} />
  return (
    <div className="flex flex-wrap items-center justify-between gap-4 rounded-control bg-paper p-4 ring-1 ring-line">
      <div><h3 className="font-semibold">{t('aiAllowed')}</h3><p className="hint mt-1">{t('aiAllowedLine', { company: access.companies.map(companyOf).join(', ') })}</p></div>
      <form onSubmit={onSubmit}><button className="button quiet" disabled={busy}>{t('aiTurnOff')}</button></form>
      {error && <p role="alert" className="error basis-full">{error}</p>}
    </div>
  )
}

export function AssistantSettings() {
  const { t } = useI18n()
  const { notify } = useBook()
  const { access, failed, reload } = useAccess()
  const [provider, setProvider] = useState<ProviderId>('groq')
  const [changing, setChanging] = useState(false)
  const save = useSubmit(async (form) => {
    await callAi('/api/ai-key', { method: 'PUT', body: JSON.stringify({ provider, key: text(form, 'key') }) })
    await reload()
    setChanging(false)
    notify(t('saved'))
  })
  const remove = useSubmit(async () => {
    const { error } = await backend().from('ai_keys').delete().not('provider', 'is', null)
    if (error) throw new Error(error.message)
    await reload()
    notify(t('keyRemoved'))
  })
  if (!access) return <p role="status" className="text-ink-soft">{t(failed ? 'loadFailed' : 'opening')}</p>
  const allowed = access.companies.length > 0 && <Allowed access={access} reload={reload} />
  if (inApp) return allowed || <NoAccess access={access} reload={reload} />
  return (
    <>
      {allowed}
      <Pro access={access} reload={reload} />
      <div className="grid gap-4 border-t border-line pt-5">
        <div>
          <h3 className="font-semibold">{t('ownKey')}</h3>
          <p className="hint mt-1">{t('ownKeyHint')}</p>
        </div>
        {access.key && !changing ? (
          <>
            <p className="flex items-center gap-3 rounded-control bg-paper px-4 py-3 font-medium ring-1 ring-line"><KeyRound aria-hidden size={18} className="shrink-0" /><span className="optical">{t('keyInUse', { name: providers[access.key.provider].name, last4: access.key.last4 })}</span></p>
            <div className="flex flex-wrap gap-3">
              <button className="button quiet" onClick={() => { setProvider(access.key!.provider); setChanging(true) }}>{t('replaceKey')}</button>
              <form onSubmit={remove.onSubmit}><button className="button quiet text-owe!" disabled={remove.busy}>{t('removeKey')}</button></form>
            </div>
            {remove.error && <p role="alert" className="error">{remove.error}</p>}
          </>
        ) : (
          <form onSubmit={save.onSubmit} className="grid gap-5">
            <Choices name="provider" legend="aiService" options={Object.keys(providers) as ProviderId[]} value={provider} onChange={setProvider} show={(id) => <span className="optical">{providers[id].name}</span>} />
            <label className="field">{t('apiKey')}
              <input name="key" type="password" required minLength={8} maxLength={400} autoComplete="off" spellCheck={false} aria-describedby="key-hint" />
              <span id="key-hint" className="hint">{t('keyKept')} <a className="link" href={providers[provider].keysAt} target="_blank" rel="noreferrer">{t('getKey', { name: providers[provider].name })}<ExternalLink aria-hidden size={14} className="ml-1 inline" /></a></span>
            </label>
            {provider === 'gemini' && <p className="rounded-control bg-late-tint px-4 py-3 text-sm leading-relaxed text-late">{t('geminiPaid')}</p>}
            {save.error && <p role="alert" className="error">{save.error}</p>}
            <div className="flex flex-wrap gap-3">
              <button className="button" disabled={save.busy}>{t('saveKey')}</button>
              {changing && <button type="button" className="button quiet" onClick={() => setChanging(false)}>{t('keepIt')}</button>}
            </div>
          </form>
        )}
      </div>
    </>
  )
}

type Connection = { id: string; app: string; expires_at: string; last_used_at: string | null }
const guides: { app: string; steps: Key; open?: string }[] = [
  { app: 'Claude', steps: 'connectClaude', open: 'https://claude.ai/settings/connectors' },
  { app: 'ChatGPT', steps: 'connectChatgpt', open: 'https://chatgpt.com/plugins' },
  { app: 'Gemini', steps: 'connectGemini' },
]

export function ConnectionSettings() {
  const { t, day } = useI18n()
  const { notify } = useBook()
  const [connections, setConnections] = useState<Connection[]>()
  const reload = useCallback(
    () => backend().from('connections').select('id, app, expires_at, last_used_at').eq('redeemed', true).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false })
      .then(({ data, error }) => { if (error) console.error(error); else setConnections(data) }),
    [],
  )
  useEffect(() => { void reload() }, [reload])
  const disconnect = useSubmit(async (form) => {
    const { error } = await backend().from('connections').delete().eq('id', text(form, 'id'))
    if (error) throw new Error(error.message)
    await reload()
    notify(t('disconnected', { app: text(form, 'app') }))
  })
  const link = inApp ? serverUrl('/mcp') : `${location.origin}/mcp`
  return (
    <>
      <div className="grid gap-3">
        <div>
          <p className="font-medium">{t('connectLink')}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-3">
            <span className="min-w-0 break-all">{link}</span>
            <button type="button" className="button quiet" onClick={() => void navigator.clipboard.writeText(link).then(() => notify(t('copied')))}><Copy aria-hidden size={18} />{t('copy')}</button>
          </div>
        </div>
        {link.startsWith('http:') && <p className="rounded-control bg-late-tint px-4 py-3 text-sm leading-relaxed text-late">{t('connectOnlineOnly')}</p>}
      </div>
      <dl className="grid gap-4">
        {guides.map(({ app, steps, open }) => (
          <div key={app}>
            <dt className="font-semibold">{open ? <a className="link" href={open} target="_blank" rel="noreferrer">{app}</a> : app}</dt>
            <dd className="hint mt-0.5 leading-relaxed">{t(steps)}</dd>
          </div>
        ))}
      </dl>
      <div className="grid gap-2 border-t border-line pt-5">
        <h3 className="font-semibold">{t('connectedApps')}</h3>
        {connections?.length === 0 && <p className="hint">{t('noConnections')}</p>}
        <ul className="divide-y divide-line">
          {connections?.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <span><strong className="block font-semibold">{c.app}</strong><span className="hint">{t('connectionLine', { date: day(c.expires_at.slice(0, 10)), used: c.last_used_at ? t('lastUsed', { date: day(c.last_used_at.slice(0, 10)) }) : t('neverUsed') })}</span></span>
              <form onSubmit={disconnect.onSubmit}>
                <input type="hidden" name="id" value={c.id} /><input type="hidden" name="app" value={c.app} />
                <button className="button quiet text-owe!" disabled={disconnect.busy}>{t('disconnect')}</button>
              </form>
            </li>
          ))}
        </ul>
        {disconnect.error && <p role="alert" className="error">{disconnect.error}</p>}
      </div>
    </>
  )
}
