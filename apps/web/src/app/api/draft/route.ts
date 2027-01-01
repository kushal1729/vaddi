import { AiError } from '@/lib/ai'
import { understandPayment } from '@/lib/assistant'
import { loadRaw } from '@/lib/backend'
import { answering, bodyOf, forUser, withAi } from '@/lib/server'

export const maxDuration = 60

/** "Ravi paid 5,000 today" becomes a payment to check. It saves nothing: the person does. */
export const POST = answering(async (request) => {
  const db = forUser(request)
  const { words } = await bodyOf(request)
  if (typeof words !== 'string' || !words.trim() || words.length > 500) throw new AiError('aiFailed', 400)
  const drafts = await withAi(request, db, 'question', async (ai) => understandPayment(ai, await loadRaw(db), { words: words.trim() }))
  return Response.json({ drafts })
})
