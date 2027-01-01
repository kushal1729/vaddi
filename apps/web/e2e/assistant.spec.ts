import { createHash, randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { expect, test, type Page } from '@playwright/test'
import { account, choose, cleanUp, created, fitsTheScreen, go, language, lendAndCollect, monthsAgo, query, settings, sheet, signIn, withoutApp } from './helpers'

test.afterAll(cleanUp)

/** A small server on this computer, playing the other side. */
async function listen(answer: (request: IncomingMessage, body: string, response: ServerResponse) => void) {
  const server = createServer((request, response) => {
    let body = ''
    request.setEncoding('latin1').on('data', (part) => { body += part }).on('end', () => answer(request, Buffer.from(body, 'latin1').toString('utf8'), response))
  })
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready))
  return { port: (server.address() as AddressInfo).port, close: () => server.close() }
}

/** Owes ₹2,00,000 at 6% and has lent ₹1,00,000 at ₹2, with one payment collected. */
async function bothSides(page: Page) {
  await lendAndCollect(page, 'Ravi')
  await go(page, '/owe')
  await page.getByRole('link', { name: 'Add a bank loan' }).click()
  await page.getByLabel('Bank or lender').fill('Gold Bank')
  await page.getByLabel('Amount you owe (₹)').fill('2,00,000')
  await page.getByLabel('As on').fill(monthsAgo(0))
  await page.getByLabel('Interest rate (% a year)').fill('6')
  await page.getByLabel('How do you repay it?').selectOption('interest')
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByRole('heading', { name: 'Gold Bank' })).toBeVisible()
}

test('projections: when the interest difference brings the book to zero', async ({ page }, info) => {
  await signIn(page, account('ahead'))
  await go(page, '/ahead')
  await expect(page.getByText('Add a loan first.')).toBeVisible()
  await go(page, '/')
  await bothSides(page)
  await go(page, '/ahead')
  // Short by ₹1,00,000; ₹2,000 comes in and ₹1,000 goes out, so 100 months.
  const zero = page.getByRole('region', { name: 'You come to zero in' })
  await expect(zero).toContainText('100 months')
  await expect(zero).toContainText(/Today you are ₹(1,00,000|99,9\d\d(\.\d+)?) short\./) // a day of vaddi may be due
  await expect(zero).toContainText('Vaddi that covers the banks₹1')
  await page.screenshot({ path: info.outputPath('ahead.png'), fullPage: true })
  await fitsTheScreen(page)

  await page.getByLabel(/^Take out each month/).fill('500')
  await expect(zero).toContainText('200 months')
  await expect(zero).toContainText('₹500 taken out')
  await page.getByRole('button', { name: 'Clear changes' }).click()
  await choose(page, '50')
  await expect(page.getByRole('heading', { name: 'You do not come to zero' })).toBeVisible() // ₹1,000 in, ₹1,000 out
  await choose(page, '100')
  await page.getByLabel('Money already kept aside (₹)').fill('1,00,000')
  await expect(page.getByText('What you lent and kept already covers everything you owe.')).toBeVisible()
  await page.getByRole('button', { name: 'Clear changes' }).click()
  await page.getByLabel('Lend this much more (₹)').fill('1,00,000')
  await expect(page.getByText('34 months')).toBeVisible() // ₹3,000 a month kept
  await choose(page, '5')
  await language(page, 'te')
  await go(page, '/ahead')
  await page.screenshot({ path: info.outputPath('ahead-te.png'), fullPage: true })
  await fitsTheScreen(page)
})

/** Saves a key whose AI is the small server on this port, then allows it to answer. */
async function useAi(page: Page, port: number) {
  await settings(page, 'assistant')
  await choose(page, 'groq')
  await page.getByLabel('API key').fill(`local-${port}-abcd`)
  await page.getByRole('button', { name: 'Check and save key' }).click()
  await expect(page.getByText('Using your Groq key ending abcd')).toBeVisible()
}
const allow = (page: Page) => page.getByRole('button', { name: 'Allow', exact: true }).click()

