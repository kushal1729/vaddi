import { lookOf } from '@/lib/place'
import { en } from './en'
import { hi } from './hi'
import { admin } from './parts/admin'
import { assistant } from './parts/assistant'
import { book } from './parts/book'
import { bring } from './parts/bring'
import { collect } from './parts/collect'
import { device } from './parts/device'
import { legal } from './parts/legal'
import { people } from './parts/people'
import { reports } from './parts/reports'
import { settings } from './parts/settings'
import { te } from './te'

/**
 * Every word people read, for screens and for the server. A feature's words live in their own file in parts/.
 * To add a language: give it en.ts's keys, add it to each file in parts/, and list it here twice.
 */
export const parts = { book, bring, settings, people, reports, collect, assistant, device, legal, admin }
export const all = {
  en: { ...en, ...book.en, ...bring.en, ...settings.en, ...people.en, ...reports.en, ...collect.en, ...assistant.en, ...device.en, ...legal.en, ...admin.en },
  te: { ...te, ...book.te, ...bring.te, ...settings.te, ...people.te, ...reports.te, ...collect.te, ...assistant.te, ...device.te, ...legal.te, ...admin.te },
  hi: { ...hi, ...book.hi, ...bring.hi, ...settings.hi, ...people.hi, ...reports.hi, ...collect.hi, ...assistant.hi, ...device.hi, ...legal.hi, ...admin.hi },
}
export const languages = { en: 'English', te: 'తెలుగు', hi: 'हिन्दी' } satisfies Record<keyof typeof all, string>
export type Lang = keyof typeof all
export type Key = keyof (typeof all)['en']
export type Values = Record<string, string | number>

export const isLanguage = (text: string): text is Lang => Object.hasOwn(all, text)
/** The words are written with ₹ and 1,00,000; elsewhere they show that country's currency and commas. */
export function translate(lang: Lang, key: Key, values: Values = {}) {
  const { symbol, example } = lookOf()
  return all[lang][key].replaceAll('₹', symbol).replaceAll('1,00,000', example).replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ''))
}
const locale = (lang: Lang) => `${lang}-IN-u-nu-latn`
export const formatDay = (lang: Lang, date: string) =>
  new Date(`${date}T00:00:00Z`).toLocaleDateString(locale(lang), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
/** Names a month given as YYYY-MM: "Nov", "Nov 26" or "November 2026". */
export const formatMonth = (lang: Lang, month: string, length: 'short' | 'brief' | 'long') =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale(lang), { month: length === 'long' ? 'long' : 'short', year: ({ short: undefined, brief: '2-digit', long: 'numeric' } as const)[length], timeZone: 'UTC' })
/** "1 year", "28 months", "3 days" */
export const formatSpan = (lang: Lang, count: number, unit: 'day' | 'month' | 'year') =>
  new Intl.NumberFormat(locale(lang), { style: 'unit', unit, unitDisplay: 'long' }).format(count)
