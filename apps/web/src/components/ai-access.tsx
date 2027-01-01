'use client'
import { BadgeCheck } from 'lucide-react'
import Link from 'next/link'
import { useCallback, useEffect, useState } from 'react'
import { Say, useI18n, type Key } from '@/i18n'
import { all } from '@/i18n/all'
import { backend } from '@/lib/backend'
import { sure } from '@/lib/changes'
import { inApp, serverUrl } from '@/lib/native'
import { companyOf, isProvider, providers, type Provider, type ProviderId } from '@/lib/providers'
import { aiVersion, mayAsk } from '@/lib/terms'
import { useSubmit } from './use-submit'

export type Access = {
  askedOn?: string
  refused: boolean
  pro: boolean
  key?: { provider: ProviderId; last4: string }
  companies: ProviderId[] // who would see a question, and who a recording if that is somebody else
  voice: boolean
  agreed: boolean // to all of them
}

/** Which AI may answer this person: ours, for Pro, or their own. The server decides again on every question. */
export function useAccess() {
  const [access, setAccess] = useState<Access>()
  const [failed, setFailed] = useState(false)
  const reload = useCallback(() => Promise.all([
    backend().from('pro_requests').select('requested_at, approved_at, refused_at').maybeSingle(),
    backend().from('ai_keys').select('provider, last4').maybeSingle(),
    backend().from('consents').select('version, given').eq('topic', 'ai').order('id', { ascending: false }).limit(20),
  ]).then(([asked, own, said]) => {
    const error = asked.error ?? own.error ?? said.error
    setFailed(Boolean(error))
    if (asked.error || own.error || said.error) return console.error(error)
    const pro = Boolean(asked.data?.approved_at)
    const key = own.data && isProvider(own.data.provider) ? { provider: own.data.provider, last4: own.data.last4 } : undefined
    const service: Provider | undefined = key && providers[key.provider]
    const hears: ProviderId | undefined = service?.voice ? key!.provider : pro ? 'groq' : undefined
    const companies = [...new Set([key?.provider ?? hears, hears].flatMap((id) => id ?? []))]
    setAccess({ askedOn: asked.data?.requested_at.slice(0, 10), refused: Boolean(asked.data?.refused_at), pro, key, companies, voice: Boolean(hears), agreed: companies.length > 0 && companies.every((id) => mayAsk(said.data, id)) })
  }), [])
  useEffect(() => { void reload() }, [reload])
  return { access, failed, reload }
}

/** Calls the app's own server as the signed-in user. */
export async function callServer(path: string, init: RequestInit) {
  const { data } = await backend().auth.getSession()
  return fetch(serverUrl(path), { ...init, headers: { ...init.headers, authorization: `Bearer ${data?.session?.access_token}` } }).catch(() => { throw new Say('offline') })
}
export async function callAi(path: string, init: RequestInit) {
  const answer = await callServer(path, init)
  const body = await answer.json().catch(() => ({}))
  if (answer.ok) return body
  throw new Say(typeof body.code === 'string' && body.code.startsWith('ai') && Object.hasOwn(all.en, body.code) ? (body.code as Key) : 'aiFailed')
}

/** What goes to an AI company, asked once for each one before anything does. The server refuses questions until then. */
export function AiConsent({ access: { companies }, reload, notNow }: { access: Access; reload: () => Promise<void>; notNow?: () => void }) {
  const { t } = useI18n()
  const { busy, error, onSubmit } = useSubmit(async () => {
    await sure(backend().from('consents').insert(companies.map((id) => ({ topic: 'ai', version: aiVersion(id), given: true }))))
    await reload()
  })
  const [answers, hears] = companies.map(companyOf)
  const facts: [Key, string[]][] = [
    ['consentWho', [t('consentWhoLine', { company: answers! }), ...(hears ? [t('consentVoiceLine', { company: hears })] : [])]],
    ['consentSent', [t('consentSentLine'), t('consentAsSaid')]],
    ['consentNever', [t('consentNeverLine')]],
    ['consentKnow', [t('consentKnowLine')]],
  ]
  return (
    <form onSubmit={onSubmit} className="grid gap-5">
      <h2 className="text-xl font-semibold">{t('consentTitle')}</h2>
      <dl className="grid max-w-prose gap-4 leading-relaxed">
        {facts.map(([name, lines]) => <div key={name}><dt className="font-semibold">{t(name)}</dt>{lines.map((line) => <dd key={line} className="text-ink-soft">{line}</dd>)}</div>)}
      </dl>
      <Link className="link justify-self-start" href="/privacy" target="_blank">{t('readPrivacy')}</Link>
      {error && <p role="alert" className="error">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button className="button" disabled={busy}>{t('allow')}</button>
        {notNow && <button type="button" className="button quiet" onClick={notNow}>{t('notNow')}</button>}
      </div>
    </form>
  )
}

/** Shown to someone no AI may answer yet. The stores do not allow the app to offer a plan or a key that comes from elsewhere. */
export function NoAccess({ access, reload }: { access: Access; reload: () => Promise<void> }) {
  const { t } = useI18n()
  if (inApp) return <p className="font-medium">{t('assistantOffHere')}</p>
  return (
    <>
      <p className="font-medium">{t('askLocked')}</p>
      <Pro access={access} reload={reload} />
      <div className="grid justify-items-start gap-3 border-t border-line pt-5">
        <div><h3 className="font-semibold">{t('ownKey')}</h3><p className="hint mt-1">{t('ownKeyHint')}</p></div>
        <Link href="/settings?part=assistant" className="button quiet">{t('settings')}</Link>
      </div>
    </>
  )
}

export function Pro({ access, reload }: { access: Access; reload: () => Promise<void> }) {
  const { t, day } = useI18n()
  const { busy, error, onSubmit } = useSubmit(async () => {
    await sure(backend().rpc('request_pro'))
    await reload()
  })
  return (
    <div className="grid justify-items-start gap-3">
      <div>
        <h3 className="flex items-center gap-2 font-semibold">{t('pro')}{access.pro && <span className="chip done"><BadgeCheck aria-hidden size={14} />{t('proOn')}</span>}</h3>
        <p className="hint mt-1">{t('proHint')}</p>
      </div>
      {!access.pro && access.refused && <p role="status" className="font-medium">{t('proRefused')}</p>}
      {!access.pro && (access.askedOn && !access.refused
        ? <p role="status" className="chip late">{t('proRequested', { date: day(access.askedOn) })}</p>
        : <form onSubmit={onSubmit}><button className="button gold" disabled={busy}>{t(access.refused ? 'requestProAgain' : 'requestPro')}</button></form>)}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  )
}
