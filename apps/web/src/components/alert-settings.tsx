'use client'
import { BellRing, MonitorSmartphone } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Say, useI18n, type Lang } from '@/i18n'
import { dayOf } from '@/lib/alerts'
import { backend } from '@/lib/backend'
import { sure } from '@/lib/changes'
import { useBook } from './book-provider'
import { useSubmit } from './use-submit'

const canAlert = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
/** How the push service reaches this browser, while alerts are on in it. */
const subscription = async () => (await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()) ?? null

const SAVED = 'vaddi.alerts' // what the server was told about this browser
const markOf = (endpoint: string, lang: Lang) => JSON.stringify([endpoint, lang])
async function save(here: PushSubscription, language: Lang) {
  const { endpoint, keys } = here.toJSON()
  await sure(backend().rpc('save_push', { endpoint: endpoint!, p256dh: keys!.p256dh!, auth: keys!.auth!, language }))
  localStorage.setItem(SAVED, markOf(endpoint!, language))
}
/** Each time the book opens: alerts follow the app's language, and a new address given to this browser. */
export async function keepAlertsCurrent(lang: Lang) {
  const saved = localStorage.getItem(SAVED)
  const here = saved && canAlert() ? await subscription() : null
  if (!here || saved === markOf(here.endpoint, lang)) return
  const { data } = await backend().from('push_subscriptions').select('id').eq('endpoint', JSON.parse(saved!)[0]).maybeSingle()
  if (data) await save(here, lang) // not if it was turned off from another device, or is somebody else's
}
/** On sign-out: whoever uses this browser next must not get this lender's alerts. The server drops the address the next time it tries it. */
export async function stopAlertsHere() {
  localStorage.removeItem(SAVED)
  if (canAlert()) await subscription().then((here) => here?.unsubscribe()).catch(console.error) // whatever happens here, the rest of signing out must go on
}

/** When the lender signs out their other devices: a lost phone must not go on showing amounts. */
export async function stopAlertsElsewhere() {
  const here = canAlert() ? await subscription() : null
  const others = backend().from('push_subscriptions').delete()
  await sure(here ? others.neq('endpoint', here.endpoint) : others.not('id', 'is', null))
}

/** Where alerts are on: in this browser, and in the lender's others. */
async function whereOn() {
  const [here, browsers] = await Promise.all([subscription(), sure(backend().from('push_subscriptions').select('id, endpoint, created_at').order('created_at'))])
  return { here: here?.endpoint, browsers: browsers ?? [] }
}

const services: [host: RegExp, browser: string][] = [[/mozilla\.com$/, 'Firefox'], [/apple\.com$/, 'Safari'], [/windows\.com$/, 'Edge'], [/./, 'Chrome']]
const browserOf = (endpoint: string) => services.find(([host]) => host.test(new URL(endpoint).hostname))![1]

/** Turns alerts on or off for this browser, and shows where else they are on. */
export function AlertSettings() {
  const { t, lang, day } = useI18n()
  const { notify } = useBook()
  const key = process.env.PUSH_PUBLIC_KEY
  const usable = Boolean(key) && canAlert()
  const [on, setOn] = useState<Awaited<ReturnType<typeof whereOn>>>()
  const [unreachable, setUnreachable] = useState(false)
  useEffect(() => { if (usable) whereOn().then(setOn, () => setUnreachable(true)) }, [usable])
  const turnOn = useSubmit(async () => {
    if (await Notification.requestPermission() !== 'granted') throw new Say('alertsBlocked')
    try {
      const { pushManager } = await navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready)
      await (await pushManager.getSubscription())?.unsubscribe() // an old one may belong to another key, or be dead
      await save(await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), lang)
    } catch (e) {
      if (e instanceof Say) throw e
      console.error(e)
      throw new Say('alertsFailed')
    }
    setOn(await whereOn())
    notify(t('alertsTurnedOn'))
  })
  const turnOff = useSubmit(async (form) => {
    const browser = on!.browsers.find(({ id }) => id === form.get('id'))!
    await sure(backend().from('push_subscriptions').delete().eq('id', browser.id))
    if (browser.endpoint === on!.here) await stopAlertsHere()
    setOn(await whereOn())
    notify(t('alertsTurnedOff'))
  })
  const error = unreachable ? t('offline') : (turnOn.error ?? turnOff.error)
  if (!usable) return <p className="rounded-control bg-paper p-4 font-medium">{t(key ? 'alertsNoSupport' : 'alertsNotSetUp')}</p>
  return (
    <>
      <p>{t('alertsAbout')}</p>
      {on && !on.browsers.some(({ endpoint }) => endpoint === on.here) && (
        <form onSubmit={turnOn.onSubmit}><button className="button" disabled={turnOn.busy}><BellRing aria-hidden size={18} />{t('alertsTurnOn')}</button></form>
      )}
      {error && <p role="alert" className="error">{error}</p>}
      {on && on.browsers.length > 0 && (
        <section aria-labelledby="alerts-where">
          <h3 id="alerts-where" className="font-semibold">{t('alertsWhere')}</h3>
          <ul className="mt-1 divide-y divide-line">
            {on.browsers.map(({ id, endpoint, created_at }) => (
              <li key={id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 last:pb-0">
                <MonitorSmartphone aria-hidden size={20} className="shrink-0 text-ink-soft" />
                <div className="min-w-0 grow basis-32">
                  <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-medium">{browserOf(endpoint)}{endpoint === on.here && <span className="chip done">{t('alertsThisOne')}</span>}</p>
                  <p className="mt-1 text-sm text-ink-soft">{t('alertsSince', { date: day(dayOf(created_at)) })}</p>
                </div>
                <form onSubmit={turnOff.onSubmit}><input type="hidden" name="id" value={id} /><button className="button quiet" disabled={turnOff.busy}>{t('alertsTurnOff')}</button></form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
