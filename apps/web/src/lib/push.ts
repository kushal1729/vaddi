import { createCipheriv, createECDH, createPrivateKey, hkdfSync, randomBytes, sign } from 'node:crypto'
import type { Database } from '@/db.types'
import { translate, type Lang } from '@/i18n/all'
import { addDays, alertDay, alertsOf } from './alerts'
import { Failed, type Db } from './backend'
import { openBook, type Raw } from './book'
import { daySummary } from './messages'

/** Alerts while the app is closed, for the server only: sealing and sending a message, and who gets one now. */

type Device = Pick<Database['public']['Tables']['push_subscriptions']['Row'], 'id' | 'endpoint' | 'p256dh' | 'auth' | 'language'>
const bytes = (text: string) => Buffer.from(text, 'base64url')

/** Seals a message so that only one browser can read it (RFC 8291). The salt and our key are new for each message; only a test gives them. */
export function seal(message: string, { p256dh, auth }: Pick<Device, 'p256dh' | 'auth'>, salt = randomBytes(16), privateKey?: Buffer) {
  const pair = createECDH('prime256v1')
  if (privateKey) pair.setPrivateKey(privateKey)
  else pair.generateKeys()
  const theirs = bytes(p256dh), ours = pair.getPublicKey()
  const derive = (secret: Buffer, salt: Buffer, info: Buffer, length: number) => Buffer.from(hkdfSync('sha256', secret, salt, info, length))
  const secret = derive(pair.computeSecret(theirs), bytes(auth), Buffer.concat([Buffer.from('WebPush: info\0'), theirs, ours]), 32)
  const key = derive(secret, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16)
  const nonce = derive(secret, salt, Buffer.from('Content-Encoding: nonce\0'), 12)
  const cipher = createCipheriv('aes-128-gcm', key, nonce)
  // The salt, the size of a record (4096), the length of our key and the key; then one record, and the 2 that marks it as the last.
  return Buffer.concat([salt, Buffer.from([0, 0, 16, 0, ours.length]), ours, cipher.update(message), cipher.update(Buffer.from([2])), cipher.final(), cipher.getAuthTag()])
}

export type PushKeys = { publicKey: string; privateKey: string }
/** Tells a push service who is sending (RFC 8292). Without it, it takes nothing for a browser that subscribed with our key. */
export function introduce(endpoint: string, site: string, { publicKey, privateKey }: PushKeys) {
  const point = bytes(publicKey)
  const key = createPrivateKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.toString('base64url', 1, 33), y: point.toString('base64url', 33), d: privateKey } })
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const claims = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: site })}`
  return `vapid t=${claims}.${sign('sha256', Buffer.from(claims), { key, dsaEncoding: 'ieee-p1363' }).toString('base64url')}, k=${publicKey}`
}

/** Hands a message to the push service of one browser, and returns the status of its answer. */
export async function push(device: Device, message: string, site: string, keys: PushKeys) {
  const { status, body } = await fetch(device.endpoint, {
    method: 'POST',
    headers: { authorization: introduce(device.endpoint, site, keys), 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '43200' }, // half a day: yesterday's alert is of no use
    body: seal(message, device),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(4_000),
  })
  void body?.cancel()
  return status
}

/** What the database answered. A failure names the request and its code, never whose rows they were. */
async function answer<T>(what: string, request: PromiseLike<{ data: T; error: { code: string } | null; status: number }>) {
  const { data, error, status } = await request
  if (error) throw new Failed(`${what} ${error.code}`, status)
  return data
}

type Turn = { who: string; day: string }
const PAGE = 100 // their ids go into an address, which must not grow too long
/** The lenders with alerts turned on whose turn it is now. */
async function whoseTurn(db: Db) {
  // shortcut: looks at every subscriber on each call, move the rule into the database past about 20,000 of them
  const now = Date.now()
  const turns: Turn[] = []
  for (let last = ''; ;) {
    const page = await answer('subscribers', db.from('push_subscriptions').select('owner_id').gt('owner_id', last).order('owner_id').limit(PAGE)) ?? []
    const owners = [...new Set(page.map((row) => row.owner_id))]
    if (!owners.length) return turns
    const [places, days] = await Promise.all([
      answer('places', db.from('lender_profiles').select('owner_id, time_zone').in('owner_id', owners)),
      answer('days', db.from('alert_days').select('owner_id, day').in('owner_id', owners).gte('day', addDays(new Date(now).toISOString().slice(0, 10), -1))),
    ])
    for (const who of owners) {
      const zone = places?.find((row) => row.owner_id === who)?.time_zone ?? 'Asia/Kolkata' // what the database assumes too
      const day = alertDay(zone, (days ?? []).filter((row) => row.owner_id === who).map((row) => row.day), now)
      if (day) turns.push({ who, day })
    }
    last = owners.at(-1)!
  }
}

type Send = (device: Device, message: string) => Promise<number>
const isGone = (status: number) => status === 404 || status === 410
/** One summary of the day to each device of one lender. The day is written down first, so a second run cannot send it again. */
async function tell(db: Db, send: Send, { who, day }: Turn) {
  const { error, status } = await db.from('alert_days').insert({ owner_id: who, day })
  if (status === 409) return // another run was here first
  if (error) throw new Failed(`day ${error.code}`, status)
  let told = false
  try {
    const [devices, raw] = await Promise.all([
      answer('devices', db.from('push_subscriptions').select('id, endpoint, p256dh, auth, language').eq('owner_id', who)),
      answer('book', db.rpc('book_of', { who })),
    ])
    // Nothing may wait between opening a book and writing its texts: the currency it sets is shared by the whole server.
    const book = openBook({ ...(raw as unknown as Raw), agreed: {} })
    const alerts = alertsOf(book)
    const messages = (devices ?? []).flatMap((device) => {
      const lang = device.language as Lang
      const summary = daySummary(lang, alerts, book.today)
      return summary ? [{ device, text: JSON.stringify({ title: translate(lang, 'appName'), ...summary }) }] : []
    })
    const statuses = await Promise.all(messages.map(({ device, text }) => send(device, text).catch(() => 0)))
    told = statuses.some((status) => status >= 200 && status < 300)
    const gone = messages.filter((_, i) => isGone(statuses[i]!)).map(({ device }) => device.id)
    if (gone.length) await answer('gone', db.from('push_subscriptions').delete().in('id', gone))
    const refused = statuses.find((status) => !isGone(status))
    if (!told && refused !== undefined) throw new Failed('push', refused)
  } catch (e) {
    if (!told) await db.from('alert_days').delete().match({ owner_id: who, day }) // nothing reached them, so the next hour may try again
    throw e
  }
}

const BATCH = 10
export type Counts = { served: number; failed: number; left: number }
/** Works through everyone whose turn it is, a few at a time, and stops beginning new ones after so many milliseconds. It counts as it goes. */
export async function sendAlerts(db: Db, send: Send, counts: Counts, limit = 45_000) {
  const start = Date.now()
  const turns = await whoseTurn(db)
  counts.left = turns.length
  for (let i = 0; i < turns.length && Date.now() - start < limit; i += BATCH) {
    await Promise.all(turns.slice(i, i + BATCH).map(async (turn) => {
      try {
        await tell(db, send, turn)
        counts.served++
      } catch (e) {
        counts.failed++
        console.error('Alerts: one lender was skipped:', e instanceof Failed ? `${e.message} ${e.status}` : (e as Error).name)
      }
      counts.left--
    }))
  }
  await db.from('alert_days').delete().lt('day', addDays(new Date(start).toISOString().slice(0, 10), -7)) // no longer needed
}
