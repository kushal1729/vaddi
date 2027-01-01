import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { expect, test, type Page } from '@playwright/test'
import type { Database } from '../src/db.types'
import { account, backendUrl, cleanUp, figure, fitsTheScreen, lendAndCollect, password, publicKey, query, sheet, signIn, withoutApp } from './helpers'

/** What someone hostile would try against the running app and its backend. */
test.afterAll(cleanUp)
const start_date = '2026-01-15', paid_on = '2026-02-15'

const signedIn = (name: string) => withoutApp(account(name))
type Person = Awaited<ReturnType<typeof signedIn>>

/** One of everything a lender can keep. */
async function fill({ db, id }: Person, name = 'ravi kumar') {
  const ids = { person: randomUUID(), loan: randomUUID(), bank: randomUUID(), entry: randomUUID() }
  const steps = [
    () => db.from('lender_profiles').upsert({ owner_id: id, country: 'IN', time_zone: 'Asia/Kolkata' }),
    () => db.from('borrowers').insert({ id: ids.person, name, phone: '98765 43210', notes: 'secret note' }),
    () => db.from('loans').insert({ id: ids.loan, borrower_id: ids.person, principal_paise: 1_00_000_00, annual_bps: 2400, start_date, notes: 'secret note' }),
    () => db.from('bank_loans').insert({ id: ids.bank, bank_name: name, kind: 'gold', repayment: 'interest', principal_paise: 1_00_000_00, annual_bps: 1050, start_date, first_due_on: paid_on, notes: 'secret note' }),
    () => db.from('funding_links').insert({ loan_id: ids.loan, bank_loan_id: ids.bank, amount_paise: 50_000_00 }),
    () => db.from('ledger_entries').insert({ id: ids.entry, loan_id: ids.loan, kind: 'interest', amount_paise: 2_000_00, paid_on, note: 'secret note' }),
    () => db.from('follow_ups').insert({ loan_id: ids.loan, kind: 'call', note: 'secret note' }),
    () => db.from('documents').insert({ loan_id: ids.loan, kind: 'cheque', file_name: 'cheque.jpg', mime_type: 'image/jpeg', content: '\\xffd8ff00' }),
    () => db.from('photos').insert({ borrower_id: ids.person, content: '\\xffd8ff00' }),
    () => db.from('consents').insert({ topic: 'terms', version: '2026-12-30', given: true }),
  ]
  for (const step of steps) expect((await step()).error).toBeNull()
  return ids
}

