'use client'
import { useCallback, useSyncExternalStore } from 'react'
import { en, type Messages } from './en'
import { hi } from './hi'
import { te } from './te'

/** To add a language: copy en.ts, translate it, and list it in these two places. */
const all = { en, te, hi }
export const languages = { en: 'English', te: 'తెలుగు', hi: 'हिन्दी' } satisfies Record<keyof typeof all, string>
export type Lang = keyof typeof all
export type Key = keyof Messages
type Values = Record<string, string | number>

const KEY = 'vaddi.language'
const isLang = (value: string | null): value is Lang => value !== null && value in all
const listeners = new Set<() => void>()

function read(): Lang {
  const saved = localStorage.getItem(KEY)
  if (isLang(saved)) return saved
  const device = navigator.language.slice(0, 2)
  return isLang(device) ? device : 'en'
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export function setLang(lang: Lang) {
  localStorage.setItem(KEY, lang)
  listeners.forEach((listener) => listener())
}

export function useI18n() {
  const lang = useSyncExternalStore(subscribe, read, () => 'en' as const)
  const t = useCallback(
    (key: Key, values: Values = {}) => all[lang][key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? '')),
    [lang],
  )
  const day = useCallback(
    (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString(`${lang}-IN-u-nu-latn`, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }),
    [lang],
  )
  return { lang, t, day }
}

/** An error whose message the person should read, in their language. */
export class Say extends Error {
  constructor(readonly key: Key, readonly values?: Values) {
    super(key)
  }
}
