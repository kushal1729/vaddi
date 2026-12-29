'use client'
import Link from 'next/link'
import { useState } from 'react'
import { check } from '@/components/gate'
import { Front } from '@/components/shell'
import { useSubmit } from '@/components/use-submit'
import { Say, useI18n } from '@/i18n'
import { backend } from '@/lib/backend'

export default function ResetPassword() {
  const { t } = useI18n()
  const [done, setDone] = useState(false)
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const token = new URLSearchParams(location.search).get('token')
    if (!token) throw new Say('linkIncomplete')
    check((await backend().auth.resetPassword({ token, newPassword: String(form.get('password')) })).error)
    setDone(true)
  })
  return (
    <Front>
      {done ? <p role="status">{t('passwordSet')} <Link href="/" className="link">{t('signIn')}</Link></p> : (
        <form onSubmit={onSubmit} className="grid gap-5">
          <h2 className="text-2xl font-semibold">{t('setNewPassword')}</h2>
          <label className="field">{t('newPassword')}
            <input name="password" type="password" required minLength={8} maxLength={128} autoComplete="new-password" />
            <span className="hint">{t('passwordHint')}</span>
          </label>
          {error && <p role="alert" className="error">{error}</p>}
          <button className="button large" disabled={busy}>{t('setPassword')}</button>
          <Link href="/" className="link">{t('backToSignIn')}</Link>
        </form>
      )}
    </Front>
  )
}
