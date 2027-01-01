import { createHash, timingSafeEqual } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import { siteOf } from '@/lib/connect'
import { push, sendAlerts, type Counts } from '@/lib/push'
import { asServer, bearer } from '@/lib/server'

export const maxDuration = 60

const digest = (text: string) => createHash('sha256').update(text).digest()

/** Called every hour by the scheduler (infra/alerts.yaml). It also erases what has served its time. It answers with counts only: nothing here may say who uses the app. */
export async function POST(request: Request) {
  const secret = process.env.ALERTS_SECRET
  const publicKey = process.env.PUSH_PUBLIC_KEY, privateKey = process.env.PUSH_PRIVATE_KEY
  if (!secret) return new Response(null, { status: 503 })
  if (!timingSafeEqual(digest(bearer(request) ?? ''), digest(secret))) return new Response(null, { status: 401 })
  const counts: Counts = { served: 0, failed: 0, left: 0 }
  try {
    const site = siteOf(request)
    const db = asServer()
    const tidied = db.rpc('tidy_up').then(({ error }) => { if (error) console.error('Tidying up:', error.message) })
    const sent = publicKey && privateKey && sendAlerts(db, (device, message) => push(device, message, site, { publicKey, privateKey }), counts)
    // Whatever hangs, the answer is given within 50 seconds.
    await Promise.race([Promise.all([tidied, sent]), wait(49_000, undefined, { ref: false })])
    return sent ? Response.json(counts) : new Response(null, { status: 503 })
  } catch (e) {
    console.error('Alerts:', e instanceof Error ? e.message : 'failed')
    return new Response(null, { status: 503 })
  }
}
