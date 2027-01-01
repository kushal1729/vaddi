import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import { setTimeout as pause } from 'node:timers/promises'
import type { Key } from '@/i18n'
import { providers, type Provider, type ProviderId } from './providers'

/** Something the person should be told. The code is the name of the message in src/i18n. */
export class AiError extends Error {
  constructor(readonly code: Extract<Key, `ai${string}`>, readonly status = 502) { super(code) }
}
/**
 * The signal ends the whole request: when the person stops it, or before hosting cuts it off at 60 seconds, so that they get our message.
 * `tokens` adds up what the service says each reply cost.
 */
export type Ai = { provider: ProviderId; key: string; signal?: AbortSignal; tokens?: number }
export type Message = { role: 'system' | 'user' | 'assistant' | 'tool'; content?: string | null; tool_call_id?: string; tool_calls?: { id: string; type: 'function'; function: { name: string; arguments: string } }[] }

/** In development, the key "local-<port>" stands for a pretend service on this computer, used by the browser tests. */
function base({ provider, key }: Ai) {
  const local = process.env.NODE_ENV === 'development' && /^local-(\d+)/.exec(key)
  return local ? `http://127.0.0.1:${local[1]}` : providers[provider].url
}
const send = (ai: Ai, path: string, init: RequestInit) =>
  fetch(base(ai) + path, { ...init, method: 'POST', headers: { authorization: `Bearer ${ai.key}`, ...init.headers }, signal: AbortSignal.any([AbortSignal.timeout(20_000), ...(ai.signal ? [ai.signal] : [])]), cache: 'no-store' })
    .catch((e) => { console.error(`${ai.provider} did not answer:`, e.name); return null })

/** One reply from the first model that can give it. */
export async function complete(ai: Ai, messages: Message[], extra: object = {}, mayWait = true): Promise<Message> {
  const { models, settings }: Provider = providers[ai.provider]
  let busy = false
  let wait = Infinity // seconds until the first model is free again
  for (const model of models) {
    const answer = await send(ai, '/chat/completions', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model, messages, ...settings, ...extra }) })
    if (answer?.ok) {
      const body = await answer.json().catch(() => null)
      const used = body?.usage?.total_tokens
      if (Number.isSafeInteger(used) && used > 0) ai.tokens = (ai.tokens ?? 0) + used
      const message = body?.choices?.[0]?.message
      if (message?.content || message?.tool_calls?.length) return message
      console.error(`${ai.provider} ${model}: empty reply`)
      continue
    }
    if (!answer) continue
    if (answer.status === 401 || answer.status === 403) throw new AiError('aiBadKey', 400)
    if (answer.status === 429) {
      busy = true
      wait = Math.min(wait, Number(answer.headers.get('retry-after')) || Infinity)
    }
    // Its error text can quote the request, so only its code is logged.
    const { error } = await answer.json().catch(() => ({}))
    if (/api.?key/i.test(error?.message ?? '') && answer.status === 400) throw new AiError('aiBadKey', 400) // Gemini's answer to a wrong key
    console.error(`${ai.provider} ${model}: ${answer.status} ${error?.code ?? error?.type ?? ''}`)
  }
  // A free plan is often full for only a few seconds. Waiting once is better than asking the person to try again.
  if (mayWait && wait <= 15 && await pause(wait * 1000, true, { signal: ai.signal }).catch(() => false)) return complete(ai, messages, extra, false)
  throw busy ? new AiError('aiBusy', 429) : new AiError('aiFailed')
}

/** Speech to text. */
export async function transcribe(ai: Ai, audio: Blob, language: string): Promise<string> {
  const { voice }: Provider = providers[ai.provider]
  const form = new FormData()
  form.set('file', audio, `question.${/mp4|ogg|wav/.exec(audio.type)?.[0] ?? 'webm'}`)
  form.set('model', voice!)
  form.set(ai.provider === 'chatgpt' ? 'languages[]' : 'language', language) // OpenAI's newest model renamed it
  form.set('prompt', 'Vaddi, EMI, gold loan, lakh, crore') // words of the trade it might not expect; never anyone's name
  const answer = await send(ai, '/audio/transcriptions', { body: form })
  if (answer?.status === 401 || answer?.status === 403) throw new AiError('aiBadKey', 400)
  if (answer?.status === 429) throw new AiError('aiBusy', 429)
  if (!answer?.ok) throw new AiError('aiFailed')
  return String((await answer.json()).text ?? '').trim()
}

function secret() {
  const value = process.env.AI_KEY_SECRET
  if (!value || value.length < 32) throw new AiError('aiNotSetUp', 503)
  return createHash('sha256').update(value).digest()
}
/** Encrypts a key so that only this server can read it, and only as this owner's. */
export function seal(key: string, owner: string) {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secret(), iv).setAAD(Buffer.from(owner))
  const body = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
}
export function unseal(sealed: string, owner: string) {
  const bytes = Buffer.from(sealed, 'base64')
  const cipher = createDecipheriv('aes-256-gcm', secret(), bytes.subarray(0, 12)).setAAD(Buffer.from(owner)).setAuthTag(bytes.subarray(12, 28))
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8')
}
