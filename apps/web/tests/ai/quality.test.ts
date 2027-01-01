import { setTimeout as pause } from 'node:timers/promises'
import { expect, it } from 'vitest'
import { AiError } from '@/lib/ai'
import { ask } from '@/lib/assistant'
import { numbersIn } from '@/lib/calculator'
import { madeUp, today } from './book'
import { questions } from './questions'

/*
 * Asks the real AI. Only with a key, so never in CI:
 *   node --env-file=apps/web/.env.local node_modules/vitest/vitest.mjs run apps/web/tests/ai
 * QUESTIONS=0,7,13 asks only those. Groq's free plan allows about 10 requests a minute, and each question takes two or three.
 */
const key = process.env.GROQ_API_KEY
const wanted = process.env.QUESTIONS?.split(',').map(Number)

it.runIf(key).for(questions.map((question, i) => ({ i, ...question })).filter(({ i }) => !wanted || wanted.includes(i)))('$i $ask', { timeout: 200_000 }, async ({ i, ...q }) => {
  const once = () => ask({ provider: 'groq', key: key! }, madeUp, { question: q.ask, earlier: [], lang: q.lang ?? 'en', today })
  const reply = await once().catch(async (e) => {
    if (!(e instanceof AiError) || e.code !== 'aiBusy') throw e
    await pause(61_000)
    return once()
  })
  process.stdout.write(`\n${i} ${q.ask}\n${reply.answer}\n${JSON.stringify([reply.steps.map((s) => s.sum ?? s.tool), reply.checked, reply.drafts])}\n`)
  const answer = reply.answer.replaceAll('’', "'"), found = numbersIn(answer)
  expect(reply.checked, `figures not in the book: ${answer}`).toBe(true)
  for (const value of q.says ?? []) expect(found.some((n) => Math.abs(n.value - value) <= n.slack + 1e-9), `${value} in: ${answer}`).toBe(true)
  for (const value of q.neverSays ?? []) expect(found.map((n) => n.value), answer).not.toContain(value)
  for (const name of q.names ?? []) expect(answer).toContain(name)
  if (q.must) expect(answer).toMatch(q.must)
  if (q.never) expect(answer).not.toMatch(q.never)
  if (q.drafts) expect(reply.drafts).toMatchObject(q.drafts)
  expect(answer).not.toMatch(/\b[PB]\d+\b/) // codes mean nothing to people
  await pause(8000)
})