test.describe('without a screen', () => {
  test.skip(({ isMobile }) => isMobile, 'the size of the screen makes no difference')

  test('one lender can neither see nor touch the book of another', async () => {
    const [a, b] = await Promise.all([signedIn('attack-a'), signedIn('attack-b')])
    const ids = await fill(a)
    const before = await a.db.rpc('my_book')
    expect(JSON.stringify(before.data)).toContain('secret note')

    const tables: string[] = JSON.parse(/\["[^\]]*\]/.exec(query(`select json_agg(table_name)::text from information_schema.tables where table_schema = 'public'`).replaceAll('\\"', '"'))![0])
    expect(tables).toContain('loans')
    for (const table of tables) {
      for (const db of [b.db, createClient<Database>(backendUrl, publicKey)]) {
        const { data } = await db.from(table as 'loans').select('*')
        expect(data ?? [], table).toEqual([])
      }
    }
    const { person, loan, bank, entry } = ids
    const tries = {
      'a person in their name': b.db.from('borrowers').insert({ name: 'x', owner_id: a.id }),
      'a loan to their person': b.db.from('loans').insert({ borrower_id: person, principal_paise: 1, annual_bps: 1, start_date }),
      'a payment on their loan': b.db.from('ledger_entries').insert({ loan_id: loan, kind: 'interest', amount_paise: 1, paid_on }),
      'a payment to their bank': b.db.from('ledger_entries').insert({ bank_loan_id: bank, kind: 'interest', amount_paise: 1, paid_on }),
      'a reversal of their payment': b.db.from('ledger_reversals').insert({ entry_id: entry, reason: 'x' }),
      'a link between their loans': b.db.from('funding_links').insert({ loan_id: loan, bank_loan_id: bank, amount_paise: 1 }),
      'closing their loan': b.db.from('closings').insert({ loan_id: loan, closed_on: paid_on, reason: 'settled' }),
      'a new rate on their loan': b.db.from('rate_changes').insert({ loan_id: loan, annual_bps: 1, changed_on: paid_on }),
      'a note on their loan': b.db.from('follow_ups').insert({ loan_id: loan, kind: 'call' }),
      'a proof on their loan': b.db.from('documents').insert({ loan_id: loan, kind: 'cheque', file_name: 'x', mime_type: 'image/jpeg', content: '\\xffd8ff00' }),
      'a picture of their person': b.db.from('photos').insert({ borrower_id: person, content: '\\xffd8ff00' }),
      'an agreement in their name': b.db.from('consents').insert({ owner_id: a.id, topic: 'terms', version: 'x', given: false } as never),
    }
    for (const [what, request] of Object.entries(tries)) expect((await request).error, what).not.toBeNull()
    await b.db.from('loans').update({ notes: 'taken over' }).eq('id', loan)
    await b.db.from('borrowers').update({ name: 'taken over' }).eq('id', person)
    await b.db.from('lender_profiles').delete().eq('owner_id', a.id)
    for (const act of ['delete_loan', 'restore_loan', 'erase_loan'] as const) await b.db.rpc(act, { which: loan })
    await b.db.from('borrowers').delete().eq('id', person)
    await b.db.rpc('erase_person', { who: person, shown_as: 'taken over' })
    expect((await a.db.rpc('my_book')).data).toEqual(before.data)

    // Not even the owner can rewrite what happened.
    expect((await a.db.from('ledger_entries').update({ amount_paise: 1 }).eq('id', entry)).error).not.toBeNull()
    expect((await a.db.from('ledger_entries').delete().eq('id', entry)).error).not.toBeNull()
    for (const change of [{ number: 9 }, { owner_id: b.id }, { deleted_at: paid_on }, { start_date: '2999-01-01' }]) expect((await a.db.from('loans').update(change).eq('id', loan)).error, JSON.stringify(change)).not.toBeNull()
  })

  test('two devices cannot both correct one payment', async () => {
    const email = account('attack-twice')
    const [one, other] = await Promise.all([withoutApp(email), withoutApp(email)])
    const { loan: loan_id } = await fill(one)
    const pay = ({ db }: Person, entry: { payment_id: string; corrects_id?: string }) => db.from('ledger_entries').insert({ id: randomUUID(), loan_id, kind: 'interest', amount_paise: 1_000_00, paid_on, ...entry })
    for (let i = 0; i < 6; i++) {
      const payment_id = randomUUID()
      expect((await pay(one, { payment_id })).error).toBeNull()
      const answers = await Promise.all([one, other].map((device) => pay(device, { payment_id: randomUUID(), corrects_id: payment_id })))
      expect(answers.map(({ error }) => error?.message ?? 'saved').sort()).toEqual(['entry was already changed', 'saved'])
    }
  })

  test('nobody can approve themselves for Pro, or get more questions than a day allows', async () => {
    const { db, id } = await signedIn('attack-pro')
    const approved_at = new Date().toISOString()
    expect((await db.from('pro_requests').insert({ owner_id: id, approved_at } as never)).error).not.toBeNull()
    expect((await db.from('pro_requests').insert({ owner_id: id })).error).not.toBeNull()
    expect((await db.rpc('request_pro')).error).toBeNull()
    expect((await db.from('pro_requests').update({ approved_at }).eq('owner_id', id)).error).not.toBeNull()
    expect((await db.from('pro_requests').select('approved_at').single()).data).toEqual({ approved_at: null })

    for (const kind of ['question', 'voice', 'own']) expect((await db.from('assistant_usage').insert({ kind, n: 1 })).error, kind).not.toBeNull() // neither Pro nor a key
    query(`update public.pro_requests set approved_at = now() where owner_id = '${id}'`)
    expect((await db.from('assistant_usage').insert({ kind: 'question', n: 1 })).error).toBeNull()
    expect((await db.from('assistant_usage').delete().eq('n', 1)).error).not.toBeNull()
    expect((await db.from('assistant_usage').update({ day: '2020-01-01' }).eq('n', 1)).error).not.toBeNull()
    expect((await db.from('assistant_usage').insert({ kind: 'question', n: 41 })).error).not.toBeNull()
    expect((await db.from('assistant_usage').insert({ kind: 'own', n: 201 })).error).not.toBeNull()
  })

  test('a connected app reads one book, only with its own unused code, and survives nonsense', async ({ request }) => {
    const { db, token: session } = await signedIn('attack-app')
    await fill({ db, id: (await db.auth.getSession()).data!.session!.user.id } as Person)
    const verifier = randomBytes(32).toString('base64url')
    const about = { app: 'Claude', client_id: 'one', redirect_uri: 'https://claude.ai/api/mcp/auth_callback', challenge: createHash('sha256').update(verifier).digest('base64url') }
    const { data: code } = await db.rpc('allow_connection', about)
    const swap = async (form: object = {}) => (await request.post('/oauth/token', { form: { grant_type: 'authorization_code', code: code!, code_verifier: verifier, client_id: about.client_id, redirect_uri: about.redirect_uri, ...form } })).json()
    for (const wrong of [{ code_verifier: 'x'.repeat(43) }, { client_id: 'two' }, { redirect_uri: 'https://evil.example/' }, { code: 'x' }, { grant_type: 'password' }]) expect((await swap(wrong)).access_token).toBeUndefined()
    expect((await db.rpc('shared_book', { token: code! })).data).toBeNull() // a code is not a token
    const token = (await swap()).access_token
    expect(token).toBeTruthy()
    expect((await swap()).access_token).toBeUndefined() // used up

    const send = (data: unknown, headers = {}) => request.post('/mcp', { headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', ...headers }, data: typeof data === 'string' ? data : JSON.stringify(data) })
    const call = (name: string, args: unknown) => send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })
    const seen = await Promise.all((['book_summary', 'find_loans', 'past_payments'] as const).map(async (tool) => (await call(tool, { book_summary: {}, find_loans: { side: 'lent' }, past_payments: { from: '2026-01-01' } }[tool])).text()))
    expect(seen.join()).toContain('Ravi Kumar')
    expect(seen.join()).not.toMatch(/secret note|98765/)
    expect((await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, { origin: 'https://evil.example' })).status()).toBe(403)
    expect((await send({ jsonrpc: '2.0', id: 1, method: 'ping' }, { authorization: `Bearer ${session}` })).status()).toBe(401)
    const nonsense = [send('{'), send([]), send('null'), send({ jsonrpc: '1.0' }), send({ jsonrpc: '2.0', id: 1, method: 'tools/call' }), send({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: null }), call('__proto__', {}), call('calculate', [1]), call('calculate', null),
      call('calculate', { expression: '9'.repeat(5000) }), call('calculate', { expression: `${'('.repeat(140)}1${')'.repeat(140)}` }), call('calculate', { expression: '9^9^9^9' }), call('look_ahead', { months: 1e9 }), call('look_ahead', { months: 'x', lend_more: -1 })]
    for (const [i, answer] of (await Promise.all(nonsense)).entries()) expect(answer.status(), `nonsense ${i}`).toBeLessThan(500)

    // With the token alone, the database stays shut; without the connection, so does the book.
    const direct = await request.get(`${backendUrl}/rest/loans?select=*`, { headers: { apikey: publicKey, authorization: `Bearer ${token}` } })
    expect(direct.ok()).toBe(false)
    expect((await db.from('connections').delete().eq('app', 'Claude')).error).toBeNull()
    expect((await call('book_summary', {})).status()).toBe(401)
  })

  test('the server turns away strangers and nonsense', async ({ request }) => {
    const [a, b] = await Promise.all([signedIn('attack-c'), signedIn('attack-d')])
    const routes = [['PUT', '/api/ai-key'], ['POST', '/api/assistant'], ['POST', '/api/transcribe?lang=en'], ['POST', '/api/delete-account']] as const
    const ask = (method: string, path: string, token: string | undefined, data: string, type = 'application/json') =>
      request.fetch(path, { method, data, headers: { 'content-type': type, ...(token ? { authorization: `Bearer ${token}` } : {}) } })
    const forged = a.token.replace(/\.[^.]+\./, `.${Buffer.from(JSON.stringify({ sub: b.id, role: 'authenticated', exp: 4e9 })).toString('base64url')}.`)
    for (const [method, path] of routes) {
      const good = path.includes('transcribe') ? 'sound' : JSON.stringify({ password, question: 'x', lang: 'en', provider: 'groq', key: 'gsk_not_real' })
      const type = path.includes('transcribe') ? 'audio/webm' : undefined
      for (const token of [undefined, 'nonsense', forged]) expect((await ask(method, path, token, good, type)).status(), `${path} ${token?.slice(0, 8)}`).toBe(401)
      for (const body of ['', '{', '[]', '"x"', 'null', '{"password":{},"question":[],"key":1}']) expect((await ask(method, path, a.token, body)).status(), `${path} ${body}`).toBe(400)
      expect((await request.get(path)).status()).toBe(405)
    }
    // Knowing B's address and password is not enough for A to delete B, and a wrong password deletes nobody.
    expect((await ask('POST', '/api/delete-account', a.token, JSON.stringify({ email: b.email, password: 'wrong password' }))).status()).toBe(401)
    for (const { db } of [a, b]) expect((await db.auth.getSession()).data?.session?.user.id).toBeTruthy()
    expect(query(`select count(*) as people from auth."user" where id in ('${a.id}', '${b.id}')`)).toMatch(/\b2\b/)
  })
})

const code = '<img src=x onerror=alert(1)>{{7*7}}${7*7}', long = 'w'.repeat(100)
/** What words made the page do that words should not. */
function watch(page: Page) {
  const problems: string[] = []
  page.on('dialog', (dialog) => { problems.push(`dialog: ${dialog.message()}`); void dialog.dismiss() })
  page.on('pageerror', (error) => problems.push(error.message))
  return problems
}

test('hostile words stay words on every page', async ({ page }) => {
  test.setTimeout(90_000)
  const problems = watch(page)
  const person = await signedIn('attack-words')
  await fill(person, code)
  await fill(person, long)
  expect((await person.db.auth.updateUser({ name: long })).error).toBeNull()
  await signIn(page, person.email)
  const ids = { loan: (await person.db.from('loans').select('id')).data!, bank: (await person.db.from('bank_loans').select('id')).data! }
  const each = [...ids.loan.flatMap(({ id }) => [`/lent?id=${id}`, `/reports?loan=${id}`]), ...ids.bank.flatMap(({ id }) => [`/owe?id=${id}`, `/reports?bank=${id}`])]
  for (const path of [...each, '/', '/lent', '/owe', '/people', '/collect', '/calendar', '/ahead', '/reports', '/calculator', '/history', '/settings', '/settings?part=data', '/lent?id=not-a-loan', '/owe?id=%00', '/reports?loan=<script>', '/people?id[]=1']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 }).first(), path).toBeVisible()
    await fitsTheScreen(page).catch(() => problems.push(`${path} is wider than the screen`))
    if (await page.locator('img[src="x"]').count()) problems.push(`${path} ran a name as HTML`)
  }
  expect(problems).toEqual([])
})

