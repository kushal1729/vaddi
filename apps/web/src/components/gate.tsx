'use client'
import { useRouter } from 'next/navigation'
import { useEffect, useEffectEvent, useState, type ReactNode } from 'react'
import { Say, useI18n, type Key } from '@/i18n'
import { backend } from '@/lib/backend'
import { BookProvider } from './book-provider'
import { Brand } from './brand'
import { Front, Shell } from './shell'
import { text, useSubmit } from './use-submit'

const problems: Record<string, Key> = {
  INVALID_EMAIL_OR_PASSWORD: 'wrongCredentials',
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

/** Shows the book only to a signed-in user. The database enforces access; this only picks the screen. */
export function Gate({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const router = useRouter()
  const [state, setState] = useState<'checking' | 'in' | 'out'>('checking')
  const [arrival, setArrival] = useState<'confirmed' | 'linkExpired' | 'accountDeleted'>() // what just happened, to say so once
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
  useNews('signed-out', () => setState('out'))
  useNews('signed-in', async () => { if ((await backend().auth.getSession()).data?.session) setState('in') })

  if (state === 'checking') return <div className="grid min-h-dvh content-center justify-items-center gap-4"><Brand /><p role="status" className="text-ink-soft">{t('opening')}</p></div>
  const notice = arrival && <p role="status" data-side={arrival === 'linkExpired' ? 'owe' : 'lent'} className="rounded-control bg-tint px-4 py-3 font-medium text-side">{t(arrival)}</p>
  if (state === 'out') return <Front notice={notice}><SignIn onSignedIn={() => { setState('in'); tell('signed-in') }} /></Front>
  return (
    <BookProvider signOut={async (why) => {
      await backend().auth.signOut()
      setArrival(why)
      setState('out')
      tell('signed-out')
      router.replace('/') // the next person to sign in starts at their own overview
    }}>
      <Shell notice={notice}>{children}</Shell>
    </BookProvider>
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
    <div className="grid content-start gap-5">
        {waiting ? <ConfirmEmail {...waiting} onSignedIn={onSignedIn} /> : (
          <form onSubmit={onSubmit} className="grid gap-5">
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
