'use client'
import { BookOpen } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { Say, useI18n, type Key } from '@/i18n'
import { backend, rememberedOwner, rememberOwner, type Owner } from '@/lib/backend'
import { forgetAll, forgetCopies } from '@/lib/device-store'
import { serverUrl, siteUrl } from '@/lib/native'
import { stopAlertsHere } from './alert-settings'
import { AppLock } from './app-lock'
import { BookProvider, SampleProvider } from './book-provider'
import { Front, SampleNotice, Shell, Splash } from './shell'
import { text, useSubmit } from './use-submit'

const problems: Record<string, Key> = {
  INVALID_EMAIL_OR_PASSWORD: 'wrongCredentials',
  BANNED_USER: 'accountSuspended',
  INVALID_PASSWORD: 'wrongPassword',
  PASSWORD_TOO_SHORT: 'passwordShort',
  INVALID_TOKEN: 'linkExpired',
  TOKEN_EXPIRED: 'linkExpired',
  over_request_rate_limit: 'tooManyTries',
}
type AuthError = { code?: string; status?: number; message: string } | null
export function check(error: AuthError) {
  if (!error) return
  if (error.status === 0) throw new Say('offline')
  const known = problems[error.code ?? '']
  throw known ? new Say(known) : new Error(error.message)
}

/** Tells this browser's other tabs that an email was confirmed, or that someone signed in or out. */
type News = 'confirmed' | 'signed-in' | 'signed-out'
function tell(news: News) {
  const channel = new BroadcastChannel('vaddi')
  channel.postMessage(news)
  channel.close()
}
function useNews(news: News, act: () => void) {
  const onNews = useEffectEvent(act)
  useEffect(() => {
    const channel = new BroadcastChannel('vaddi')
    channel.onmessage = (event) => { if (event.data === news) onNews() }
    return () => channel.close()
  }, [news])
}

type Arrival = 'confirmed' | 'linkExpired' | 'accountDeleted' | 'sessionEnded' // what just happened, to say so once

/** Asks the server who is signed in. Undefined means it could not say, which must not lock anyone out. */
async function whoIsHere(): Promise<Owner | null | undefined> {
  const { data, error } = await backend().auth.getSession()
  const user = data?.session?.user
  if (user) return { id: user.id, name: user.name ?? '', email: user.email ?? '' }
  return error && error.status !== 401 ? undefined : null
}

const SAMPLE = 'vaddi.sample'

