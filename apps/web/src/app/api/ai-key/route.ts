import { AiError, complete, seal } from '@/lib/ai'
import { isProvider } from '@/lib/providers'
import { answering, bearer, forUser } from '@/lib/server'

/** Tries a pasted key once, then keeps it encrypted. The key is never sent back. */
export const PUT = answering(async (request) => {
  const db = forUser(request)
  if ((await db.from('ai_keys').select('owner_id').maybeSingle()).error) throw new AiError('aiSignIn', 401)
  const { provider, key } = (await request.json().catch(() => ({}))) as Record<string, unknown>
  if (!isProvider(provider) || typeof key !== 'string' || !/^[\x21-\x7e]{8,400}$/.test(key)) throw new AiError('aiBadKey', 400)
  await complete({ provider, key }, [{ role: 'user', content: 'Reply with OK.' }])
  const owner_id: string = JSON.parse(Buffer.from(bearer(request)!.split('.')[1]!, 'base64url').toString()).sub // the database checks it is really theirs
  const { error } = await db.from('ai_keys').upsert({ owner_id, provider, last4: key.slice(-4), sealed: seal(key, owner_id) })
  if (error) throw new Error(error.message)
  return Response.json({})
})
