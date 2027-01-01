import { createServerAdmin, defaultChainCredentialsProvider } from '@aws-amplifygen3/auth-js/server'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import type { Database } from '@/db.types'
import { AiError, unseal, type Ai } from './ai'
import type { Db } from './backend'
import { today } from './place'
import { isProvider, providers, type Provider, type ProviderId } from './providers'
import { mayAsk } from './terms'

const connect = (options?: { webTokenProvider: () => string }) =>
  createClient<Database>(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, options)
/** What was sent as JSON, whatever it is: every field still has to be checked. */
export const bodyOf = async (request: Request): Promise<Record<string, unknown>> => (await request.json().catch(() => null)) ?? {}
export const bearer = (request: Request) => /^Bearer (\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]

/** A database client with no one signed in. */
export const visitor = () => connect()

/** The server itself, which row-level security does not hold back. Only for what no signed-in person may do on their own. */
export const asServer = () => createClient<Database>(process.env.AMPLIFY_BACKEND_URL!, { awsCredentialsProvider: defaultChainCredentialsProvider('vaddi') })
/** Everyone's sign-in accounts. */
export const accounts = () => createServerAdmin({ baseUrl: `${process.env.AMPLIFY_BACKEND_URL!}/auth` })

/** Checks a password by signing in with it. The caller must never say more than "wrong" until it was right. */
export async function tryPassword(email: string, password: string): Promise<{ status: number; code?: string; userId?: string; session?: string }> {
  const url = process.env.AMPLIFY_BACKEND_URL!
  const answer = await fetch(`${url}/auth/sign-in/email`, {
    method: 'POST',
    headers: { apikey: process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!, 'content-type': 'application/json', origin: new URL(url).origin },
    body: JSON.stringify({ email, password }),
    cache: 'no-store',
  })
  const body = await answer.json().catch(() => ({}))
  return { status: answer.status, code: body.code, userId: body.user?.id, session: body.token }
}

/** A database client that acts as the signed-in user, so row-level security applies as it does in the browser. */
export function forUser(request: Request): Db {
  const token = bearer(request)
  if (!token) throw new AiError('aiSignIn', 401)
  return connect({ webTokenProvider: () => token })
}

const DAILY = { question: 40, voice: 40, own: 200 } // the database enforces them too
/** Counts one more use today, or refuses it. Gives back what was counted. */
async function count(db: Db, kind: keyof typeof DAILY) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { count } = await db.from('assistant_usage').select('*', { count: 'exact', head: true }).eq('day', today('Asia/Kolkata')).eq('kind', kind)
    if ((count ?? 0) >= DAILY[kind]) throw new AiError(kind === 'own' ? 'aiOwnLimit' : 'aiDailyLimit', 429)
    const { data } = await db.from('assistant_usage').insert({ kind, n: (count ?? 0) + 1 }).select('owner_id, day, kind, n').single()
    if (data) return data // otherwise another question took this number
  }
  throw new AiError('aiBusy', 429)
}

/** Lets an AI do one piece of work for the person, and writes down how much of it that took. */
export async function withAi<T>(request: Request, db: Db, kind: 'question' | 'voice', work: (ai: Ai) => Promise<T>): Promise<T> {
  const [ai, counted] = await aiFor(request, db, kind)
  const done = await work(ai)
  const { error } = await asServer().from('assistant_usage').update({ tokens: ai.tokens ?? 0 }).match(counted)
  if (error) console.error('Use of the AI not written down:', error.message)
  return done
}

/**
 * The user's own key if they added one, otherwise the app's Groq key, for Pro users and up to a daily limit.
 * Either way, only once they agreed that this company may see their questions.
 */
async function aiFor(request: Request, db: Db, kind: 'question' | 'voice'): Promise<[Ai, Awaited<ReturnType<typeof count>>]> {
  const signal = AbortSignal.any([AbortSignal.timeout(50_000), request.signal])
  const [own, pro, said] = await Promise.all([
    db.from('ai_keys').select('owner_id, provider, sealed').maybeSingle(),
    db.from('pro_requests').select('approved_at').maybeSingle(),
    db.from('consents').select('version, given').eq('topic', 'ai').order('id', { ascending: false }).limit(20),
  ])
  if (own.error || pro.error || said.error) throw new AiError('aiSignIn', 401)
  const agreed = (to: ProviderId) => { if (!mayAsk(said.data, to)) throw new AiError('aiNeedsConsent', 403) }
  if (own.data && isProvider(own.data.provider)) {
    const service: Provider = providers[own.data.provider]
    if (kind === 'question' || service.voice) {
      agreed(own.data.provider)
      const counted = await count(db, 'own')
      return [{ provider: own.data.provider, key: unseal(own.data.sealed, own.data.owner_id), signal }, counted]
    }
  }
  if (!pro.data?.approved_at) throw new AiError(kind === 'voice' && own.data ? 'aiNoVoice' : 'aiNeedsAccess', 403)
  if (!process.env.GROQ_API_KEY) throw new AiError('aiNotSetUp', 503)
  agreed('groq')
  const counted = await count(db, kind)
  return [{ provider: 'groq', key: process.env.GROQ_API_KEY, signal }, counted]
}

/** Runs a route and turns what went wrong into a code the page can explain. */
export const answering = (act: (request: Request) => Promise<Response>) => (request: Request) =>
  act(request).catch((e: unknown) => {
    if (e instanceof AiError) return Response.json({ code: e.code }, { status: e.status })
    console.error(e)
    return Response.json({ code: 'aiFailed' }, { status: 500 })
  })
