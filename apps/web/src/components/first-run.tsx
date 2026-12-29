'use client'
import Link from 'next/link'
import { useMemo } from 'react'
import { useI18n } from '@/i18n'
import { backend } from '@/lib/backend'
import { sure } from '@/lib/changes'
import { countries, guessPlace } from '@/lib/place'
import { TERMS_VERSION } from '@/lib/terms'
import { useBook } from './book-provider'
import { text, useSubmit } from './use-submit'

/** Every country the app knows, named in the reader's language. */
export function CountryOptions() {
  const { lang } = useI18n()
  const named = useMemo(() => {
    const names = new Intl.DisplayNames([lang], { type: 'region' })
    return Object.keys(countries).map((code) => [code, names.of(code) ?? code] as const).sort((a, b) => a[1].localeCompare(b[1], lang))
  }, [lang])
  return named.map(([code, name]) => <option key={code} value={code}>{name}</option>)
}

/** Asked once, and again when the terms change: where the lender is, and that they agree. */
export function FirstRun() {
  const { t } = useI18n()
  const { owner, book, refresh, signOut } = useBook()
  const guess = guessPlace()
  const leave = useSubmit(() => signOut())
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const country = text(form, 'country')
    if (country !== book.lender?.country) await sure(backend().from('lender_profiles').upsert({ owner_id: owner.id, country, time_zone: book.lender?.time_zone ?? guess.time_zone }))
    await sure(backend().from('consents').insert({ topic: 'terms', version: TERMS_VERSION, given: true }))
    await refresh()
  })
  return (
    <form onSubmit={onSubmit} className="grid gap-5">
      <div>
        <h2 className="text-2xl font-semibold">{t('firstRunTitle')}</h2>
        <p className="mt-1 text-ink-soft">{t('firstRunText')}</p>
      </div>
      <label className="field">{t('country')}
        <select name="country" defaultValue={book.lender?.country ?? guess.country} aria-describedby="country-hint"><CountryOptions /></select>
        <span id="country-hint" className="hint">{t('countryHint')}</span>
      </label>
      <p className="flex flex-wrap gap-x-5 gap-y-2"><Link className="link" href="/terms" target="_blank">{t('readTerms')}</Link><Link className="link" href="/privacy" target="_blank">{t('readPrivacy')}</Link></p>
      <label className="flex min-h-11 cursor-pointer items-start gap-3 leading-snug"><input name="agree" type="checkbox" required className="mt-0.5 size-5 shrink-0 accent-ink" /><span>{t('agreeTerms')}</span></label>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="button large" disabled={busy}>{t('startBook')}</button>
      <button type="button" className="link justify-self-start text-sm text-ink-soft" disabled={leave.busy} onClick={() => void leave.run(new FormData())}>{t('signOut')}</button>
    </form>
  )
}
