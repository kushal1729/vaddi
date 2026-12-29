'use client'
import { useSyncExternalStore } from 'react'

/** A choice kept on this device only. layout.tsx puts saved ones on <html> before the first paint. */
export function deviceSetting<T extends string>(name: string, options: readonly T[], fallback = () => options[0]!) {
  const listeners = new Set<() => void>()
  const read = () => options.find((option) => option === localStorage.getItem(`vaddi.${name}`)) ?? fallback()
  const subscribe = (listener: () => void) => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }
  return {
    options,
    useValue: () => useSyncExternalStore(subscribe, read, () => options[0]!),
    set(value: T) {
      localStorage.setItem(`vaddi.${name}`, value)
      document.documentElement.dataset[name] = value
      listeners.forEach((listener) => listener())
    },
  }
}
export const theme = deviceSetting('theme', ['system', 'light', 'dark'])
export const textSize = deviceSetting('size', ['standard', 'large', 'larger'])