/** Shows the book only to a signed-in user. The database enforces access; this only picks the screen. */
export function Gate({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const router = useRouter()
  const [owner, setOwner] = useState<Owner | null>() // undefined while checking
  const [arrival, setArrival] = useState<Arrival>()
  const [sample, setSample] = useState(false)
  const [start, setStart] = useState<Mode>('sign-in')
  const visit = useCallback((on: boolean) => {
    if (on) sessionStorage.setItem(SAMPLE, 'on') // so that a reload stays in it
    else sessionStorage.removeItem(SAMPLE)
    setSample(on)
    setStart('sign-up') // whoever leaves the sample wants a book of their own
    if (location.pathname !== '/') router.replace('/')
  }, [router])
  const enter = useCallback((next: Owner | null) => {
    rememberOwner(next)
    setOwner((now) => (now && next && JSON.stringify(now) === JSON.stringify(next) ? now : next))
  }, [])
  const look = useCallback(async () => {
    const here = await whoIsHere()
    if (here) return enter(here)
    const last = rememberedOwner()
    if (here === undefined) return setOwner((now) => now ?? last) // no connection: open this device's own copy
    if (last) {
      await forgetCopies()
      setArrival('sessionEnded')
    }
    enter(null)
  }, [enter])
  useEffect(() => {
    const query = new URLSearchParams(location.search)
    const came = query.has('error') ? 'linkExpired' : query.has('confirmed') ? 'confirmed' : undefined
    if (came === 'confirmed') tell('confirmed')
    const visiting = query.has('sample') || sessionStorage.getItem(SAMPLE) !== null // /?sample is a link anyone can share
    if (came || query.has('sample')) history.replaceState(null, '', location.pathname)
    void Promise.resolve().then(() => {
      if (came) setArrival(came)
      if (visiting) { sessionStorage.setItem(SAMPLE, 'on'); setSample(true) }
      const last = rememberedOwner()
      if (last && !came) setOwner(last) // open at once; the check still runs
      return look()
    })
  }, [look])
  useNews('signed-out', () => { rememberOwner(null); setOwner(null) })
  useNews('signed-in', () => void look())

  if (owner === undefined) return <Splash />
  const bad = arrival === 'linkExpired' || arrival === 'sessionEnded'
  const notice = arrival && <p role="status" data-side={bad ? 'owe' : 'lent'} className="rounded-control bg-tint px-4 py-3 font-medium text-side">{t(arrival)}</p>
  if (!owner && sample) {
    const leave = () => visit(false)
    return <SampleProvider leave={leave}><Shell notice={<SampleNotice />}>{children}</Shell></SampleProvider>
  }
  if (!owner) return (
    <Front notice={notice}>
      <SignIn start={start} onSignedIn={async () => { setArrival(undefined); await look(); tell('signed-in') }} />
      <div className="grid gap-2 border-t border-line pt-6">
        <button type="button" className="button quiet" onClick={() => visit(true)}><BookOpen aria-hidden size={18} />{t('lookAround')}</button>
        <p className="hint text-center">{t('lookAroundHint')}</p>
      </div>
    </Front>
  )
  return (
    <BookProvider key={owner.id} owner={owner} onSessionEnded={look} renamed={(name) => enter({ ...owner, name })} signOut={async (why) => {
      const { error } = await backend().auth.signOut()
      if (why !== 'accountDeleted') check(error) // offline, the session would live on, so say so
      rememberOwner(null)
      await stopAlertsHere()
      await forgetAll()
      setArrival(why)
      setOwner(null)
      tell('signed-out')
      router.replace('/') // the next person to sign in starts at their own overview
    }}>
      <AppLock><Shell notice={notice}>{children}</Shell></AppLock>
    </BookProvider>
  )
}

/** A phone number stands for the email of its account. The server says which, but only for the right password. */
async function emailOf(phone: string, password: string): Promise<string> {
  if (phone.replace(/\D/g, '').length < 7) throw new Say('enterEmailOrPhone')
  const answer = await fetch(serverUrl('/api/phone-sign-in'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ phone, password }) }).catch(() => { throw new Say('offline') })
  if (answer.ok) return (await answer.json()).email
  throw answer.status === 401 ? new Say('wrongCredentials') : answer.status === 429 ? new Say('tooManyTries') : new Error(`phone sign-in: ${answer.status}`)
}

type Mode = 'sign-in' | 'sign-up' | 'forgot'
const titles = { 'sign-in': 'signIn', 'sign-up': 'createAccount', forgot: 'sendResetLink' } as const

