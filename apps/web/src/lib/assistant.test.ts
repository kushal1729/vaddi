import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AiError, seal, unseal, type Message } from './ai'
import { ask, inDigits, understandPayment, unsupported } from './assistant'
import { sampleRaw } from './sample-book'

const raw = sampleRaw()
const today = '2026-03-15'
const sent: { model: string; messages: Message[]; tool_choice: string }[] = []
/** Plays the AI service: each item is one answer, in order. */
function service(...answers: (object | number | Response)[]) {
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => {
    sent.push(JSON.parse(init.body as string))
    const next = answers.shift()
    if (next instanceof Response) return next
    if (typeof next === 'number') return Response.json({ error: { code: 'x', message: 'Invalid' } }, { status: next })
    return Response.json({ choices: [{ message: { role: 'assistant', ...next } }] })
  })
}
const uses = (name: string, args: object | string) => ({ tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } }] })
const question = { question: 'When do I come to zero?', earlier: [], lang: 'en' as const, today }
const groq = { provider: 'groq' as const, key: 'k' }

beforeEach(() => { sent.length = 0; vi.spyOn(console, 'error').mockImplementation(() => {}) })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

it('lets the AI use a tool, then answers with its figures', async () => {
  service(uses('look_ahead', {}), { content: 'You come to zero in **28 months**, by July 2028.' })
  expect(await ask(groq, raw, question)).toEqual({ answer: 'You come to zero in 28 months, by July 2028.', steps: [{ tool: 'look_ahead' }], checked: true, drafts: [] })
  expect(sent[1]!.messages.at(-1)).toMatchObject({ role: 'tool', tool_call_id: 'c1', content: expect.stringContaining('"months_to_zero":28') })
})

it('sends a made-up figure back once, and marks the answer if it stays', async () => {
  service({ content: 'You keep ₹9,999 a month.' }, { content: 'You keep ₹7,250 a month.' })
  expect(await ask(groq, raw, question)).toMatchObject({ answer: 'You keep ₹7,250 a month.', checked: true })
  expect(sent[1]!.messages.at(-1)!.content).toContain('₹9,999')
  service({ content: 'You keep ₹9,999.' }, { content: 'You keep ₹9,999.' })
  expect(await ask(groq, raw, question)).toMatchObject({ checked: false })
})

it('does not trust a figure because an unchecked answer said it before', async () => {
  const before = { question: 'What do I keep?', answer: 'You keep ₹9,999.' }
  service({ content: 'As I said, ₹9,999.' })
  expect(await ask(groq, raw, { ...question, earlier: [{ ...before, checked: true }] })).toMatchObject({ checked: true })
  service({ content: 'As I said, ₹9,999.' }, { content: 'As I said, ₹9,999.' })
  expect(await ask(groq, raw, { ...question, earlier: [{ ...before, checked: false }] })).toMatchObject({ checked: false })
})

it('gives up when the time for the whole request is over', async () => {
  vi.stubGlobal('fetch', async (_: string, init: RequestInit) => { init.signal!.throwIfAborted(); return Response.json({}) })
  await expect(ask({ ...groq, signal: AbortSignal.abort() }, raw, question)).rejects.toMatchObject({ code: 'aiFailed' })
})

it('shows the sum it calculated, and survives a tool call it cannot read', async () => {
  service(uses('calculate', '{broken'), uses('calculate', { expression: '200000 / 7250' }), { content: 'About 27.6 months.' })
  expect(await ask(groq, raw, question)).toMatchObject({ steps: [{ tool: 'calculate', sum: '200000 / 7250 = 27.59' }], checked: true })
})

it('does not let the figures of the whole book pass as those of one person', async () => {
  const about = { ...question, question: 'What does Lakshmi owe?' }
  service({ content: 'P2 owes ₹8,00,000.' }, uses('find_loans', { side: 'lent', who: 'P2' }), { content: 'P2 owes ₹2,00,000.' })
  expect(await ask(groq, raw, about)).toMatchObject({ answer: 'Lakshmi owes ₹2,00,000.', steps: [{ tool: 'find_loans' }], checked: true })
  expect(sent[1]!.messages.at(-1)!.content).toContain('everyone together')
  service({ content: 'P2 owes ₹8,00,000.' }, { content: 'P2 owes ₹8,00,000.' })
  expect(await ask(groq, raw, about)).toMatchObject({ checked: false })
  service({ content: 'That is your decision.' }) // no figure, nothing to look up
  expect(await ask(groq, raw, about)).toMatchObject({ checked: true })
})

