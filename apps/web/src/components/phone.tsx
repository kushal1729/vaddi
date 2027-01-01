'use client'
import { BellRing, Camera, CircleCheck, Images } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { Say, useI18n } from '@/i18n'
import { rememberedOwner } from '@/lib/backend'
import { remindersOf } from '@/lib/reminders'
import { useBook, useBookState } from './book-provider'
import { Sheet } from './sheet'
import { useSubmit } from './use-submit'

/** Only the phone app shows what is in this file, so only there is the rest of its code loaded. */
const phone = () => import('@/lib/phone')

const ON = 'vaddi.reminders' // whose reminders this phone shows
const isOn = (owner: string) => localStorage.getItem(ON) === owner
export const forgetReminders = () => localStorage.removeItem(ON)

/** What the phone app does while somebody is signed in, also behind the lock. */
export function PhoneAtWork() {
  const { lang } = useI18n()
  const router = useRouter()
  const { owner, book } = useBookState()
  useEffect(() => {
    if (book && isOn(owner.id)) void phone().then(({ plan }) => plan(remindersOf(book, lang)))
  }, [book, lang, owner.id])
  useEffect(() => {
    // apps/mobile/pages.mjs starts every page at the first one, and leaves here where it was going.
    const asked = sessionStorage.getItem('vaddi.asked')
    sessionStorage.removeItem('vaddi.asked')
    if (asked) router.replace(asked)
    const tapped = phone().then(({ onReminder }) => onReminder((url) => router.push(url)))
    return () => {
      void tapped.then((listener) => listener.remove())
      if (!rememberedOwner()) void phone().then(({ plan }) => plan([])) // a phone that was signed out must not go on showing amounts
    }
  }, [router])
  return <PhotoChoice />
}

/** Inside an Android app the phone offers only its files, so the camera is offered here. */
function PhotoChoice() {
  const { t } = useI18n()
  const [box, setBox] = useState<HTMLInputElement>()
  useEffect(() => {
    let on = true
    const onClick = (event: MouseEvent) => {
      const input = event.target
      if (!(input instanceof HTMLInputElement) || input.type !== 'file' || !input.accept.includes('image/') || input.dataset.chosen) return
      event.preventDefault()
      setBox(input)
    }
    void phone().then(({ android }) => { if (android && on) document.addEventListener('click', onClick, true) })
    return () => { on = false; document.removeEventListener('click', onClick, true) }
  }, [])
  if (!box) return null
  const choose = (camera: boolean) => () => {
    flushSync(() => setBox(undefined))
    box.toggleAttribute('capture', camera)
    box.dataset.chosen = 'yes'
    box.click()
    delete box.dataset.chosen
  }
  return (
    <Sheet title={box.getAttribute('aria-label')!} onClose={() => setBox(undefined)}>
      <div className="grid gap-3">
        <button type="button" className="button large" onClick={choose(true)}><Camera aria-hidden size={20} />{t('photoTake')}</button>
        <button type="button" className="button quiet large" onClick={choose(false)}><Images aria-hidden size={20} />{t('photoPick')}</button>
      </div>
    </Sheet>
  )
}

/** In Settings, in place of the alerts of a browser. */
export function PhoneAlerts() {
  const { t, lang } = useI18n()
  const { owner, book, notify } = useBook()
  const [on, setOn] = useState(() => isOn(owner.id))
  const [allowed, setAllowed] = useState(true)
  useEffect(() => { void phone().then(({ mayRemind }) => mayRemind()).then(setAllowed) }, [on])
  const { busy, error, onSubmit } = useSubmit(async () => {
    const { askToRemind, plan } = await phone()
    if (!on && !await askToRemind()) throw new Say('phoneAlertsBlocked')
    if (on) forgetReminders()
    else localStorage.setItem(ON, owner.id)
    await plan(on ? [] : remindersOf(book, lang))
    setOn(!on)
    notify(t(on ? 'alertsTurnedOff' : 'phoneAlertsOn'))
  })
  const problem = error ?? (on && !allowed && t('phoneAlertsBlocked')) // it can be taken back in the phone's settings at any time
  return (
    <>
      <p>{t('phoneAlertsAbout')}</p>
      <form onSubmit={onSubmit} className="grid justify-items-start gap-4">
        {problem ? <p role="alert" className="error">{problem}</p> : on && <p className="chip done"><CircleCheck aria-hidden size={16} />{t('phoneAlertsOn')}</p>}
        <button className={`button ${on ? 'quiet' : ''}`} disabled={busy}>{!on && !busy && <BellRing aria-hidden size={18} />}{t(on ? 'alertsTurnOff' : 'phoneAlertsTurnOn')}</button>
      </form>
    </>
  )
}