test('ask by voice and by typing, with your own key', async ({ page }, info) => {
  const asked: string[] = [], bodies: string[] = []
  const ai = await listen((request, body, response) => {
    asked.push(`${request.url} ${request.headers.authorization}`)
    if (!request.url!.startsWith('/audio')) bodies.push(body)
    response.setHeader('content-type', 'application/json')
    if (request.url === '/audio/transcriptions') return response.end(JSON.stringify({ text: ' In how many months do I come to zero?' }))
    const last = JSON.parse(body).messages.at(-1)
    const message =
      last.role === 'tool' ? { content: `You come to zero in ${JSON.parse(last.content).months_to_zero} months.` }
      : last.content === 'Reply with OK.' ? { content: 'OK' }
      : last.content.includes('trick') ? { content: 'You will earn ₹77,777.' }
      : last.content.includes('these figures') || last.content.startsWith('These figures') ? { content: 'You will earn ₹77,777.' }
      : { tool_calls: [{ id: 'a', type: 'function', function: { name: 'look_ahead', arguments: '{}' } }] }
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', ...message } }], usage: { total_tokens: 100 } }))
  })
  const asker = account('ask')
  await signIn(page, asker)
  await bothSides(page)
  await go(page, '/ask')
  await expect(page.getByText('needs an AI')).toBeVisible()
  await page.screenshot({ path: info.outputPath('ask-locked.png'), fullPage: true })
  await fitsTheScreen(page)

  await page.getByRole('main').getByRole('link', { name: 'Settings' }).click()
  await choose(page, 'groq')
  await page.getByLabel('API key').fill('wrong key')
  await page.getByRole('button', { name: 'Check and save key' }).click()
  await expect(page.getByText('The AI service did not accept this key.')).toBeVisible()
  const key = `local-${ai.port}-abcd`
  await page.getByLabel('API key').fill(key)
  await page.getByRole('button', { name: 'Check and save key' }).click()
  await expect(page.getByText('Using your Groq key ending abcd')).toBeVisible()
  expect(query(`select sealed from public.ai_keys where last4 = 'abcd'`)).not.toContain(key)

  // Nothing goes to an AI until the person agrees, and the server holds to it too.
  await expect(page.getByRole('heading', { name: 'Before an AI answers you' })).toBeVisible()
  await go(page, '/ask')
  await expect(page.getByRole('heading', { name: 'Ask about your book' })).toBeVisible()
  await expect(page.getByText('An AI from Groq, not a person.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Your question' })).toBeHidden()
  await page.screenshot({ path: info.outputPath('ask-consent.png'), fullPage: true })
  await fitsTheScreen(page)
  bodies.length = 0
  await allow(page)
  await expect(page.getByText('An AI from Groq writes these answers, and it can be wrong.')).toBeVisible()
  await page.screenshot({ path: info.outputPath('ask-empty.png'), fullPage: true })
  await page.getByRole('button', { name: 'Speak your question' }).click()
  await expect(page.getByPlaceholder(/^Listening… [1-9]/)).toBeVisible()
  await page.getByRole('button', { name: 'Stop recording' }).click()
  await expect(page.getByRole('textbox', { name: 'Your question' })).toHaveValue('In how many months do I come to zero?')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('You come to zero in 100 months.')).toBeVisible()
  await page.getByText('How this was worked out').click()
  await expect(page.getByText('Worked out the months ahead')).toBeVisible()
  await expect(page.getByText('could not be matched')).toBeHidden()

  // A figure that is in no tool result is marked, after one chance to correct it.
  await page.getByRole('textbox', { name: 'Your question' }).fill('trick')
  await page.getByRole('textbox', { name: 'Your question' }).press('Enter')
  await expect(page.getByText('You will earn ₹77,777.')).toBeVisible()
  await expect(page.getByText('Some figures here could not be matched to your book.')).toBeVisible()
  await page.screenshot({ path: info.outputPath('ask-answers.png'), fullPage: true })
  await fitsTheScreen(page)
  expect(asked.every((line) => line.endsWith(`Bearer ${key}`))).toBe(true)
  // What it took is written down for whoever runs the app: two rounds for the first question, two for the second, and speech has no tokens.
  const used = query(`select string_agg(tokens::text, ' ' order by n) from public.assistant_usage where owner_id = (select id from auth."user" where email = '${asker}')`)
  expect(used).toContain('0 200 200')
  expect(bodies.length).toBeGreaterThan(3)
  for (const secret of ['Ravi', 'Gold Bank']) expect(bodies.join('\n'), secret).not.toContain(secret)

  await page.getByRole('button', { name: 'Report', exact: true }).last().click()
  await sheet(page).getByLabel('What is wrong with it?').selectOption('wrong')
  await sheet(page).getByLabel('Tell us more (optional)').fill('That figure is made up')
  await sheet(page).getByRole('button', { name: 'Send report' }).click()
  await expect(page.getByText('Thank you. We will look into it.')).toBeVisible()
  const report = query(`select message from public.feedback where kind = 'ai_answer' and owner_id = (select id from auth."user" where email = '${created.at(-1)}')`)
  for (const part of ['Reason: wrong', 'That figure is made up', 'Question: trick', '77,777']) expect(report).toContain(part)

  // Kept for later, until deleted.
  await page.reload()
  await page.getByRole('button', { name: 'Past questions' }).click()
  await expect(sheet(page).getByRole('listitem')).toHaveCount(1)
  await sheet(page).getByRole('button', { name: /In how many months/ }).click()
  await expect(page.getByText('You come to zero in 100 months.')).toBeVisible()
  await expect(page.getByText('You will earn ₹77,777.')).toBeVisible()
  await page.getByRole('button', { name: 'Past questions' }).click()
  await sheet(page).getByRole('button', { name: 'Delete this question' }).click()
  await expect(page.getByText('Questions you ask are kept here.')).toBeVisible()
  await sheet(page).getByRole('button', { name: 'Close' }).click()

  ai.close()
  await page.getByRole('textbox', { name: 'Your question' }).fill('Anyone there?')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('No answer came back.')).toBeVisible()
  await expect(page.getByRole('textbox', { name: 'Your question' })).toHaveValue('Anyone there?')

  await settings(page, 'assistant')
  await page.getByRole('button', { name: 'Remove key' }).click()
  await expect(page.getByText('Your key is removed.')).toBeVisible()
  await expect(page.getByLabel('API key')).toBeVisible()
})