test('what strangers write is safe for an admin to read', async ({ page }) => {
  const problems = watch(page)
  for (const name of [code, long]) {
    const { db } = await signedIn('attack-admin')
    expect((await db.auth.updateUser({ name })).error).toBeNull()
    expect((await db.from('feedback').insert({ kind: 'problem', message: name.repeat(20) })).error).toBeNull()
    expect((await db.rpc('request_pro')).error).toBeNull()
  }
  const boss = account('attack-boss')
  query(`select public.make_admin('${boss}')`)
  await signIn(page, boss)
  for (const part of ['requests', 'users', 'messages']) {
    await page.goto(`/admin?part=${part}`)
    for (const name of [code, long]) {
      await page.getByRole('main').getByRole('button', { name }).first().click()
      await expect(sheet(page).getByRole('heading', { name })).toBeVisible()
      await expect(sheet(page).getByText('Questions to the AI, in all')).toBeVisible()
      if (await sheet(page).evaluate((box) => [box, ...box.children].some((part) => part.scrollWidth > part.clientWidth))) problems.push(`${part}: the panel is too wide`)
      await page.keyboard.press('Escape')
      await expect(sheet(page)).toBeHidden()
    }
    await fitsTheScreen(page).catch(() => problems.push(`${part} is wider than the screen`))
    if (await page.locator('img[src="x"]').count()) problems.push(`${part} ran a name as HTML`)
  }
  expect(problems).toEqual([])
})