function SignIn({ start, onSignedIn }: { start: Mode; onSignedIn: () => Promise<void> }) {
  const { t } = useI18n()
  const [mode, setMode] = useState(start)
  const [resetSentTo, setResetSentTo] = useState('')
  const [waiting, setWaiting] = useState<{ email: string; password: string }>()
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const typed = text(form, 'email')
    const password = String(form.get('password'))
    const email = mode === 'sign-in' && !typed.includes('@') ? await emailOf(typed, password) : typed
    const auth = backend().auth
    if (mode === 'forgot') {
      check((await auth.requestPasswordReset({ email, redirectTo: siteUrl('/reset-password') })).error)
      setResetSentTo(email)
    } else if (mode === 'sign-up') {
      check((await auth.signUp.email({ email, password, name: text(form, 'name'), callbackURL: siteUrl('/?confirmed=1') })).error)
      setWaiting({ email, password })
    } else {
      const { error } = await auth.signIn.email({ email, password })
      if (error?.code === 'EMAIL_NOT_VERIFIED') return setWaiting({ email, password })
      check(error)
      await onSignedIn()
    }
  })
  const go = (next: Mode) => () => { setMode(next); setResetSentTo(''); setWaiting(undefined) }

  return (
    <div className="grid content-start gap-5">
        {waiting ? <ConfirmEmail {...waiting} onSignedIn={onSignedIn} /> : (
          <form onSubmit={onSubmit} className="grid gap-5">
            <h2 className="text-2xl font-semibold">{t(titles[mode])}</h2>
            {resetSentTo ? <><p role="status">{t('resetSent', { email: resetSentTo })}</p><TestInbox /></> : (
              <>
                {mode === 'sign-up' && <label className="field">{t('yourName')}<input name="name" required maxLength={100} autoComplete="name" /></label>}
                {mode === 'sign-in'
                  ? <label className="field">{t('emailOrPhone')}<input name="email" inputMode="email" required maxLength={254} autoComplete="username" autoCapitalize="none" spellCheck={false} /></label>
                  : <label className="field">{t('email')}<input name="email" type="email" required autoComplete="email" /></label>}
                {mode !== 'forgot' && (
                  <label className="field">{t('password')}
                    <input name="password" type="password" required minLength={8} maxLength={128} autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'} aria-describedby={mode === 'sign-up' ? 'password-hint' : undefined} />
                    {mode === 'sign-up' && <span id="password-hint" className="hint">{t('passwordHint')}</span>}
                  </label>
                )}
                {error && <p role="alert" className="error">{error}</p>}
                <button className="button large" disabled={busy}>{t(titles[mode])}</button>
              </>
            )}
          </form>
        )}
        <div className="flex flex-wrap justify-between gap-3">
          {mode === 'sign-in' && !waiting ? (
            <>
              <button type="button" className="link" onClick={go('sign-up')}>{t('createAnAccount')}</button>
              <button type="button" className="link" onClick={go('forgot')}>{t('forgotPassword')}</button>
            </>
          ) : <button type="button" className="link" onClick={go('sign-in')}>{t('backToSignIn')}</button>}
        </div>
    </div>
  )
}

/** Waits for the emailed link. The password stays in memory only, to sign in once the email is confirmed. */
function ConfirmEmail({ email, password, onSignedIn }: { email: string; password: string; onSignedIn: () => Promise<void> }) {
  const { t } = useI18n()
  const [wait, setWait] = useState(60) // the server sends one email a minute
  const [sent, setSent] = useState(false)
  useEffect(() => {
    const timer = setInterval(() => setWait((s) => Math.max(s - 1, 0)), 1000)
    return () => clearInterval(timer)
  }, [])
  const resend = useSubmit(async () => {
    check((await backend().auth.resendVerificationEmail({ email, callbackURL: siteUrl('/?confirmed=1') })).error)
    setSent(true)
    setWait(60)
  })
  const enter = useSubmit(async () => {
    const { error } = await backend().auth.signIn.email({ email, password })
    if (error?.code === 'EMAIL_NOT_VERIFIED') throw new Say('notConfirmedYet')
    check(error)
    await onSignedIn()
  })
  useNews('confirmed', () => void enter.run(new FormData())) // the link was opened in another tab
  const error = enter.error ?? resend.error
  return (
    <>
      <h2 className="text-2xl font-semibold">{t('confirmTitle')}</h2>
      <p role="status" className="break-words">{t('confirmText', { email })}</p>
      <TestInbox />
      {error && <p role="alert" className="error">{error}</p>}
      <form onSubmit={enter.onSubmit} className="grid"><button className="button large" disabled={enter.busy}>{t('iConfirmed')}</button></form>
      <p className="hint">{t('confirmHelp')}</p>
      <form onSubmit={resend.onSubmit}>
        {wait > 0
          ? <p className="hint">{sent && `${t('sentAgain')} `}{t('sendAgainIn', { seconds: wait })}</p>
          : <button className="link" disabled={resend.busy}>{t('sendAgain')}</button>}
      </form>
    </>
  )
}

/** Only in local development, where emails never leave the computer. */
function TestInbox() {
  const { t } = useI18n()
  if (!process.env.LOCAL_MAIL_URL) return null
  return (
    <p className="rounded-control bg-surface p-4 text-sm leading-relaxed ring-1 ring-line">
      {t('testInboxText')} <a className="link" href={process.env.LOCAL_MAIL_URL} target="_blank">{t('openTestInbox')}</a>
    </p>
  )
}
