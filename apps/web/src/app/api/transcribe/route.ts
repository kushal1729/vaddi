import { AiError, transcribe } from '@/lib/ai'
import { isAnswerLanguage } from '@/lib/assistant'
import { answering, forUser, withAi } from '@/lib/server'

export const maxDuration = 60

export const POST = answering(async (request) => {
  const db = forUser(request)
  const lang = new URL(request.url).searchParams.get('lang')
  const type = request.headers.get('content-type') ?? ''
  if (!isAnswerLanguage(lang) || !type.startsWith('audio/') || Number(request.headers.get('content-length')) > 3_000_000) throw new AiError('aiFailed', 400)
  const audio = await request.blob()
  if (!audio.size || audio.size > 3_000_000) throw new AiError('aiFailed', 400)
  const said = await withAi(request, db, 'voice', (ai) => transcribe(ai, new Blob([audio], { type }), lang))
  return Response.json({ text: said.slice(0, 500) })
})
