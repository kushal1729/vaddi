import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AiError, seal, unseal, type Message } from './ai'
import { ask, unsupported } from './assistant'
import { sampleBook } from './sample-book'

const book = sampleBook()
const sent: { model: string; messages: Message[]; tool_choice: string }[] = []
/** Plays the AI service: each item is one answer, in order. */
function service(...answers: (object | number)[]) {
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string))
    const next = answers.shift()
    if (typeof next === 'number') return Response.json({ error: { code: 'x', message: 'Invalid' } }, { status: next })
    return Response.json({ choices: [{ message: { role: 'assistant', ...next } }] })
  })
}
const uses = (name: string, args: object | string) => ({ tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } }] })
const question = { question: 'When do I come to zero?', earlier: [], lang: 'en' as const }
const groq = { provider: 'groq' as const, key: 'k' }

beforeEach(() => { sent.length = 0; vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

it('lets the AI use a tool, then answers with its figures', async () => {
  service(uses('look_ahead', {}), { content: 'You come to zero in **28 months**, by July 2028.' })
  expect(await ask(groq, book, question)).toEqual({ answer: 'You come to zero in 28 months, by July 2028.', steps: [{ tool: 'look_ahead' }], checked: true })
  expect(sent[1]!.messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'c1', content: expect.stringContaining('"months_to_zero":28') })
})

it('sends a made-up figure back once, and marks the answer if it stays', async () => {
  service({ content: 'You keep ₹9,999 a month.' }, { content: 'You keep ₹7,250 a month.' })
  expect(await ask(groq, book, question)).toMatchObject({ answer: 'You keep ₹7,250 a month.', checked: true })
  expect(sent[1]!.messages.at(-1)!.content).toContain('₹9,999')
  service({ content: 'You keep ₹9,999.' }, { content: 'You keep ₹9,999.' })
  expect(await ask(groq, book, question)).toMatchObject({ checked: false })
})

it('does not trust a figure because an unchecked answer said it before', async () => {
  const before = { question: 'What do I keep?', answer: 'You keep ₹9,999.' }
  service({ content: 'As I said, ₹9,999.' })
  expect(await ask(groq, book, { ...question, earlier: [{ ...before, checked: true }] })).toMatchObject({ checked: true })
  service({ content: 'As I said, ₹9,999.' }, { content: 'As I said, ₹9,999.' })
  expect(await ask(groq, book, { ...question, earlier: [{ ...before, checked: false }] })).toMatchObject({ checked: false })
})

it('gives up when the time for the whole request is over', async () => {
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => { init.signal!.throwIfAborted(); return Response.json({}) })
  await expect(ask({ ...groq, signal: AbortSignal.abort() }, book, question)).rejects.toMatchObject({ code: 'aiFailed' })
})

it('shows the sum it calculated, and survives a tool call it cannot read', async () => {
  service(uses('calculate', '{broken'), uses('calculate', { expression: '200000 / 7250' }), { content: 'About 27.6 months.' })
  expect(await ask(groq, book, question)).toMatchObject({ steps: [{ tool: 'calculate', sum: '200000 / 7250 = 27.59' }], checked: true })
})

it('moves to the second model when the first is busy, and says so when both are', async () => {
  service(429, { content: 'Fine.' })
  expect(await ask(groq, book, question)).toMatchObject({ answer: 'Fine.' })
  expect(sent.map((s) => s.model)).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-20b'])
  service(429, 429)
  await expect(ask(groq, book, question)).rejects.toMatchObject({ code: 'aiBusy' })
  service(401)
  await expect(ask(groq, book, question)).rejects.toMatchObject({ code: 'aiBadKey' })
})

it('stops an AI that never stops calling tools', async () => {
  service(...Array.from({ length: 9 }, () => uses('look_ahead', {})))
  await expect(ask(groq, book, question)).rejects.toBeInstanceOf(AiError)
  expect(sent).toHaveLength(6)
  expect(sent.at(-1)!.tool_choice).toBe('none')
})

it('reads figures as people write them', () => {
  const known = ['{"net":"-₹1,97,500","months":27.59,"by":"2028-07"}']
  for (const fine of ['₹1,97,500 short', '₹1.98 lakh short', '₹2 lakh short', 'about 28 months', '27.6 months', 'by July 2028', '2 ways', '౨౮ నెలలు', '२८ महीने', '₹1.98 లక్షలు']) expect(unsupported(fine, known), fine).toEqual([])
  for (const wrong of ['₹1,97,600', '29 months', '₹3 lakh', '₹5', '౨౯ నెలలు', '27.7 months']) expect(unsupported(wrong, known), wrong).toHaveLength(1)
})

it('keeps a pasted key readable only by this server, for its owner', () => {
  vi.stubEnv('AI_KEY_SECRET', 's'.repeat(32))
  const sealed = seal('gsk_example', 'asha')
  expect(sealed).not.toContain('gsk_example')
  expect(unseal(sealed, 'asha')).toBe('gsk_example')
  expect(() => unseal(sealed, 'ravi')).toThrow()
  vi.stubEnv('AI_KEY_SECRET', 't'.repeat(32))
  expect(() => unseal(sealed, 'asha')).toThrow()
  vi.stubEnv('AI_KEY_SECRET', '')
  expect(() => seal('x', 'asha')).toThrow('aiNotSetUp')
})
