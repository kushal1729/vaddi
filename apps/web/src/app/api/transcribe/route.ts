import { AiError, transcribe } from '@/lib/ai'
import { isAnswerLanguage } from '@/lib/assistant'
import { showName } from '@/lib/names'
import { aiFor, answering, forUser } from '@/lib/server'

export const maxDuration = 60

export const POST = answering(async (request) => {
  const db = forUser(request)
  const lang = new URL(request.url).searchParams.get('lang')
  const type = request.headers.get('content-type') ?? ''
  if (!isAnswerLanguage(lang) || !type.startsWith('audio/') || Number(request.headers.get('content-length')) > 3_000_000) throw new AiError('aiFailed', 400)
  const audio = await request.blob()
  if (!audio.size || audio.size > 3_000_000) throw new AiError('aiFailed', 400)
  const ai = await aiFor(db, 'voice')
  const { data } = await db.from('borrowers').select('name').order('created_at', { ascending: false }).limit(20)
  const said = await transcribe(ai, new Blob([audio], { type }), lang, `Vaddi, EMI, gold loan, ${(data ?? []).map((b) => showName(b.name)).join(', ')}`.slice(0, 400))
  return Response.json({ text: said.slice(0, 500) })
})
