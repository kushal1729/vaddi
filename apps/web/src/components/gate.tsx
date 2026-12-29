'use client'
import { useEffect, useState, type ReactNode } from 'react'
import { backend } from '@/lib/backend'
import { Cover } from './cover'
import { useSubmit } from './use-submit'

type Mode = 'sign-in' | 'sign-up' | 'forgot'
const messages: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'That email and password do not match. Check them and try again.',
  EMAIL_NOT_VERIFIED: 'Confirm your email first. We have sent the link again, so check your inbox and spam.',
  PASSWORD_TOO_SHORT: 'Use a password of at least 8 characters.',
  over_request_rate_limit: 'Too many tries. Wait a minute, then try again.',
}
export function check(error: { code?: string; status?: number; message: string } | null) {
  if (!error) return
  if (error.status === 0) throw new Error('Cannot reach the server. Check your connection and try again.')
  throw new Error(messages[error.code ?? ''] ?? error.message)
}

/** Shows the page only to a signed-in user. The database enforces access; this only picks the screen. */
export function Gate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<'checking' | 'in' | 'out'>('checking')
  useEffect(() => {
    backend().auth.getSession().then(({ data }) => setState(data?.session ? 'in' : 'out'))
  }, [])

  if (state === 'checking') return <Cover><p role="status">Opening your ledger…</p></Cover>
  if (state === 'out') return <Cover><SignIn onSignedIn={() => setState('in')} /></Cover>
  return (
    <Cover
      action={
        <button className="link" onClick={async () => { await backend().auth.signOut(); setState('out') }}>
          Sign out
        </button>
      }
    >
      {children}
    </Cover>
  )
}

function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [mode, setMode] = useState<Mode>('sign-in')
  const [sent, setSent] = useState('')
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const email = String(form.get('email')).trim()
    const password = String(form.get('password'))
    const auth = backend().auth
    if (mode === 'forgot') {
      check((await auth.requestPasswordReset({ email, redirectTo: `${location.origin}/reset-password` })).error)
      setSent(`If ${email} has an account, a link to set a new password is on its way.`)
    } else if (mode === 'sign-up') {
      check((await auth.signUp.email({ email, password, name: String(form.get('name')).trim(), callbackURL: `${location.origin}/` })).error)
      setSent(`Open the link we sent to ${email} to finish creating your account. Then sign in.`)
    } else {
      check((await auth.signIn.email({ email, password })).error)
      onSignedIn()
    }
  })
  const go = (next: Mode) => () => { setMode(next); setSent('') }
  const title = { 'sign-in': 'Sign in', 'sign-up': 'Create account', forgot: 'Send reset link' }[mode]

  return (
    <div className="grid gap-8 md:grid-cols-[1fr_22rem] md:gap-14">
      <div className="max-w-md">
        <h1 className="text-4xl leading-tight font-bold text-balance">Know what each person owes you today.</h1>
        <p className="mt-4 text-lg">Write down who you lent to and at what vaddi. The interest is worked out to the day, and every payment stays on record.</p>
      </div>
      <form onSubmit={onSubmit} className="grid content-start gap-4 rounded-sm bg-page p-6">
        <h2 className="text-2xl font-semibold">{title}</h2>
        {sent ? <p role="status">{sent}</p> : (
          <>
            {mode === 'sign-up' && <label className="field">Your name<input name="name" required maxLength={100} autoComplete="name" /></label>}
            <label className="field">Email<input name="email" type="email" required autoComplete="email" /></label>
            {mode !== 'forgot' && (
              <label className="field">Password
                <input name="password" type="password" required minLength={8} maxLength={128} autoComplete={mode === 'sign-up' ? 'new-password' : 'current-password'} />
              </label>
            )}
            {error && <p role="alert" className="error">{error}</p>}
            <button className="button" disabled={busy}>{title}</button>
          </>
        )}
        <div className="flex flex-wrap justify-between gap-3">
          {mode === 'sign-in' && !sent ? (
            <>
              <button type="button" className="link" onClick={go('sign-up')}>Create an account</button>
              <button type="button" className="link" onClick={go('forgot')}>Forgot password</button>
            </>
          ) : <button type="button" className="link" onClick={go('sign-in')}>Back to sign in</button>}
        </div>
      </form>
    </div>
  )
}
