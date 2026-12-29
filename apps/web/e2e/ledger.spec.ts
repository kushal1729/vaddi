import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

const local = JSON.parse(readFileSync('amplify.local.json', 'utf8')).local
const mail: string = local.mail_url
const password = randomUUID()
const created: string[] = []
const user = (...args: string[]) => ['amplifygen3', 'local', 'backend', 'user', ...args]

/** The first link in the newest email to this address. */
async function emailedLink(email: string) {
  let link: string | undefined
  await expect.poll(async () => {
    const found = await (await fetch(`${mail}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()
    if (!found.messages?.length) return false
    const message = await (await fetch(`${mail}/api/v1/message/${found.messages[0].ID}`)).json()
    link = /https?:\/\/[^\s"<>)]+/.exec(message.Text)?.[0]
    return Boolean(link)
  }, { timeout: 15_000 }).toBe(true)
  return link!
}

/** A confirmed account, made without the sign-up screens. */
function account(name: string) {
  const email = `${name}-${randomUUID()}@example.com`
  created.push(email)
  execFileSync('aws', user('create', '--email', email, '--email-verified'), { input: password, stdio: ['pipe', 'ignore', 'pipe'] })
  return email
}

async function signIn(page: Page, email: string) {
  await page.goto('/')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(place(page, '/settings')).toBeVisible()
}

/** This day of the month, `months` ago, in India; capped at 28 so every month has it. */
function monthsAgo(months: number) {
  const now = new Date(Date.now() + 5.5 * 3600_000)
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - months, Math.min(now.getUTCDate(), 28))).toISOString().slice(0, 10)
}

const figure = (page: Page, label: string) => page.locator('dl > div', { hasText: label }).locator('dd').first()
const menu = (page: Page, name: string) => page.getByRole('navigation', { name: 'Main menu' }).getByRole('link', { name, exact: true })
const place = (page: Page, href: string) => page.locator(`a[href="${href}"]`).filter({ visible: true }).first()
const choose = (page: Page, value: string) => page.locator(`label:has(input[value="${value}"])`).click()
/** Changes the language in settings, then returns to the overview. */
async function language(page: Page, code: string) {
  await place(page, '/settings').click()
  await choose(page, code)
  await place(page, '/').click()
}
const sheet = (page: Page) => page.getByRole('dialog')
// Compared with the device, not innerWidth: a phone zooms out to fit a page that is too wide, and innerWidth grows with it.
const fitsTheScreen = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width)

test.afterAll(() => {
  for (const email of created) execFileSync('aws', user('delete', '--email', email, '--yes'), { stdio: 'ignore' })
})

test('sign up, confirm the email, and choose a language', async ({ page, context }, info) => {
  const email = `asha-${randomUUID()}@example.com`
  created.push(email)
  await page.goto('/')
  await expect(page.locator('.vault')).toHaveCSS('background-color', 'rgb(16, 21, 46)') // the stylesheet loaded
  await page.screenshot({ path: info.outputPath('sign-in.png'), fullPage: true })
  await page.getByRole('button', { name: 'Create an account' }).click()
  await page.getByLabel('Your name').fill('Asha')
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()

  await expect(page.getByRole('heading', { name: 'Confirm your email' })).toBeVisible()
  await expect(page.getByText(`We sent a link to ${email}`)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Open the test inbox' })).toHaveAttribute('href', mail)
  await expect(page.getByText(/^Send again in \d+ s$/)).toBeVisible()
  await page.screenshot({ path: info.outputPath('confirm.png'), fullPage: true })
  const link = await emailedLink(email)
  await page.getByRole('button', { name: 'I have confirmed it' }).click()
  await expect(page.getByText('Not confirmed yet.')).toBeVisible()

  const inbox = await context.newPage()
  await inbox.goto('/?error=USER_NOT_FOUND')
  await expect(inbox.getByText('This link has expired')).toBeVisible()
  await inbox.goto(link)
  // Both tabs open the book: the one that waited, and the one the link opened.
  await expect(inbox.getByText('Your email is confirmed.')).toBeVisible()
  await expect(inbox.getByText('Add the money you have lent.')).toBeVisible()
  await expect(inbox).toHaveURL('/')
  await expect(page.getByText('Add the money you have lent.')).toBeVisible()
  await inbox.close()

  await language(page, 'te')
  await expect(page.getByRole('link', { name: 'ఇచ్చిన అప్పు రాయండి' }).first()).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'te')
  await page.screenshot({ path: info.outputPath('empty-te.png'), fullPage: true })
  await language(page, 'hi')
  await expect(page.getByRole('link', { name: 'दिया हुआ उधार लिखें' }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: 'दिया हुआ उधार लिखें' }).first()).toBeVisible()
  await fitsTheScreen(page)
})

test('lend out a gold loan, collect vaddi, pay the bank', async ({ page, browser }, info) => {
  await signIn(page, account('lender'))

  // A gold loan at 10.5%, interest every month.
  await page.getByRole('link', { name: 'Add a bank loan' }).click()
  await page.getByLabel('Bank or lender').fill('Sri Gold Finance')
  await page.getByLabel('Amount you owe (₹)').fill('1,00,000')
  await page.getByLabel('As on').fill(monthsAgo(2))
  await page.getByLabel('Interest rate (% a year)').fill('10.5')
  await page.getByLabel('How do you repay it?').selectOption('interest')
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByRole('heading', { name: 'Sri Gold Finance' })).toBeVisible()
  await expect(page.getByText('₹1,00,000 not lent out')).toBeVisible()

  // Lent to Ravi at ₹2 vaddi.
  await menu(page, 'Lending').click()
  await page.getByRole('link', { name: 'Add money lent' }).click()
  await page.getByLabel('Name', { exact: true }).fill('రవి Kumar')
  await page.getByLabel('Phone (optional)').fill('98765 43210')
  await page.getByLabel('Amount lent (₹)').fill('1,00,000')
  await page.getByLabel(/^Vaddi/).fill('2')
  await page.getByLabel('Date given').fill(monthsAgo(2))
  await page.getByLabel('Where did this money come from?').selectOption({ index: 1 })
  await page.getByLabel('Amount from this bank loan (₹)').fill('2,00,000')
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByText('Only ₹1,00,000 can come from this bank loan.')).toBeVisible()
  await page.getByLabel('Amount from this bank loan (₹)').fill('')
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByRole('heading', { name: 'రవి Kumar' })).toBeVisible()
  await expect(page.getByText('You keep ₹1,125 a month from this loan after paying the bank.')).toBeVisible()
  await expect(page.getByRole('link', { name: 'Remind on WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/919876543210\?text=.*4%2C000/)

  await menu(page, 'Overview').click()
  const profit = page.getByRole('region', { name: 'Profit on interest each month' })
  await expect(profit).toContainText('₹1,125')
  await expect(profit).toContainText('₹2,000 vaddi earned, less ₹875 bank interest')
  await expect(profit).toContainText('You lend at₹2 vaddi')
  await expect(profit).toContainText('Banks charge you₹0.88 vaddi')
  const toCollect = page.getByRole('region', { name: 'Collected from borrowers' })
  const toPay = page.getByRole('region', { name: 'Paid to banks' })
  await expect(toCollect.getByRole('listitem')).toContainText(/Kumar.*Late since.*₹4,000/)
  await expect(toPay.getByRole('listitem')).toContainText(/Sri Gold.*Late since.*₹1,750/)
  await page.screenshot({ path: info.outputPath('home.png'), fullPage: true })
  await fitsTheScreen(page)
  await language(page, 'te')
  await page.screenshot({ path: info.outputPath('home-te.png'), fullPage: true })
  await fitsTheScreen(page)
  await language(page, 'en')

  // Collecting from the overview: the panel offers what is due; one payment covers vaddi and some principal.
  await toCollect.getByRole('button', { name: /^Record a payment for/ }).click()
  await expect(page.getByLabel('Amount received (₹)')).toHaveValue('4,000')
  await page.screenshot({ path: info.outputPath('payment.png') })
  await page.getByLabel('Amount received (₹)').fill('10,000')
  await page.getByLabel('Paid towards').selectOption('both')
  await page.route('**/ledger_entries*', async (route) => {
    if (route.request().method() !== 'POST') return route.abort()
    await route.fetch()
    await route.abort() // it was stored, but the browser never hears so
  })
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('That did not save. Try again.')).toBeVisible()
  await page.unroute('**/ledger_entries*')
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(sheet(page)).toBeHidden()
  await expect(page.getByText('₹10,000 from రవి Kumar saved')).toBeVisible()
  await expect(toCollect).toContainText('All done for this month')

  await menu(page, 'History').click()
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(3) // two loans and one payment, saved once
  await expect(page.getByText('+₹10,000')).toBeVisible()
  await page.getByRole('navigation', { name: 'Show' }).getByRole('link', { name: 'Borrowing' }).click()
  await expect(page).toHaveURL(/side=owe/)
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1)
  await page.getByRole('link', { name: 'All', exact: true }).click()
  await page.getByLabel('Search by name').fill('kumar')
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(2)
  await page.screenshot({ path: info.outputPath('history.png'), fullPage: true })
  await fitsTheScreen(page)
  await page.getByRole('main').getByRole('link', { name: /Kumar/ }).first().click()
  await expect(figure(page, 'Vaddi up to today')).toHaveText('₹0')

  await page.getByRole('button', { name: 'Reverse' }).click()
  await page.getByLabel('Why is this entry wrong?').fill('Wrong person')
  await page.getByRole('button', { name: 'Reverse entry' }).click()
  await expect(page.getByText('Reversed: Wrong person')).toBeVisible()
  await expect(figure(page, 'Principal left')).toHaveText('₹1,00,000')
  await page.screenshot({ path: info.outputPath('lent.png'), fullPage: true })
  await fitsTheScreen(page)
  await page.reload()
  await expect(page.getByText('Reversed: Wrong person')).toBeVisible()

  const other = await (await browser.newContext()).newPage()
  await signIn(other, account('other'))
  await other.goto(page.url())
  await expect(other.getByText('There is no loan here.')).toBeVisible()
})

test('repay a home loan by EMI', async ({ page }, info) => {
  await signIn(page, account('emi'))
  await page.getByRole('link', { name: 'Add a bank loan' }).click()
  await page.getByLabel('Type of loan').selectOption('home')
  await page.getByLabel('Bank or lender').fill('Home Bank')
  await page.getByLabel('Amount you owe (₹)').fill('1,00,000')
  await page.getByLabel('As on').fill(monthsAgo(1))
  await page.getByLabel('Interest rate (% a year)').fill('12')
  await page.getByLabel('EMIs left').fill('12')
  await expect(page.getByText('Leave empty to use ₹8,884.88.')).toBeVisible()
  await page.getByLabel('EMI amount (₹)').fill('900')
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByText('This EMI does not cover the interest.')).toBeVisible()
  await page.screenshot({ path: info.outputPath('add-bank-loan.png'), fullPage: true })
  await page.getByLabel('EMI amount (₹)').fill('')
  await page.getByRole('button', { name: 'Save loan' }).click()

  await expect(page.getByText('0 of 12 paid')).toBeVisible()
  // Started from the button that is on every page.
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await sheet(page).getByRole('button', { name: /^Record a payment/ }).click()
  await sheet(page).getByRole('button', { name: /Home Bank/ }).click()
  await expect(page.getByLabel('Amount paid (₹)')).toHaveValue('8,884.88')
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('1 of 12 paid')).toBeVisible()
  await expect(page.getByText(/^Interest ₹1,\d{3}(\.\d+)?, principal ₹7,\d{3}(\.\d+)?$/)).toBeVisible()
  await page.getByRole('button', { name: 'Rate changed?' }).click()
  await page.getByLabel('New rate (% a year)').fill('12.5')
  await page.getByRole('button', { name: 'Save new rate' }).click()
  await expect(page.getByText(/^12\.5% from \d/)).toBeVisible()
  await expect(page.getByText('at 12.5% a year')).toBeVisible()
  await page.screenshot({ path: info.outputPath('owe.png'), fullPage: true })
  await fitsTheScreen(page)
})

test('keep a photo of the promissory note', async ({ page }, info) => {
  await signIn(page, account('proof'))
  await page.getByRole('link', { name: 'Add money lent' }).click()
  await page.getByLabel('Name', { exact: true }).fill('Lakshmi')
  await page.getByLabel('Amount lent (₹)').fill('50,000')
  await page.getByLabel(/^Vaddi/).fill('1.5')
  await page.getByRole('button', { name: 'Save loan' }).click()
  await expect(page.getByText('No proof yet.')).toBeVisible()

  // A photo larger than the page keeps, so it must be shrunk.
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 3000
    canvas.height = 4000
    const c = canvas.getContext('2d')!
    c.fillStyle = '#f4f0d8'; c.fillRect(0, 0, 3000, 4000)
    c.fillStyle = '#222'; c.font = '160px serif'; c.fillText('PROMISSORY NOTE  ₹50,000', 400, 600)
    return canvas.toDataURL('image/png').split(',')[1]!
  })
  await page.getByLabel('Add photo or PDF').setInputFiles({ name: 'note.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') })
  await expect(page.getByText(/^note\.png, /)).toBeVisible()
  await page.getByRole('button', { name: 'View' }).click()
  const image = sheet(page).getByRole('img')
  await expect(image).toBeVisible()
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight])).toEqual([1650, 2200])
  await page.screenshot({ path: info.outputPath('proof.png') })
  await page.getByRole('button', { name: 'Close' }).click()

  await page.getByLabel('Add photo or PDF').setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(4 * 1024 * 1024 + 1) })
  await expect(page.getByText('This PDF is over 4 MB.')).toBeVisible()
  await page.getByLabel('Add photo or PDF').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') })
  await expect(page.getByText('This file could not be read.')).toBeVisible()

  const proofs = page.getByRole('region', { name: 'Proofs' })
  await proofs.getByRole('button', { name: 'Delete' }).click()
  await proofs.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText('No proof yet.')).toBeVisible()
  await page.getByRole('button', { name: 'Delete this loan' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page).toHaveURL('/lent')
  await expect(page.getByText('Add the money you have lent.')).toBeVisible()
})

test('a forgotten password can be reset', async ({ page }) => {
  const email = account('reset')
  await page.goto('/')
  await page.getByRole('button', { name: 'Forgot password' }).click()
  await page.getByLabel('Email').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByRole('status')).toContainText(email)
  await page.goto(await emailedLink(email))
  await page.getByLabel('New password').fill(`${password}-new`)
  await page.getByRole('button', { name: 'Set password' }).click()
  await expect(page.getByText('Your new password is set.')).toBeVisible()
})

/** A loan at ₹2 vaddi with one payment, so there is something to show, download and delete. */
async function lendAndCollect(page: Page, borrower: string) {
  await page.getByRole('link', { name: 'Add money lent' }).click()
  await page.getByLabel('Name', { exact: true }).fill(borrower)
  await page.getByLabel('Amount lent (₹)').fill('1,00,000')
  await page.getByLabel(/^Vaddi/).fill('2')
  await page.getByLabel('Date given').fill(monthsAgo(2))
  await page.getByRole('button', { name: 'Save loan' }).click()
  await page.getByRole('button', { name: 'Record a payment' }).click()
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(sheet(page)).toBeHidden()
}

test('settings: name, language, theme, text size and download', async ({ page }, info) => {
  const email = account('settings')
  const borrower = `Settings ${randomUUID()}`
  await signIn(page, email)
  await lendAndCollect(page, borrower)
  await place(page, '/settings').click()
  await expect(page.getByLabel('Email')).toHaveValue(email)
  await page.getByLabel('Your name').fill('Lakshmi Devi')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()

  // The look is kept, applies before the page draws, and every page still fits at the largest size.
  await choose(page, 'dark')
  await choose(page, 'larger')
  await page.reload({ waitUntil: 'commit' })
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(11, 15, 32)')
  await expect(page.locator('html')).toHaveCSS('font-size', '20px')
  await expect(page.getByLabel('Your name')).toHaveValue('Lakshmi Devi')
  for (const code of ['te', 'hi', 'en']) {
    await choose(page, code)
    await expect(page.locator('html')).toHaveAttribute('lang', code)
    await page.screenshot({ path: info.outputPath(`settings-${code}.png`), fullPage: true })
    await fitsTheScreen(page)
  }
  for (const href of ['/', '/lent', '/owe', '/history']) {
    await place(page, href).click()
    await expect(page).toHaveURL(href)
    await fitsTheScreen(page)
  }
  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download records' }).click()
  const file = await saved
  expect(file.suggestedFilename()).toMatch(/^vaddi-\d{4}-\d\d-\d\d\.csv$/)
  const csv = readFileSync(await file.path(), 'utf8')
  expect(csv).toContain(`"${borrower}","Lending","Vaddi received","4000.00","",""`)
  expect(csv).toContain(`"${borrower}","Lending","Loan given","","100000.00","₹1,00,000 at ₹2 vaddi`)
})

test('settings: change the password, then delete the account', async ({ page, browser }, info) => {
  const email = account('leaving')
  const borrower = `Leaving ${randomUUID()}`
  await signIn(page, email)
  await lendAndCollect(page, borrower)

  // Changing the password signs out the other device.
  const other = await (await browser.newContext()).newPage()
  await signIn(other, email)
  await place(page, '/settings').click()
  await page.getByRole('button', { name: 'Change password' }).click()
  await sheet(page).getByLabel('Current password').fill('not-the-password')
  await sheet(page).getByLabel('New password').fill(`${password}-2`)
  await sheet(page).getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('That is not your current password.')).toBeVisible()
  await sheet(page).getByLabel('Current password').fill(password)
  await sheet(page).getByRole('button', { name: 'Change password' }).click()
  await expect(page.getByText('Your password is changed.')).toBeVisible()
  await other.reload()
  await expect(other.getByRole('heading', { name: 'Sign in' })).toBeVisible()

  const rows = () => execFileSync('aws', ['amplifygen3', 'local', 'db', 'query', `select count(*) as n from public.borrowers where name = '${borrower}'`], { encoding: 'utf8' })
  expect(rows()).toMatch(/"n": "?1\b/)
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await expect(sheet(page)).toContainText('Loans: 1. Payments: 1. Proofs: 0.')
  await page.screenshot({ path: info.outputPath('delete.png') })
  await sheet(page).getByLabel('Your password, to confirm').fill(password)
  await sheet(page).getByRole('button', { name: 'Delete my account' }).click()
  await expect(page.getByText('That is not your current password.')).toBeVisible()
  await sheet(page).getByLabel('Your password, to confirm').fill(`${password}-2`)
  await sheet(page).getByRole('button', { name: 'Delete my account' }).click()
  await expect(page.getByText('Your account and everything in it are deleted.')).toBeVisible()
  created.splice(created.indexOf(email), 1)
  expect(rows()).toMatch(/"n": "?0\b/)
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill(`${password}-2`)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText('That email and password do not match.')).toBeVisible()
})
