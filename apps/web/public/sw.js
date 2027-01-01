/**
 * Lets the app open without a connection, and shows alerts while it is closed.
 * It keeps the app's own pages and files only: never an answer from the server, so never anyone's records.
 */
const PREFIX = 'vaddi-'
const PAGES = ['/', '/lent', '/owe', '/people', '/collect', '/calendar', '/ahead', '/reports', '/calculator', '/history', '/ask', '/settings', '/import']
const FILES = /\/_next\/static\/[^"'\\\s<>]+/g
const SERVER = /^\/(api|mcp|oauth|\.well-known)(\/|$)/
const PATIENCE = 3000 // milliseconds to wait for a slow connection before the kept copy opens

/** Our caches, newest first. Each holds one version of the whole app. */
const versions = async () => (await caches.keys()).filter((name) => name.startsWith(PREFIX)).sort().reverse()
async function find(key) {
  for (const name of await versions()) {
    const kept = await (await caches.open(name)).match(key, { ignoreVary: true })
    if (kept) return kept
  }
}
async function keep(key, answer) {
  const [newest] = await versions()
  if (newest) await (await caches.open(newest)).put(key, answer)
}

const filesIn = (html) => [...new Set(html.match(FILES))]
const keyOf = (file) => file.split('?')[0]

/** Takes in every page with the files it names. The pages go in last, so a version that did not arrive whole is never opened; then the older ones go. */
let taking
function takeIn() {
  taking ??= (async () => {
    const name = PREFIX + Date.now()
    try {
      const cache = await caches.open(name)
      const pages = [], files = new Set()
      for (const path of PAGES) {
        const page = await fetch(path, { cache: 'no-cache' })
        if (!page.ok) throw new Error(`${path} ${page.status}`)
        for (const file of filesIn(await page.clone().text())) files.add(file)
        pages.push([path, page])
      }
      for (const file of files) {
        const answer = await find(keyOf(file)) ?? await fetch(file)
        if (!answer.ok) throw new Error(`${file} ${answer.status}`)
        await cache.put(keyOf(file), answer)
      }
      await Promise.all(pages.map(([path, page]) => cache.put(path, page)))
      for (const old of await versions()) if (old !== name) await caches.delete(old)
    } catch (e) {
      await caches.delete(name)
      throw e
    }
  })().finally(() => { taking = undefined })
  return taking
}

/** The connection first, so nobody is left on an old version. The kept copy opens when there is none, or it is too slow. */
async function connectionFirst(fresh, key) {
  const kept = await find(key)
  if (!kept) return fresh
  const late = new Promise((resolve) => { setTimeout(resolve, PATIENCE) })
  const answer = await Promise.race([fresh, late]).catch(() => undefined)
  return answer && answer.status < 500 ? answer : new Response(kept.body, kept) // a new one, because a kept one answers under its own address
}

/** After a page came over the connection: one that names other files means a new version of the app. */
async function learn(path, page) {
  if (!page.ok) return
  if (!PAGES.includes(path)) return keep(path, page)
  const kept = await find(path)
  if (kept && filesIn(await kept.text()).join() !== filesIn(await page.text()).join()) await takeIn()
}

self.addEventListener('install', () => { self.skipWaiting() })
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
// The page asks for this once it is open, so that a first visit is not slowed down.
self.addEventListener('message', (event) => {
  if (event.data === 'keep') event.waitUntil(find('/').then((kept) => { if (!kept) return takeIn() }))
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const { origin, pathname, searchParams } = new URL(request.url)
  if (request.method !== 'GET' || origin !== location.origin || request.headers.has('authorization') || SERVER.test(pathname)) return
  if (pathname.startsWith('/_next/static/')) {
    // The name of such a file changes with its content, so a kept one is always right.
    event.respondWith(find(pathname).then((kept) => kept ?? fetch(request).then((answer) => {
      if (answer.ok) event.waitUntil(keep(pathname, answer.clone()))
      return answer
    })))
  } else if (request.mode === 'navigate') {
    const fresh = fetch(request)
    event.waitUntil(fresh.then((page) => learn(pathname, page.clone())).catch(() => {})) // no connection, or the version did not arrive whole: next time
    event.respondWith(connectionFirst(fresh, pathname))
  } else if (request.headers.has('next-router-segment-prefetch')) {
    // What Next.js fetches ahead for each link, so that moving between pages works without a connection too.
    const fresh = fetch(request), key = `${pathname}?_rsc=${searchParams.get('_rsc')}`
    event.waitUntil(fresh.then((part) => { if (part.ok) return keep(key, part.clone()) }).catch(() => {}))
    event.respondWith(connectionFirst(fresh, key))
  }
})

self.addEventListener('push', (event) => {
  const { title, body, url } = event.data.json()
  event.waitUntil(self.registration.showNotification(title, { body, icon: '/icons/192.png', badge: '/icons/badge.png', tag: 'dues', data: url }))
})
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = new URL(event.notification.data ?? '/', location.origin)
  if (url.origin !== location.origin) return
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then((open) => open.find((page) => page.url === url.href)?.focus() ?? self.clients.openWindow(url.href)))
})
