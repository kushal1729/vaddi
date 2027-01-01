import { randomUUID } from 'node:crypto'
import { createClient } from '@aws-amplifygen3/backend-client-js'
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import type { Database } from '../src/db.types'
import { account, choose, cleanUp, figure, fitsTheScreen, go, monthsAgo, password, sheet, signIn } from './helpers'

test.afterAll(cleanUp)

/** A lender, and a way to fill their book without the screens. */
async function lender(name: string) {
  const email = account(name)
  const db = createClient<Database>('http://localhost:3001', 'hpk_v1.local')
  expect((await db.auth.signIn.email({ email, password })).error).toBeNull()
  const { data } = await db.auth.getSession()
  return { email, db, id: data!.session!.user.id }
}
type Lender = Awaited<ReturnType<typeof lender>>
const fine = async (request: PromiseLike<{ error: unknown }>) => expect((await request).error).toBeNull()
const later = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10)

/** Lent 8 months ago at ₹2: five months on time, one 10 days late, one not paid, and one that has just fallen due. */
async function lentTo({ db }: Lender, name: string, more: object = {}) {
  const person = randomUUID(), loan = randomUUID()
  await fine(db.from('borrowers').insert({ id: person, name, ...more }))
  await fine(db.from('loans').insert({ id: loan, borrower_id: person, principal_paise: 1_00_000_00, annual_bps: 2400, start_date: monthsAgo(8) }))
  await fine(db.from('ledger_entries').insert([7, 6, 5, 4, 3, 2].map((n) => ({
    payment_id: randomUUID(), loan_id: loan, kind: 'interest', amount_paise: 2_000_00, paid_on: later(monthsAgo(n), n === 2 ? 10 : 0),
  }))))
  return { person, loan }
}

/** What the screen shows once every movement is over: all of the page, or only the part in view. */
const shot = (page: Page, info: TestInfo, name: string, fullPage = true) => page.screenshot({ path: info.outputPath(`${name}.png`), fullPage, animations: 'disabled' })

/** A tall picture, as from a phone. */
async function picture(page: Page, colour: string) {
  const data = await page.evaluate((colour) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 1600
    const c = canvas.getContext('2d')!
    c.fillStyle = colour; c.fillRect(0, 0, 1200, 1600)
    c.fillStyle = '#e8c39e'; c.beginPath(); c.arc(600, 620, 260, 0, 7); c.fill()
    c.fillStyle = '#2b2f4a'; c.beginPath(); c.arc(600, 1500, 560, 0, 7); c.fill()
    return canvas.toDataURL('image/jpeg').split(',')[1]!
  }, colour)
  return { name: 'face.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(data, 'base64') }
}

