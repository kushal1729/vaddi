import { createPublicKey, verify } from 'node:crypto'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/alerts/route'
import type { Raw } from './book'
import { introduce, seal, sendAlerts, type Counts } from './push'
import { bankRow, lentRow, person, rawBook } from './sample-book'

// The example of RFC 8291, section 5 and appendix A.
const example = {
  salt: 'DGv6ra1nlYgDCS1FRnbzlw', privateKey: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw', publicKey: 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  to: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' },
  sealed: 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
}
const bytes = (text: string) => Buffer.from(text, 'base64url')
const keys = { publicKey: example.publicKey, privateKey: example.privateKey }

it('seals a message exactly as the standard’s own example does', () => {
  expect(seal('When I grow up, I want to be a watermelon', example.to, bytes(example.salt), bytes(example.privateKey)).toString('base64url')).toBe(example.sealed)
  expect(seal('x', example.to)).not.toEqual(seal('x', example.to)) // a new key each time
})

it('signs who is sending, for that push service only', () => {
  const [, token, key] = /^vapid t=(.+), k=(.+)$/.exec(introduce('https://fcm.googleapis.com/fcm/send/abc', 'https://vaddi.example', keys))!
  const [head, claims, signature] = token!.split('.') as [string, string, string]
  expect(key).toBe(keys.publicKey)
  expect(JSON.parse(bytes(head).toString())).toEqual({ typ: 'JWT', alg: 'ES256' })
  const { aud, exp, sub } = JSON.parse(bytes(claims).toString())
  expect([aud, sub]).toEqual(['https://fcm.googleapis.com', 'https://vaddi.example'])
  expect(exp - Date.now() / 1000).toBeLessThan(24 * 3600)
  const point = bytes(keys.publicKey)
  const reader = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.toString('base64url', 1, 33), y: point.toString('base64url', 33) } })
  expect(verify('sha256', Buffer.from(`${head}.${claims}`), { key: reader, dsaEncoding: 'ieee-p1363' }, bytes(signature))).toBe(true)
})

type Row = Record<string, string>
type Tables = { push_subscriptions: Row[]; lender_profiles: Row[]; alert_days: Row[] }
/** As much of the database client as the job uses. */
function pretendDatabase(tables: Tables, books: Record<string, Raw>) {
  const from = (name: keyof Tables) => {
    let found = [...tables[name]]
    let act = () => {}
    const keep = (test: (row: Row) => boolean) => { found = found.filter(test); return ask }
    const ask = {
      select: () => ask,
      order: (column: string) => { found.sort((a, b) => a[column]!.localeCompare(b[column]!)); return ask },
      limit: (count: number) => { found = found.slice(0, count); return ask },
      gt: (column: string, value: string) => keep((row) => row[column]! > value),
      gte: (column: string, value: string) => keep((row) => row[column]! >= value),
      lt: (column: string, value: string) => keep((row) => row[column]! < value),
      eq: (column: string, value: string) => keep((row) => row[column] === value),
      in: (column: string, values: string[]) => keep((row) => values.includes(row[column]!)),
      match: (wanted: Row) => keep((row) => Object.entries(wanted).every(([column, value]) => row[column] === value)),
      delete: () => { act = () => { tables[name] = tables[name].filter((row) => !found.includes(row)) }; return ask },
      insert: (row: Row) => {
        const taken = tables[name].some((old) => old.owner_id === row.owner_id && old.day === row.day)
        if (!taken) tables[name].push(row)
        return Promise.resolve({ data: null, error: taken ? { code: '23505' } : null, status: taken ? 409 : 201 })
      },
      then: (done: (answer: object) => void) => { act(); done({ data: found, error: null, status: 200 }) },
    }
    return ask
  }
  const rpc = (name: string, { who } = { who: '' }) => Promise.resolve(name === 'tidy_up' ? { data: tidied.push(name), error: null, status: 204 } : books[who] ? { data: books[who], error: null, status: 200 } : { data: null, error: { code: '57014' }, status: 500 })
  return { from, rpc } as never
}
const lateBook = (time_zone: string): Raw => rawBook({
  borrowers: [person('a', { name: 'ravi' }), person('b', { name: 'lakshmi' })],
  loans: [lentRow('l1', 'a', { number: 1 }), lentRow('l2', 'b', { number: 2 })],
  bankLoans: [bankRow('gold', { bank_name: 'City Bank', start_date: '2026-02-12', first_due_on: '2026-03-12' })],
  lender: { owner_id: 'me', country: 'IN', time_zone, broken_month: 'days', business: null, phone: null, address: null, licence_no: null, licence_until: null, most_vaddi: null, updated_at: '' },
})
const device = (owner_id: string, id: string, language = 'en'): Row => ({ id, owner_id, endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, ...example.to, language })
const start = (): Counts => ({ served: 0, failed: 0, left: 0 })

