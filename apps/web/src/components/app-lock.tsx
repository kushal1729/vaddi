'use client'
import { Fingerprint } from 'lucide-react'
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Say, useI18n, type Key, type Lang } from '@/i18n'
import { forgetLock, isPin, keepLock, lockOf, newLock, waitLeft, waits, type Lock } from '@/lib/app-lock'
import { rememberedOwner } from '@/lib/backend'
import { useBook, useBookState } from './book-provider'
import { Brand, Engraving } from './brand'
import { Choices } from './parts'
import { forgetReminders, PhoneAtWork } from './phone'
import { ServiceWorker } from './service-worker'
import { Sheet } from './sheet'
import { LeaveWaiting, usePageLanguage } from './shell'
import { useSignOut } from './sync-notice'
import { useSubmit } from './use-submit'

/** Whether this page may show the book: its PIN was given here, or its owner signed in here with the password. */
let opened = typeof window !== 'undefined' && !rememberedOwner()
// On every way out, from any tab. When a session only ends, the PIN stays for when its owner is back.
if (typeof window !== 'undefined') new BroadcastChannel('vaddi').onmessage = ({ data }) => { if (data === 'signed-out') { forgetLock(); forgetReminders() } }

/** Stands between the book and whoever holds this device. While it is locked, the book is not in the page at all. */
export function AppLock({ children }: { children: ReactNode }) {
  const { owner } = useBookState()
  const [locked, setLocked] = useState(() => !opened && lockOf(owner.id) !== null)
  useEffect(() => {
    opened = !locked
    if (locked) return
    let left = 0, wait = 0, busy = 0, timer: ReturnType<typeof setTimeout>
    const lock = () => flushSync(() => setLocked(true)) // before the page is drawn again
    // On a phone, taking a photo or printing leaves the app too. What is half done must still be there afterwards.
    const onClick = ({ target }: Event) => { if (target instanceof HTMLInputElement && target.type === 'file') busy = Date.now() }
    const onPrint = () => { busy = Date.now() }
    const onChange = () => {
      const kept = lockOf(owner.id), now = Date.now()
      if (!kept) return
      if (document.hidden) {
        left = now
        wait = Math.max(Number(kept.after), now - busy < 5000 ? 2 : 0) * 60_000
        if (wait) timer = setTimeout(lock, wait)
        else lock()
      } else {
        clearTimeout(timer)
        if (left && now - left >= wait) lock()
      }
    }
    document.addEventListener('click', onClick, true)
    window.addEventListener('beforeprint', onPrint)
    document.addEventListener('visibilitychange', onChange)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('beforeprint', onPrint)
      document.removeEventListener('visibilitychange', onChange)
    }
  }, [locked, owner.id])
  return <>{locked ? <LockScreen onOpen={() => setLocked(false)} /> : children}{process.env.APP_BUILD === '1' ? <PhoneAtWork /> : <ServiceWorker />}</>
}

/** A closed book: the mark on the vault's navy, and one card. */
export function Cover({ children }: { children: ReactNode }) {
  return (
    <main data-cover className="relative grid min-h-dvh content-center justify-items-center gap-8 overflow-hidden bg-vault px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-8">
      <Engraving className="absolute -top-24 -right-52 w-[28rem] text-gold/45 lg:top-auto lg:-right-80 lg:-bottom-72 lg:w-[54rem]" />
      <Brand className="relative text-white" />
      <div className="panel relative grid w-full max-w-sm gap-5">{children}</div>
    </main>
  )
}

/** Why that PIN did not open it. */
function whyNot(owner: string, lang: Lang) {
  const lock = lockOf(owner), left = lock ? waitLeft(lock) : 0
  if (!left) return new Say('pinWrong')
  const [unit, size] = left > 60_000 ? (['minute', 60_000] as const) : (['second', 1000] as const)
  return new Say('pinWait', { time: new Intl.NumberFormat(`${lang}-IN-u-nu-latn`, { style: 'unit', unit, unitDisplay: 'long' }).format(Math.ceil(left / size)) })
}

function LockScreen({ onOpen }: { onOpen: () => void }) {
  const { t, lang } = useI18n()
  usePageLanguage()
  const { owner } = useBookState()
  const out = useSignOut()
  const field = useRef<HTMLInputElement>(null)
  const [forgot, setForgot] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    if (!lockOf(owner.id) || await isPin(owner.id, String(form.get('pin')))) return onOpen()
    field.current!.value = ''
    field.current!.focus()
    throw whyNot(owner.id, lang)
  })
  return (
    <Cover>
      <form onSubmit={onSubmit} className="grid gap-5">
        <h1 className="text-2xl leading-tight font-semibold"><label htmlFor="pin">{t('pinAsk')}</label></h1>
        <div className="field money"><input ref={field} id="pin" name="pin" {...digits} autoFocus aria-describedby={error && 'pin-error'} className="text-center tracking-[0.4em]" /></div>
        {error && <p role="alert" id="pin-error" className="error">{error}</p>}
        <button className="button large" disabled={busy}>{t('startBook')}</button>
      </form>
      {process.env.APP_BUILD === '1' && lockOf(owner.id)?.finger && <ByFinger onOpen={onOpen} />}
      <button type="button" aria-expanded={forgot} className="link min-h-11 justify-self-center text-sm text-ink-soft" onClick={() => setForgot(!forgot)}>{t('pinForgot')}</button>
      {forgot && (
        <div className="grid gap-4 border-t border-line pt-5">
          <p className="leading-relaxed">{t('pinForgotText')}</p>
          <button type="button" className="button quiet" disabled={out.busy} onClick={out.ask}>{t('signOut')}</button>
          <LeaveWaiting out={out} />
          {out.error && <p role="alert" className="error">{out.error}</p>}
        </div>
      )}
    </Cover>
  )
}

