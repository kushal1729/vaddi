import { randomUUID } from 'node:crypto'
import { expect, test, type Page } from '@playwright/test'
import { account, cleanUp, created, fitsTheScreen, go, language, openBook, password, query, sheet, signIn, withoutApp } from './helpers'

test.afterAll(cleanUp)

const part = async (page: Page, name: string) => {
  await page.goto(`/admin?part=${name}`)
  await expect(page.getByRole('heading', { name: 'Admin', level: 1 })).toBeVisible()
}
/** Opens one account from the list of users. */
async function find(page: Page, email: string) {
  await part(page, 'users')
  await page.getByPlaceholder('Name, email or phone number').fill(email)
  await expect(page.getByText('1 to 1 of 1')).toBeVisible()
}

test('an admin answers requests, and looks after accounts', async ({ page }, info) => {
  const boss = account('admin'), email = account('asks-pro')
  const person = await withoutApp(email)
  const borrower = `Borrower ${randomUUID()}`
  expect((await person.db.from('borrowers').insert({ name: borrower })).error).toBeNull()
  expect((await person.db.rpc('request_pro')).error).toBeNull()
  expect((await person.db.from('feedback').insert({ kind: 'problem', message: `The button does nothing. ${person.id}` })).error).toBeNull()
  query(`select public.make_admin('${boss}')`)
  const answers: string[] = []
  page.on('response', async (response) => { if (/rpc\/admin_|api\/admin/.test(response.url())) answers.push(await response.text().catch(() => '')) })
  // Other accounts on this computer are nobody's business in a picture.
  const picture = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true, mask: [page.getByRole('main').locator('li').filter({ hasText: '@' }).filter({ hasNotText: '@example.com' })] })

  await signIn(page, boss)
  await go(page, '/admin')
  await expect(page.getByRole('heading', { name: 'Waiting for you' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'People who opened the app' })).toBeVisible()
  await picture('admin-overview')
  await fitsTheScreen(page)
  await page.getByText('See the numbers').first().click()
  await expect(page.getByRole('table', { name: 'People who opened the app' }).getByRole('row')).toHaveCount(31)

  await page.getByRole('main').getByRole('link', { name: 'Pro requests' }).last().click()
  const request = page.getByRole('listitem').filter({ hasText: email })
  await expect(request).toBeVisible()
  await picture('admin-requests')
  await request.getByRole('button', { name: 'Give Pro' }).click()
  await expect(page.getByText('Pro is on.')).toBeVisible()
  await expect(request).toBeHidden()
  const pro = async () => (await person.db.from('pro_requests').select('approved_at, refused_at').maybeSingle()).data
  expect(await pro()).toMatchObject({ approved_at: expect.any(String), refused_at: null })

  await find(page, email)
  await picture('admin-users')
  await fitsTheScreen(page)
  await page.getByRole('button', { name: email }).click()
  const open = sheet(page)
  const confirm = async (name: string, done: string) => {
    await open.getByRole('button', { name, exact: true }).click()
    await open.locator('form').getByRole('button', { name, exact: true }).click()
    await expect(page.getByText(done, { exact: true })).toBeVisible()
  }
  await expect(open.getByText('Not opened yet')).toBeVisible()
  await page.screenshot({ path: info.outputPath('admin-user.png') })
  await confirm('Take Pro away', 'Pro is off.')
  expect(await pro()).toBeNull()

  // Asked again and refused. The person sees it, and may ask once more.
  expect((await person.db.rpc('request_pro')).error).toBeNull()
  await part(page, 'requests')
  await request.getByRole('button', { name: 'Refuse' }).click()
  await expect(request).toBeHidden()
  expect(await pro()).toMatchObject({ approved_at: null, refused_at: expect.any(String) })

  await find(page, email)
  await page.getByRole('button', { name: email }).click()
  await confirm('Sign out everywhere', 'Signed out everywhere.')
  expect((await person.db.auth.listSessions()).error).not.toBeNull()
  await confirm('Suspend', 'Suspended.')
  expect((await person.db.auth.signIn.email({ email, password })).error).toMatchObject({ code: 'BANNED_USER' })
  await confirm('Let back in', 'They can sign in again.')
  expect((await person.db.auth.signIn.email({ email, password })).error).toBeNull()

  await part(page, 'messages')
  const message = page.getByRole('listitem').filter({ hasText: person.id })
  await expect(message).toContainText('A problem')
  await picture('admin-messages')
  await message.getByRole('button', { name: 'Mark as handled' }).click()
  await expect(message).toBeHidden()
  await page.getByText('Handled', { exact: true }).click()
  await expect(message).toBeVisible()

  // An admin cannot be locked out by another one in a single step.
  await find(page, email)
  await page.getByRole('button', { name: email }).click()
  await confirm('Make an admin', 'This account is an admin now.')
  await expect(open.getByText('remove them as admin first')).toBeVisible()
  await expect(open.getByRole('button', { name: 'Suspend' })).toHaveCount(0)
  await confirm('Remove as admin', 'No longer an admin.')
  await open.getByRole('button', { name: 'Delete this account' }).click()
  await open.getByLabel('Email').fill('someone@example.com')
  await open.getByRole('button', { name: 'Delete this account' }).click()
  await expect(open.getByText('That is not the email of this account.')).toBeVisible()
  await open.getByLabel('Email').fill(email)
  await open.getByRole('button', { name: 'Delete this account' }).click()
  await expect(page.getByText('The account is deleted.')).toBeVisible()
  created.splice(created.indexOf(email), 1)
  await expect(open).toBeHidden()
  expect((await person.db.auth.signIn.email({ email, password })).error).toMatchObject({ code: 'INVALID_EMAIL_OR_PASSWORD' })

  await part(page, 'log')
  for (const done of ['Deleted an account', 'Suspended a deleted account', 'Made a deleted account an admin']) await expect(page.getByText(done).first()).toBeVisible()
  await part(page, 'ai')
  await expect(page.getByText('Questions in 30 days')).toBeVisible()
  await page.screenshot({ path: info.outputPath('admin-ai.png'), fullPage: true, mask: [page.locator('tbody tr')] })
  await fitsTheScreen(page)
  await page.goto('/')
  await openBook(page)
  await language(page, 'te')
  await go(page, '/admin')
  await expect(page.getByRole('heading', { name: 'యాప్ తెరిచినవారు' })).toBeVisible()
  await picture('admin-te')
  await fitsTheScreen(page)
  // Nothing that people wrote in their books came along.
  expect(answers.length).toBeGreaterThan(10)
  expect(answers.join()).not.toContain(borrower)
})

