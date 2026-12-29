'use client'
import { BadgeCheck } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Say, useI18n, type Key } from '@/i18n'
import { all } from '@/i18n/all'
import { backend } from '@/lib/backend'
import { isProvider, providers, type Provider, type ProviderId } from '@/lib/providers'
import { useSubmit } from './use-submit'

export type Access = { askedOn?: string; pro: boolean; key?: { provider: ProviderId; last4: string }; voice: boolean }

/** Which AI may answer this person: ours, for Pro, or their own. The server decides again on every question. */
export function useAccess() {
  const [access, setAccess] = useState<Access>()
  const reload = useCallback(() => Promise.all([
    backend().from('pro_requests').select('requested_at, approved_at').maybeSingle(),
    backend().from('ai_keys').select('provider, last4').maybeSingle(),
  ]).then(([asked, own]) => {
    if (asked.error || own.error) return console.error(asked.error ?? own.error)
    const pro = Boolean(asked.data?.approved_at)
    const key = own.data && isProvider(own.data.provider) ? { provider: own.data.provider, last4: own.data.last4 } : undefined
    const service: Provider | undefined = key && providers[key.provider]
    setAccess({ askedOn: asked.data?.requested_at.slice(0, 10), pro, key, voice: pro || Boolean(service?.voice) })
  }), [])
  useEffect(() => { void reload() }, [reload])
  return { access, reload }
}

/** Calls the app's own server as the signed-in user. */
export async function callServer(path: string, init: RequestInit) {
  const { data } = await backend().auth.getSession()
  return fetch(path, { ...init, headers: { ...init.headers, authorization: `Bearer ${data?.session?.access_token}` } }).catch(() => { throw new Say('offline') })
}
export async function callAi(path: string, init: RequestInit) {
  const answer = await callServer(path, init)
  const body = await answer.json().catch(() => ({}))
  if (answer.ok) return body
  throw new Say(typeof body.code === 'string' && body.code.startsWith('ai') && Object.hasOwn(all.en, body.code) ? (body.code as Key) : 'aiFailed')
}

export function Pro({ access, reload }: { access: Access; reload: () => Promise<void> }) {
  const { t, day } = useI18n()
  const { busy, error, onSubmit } = useSubmit(async () => {
    const { data } = await backend().auth.getSession()
    const { error } = await backend().from('pro_requests').insert({ owner_id: data!.session!.user.id })
    await reload()
    if (error) throw new Error(error.message)
  })
  return (
    <div className="grid justify-items-start gap-3">
      <div>
        <h3 className="flex items-center gap-2 font-semibold">{t('pro')}{access.pro && <span className="chip done"><BadgeCheck aria-hidden size={14} />{t('proOn')}</span>}</h3>
        <p className="hint mt-1">{t('proHint')}</p>
      </div>
      {!access.pro && (access.askedOn
        ? <p role="status" className="chip late">{t('proRequested', { date: day(access.askedOn) })}</p>
        : <form onSubmit={onSubmit}><button className="button gold" disabled={busy}>{t('requestPro')}</button></form>)}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  )
}