it('moves to the second model when the first is busy, and says so when both are', async () => {
  service(429, { content: 'Fine.' })
  expect(await ask(groq, raw, question)).toMatchObject({ answer: 'Fine.' })
  expect(sent.map((s) => s.model)).toEqual(['openai/gpt-oss-120b', 'openai/gpt-oss-20b'])
  service(429, 429)
  await expect(ask(groq, raw, question)).rejects.toMatchObject({ code: 'aiBusy' })
  service(401)
  await expect(ask(groq, raw, question)).rejects.toMatchObject({ code: 'aiBadKey' })
})

it('waits once when the free plan is full for a few seconds, and not for longer', async () => {
  const full = (seconds: string) => new Response('{}', { status: 429, headers: { 'retry-after': seconds } })
  service(full('0.05'), full('600'), { content: 'Fine.' })
  expect(await ask(groq, raw, question)).toMatchObject({ answer: 'Fine.' })
  service(full('0.05'), full('0.05'), full('0.05'), full('0.05'))
  await expect(ask(groq, raw, question)).rejects.toMatchObject({ code: 'aiBusy' })
  service(full('600'), full('600'))
  await expect(ask(groq, raw, question)).rejects.toMatchObject({ code: 'aiBusy' })
})

it('sends codes instead of names, and puts the names back in the answer', async () => {
  const people = raw.borrowers.map((b, i) => ({ ...b, phone: `+91987654321${i}`, place: `Secretpur${i}`, notes: `Owes my uncle ${i}` }))
  const names = [...people.flatMap((b) => [b.name, b.phone, b.place, b.notes]), ...raw.bankLoans.map((b) => b.bank_name)]
  const [first] = people
  service(uses('find_loans', { side: 'lent' }), uses('repayment_record', { who: first!.name }), { content: 'P1 owes the most.' })
  const { answer } = await ask(groq, { ...raw, borrowers: people }, { ...question, question: `What does ${first!.name} of ${first!.place} owe?`, earlier: [{ question: `Who is ${first!.name}?`, answer: `${first!.name} is late.`, checked: true }] })
  expect(sent).toHaveLength(3)
  const out = JSON.stringify(sent.map(({ messages }) => messages.filter((m) => !m.tool_calls))).toLowerCase()
  for (const name of names) expect(out, name).not.toContain(name.toLowerCase())
  expect(answer).not.toContain('P1')
})

it('asks for a rewrite when the names of tools or fields leak into the answer', async () => {
  service({ content: 'By months_to_zero it is soon.' }, { content: 'It is soon.' })
  expect(await ask(groq, raw, question)).toMatchObject({ answer: 'It is soon.' })
  expect(sent[1]!.messages.at(-1)!.content).toContain('months_to_zero')
})

it('turns "someone paid" into a payment to check, never into an entry', async () => {
  const loan = raw.loans.find((l) => raw.loans.filter((other) => other.borrower_id === l.borrower_id).length === 1)!
  const { name } = raw.borrowers.find((b) => b.id === loan.borrower_id)!
  service(uses('draft_payment', { who: 'P1', amount: 5000 }), { content: 'Fine.' })
  const said = `${name} paid 5,000 today`
  const code = () => /P\d+/.exec(sent[0]!.messages.at(-1)!.content!)![0]
  await ask(groq, raw, { ...question, question: said })
  const who = code()
  sent.length = 0
  service(uses('draft_payment', { who, amount: 5000 }))
  const { drafts, answer } = await ask(groq, raw, { ...question, question: said })
  expect(answer).toBe('The payment is filled in. Check it, then save it.') // no second round for that
  service(uses('draft_payment', { who, amount: 5000 }), { content: 'Look at the loan once it is saved.' })
  expect(await ask(groq, raw, { ...question, question: `${said}. What is left?` })).toMatchObject({ answer: 'Look at the loan once it is saved.', drafts })
  expect(drafts).toEqual([{ side: 'lent', loans: [loan.id], amount: 500_000, date: today }])
  service(uses('draft_payment', { who, amount: 7000 }))
  expect(await understandPayment(groq, raw, { words: said, today })).toEqual([{ side: 'lent', loans: [loan.id], amount: 0, date: today }]) // not what was said, so it must be typed
  service({ content: 'NONE' })
  await expect(understandPayment(groq, raw, { words: 'What a day', today })).rejects.toMatchObject({ code: 'aiNoPayment' })
})

it('stops an AI that never stops calling tools', async () => {
  service(...Array.from({ length: 9 }, () => uses('look_ahead', {})))
  await expect(ask(groq, raw, question)).rejects.toBeInstanceOf(AiError)
  expect(sent).toHaveLength(6)
  expect(sent.at(-1)!.tool_choice).toBe('none')
})

it('writes figures in digits, so that they can be checked', () => {
  expect(inDigits('After eleven months, or Twenty-seven more months; forty days, one day, two people')).toBe('After 11 months, or 27 more months; 40 days, one day, two people')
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