test('say that someone paid, check it and save it; then turn the assistant off', async ({ page, request }, info) => {
  const bodies: string[] = []
  const waiting: ServerResponse[] = []
  const ai = await listen((_, body, response) => {
    bodies.push(body)
    const { messages } = JSON.parse(body)
    const last = messages.at(-1)
    if (last.content?.includes('slow')) return void waiting.push(response) // never answers
    const message = last.content === 'Reply with OK.' ? { content: 'OK' }
      : last.content.includes('paid') ? { tool_calls: [{ id: 'a', type: 'function', function: { name: 'draft_payment', arguments: JSON.stringify({ who: 'P1', amount: Number(/\d,\d+/.exec(last.content)![0].replace(',', '')) }) } }] }
      : { content: 'NONE' }
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ choices: [{ message: { role: 'assistant', ...message } }] }))
  })
  const email = account('say')
  await signIn(page, email)
  await bothSides(page)
  await useAi(page, ai.port)
  const { token } = await withoutApp(email)
  const direct = () => request.post('/api/draft', { headers: { authorization: `Bearer ${token}` }, data: { words: 'Ravi paid 5,000 today' } })
  bodies.length = 0
  expect([(await direct()).status(), bodies.length]).toEqual([403, 0]) // not agreed yet, so nothing was sent
  await allow(page)
  await expect(page.getByText('The assistant is allowed')).toBeVisible()
  await page.screenshot({ path: info.outputPath('settings-ai.png'), fullPage: true })

  await go(page, '/ask')
  await page.getByRole('textbox', { name: 'Your question' }).fill('Ravi paid 2,000 today by UPI')
  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('The payment is filled in. Check it, then save it.')).toBeVisible()
  const card = page.getByRole('region', { name: '₹2,000 received from Ravi' })
  await expect(card).toContainText('Not saved yet.')
  await page.screenshot({ path: info.outputPath('ask-draft.png'), fullPage: true })
  await fitsTheScreen(page)
  await card.getByRole('button', { name: 'Check and save' }).click()
  await expect(sheet(page).getByLabel('Amount received (₹)')).toHaveValue('2,000')
  await expect(sheet(page).getByLabel('How was it paid?')).toHaveValue('upi')
  await sheet(page).getByRole('button', { name: 'Save payment' }).click()
  await expect(card.getByText('Saved')).toBeVisible()
  await expect(card.getByRole('button')).toHaveCount(0) // it cannot be saved twice

  // Stopping gives the question back.
  await page.getByRole('textbox', { name: 'Your question' }).fill('a slow one')
  await page.getByRole('button', { name: 'Send' }).click()
  await page.getByRole('button', { name: 'Stop', exact: true }).click()
  await expect(page.getByRole('textbox', { name: 'Your question' })).toHaveValue('a slow one')
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0)

  // The same from New, anywhere in the app.
  await page.getByRole('button', { name: 'New', exact: true }).filter({ visible: true }).click()
  await page.getByRole('button', { name: 'Record a payment' }).click()
  await page.getByRole('textbox', { name: 'Say or type the payment' }).fill('Ravi paid 1,500 today')
  await page.screenshot({ path: info.outputPath('say-payment.png') })
  await sheet(page).getByRole('button', { name: 'Send' }).click()
  await expect(sheet(page).getByLabel('Amount received (₹)')).toHaveValue('1,500')
  await sheet(page).getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('₹1,500 from Ravi saved')).toBeVisible()
  expect(bodies.length).toBeGreaterThan(1)
  for (const secret of ['Ravi', 'Gold Bank']) expect(bodies.join('\n'), secret).not.toContain(secret)

  await settings(page, 'assistant')
  await page.getByRole('button', { name: 'Turn off' }).click()
  await expect(page.getByText('Turned off. Nothing goes to an AI any more.')).toBeVisible()
  bodies.length = 0
  expect([(await direct()).status(), bodies.length]).toEqual([403, 0])
  await go(page, '/ask')
  await expect(page.getByRole('heading', { name: 'Before an AI answers you' })).toBeVisible()
  waiting.forEach((response) => response.end())
  ai.close()
})

