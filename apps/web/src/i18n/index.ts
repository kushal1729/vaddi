'use client'
import { useCallback } from 'react'
import { deviceSetting } from '@/lib/device-setting'
import { en, type Messages } from './en'
import { hi } from './hi'
import { te } from './te'

/** To add a language: copy en.ts, translate it, and list it in these two places. */
const all = { en, te, hi }
export const languages = { en: 'English', te: 'తెలుగు', hi: 'हिन्दी' } satisfies Record<keyof typeof all, string>
export type Lang = keyof typeof all
export type Key = keyof Messages
type Values = Record<string, string | number>

export const language = deviceSetting('language', Object.keys(all) as Lang[], () => {
  const device = navigator.language.slice(0, 2)
  return device in all ? (device as Lang) : 'en'
})

export function useI18n() {
  const lang = language.useValue()
  const t = useCallback(
    (key: Key, values: Values = {}) => all[lang][key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? '')),
    [lang],
  )
  const day = useCallback(
    (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(`${lang}-IN-u-nu-latn`, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
    [lang],
  )
  /** Names a month given as YYYY-MM: "Nov", "Nov 26" or "November 2026". */
  const month = useCallback(
    (value: string, length: 'short' | 'brief' | 'long') => new Date(`${value}-01T00:00:00Z`).toLocaleDateString(`${lang}-IN-u-nu-latn`, { month: length === 'long' ? 'long' : 'short', year: ({ short: undefined, brief: '2-digit', long: 'numeric' } as const)[length], timeZone: 'UTC' }),
    [lang],
  )
  /** "1 year", "28 months" */
  const span = useCallback(
    (count: number, unit: 'month' | 'year') => new Intl.NumberFormat(`${lang}-IN-u-nu-latn`, { style: 'unit', unit, unitDisplay: 'long' }).format(count),
    [lang],
  )
  return { lang, t, day, month, span }
}

/** An error whose message the person should read, in their language. */
export class Say extends Error {
  constructor(readonly key: Key, readonly values?: Values) {
    super(key)
  }
}
