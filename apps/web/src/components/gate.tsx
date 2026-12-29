'use client'
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { Say, useI18n, type Key } from '@/i18n'
import { backend } from '@/lib/backend'
import { Cover } from './cover'
import { text, useSubmit } from './use-submit'

const problems: Record<string, Key> = {
  INVALID_EMAIL_OR_PASSWORD: 'wrongCredentials',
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

/** Tells this browser's other tabs that an email was confirmed, or that someone signed in. */
type News = 'confirmed' | 'signed-in'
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

/** Shows the book only to a signed-in user. The database enforces access; this only picks the screen. */
export function Gate({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const [state, setState] = useState<'checking' | 'in' | 'out'>('checking')
  const [arrival, setArrival] = useState<'confirmed' | 'linkExpired'>() // how an emailed link ended
  useEffect(() => {
    const query = new URLSearchParams(location.search)
    void backend().auth.getSession().then(({ data }) => {
      if (query.has('confirmed') || query.has('error')) {
        setArrival(query.has('error') ? 'linkExpired' : 'confirmed')
        if (!query.has('error')) tell('confirmed')
        history.replaceState(null, '', location.pathname)
      }
      setState(data?.session ? 'in' : 'out')
    })
  }, [])
  useNews('signed-in', async () => { if ((await backend().auth.getSession()).data?.session) setState('in') })

  if (state === 'checking') return <Cover><p role="status">{t('opening')}</p></Cover>
  const notice = arrival && <p role="status" data-side={arrival === 'confirmed' ? 'lent' : 'owe'} className="rounded-sm bg-tint p-4 font-semibold text-side">{t(arrival)}</p>
  if (state === 'out') return <Cover>{notice}<SignIn onSignedIn={() => { setState('in'); tell('signed-in') }} /></Cover>
  return (
    <Cover onSignOut={async () => { await backend().auth.signOut(); setArrival(undefined); setState('out') }}>
      {notice}
      {children}
    </Cover>
  )
}

type Mode = 'sign-in' | 'sign-up' | 'forgot'
const titles = { 'sign-in': 'signIn', 'sign-up': 'createAccount', forgot: 'sendResetLink' } as const

function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const { t } = useI18n()
  const [mode, setMode] = useState<Mode>('sign-in')
  const [resetSentTo, setResetSentTo] = useState('')
  const [waiting, setWaiting] = useState<{ email: string; password: string }>()
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const email = text(form, 'email')
    const password = String(form.get('password'))
    const auth = backend().auth
    if (mode === 'forgot') {
      check((await auth.requestPasswordReset({ email, redirectTo: `${location.origin}/reset-password` })).error)
      setResetSentTo(email)
    } else if (mode === 'sign-up') {
      check((await auth.signUp.email({ email, password, name: text(form, 'name'), callbackURL: `${location.origin}/?confirmed=1` })).error)
      setWaiting({ email, password })
    } else {
      const { error } = await auth.signIn.email({ email, password })
      if (error?.code === 'EMAIL_NOT_VERIFIED') return setWaiting({ email, password })
      check(error)
      onSignedIn()
    }
  })
  const go = (next: Mode) => () => { setMode(next); setResetSentTo(''); setWaiting(undefined) }

  return (
    <div className="grid gap-8 md:grid-cols-[1fr_24rem] md:gap-14">
      <div className="max-w-xl">
        <h1 className="text-3xl leading-snug font-bold text-balance sm:text-4xl sm:leading-snug">{t('heroTitle')}</h1>
        <p className="mt-4 text-lg leading-relaxed">{t('heroText')}</p>
      </div>
      <div className="sheet grid content-start gap-4">
        {waiting ? <ConfirmEmail {...waiting} onSignedIn={onSignedIn} /> : (
          <form onSubmit={onSubmit} className="grid gap-4">
            <h2 className="text-2xl font-semibold">{t(titles[mode])}</h2>
            {resetSentTo ? <><p role="status">{t('resetSent', { email: resetSentTo })}</p><TestInbox /></> : (
              <>
                {mode === 'sign-up' && <label className="field">{t('yourName')}<input name="name" required maxLength={100} autoComplete="name" /></label>}
                <label className="field">{t('email')}<input name="email" type="email" required autoComplete="email" /></label>
                {mode !== 'forgot' && (
                  <label className="field">{t('password')}
                    <input name="password" type="password" required minLength={8} maxLength={128} autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'} aria-describedby={mode === 'sign-up' ? 'password-hint' : undefined} />
                    {mode === 'sign-up' && <span id="password-hint" className="hint">{t('passwordHint')}</span>}
                  </label>
                )}
                {error && <p role="alert" className="error">{error}</p>}
                <button className="button" disabled={busy}>{t(titles[mode])}</button>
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
    </div>
  )
}

/** Waits for the emailed link. The password stays in memory only, to sign in once the email is confirmed. */
function ConfirmEmail({ email, password, onSignedIn }: { email: string; password: string; onSignedIn: () => void }) {
  const { t } = useI18n()
  const [wait, setWait] = useState(60) // the server sends one email a minute
  const [sent, setSent] = useState(false)
  useEffect(() => {
    const timer = setInterval(() => setWait((s) => Math.max(s - 1, 0)), 1000)
    return () => clearInterval(timer)
  }, [])
  const resend = useSubmit(async () => {
    check((await backend().auth.resendVerificationEmail({ email, callbackURL: `${location.origin}/?confirmed=1` })).error)
    setSent(true)
    setWait(60)
  })
  const enter = useSubmit(async () => {
    const { error } = await backend().auth.signIn.email({ email, password })
    if (error?.code === 'EMAIL_NOT_VERIFIED') throw new Say('notConfirmedYet')
    check(error)
    onSignedIn()
  })
  useNews('confirmed', () => void enter.run(new FormData())) // the link was opened in another tab
  const error = enter.error ?? resend.error
  return (
    <>
      <h2 className="text-2xl font-semibold">{t('confirmTitle')}</h2>
      <p role="status" className="break-words">{t('confirmText', { email })}</p>
      <TestInbox />
      {error && <p role="alert" className="error">{error}</p>}
      <form onSubmit={enter.onSubmit} className="grid"><button className="button" disabled={enter.busy}>{t('iConfirmed')}</button></form>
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
    <p className="rounded-sm border border-dashed border-ink-soft p-3">
      {t('testInboxText')} <a className="link" href={process.env.LOCAL_MAIL_URL} target="_blank">{t('openTestInbox')}</a>
    </p>
  )
}