test('ask for Pro, and get it once approved', async ({ page }, info) => {
  const email = account('pro')
  await signIn(page, email)
  await go(page, '/ask')
  await page.getByRole('button', { name: 'Request Pro' }).click()
  await expect(page.getByText(/^Requested on /)).toBeVisible()
  query(`update public.pro_requests set approved_at = now() where owner_id = (select id from auth."user" where email = '${email}')`)
  await page.reload()
  await allow(page)
  await expect(page.getByRole('textbox', { name: 'Your question' })).toBeVisible()
  await settings(page, 'assistant')
  await expect(page.getByText('Pro is on')).toBeVisible()
  await page.screenshot({ path: info.outputPath('settings-pro.png'), fullPage: true })
  await fitsTheScreen(page)
})

test('let an AI app read the book, then disconnect it', async ({ page, request }, info) => {
  let returned = new URLSearchParams()
  const app = await listen((incoming, _, response) => { returned = new URL(incoming.url!, 'http://localhost').searchParams; response.end('Back in the app') })
  const redirect_uri = `http://localhost:${app.port}/callback`
  await signIn(page, account('connect'))
  await bothSides(page)

  const refused = await request.post('/mcp', { data: {} })
  expect(refused.status()).toBe(401)
  const about = await (await request.get(/resource_metadata="([^"]+)"/.exec(refused.headers()['www-authenticate']!)![1]!)).json()
  const auth = await (await request.get(`${about.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json()
  const { client_id } = await (await request.post(auth.registration_endpoint, { data: { client_name: 'Test App', redirect_uris: [redirect_uri] } })).json()
  const code_verifier = randomBytes(32).toString('base64url')
  const link = `${auth.authorization_endpoint}?${new URLSearchParams({ response_type: 'code', client_id, redirect_uri, state: 'xyz', code_challenge: createHash('sha256').update(code_verifier).digest('base64url'), code_challenge_method: 'S256' })}`

  await page.goto(link.replace('localhost%3A', 'evil.example%3A'))
  await expect(page.getByText('This connection link is incomplete')).toBeVisible()
  await page.goto(link)
  await expect(page.getByRole('heading', { name: 'Let Test App read your book?' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('connect.png'), fullPage: true })
  await fitsTheScreen(page)
  await page.getByRole('button', { name: 'Do not allow' }).click()
  await expect(page.getByText('Back in the app')).toBeVisible()
  expect(returned.get('error')).toBe('access_denied')

  await page.goto(link)
  await page.getByRole('button', { name: 'Allow', exact: true }).click()
  await expect(page.getByText('Back in the app')).toBeVisible()
  expect([returned.get('state'), returned.get('iss')]).toEqual(['xyz', auth.issuer])
  const form = { grant_type: 'authorization_code', code: returned.get('code')!, code_verifier, client_id, redirect_uri }
  const { access_token } = await (await request.post(auth.token_endpoint, { form })).json()
  expect((await request.post(auth.token_endpoint, { form })).status()).toBe(400) // the code works once

  const call = (method: string, params = {}) => request.post('/mcp', { headers: { authorization: `Bearer ${access_token}` }, data: { jsonrpc: '2.0', id: 1, method, params } })
  const { result } = await (await call('tools/list')).json()
  expect(result.tools.every((tool: { annotations: { readOnlyHint: boolean } }) => tool.annotations.readOnlyHint)).toBe(true)
  const found = await (await call('tools/call', { name: 'look_ahead', arguments: {} })).json()
  expect(JSON.parse(found.result.content[0].text).months_to_zero).toBe(100)

  await page.goto('/settings?part=assistant')
  const connected = page.getByRole('region', { name: 'Connect your AI app' }).getByRole('listitem')
  await expect(connected).toContainText(/Test App.*Last read on/)
  await connected.getByRole('button', { name: 'Disconnect' }).click()
  await expect(page.getByText('Test App can no longer read your book.')).toBeVisible()
  expect((await call('tools/list')).status()).toBe(401)
  app.close()
})
