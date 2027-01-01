'use client'
import { useMemo } from 'react'
import { deviceSetting } from '@/lib/device-setting'
import { formatDay, formatMonth, formatSpan, isLanguage, languages, translate, type Key, type Lang, type Values } from './all'

export { languages, type Key, type Lang, type Values }
export { Say } from './say'

export const language = deviceSetting('language', Object.keys(languages) as Lang[], () => {
  const device = navigator.language.slice(0, 2)
  return isLanguage(device) ? device : 'en'
})

export function useI18n() {
  const lang = language.useValue()
  return useMemo(() => ({
    lang,
    t: (key: Key, values?: Values) => translate(lang, key, values),
    day: (date: string) => formatDay(lang, date),
    month: (value: string, length: 'short' | 'brief' | 'long') => formatMonth(lang, value, length),
    /** A moment, where this device is: "1 Jan, 9:30 am". */
    moment: (at: string) => new Date(at).toLocaleString(`${lang}-IN-u-nu-latn`, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }),
    span: (count: number, unit: 'day' | 'month' | 'year') => formatSpan(lang, count, unit),
  }), [lang])
}