test('a loan nobody can work out, or a broken answer, never locks the book', async ({ page }) => {
  await signIn(page, account('attack-broken'))
  await lendAndCollect(page, 'Kiran')
  let spoil = (book: { loans: object[]; borrowers: unknown }) => { book.loans.push({ ...book.loans[0], id: randomUUID(), number: 2, ends_on: '20266-01-01' }) }
  await page.route('**/my_book*', async (route) => {
    const answer = await route.fetch()
    const book = await answer.json()
    spoil(book)
    await route.fulfill({ response: answer, json: book })
  })
  await page.goto('/')
  await expect(page.getByRole('alert').filter({ hasText: 'Left out of your book: Kiran' })).toBeVisible()
  await expect(figure(page, 'Lent out')).toContainText('₹1,00,') // with the vaddi of the days since the last month

  spoil = (book) => { book.borrowers = null }
  await page.reload()
  await expect(page.getByRole('heading', { name: 'This page stopped working' })).toBeVisible()
  const file = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download everything' }).click()
  expect((await file).suggestedFilename()).toBe('vaddi.json')
  await page.unroute('**/my_book*')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(figure(page, 'Lent out')).toContainText('₹1,00,') // with the vaddi of the days since the last month

  await page.goto('/no/such/page')
  await expect(page.getByRole('heading', { name: 'There is no page at this address' })).toBeVisible()
  await fitsTheScreen(page)
})
