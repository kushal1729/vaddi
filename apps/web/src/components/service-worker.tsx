'use client'
import { useEffect } from 'react'

/** Keeps the app's pages on this device, so that the book opens without a connection. The phone app carries its pages with it. */
export function ServiceWorker() {
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return
    if (process.env.NODE_ENV !== 'production' && localStorage.getItem('vaddi.sw') !== 'on') return // tests turn it on
    navigator.serviceWorker.register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then((kept) => kept.active?.postMessage('keep'))
      .catch(console.error) // the site works without it
  }, [])
  return null
}
