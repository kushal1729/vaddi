import { createClient } from '@aws-amplifygen3/backend-client-js'
import type { Database } from '@/db.types'
import { AiError, unseal, type Ai } from './ai'
import type { Db } from './backend'
import { today } from './place'
import { isProvider, providers, type Provider } from './providers'

const connect = (options?: { webTokenProvider: () => string }) =>
  createClient<Database>(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, options)
export const bearer = (request: Request) => /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]

/** A database client with no one signed in. */
export const visitor = () => connect()

/** A database client that acts as the signed-in user, so row-level security applies as it does in the browser. */
export function forUser(request: Request): Db {
  const token = bearer(request)
  if (!token) throw new AiError('aiSignIn', 401)
  return connect({ webTokenProvider: () => token })
}

const DAILY = 40 // the database enforces it too
/** The user's own key if they added one, otherwise the app's Groq key, for Pro users and up to a daily limit. */
export async function aiFor(db: Db, kind: 'question' | 'voice'): Promise<Ai> {
  const signal = AbortSignal.timeout(50_000)
  const [own, pro] = await Promise.all([
    db.from('ai_keys').select('owner_id, provider, sealed').maybeSingle(),
    db.from('pro_requests').select('approved_at').maybeSingle(),
  ])
  if (own.error || pro.error) throw new AiError('aiSignIn', 401)
  if (own.data && isProvider(own.data.provider)) {
    const service: Provider = providers[own.data.provider]
    if (kind === 'question' || service.voice) return { provider: own.data.provider, key: unseal(own.data.sealed, own.data.owner_id), signal }
  }
  if (!pro.data?.approved_at) throw new AiError(kind === 'voice' && own.data ? 'aiNoVoice' : 'aiNeedsAccess', 403)
  if (!process.env.GROQ_API_KEY) throw new AiError('aiNotSetUp', 503)
  for (let attempt = 0; attempt < 3; attempt++) {
    const { count } = await db.from('assistant_usage').select('*', { count: 'exact', head: true }).eq('day', today('Asia/Kolkata')).eq('kind', kind)
    if ((count ?? 0) >= DAILY) throw new AiError('aiDailyLimit', 429)
    const { error } = await db.from('assistant_usage').insert({ kind, n: (count ?? 0) + 1 })
    if (!error) return { provider: 'groq', key: process.env.GROQ_API_KEY, signal } // otherwise another question took this number
  }
  throw new AiError('aiBusy', 429)
}

/** Runs a route and turns what went wrong into a code the page can explain. */
export const answering = (act: (request: Request) => Promise<Response>) => (request: Request) =>
  act(request).catch((e: unknown) => {
    if (e instanceof AiError) return Response.json({ code: e.code }, { status: e.status })
    console.error(e)
    return Response.json({ code: 'aiFailed' }, { status: 500 })
  })
