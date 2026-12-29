'use client'
import { Check, X } from 'lucide-react'
import { useSearchParams } from 'next/navigation'
import { useSubmit } from '@/components/use-submit'
import { useI18n } from '@/i18n'
import { backend } from '@/lib/backend'
import { readRequest } from '@/lib/connect'

/** Where Claude or ChatGPT sends a person to say yes or no. */
export default function Connect() {
  const { t } = useI18n()
  const asked = readRequest(new URLSearchParams(useSearchParams()))
  const goBack = (answer: Record<string, string>) => {
    const url = new URL(asked!.redirect)
    for (const [name, value] of Object.entries({ ...answer, ...(asked!.state === null ? {} : { state: asked!.state }), iss: location.origin })) url.searchParams.set(name, value)
    location.assign(url)
  }
  const { busy, error, onSubmit } = useSubmit(async () => {
    const { data: code, error } = await backend().rpc('allow_connection', { app: asked!.app, client_id: asked!.clientId, redirect_uri: asked!.redirect, challenge: asked!.challenge })
    if (error || !code) throw new Error(error?.message)
    goBack({ code })
  })
  if (!asked) return <p role="alert" className="error max-w-xl">{t('badConnectLink')}</p>
  return (
    <section aria-labelledby="allow" className="panel mx-auto grid w-full max-w-xl gap-6">
      <h1 id="allow" className="text-2xl leading-tight font-semibold">{t('allowTitle', { app: asked.app })}</h1>
      {asked.local && <p className="rounded-control bg-late-tint px-4 py-3 leading-relaxed text-late">{t('allowLocal')}</p>}
      <dl className="grid gap-4">
        <div className="flex gap-3"><Check aria-hidden className="mt-0.5 shrink-0 text-lent" /><div><dt className="font-semibold">{t('allowCan')}</dt><dd className="leading-relaxed text-ink-soft">{t('allowCanList')}</dd></div></div>
        <div className="flex gap-3"><X aria-hidden className="mt-0.5 shrink-0 text-owe" /><div><dt className="font-semibold">{t('allowCannot')}</dt><dd className="leading-relaxed text-ink-soft">{t('allowCannotList')}</dd></div></div>
      </dl>
      <p className="hint">{t('allowUntil')}</p>
      {error && <p role="alert" className="error">{error}</p>}
      <form onSubmit={onSubmit} className="flex flex-wrap gap-3">
        <button className="button large" disabled={busy}>{t('allow')}</button>
        <button type="button" className="button large quiet" onClick={() => goBack({ error: 'access_denied' })}>{t('dontAllow')}</button>
      </form>
    </section>
  )
}
