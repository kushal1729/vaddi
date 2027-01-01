import { randomUUID } from 'node:crypto'
import { AiError } from '@/lib/ai'
import { ask, isAnswerLanguage } from '@/lib/assistant'
import { loadRaw } from '@/lib/backend'
import { answering, bodyOf, forUser, withAi } from '@/lib/server'

export const maxDuration = 60

export const POST = answering(async (request) => {
  const db = forUser(request)
  const { question, chatId, lang } = await bodyOf(request)
  if (typeof question !== 'string' || !question.trim() || question.length > 500 || !isAnswerLanguage(lang) || (chatId !== undefined && typeof chatId !== 'string')) throw new AiError('aiFailed', 400)
  const { drafts, ...reply } = await withAi(request, db, 'question', async (ai) => {
    const [raw, before] = await Promise.all([
      loadRaw(db),
      chatId ? db.from('assistant_answers').select('question, answer, checked').eq('chat_id', chatId).order('id', { ascending: false }).limit(3) : null,
    ])
    return ask(ai, raw, { question: question.trim(), earlier: (before?.data ?? []).reverse(), lang })
  })

  const chat_id = chatId ?? randomUUID()
  const started = chatId ? null : await db.from('assistant_chats').insert({ id: chat_id, title: question.trim() })
  const saved = started?.error ? started : await db.from('assistant_answers').insert({ chat_id, question: question.trim(), ...reply })
  if (saved.error) console.error('Answer not saved:', saved.error.message)
  return Response.json({ ...reply, drafts, chatId: saved.error ? null : chat_id }) // a payment to check is not kept with the chat, or it could be saved twice
})