test('nobody else gets in', async ({ page, request }) => {
  const person = await withoutApp(account('not-admin')), other = await withoutApp(account('other'))
  await signIn(page, person.email)
  await expect(page.locator('nav a[href="/admin"]')).toHaveCount(0)
  await page.goto('/admin?part=users')
  await expect(page.getByText('This page is for the people who run the app.')).toBeVisible()

  const { db, id } = person
  for (const asked of [
    db.rpc('admin_overview', { zone: 'UTC' }), db.rpc('admin_users', { find: '', state: 'all', page: 0 }), db.rpc('admin_ai'), db.rpc('admin_messages', { handled: false }), db.rpc('admin_history'),
    ...['pro_given', 'admin_added', 'suspended', 'deleted', 'message_done'].map((action) => db.rpc('admin_act', { action, about: id })),
    db.rpc('make_admin', { email: person.email }), db.rpc('tidy_up'), db.rpc('count_rows'), db.rpc('may_try', { who: 'x', most: 1000 }), db.rpc('erase_loans', { which: [] }),
    db.from('admins').insert({ user_id: id }), db.from('admin_log').insert({ action: 'pro_given', about: id }), db.from('active_days').select(), db.from('sign_in_tries').select(), db.from('pro_requests').update({ approved_at: new Date().toISOString() }).eq('owner_id', id),
  ]) expect((await asked).error).not.toBeNull()
  expect((await db.from('admins').select()).data).toEqual([])

  const ask = (who: { token: string } | null, data?: object) => request.fetch('/api/admin', { method: data ? 'POST' : 'GET', data, headers: who ? { authorization: `Bearer ${who.token}` } : {} })
  expect((await ask(null)).status()).toBe(401)
  expect((await ask(person)).status()).toBe(403)
  for (const action of ['suspended', 'signed_out', 'deleted', 'let_back']) for (const about of [other.id, id]) expect((await ask(person, { action, about })).status(), action).toBe(403)

  // And an admin only as far as the rules go: no other admin, not themselves, nothing made up.
  query(`select public.make_admin('${person.email}') as one, public.make_admin('${other.email}') as two`)
  expect(Object.keys(await (await ask(person)).json())).toEqual(['missing'])
  for (const about of [other.id, id, 'nobody', '']) expect((await ask(person, { action: 'deleted', about })).status(), about).toBe(403)
  for (const odd of [{}, { action: 'toString', about: other.id }, { action: 'pro_given', about: other.id }, { action: 'deleted' }, { action: ['deleted'], about: other.id }, { action: 'deleted', about: [other.id] }]) expect((await ask(person, odd)).status()).toBe(400)
  expect((await db.rpc('admin_act', { action: 'admin_removed', about: id })).error?.message).toContain('not yourself')
  expect((await db.rpc('admin_act', { action: 'pro_given', about: 'nobody' })).error).not.toBeNull()
  expect((await other.db.auth.signIn.email({ email: other.email, password })).error).toBeNull()
})

test('a suspended person is told so', async ({ page }) => {
  const boss = await withoutApp(account('boss')), email = account('suspended'), person = await withoutApp(email)
  await signIn(page, email)
  expect(query(`select app || ' ' || language as seen from public.active_days where owner_id = '${person.id}'`)).toContain('web en') // opening the app is counted
  query(`select public.make_admin('${boss.email}')`)
  const answer = await page.request.post('/api/admin', { data: { action: 'suspended', about: person.id }, headers: { authorization: `Bearer ${boss.token}` } })
  expect(answer.status()).toBe(200)
  await page.context().clearCookies()
  await page.evaluate(() => localStorage.clear())
  await page.goto('/')
  await page.getByLabel('Email or phone number').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText('This account is suspended.')).toBeVisible()
  await page.request.post('/api/admin', { data: { action: 'let_back', about: person.id }, headers: { authorization: `Bearer ${boss.token}` } })
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await openBook(page)
})