test('two people with one name stay apart, each with a photo', async ({ page }, info) => {
  const { email, db } = await lender('people')
  await signIn(page, email)
  await go(page, '/people')
  await expect(page.getByText('Everyone you lend to is kept here')).toBeVisible()
  await shot(page, info, 'empty')
  await fitsTheScreen(page)

  await page.getByRole('link', { name: 'Add a person' }).click()
  await sheet(page).getByLabel('Choose a picture').setInputFiles({ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(sheet(page).getByRole('alert')).toHaveText('This picture could not be opened. Choose another one.')
  await sheet(page).getByLabel('Choose a picture').setInputFiles(await picture(page, '#7fa7c9'))
  await expect(sheet(page).getByRole('button', { name: 'Change photo' })).toBeVisible()
  await page.getByLabel('Name', { exact: true }).fill('ravi  KUMAR')
  await page.getByLabel('Phone (optional)').fill('98765 43210')
  await page.getByLabel('Place (optional)').fill('Market Street')
  await page.getByLabel('Language for reminders').selectOption('te')
  await page.getByLabel('Notes (optional)').fill('Runs the tea shop\nOpens at 6')
  await shot(page, info, 'add-person', false)
  await page.getByRole('button', { name: 'Save person' }).click()
  await expect(page.getByRole('heading', { name: 'Ravi Kumar' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Call' })).toHaveAttribute('href', 'tel:+919876543210')
  await expect(page.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('href', 'https://wa.me/919876543210')
  await expect(page.getByRole('region', { name: 'Details' })).toContainText('తెలుగు')

  // The photo is kept small and square. A new one takes its place, and it can be removed.
  const face = page.getByRole('button', { name: /^Photo of Ravi Kumar/ })
  const photos = async () => (await db.from('photos').select('id, content')).data!
  await expect.poll(() => face.locator('img').evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([320, 320])
  const [first] = await photos()
  expect(first!.content.length / 2).toBeLessThan(60_000)
  await shot(page, info, 'new-person')
  await face.click()
  const chooser = page.waitForEvent('filechooser')
  await sheet(page).getByRole('button', { name: 'Change photo' }).click()
  await shot(page, info, 'photo', false)
  await (await chooser).setFiles(await picture(page, '#c98b7f'))
  await expect(page.getByText('Photo saved')).toBeVisible()
  await expect(sheet(page)).toBeHidden()
  await expect.poll(async () => (await photos()).map((photo) => photo.id !== first!.id)).toEqual([true])
  await page.reload()
  await expect(face.locator('img')).toBeVisible()
  await face.click()
  await sheet(page).getByRole('button', { name: 'Remove photo' }).click()
  await expect(page.getByText('Photo removed')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add a photo of Ravi Kumar' })).toBeVisible()
  expect(await photos()).toEqual([])
  await page.getByLabel('Choose a picture').setInputFiles(await picture(page, '#7fa7c9'))
  await expect(face.locator('img')).toBeVisible()

  // Someone else with the same name.
  await go(page, '/people')
  await page.getByRole('link', { name: 'Add a person' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Ravi Kumar')
  await page.getByLabel('Place (optional)').fill('Station Road')
  await page.getByRole('button', { name: 'Save person' }).click()
  await expect(page.getByRole('button', { name: 'Add a photo of Ravi Kumar' })).toBeVisible()
  await go(page, '/people')
  const rows = page.getByRole('main').getByRole('listitem')
  await expect(rows).toHaveCount(2)
  await page.getByLabel('Search by name, phone or place').fill('+91 98765')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('98765 43210, Market Street')
  await page.getByLabel('Search by name, phone or place').fill('nobody')
  await expect(page.getByText('Nobody matches.')).toBeVisible()

  // Lending to one of them does not touch the other.
  await go(page, '/lent')
  await page.getByRole('link', { name: 'Add money lent' }).click()
  await page.getByLabel('Name', { exact: true }).fill('ravi kumar')
  await expect(page.getByText('Ravi Kumar is already in your book.')).toBeVisible()
  const options = page.getByRole('listbox', { name: 'People' }).getByRole('option')
  await expect(options).toHaveCount(2)
  await expect(options.filter({ hasText: 'Market Street' }).locator('img')).toBeVisible()
  await shot(page, info, 'pick', false)
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true')
  const second = /Station Road|Market Street/.exec((await options.nth(1).textContent())!)![0]
  await page.keyboard.press('Enter')
  const chosen = sheet(page).getByRole('group', { name: 'Borrower' })
  await expect(chosen).toContainText(second)
  await chosen.getByRole('button', { name: 'Change' }).click()
  await expect(page.getByLabel('Name', { exact: true })).toBeFocused()
  await options.filter({ hasText: 'Station Road' }).click()
  await expect(chosen).toContainText('Station Road')
  await page.getByLabel('Amount lent (₹)').fill('50,000')
  await page.getByLabel(/^Vaddi/).fill('2')
  await shot(page, info, 'picked', false)
  await page.getByRole('button', { name: 'Save loan' }).click()
  await page.getByRole('link', { name: 'See their page' }).click()
  await expect(page.getByRole('region', { name: 'Details' })).toContainText('Station Road')
  await expect(page.getByRole('region', { name: 'Loans' }).getByRole('listitem')).toContainText('Loan 1')
  await expect(page.getByText('Too early')).toBeVisible()
  await go(page, '/people')
  await expect(rows.filter({ hasText: 'Market Street' })).toContainText('No loans yet')
  await rows.filter({ hasText: 'Market Street' }).getByRole('link').click()
  await page.getByRole('button', { name: 'Edit details' }).click()
  await page.getByLabel('Place (optional)').fill('Temple Road')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(sheet(page)).toBeHidden()
  await expect(page.getByRole('region', { name: 'Details' })).toContainText('Temple Road')
  await page.getByRole('button', { name: 'Delete this person' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page).toHaveURL('/people')
  await expect(rows).toHaveCount(1)
  await expect(rows).toContainText('Station Road')
})

test('a loan with every detail, and the first month taken now', async ({ page }, info) => {
  const { email, db, id } = await lender('details')
  await fine(db.from('lender_profiles').upsert({ owner_id: id, country: 'IN', time_zone: 'Asia/Kolkata', most_vaddi: 2_00 }))
  await signIn(page, email)
  await go(page, '/lent')
  await page.getByRole('link', { name: 'Add money lent' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Lakshmi')
  await page.getByLabel('Amount lent (₹)').fill('1,00,000')
  await page.getByLabel(/^Vaddi/).fill('2')
  await expect(page.getByText('24% a year')).toBeVisible()
  await expect(page.getByText('This is above the limit you set')).toBeHidden()
  await page.getByLabel(/^Vaddi/).fill('3')
  await expect(page.getByText('36% a year')).toBeVisible()
  await expect(page.getByText('This is above the limit you set, ₹2. You can still save it.')).toBeVisible()
  await page.getByLabel('Date given').fill('2026-03-10')
  await page.getByLabel('The first month’s vaddi was taken now').check()
  await expect(page.getByText('₹3,000 is recorded as received on 10 Mar 2026.')).toBeVisible()
  await shot(page, info, 'add-loan', false)

  await page.getByText('More details').click()
  await expect(page.getByLabel('Promissory note valid until (optional)')).toHaveValue('2029-03-10') // three years, where that is the rule
  await page.getByLabel('Principal back by (optional)').fill('2026-03-01')
  await page.getByLabel('What was pledged (optional)').fill('Gold chain, 24 g')
  await page.getByLabel('Guarantor (optional)').fill('Suresh Rao')
  await page.getByLabel('Notes (optional)').fill('Signed at home')
  await page.getByText('More details').scrollIntoViewIfNeeded()
  await shot(page, info, 'add-loan-more', false)
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByText('This date must be after 10 Mar 2026.')).toBeVisible()
  await page.getByLabel('Principal back by (optional)').fill('2028-03-10')
  await page.getByRole('button', { name: 'Save loan' }).click()

  await expect(page.getByRole('heading', { name: 'Lakshmi' })).toBeVisible()
  const details = page.getByRole('region', { name: 'Details' })
  for (const text of ['10 Mar 2028', 'Gold chain, 24 g', 'Suresh Rao', '10 Mar 2029', 'Signed at home']) await expect(details).toContainText(text)
  await expect(figure(page, 'Vaddi received so far')).toHaveText('₹3,000')
  await expect(page.getByRole('region', { name: 'Passbook' }).getByRole('listitem').filter({ hasText: 'Vaddi received' })).toContainText('10 Mar 2026')
  await expect(page.getByRole('region', { name: 'Month by month' }).getByRole('listitem').first()).toContainText('April 2026: paid on time, 10 Mar 2026')
  await expect(page.getByRole('link', { name: 'Statement' })).toHaveAttribute('href', /^\/reports\?loan=/)
  await shot(page, info, 'loan')
  await fitsTheScreen(page)

  await details.getByRole('button', { name: 'Edit details' }).click()
  await page.getByLabel('Guarantor (optional)').fill('Mary Thomas')
  await page.getByLabel('Promissory note valid until (optional)').fill('')
  await shot(page, info, 'edit-loan', false)
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(details).toContainText('Mary Thomas')
  await expect(details).not.toContainText('Promissory note')

  await page.getByRole('button', { name: 'Vaddi changed?' }).click()
  await page.getByLabel(/^New vaddi/).fill('2.5')
  await expect(page.getByText('30% a year')).toBeVisible()
  await page.getByRole('button', { name: 'Save new vaddi' }).click()
  await expect(page.getByText(/^₹2\.50 vaddi from/)).toBeVisible()
  await expect(figure(page, 'Vaddi each month')).toHaveText('₹2,500')
  await page.getByRole('button', { name: 'Vaddi changed?' }).click()
  await page.getByLabel(/^New vaddi/).fill('2')
  await page.getByRole('button', { name: 'Save new vaddi' }).click()
  await expect(page.getByText(/^There is already a change on/)).toBeVisible()
  await page.keyboard.press('Escape')
  await page.getByRole('main').getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('main').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(figure(page, 'Vaddi each month')).toHaveText('₹3,000')
})

test('the score gives its reasons, and falls when money is lost', async ({ page }, info) => {
  const someone = await lender('score')
  const { person, loan } = await lentTo(someone, 'imran shaikh', { phone: '98765 43210', place: 'Lake View' })
  await signIn(page, someone.email)
  await go(page, '/people')
  await expect(page.getByRole('heading', { name: 'People' })).toBeVisible()
  await expect(page.getByRole('main').getByRole('listitem')).toContainText(/Late since .*Repayment score \d\d (Fair|Take care)/)
  await shot(page, info, 'people')
  await page.getByRole('main').getByRole('link', { name: /Imran Shaikh/ }).click()

  const card = page.getByRole('region', { name: 'Repayment score' })
  for (const reason of ['Paying on time', 'Up to date', 'Paid back so far', 'Length of record', '₹12,000 of ₹1,16,', 'It is not a credit bureau score']) await expect(card).toContainText(reason)
  await expect(card.getByText('5 of 7 months on time').first()).toBeVisible()
  await expect(card.getByText(/^\d+ days behind$/)).toBeVisible()
  await expect(card.getByText('Returning the principal', { exact: true })).toHaveCount(0) // no loan has ended, so there is nothing to judge
  const months = card.getByRole('listitem')
  await expect(months.filter({ hasText: 'paid on time' })).toHaveCount(5)
  await expect(months.filter({ hasText: 'paid 10 days late' })).toHaveCount(1)
  await expect(months.filter({ hasText: 'not paid' })).toHaveCount(1)
  await expect(months.filter({ hasText: 'has just fallen due' })).toHaveCount(1)
  await card.getByText('How this is worked out').click()
  await expect(card).toContainText('50%') // 45 of the other 90
  await expect(card).toContainText('Nothing to judge yet: Returning the principal')
  const number = async () => Number(await card.locator('.figure').first().textContent())
  const before = await number()
  expect(before).toBeGreaterThan(40)
  await shot(page, info, 'person')
  await fitsTheScreen(page)

  // What is late, two months by now, can be asked for from the loan's page. At night it warns first.
  await page.goto(`/lent?id=${loan}`)
  await page.getByRole('button', { name: 'Remind' }).click()
  const anyway = sheet(page).getByRole('button', { name: 'Continue anyway' })
  const chat = sheet(page).getByRole('link', { name: 'WhatsApp' })
  await expect(anyway.or(chat)).toBeVisible()
  if (await anyway.isVisible()) await anyway.click()
  await expect(chat).toHaveAttribute('href', /^https:\/\/wa\.me\/919876543210\?text=.*4%2C000/)
  await page.keyboard.press('Escape')

  // Settled, with something let go.
  await page.getByRole('link', { name: 'Close this loan' }).click()
  await expect(sheet(page)).toContainText('To settle it on')
  await sheet(page).getByRole('button', { name: /^Everything was paid/ }).click()
  await expect(sheet(page)).toContainText('Nothing is left to pay.')
  await expect(sheet(page).getByText('Money lost')).toBeHidden()
  await sheet(page).getByLabel(/^Last payment/).fill('1,00,000')
  await expect(sheet(page)).toContainText(/₹4,\d{3}(\.\d+)? stays unpaid\. Closing lets it go\./)
  await sheet(page).getByLabel('Note (optional)').fill('Paid in cash at the shop')
  await shot(page, info, 'close', false)
  await sheet(page).getByRole('button', { name: 'Close this loan' }).click()
  const ended = page.getByRole('region', { name: 'How this loan ended' })
  await expect(ended).toContainText(/^Closed on .* let go/)
  await expect(ended).toContainText('Paid in cash at the shop')
  await expect(page.getByRole('region', { name: 'Passbook' })).toContainText('Loan closed')
  for (const name of ['Record a payment', /^Change: /, 'Vaddi changed?']) await expect(page.getByRole('button', { name })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Close this loan' })).toHaveCount(0)
  await shot(page, info, 'closed')
  await fitsTheScreen(page)

  // Reopened, then given up on. The payment made at the end stays.
  await ended.getByRole('button', { name: 'Reopen' }).click()
  await ended.getByRole('button', { name: 'Reopen' }).click()
  await expect(page.getByRole('button', { name: 'Record a payment' })).toBeVisible()
  await expect(page.getByText('+₹1,00,000').or(page.getByRole('region', { name: 'Passbook' }).getByText('₹1,00,000').first())).toBeVisible()
  await page.getByRole('link', { name: 'Close this loan' }).click()
  await choose(page, 'written_off')
  await expect(sheet(page)).toContainText('Closing counts it as lost.')
  await sheet(page).getByRole('button', { name: 'Close this loan' }).click()
  await expect(ended).toContainText(/^Closed on .* lost/)
  await page.goto(`/people?id=${person}`)
  await expect(card).toContainText('Money was lost on a loan, so the score cannot go above 25.')
  await expect(card).toContainText('Weak')
  expect(await number()).toBeLessThanOrEqual(25)
  await shot(page, info, 'person-lost')
})

test('a bank loan can be closed and reopened', async ({ page }, info) => {
  const { email, db } = await lender('bank')
  const bank = randomUUID()
  await fine(db.from('bank_loans').insert({ id: bank, bank_name: 'Sri Gold Finance', kind: 'gold', repayment: 'interest', principal_paise: 50_000_00, annual_bps: 1050, start_date: monthsAgo(3), first_due_on: monthsAgo(2) }))
  await signIn(page, email)
  await page.goto(`/owe?id=${bank}`)
  await expect(page.getByRole('link', { name: 'Statement' })).toHaveAttribute('href', `/reports?bank=${bank}`)
  await page.getByRole('link', { name: 'Close this loan' }).click()
  await expect(sheet(page)).toContainText('Worked out on 30-day months.')
  await expect(sheet(page)).toContainText(/₹51,\d{3}(\.\d+)? still shows as owed here\. Closing clears it\./)
  await expect(sheet(page).getByText('Money lost')).toHaveCount(0)
  await shot(page, info, 'close-bank', false)
  await sheet(page).getByRole('button', { name: 'Close this loan' }).click()
  await expect(page.getByText(/^Closed on/)).toBeVisible()
  await expect(page.getByRole('button', { name: 'Record a payment' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Rate changed?' })).toHaveCount(0)
  await fitsTheScreen(page)
  await page.getByRole('button', { name: 'Reopen' }).click()
  await page.getByRole('button', { name: 'Reopen' }).click()
  await expect(page.getByRole('button', { name: 'Record a payment' })).toBeVisible()
})

test('erasing a person leaves nothing of them behind', async ({ page }, info) => {
  const someone = await lender('erase')
  const { db } = someone
  const { person, loan } = await lentTo(someone, 'zubeida begum', { phone: '98765 43210', place: 'Quarry Lane', notes: 'zubeida, near the mill' })
  await fine(db.from('loans').update({ notes: 'for zubeida', pledged: 'zubeida’s bangles', guarantor: 'zubeida’s brother' }).eq('id', loan))
  await fine(db.from('ledger_entries').insert({ payment_id: randomUUID(), loan_id: loan, kind: 'interest', amount_paise: 100_00, paid_on: monthsAgo(0), note: 'zubeida came home' }))
  await fine(db.from('follow_ups').insert({ loan_id: loan, kind: 'call', note: 'zubeida will pay' }))
  await fine(db.from('photos').insert({ borrower_id: person, content: '\\xffd8ff00' }))
  await fine(db.from('documents').insert({ loan_id: loan, kind: 'cheque', file_name: 'zubeida.jpg', mime_type: 'image/jpeg', content: '\\xffd8ff00' }))
  await signIn(page, someone.email)
  await page.goto(`/people?id=${person}`)
  await expect(page.getByRole('heading', { name: 'Zubeida Begum' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Delete this person' })).toHaveCount(0) // there is money on record
  await page.getByRole('button', { name: 'Erase this person' }).click()
  await expect(sheet(page)).toContainText('They still have running loans: 1.')
  await expect(sheet(page)).toContainText('They appear as “Removed person”.')
  await shot(page, info, 'erase', false)
  await sheet(page).getByRole('button', { name: 'Erase for good' }).click()
  await expect(page.getByRole('heading', { name: 'Removed Person' })).toBeVisible()
  await expect(page.getByText('₹1,00,000').first()).toBeVisible() // the money is still on record
  await shot(page, info, 'erased')

  expect(JSON.stringify((await db.rpc('my_book')).data)).not.toMatch(/zubeida|98765|quarry/i)
  for (const href of [`/people?id=${person}`, `/lent?id=${loan}`, '/', '/lent', '/people', '/collect', '/calendar', '/ahead', '/reports', `/reports?loan=${loan}`, '/ask', '/history']) {
    await page.goto(href)
    await expect(page.getByRole('main')).toBeVisible()
    await expect(page.locator('html')).not.toContainText(/zubeida|98765|quarry/i)
  }
  // Nor in the copy this device keeps.
  const kept = await page.evaluate(() => new Promise<string>((done) => {
    const open = indexedDB.open('vaddi')
    open.onsuccess = () => {
      const all = open.result.transaction('kept').objectStore('kept').getAll()
      all.onsuccess = () => done(JSON.stringify(all.result))
    }
  }))
  expect(kept).toMatch(/removed person/i)
  expect(kept).not.toMatch(/zubeida|98765|quarry/i)
})

test('people and loans look right in the sample book, in every size and language', async ({ page }, info) => {
  await page.goto('/?sample')
  await expect(page.getByText('This is a sample book')).toBeVisible()
  const visit = async (name: string) => {
    await go(page, '/people')
    await expect(page.locator('main li a[href="/people?id=anita"]')).toBeVisible()
    await fitsTheScreen(page)
    await shot(page, info, `${name}-people`)
    await page.locator('main li a[href="/people?id=anita"]').click()
    await expect(page.locator('#score')).toBeVisible()
    await fitsTheScreen(page)
    await shot(page, info, `${name}-person`)
    await page.locator('main a[href="/lent?id=stall"]').click()
    await expect(page.locator('#months')).toBeVisible()
    await fitsTheScreen(page)
    await shot(page, info, `${name}-loan`)
    await page.locator('main a[href="/lent?id=stall&close"]').click()
    await expect(sheet(page)).toBeVisible()
    await shot(page, info, `${name}-close`, false)
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL('/lent?id=stall')
  }
  await visit('en')
  for (const [name, setting] of Object.entries({ te: { language: 'te', theme: 'dark', size: 'larger' }, hi: { language: 'hi', theme: 'light', size: 'larger' } })) {
    await page.evaluate((setting) => { for (const [key, value] of Object.entries(setting)) localStorage.setItem(`vaddi.${key}`, value) }, setting)
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', setting.language)
    await visit(name)
  }
})