let tables: Tables, books: Record<string, Raw>
const tidied: string[] = []
const log = vi.spyOn(console, 'error').mockImplementation(() => {})
beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-03-10T04:00:00Z'), toFake: ['Date'] }) // half past nine in Kolkata, midnight in New York
  log.mockClear()
  tables = {
    push_subscriptions: [device('asha', 'phone'), device('asha', 'laptop', 'te'), device('ben', 'ben-phone'), device('new', 'new-phone')],
    lender_profiles: [{ owner_id: 'asha', time_zone: 'Asia/Kolkata' }, { owner_id: 'ben', time_zone: 'America/New_York' }],
    alert_days: [{ owner_id: 'asha', day: '2026-03-09' }, { owner_id: 'asha', day: '2026-02-01' }],
  }
  books = { asha: lateBook('Asia/Kolkata'), ben: lateBook('America/New_York'), new: rawBook() }
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it('tells each lender once a day, on all their devices, and names nobody', async () => {
  const sent: Record<string, { title: string; body: string; url: string }> = {}
  const db = pretendDatabase(tables, books)
  const send = async ({ id }: { id: string }, message: string) => { sent[id] = JSON.parse(message); return 201 }
  const first = start()
  await sendAlerts(db, send, first)
  expect(first).toEqual({ served: 2, failed: 0, left: 0 }) // a new lender without a single loan has nothing to be told, and is done for today
  expect(Object.keys(sent)).toEqual(['phone', 'laptop'])
  expect(sent.phone).toEqual({ title: 'Vaddi', body: '2 to collect, ₹4,000. 1 to pay, ₹875.', url: '/collect' })
  expect(sent.laptop!.body).toMatch(/వసూలు.*₹4,000/)
  expect(JSON.stringify(sent)).not.toMatch(/ravi|lakshmi|city/i)
  expect(tables.alert_days).toEqual([{ owner_id: 'asha', day: '2026-03-09' }, { owner_id: 'asha', day: '2026-03-10' }, { owner_id: 'new', day: '2026-03-10' }])

  delete sent.phone
  vi.setSystemTime(Date.parse('2026-03-10T14:00:00Z')) // an hour later or ten: nobody twice. Now it is morning in New York.
  const second = start()
  await sendAlerts(db, send, second)
  expect(second).toEqual({ served: 1, failed: 0, left: 0 })
  expect(Object.keys(sent)).toEqual(['laptop', 'ben-phone'])
})

it('forgets browsers that are gone, and tries again in the next hour when nothing got through', async () => {
  const answers: Record<string, number> = { phone: 410, laptop: 201, 'new-phone': 201 }
  const db = pretendDatabase(tables, books)
  const send = async ({ id }: { id: string }) => answers[id]!
  await sendAlerts(db, send, start())
  expect(tables.push_subscriptions.map(({ id }) => id)).toEqual(['laptop', 'ben-phone', 'new-phone'])

  tables.alert_days = []
  answers.laptop = 503
  delete books.new // its book does not open
  const failed = start()
  await sendAlerts(db, send, failed)
  expect(failed).toEqual({ served: 0, failed: 2, left: 0 })
  expect(tables.alert_days).toEqual([])
  expect(log.mock.calls.map((call) => call.at(-1)).sort()).toEqual(['book 57014 500', 'push 503']) // why, and nothing about whom
  answers.laptop = 201
  const again = start()
  await sendAlerts(db, send, again)
  expect(again).toEqual({ served: 1, failed: 1, left: 0 })
})

it('stops beginning new ones when time is up, and says how many are left', async () => {
  const counts = start()
  await sendAlerts(pretendDatabase(tables, books), async () => 201, counts, 0)
  expect(counts).toEqual({ served: 0, failed: 0, left: 2 })
  expect(tables.alert_days).toHaveLength(1) // only the old row is gone
})

const made = vi.hoisted(() => ({ client: undefined as unknown }))
vi.mock('@aws-amplifygen3/backend-client-js', () => ({ createClient: () => made.client }))
it('answers only the scheduler, with counts and nothing else', async () => {
  const call = (authorization?: string) => POST(new Request('http://localhost:3000/api/alerts', { method: 'POST', headers: authorization ? { authorization } : {} }))
  vi.stubEnv('ALERTS_SECRET', '')
  expect((await call('Bearer ')).status).toBe(503)
  vi.stubEnv('ALERTS_SECRET', 'a-long-secret')
  for (const wrong of [undefined, 'Bearer a-long-secre', 'Bearer a-long-secret-', 'Basic a-long-secret', 'a-long-secret']) expect((await call(wrong)).status).toBe(401)
  vi.stubEnv('PUSH_PUBLIC_KEY', '')
  made.client = pretendDatabase(tables, books)
  expect((await call('Bearer a-long-secret')).status).toBe(503)
  expect(tidied).toHaveLength(1) // old things are erased even where alerts are not set up
  vi.stubEnv('PUSH_PUBLIC_KEY', keys.publicKey)
  vi.stubEnv('PUSH_PRIVATE_KEY', keys.privateKey)

  made.client = pretendDatabase(tables, books)
  const pushed = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => new Response(null, { status: 201 }))
  vi.stubGlobal('fetch', pushed)
  const answer = await call('Bearer a-long-secret')
  expect([answer.status, await answer.json()]).toEqual([200, { served: 2, failed: 0, left: 0 }])
  expect(pushed.mock.calls.map(([url]) => url)).toEqual(['https://fcm.googleapis.com/fcm/send/phone', 'https://fcm.googleapis.com/fcm/send/laptop'])
  expect(pushed.mock.calls[0]![1]).toMatchObject({ method: 'POST', redirect: 'error', headers: { 'content-encoding': 'aes128gcm', authorization: expect.stringMatching(/^vapid t=/) } })
  expect(await (await call('Bearer a-long-secret')).json()).toEqual({ served: 0, failed: 0, left: 0 })
  expect(pushed).toHaveBeenCalledTimes(2)

  made.client = { from: () => { throw new Error('no database') } }
  expect((await call('Bearer a-long-secret')).status).toBe(503)
})