/** The phone asks for a fingerprint or face by itself, once. The button asks again, and the PIN always works. */
function ByFinger({ onOpen }: { onOpen: () => void }) {
  const { t } = useI18n()
  const open = async () => { if (await askFinger(t('pinByFinger'), t('pinAsk'))) onOpen() }
  const ask = useEffectEvent(open)
  useEffect(() => {
    const whenSeen = () => {
      if (document.hidden) return // locked while the app was left: ask when its owner is back
      document.removeEventListener('visibilitychange', whenSeen)
      void ask()
    }
    document.addEventListener('visibilitychange', whenSeen)
    whenSeen()
    return () => document.removeEventListener('visibilitychange', whenSeen)
  }, [])
  return <button type="button" className="button quiet" onClick={open}><Fingerprint aria-hidden size={18} />{t('pinByFinger')}</button>
}
const askFinger = async (why: string, cancel: string) => process.env.APP_BUILD === '1' && (await import('@/lib/phone')).isOwner(why, cancel)

const digits = { type: 'password', inputMode: 'numeric', autoComplete: 'off', required: true, minLength: 4, maxLength: 8, pattern: '[0-9]*' } as const

/** In Settings: the PIN for this device. */
export function AppLockSettings() {
  const { t } = useI18n()
  const { owner } = useBook()
  const [lock, setLock] = useState(() => lockOf(owner.id))
  const [open, setOpen] = useState<PinTask>()
  const read = () => setLock(lockOf(owner.id))
  const choose = (choice: Partial<Lock>) => { keepLock({ ...lockOf(owner.id)!, ...choice }); read() }
  const finger = useSubmit(async (form) => {
    if (form.has('finger') && !await askFinger(t('pinByFinger'), t('close'))) throw new Say('pinNoFinger')
    choose({ finger: form.has('finger') })
  })
  return (
    <section aria-labelledby="app-lock" className="panel grid gap-5">
      <div><h2 id="app-lock" className="panel-title">{t('appLock')}</h2><p className="hint mt-1">{t('appLockHint')}</p></div>
      {lock && <Choices name="pin-after" legend="pinWhen" options={waits} value={lock.after} onChange={(after) => choose({ after })} show={(minutes) => <span className="optical">{minutes === '0' ? t('pinWhenAlways') : t('pinWhenAfter', { minutes })}</span>} />}
      {lock && process.env.APP_BUILD === '1' && (
        <form>
          <label className="flex min-h-11 cursor-pointer items-center gap-3 font-medium"><input name="finger" type="checkbox" checked={Boolean(lock.finger)} disabled={finger.busy} onChange={(e) => void finger.run(new FormData(e.target.form!))} className="size-5 accent-ink" /><span className="optical">{t('pinByFinger')}</span></label>
          {finger.error && <p role="alert" className="error">{finger.error}</p>}
        </form>
      )}
      <div className="flex flex-wrap gap-3">
        {(lock ? ['pinChange', 'pinOff'] as const : ['pinSet'] as const).map((task) => <button key={task} className="button quiet" onClick={() => setOpen(task)}>{t(task)}</button>)}
      </div>
      {open && <PinSheet task={open} onClose={() => { setOpen(undefined); read() }} />}
    </section>
  )
}

type PinTask = 'pinSet' | 'pinChange' | 'pinOff'
function PinSheet({ task, onClose }: { task: PinTask; onClose: () => void }) {
  const { t, lang } = useI18n()
  const { owner, notify } = useBook()
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const [current, next, again] = ['current', 'new', 'again'].map((name) => String(form.get(name)))
    if (next !== again) throw new Say('pinDiffer')
    if (task !== 'pinSet' && !await isPin(owner.id, current!)) throw whyNot(owner.id, lang)
    if (task === 'pinOff') forgetLock()
    else keepLock(await newLock(owner.id, next!, lockOf(owner.id)))
    onClose()
    notify(t(task === 'pinOff' ? 'pinIsOff' : 'pinIsSet'))
  })
  const field = (name: string, label: Key, hint?: Key) => (
    <label className="field">{t(label)}<input name={name} {...digits} aria-describedby={hint && 'pin-hint'} />{hint && <span id="pin-hint" className="hint">{t(hint)}</span>}</label>
  )
  return (
    <Sheet title={t(task)} onClose={onClose}>
      <form onSubmit={onSubmit} className="grid gap-5">
        {task !== 'pinSet' && field('current', 'pinCurrent')}
        {task !== 'pinOff' && <>{field('new', 'pinNew', 'pinNewHint')}{field('again', 'pinAgain')}</>}
        {error && <p role="alert" className="error">{error}</p>}
        <button className="button large" disabled={busy}>{t(task)}</button>
      </form>
    </Sheet>
  )
}
