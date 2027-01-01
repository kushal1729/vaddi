'use client'
import { useMemo, useState } from 'react'
import { Say, useI18n, type Key } from '@/i18n'
import { backend } from '@/lib/backend'
import { sure } from '@/lib/changes'
import { parseRupees, plainAmount } from '@/lib/money'
import { guessPlace, LAST_DAY } from '@/lib/place'
import { useBook } from './book-provider'
import { CountryOptions } from './first-run'
import { Choices } from './parts'
import { text, useSubmit } from './use-submit'

const months = ['days', 'half', 'full'] as const
const monthWords = { days: ['brokenDays', 'brokenDaysHint'], half: ['brokenHalf', 'brokenHalfHint'], full: ['brokenFull', 'brokenFullHint'] } satisfies Record<(typeof months)[number], [Key, Key]>

/** The lender's own details, where they lend, and the customs they follow. */
export function LenderSettings() {
  const { t } = useI18n()
  const { book, owner, refresh, notify } = useBook()
  const lender = book.lender
  const [broken, setBroken] = useState((lender?.broken_month ?? 'days') as (typeof months)[number])
  const zones = useMemo(() => [...new Set([lender?.time_zone ?? guessPlace().time_zone, ...Intl.supportedValuesOf('timeZone')])], [lender?.time_zone])
  const { busy, error, onSubmit } = useSubmit(async (form) => {
    const limit = text(form, 'most')
    const most_vaddi = limit ? parseRupees(limit) : null
    if (limit && (!most_vaddi || most_vaddi > 2000)) throw new Say('enterVaddi')
    await sure(backend().from('lender_profiles').upsert({
      owner_id: owner.id, country: text(form, 'country'), time_zone: text(form, 'zone'), broken_month: broken, most_vaddi,
      business: text(form, 'business') || null, phone: text(form, 'phone') || null, address: text(form, 'address') || null,
      licence_no: text(form, 'licence') || null, licence_until: text(form, 'until') || null, updated_at: new Date().toISOString(),
    }))
    await refresh()
    notify(t('saved'))
  })
  return (
    <form onSubmit={onSubmit} className="grid gap-8">
      <fieldset className="form-grid min-w-0">
        <legend className="mb-3 font-semibold">{t('lenderDetails')}</legend>
        <label className="field">{t('businessName')}<input name="business" maxLength={100} autoComplete="organization" defaultValue={lender?.business ?? ''} /></label>
        <label className="field">{t('businessPhone')}<input name="phone" type="tel" maxLength={20} autoComplete="tel" defaultValue={lender?.phone ?? ''} /></label>
        <label className="field wide">{t('businessAddress')}<input name="address" maxLength={300} autoComplete="street-address" defaultValue={lender?.address ?? ''} /></label>
        <label className="field">{t('licenceNo')}<input name="licence" maxLength={60} autoComplete="off" aria-describedby="licence-hint" defaultValue={lender?.licence_no ?? ''} /></label>
        <label className="field">{t('licenceUntil')}<input name="until" type="date" max={LAST_DAY} defaultValue={lender?.licence_until ?? ''} /></label>
        <p id="licence-hint" className="hint wide">{t('licenceHint')}</p>
      </fieldset>
      <fieldset className="form-grid min-w-0 border-t border-line pt-6">
        <legend className="float-left -mb-2 w-full font-semibold sm:col-span-2">{t('whereYouLend')}</legend>
        <label className="field">{t('country')}<select name="country" defaultValue={lender?.country ?? guessPlace().country} aria-describedby="country-change"><CountryOptions /></select></label>
        <label className="field">{t('timeZone')}<select name="zone" defaultValue={zones[0]} aria-describedby="zone-hint">{zones.map((zone) => <option key={zone} value={zone}>{zone.replaceAll('_', ' ')}</option>)}</select><span id="zone-hint" className="hint">{t('timeZoneHint')}</span></label>
        <p id="country-change" className="hint wide">{t('countryChange')}</p>
      </fieldset>
      <div className="grid gap-5 border-t border-line pt-6">
        <h3 className="font-semibold">{t('customs')}</h3>
        <div className="grid gap-2">
          <Choices name="broken" legend="brokenMonth" options={months} value={broken} onChange={setBroken} show={(option) => <span className="optical">{t(monthWords[option][0])}</span>} />
          <p className="hint" aria-live="polite">{t(monthWords[broken][1])}</p>
        </div>
        <label className="field">{t('mostVaddi')}<input name="most" inputMode="decimal" autoComplete="off" aria-describedby="most-hint" className="max-w-48" defaultValue={lender?.most_vaddi ? plainAmount(lender.most_vaddi) : ''} /><span id="most-hint" className="hint">{t('mostVaddiHint')}</span></label>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
      <button className="button justify-self-start" disabled={busy}>{t('saveChanges')}</button>
    </form>
  )
}
