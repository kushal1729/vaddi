'use client'
import Link from 'next/link'
import { useState } from 'react'
import { Cover } from '@/components/cover'
import { check } from '@/components/gate'
import { useSubmit } from '@/components/use-submit'
import { backend } from '@/lib/backend'

export default function ResetPassword() {
  const [done, setDone] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const token = new URLSearchParams(location.search).get('token')
    if (!token) throw new Error('This link is incomplete. Ask for a new one from the sign-in page.')
    check((await backend().auth.resetPassword({ token, newPassword: String(form.get('password')) })).error)
    setDone(true)
  })
  return (
    <Cover>
      {done ? <p role="status">Your new password is set. <Link href="/" className="link">Sign in</Link></p> : (
        <form onSubmit={onSubmit} className="grid max-w-sm gap-4 rounded-sm bg-page p-6">
          <h1 className="text-2xl font-semibold">Set a new password</h1>
          <label className="field">New password<input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" /></label>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="button" disabled={busy}>Set password</button>
        </form>
      )}
    </Cover>
  )
}
